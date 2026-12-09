import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { triggerProjectCloudSync } from "../cloudSync.js";
import { decryptSecret } from "../crypto.js";
import { DATA_DIR, getDb, getEffectiveDbPath } from "../db.js";
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  getCentralSarvamApiKey,
  isCloudDeployment,
  isLoopbackUrl,
} from "../providers.js";
import {
  downloadPrivateStorageObject,
  isSupabaseConfigured,
} from "../supabase.js";
import { parseWithSarvamDocAi } from "./sarvamDocAi.js";
import type {
  ExtractionOutput,
  LocationMetadata,
  NormalizedBlock,
} from "./types.js";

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

function runPythonStdin(cmd: string, payload: unknown): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const child = spawn("python", [PYTHON_WORKER, cmd], {
      stdio: ["pipe", "pipe", "pipe"],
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
}) {
  return runPythonStdin("query", {
    ...payload,
    chroma_dir: resolveChromaDir(),
    embedding_model: DEFAULT_EMBEDDING_MODEL,
  });
}

export async function deleteSourceFromVectorIndex(
  projectId: string,
  sourceId: string
): Promise<void> {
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

export function updateSourceAndJobStatus(
  sourceId: string,
  jobId: string,
  status: {
    processing_status: string;
    extraction_status: string;
    job_status: string;
    error_status?: string | null;
    warnings?: string[];
    external_job_id?: string | null;
  }
) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE source_documents
     SET processing_status = ?, extraction_status = ?, error_status = ?, warnings_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    status.processing_status,
    status.extraction_status,
    status.error_status ?? null,
    status.warnings ? JSON.stringify(status.warnings) : null,
    now,
    sourceId
  );

  db.prepare(
    `UPDATE processing_jobs
     SET status = ?, error_message = ?, external_job_id = COALESCE(?, external_job_id), updated_at = ?
     WHERE id = ?`
  ).run(
    status.job_status,
    status.error_status ?? null,
    status.external_job_id ?? null,
    now,
    jobId
  );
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
  const src = db
    .prepare("SELECT * FROM source_documents WHERE id = ?")
    .get(sourceId) as
    | {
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
      }
    | undefined;

  if (!src) return;

  const jobRow = db
    .prepare("SELECT status FROM processing_jobs WHERE id = ?")
    .get(jobId) as { status: string } | undefined;
  if (jobRow && ["Completed", "Partially Completed", "Failed", "Cancelled"].includes(jobRow.status)) {
    return;
  }

  const cfg = db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get(src.project_id) as
    | {
        processing_mode: "online" | "offline";
        ollama_base_url: string | null;
        encrypted_api_key: string | null;
        key_iv: string | null;
        key_auth_tag: string | null;
        has_api_key: number;
      }
    | undefined;

  const mode = cfg?.processing_mode ?? "offline";
  const ollamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;

  const tempPathsToDelete = new Set<string>();
  let workingFilePath: string | null = null;

  try {
    // Stage 1: Extracting
    updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Extracting",
      extraction_status: "Extracting",
      job_status: "Extracting",
    });

    if (src.source_type !== "message") {
      if (src.storage_path && fs.existsSync(src.storage_path)) {
        workingFilePath = src.storage_path;
        // Once authoritative copy lives in Supabase Storage, local upload is temporary
        if (src.storage_bucket && src.storage_object_path && isSupabaseConfigured()) {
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

    let extraction: ExtractionOutput;

    if (src.source_type === "message") {
      extraction = extractPastedMessageBlocks(src.raw_text || "");
    } else if (!workingFilePath) {
      extraction = {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: "Stored file is unavailable locally and in private cloud storage.",
      };
    } else if (mode === "online") {
      if (src.source_type === "txt") {
        // TXT can be safely decoded without Ollama or external Document AI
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
        // Online Mode: Use Sarvam Document AI exclusively (never fall back silently to Ollama)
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
              "Online Mode requires a Sarvam API subscription key (SARVAM_API_KEY) configured on the backend.",
          };
        } else {
          extraction = await parseWithSarvamDocAi({
            filePath: workingFilePath,
            filename: src.original_filename || src.source_label,
            mimeType: src.mime_type,
            apiKey,
            onJobCreated: (extId) => {
              db.prepare(
                "UPDATE processing_jobs SET external_job_id = ? WHERE id = ?"
              ).run(extId, jobId);
            },
          });
        }
      }
    } else {
      // Offline Mode: Local Python extraction & GLM OCR (never calls Sarvam)
      if (
        (src.source_type === "image" || src.source_type === "pdf") &&
        isCloudDeployment() &&
        isLoopbackUrl(ollamaUrl)
      ) {
        if (src.source_type === "image") {
          extraction = {
            status: "Failed",
            blocks: [],
            warnings: [],
            error: `Offline Mode OCR is unavailable in cloud deployments because local Ollama (${ollamaUrl}) is not reachable from the server. Switch to Online Mode (Sarvam AI).`,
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
            { maxBuffer: 10 * 1024 * 1024 }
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
            ollamaUrl,
          ],
          { maxBuffer: 10 * 1024 * 1024 }
        );
        extraction = parseWorkerJson<ExtractionOutput>(stdout);
      }
    }

    if (extraction.status === "Failed" && extraction.blocks.length === 0) {
      updateSourceAndJobStatus(src.id, jobId, {
        processing_status: "Failed",
        extraction_status: "Failed",
        job_status: "Failed",
        error_status: extraction.error || "Extraction failed.",
        warnings: extraction.warnings,
        external_job_id: extraction.external_job_id,
      });
      return;
    }

    // Stage 2: Normalizing & Segmenting Evidence Units
    updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Normalizing",
      extraction_status: "Normalizing",
      job_status: "Normalizing",
      warnings: extraction.warnings,
      external_job_id: extraction.external_job_id,
    });

    const persisted = persistSourceExtractionAndChunks(
      src,
      jobId,
      extraction,
      mode
    );
    const chunks = persisted.chunks;
    const warnings = [...persisted.warnings];
    let finalStatus = persisted.finalStatus;

    // Stage 3: Chunking & Indexing (ChromaDB + nomic-embed-text)
    updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Indexing",
      extraction_status: extraction.status,
      job_status: "Indexing",
      warnings,
    });

    if (mode === "offline") {
      if (isCloudDeployment() && isLoopbackUrl(ollamaUrl)) {
        finalStatus = "Partially Completed";
        warnings.push(
          `Offline vector indexing skipped: local Ollama (${ollamaUrl}) is unreachable from cloud deployment.`
        );
      } else {
        try {
          await runPythonStdin("index", {
            project_id: src.project_id,
            source_id: src.id,
            chunks,
            ollama_url: ollamaUrl,
            chroma_dir: resolveChromaDir(),
            embedding_model: DEFAULT_EMBEDDING_MODEL,
          });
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

    updateSourceAndJobStatus(src.id, jobId, {
      processing_status: finalStatus,
      extraction_status: extraction.status,
      job_status: finalStatus,
      warnings,
      external_job_id: extraction.external_job_id,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Pipeline failed.";
    updateSourceAndJobStatus(src.id, jobId, {
      processing_status: "Failed",
      extraction_status: "Failed",
      job_status: "Failed",
      error_status: msg,
    });
  } finally {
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

export function persistSourceExtractionAndChunks(
  src: SourceRecordForPersistence,
  jobId: string,
  extraction: ExtractionOutput,
  mode: "online" | "offline",
  options?: {
    skipLocalChroma?: boolean;
    vectorWarning?: string | null;
  }
): {
  chunks: Array<{
    id: string;
    chunk_text: string;
    evidence_ids: string[];
    location_metadata: LocationMetadata;
    chunk_index: number;
  }>;
  finalStatus: "Completed" | "Partially Completed" | "Failed";
  warnings: string[];
} {
  const db = getDb();
  const now = new Date().toISOString();
  const evidenceForChunking: Array<{
    evidence_id: string;
    exact_quote: string;
    location_metadata: LocationMetadata;
  }> = [];

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM content_blocks WHERE source_id = ?").run(src.id);
    db.prepare("DELETE FROM evidence_units WHERE source_id = ?").run(src.id);
    db.prepare("DELETE FROM evidence_chunks WHERE source_id = ?").run(src.id);

    const insertBlock = db.prepare(
      `INSERT INTO content_blocks (
        id, source_id, project_id, content, content_type,
        page_number, paragraph_number, line_start, line_end,
        bounding_box, extraction_method, extraction_confidence, sequence_number, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertEvidence = db.prepare(
      `INSERT INTO evidence_units (
        id, project_id, source_id, block_id, exact_quote, normalized_text,
        location_metadata, evidence_type, extraction_metadata, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const blk of extraction.blocks) {
      const blockId = `blk_${crypto.randomUUID().slice(0, 12)}`;
      insertBlock.run(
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

        insertEvidence.run(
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

    db.prepare(
      `UPDATE source_extractions
       SET extracted_text = ?, extraction_method = ?, status = ?, error_message = NULL, updated_at = ?
       WHERE source_id = ?`
    ).run(
      extraction.blocks.map((b) => b.content).join("\n\n"),
      extraction.blocks[0]?.extraction_method || "normalized",
      extraction.status,
      now,
      src.id
    );

    const chunks: Array<{
      id: string;
      chunk_text: string;
      evidence_ids: string[];
      location_metadata: LocationMetadata;
      chunk_index: number;
    }> = [];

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

    const colName = `br_proj_${src.project_id.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(
      0,
      63
    );
    const embeddingModelUsed =
      mode === "online" ? "none" : DEFAULT_EMBEDDING_MODEL;
    const insertChunk = db.prepare(
      `INSERT INTO evidence_chunks (
        id, project_id, source_id, chunk_text, evidence_ids,
        location_metadata, chunk_index, embedding_model, vector_collection, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ch of chunks) {
      insertChunk.run(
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

    db.exec("COMMIT");

    const warnings = [...extraction.warnings];
    let finalStatus: "Completed" | "Partially Completed" | "Failed" =
      extraction.status;
    if (options?.vectorWarning) {
      finalStatus = "Partially Completed";
      warnings.push(options.vectorWarning);
    }

    if (options?.skipLocalChroma) {
      updateSourceAndJobStatus(src.id, jobId, {
        processing_status: finalStatus,
        extraction_status: extraction.status,
        job_status: finalStatus,
        warnings,
        external_job_id: extraction.external_job_id,
      });
    }

    return { chunks, finalStatus, warnings };
  } catch (dbErr) {
    db.exec("ROLLBACK");
    throw dbErr;
  }
}

let pipelineQueue: Promise<void> = Promise.resolve();
const scheduledSourceJobIds = new Set<string>();

export function enqueueSourcePipeline(sourceId: string, jobId: string): boolean {
  const db = getDb();
  const jobRow = db
    .prepare(
      "SELECT project_id, processing_mode FROM processing_jobs WHERE id = ?"
    )
    .get(jobId) as { project_id: string; processing_mode: "online" | "offline" } | undefined;

  if (jobRow && shouldUseRemoteLocalWorker(jobRow.processing_mode)) {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE processing_jobs
       SET execution_target = 'local_worker',
           idempotency_key = COALESCE(idempotency_key, ?),
           progress_stage = COALESCE(progress_stage, 'queued_for_local_worker'),
           updated_at = ?
       WHERE id = ?`
    ).run(`srcjob:${sourceId}:${jobId}`, now, jobId);
    triggerProjectCloudSync(jobRow.project_id);
    return true;
  }

  if (scheduledSourceJobIds.has(jobId)) {
    return false;
  }
  scheduledSourceJobIds.add(jobId);
  pipelineQueue = pipelineQueue
    .then(() => runSourceIntelligencePipeline(sourceId, jobId))
    .catch(() => {})
    .finally(() => {
      scheduledSourceJobIds.delete(jobId);
    });
  return true;
}

/**
 * Recovers queued and interrupted source processing jobs after a process restart.
 * Interrupted in-flight jobs are reset to 'Queued' (never marked successful) and
 * re-enqueued once without duplicating active jobs.
 */
export function recoverInterruptedSourceJobs(): number {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, project_id, source_id, status
       FROM processing_jobs
       WHERE execution_target = 'cloud'
         AND status IN ('Queued', 'Extracting', 'Normalizing', 'Indexing')
         AND source_id IS NOT NULL
       ORDER BY created_at ASC`
    )
    .all() as Array<{
    id: string;
    project_id: string;
    source_id: string;
    status: string;
  }>;

  if (rows.length === 0) return 0;

  const latestBySource = new Map<
    string,
    { id: string; project_id: string; source_id: string; status: string }
  >();
  const supersededIds: string[] = [];

  for (const row of rows) {
    const prev = latestBySource.get(row.source_id);
    if (prev) {
      supersededIds.push(prev.id);
    }
    latestBySource.set(row.source_id, row);
  }

  const now = new Date().toISOString();
  for (const oldId of supersededIds) {
    db.prepare(
      `UPDATE processing_jobs
       SET status = 'Failed',
           error_message = 'Superseded by newer processing job.',
           updated_at = ?
       WHERE id = ?`
    ).run(now, oldId);
  }

  let recoveredCount = 0;
  for (const job of latestBySource.values()) {
    if (scheduledSourceJobIds.has(job.id)) continue;

    if (job.status !== "Queued") {
      db.prepare(
        `UPDATE processing_jobs
         SET status = 'Queued', error_message = NULL, updated_at = ?
         WHERE id = ?`
      ).run(now, job.id);
      db.prepare(
        `UPDATE source_documents
         SET processing_status = 'Queued', extraction_status = 'Queued', error_status = NULL, updated_at = ?
         WHERE id = ?`
      ).run(now, job.source_id);
    }

    if (enqueueSourcePipeline(job.source_id, job.id)) {
      recoveredCount += 1;
    }
  }

  return recoveredCount;
}
