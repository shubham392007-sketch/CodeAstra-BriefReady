import crypto from "node:crypto";
import {
  hydratePendingWorkerJobsFromCloud,
  hydrateLocalWorkersFromCloud,
  syncLocalWorkerToCloud,
  syncProjectToCloud,
  triggerProjectCloudSync,
} from "../cloudSync.js";
import { getDb } from "../db.js";
import {
  persistSourceExtractionAndChunks,
  updateSourceAndJobStatus,
} from "../intelligence/pipeline.js";
import type { ExtractionOutput } from "../intelligence/types.js";
import { DEFAULT_OFFLINE_MODEL } from "../providers.js";
import {
  type ValidatedAnalysisOutput,
  validateAndGuardAnalysis,
} from "../reasoning/validator.js";
import { persistCompletedAnalysisOutcome } from "../reasoning/engine.js";
import type {
  AnalysisContextInput,
  RawAnalysisPayload,
} from "../reasoning/types.js";
import { generateValidatedClarifications } from "../reasoning/clarifications.js";
import { OllamaReasoningAdapter } from "../reasoning/ollamaAdapter.js";
import {
  BUCKET_ORIGINALS,
  createPrivateSignedUrl,
  isSupabaseConfigured,
} from "../supabase.js";

const WORKER_HEARTBEAT_STALE_MS = 60_000;
const DEFAULT_LEASE_SECONDS = 120;
const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes narrow TTL for worker download

export interface WorkerCapabilitiesPayload {
  ollama_reachable?: boolean;
  ollama_url?: string;
  models?: {
    reasoning?: boolean;
    ocr?: boolean;
    embedding?: boolean;
    installed?: string[];
  };
  python_ready?: boolean;
  ocr_ready?: boolean;
  chromadb_ready?: boolean;
  concurrency?: number;
  host_os?: string;
  worker_version?: string;
  last_health_error?: string | null;
}

export interface LocalWorkerRecord {
  id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  status: "online" | "busy" | "offline" | "revoked";
  capabilities_json: string;
  active_job_id: string | null;
  active_job_type: string | null;
  last_heartbeat_at: string | null;
  last_seen_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkerAvailabilitySummary {
  state: "online" | "busy" | "offline" | "unavailable";
  label: string;
  detail: string;
  active_workers: number;
  busy_workers: number;
  queued_source_jobs: number;
  queued_analysis_jobs: number;
  running_jobs: number;
  last_seen_at: string | null;
  models_ready: boolean;
  missing_models: string[];
}

export function hashWorkerToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

export function generateWorkerToken(): {
  plaintextToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const plaintextToken = `brw_${crypto.randomBytes(32).toString("hex")}`;
  return {
    plaintextToken,
    tokenHash: hashWorkerToken(plaintextToken),
    tokenPrefix: plaintextToken.slice(0, 12),
  };
}

export function isWorkerAdminAuthorized(providedSecret: string | undefined): boolean {
  const configured = (process.env.BRIEFREADY_WORKER_ADMIN_SECRET || "").trim();
  if (!configured || !providedSecret) return false;
  const a = Buffer.from(configured, "utf8");
  const b = Buffer.from(providedSecret.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function registerWorker(name: string): Promise<{
  worker: Omit<LocalWorkerRecord, "token_hash">;
  token: string;
}> {
  const trimmedName = (name || "").trim();
  if (!trimmedName) {
    throw new Error("Worker name is required.");
  }
  const db = getDb();
  const id = `wrk_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const { plaintextToken, tokenHash, tokenPrefix } = generateWorkerToken();

  await db.prepare(
    `INSERT INTO local_workers (
      id, name, token_hash, token_prefix, status, capabilities_json,
      active_job_id, active_job_type, last_heartbeat_at, last_seen_at,
      revoked_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'offline', '{}', NULL, NULL, NULL, NULL, NULL, ?, ?)`
  ).run(id, trimmedName, tokenHash, tokenPrefix, now, now);

  await syncLocalWorkerToCloud(id);
  const row = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(id)) as unknown as LocalWorkerRecord;
  return {
    worker: sanitizeWorkerRecord(row),
    token: plaintextToken,
  };
}

export async function rotateWorkerToken(workerId: string): Promise<{
  worker: Omit<LocalWorkerRecord, "token_hash">;
  token: string;
}> {
  const db = getDb();
  await hydrateLocalWorkersFromCloud();
  const existing = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(workerId)) as unknown as LocalWorkerRecord | undefined;
  if (!existing) {
    throw new Error("Worker not found.");
  }
  if (existing.status === "revoked" || existing.revoked_at) {
    throw new Error("Cannot rotate a revoked worker credential.");
  }
  const { plaintextToken, tokenHash, tokenPrefix } = generateWorkerToken();
  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE local_workers
     SET token_hash = ?, token_prefix = ?, updated_at = ?
     WHERE id = ?`
  ).run(tokenHash, tokenPrefix, now, workerId);

  await syncLocalWorkerToCloud(workerId);
  const updated = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(workerId)) as unknown as LocalWorkerRecord;
  return {
    worker: sanitizeWorkerRecord(updated),
    token: plaintextToken,
  };
}

export async function revokeWorker(
  workerId: string
): Promise<Omit<LocalWorkerRecord, "token_hash">> {
  const db = getDb();
  await hydrateLocalWorkersFromCloud();
  const existing = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(workerId)) as unknown as LocalWorkerRecord | undefined;
  if (!existing) {
    throw new Error("Worker not found.");
  }
  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE local_workers
     SET status = 'revoked',
         revoked_at = ?,
         active_job_id = NULL,
         active_job_type = NULL,
         updated_at = ?
     WHERE id = ?`
  ).run(now, now, workerId);

  await syncLocalWorkerToCloud(workerId);
  const updated = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(workerId)) as unknown as LocalWorkerRecord;
  return sanitizeWorkerRecord(updated);
}

export async function listWorkers(): Promise<
  Array<Omit<LocalWorkerRecord, "token_hash">>
> {
  await hydrateLocalWorkersFromCloud();
  const db = getDb();
  const rows = (await db
    .prepare("SELECT * FROM local_workers ORDER BY created_at DESC")
    .all()) as unknown as LocalWorkerRecord[];
  return rows.map(sanitizeWorkerRecord);
}

export function sanitizeWorkerRecord(
  row: LocalWorkerRecord
): Omit<LocalWorkerRecord, "token_hash"> {
  const { token_hash: _omit, ...rest } = row;
  return rest;
}

export async function authenticateWorkerToken(
  token: string | undefined
): Promise<LocalWorkerRecord | null> {
  if (!token || !token.startsWith("brw_")) return null;
  const hash = hashWorkerToken(token);
  const db = getDb();
  let row = (await db
    .prepare("SELECT * FROM local_workers WHERE token_hash = ?")
    .get(hash)) as unknown as LocalWorkerRecord | undefined;

  if (!row) {
    await hydrateLocalWorkersFromCloud();
    row = (await db
      .prepare("SELECT * FROM local_workers WHERE token_hash = ?")
      .get(hash)) as unknown as LocalWorkerRecord | undefined;
  }

  if (!row || row.status === "revoked" || row.revoked_at) {
    return null;
  }
  return row;
}

export async function recordWorkerHeartbeat(params: {
  workerId: string;
  capabilities?: WorkerCapabilitiesPayload;
  busy?: boolean;
  activeJobId?: string | null;
  activeJobType?: "source" | "analysis" | null;
}): Promise<Omit<LocalWorkerRecord, "token_hash">> {
  const db = getDb();
  const now = new Date().toISOString();
  const nextStatus = params.busy ? "busy" : "online";
  const existing = (await db
    .prepare("SELECT capabilities_json FROM local_workers WHERE id = ?")
    .get(params.workerId)) as { capabilities_json: string } | undefined;
  const capJson = params.capabilities
    ? JSON.stringify(params.capabilities)
    : existing?.capabilities_json || "{}";

  await db.prepare(
    `UPDATE local_workers
     SET status = ?,
         capabilities_json = ?,
         active_job_id = ?,
         active_job_type = ?,
         last_heartbeat_at = ?,
         last_seen_at = ?,
         updated_at = ?
     WHERE id = ? AND status != 'revoked'`
  ).run(
    nextStatus,
    capJson,
    params.activeJobId ?? null,
    params.activeJobType ?? null,
    now,
    now,
    now,
    params.workerId
  );

  void syncLocalWorkerToCloud(params.workerId);
  const updated = (await db
    .prepare("SELECT * FROM local_workers WHERE id = ?")
    .get(params.workerId)) as unknown as LocalWorkerRecord;
  return sanitizeWorkerRecord(updated);
}

export async function recoverExpiredWorkerLeases(
  nowIso = new Date().toISOString()
): Promise<number> {
  const db = getDb();
  let recovered = 0;

  // Mark stale workers offline if heartbeat > 60s old
  const staleCutoff = new Date(
    Date.parse(nowIso) - WORKER_HEARTBEAT_STALE_MS
  ).toISOString();
  await db.prepare(
    `UPDATE local_workers
     SET status = 'offline', active_job_id = NULL, active_job_type = NULL, updated_at = ?
     WHERE status IN ('online', 'busy')
       AND (last_heartbeat_at IS NULL OR last_heartbeat_at < ?)`
  ).run(nowIso, staleCutoff);

  // Recover expired source processing_jobs
  const expiredProc = (await db
    .prepare(
      `SELECT id, project_id, source_id, attempt_count, max_attempts
       FROM processing_jobs
       WHERE execution_target = 'local_worker'
         AND status IN ('Extracting', 'Normalizing', 'Indexing')
         AND lease_expires_at IS NOT NULL
         AND lease_expires_at < ?`
    )
    .all(nowIso)) as Array<{
    id: string;
    project_id: string;
    source_id: string | null;
    attempt_count: number;
    max_attempts: number;
  }>;

  for (const job of expiredProc) {
    if (job.attempt_count < (job.max_attempts || 3)) {
      await db.prepare(
        `UPDATE processing_jobs
         SET status = 'Queued',
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             progress_stage = 'lease_expired_requeued',
             error_message = 'Worker lease expired; re-queued automatically.',
             updated_at = ?
         WHERE id = ?`
      ).run(nowIso, job.id);
      if (job.source_id) {
        await db.prepare(
          `UPDATE source_documents
           SET processing_status = 'Queued', extraction_status = 'Queued', updated_at = ?
           WHERE id = ?`
        ).run(nowIso, job.source_id);
      }
    } else {
      await db.prepare(
        `UPDATE processing_jobs
         SET status = 'Failed',
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             error_message = 'Worker lease expired after maximum retry attempts.',
             updated_at = ?
         WHERE id = ?`
      ).run(nowIso, job.id);
      if (job.source_id) {
        await db.prepare(
          `UPDATE source_documents
           SET processing_status = 'Failed', extraction_status = 'Failed',
               error_status = 'Worker lease expired after maximum retry attempts.', updated_at = ?
           WHERE id = ?`
        ).run(nowIso, job.source_id);
      }
    }
    triggerProjectCloudSync(job.project_id);
    recovered += 1;
  }

  // Recover expired analysis_jobs
  const expiredAnal = (await db
    .prepare(
      `SELECT id, project_id, attempt_count, max_attempts
       FROM analysis_jobs
       WHERE execution_target = 'local_worker'
         AND status IN ('initializing', 'retrieving_evidence', 'analyzing', 'generating_clarifications', 'validating')
         AND lease_expires_at IS NOT NULL
         AND lease_expires_at < ?`
    )
    .all(nowIso)) as Array<{
    id: string;
    project_id: string;
    attempt_count: number;
    max_attempts: number;
  }>;

  for (const job of expiredAnal) {
    if (job.attempt_count < (job.max_attempts || 3)) {
      await db.prepare(
        `UPDATE analysis_jobs
         SET status = 'queued',
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             progress_stage = 'lease_expired_requeued',
             error_message = 'Worker lease expired; re-queued automatically.',
             updated_at = ?
         WHERE id = ?`
      ).run(nowIso, job.id);
    } else {
      await db.prepare(
        `UPDATE analysis_jobs
         SET status = 'failed',
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             error_message = 'Worker lease expired after maximum retry attempts.',
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(nowIso, nowIso, job.id);
    }
    triggerProjectCloudSync(job.project_id);
    recovered += 1;
  }

  return recovered;
}

export async function claimNextWorkerJob(params: {
  workerId: string;
  leaseSeconds?: number;
}): Promise<Record<string, unknown> | null> {
  await hydratePendingWorkerJobsFromCloud();
  await recoverExpiredWorkerLeases();

  const db = getDb();
  const leaseSec = Math.max(30, Math.min(params.leaseSeconds ?? DEFAULT_LEASE_SECONDS, 600));
  const now = new Date();
  const nowIso = now.toISOString();
  const leaseExpiresAt = new Date(now.getTime() + leaseSec * 1000).toISOString();
  const leaseToken = `lease_${crypto.randomBytes(24).toString("hex")}`;

  // 1. Prioritize queued source processing jobs so sources are ready before analysis
  const candidateProc = (await db
    .prepare(
      `SELECT pj.* FROM processing_jobs pj
       JOIN projects p ON p.id = pj.project_id
       WHERE pj.execution_target = 'local_worker'
         AND pj.status = 'Queued'
         AND pj.source_id IS NOT NULL
       ORDER BY pj.created_at ASC
       LIMIT 1`
    )
    .get()) as
    | {
        id: string;
        project_id: string;
        source_id: string;
        model_identifier: string;
        attempt_count: number;
        checkpoint_json: string | null;
      }
    | undefined;

  if (candidateProc) {
    const upd = await db
      .prepare(
        `UPDATE processing_jobs
         SET status = 'Extracting',
             worker_id = ?,
             lease_token = ?,
             lease_expires_at = ?,
             heartbeat_at = ?,
             attempt_count = attempt_count + 1,
             progress_percent = 5,
             progress_stage = 'claimed_by_worker',
             error_message = NULL,
             updated_at = ?
         WHERE id = ? AND status = 'Queued'`
      )
      .run(
        params.workerId,
        leaseToken,
        leaseExpiresAt,
        nowIso,
        nowIso,
        candidateProc.id
      );

    if (upd.changes === 1) {
      const src = (await db
        .prepare("SELECT * FROM source_documents WHERE id = ? AND project_id = ?")
        .get(candidateProc.source_id, candidateProc.project_id)) as
        | {
            id: string;
            project_id: string;
            source_label: string;
            original_filename: string | null;
            sender_name: string | null;
            source_type: string;
            mime_type: string;
            storage_bucket: string | null;
            storage_object_path: string | null;
            raw_text: string | null;
          }
        | undefined;

      if (!src) {
        await db.prepare(
          `UPDATE processing_jobs SET status = 'Failed', error_message = 'Source record missing.', updated_at = ? WHERE id = ?`
        ).run(nowIso, candidateProc.id);
        return null;
      }

      await db.prepare(
        `UPDATE source_documents
         SET processing_status = 'Extracting', extraction_status = 'Extracting', error_status = NULL, updated_at = ?
         WHERE id = ?`
      ).run(nowIso, src.id);

      let signedDownloadUrl: string | null = null;
      if (src.storage_bucket && src.storage_object_path && isSupabaseConfigured()) {
        signedDownloadUrl = await createPrivateSignedUrl({
          useAdmin: true,
          bucket: BUCKET_ORIGINALS,
          objectPath: src.storage_object_path,
          expiresInSeconds: SIGNED_URL_TTL_SECONDS,
        });
      }

      await recordWorkerHeartbeat({
        workerId: params.workerId,
        busy: true,
        activeJobId: candidateProc.id,
        activeJobType: "source",
      });
      await syncProjectToCloud(candidateProc.project_id);

      return {
        job_type: "source",
        job_id: candidateProc.id,
        project_id: candidateProc.project_id,
        lease_token: leaseToken,
        lease_expires_at: leaseExpiresAt,
        attempt_count: candidateProc.attempt_count + 1,
        checkpoint: candidateProc.checkpoint_json
          ? JSON.parse(candidateProc.checkpoint_json)
          : null,
        source: {
          id: src.id,
          source_label: src.source_label,
          original_filename: src.original_filename,
          sender_name: src.sender_name,
          source_type: src.source_type,
          mime_type: src.mime_type,
          raw_text: src.raw_text,
          signed_download_url: signedDownloadUrl,
        },
      };
    }
  }

  // 2. Claim next queued analysis job
  const candidateAnal = (await db
    .prepare(
      `SELECT aj.* FROM analysis_jobs aj
       JOIN projects p ON p.id = aj.project_id
       WHERE aj.execution_target = 'local_worker'
         AND aj.status = 'queued'
       ORDER BY aj.created_at ASC
       LIMIT 1`
    )
    .get()) as
    | {
        id: string;
        project_id: string;
        model_identifier: string;
        confirm_replace_approved: number;
        attempt_count: number;
        checkpoint_json: string | null;
      }
    | undefined;

  if (!candidateAnal) {
    return null;
  }

  const upd = await db
    .prepare(
      `UPDATE analysis_jobs
       SET status = 'initializing',
           worker_id = ?,
           lease_token = ?,
           lease_expires_at = ?,
           heartbeat_at = ?,
           attempt_count = attempt_count + 1,
           progress_percent = 5,
           progress_stage = 'claimed_by_worker',
           started_at = COALESCE(started_at, ?),
           error_message = NULL,
           updated_at = ?
       WHERE id = ? AND status = 'queued'`
    )
    .run(
      params.workerId,
      leaseToken,
      leaseExpiresAt,
      nowIso,
      nowIso,
      nowIso,
      candidateAnal.id
    );

  if (upd.changes !== 1) {
    return null;
  }

  const project = (await db
    .prepare("SELECT id, name, category, description FROM projects WHERE id = ?")
    .get(candidateAnal.project_id)) as
    | { id: string; name: string; category: string | null; description: string | null }
    | undefined;
  if (!project) return null;

  const sources = await db
    .prepare(
      `SELECT sd.id, sd.source_label, sd.source_type,
              sd.processing_status, sd.extraction_status, sd.error_status,
              COALESCE(NULLIF(sd.raw_text, ''), se.extracted_text) AS raw_text
       FROM source_documents sd
       LEFT JOIN source_extractions se ON se.source_id = sd.id
       WHERE sd.project_id = ?
       ORDER BY sd.uploaded_at ASC`
    )
    .all(project.id);

  const evidenceUnits = await db
    .prepare(
      `SELECT id, source_id, block_id, exact_quote, location_metadata, evidence_type
       FROM evidence_units WHERE project_id = ?`
    )
    .all(project.id);

  const prevAnalysis = (await db
    .prepare(
      "SELECT id, version_number FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(project.id)) as { id: string; version_number: number } | undefined;

  const previousClarifications = prevAnalysis
    ? await db
        .prepare(
          `SELECT id, requirement_id, req_code, title, question, user_edited_question,
                  status, workflow_status, freelancer_review_status, sent_question_snapshot,
                  client_reply, response_recorded_at, resolved_at, proposed_update_json
           FROM clarifications WHERE analysis_id = ?`
        )
        .all(prevAnalysis.id)
    : [];

  await recordWorkerHeartbeat({
    workerId: params.workerId,
    busy: true,
    activeJobId: candidateAnal.id,
    activeJobType: "analysis",
  });
  await syncProjectToCloud(candidateAnal.project_id);

  return {
    job_type: "analysis",
    job_id: candidateAnal.id,
    project_id: project.id,
    lease_token: leaseToken,
    lease_expires_at: leaseExpiresAt,
    attempt_count: candidateAnal.attempt_count + 1,
    model_identifier: candidateAnal.model_identifier || DEFAULT_OFFLINE_MODEL,
    confirm_replace_approved: Boolean(candidateAnal.confirm_replace_approved),
    checkpoint: candidateAnal.checkpoint_json
      ? JSON.parse(candidateAnal.checkpoint_json)
      : null,
    project,
    sources,
    evidence_units: evidenceUnits,
    previous_clarifications: previousClarifications,
  };
}

async function assertValidLease(params: {
  workerId: string;
  jobId: string;
  jobType: "source" | "analysis";
  leaseToken: string;
}): Promise<{
  ok: boolean;
  cancelled?: boolean;
  idempotent?: boolean;
  error?: string;
  projectId?: string;
  sourceId?: string;
}> {
  const db = getDb();
  if (params.jobType === "source") {
    const job = (await db
      .prepare("SELECT * FROM processing_jobs WHERE id = ?")
      .get(params.jobId)) as
      | {
          id: string;
          project_id: string;
          source_id: string;
          status: string;
          worker_id: string | null;
          lease_token: string | null;
        }
      | undefined;
    if (!job) return { ok: false, error: "Source processing job not found." };
    if (job.status === "Completed" || job.status === "Partially Completed") {
      return { ok: true, idempotent: true, projectId: job.project_id, sourceId: job.source_id };
    }
    if (job.worker_id !== params.workerId || job.lease_token !== params.leaseToken) {
      return { ok: false, error: "Stale or unauthorized worker lease." };
    }
    return { ok: true, projectId: job.project_id, sourceId: job.source_id };
  }

  const job = (await db
    .prepare("SELECT * FROM analysis_jobs WHERE id = ?")
    .get(params.jobId)) as
    | {
        id: string;
        project_id: string;
        status: string;
        worker_id: string | null;
        lease_token: string | null;
      }
    | undefined;
  if (!job) return { ok: false, error: "Analysis job not found." };
  if (job.status === "cancelled") {
    return { ok: false, cancelled: true, projectId: job.project_id };
  }
  if (job.status === "completed") {
    return { ok: true, idempotent: true, projectId: job.project_id };
  }
  if (job.worker_id !== params.workerId || job.lease_token !== params.leaseToken) {
    return { ok: false, error: "Stale or unauthorized worker lease." };
  }
  return { ok: true, projectId: job.project_id };
}

export async function reportWorkerJobProgress(params: {
  workerId: string;
  jobId: string;
  jobType: "source" | "analysis";
  leaseToken: string;
  status?: string;
  progressPercent?: number;
  progressStage?: string;
  checkpoint?: unknown;
  leaseSeconds?: number;
}) {
  const check = await assertValidLease(params);
  if (!check.ok) {
    return { ok: false, cancelled: Boolean(check.cancelled), error: check.error };
  }
  if (check.idempotent) {
    return { ok: true, idempotent: true, cancelled: false };
  }

  const db = getDb();
  const leaseSec = Math.max(30, Math.min(params.leaseSeconds ?? DEFAULT_LEASE_SECONDS, 600));
  const now = new Date();
  const nowIso = now.toISOString();
  const nextLease = new Date(now.getTime() + leaseSec * 1000).toISOString();
  const pct =
    typeof params.progressPercent === "number"
      ? Math.max(0, Math.min(100, Math.round(params.progressPercent)))
      : undefined;

  if (params.jobType === "source") {
    const allowedStatuses = new Set(["Extracting", "Normalizing", "Indexing"]);
    const nextStatus =
      params.status && allowedStatuses.has(params.status) ? params.status : undefined;
    await db.prepare(
      `UPDATE processing_jobs
       SET status = COALESCE(?, status),
           lease_expires_at = ?,
           heartbeat_at = ?,
           progress_percent = COALESCE(?, progress_percent),
           progress_stage = COALESCE(?, progress_stage),
           checkpoint_json = COALESCE(?, checkpoint_json),
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextStatus ?? null,
      nextLease,
      nowIso,
      pct ?? null,
      params.progressStage ?? null,
      params.checkpoint !== undefined ? JSON.stringify(params.checkpoint) : null,
      nowIso,
      params.jobId
    );
    if (nextStatus && check.sourceId) {
      await db.prepare(
        `UPDATE source_documents
         SET processing_status = ?, extraction_status = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextStatus, nextStatus, nowIso, check.sourceId);
    }
  } else {
    const allowedStatuses = new Set([
      "initializing",
      "retrieving_evidence",
      "analyzing",
      "generating_clarifications",
      "validating",
    ]);
    const nextStatus =
      params.status && allowedStatuses.has(params.status) ? params.status : undefined;
    await db.prepare(
      `UPDATE analysis_jobs
       SET status = COALESCE(?, status),
           lease_expires_at = ?,
           heartbeat_at = ?,
           progress_percent = COALESCE(?, progress_percent),
           progress_stage = COALESCE(?, progress_stage),
           checkpoint_json = COALESCE(?, checkpoint_json),
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextStatus ?? null,
      nextLease,
      nowIso,
      pct ?? null,
      params.progressStage ?? null,
      params.checkpoint !== undefined ? JSON.stringify(params.checkpoint) : null,
      nowIso,
      params.jobId
    );
  }

  await recordWorkerHeartbeat({
    workerId: params.workerId,
    busy: true,
    activeJobId: params.jobId,
    activeJobType: params.jobType,
  });
  if (check.projectId) triggerProjectCloudSync(check.projectId);
  return { ok: true, cancelled: false, lease_expires_at: nextLease };
}

export async function completeWorkerJob(params: {
  workerId: string;
  jobId: string;
  jobType: "source" | "analysis";
  leaseToken: string;
  result: Record<string, unknown>;
}): Promise<{ ok: boolean; idempotent?: boolean; error?: string; analysisId?: string }> {
  const check = await assertValidLease(params);
  if (!check.ok) {
    return { ok: false, error: check.error || "Job lease invalid or cancelled." };
  }
  if (check.idempotent) {
    return { ok: true, idempotent: true };
  }

  const db = getDb();
  const now = new Date().toISOString();

  if (params.jobType === "source") {
    const extraction = params.result.extraction as ExtractionOutput | undefined;
    if (!extraction || !Array.isArray(extraction.blocks)) {
      return { ok: false, error: "Invalid source extraction payload." };
    }
    const src = (await db
      .prepare("SELECT id, project_id, source_label, source_type FROM source_documents WHERE id = ?")
      .get(check.sourceId!)) as
      | { id: string; project_id: string; source_label: string; source_type: string }
      | undefined;
    if (!src || src.project_id !== check.projectId) {
      return { ok: false, error: "Source ownership mismatch." };
    }

    const vectorWarning =
      typeof params.result.vector_warning === "string"
        ? params.result.vector_warning
        : null;

    if (extraction.status === "Failed") {
      await updateSourceAndJobStatus(src.id, params.jobId, {
        processing_status: "Failed",
        extraction_status: "Failed",
        job_status: "Failed",
        error_status: extraction.error || "Extraction failed.",
        warnings: extraction.warnings ?? [],
      });
    } else {
      await persistSourceExtractionAndChunks(src, params.jobId, extraction, "offline", {
        skipLocalChroma: true,
        vectorWarning,
      });
    }

    await db.prepare(
      `UPDATE processing_jobs
       SET lease_token = NULL, lease_expires_at = NULL, progress_percent = 100, progress_stage = 'completed', updated_at = ?
       WHERE id = ?`
    ).run(now, params.jobId);

    await recordWorkerHeartbeat({ workerId: params.workerId, busy: false });
    await syncProjectToCloud(src.project_id);
    return { ok: true };
  }

  // Analysis job completion
  const projectId = check.projectId!;
  const rawPayload = params.result.raw_payload as RawAnalysisPayload | undefined;
  const validatedInput = params.result.validated as ValidatedAnalysisOutput | undefined;
  const includedSourceIds = Array.isArray(params.result.included_source_ids)
    ? (params.result.included_source_ids as string[])
    : [];
  const sourceCoverage = Array.isArray(params.result.source_coverage)
    ? (params.result.source_coverage as Array<{
        source_id: string;
        source_label: string;
        source_type: string;
        included: boolean;
        evidence_count: number;
        character_count: number;
      }>)
    : [];

  if (!rawPayload && !validatedInput) {
    return { ok: false, error: "Invalid analysis result payload." };
  }

  const evidenceUnits = (await db
    .prepare(
      `SELECT id, source_id, block_id, exact_quote, location_metadata, evidence_type
       FROM evidence_units WHERE project_id = ?`
    )
    .all(projectId)) as Array<{
    id: string;
    source_id: string;
    block_id: string;
    exact_quote: string;
    location_metadata: string;
    evidence_type: string;
  }>;

  const projectRow = (await db
    .prepare("SELECT id, name, category, description FROM projects WHERE id = ?")
    .get(projectId)) as
    | { id: string; name: string; category: string | null; description: string | null }
    | undefined;

  const sourceRows = (await db
    .prepare(
      `SELECT sd.id, sd.source_label, sd.source_type,
              COALESCE(NULLIF(sd.raw_text, ''), se.extracted_text) AS raw_text
       FROM source_documents sd
       LEFT JOIN source_extractions se ON se.source_id = sd.id
       WHERE sd.project_id = ?`
    )
    .all(projectId)) as Array<{
    id: string;
    source_label: string;
    source_type: string;
    raw_text: string | null;
  }>;

  const contextForValidation: AnalysisContextInput = {
    projectId,
    projectName: projectRow?.name || "BriefReady Project",
    projectCategory: projectRow?.category ?? null,
    projectDescription: projectRow?.description ?? null,
    sources: sourceRows,
    evidenceUnits: evidenceUnits.map((u) => {
      let loc: Record<string, unknown> = {};
      try {
        loc = JSON.parse(u.location_metadata) as Record<string, unknown>;
      } catch {
        loc = {};
      }
      return {
        id: u.id,
        source_id: u.source_id,
        block_id: u.block_id,
        exact_quote: u.exact_quote,
        location_metadata: loc,
      };
    }),
    ragPassages: [],
  };

  const validated =
    validatedInput ?? validateAndGuardAnalysis(rawPayload!, contextForValidation);

  const clarStageInput = params.result.clar_stage as
    | Awaited<ReturnType<typeof generateValidatedClarifications>>
    | undefined;

  const clarStage =
    clarStageInput ??
    (await generateValidatedClarifications({
      requirements: validated.requirements,
      adapter: new OllamaReasoningAdapter(undefined, DEFAULT_OFFLINE_MODEL),
      previousClarifications: [],
    }));

  const jobRow = (await db
    .prepare("SELECT model_identifier, confirm_replace_approved FROM analysis_jobs WHERE id = ?")
    .get(params.jobId)) as
    | { model_identifier: string; confirm_replace_approved: number }
    | undefined;

  const persisted = await persistCompletedAnalysisOutcome({
    projectId,
    jobId: params.jobId,
    providerName: "ollama",
    modelIdentifier: jobRow?.model_identifier || DEFAULT_OFFLINE_MODEL,
    validated,
    clarStage,
    includedSourceIds,
    sourceCoverage,
    confirmReplaceApproved: Boolean(jobRow?.confirm_replace_approved),
  });

  await db.prepare(
    `UPDATE analysis_jobs
     SET lease_token = NULL, lease_expires_at = NULL, progress_percent = 100, progress_stage = 'completed', updated_at = ?
     WHERE id = ?`
  ).run(now, params.jobId);

  await recordWorkerHeartbeat({ workerId: params.workerId, busy: false });
  await syncProjectToCloud(projectId);
  return { ok: true, analysisId: persisted?.analysis.id };
}

export async function failWorkerJob(params: {
  workerId: string;
  jobId: string;
  jobType: "source" | "analysis";
  leaseToken: string;
  errorMessage: string;
  retryable?: boolean;
}): Promise<{ ok: boolean; requeued?: boolean; error?: string }> {
  const check = await assertValidLease(params);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  if (check.idempotent) {
    return { ok: true, requeued: false };
  }

  const db = getDb();
  const now = new Date().toISOString();
  let requeued = false;

  if (params.jobType === "source") {
    const job = (await db
      .prepare("SELECT attempt_count, max_attempts FROM processing_jobs WHERE id = ?")
      .get(params.jobId)) as { attempt_count: number; max_attempts: number } | undefined;
    const canRetry =
      Boolean(params.retryable) && (job?.attempt_count ?? 1) < (job?.max_attempts ?? 3);

    if (canRetry) {
      requeued = true;
      await db.prepare(
        `UPDATE processing_jobs
         SET status = 'Queued', worker_id = NULL, lease_token = NULL, lease_expires_at = NULL,
             progress_stage = 'retry_queued', error_message = ?, updated_at = ?
         WHERE id = ?`
      ).run(params.errorMessage, now, params.jobId);
      if (check.sourceId) {
        await db.prepare(
          `UPDATE source_documents
           SET processing_status = 'Queued', extraction_status = 'Queued', error_status = ?, updated_at = ?
           WHERE id = ?`
        ).run(params.errorMessage, now, check.sourceId);
      }
    } else {
      await updateSourceAndJobStatus(check.sourceId!, params.jobId, {
        processing_status: "Failed",
        extraction_status: "Failed",
        job_status: "Failed",
        error_status: params.errorMessage,
      });
      await db.prepare(
        `UPDATE processing_jobs
         SET lease_token = NULL, lease_expires_at = NULL, progress_stage = 'failed', updated_at = ?
         WHERE id = ?`
      ).run(now, params.jobId);
    }
  } else {
    const job = (await db
      .prepare("SELECT attempt_count, max_attempts FROM analysis_jobs WHERE id = ?")
      .get(params.jobId)) as { attempt_count: number; max_attempts: number } | undefined;
    const canRetry =
      Boolean(params.retryable) && (job?.attempt_count ?? 1) < (job?.max_attempts ?? 3);

    if (canRetry) {
      requeued = true;
      await db.prepare(
        `UPDATE analysis_jobs
         SET status = 'queued', worker_id = NULL, lease_token = NULL, lease_expires_at = NULL,
             progress_stage = 'retry_queued', error_message = ?, updated_at = ?
         WHERE id = ?`
      ).run(params.errorMessage, now, params.jobId);
    } else {
      await db.prepare(
        `UPDATE analysis_jobs
         SET status = 'failed', worker_id = NULL, lease_token = NULL, lease_expires_at = NULL,
             progress_stage = 'failed', error_message = ?, completed_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(params.errorMessage, now, now, params.jobId);
    }
  }

  await recordWorkerHeartbeat({ workerId: params.workerId, busy: false });
  if (check.projectId) await syncProjectToCloud(check.projectId);
  return { ok: true, requeued };
}

export async function getLocalWorkerAvailability(): Promise<WorkerAvailabilitySummary> {
  await hydrateLocalWorkersFromCloud();
  await recoverExpiredWorkerLeases();

  const db = getDb();
  const workers = (await db
    .prepare("SELECT * FROM local_workers WHERE status != 'revoked' ORDER BY last_heartbeat_at DESC")
    .all()) as unknown as LocalWorkerRecord[];

  const queuedSource = (
    (await db
      .prepare(
        `SELECT COUNT(*) as cnt FROM processing_jobs
         WHERE execution_target = 'local_worker' AND status = 'Queued'`
      )
      .get()) as { cnt: number }
  ).cnt;

  const queuedAnalysis = (
    (await db
      .prepare(
        `SELECT COUNT(*) as cnt FROM analysis_jobs
         WHERE execution_target = 'local_worker' AND status = 'queued'`
      )
      .get()) as { cnt: number }
  ).cnt;

  const runningJobs =
    (
      (await db
        .prepare(
          `SELECT COUNT(*) as cnt FROM processing_jobs
           WHERE execution_target = 'local_worker' AND status IN ('Extracting', 'Normalizing', 'Indexing')`
        )
        .get()) as { cnt: number }
    ).cnt +
    (
      (await db
        .prepare(
          `SELECT COUNT(*) as cnt FROM analysis_jobs
           WHERE execution_target = 'local_worker' AND status IN ('initializing', 'retrieving_evidence', 'analyzing', 'generating_clarifications', 'validating')`
        )
        .get()) as { cnt: number }
    ).cnt;

  const onlineWorkers = workers.filter(
    (w) => w.status === "online" || w.status === "busy"
  );
  const busyWorkers = workers.filter((w) => w.status === "busy");
  const lastSeenAt =
    workers.find((w) => w.last_seen_at)?.last_seen_at ?? null;

  if (workers.length === 0) {
    return {
      state: "unavailable",
      label: "Central Local AI Server Unavailable",
      detail:
        "No central Windows Local AI worker is registered yet. Jobs using Local Processing will stay queued until the worker is connected, or you can switch to Online Mode (Sarvam AI).",
      active_workers: 0,
      busy_workers: 0,
      queued_source_jobs: queuedSource,
      queued_analysis_jobs: queuedAnalysis,
      running_jobs: runningJobs,
      last_seen_at: null,
      models_ready: false,
      missing_models: ["qwen3:8b", "glm-ocr:latest", "nomic-embed-text"],
    };
  }

  if (onlineWorkers.length === 0) {
    return {
      state: "offline",
      label: "Central Local AI Server Offline",
      detail:
        "The central Windows Local AI worker is currently offline. Local Processing jobs will queue safely and resume automatically when it reconnects.",
      active_workers: 0,
      busy_workers: 0,
      queued_source_jobs: queuedSource,
      queued_analysis_jobs: queuedAnalysis,
      running_jobs: runningJobs,
      last_seen_at: lastSeenAt,
      models_ready: false,
      missing_models: [],
    };
  }

  const primaryCaps = (() => {
    try {
      return JSON.parse(onlineWorkers[0].capabilities_json || "{}") as WorkerCapabilitiesPayload;
    } catch {
      return {};
    }
  })();

  const missingModels: string[] = [];
  if (primaryCaps.models) {
    if (primaryCaps.models.reasoning === false) missingModels.push("qwen3:8b");
    if (primaryCaps.models.ocr === false) missingModels.push("glm-ocr:latest");
    if (primaryCaps.models.embedding === false) missingModels.push("nomic-embed-text");
  }
  const modelsReady =
    Boolean(primaryCaps.ollama_reachable) && missingModels.length === 0;

  if (!modelsReady && primaryCaps.ollama_reachable === false) {
    return {
      state: "unavailable",
      label: "Central Local AI Server Unavailable",
      detail:
        primaryCaps.last_health_error ||
        "The central Windows worker is reachable, but local Ollama is not running or required models are missing.",
      active_workers: onlineWorkers.length,
      busy_workers: busyWorkers.length,
      queued_source_jobs: queuedSource,
      queued_analysis_jobs: queuedAnalysis,
      running_jobs: runningJobs,
      last_seen_at: lastSeenAt,
      models_ready: false,
      missing_models: missingModels,
    };
  }

  const state: "online" | "busy" =
    busyWorkers.length > 0 || runningJobs > 0 ? "busy" : "online";

  return {
    state,
    label:
      state === "busy"
        ? "Central Local AI Server Busy"
        : "Central Local AI Server Online",
    detail:
      state === "busy"
        ? `Central Windows Local AI Server is processing (${runningJobs} active, ${queuedSource + queuedAnalysis} queued).`
        : "Central Windows Local AI Server is online and ready (qwen3:8b · glm-ocr · nomic-embed-text).",
    active_workers: onlineWorkers.length,
    busy_workers: busyWorkers.length,
    queued_source_jobs: queuedSource,
    queued_analysis_jobs: queuedAnalysis,
    running_jobs: runningJobs,
    last_seen_at: lastSeenAt,
    models_ready: modelsReady,
    missing_models: missingModels,
  };
}
