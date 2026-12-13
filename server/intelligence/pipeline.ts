import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { triggerProjectCloudSync } from "../cloudSync.js";
import { decryptSecret } from "../crypto.js";
import {
  DATA_DIR,
  getDb,
  getEffectiveDbPath,
  isPostgresAuthoritative,
  withTransaction,
} from "../db.js";
import { logStructured } from "../logger.js";
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  getCentralOllamaApiKey,
  getCentralSarvamApiKey,
  isCloudDeployment,
  validateOllamaEndpointUrl,
} from "../providers.js";
import {
  downloadPrivateStorageObject,
  isSupabaseConfigured,
} from "../supabase.js";
import {
  deleteSourceEmbeddings,
  upsertProjectChunkEmbeddings,
} from "./embeddings.js";
import { parseWithSarvamDocAi } from "./sarvamDocAi.js";
import type {
  ExtractionOutput,
  LocationMetadata,
  NormalizedBlock,
} from "./types.js";

const WORKER_INSTANCE_ID = `src_${process.pid}_${crypto.randomUUID().slice(0, 8)}`;
const SOURCE_LEASE_MS = 180_000;
const HEARTBEAT_INTERVAL_MS = 30_000;

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const candidatePythonWorker = path.resolve(
  __dirname,
  "..",
  "python",
  "intelligence_worker.py"
);
const PYTHON_WORKER = fs.existsSync(candidatePythonWorker)
  ? candidatePythonWorker
  : path.resolve(process.cwd(), "server", "python", "intelligence_worker.py");

export function resolveChromaDir(): string {
  if (process.env.BRIEFREADY_CHROMA_DIR) {
    return path.resolve(process.env.BRIEFREADY_CHROMA_DIR);
  }
  const dbPath = getEffectiveDbPath();
  if (dbPath !== ":memory:") {
    return path.join(path.dirname(path.resolve(dbPath)), "chroma");
  }
  return path.join(DATA_DIR, "chroma");
}

export const CHROMA_DIR = resolveChromaDir();

function parseWorkerJson<T>(stdout: string): T {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].startsWith("{")) {
      return JSON.parse(lines[i]) as T;
    }
  }
  return JSON.parse(stdout) as T;
}

function runPythonStdin(
  cmd: string,
  payload: unknown,
  ollamaApiKey?: string
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = spawn("python", [PYTHON_WORKER, cmd], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        ...(ollamaApiKey ? { OLLAMA_API_KEY: ollamaApiKey } : {}),
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python worker exited with ${code}`));
        return;
      }
      try {
        resolve(parseWorkerJson<Record<string, unknown>>(stdout || "{}"));
      } catch (err) {
        reject(err);
      }
    });
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

export async function runPythonQuery(payload: {
  project_id: string;
  query: string;
  source_id?: string;
  top_k: number;
  ollama_url: string;
  ollama_api_key?: string;
}) {
  const { ollama_api_key, ...rest } = payload;
  return runPythonStdin(
    "query",
    {
      ...rest,
      chroma_dir: resolveChromaDir(),
      embedding_model: DEFAULT_EMBEDDING_MODEL,
    },
    ollama_api_key
  );
}

export async function deleteSourceFromVectorIndex(
  projectId: string,
  sourceId: string
): Promise<void> {
  if (isPostgresAuthoritative()) {
    try {
      await deleteSourceEmbeddings(projectId, sourceId);
    } catch (err) {
      logStructured("warn", "VectorDelete", {
        projectId,
        sourceId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }
  try {
    await runPythonStdin("delete", {
      project_id: projectId,
      source_id: sourceId,
      chroma_dir: resolveChromaDir(),
    });
  } catch {
    // Non-fatal if Chroma collection does not exist yet
  }
}

export async function updateSourceAndJobStatus(
  sourceId: string,
  jobId: string,
  status: {
    processing_status: string;
    extraction_status: string;
    job_status: string;
    error_status?: string | null;
    warnings?: string[];
    external_job_id?: string | null;
    progress_pct?: number;
    current_stage?: string;
    checkpoint_json?: string | null;
    completed_at?: string | null;
    claim_token?: string | null;
  }
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE source_documents
       SET processing_status = ?, extraction_status = ?, error_status = ?, warnings_json = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      status.processing_status,
      status.extraction_status,
      status.error_status ?? null,
      status.warnings ? JSON.stringify(status.warnings) : null,
      now,
      sourceId
    );

  const sets = [
    "status = ?",
    "error_message = ?",
    "external_job_id = COALESCE(?, external_job_id)",
    "updated_at = ?",
    "last_heartbeat_at = ?",
  ];
  const params: Array<string | number | null> = [
    status.job_status,
    status.error_status ?? null,
    status.external_job_id ?? null,
    now,
    now,
  ];
  if (status.progress_pct !== undefined) {
    sets.push("progress_pct = ?");
    params.push(status.progress_pct);
  }
  if (status.current_stage !== undefined) {
    sets.push("current_stage = ?");
    params.push(status.current_stage);
  }
  if (status.checkpoint_json !== undefined) {
    sets.push("checkpoint_json = ?");
    params.push(status.checkpoint_json);
  }
  if (status.completed_at !== undefined) {
    sets.push("completed_at = ?");
    params.push(status.completed_at);
  }
  if (
    ["Completed", "Partially Completed", "Failed", "Cancelled"].includes(
      status.job_status
    )
  ) {
    sets.push("lease_expires_at = NULL");
  } else {
    sets.push("lease_expires_at = ?");
    params.push(new Date(Date.now() + SOURCE_LEASE_MS).toISOString());
  }

  params.push(jobId);
  const tokenClause = status.claim_token ? " AND (claim_token = ? OR claim_token IS NULL)" : "";
  if (status.claim_token) {
    params.push(status.claim_token);
  }

  await db
    .prepare(`UPDATE processing_jobs SET ${sets.join(", ")} WHERE id = ?${tokenClause}`)
    .run(...params);
}

async function claimSourceJob(jobId: string): Promise<{
  claimed: boolean;
  claimToken: string;
  checkpointJson: string | null;
}> {
  const db = getDb();
  const claimToken = `clm_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + SOURCE_LEASE_MS).toISOString();

  const existing = await db
    .prepare("SELECT status, checkpoint_json FROM processing_jobs WHERE id = ?")
    .get<{ status: string; checkpoint_json: string | null }>(jobId);

  if (
    !existing ||
    ["Completed", "Partially Completed", "Failed", "Cancelled"].includes(
      existing.status
    )
  ) {
    return { claimed: false, claimToken, checkpointJson: null };
  }

  const res = await db
    .prepare(
      `UPDATE processing_jobs
       SET status = 'Extracting',
           current_stage = 'Extracting',
           progress_pct = CASE WHEN progress_pct < 10 THEN 10 ELSE progress_pct END,
           claimed_by = ?,
           claim_token = ?,
           lease_expires_at = ?,
           last_heartbeat_at = ?,
           started_at = COALESCE(started_at, ?),
           attempt_count = attempt_count + 1,
           error_message = NULL,
           updated_at = ?
       WHERE id = ?
         AND attempt_count < max_attempts
         AND (
           status = 'Queued'
           OR (
             status IN ('Extracting', 'Normalizing', 'Indexing')
             AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
           )
         )`
    )
    .run(
      WORKER_INSTANCE_ID,
      claimToken,
      leaseUntil,
      now,
      now,
      now,
      jobId,
      now
    );

  if (res.changes !== 1) {
    return { claimed: false, claimToken, checkpointJson: null };
  }

  return {
    claimed: true,
    claimToken,
    checkpointJson: existing.checkpoint_json ?? null,
  };
}

function segmentBlockIntoStatements(text: string): string[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const quotes: string[] = [];
  for (const line of lines) {
    // Split long multi-sentence paragraphs carefully without altering wording
    const sentences = line
      .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentences) {
      quotes.push(s);
    }
  }
  return quotes.length > 0 ? quotes : [text.trim()];
}

function extractPastedMessageBlocks(rawText: string): ExtractionOutput {
  if (!rawText || !rawText.trim()) {
    return {
      status: "Failed",
      blocks: [],
      warnings: [],
      error: "Pasted message is empty.",
    };
  }

  const lines = rawText.split(/\r?\n/);
  const blocks: NormalizedBlock[] = [];
  let seq = 1;
  let paraNum = 1;
  let current: string[] = [];
  let startLine = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().length > 0) {
      if (current.length === 0) startLine = i + 1;
      current.push(line);
    } else if (current.length > 0) {
      blocks.push({
        content: current.join("\n"),
        content_type: "message",
        page_number: null,
        paragraph_number: paraNum++,
        line_start: startLine,
        line_end: i,
        bounding_box: null,
        extraction_method: "direct_message_preserve",
        extraction_confidence: null,
        sequence_number: seq++,
      });
      current = [];
    }
  }

  if (current.length > 0) {
    blocks.push({
      content: current.join("\n"),
      content_type: "message",
      page_number: null,
      paragraph_number: paraNum,
      line_start: startLine,
      line_end: lines.length,
      bounding_box: null,
      extraction_method: "direct_message_preserve",
      extraction_confidence: null,
      sequence_number: seq,
    });
  }

  return {
    status: "Completed",
    blocks,
    warnings: [],
    error: null,
  };
}

export async function runSourceIntelligencePipeline(
  sourceId: string,
  jobId: string
): Promise<void> {
  const db = getDb();
  const src = await db
    .prepare("SELECT * FROM source_documents WHERE id = ?")
    .get<{
      id: string;
      project_id: string;
      source_label: string;
      original_filename: string | null;
      source_type: "message" | "pdf" | "docx" | "txt" | "image";
      mime_type: string;
      storage_path: string | null;
      storage_bucket?: string | null;
      storage_object_path?: string | null;
      raw_text: string | null;
    }>(sourceId);

  if (!src) return;

  const claim = await claimSourceJob(jobId);
  if (!claim.claimed) {
    return;
  }
  const { claimToken } = claim;

  const heartbeatTimer = setInterval(() => {
    const now = new Date().toISOString();
    const leaseUntil = new Date(Date.now() + SOURCE_LEASE_MS).toISOString();
    void db
      .prepare(
        "UPDATE processing_jobs SET last_heartbeat_at = ?, lease_expires_at = ?, updated_at = ? WHERE id = ? AND claim_token = ?"
      )
      .run(now, leaseUntil, now, jobId, claimToken)
      .catch(() => undefined);
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  const cfg = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<{
      processing_mode: "online" | "offline";
      ollama_base_url: string | null;
      encrypted_api_key: string | null;
      key_iv: string | null;
      key_auth_tag: string | null;
      has_api_key: number;
    }>(src.project_id);

  const mode = cfg?.processing_mode ?? "offline";
  const ollamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;
  let ollamaApiKey = getCentralOllamaApiKey();
  if (
    mode === "offline" &&
    cfg?.has_api_key &&
    cfg.encrypted_api_key &&
    cfg.key_iv &&
    cfg.key_auth_tag
  ) {
    try {
      ollamaApiKey = decryptSecret(
        cfg.encrypted_api_key,
        cfg.key_iv,
        cfg.key_auth_tag
      );
    } catch {
      // Fallback to env OLLAMA_API_KEY
    }
  }

  let checkpoint: {
    stage?: string;
    extraction?: ExtractionOutput;
  } | null = null;
  if (claim.checkpointJson) {
    try {
      checkpoint = JSON.parse(claim.checkpointJson) as {
        stage?: string;
        extraction?: ExtractionOutput;
      };
    } catch {
      checkpoint = null;
    }
  }

  const tempPathsToDelete = new Set<string>();
  let workingFilePath: string | null = null;

  try {
    let extraction: ExtractionOutput;

    if (
      checkpoint?.stage === "extracted" &&
      checkpoint.extraction &&
      Array.isArray(checkpoint.extraction.blocks) &&
      checkpoint.extraction.blocks.length > 0
    ) {
      extraction = checkpoint.extraction;
    } else {
      // Stage 1: Extracting
      await updateSourceAndJobStatus(src.id, jobId, {
        processing_status: "Extracting",
        extraction_status: "Extracting",
        job_status: "Extracting",
        current_stage: "Extracting",
        progress_pct: 15,
        claim_token: claimToken,
      });

      if (src.source_type !== "message") {
        if (src.storage_path && fs.existsSync(src.storage_path)) {
          workingFilePath = src.storage_path;
          if (
            src.storage_bucket &&
            src.storage_object_path &&
            isSupabaseConfigured()
          ) {
            tempPathsToDelete.add(src.storage_path);
          }
        } else if (
          src.storage_bucket &&
          src.storage_object_path &&
          isSupabaseConfigured()
        ) {
          const fileBytes = await downloadPrivateStorageObject({
            useAdmin: true,
            bucket: src.storage_bucket,
            objectPath: src.storage_object_path,
          });
          const ext = path.extname(
            src.original_filename || src.storage_object_path || ""
          );
          const tempFile = path.join(
            os.tmpdir(),
            `briefready-src-${src.id}-${crypto.randomUUID().slice(0, 8)}${ext}`
          );
          fs.writeFileSync(tempFile, fileBytes);
          tempPathsToDelete.add(tempFile);
          workingFilePath = tempFile;
        }
      }

      if (src.source_type === "message") {
        extraction = extractPastedMessageBlocks(src.raw_text || "");
      } else if (!workingFilePath) {
        extraction = {
          status: "Failed",
          blocks: [],
          warnings: [],
          error:
            "Stored file is unavailable locally and in private cloud storage.",
        };
      } else if (mode === "online") {
        if (src.source_type === "txt") {
          const { stdout } = await execFileAsync("python", [
            PYTHON_WORKER,
            "extract",
            "--file",
            workingFilePath,
            "--source-type",
            "txt",
            "--ollama-url",
            ollamaUrl,
          ]);
          extraction = parseWorkerJson<ExtractionOutput>(stdout);
        } else {
          let apiKey = getCentralSarvamApiKey();
          if (
            !apiKey &&
            cfg?.has_api_key &&
            cfg.encrypted_api_key &&
            cfg.key_iv &&
            cfg.key_auth_tag
          ) {
            apiKey = decryptSecret(
              cfg.encrypted_api_key,
              cfg.key_iv,
              cfg.key_auth_tag
            );
          }

          if (!apiKey) {
            extraction = {
              status: "Failed",
              blocks: [],
              warnings: [],
              error:
                "Online Mode requires SARVAM_API_KEY configured on the backend.",
            };
          } else {
            extraction = await parseWithSarvamDocAi({
              filePath: workingFilePath,
              filename: src.original_filename || src.source_label,
              mimeType: src.mime_type,
              apiKey,
              onJobCreated: (extId) => {
                void db
                  .prepare(
                    "UPDATE processing_jobs SET external_job_id = ? WHERE id = ?"
                  )
                  .run(extId, jobId)
                  .catch(() => undefined);
              },
            });
          }
        }
      } else {
        const endpointValidation = validateOllamaEndpointUrl(ollamaUrl);
        if (
          (src.source_type === "image" || src.source_type === "pdf") &&
          (!endpointValidation.valid || !endpointValidation.normalizedUrl)
        ) {
          if (src.source_type === "image") {
            extraction = {
              status: "Failed",
              blocks: [],
              warnings: [],
              error:
                endpointValidation.reason ||
                `Offline Mode OCR is unavailable for Ollama endpoint (${ollamaUrl}). Switch to Online Mode (Sarvam AI).`,
            };
          } else {
            const { stdout } = await execFileAsync(
              "python",
              [
                PYTHON_WORKER,
                "extract",
                "--file",
                workingFilePath,
                "--source-type",
                src.source_type,
                "--ollama-url",
                ollamaUrl,
              ],
              {
                maxBuffer: 10 * 1024 * 1024,
                env: {
                  ...process.env,
                  ...(ollamaApiKey ? { OLLAMA_API_KEY: ollamaApiKey } : {}),
                },
              }
            );
            extraction = parseWorkerJson<ExtractionOutput>(stdout);
          }
        } else {
          const { stdout } = await execFileAsync(
            "python",
            [
              PYTHON_WORKER,
              "extract",
              "--file",
              workingFilePath,
              "--source-type",
              src.source_type,
              "--ollama-url",
              endpointValidation.normalizedUrl || ollamaUrl,
            ],
            {
              maxBuffer: 10 * 1024 * 1024,
              env: {
                ...process.env,
                ...(ollamaApiKey ? { OLLAMA_API_KEY: ollamaApiKey } : {}),
              },
            }
          );
          extraction = parseWorkerJson<ExtractionOutput>(stdout);
        }
      }

      if (extraction.status === "Failed" && extraction.blocks.length === 0) {
        await updateSourceAndJobStatus(src.id, jobId, {
          processing_status: "Failed",
          extraction_status: "Failed",
          job_status: "Failed",
          error_status: extraction.error || "Extraction failed.",
          warnings: extraction.warnings,
          external_job_id: extraction.external_job_id,
          current_stage: "Failed",
          progress_pct: 100,
          completed_at: new Date().toISOString(),
          claim_token: claimToken,
        });
        return;
      }

      // Persist extraction checkpoint so crash recovery resumes at normalization
      await updateSourceAndJobStatus(src.id, jobId, {
        processing_status: "Normalizing",
        extraction_status: "Normalizing",
        job_status: "Normalizing",
        warnings: extraction.warnings,
        external_job_id: extraction.external_job_id,
        current_stage: "Normalizing",
        progress_pct: 45,
        checkpoint_json: JSON.stringify({
          stage: "extracted",
          extraction,
        }),
        claim_token: claimToken,
      });
    }

    const now = new Date().toISOString();
    const evidenceForChunking: Array<{
      evidence_id: string;
      exact_quote: string;
      location_metadata: LocationMetadata;
    }> = [];

    const chunks: Array<{
      id: string;
      chunk_text: string;
      evidence_ids: string[];
      location_metadata: LocationMetadata;
      chunk_index: number;
    }> = [];

    await withTransaction(async (tx) => {
      if (isPostgresAuthoritative()) {
        await tx
          .prepare("DELETE FROM evidence_chunk_embeddings WHERE source_id = ?")
          .run(src.id);
      }
      await tx.prepare("DELETE FROM content_blocks WHERE source_id = ?").run(src.id);
      await tx.prepare("DELETE FROM evidence_units WHERE source_id = ?").run(src.id);
      await tx.prepare("DELETE FROM evidence_chunks WHERE source_id = ?").run(src.id);

      const insertBlock = tx.prepare(
        `INSERT INTO content_blocks (
          id, source_id, project_id, content, content_type,
          page_number, paragraph_number, line_start, line_end,
          bounding_box, extraction_method, extraction_confidence, sequence_number, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const insertEvidence = tx.prepare(
        `INSERT INTO evidence_units (
          id, project_id, source_id, block_id, exact_quote, normalized_text,
          location_metadata, evidence_type, extraction_metadata, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const blk of extraction.blocks) {
        const blockId = `blk_${crypto.randomUUID().slice(0, 12)}`;
        await insertBlock.run(
          blockId,
          src.id,
          src.project_id,
          blk.content,
          blk.content_type,
          blk.page_number,
          blk.paragraph_number,
          blk.line_start,
          blk.line_end,
          blk.bounding_box ? JSON.stringify(blk.bounding_box) : null,
          blk.extraction_method,
          blk.extraction_confidence,
          blk.sequence_number,
          now
        );

        const statements = segmentBlockIntoStatements(blk.content);
        for (const stmt of statements) {
          const evId = `ev_${crypto.randomUUID().slice(0, 12)}`;
          const locMeta: LocationMetadata = {
            source_id: src.id,
            source_label: src.source_label,
            source_type: src.source_type,
            page_number: blk.page_number,
            paragraph_number: blk.paragraph_number,
            line_start: blk.line_start,
            line_end: blk.line_end,
            bounding_box: blk.bounding_box,
          };
          const normalized = stmt.toLowerCase().replace(/\s+/g, " ").trim();

          await insertEvidence.run(
            evId,
            src.project_id,
            src.id,
            blockId,
            stmt,
            normalized,
            JSON.stringify(locMeta),
            blk.content_type,
            JSON.stringify({
              extraction_method: blk.extraction_method,
              extraction_confidence: blk.extraction_confidence,
            }),
            now
          );

          evidenceForChunking.push({
            evidence_id: evId,
            exact_quote: stmt,
            location_metadata: locMeta,
          });
        }
      }

      let bufferTexts: string[] = [];
      let bufferEvIds: string[] = [];
      let bufferLoc: LocationMetadata | null = null;
      let chunkIdx = 0;

      for (const item of evidenceForChunking) {
        const nextLen =
          bufferTexts.join(" ").length + item.exact_quote.length + 1;
        if (bufferTexts.length > 0 && nextLen > 480) {
          chunks.push({
            id: `chk_${crypto.randomUUID().slice(0, 12)}`,
            chunk_text: bufferTexts.join(" "),
            evidence_ids: [...bufferEvIds],
            location_metadata: bufferLoc!,
            chunk_index: chunkIdx++,
          });
          bufferTexts = [bufferTexts[bufferTexts.length - 1]];
          bufferEvIds = [bufferEvIds[bufferEvIds.length - 1]];
          bufferLoc = item.location_metadata;
        }
        bufferTexts.push(item.exact_quote);
        bufferEvIds.push(item.evidence_id);
        if (!bufferLoc) bufferLoc = item.location_metadata;
      }

      if (bufferTexts.length > 0 && bufferLoc) {
        chunks.push({
          id: `chk_${crypto.randomUUID().slice(0, 12)}`,
          chunk_text: bufferTexts.join(" "),
          evidence_ids: [...bufferEvIds],
          location_metadata: bufferLoc,
          chunk_index: chunkIdx,
        });
      }

      const colName = isPostgresAuthoritative()
        ? "pgvector:evidence_chunk_embeddings"
        : `br_proj_${src.project_id.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(
            0,
            63
          );
      const embeddingModelUsed =
        mode === "online" ? "none" : DEFAULT_EMBEDDING_MODEL;
      const insertChunk = tx.prepare(
        `INSERT INTO evidence_chunks (
          id, project_id, source_id, chunk_text, evidence_ids,
          location_metadata, chunk_index, embedding_model, vector_collection, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const ch of chunks) {
        await insertChunk.run(
          ch.id,
          src.project_id,
          src.id,
          ch.chunk_text,
          JSON.stringify(ch.evidence_ids),
          JSON.stringify(ch.location_metadata),
          ch.chunk_index,
          embeddingModelUsed,
          colName,
          now
        );
      }

      await tx
        .prepare(
          `UPDATE source_extractions
           SET extracted_text = ?, extraction_method = ?, status = ?, error_message = NULL, updated_at = ?
           WHERE source_id = ?`
        )
        .run(
          extraction.blocks.map((b) => b.content).join("\n\n"),
          extraction.blocks[0]?.extraction_method || "normalized",
          extraction.status,
          now,
          src.id
        );
    });

    // Stage 3: Vector Indexing (pgvector + Ollama in prod, ChromaDB + Ollama locally)
    await updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Indexing",
      extraction_status: extraction.status,
      job_status: "Indexing",
      warnings: extraction.warnings,
      current_stage: "Indexing",
      progress_pct: 75,
      checkpoint_json: JSON.stringify({ stage: "normalized" }),
      claim_token: claimToken,
    });

    const warnings = [...extraction.warnings];
    let finalStatus: "Completed" | "Partially Completed" | "Failed" =
      extraction.status;
    if (mode === "offline") {
      const endpointValidation = validateOllamaEndpointUrl(ollamaUrl);
      if (!endpointValidation.valid || !endpointValidation.normalizedUrl) {
        finalStatus = "Partially Completed";
        warnings.push(
          endpointValidation.reason ||
            `Offline vector indexing skipped: Ollama endpoint (${ollamaUrl}) is unreachable or invalid.`
        );
      } else if (isPostgresAuthoritative()) {
        try {
          const embRes = await upsertProjectChunkEmbeddings(
            src.project_id,
            src.id,
            chunks.map((ch) => ({
              chunkId: ch.id,
              chunkIndex: ch.chunk_index,
              chunkText: ch.chunk_text,
              pageNumber: ch.location_metadata.page_number ?? null,
            })),
            {
              ollamaBaseUrl: endpointValidation.normalizedUrl,
              ollamaApiKey,
              embeddingModel: DEFAULT_EMBEDDING_MODEL,
            }
          );
          if (embRes.failed > 0) {
            finalStatus = "Partially Completed";
            warnings.push(
              `Partial pgvector indexing: ${embRes.indexed} chunks indexed, ${embRes.failed} failed (${embRes.errors[0] || "embedding error"}). Keyword retrieval remains available.`
            );
          }
        } catch (idxErr) {
          finalStatus = "Partially Completed";
          warnings.push(
            `pgvector indexing warning (keyword retrieval still available): ${
              idxErr instanceof Error ? idxErr.message : String(idxErr)
            }`
          );
        }
      } else {
        try {
          await runPythonStdin(
            "index",
            {
              project_id: src.project_id,
              source_id: src.id,
              chunks,
              ollama_url: endpointValidation.normalizedUrl,
              chroma_dir: resolveChromaDir(),
              embedding_model: DEFAULT_EMBEDDING_MODEL,
            },
            ollamaApiKey
          );
        } catch (idxErr) {
          finalStatus = "Partially Completed";
          warnings.push(
            `Vector indexing warning (keyword retrieval still available): ${
              idxErr instanceof Error ? idxErr.message : String(idxErr)
            }`
          );
        }
      }
    }

    await updateSourceAndJobStatus(src.id, jobId, {
      processing_status: finalStatus,
      extraction_status: extraction.status,
      job_status: finalStatus,
      warnings,
      external_job_id: extraction.external_job_id,
      current_stage: finalStatus,
      progress_pct: 100,
      completed_at: new Date().toISOString(),
      claim_token: claimToken,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Pipeline failed.";
    await updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Failed",
      extraction_status: "Failed",
      job_status: "Failed",
      error_status: msg,
      current_stage: "Failed",
      progress_pct: 100,
      completed_at: new Date().toISOString(),
      claim_token: claimToken,
    });
  } finally {
    clearInterval(heartbeatTimer);
    for (const tmpPath of tempPathsToDelete) {
      try {
        if (fs.existsSync(tmpPath)) {
          fs.unlinkSync(tmpPath);
        }
      } catch {
        // best-effort temp cleanup
      }
    }
    triggerProjectCloudSync(src.project_id);
  }
}

export function shouldUseRemoteLocalWorker(mode: "online" | "offline"): boolean {
  return (
    mode === "offline" &&
    (isCloudDeployment() || process.env.BRIEFREADY_USE_REMOTE_LOCAL_WORKER === "true")
  );
}

export interface SourceRecordForPersistence {
  id: string;
  project_id: string;
  source_label: string;
  source_type: string;
}

export async function persistSourceExtractionAndChunks(
  src: SourceRecordForPersistence,
  jobId: string,
  extraction: ExtractionOutput,
  mode: "online" | "offline",
  options?: {
    skipLocalChroma?: boolean;
    vectorWarning?: string | null;
  }
): Promise<{
  chunks: Array<{
    id: string;
    chunk_text: string;
    evidence_ids: string[];
    location_metadata: LocationMetadata;
    chunk_index: number;
  }>;
  finalStatus: "Completed" | "Partially Completed" | "Failed";
  warnings: string[];
}> {
  const now = new Date().toISOString();
  const evidenceForChunking: Array<{
    evidence_id: string;
    exact_quote: string;
    location_metadata: LocationMetadata;
  }> = [];

  const chunks: Array<{
    id: string;
    chunk_text: string;
    evidence_ids: string[];
    location_metadata: LocationMetadata;
    chunk_index: number;
  }> = [];

  await withTransaction(async (tx) => {
    if (isPostgresAuthoritative()) {
      await tx
        .prepare("DELETE FROM evidence_chunk_embeddings WHERE source_id = ?")
        .run(src.id);
    }
    await tx.prepare("DELETE FROM content_blocks WHERE source_id = ?").run(src.id);
    await tx.prepare("DELETE FROM evidence_units WHERE source_id = ?").run(src.id);
    await tx.prepare("DELETE FROM evidence_chunks WHERE source_id = ?").run(src.id);

    const insertBlock = tx.prepare(
      `INSERT INTO content_blocks (
        id, source_id, project_id, content, content_type,
        page_number, paragraph_number, line_start, line_end,
        bounding_box, extraction_method, extraction_confidence, sequence_number, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertEvidence = tx.prepare(
      `INSERT INTO evidence_units (
        id, project_id, source_id, block_id, exact_quote, normalized_text,
        location_metadata, evidence_type, extraction_metadata, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const blk of extraction.blocks) {
      const blockId = `blk_${crypto.randomUUID().slice(0, 12)}`;
      await insertBlock.run(
        blockId,
        src.id,
        src.project_id,
        blk.content,
        blk.content_type,
        blk.page_number,
        blk.paragraph_number,
        blk.line_start,
        blk.line_end,
        blk.bounding_box ? JSON.stringify(blk.bounding_box) : null,
        blk.extraction_method,
        blk.extraction_confidence,
        blk.sequence_number,
        now
      );

      const statements = segmentBlockIntoStatements(blk.content);
      for (const stmt of statements) {
        const evId = `ev_${crypto.randomUUID().slice(0, 12)}`;
        const locMeta: LocationMetadata = {
          source_id: src.id,
          source_label: src.source_label,
          source_type: src.source_type,
          page_number: blk.page_number,
          paragraph_number: blk.paragraph_number,
          line_start: blk.line_start,
          line_end: blk.line_end,
          bounding_box: blk.bounding_box,
        };
        const normalized = stmt.toLowerCase().replace(/\s+/g, " ").trim();

        await insertEvidence.run(
          evId,
          src.project_id,
          src.id,
          blockId,
          stmt,
          normalized,
          JSON.stringify(locMeta),
          blk.content_type,
          JSON.stringify({
            extraction_method: blk.extraction_method,
            extraction_confidence: blk.extraction_confidence,
          }),
          now
        );

        evidenceForChunking.push({
          evidence_id: evId,
          exact_quote: stmt,
          location_metadata: locMeta,
        });
      }
    }

    await tx
      .prepare(
        `UPDATE source_extractions
         SET extracted_text = ?, extraction_method = ?, status = ?, error_message = NULL, updated_at = ?
         WHERE source_id = ?`
      )
      .run(
        extraction.blocks.map((b) => b.content).join("\n\n"),
        extraction.blocks[0]?.extraction_method || "normalized",
        extraction.status,
        now,
        src.id
      );

    let bufferTexts: string[] = [];
    let bufferEvIds: string[] = [];
    let bufferLoc: LocationMetadata | null = null;
    let chunkIdx = 0;

    for (const item of evidenceForChunking) {
      const nextLen =
        bufferTexts.join(" ").length + item.exact_quote.length + 1;
      if (bufferTexts.length > 0 && nextLen > 480) {
        chunks.push({
          id: `chk_${crypto.randomUUID().slice(0, 12)}`,
          chunk_text: bufferTexts.join(" "),
          evidence_ids: [...bufferEvIds],
          location_metadata: bufferLoc!,
          chunk_index: chunkIdx++,
        });
        bufferTexts = [bufferTexts[bufferTexts.length - 1]];
        bufferEvIds = [bufferEvIds[bufferEvIds.length - 1]];
        bufferLoc = item.location_metadata;
      }
      bufferTexts.push(item.exact_quote);
      bufferEvIds.push(item.evidence_id);
      if (!bufferLoc) bufferLoc = item.location_metadata;
    }

    if (bufferTexts.length > 0 && bufferLoc) {
      chunks.push({
        id: `chk_${crypto.randomUUID().slice(0, 12)}`,
        chunk_text: bufferTexts.join(" "),
        evidence_ids: [...bufferEvIds],
        location_metadata: bufferLoc,
        chunk_index: chunkIdx,
      });
    }

    const colName = isPostgresAuthoritative()
      ? "pgvector:evidence_chunk_embeddings"
      : `br_proj_${src.project_id.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(
          0,
          63
        );
    const embeddingModelUsed =
      mode === "online" ? "none" : DEFAULT_EMBEDDING_MODEL;
    const insertChunk = tx.prepare(
      `INSERT INTO evidence_chunks (
        id, project_id, source_id, chunk_text, evidence_ids,
        location_metadata, chunk_index, embedding_model, vector_collection, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ch of chunks) {
      await insertChunk.run(
        ch.id,
        src.project_id,
        src.id,
        ch.chunk_text,
        JSON.stringify(ch.evidence_ids),
        JSON.stringify(ch.location_metadata),
        ch.chunk_index,
        embeddingModelUsed,
        colName,
        now
      );
    }
  });

  const warnings = [...extraction.warnings];
  let finalStatus: "Completed" | "Partially Completed" | "Failed" =
    extraction.status;
  if (options?.vectorWarning) {
    finalStatus = "Partially Completed";
    warnings.push(options.vectorWarning);
  }

  if (options?.skipLocalChroma) {
    await updateSourceAndJobStatus(src.id, jobId, {
      processing_status: finalStatus,
      extraction_status: extraction.status,
      job_status: finalStatus,
      warnings,
      external_job_id: extraction.external_job_id,
      progress_pct: 100,
      current_stage: finalStatus,
      completed_at: new Date().toISOString(),
    });
  }

  return { chunks, finalStatus, warnings };
}

export async function reindexSourceVectors(
  projectId: string,
  sourceId: string
): Promise<{
  sourceId: string;
  totalChunks: number;
  indexed: number;
  failed: number;
  errors: string[];
}> {
  const db = getDb();
  const cfg = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<{
      processing_mode: "online" | "offline";
      ollama_base_url: string | null;
      encrypted_api_key: string | null;
      key_iv: string | null;
      key_auth_tag: string | null;
      has_api_key: number;
    }>(projectId);

  const mode = cfg?.processing_mode ?? "offline";
  if (mode !== "offline") {
    throw new Error(
      "Vector re-indexing requires Offline Mode (Ollama nomic-embed-text); Online Mode uses keyword retrieval explicitly."
    );
  }

  const ollamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;
  const validation = validateOllamaEndpointUrl(ollamaUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(
      validation.reason ||
        `Cannot re-index vectors because Ollama endpoint "${ollamaUrl}" is invalid or unreachable.`
    );
  }

  let ollamaApiKey = getCentralOllamaApiKey();
  if (
    cfg?.has_api_key &&
    cfg.encrypted_api_key &&
    cfg.key_iv &&
    cfg.key_auth_tag
  ) {
    try {
      ollamaApiKey = decryptSecret(
        cfg.encrypted_api_key,
        cfg.key_iv,
        cfg.key_auth_tag
      );
    } catch {
      // ignore
    }
  }

  const chunkRows = await db
    .prepare(
      `SELECT id, chunk_index, chunk_text, evidence_ids, location_metadata
       FROM evidence_chunks
       WHERE project_id = ? AND source_id = ?
       ORDER BY chunk_index ASC`
    )
    .all<{
      id: string;
      chunk_index: number;
      chunk_text: string;
      evidence_ids: string;
      location_metadata: string;
    }>(projectId, sourceId);

  if (chunkRows.length === 0) {
    return { sourceId, totalChunks: 0, indexed: 0, failed: 0, errors: [] };
  }

  if (isPostgresAuthoritative()) {
    const res = await upsertProjectChunkEmbeddings(
      projectId,
      sourceId,
      chunkRows.map((ch) => {
        let pageNum: number | null = null;
        try {
          const loc = JSON.parse(ch.location_metadata) as LocationMetadata;
          pageNum = loc.page_number ?? null;
        } catch {
          pageNum = null;
        }
        return {
          chunkId: ch.id,
          chunkIndex: ch.chunk_index,
          chunkText: ch.chunk_text,
          pageNumber: pageNum,
        };
      }),
      {
        ollamaBaseUrl: validation.normalizedUrl,
        ollamaApiKey,
        embeddingModel: DEFAULT_EMBEDDING_MODEL,
      }
    );
    return {
      sourceId,
      totalChunks: chunkRows.length,
      indexed: res.indexed,
      failed: res.failed,
      errors: res.errors,
    };
  }

  await runPythonStdin(
    "index",
    {
      project_id: projectId,
      source_id: sourceId,
      chunks: chunkRows.map((c) => ({
        id: c.id,
        chunk_text: c.chunk_text,
        evidence_ids: JSON.parse(c.evidence_ids || "[]"),
        location_metadata: JSON.parse(c.location_metadata || "{}"),
        chunk_index: c.chunk_index,
      })),
      ollama_url: validation.normalizedUrl,
      chroma_dir: resolveChromaDir(),
      embedding_model: DEFAULT_EMBEDDING_MODEL,
    },
    ollamaApiKey
  );

  return {
    sourceId,
    totalChunks: chunkRows.length,
    indexed: chunkRows.length,
    failed: 0,
    errors: [],
  };
}

export async function reindexProjectVectors(projectId: string): Promise<{
  projectId: string;
  sourcesProcessed: number;
  totalChunks: number;
  indexed: number;
  failed: number;
  errors: string[];
}> {
  const db = getDb();
  const sources = await db
    .prepare(
      "SELECT id FROM source_documents WHERE project_id = ? AND processing_status IN ('Completed', 'Partially Completed')"
    )
    .all<{ id: string }>(projectId);

  let totalChunks = 0;
  let indexed = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const src of sources) {
    const res = await reindexSourceVectors(projectId, src.id);
    totalChunks += res.totalChunks;
    indexed += res.indexed;
    failed += res.failed;
    errors.push(...res.errors);
  }

  return {
    projectId,
    sourcesProcessed: sources.length,
    totalChunks,
    indexed,
    failed,
    errors: errors.slice(0, 10),
  };
}

let pipelineQueue: Promise<void> = Promise.resolve();
const scheduledSourceJobIds = new Set<string>();

export function enqueueSourcePipeline(sourceId: string, jobId: string): boolean {
  if (scheduledSourceJobIds.has(jobId)) {
    return false;
  }
  scheduledSourceJobIds.add(jobId);
  pipelineQueue = pipelineQueue
    .then(async () => {
      const db = getDb();
      const jobRow = await db
        .prepare(
          "SELECT project_id, processing_mode FROM processing_jobs WHERE id = ?"
        )
        .get<{ project_id: string; processing_mode: "online" | "offline" }>(jobId);

      if (jobRow && shouldUseRemoteLocalWorker(jobRow.processing_mode)) {
        const now = new Date().toISOString();
        await db
          .prepare(
            `UPDATE processing_jobs
             SET execution_target = 'local_worker',
                 idempotency_key = COALESCE(idempotency_key, ?),
                 progress_stage = COALESCE(progress_stage, 'queued_for_local_worker'),
                 updated_at = ?
             WHERE id = ?`
          )
          .run(`srcjob:${sourceId}:${jobId}`, now, jobId);
        triggerProjectCloudSync(jobRow.project_id);
        return;
      }

      await runSourceIntelligencePipeline(sourceId, jobId);
    })
    .catch(() => {})
    .finally(() => {
      scheduledSourceJobIds.delete(jobId);
    });
  return true;
}

/**
 * Recovers queued and stale/interrupted source processing jobs after a process restart or lease expiry.
 * Interrupted in-flight jobs whose lease expired are reset to 'Queued' (or marked 'Failed' once attempts exhaust)
 * and re-enqueued cleanly without duplicating active jobs.
 */
export async function recoverInterruptedSourceJobs(): Promise<number> {
  const db = getDb();
  const now = new Date().toISOString();
  const rows = await db
    .prepare(
      `SELECT id, project_id, source_id, status, lease_expires_at, attempt_count, max_attempts
       FROM processing_jobs
       WHERE execution_target = 'cloud'
         AND status IN ('Queued', 'Extracting', 'Normalizing', 'Indexing')
         AND source_id IS NOT NULL
         AND (status = 'Queued' OR lease_expires_at IS NULL OR lease_expires_at <= ?)
       ORDER BY created_at ASC`
    )
    .all<{
      id: string;
      project_id: string;
      source_id: string;
      status: string;
      lease_expires_at: string | null;
      attempt_count: number;
      max_attempts: number;
    }>(now);

  if (rows.length === 0) return 0;

  const latestBySource = new Map<string, (typeof rows)[number]>();
  const supersededIds: string[] = [];

  for (const row of rows) {
    const prev = latestBySource.get(row.source_id);
    if (prev) {
      supersededIds.push(prev.id);
    }
    latestBySource.set(row.source_id, row);
  }

  for (const oldId of supersededIds) {
    await db
      .prepare(
        `UPDATE processing_jobs
         SET status = 'Failed',
             error_message = 'Superseded by newer processing job.',
             lease_expires_at = NULL,
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(now, now, oldId);
  }

  let recoveredCount = 0;
  for (const job of latestBySource.values()) {
    if (scheduledSourceJobIds.has(job.id)) continue;

    if (Number(job.attempt_count ?? 0) >= Number(job.max_attempts ?? 3)) {
      await updateSourceAndJobStatus(job.source_id, job.id, {
        processing_status: "Failed",
        extraction_status: "Failed",
        job_status: "Failed",
        error_status: "Exceeded maximum retry attempts after interruption.",
        completed_at: now,
      });
      continue;
    }

    if (job.status !== "Queued") {
      await db
        .prepare(
          `UPDATE processing_jobs
           SET status = 'Queued',
               error_message = NULL,
               lease_expires_at = NULL,
               claimed_by = NULL,
               claim_token = NULL,
               updated_at = ?
           WHERE id = ?`
        )
        .run(now, job.id);
      await db
        .prepare(
          `UPDATE source_documents
           SET processing_status = 'Queued', extraction_status = 'Queued', error_status = NULL, updated_at = ?
           WHERE id = ?`
        )
        .run(now, job.source_id);
    }

    if (enqueueSourcePipeline(job.source_id, job.id)) {
      recoveredCount += 1;
    }
  }

  if (recoveredCount > 0) {
    logStructured("info", "SourceJobRecovery", {
      recoveredCount,
      workerId: WORKER_INSTANCE_ID,
    });
  }

  return recoveredCount;
}
