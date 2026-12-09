import "dotenv/config";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_OFFLINE_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
} from "../providers.js";
import type { ExtractionOutput } from "../intelligence/types.js";
import { generateValidatedClarifications } from "../reasoning/clarifications.js";
import { OllamaReasoningAdapter } from "../reasoning/ollamaAdapter.js";
import type { AnalysisContextInput } from "../reasoning/types.js";
import { validateAndGuardAnalysis } from "../reasoning/validator.js";
import type { WorkerCapabilitiesPayload } from "../services/workerOrchestrator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_WORKER = path.resolve(__dirname, "..", "python", "intelligence_worker.py");

export interface WorkerRuntimeConfig {
  apiBaseUrl: string;
  workerToken: string;
  ollamaBaseUrl: string;
  reasoningModel: string;
  ocrModel: string;
  embeddingModel: string;
  chromaDir: string;
  pollIntervalMs: number;
  heartbeatIntervalMs: number;
  leaseSeconds: number;
}

export function loadWorkerConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env
): WorkerRuntimeConfig {
  const apiBaseUrl = (
    env.BRIEFREADY_WORKER_API_URL ||
    env.RENDER_API_BASE_URL ||
    "http://127.0.0.1:4000"
  )
    .trim()
    .replace(/\/+$/, "");
  const workerToken = (env.BRIEFREADY_WORKER_TOKEN || "").trim();
  if (!workerToken) {
    throw new Error(
      "Missing BRIEFREADY_WORKER_TOKEN. Register a worker first using `npm run worker:admin -- register --name windows-laptop`."
    );
  }
  const chromaDir = env.BRIEFREADY_CHROMA_DIR
    ? path.resolve(env.BRIEFREADY_CHROMA_DIR)
    : path.resolve(__dirname, "..", "data", "chroma");

  return {
    apiBaseUrl,
    workerToken,
    ollamaBaseUrl: (env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, ""),
    reasoningModel: (env.OLLAMA_MODEL || DEFAULT_OFFLINE_MODEL).trim(),
    ocrModel: (env.OLLAMA_OCR_MODEL || "glm-ocr:latest").trim(),
    embeddingModel: (env.OLLAMA_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL).trim(),
    chromaDir,
    pollIntervalMs: Math.max(2000, Number(env.BRIEFREADY_WORKER_POLL_MS || 4000)),
    heartbeatIntervalMs: Math.max(5000, Number(env.BRIEFREADY_WORKER_HEARTBEAT_MS || 15000)),
    leaseSeconds: Math.max(60, Number(env.BRIEFREADY_WORKER_LEASE_SECONDS || 120)),
  };
}

function logInfo(event: string, data?: Record<string, unknown>) {
  console.info(
    "[BriefReady:LocalWorker]",
    JSON.stringify({ ts: new Date().toISOString(), event, ...(data ?? {}) })
  );
}

function logWarn(event: string, data?: Record<string, unknown>) {
  console.warn(
    "[BriefReady:LocalWorker]",
    JSON.stringify({ ts: new Date().toISOString(), event, ...(data ?? {}) })
  );
}

function runPythonWorker(cmd: string, payload: unknown): Promise<Record<string, unknown>> {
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
        const lines = stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (lines[i].startsWith("{")) {
            resolve(JSON.parse(lines[i]) as Record<string, unknown>);
            return;
          }
        }
        resolve(JSON.parse(stdout || "{}") as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

async function checkPythonDependencies(): Promise<{
  pythonReady: boolean;
  ocrReady: boolean;
  chromadbReady: boolean;
  error?: string;
}> {
  return new Promise((resolve) => {
    const child = spawn(
      "python",
      [
        "-c",
        "import json, fitz, docx; ok_chroma=True\ntry:\n import chromadb\nexcept Exception:\n ok_chroma=False\nprint(json.dumps({'python':True,'ocr':True,'chromadb':ok_chroma}))",
      ],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d.toString()));
    child.stderr.on("data", (d) => (err += d.toString()));
    child.on("error", (e) =>
      resolve({ pythonReady: false, ocrReady: false, chromadbReady: false, error: e.message })
    );
    child.on("close", (code) => {
      if (code !== 0) {
        resolve({ pythonReady: false, ocrReady: false, chromadbReady: false, error: err.trim() });
        return;
      }
      try {
        const parsed = JSON.parse(out.trim()) as {
          python?: boolean;
          ocr?: boolean;
          chromadb?: boolean;
        };
        resolve({
          pythonReady: Boolean(parsed.python),
          ocrReady: Boolean(parsed.ocr),
          chromadbReady: Boolean(parsed.chromadb),
        });
      } catch (e) {
        resolve({
          pythonReady: false,
          ocrReady: false,
          chromadbReady: false,
          error: e instanceof Error ? e.message : "Python check failed",
        });
      }
    });
  });
}

export async function collectLocalWorkerCapabilities(
  cfg: WorkerRuntimeConfig
): Promise<WorkerCapabilitiesPayload> {
  let ollamaReachable = false;
  let installed: string[] = [];
  let healthError: string | null = null;

  try {
    const res = await fetch(`${cfg.ollamaBaseUrl}/api/tags`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      ollamaReachable = true;
      const body = (await res.json()) as {
        models?: Array<{ name?: string; model?: string }>;
      };
      installed = (body.models ?? [])
        .map((m) => m.name || m.model || "")
        .filter(Boolean);
    } else {
      healthError = `Ollama /api/tags returned HTTP ${res.status}`;
    }
  } catch (err) {
    healthError = err instanceof Error ? err.message : "Ollama unreachable";
  }

  const hasModel = (target: string) =>
    installed.some(
      (n) =>
        n.toLowerCase() === target.toLowerCase() ||
        n.toLowerCase().startsWith(`${target.toLowerCase().split(":")[0]}:`)
    );

  const reasoningOk = ollamaReachable && hasModel(cfg.reasoningModel);
  const ocrOk = ollamaReachable && hasModel(cfg.ocrModel);
  const embeddingOk = ollamaReachable && hasModel(cfg.embeddingModel);

  const missing: string[] = [];
  if (ollamaReachable) {
    if (!reasoningOk) missing.push(cfg.reasoningModel);
    if (!ocrOk) missing.push(cfg.ocrModel);
    if (!embeddingOk) missing.push(cfg.embeddingModel);
  }
  if (missing.length > 0 && !healthError) {
    healthError = `Missing required Ollama models: ${missing.join(", ")}`;
  }

  const py = await checkPythonDependencies();
  if (!py.pythonReady && !healthError) {
    healthError = py.error || "Python PDF/DOCX dependencies unavailable";
  }

  return {
    ollama_reachable: ollamaReachable,
    ollama_url: cfg.ollamaBaseUrl,
    models: {
      reasoning: reasoningOk,
      ocr: ocrOk,
      embedding: embeddingOk,
      installed,
    },
    python_ready: py.pythonReady,
    ocr_ready: py.ocrReady,
    chromadb_ready: py.chromadbReady,
    concurrency: 1,
    host_os: `${os.platform()}-${os.release()}`,
    worker_version: "1.0.0",
    last_health_error: healthError,
  };
}

async function workerApiFetch(
  cfg: WorkerRuntimeConfig,
  endpoint: string,
  method: "GET" | "POST",
  body?: unknown
): Promise<Response> {
  return fetch(`${cfg.apiBaseUrl}${endpoint}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.workerToken}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
}

async function executeSourceJob(
  cfg: WorkerRuntimeConfig,
  job: Record<string, unknown>,
  abortController: AbortController
): Promise<void> {
  const jobId = String(job.job_id);
  const projectId = String(job.project_id);
  const leaseToken = String(job.lease_token);
  const source = job.source as {
    id: string;
    source_label: string;
    original_filename: string | null;
    source_type: string;
    mime_type: string;
    raw_text: string | null;
    signed_download_url: string | null;
  };

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `brw-${jobId}-`));
  try {
    let localFilePath: string | null = null;
    if (source.signed_download_url) {
      await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/progress`, "POST", {
        job_type: "source",
        lease_token: leaseToken,
        status: "Extracting",
        progress_percent: 15,
        progress_stage: "downloading_private_source",
      });
      const dl = await fetch(source.signed_download_url, {
        signal: abortController.signal,
      });
      if (!dl.ok) {
        throw new Error(`Failed to download source file (${dl.status}).`);
      }
      const ext = path.extname(source.original_filename || "") || ".bin";
      localFilePath = path.join(tempDir, `${source.id}${ext}`);
      const buf = Buffer.from(await dl.arrayBuffer());
      fs.writeFileSync(localFilePath, buf);
    }

    await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/progress`, "POST", {
      job_type: "source",
      lease_token: leaseToken,
      status: "Extracting",
      progress_percent: 40,
      progress_stage: "extracting_content",
    });

    let extraction: ExtractionOutput;
    if (
      source.source_type === "whatsapp" ||
      source.source_type === "pasted_text" ||
      (!localFilePath && source.raw_text)
    ) {
      const text = (source.raw_text || "").trim();
      extraction = text
        ? {
            status: "Completed",
            blocks: [
              {
                content: text,
                content_type: "message",
                page_number: null,
                paragraph_number: 1,
                line_start: 1,
                line_end: text.split(/\r?\n/).length,
                bounding_box: null,
                extraction_method: "direct_text",
                extraction_confidence: 1.0,
                sequence_number: 1,
              },
            ],
            warnings: [],
            error: null,
          }
        : {
            status: "Failed",
            blocks: [],
            warnings: [],
            error: "Empty pasted text source.",
          };
    } else if (localFilePath) {
      const pyRes = await runPythonWorker("extract", {
        file_path: localFilePath,
        source_type: source.source_type,
        ollama_url: cfg.ollamaBaseUrl,
        ocr_model: cfg.ocrModel,
      });
      extraction = {
        status: (pyRes.status as ExtractionOutput["status"]) || "Failed",
        blocks: (pyRes.blocks as ExtractionOutput["blocks"]) || [],
        warnings: (pyRes.warnings as string[]) || [],
        error: typeof pyRes.error === "string" ? pyRes.error : null,
      };
    } else {
      throw new Error("Source has neither downloadable file nor raw_text.");
    }

    if (extraction.status === "Failed") {
      await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/complete`, "POST", {
        job_type: "source",
        lease_token: leaseToken,
        result: { extraction },
      });
      return;
    }

    await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/progress`, "POST", {
      job_type: "source",
      lease_token: leaseToken,
      status: "Indexing",
      progress_percent: 75,
      progress_stage: "indexing_chromadb_embeddings",
    });

    let vectorWarning: string | null = null;
    try {
      const chunksForIndex: Array<{
        id: string;
        chunk_text: string;
        evidence_ids: string[];
        location_metadata: Record<string, unknown>;
        chunk_index: number;
      }> = [];
      let chunkIdx = 0;

      for (const b of extraction.blocks) {
        const lines = b.content
          .split(/\r?\n+|(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        let buf = "";
        for (const piece of lines.length > 0 ? lines : [b.content]) {
          if (buf && buf.length + piece.length + 1 > 480) {
            chunksForIndex.push({
              id: `chk_${crypto.randomUUID().slice(0, 12)}`,
              chunk_text: buf,
              evidence_ids: [`ev_local_${chunkIdx + 1}`],
              location_metadata: {
                source_id: source.id,
                source_label: source.source_label,
                source_type: source.source_type,
                page_number: b.page_number,
                paragraph_number: b.paragraph_number,
                line_start: b.line_start,
                line_end: b.line_end,
                bounding_box: b.bounding_box,
              },
              chunk_index: chunkIdx++,
            });
            buf = piece;
          } else {
            buf = buf ? `${buf} ${piece}` : piece;
          }
        }
        if (buf) {
          chunksForIndex.push({
            id: `chk_${crypto.randomUUID().slice(0, 12)}`,
            chunk_text: buf,
            evidence_ids: [`ev_local_${chunkIdx + 1}`],
            location_metadata: {
              source_id: source.id,
              source_label: source.source_label,
              source_type: source.source_type,
              page_number: b.page_number,
              paragraph_number: b.paragraph_number,
              line_start: b.line_start,
              line_end: b.line_end,
              bounding_box: b.bounding_box,
            },
            chunk_index: chunkIdx++,
          });
        }
      }

      await runPythonWorker("index", {
        project_id: projectId,
        source_id: source.id,
        chunks: chunksForIndex,
        ollama_url: cfg.ollamaBaseUrl,
        chroma_dir: cfg.chromaDir,
        embedding_model: cfg.embeddingModel,
      });
    } catch (idxErr) {
      vectorWarning = `Vector indexing warning: ${
        idxErr instanceof Error ? idxErr.message : String(idxErr)
      }`;
    }

    await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/complete`, "POST", {
      job_type: "source",
      lease_token: leaseToken,
      result: { extraction, vector_warning: vectorWarning },
    });
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
}

async function executeAnalysisJob(
  cfg: WorkerRuntimeConfig,
  job: Record<string, unknown>,
  abortController: AbortController
): Promise<void> {
  const jobId = String(job.job_id);
  const leaseToken = String(job.lease_token);
  const project = job.project as {
    id: string;
    name: string;
    category: string | null;
    description: string | null;
  };
  const sources = (job.sources as Array<{
    id: string;
    source_label: string;
    source_type: string;
    processing_status: string;
    extraction_status: string;
    error_status: string | null;
    raw_text: string | null;
  }>) ?? [];
  const evidenceUnits = (job.evidence_units as Array<{
    id: string;
    source_id: string;
    block_id?: string;
    exact_quote: string;
    location_metadata: string;
    evidence_type: string;
  }>) ?? [];

  const sendProgress = async (
    status: string,
    progressPercent: number,
    progressStage: string
  ) => {
    const res = await workerApiFetch(
      cfg,
      `/api/worker/jobs/${jobId}/progress`,
      "POST",
      {
        job_type: "analysis",
        lease_token: leaseToken,
        status,
        progress_percent: progressPercent,
        progress_stage: progressStage,
        lease_seconds: cfg.leaseSeconds,
      }
    );
    if (res.status === 409) {
      abortController.abort(new Error("Job cancelled by user."));
      throw new Error("Analysis was cancelled.");
    }
  };

  await sendProgress("retrieving_evidence", 20, "assembling_multisource_context");

  const parsedEvidence = evidenceUnits.map((u) => {
    let loc: Record<string, unknown> = {};
    try {
      loc = JSON.parse(u.location_metadata);
    } catch {
      loc = {};
    }
    return {
      id: u.id,
      source_id: u.source_id,
      block_id: u.block_id || "",
      exact_quote: u.exact_quote,
      location_metadata: loc,
      evidence_type: u.evidence_type,
    };
  });

  const eligibleSources = sources.filter(
    (s) => s.raw_text && s.raw_text.trim().length > 0
  );
  if (eligibleSources.length === 0) {
    throw new Error("No extracted source content available for analysis.");
  }

  const contextInput: AnalysisContextInput = {
    projectId: project.id,
    projectName: project.name,
    projectCategory: project.category,
    projectDescription: project.description,
    sources: eligibleSources.map((s) => ({
      id: s.id,
      source_label: s.source_label,
      source_type: s.source_type,
      raw_text: s.raw_text || "",
    })),
    evidenceUnits: parsedEvidence.map((e) => ({
      id: e.id,
      source_id: e.source_id,
      block_id: e.block_id,
      exact_quote: e.exact_quote,
      location_metadata: e.location_metadata,
    })),
    ragPassages: [],
  };

  const modelId =
    typeof job.model_identifier === "string" && job.model_identifier.trim()
      ? job.model_identifier.trim()
      : cfg.reasoningModel;

  const adapter = new OllamaReasoningAdapter(cfg.ollamaBaseUrl, modelId);

  // Extend lease while Ollama streams long inference
  const leaseKeepalive = setInterval(() => {
    void sendProgress("analyzing", 55, "ollama_reasoning_streaming").catch(() => {});
  }, Math.min(cfg.heartbeatIntervalMs, 30_000));

  try {
    await sendProgress("analyzing", 45, "running_ollama_qwen3");
    const rawAnalysis = await adapter.analyze_requirements(contextInput, {
      signal: abortController.signal,
    });

    await sendProgress("validating", 75, "validating_evidence_citations");
    const validated = validateAndGuardAnalysis(rawAnalysis, contextInput);

    await sendProgress(
      "generating_clarifications",
      88,
      "generating_clarifications"
    );
    const clarStage = await generateValidatedClarifications({
      requirements: validated.requirements,
      adapter,
      previousClarifications: [],
      signal: abortController.signal,
    });

    const sourceCoverage = eligibleSources.map((s) => ({
      source_id: s.id,
      source_label: s.source_label,
      source_type: s.source_type,
      included: true,
      evidence_count: parsedEvidence.filter((e) => e.source_id === s.id).length,
      character_count: (s.raw_text || "").length,
    }));

    await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/complete`, "POST", {
      job_type: "analysis",
      lease_token: leaseToken,
      result: {
        validated,
        clar_stage: clarStage,
        included_source_ids: eligibleSources.map((s) => s.id),
        source_coverage: sourceCoverage,
      },
    });
  } finally {
    clearInterval(leaseKeepalive);
  }
}

export async function runLocalWorkerLoop(cfg: WorkerRuntimeConfig): Promise<void> {
  let stopping = false;
  let activeAbort: AbortController | null = null;
  let backoffMs = cfg.pollIntervalMs;

  const onShutdown = (sig: string) => {
    logInfo("shutdown_requested", { signal: sig });
    stopping = true;
    activeAbort?.abort(new Error(`Worker shutting down (${sig})`));
  };
  process.on("SIGINT", () => onShutdown("SIGINT"));
  process.on("SIGTERM", () => onShutdown("SIGTERM"));

  logInfo("worker_starting", {
    apiBaseUrl: cfg.apiBaseUrl,
    ollamaBaseUrl: cfg.ollamaBaseUrl,
    reasoningModel: cfg.reasoningModel,
    ocrModel: cfg.ocrModel,
    embeddingModel: cfg.embeddingModel,
  });

  while (!stopping) {
    try {
      const caps = await collectLocalWorkerCapabilities(cfg);
      const hb = await workerApiFetch(cfg, "/api/worker/heartbeat", "POST", {
        capabilities: caps,
        busy: false,
      });
      if (!hb.ok) {
        throw new Error(`Heartbeat rejected (${hb.status})`);
      }

      backoffMs = cfg.pollIntervalMs;

      if (!caps.ollama_reachable || !caps.models?.reasoning) {
        logWarn("ollama_or_model_not_ready", {
          error: caps.last_health_error,
          models: caps.models,
        });
        await new Promise((r) => setTimeout(r, cfg.pollIntervalMs * 2));
        continue;
      }

      const claimRes = await workerApiFetch(cfg, "/api/worker/jobs/claim", "POST", {
        lease_seconds: cfg.leaseSeconds,
      });
      if (!claimRes.ok) {
        throw new Error(`Claim failed (${claimRes.status})`);
      }
      const { job } = (await claimRes.json()) as {
        job: Record<string, unknown> | null;
      };

      if (!job) {
        await new Promise((r) => setTimeout(r, cfg.pollIntervalMs));
        continue;
      }

      const jobId = String(job.job_id);
      const jobType = String(job.job_type) as "source" | "analysis";
      const leaseToken = String(job.lease_token);
      logInfo("job_claimed", { jobId, jobType, projectId: job.project_id });

      activeAbort = new AbortController();
      try {
        if (jobType === "source") {
          await executeSourceJob(cfg, job, activeAbort);
        } else {
          await executeAnalysisJob(cfg, job, activeAbort);
        }
        logInfo("job_completed", { jobId, jobType });
      } catch (jobErr) {
        const msg = jobErr instanceof Error ? jobErr.message : String(jobErr);
        logWarn("job_failed", { jobId, jobType, error: msg });
        await workerApiFetch(cfg, `/api/worker/jobs/${jobId}/fail`, "POST", {
          job_type: jobType,
          lease_token: leaseToken,
          error_message: msg,
          retryable: !/cancelled/i.test(msg),
        }).catch(() => undefined);
      } finally {
        activeAbort = null;
      }
    } catch (err) {
      logWarn("poll_cycle_error", {
        error: err instanceof Error ? err.message : String(err),
        retryInMs: backoffMs,
      });
      await new Promise((r) => setTimeout(r, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 30_000);
    }
  }

  logInfo("worker_stopped");
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const cfg = loadWorkerConfigFromEnv();
  void runLocalWorkerLoop(cfg);
}
