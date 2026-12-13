import crypto from "node:crypto";
import { triggerProjectCloudSync } from "../cloudSync.js";
import { decryptSecret } from "../crypto.js";
import { getDb, withTransaction } from "../db.js";
import { shouldUseRemoteLocalWorker } from "../intelligence/pipeline.js";
import { searchProjectEvidence } from "../intelligence/rag.js";
import { logStructured } from "../logger.js";
import { DEFAULT_OLLAMA_BASE_URL } from "../providers.js";
import { generateOrUpdateProjectBrief } from "../briefs/generator.js";
import {
  generateValidatedClarifications,
  type PreviousClarificationSnapshot,
} from "./clarifications.js";
import type {
  AnalysisContextInput,
  AnalysisJobStatus,
  GenerationDiagnostics,
} from "./types.js";
import {
  mergeValidatedAnalyses,
  validateAndGuardAnalysis,
  type ValidatedAnalysisOutput,
} from "./validator.js";
import { resolveReasoningAdapter } from "./router.js";

const ANALYSIS_WORKER_ID = `anl_${process.pid}_${crypto.randomUUID().slice(0, 8)}`;
const ANALYSIS_LEASE_MS = 240_000;
const ANALYSIS_HEARTBEAT_MS = 30_000;

const activeJobAbortControllers = new Map<string, AbortController>();
const scheduledAnalysisJobIds = new Set<string>();
const cancelledAnalysisJobIds = new Set<string>();

const ACTIVE_ANALYSIS_JOB_STATUSES = [
  "queued",
  "initializing",
  "retrieving_evidence",
  "analyzing",
  "generating_clarifications",
  "validating",
] as const;

async function isJobCancelled(
  jobId: string | undefined,
  signal?: AbortSignal
): Promise<boolean> {
  if (signal?.aborted) return true;
  if (!jobId) return false;
  if (cancelledAnalysisJobIds.has(jobId)) return true;
  const row = await getDb()
    .prepare("SELECT status FROM analysis_jobs WHERE id = ?")
    .get<{ status: string }>(jobId);
  return row?.status === "cancelled";
}

async function updateJobRow(
  jobId: string | undefined,
  fields: {
    status?: AnalysisJobStatus;
    analysis_id?: string | null;
    error_message?: string | null;
    diagnostics?: Record<string, unknown>;
    started_at?: string;
    completed_at?: string;
    progress_pct?: number;
    current_stage?: string;
    checkpoint_json?: string | null;
    claim_token?: string;
  }
): Promise<void> {
  if (!jobId) return;
  const db = getDb();
  const current = await db
    .prepare("SELECT project_id, status FROM analysis_jobs WHERE id = ?")
    .get<{ project_id: string; status: string }>(jobId);
  if (current?.status === "cancelled" && fields.status !== "cancelled") {
    return;
  }
  const now = new Date().toISOString();
  const sets: string[] = ["updated_at = ?", "last_heartbeat_at = ?"];
  const vals: Array<string | number | null> = [now, now];
  if (fields.status !== undefined) {
    sets.push("status = ?");
    vals.push(fields.status);
  }
  if (fields.analysis_id !== undefined) {
    sets.push("analysis_id = ?");
    vals.push(fields.analysis_id);
  }
  if (fields.error_message !== undefined) {
    sets.push("error_message = ?");
    vals.push(fields.error_message);
  }
  if (fields.diagnostics !== undefined) {
    sets.push("diagnostics_json = ?");
    vals.push(JSON.stringify(fields.diagnostics));
  }
  if (fields.started_at !== undefined) {
    sets.push("started_at = ?");
    vals.push(fields.started_at);
  }
  if (fields.completed_at !== undefined) {
    sets.push("completed_at = ?");
    vals.push(fields.completed_at);
  }
  if (fields.progress_pct !== undefined) {
    sets.push("progress_pct = ?");
    vals.push(fields.progress_pct);
  }
  if (fields.current_stage !== undefined) {
    sets.push("current_stage = ?");
    vals.push(fields.current_stage);
  }
  if (fields.checkpoint_json !== undefined) {
    sets.push("checkpoint_json = ?");
    vals.push(fields.checkpoint_json);
  }
  if (
    fields.status &&
    ["completed", "failed", "cancelled"].includes(fields.status)
  ) {
    sets.push("lease_expires_at = NULL");
  } else {
    sets.push("lease_expires_at = ?");
    vals.push(new Date(Date.now() + ANALYSIS_LEASE_MS).toISOString());
  }

  vals.push(jobId);
  const tokenClause = fields.claim_token
    ? " AND (claim_token = ? OR claim_token IS NULL)"
    : "";
  if (fields.claim_token) {
    vals.push(fields.claim_token);
  }
  await db
    .prepare(`UPDATE analysis_jobs SET ${sets.join(", ")} WHERE id = ?${tokenClause}`)
    .run(...vals);
  if (current?.project_id) {
    triggerProjectCloudSync(current.project_id);
  }
}

async function claimAnalysisJob(jobId: string): Promise<{
  claimed: boolean;
  claimToken: string;
  checkpointJson: string | null;
}> {
  const db = getDb();
  const claimToken = `aclm_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const leaseUntil = new Date(Date.now() + ANALYSIS_LEASE_MS).toISOString();

  const existing = await db
    .prepare("SELECT status, checkpoint_json FROM analysis_jobs WHERE id = ?")
    .get<{ status: string; checkpoint_json: string | null }>(jobId);

  if (
    !existing ||
    ["completed", "failed", "cancelled"].includes(existing.status)
  ) {
    return { claimed: false, claimToken, checkpointJson: null };
  }

  const res = await db
    .prepare(
      `UPDATE analysis_jobs
       SET status = 'initializing',
           current_stage = 'initializing',
           progress_pct = CASE WHEN progress_pct < 5 THEN 5 ELSE progress_pct END,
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
           status = 'queued'
           OR (
             status IN ('initializing', 'retrieving_evidence', 'analyzing', 'generating_clarifications', 'validating')
             AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
           )
         )`
    )
    .run(
      ANALYSIS_WORKER_ID,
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

function scheduleAnalysisJobExecution(params: {
  jobId: string;
  projectId: string;
  confirmReplaceApproved: boolean;
}): boolean {
  const { jobId, projectId, confirmReplaceApproved } = params;
  if (
    scheduledAnalysisJobIds.has(jobId) ||
    activeJobAbortControllers.has(jobId) ||
    cancelledAnalysisJobIds.has(jobId)
  ) {
    return false;
  }

  scheduledAnalysisJobIds.add(jobId);
  const ctrl = new AbortController();
  activeJobAbortControllers.set(jobId, ctrl);

  void (async () => {
    try {
      if (await isJobCancelled(jobId, ctrl.signal)) {
        return;
      }
      await runProjectAnalysis({
        projectId,
        confirmReplaceApproved,
        jobId,
        signal: ctrl.signal,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Analysis failed.";
      const isCancelled =
        (await isJobCancelled(jobId, ctrl.signal)) ||
        msg.toLowerCase().includes("cancelled");
      await updateJobRow(jobId, {
        status: isCancelled ? "cancelled" : "failed",
        error_message: isCancelled ? "Cancelled by user." : msg,
        completed_at: new Date().toISOString(),
        current_stage: isCancelled ? "cancelled" : "failed",
      });
    } finally {
      activeJobAbortControllers.delete(jobId);
      scheduledAnalysisJobIds.delete(jobId);
    }
  })();

  return true;
}

/**
 * Recovers queued and stale/interrupted analysis jobs on startup or lease sweep.
 * Interrupted in-flight jobs whose lease expired are reset to 'queued' (or marked 'failed' if attempts exhausted)
 * and scheduled at most once per active project job.
 */
export async function recoverInterruptedAnalysisJobs(): Promise<number> {
  const db = getDb();
  const now = new Date().toISOString();
  const placeholders = ACTIVE_ANALYSIS_JOB_STATUSES.map(() => "?").join(", ");
  const activeRows = await db
    .prepare(
      `SELECT id, project_id, status, confirm_replace_approved, diagnostics_json, attempt_count, max_attempts, lease_expires_at
       FROM analysis_jobs
       WHERE execution_target = 'cloud'
         AND status IN (${placeholders})
         AND (status = 'queued' OR lease_expires_at IS NULL OR lease_expires_at <= ?)
       ORDER BY created_at ASC`
    )
    .all<{
      id: string;
      project_id: string;
      status: string;
      confirm_replace_approved: number;
      diagnostics_json: string | null;
      attempt_count: number;
      max_attempts: number;
      lease_expires_at: string | null;
    }>(...ACTIVE_ANALYSIS_JOB_STATUSES, now);

  if (activeRows.length === 0) return 0;

  const latestByProject = new Map<string, (typeof activeRows)[number]>();
  const supersededRows: Array<(typeof activeRows)[number]> = [];

  for (const row of activeRows) {
    const prev = latestByProject.get(row.project_id);
    if (prev) {
      supersededRows.push(prev);
    }
    latestByProject.set(row.project_id, row);
  }

  for (const old of supersededRows) {
    await db
      .prepare(
        `UPDATE analysis_jobs
         SET status = 'failed',
             error_message = 'Superseded by newer analysis job.',
             lease_expires_at = NULL,
             completed_at = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(now, now, old.id);
    triggerProjectCloudSync(old.project_id);
  }

  let recoveredCount = 0;
  for (const job of latestByProject.values()) {
    if (
      scheduledAnalysisJobIds.has(job.id) ||
      activeJobAbortControllers.has(job.id)
    ) {
      continue;
    }

    if (Number(job.attempt_count ?? 0) >= Number(job.max_attempts ?? 3)) {
      await db
        .prepare(
          `UPDATE analysis_jobs
           SET status = 'failed',
               error_message = 'Exceeded maximum retry attempts after interruption.',
               lease_expires_at = NULL,
               completed_at = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(now, now, job.id);
      continue;
    }

    if (job.status !== "queued") {
      let existingDiag: Record<string, unknown> = {};
      if (job.diagnostics_json) {
        try {
          existingDiag = JSON.parse(job.diagnostics_json) as Record<
            string,
            unknown
          >;
        } catch {
          existingDiag = {};
        }
      }
      await db
        .prepare(
          `UPDATE analysis_jobs
           SET status = 'queued',
               error_message = NULL,
               lease_expires_at = NULL,
               claimed_by = NULL,
               claim_token = NULL,
               diagnostics_json = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          JSON.stringify({
            ...existingDiag,
            recovered_from_status: job.status,
            recovered_at: now,
          }),
          now,
          job.id
        );
      triggerProjectCloudSync(job.project_id);
    }

    if (
      scheduleAnalysisJobExecution({
        jobId: job.id,
        projectId: job.project_id,
        confirmReplaceApproved: Boolean(job.confirm_replace_approved),
      })
    ) {
      recoveredCount += 1;
    }
  }

  if (recoveredCount > 0) {
    logStructured("info", "AnalysisJobRecovery", {
      recoveredCount,
      workerId: ANALYSIS_WORKER_ID,
    });
  }

  return recoveredCount;
}

export async function getAnalysisJob(projectId: string, jobId: string) {
  const db = getDb();
  const row = await db
    .prepare("SELECT * FROM analysis_jobs WHERE id = ? AND project_id = ?")
    .get<Record<string, unknown>>(jobId, projectId);
  if (!row) return null;
  return {
    ...row,
    confirm_replace_approved: Boolean(row.confirm_replace_approved),
    diagnostics: row.diagnostics_json
      ? JSON.parse(String(row.diagnostics_json))
      : null,
  };
}

export async function getActiveAnalysisJob(projectId: string) {
  const db = getDb();
  const placeholders = ACTIVE_ANALYSIS_JOB_STATUSES.map(() => "?").join(", ");
  const row = await db
    .prepare(
      `SELECT * FROM analysis_jobs
       WHERE project_id = ?
         AND status IN (${placeholders})
       ORDER BY created_at DESC LIMIT 1`
    )
    .get<Record<string, unknown>>(projectId, ...ACTIVE_ANALYSIS_JOB_STATUSES);
  if (!row) return null;
  return {
    ...row,
    confirm_replace_approved: Boolean(row.confirm_replace_approved),
    diagnostics: row.diagnostics_json
      ? JSON.parse(String(row.diagnostics_json))
      : null,
  };
}

export async function cancelAnalysisJob(projectId: string, jobId: string) {
  const db = getDb();
  const row = await db
    .prepare("SELECT * FROM analysis_jobs WHERE id = ? AND project_id = ?")
    .get<{ id: string; status: string }>(jobId, projectId);
  if (!row) return null;

  cancelledAnalysisJobIds.add(jobId);
  const ctrl = activeJobAbortControllers.get(jobId);
  if (ctrl) {
    ctrl.abort();
    activeJobAbortControllers.delete(jobId);
  }
  scheduledAnalysisJobIds.delete(jobId);

  if (!["completed", "failed", "cancelled"].includes(row.status)) {
    await updateJobRow(jobId, {
      status: "cancelled",
      error_message: "Cancelled by user.",
      completed_at: new Date().toISOString(),
      current_stage: "cancelled",
    });
  }
  return getAnalysisJob(projectId, jobId);
}

export async function startProjectAnalysisJob(params: {
  projectId: string;
  confirmReplaceApproved?: boolean;
}) {
  const { projectId, confirmReplaceApproved = false } = params;
  const db = getDb();

  const existingActive = await getActiveAnalysisJob(projectId);
  if (existingActive) {
    return { job: existingActive, duplicate: true };
  }

  const cfg = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<{ processing_mode: string; model_identifier: string }>(projectId);

  const mode: "online" | "offline" =
    cfg?.processing_mode === "online" ? "online" : "offline";
  const remoteWorker = shouldUseRemoteLocalWorker(mode);
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const targetStage = remoteWorker ? "queued_for_local_worker" : "queued";
  await db
    .prepare(
      `INSERT INTO analysis_jobs (
        id, project_id, analysis_id, provider, model_identifier, status,
        confirm_replace_approved, error_message, diagnostics_json,
        execution_target, progress_stage, idempotency_key,
        progress_pct, current_stage, max_attempts, attempt_count,
        started_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, 'queued', ?, NULL, NULL, ?, ?, ?, 0, ?, 3, 0, NULL, NULL, ?, ?)`
    )
    .run(
      jobId,
      projectId,
      mode === "online" ? "sarvam" : "ollama",
      cfg?.model_identifier || "qwen3:8b",
      confirmReplaceApproved ? 1 : 0,
      remoteWorker ? "local_worker" : "cloud",
      targetStage,
      `anljob:${projectId}:${jobId}`,
      targetStage,
      now,
      now
    );
  triggerProjectCloudSync(projectId);

  if (!remoteWorker) {
    scheduleAnalysisJobExecution({
      jobId,
      projectId,
      confirmReplaceApproved,
    });
  }

  return { job: await getAnalysisJob(projectId, jobId), duplicate: false };
}

export interface AnalysisDiff {
  previous_version: number;
  new_items: string[];
  changed_items: string[];
  resolved_items: string[];
  still_open_items: string[];
  protected_manual_items: string[];
}

export async function runProjectAnalysis(params: {
  projectId: string;
  confirmReplaceApproved?: boolean;
  jobId?: string;
  signal?: AbortSignal;
}) {
  const { projectId, confirmReplaceApproved = false, jobId, signal } = params;
  const db = getDb();
  const startedAt = new Date().toISOString();

  let claimToken: string | undefined;
  let checkpointJson: string | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  if (jobId) {
    const claim = await claimAnalysisJob(jobId);
    if (!claim.claimed) {
      return getLatestAnalysisForProject(projectId);
    }
    claimToken = claim.claimToken;
    checkpointJson = claim.checkpointJson;
    heartbeatTimer = setInterval(() => {
      const now = new Date().toISOString();
      const leaseUntil = new Date(Date.now() + ANALYSIS_LEASE_MS).toISOString();
      void db
        .prepare(
          "UPDATE analysis_jobs SET last_heartbeat_at = ?, lease_expires_at = ?, updated_at = ? WHERE id = ? AND claim_token = ?"
        )
        .run(now, leaseUntil, now, jobId, claimToken!)
        .catch(() => undefined);
    }, ANALYSIS_HEARTBEAT_MS);
    heartbeatTimer.unref?.();
  }

  try {
    await updateJobRow(jobId, {
      status: "initializing",
      started_at: startedAt,
      progress_pct: 10,
      current_stage: "initializing",
      claim_token: claimToken,
    });

    const project = await db
      .prepare("SELECT * FROM projects WHERE id = ?")
      .get<{
        id: string;
        name: string;
        category: string | null;
        description: string | null;
      }>(projectId);
    if (!project) {
      throw new Error("Project not found.");
    }

    const cfg = await db
      .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
      .get<{
        processing_mode: "online" | "offline";
        provider: "sarvam" | "ollama";
        model_identifier: string;
        ollama_base_url: string | null;
        encrypted_api_key: string | null;
        key_iv: string | null;
        key_auth_tag: string | null;
        has_api_key: number;
      }>(projectId);

    if (!cfg) {
      throw new Error("Project processing configuration not found.");
    }

    const loadProjectSourcesSnapshot = async () =>
      db
        .prepare(
          `SELECT sd.id, sd.source_label, sd.source_type,
                  sd.processing_status, sd.extraction_status, sd.error_status,
                  COALESCE(NULLIF(sd.raw_text, ''), se.extracted_text) AS raw_text
           FROM source_documents sd
           LEFT JOIN source_extractions se ON se.source_id = sd.id
           WHERE sd.project_id = ?
           ORDER BY sd.uploaded_at ASC`
        )
        .all<{
          id: string;
          source_label: string;
          source_type: string;
          processing_status: string;
          extraction_status: string;
          error_status: string | null;
          raw_text: string | null;
        }>(projectId);

    let rawSources = await loadProjectSourcesSnapshot();
    if (rawSources.length === 0) {
      throw new Error(
        "Add at least one client message or document before running requirement analysis."
      );
    }

    // Wait for any active background source extraction/indexing jobs to settle (max 60s)
    const ACTIVE_SOURCE_STATES = new Set([
      "Queued",
      "Extracting",
      "Normalizing",
      "Indexing",
    ]);
    const waitDeadline = Date.now() + 60_000;
    while (
      rawSources.some((s) => ACTIVE_SOURCE_STATES.has(s.processing_status)) &&
      Date.now() < waitDeadline
    ) {
      if (signal?.aborted) {
        throw new Error("Analysis was cancelled.");
      }
      await new Promise((r) => setTimeout(r, 300));
      rawSources = await loadProjectSourcesSnapshot();
    }

    const stillActive = rawSources.filter((s) =>
      ACTIVE_SOURCE_STATES.has(s.processing_status)
    );
    if (stillActive.length > 0) {
      throw new Error(
        `Source "${stillActive[0].source_label}" is still ${stillActive[0].processing_status}. Wait for extraction to finish before running analysis.`
      );
    }

    const failedSources = rawSources.filter(
      (s) => s.processing_status === "Failed" || s.extraction_status === "Failed"
    );
    if (failedSources.length > 0) {
      const first = failedSources[0];
      throw new Error(
        `Source "${first.source_label}" failed extraction${
          first.error_status ? `: ${first.error_status}` : "."
        } Retry or remove the failed source before running analysis.`
      );
    }

    const sources = rawSources.map((s) => ({
      id: s.id,
      source_label: s.source_label,
      source_type: s.source_type,
      raw_text: s.raw_text,
    }));

    const evidenceRows = await db
      .prepare(
        "SELECT id, source_id, block_id, exact_quote, location_metadata FROM evidence_units WHERE project_id = ? ORDER BY created_at ASC"
      )
      .all<{
        id: string;
        source_id: string;
        block_id: string;
        exact_quote: string;
        location_metadata: string;
      }>(projectId);

    const evidenceUnits = evidenceRows.map((e) => ({
      id: e.id,
      source_id: e.source_id,
      block_id: e.block_id,
      exact_quote: e.exact_quote,
      location_metadata: JSON.parse(e.location_metadata) as Record<
        string,
        unknown
      >,
    }));

    const emptySources = sources.filter(
      (s) =>
        (!s.raw_text || !s.raw_text.trim()) &&
        !evidenceUnits.some((ev) => ev.source_id === s.id)
    );
    if (emptySources.length > 0) {
      throw new Error(
        `Source "${emptySources[0].source_label}" has no extracted text content. Retry extraction or remove it before analyzing.`
      );
    }

    await updateJobRow(jobId, {
      status: "retrieving_evidence",
      progress_pct: 25,
      current_stage: "retrieving_evidence",
      claim_token: claimToken,
    });
    const ragOut = await searchProjectEvidence({
      projectId,
      query: `${project.name} requirements timeline budget features`,
      topK: 8,
    });

    if (signal?.aborted) {
      throw new Error("Analysis was cancelled.");
    }

    const prevAnalysis = await db
      .prepare(
        "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get<{ id: string; version_number: number }>(projectId);

    const prevReqs = prevAnalysis
      ? ((await db
          .prepare("SELECT * FROM requirements WHERE analysis_id = ?")
          .all(prevAnalysis.id)) as Array<{
          id: string;
          req_code: string;
          title: string;
          description: string;
          status: "confirmed" | "unclear" | "missing" | "conflicting";
          priority: "high" | "medium" | "low";
          freelancer_note: string | null;
          user_approved: number;
          manually_edited: number;
          reviewed: number;
          rejected: number;
        }>)
      : [];

    const prevClarifications: PreviousClarificationSnapshot[] = prevAnalysis
      ? ((await db
          .prepare(
            "SELECT title, question, status, client_reply FROM clarifications WHERE analysis_id = ?"
          )
          .all(prevAnalysis.id)) as unknown as PreviousClarificationSnapshot[])
      : [];

    const adapter = await resolveReasoningAdapter(projectId);

    const input: AnalysisContextInput = {
      projectId: project.id,
      projectName: project.name,
      projectCategory: project.category,
      projectDescription: project.description,
      sources,
      evidenceUnits,
      ragPassages: ragOut.results.map((r) => ({
        source_id: r.source_id,
        chunk_text: r.chunk_text,
        evidence_ids: r.evidence_ids,
      })),
      existingApprovedRequirements: prevReqs
        .filter((r) => r.user_approved === 1)
        .map((r) => ({
          id: r.id,
          req_code: r.req_code,
          title: r.title,
          status: r.status,
        })),
    };

    let genDiagnostics: GenerationDiagnostics | null = null;
    let recoveryAttempts = 0;

    let validated: ValidatedAnalysisOutput;
    let includedSourceIds: string[];
    let sourceCoverage: Array<{
      source_id: string;
      source_label: string;
      source_type: string;
      evidence_units: number;
      cited_requirements: number;
      covered: boolean;
    }>;

    interface AnalysisCheckpoint {
      stage?: string;
      validated?: ValidatedAnalysisOutput;
      includedSourceIds?: string[];
      sourceCoverage?: typeof sourceCoverage;
      genDiagnostics?: GenerationDiagnostics | null;
      recoveryAttempts?: number;
    }

    const parsedCheckpoint: AnalysisCheckpoint | null = (() => {
      if (!checkpointJson) return null;
      try {
        return JSON.parse(checkpointJson) as AnalysisCheckpoint;
      } catch {
        return null;
      }
    })();

    if (
      parsedCheckpoint?.stage === "validated" &&
      parsedCheckpoint.validated &&
      Array.isArray(parsedCheckpoint.includedSourceIds) &&
      Array.isArray(parsedCheckpoint.sourceCoverage)
    ) {
      validated = parsedCheckpoint.validated;
      includedSourceIds = parsedCheckpoint.includedSourceIds;
      sourceCoverage = parsedCheckpoint.sourceCoverage;
      genDiagnostics = parsedCheckpoint.genDiagnostics ?? null;
      recoveryAttempts = parsedCheckpoint.recoveryAttempts ?? 0;
    } else {
      await updateJobRow(jobId, {
        status: "analyzing",
        progress_pct: 40,
        current_stage: "analyzing",
        claim_token: claimToken,
      });

      const totalEvidenceChars =
        evidenceUnits.reduce((acc, ev) => acc + ev.exact_quote.length, 0) ||
        sources.reduce((acc, s) => acc + (s.raw_text?.length ?? 0), 0);

      const totalEvidenceUnits = evidenceUnits.length;

      if (totalEvidenceChars <= 3_500 && totalEvidenceUnits <= 30) {
        const rawPayload = await adapter.analyze_requirements(input, {
          signal,
          onDiagnostics: (d) => {
            genDiagnostics = d;
          },
        });
        if (signal?.aborted) {
          throw new Error("Analysis was cancelled.");
        }
        await updateJobRow(jobId, {
          status: "validating",
          progress_pct: 60,
          current_stage: "validating",
          claim_token: claimToken,
        });
        validated = validateAndGuardAnalysis(rawPayload, input);
      } else {
        const batches: Array<{
          sources: typeof sources;
          evidenceUnits: typeof evidenceUnits;
        }> = [];
        let curSources: typeof sources = [];
        let curUnits: typeof evidenceUnits = [];
        let curChars = 0;

        for (const s of sources) {
          const sUnits = evidenceUnits.filter((u) => u.source_id === s.id);
          if (sUnits.length === 0) {
            const sChars = s.raw_text?.length ?? 0;
            if (curSources.length > 0 && curChars + sChars > 3_500) {
              batches.push({ sources: curSources, evidenceUnits: curUnits });
              curSources = [];
              curUnits = [];
              curChars = 0;
            }
            curSources.push(s);
            curChars += sChars;
            continue;
          }

          for (const u of sUnits) {
            if (
              curUnits.length > 0 &&
              (curUnits.length >= 30 || curChars + u.exact_quote.length > 3_500)
            ) {
              batches.push({ sources: curSources, evidenceUnits: curUnits });
              curSources = [];
              curUnits = [];
              curChars = 0;
            }
            if (!curSources.some((cs) => cs.id === s.id)) {
              curSources.push(s);
            }
            curUnits.push(u);
            curChars += u.exact_quote.length;
          }
        }
        if (curSources.length > 0 || curUnits.length > 0) {
          batches.push({ sources: curSources, evidenceUnits: curUnits });
        }

        const batchValidated: ValidatedAnalysisOutput[] = [];
        for (const batch of batches) {
          if (signal?.aborted) throw new Error("Analysis was cancelled.");
          const batchInput: AnalysisContextInput = {
            ...input,
            sources: batch.sources,
            evidenceUnits: batch.evidenceUnits,
            ragPassages: input.ragPassages.filter((p) =>
              batch.sources.some((s) => s.id === p.source_id)
            ),
          };
          const rawBatch = await adapter.analyze_requirements(batchInput, {
            signal,
            onDiagnostics: (d) => {
              genDiagnostics = d;
            },
          });
          batchValidated.push(validateAndGuardAnalysis(rawBatch, batchInput));
        }
        await updateJobRow(jobId, {
          status: "validating",
          progress_pct: 60,
          current_stage: "validating",
          claim_token: claimToken,
        });
        validated = mergeValidatedAnalyses(batchValidated);
      }

      const getCoveredSourceIds = (v: ValidatedAnalysisOutput) => {
        const set = new Set<string>();
        for (const req of v.requirements) {
          for (const ev of req.evidence) {
            if (ev.source_id) set.add(ev.source_id);
          }
        }
        return set;
      };

      let coveredSources = getCoveredSourceIds(validated);
      const uncoveredSources = sources.filter(
        (s) =>
          !coveredSources.has(s.id) &&
          (evidenceUnits.some((u) => u.source_id === s.id) ||
            Boolean(s.raw_text?.trim()))
      );

      if (
        (validated.requirements.length === 0 || uncoveredSources.length > 0) &&
        !signal?.aborted
      ) {
        const targets =
          validated.requirements.length === 0 ? sources : uncoveredSources;
        const recoveredBatches: ValidatedAnalysisOutput[] =
          validated.requirements.length > 0 ? [validated] : [];

        for (const targetSrc of targets) {
          if (signal?.aborted) throw new Error("Analysis was cancelled.");
          recoveryAttempts += 1;
          const targetUnits = evidenceUnits.filter(
            (u) => u.source_id === targetSrc.id
          );
          const recInput: AnalysisContextInput = {
            ...input,
            sources: [targetSrc],
            evidenceUnits: targetUnits,
            ragPassages: input.ragPassages.filter(
              (p) => p.source_id === targetSrc.id
            ),
          };
          const recRaw = await adapter.analyze_requirements(recInput, { signal });
          recoveredBatches.push(validateAndGuardAnalysis(recRaw, recInput));
        }

        if (recoveredBatches.length > 0) {
          validated = mergeValidatedAnalyses(recoveredBatches);
          coveredSources = getCoveredSourceIds(validated);
        }
      }

      if (validated.requirements.length === 0) {
        throw new Error(
          "AI analysis did not extract any structured requirements from the project sources. Please retry."
        );
      }

      includedSourceIds = sources.map((s) => s.id);
      sourceCoverage = sources.map((s) => {
        const totalUnits = evidenceUnits.filter(
          (u) => u.source_id === s.id
        ).length;
        const citedReqs = validated.requirements.filter((r) =>
          r.evidence.some((e) => e.source_id === s.id)
        ).length;
        return {
          source_id: s.id,
          source_label: s.source_label,
          source_type: s.source_type,
          evidence_units: totalUnits,
          cited_requirements: citedReqs,
          covered: citedReqs > 0 || coveredSources.has(s.id),
        };
      });

      await updateJobRow(jobId, {
        status: "generating_clarifications",
        progress_pct: 75,
        current_stage: "generating_clarifications",
        checkpoint_json: JSON.stringify({
          stage: "validated",
          validated,
          includedSourceIds,
          sourceCoverage,
          genDiagnostics,
          recoveryAttempts,
        }),
        claim_token: claimToken,
      });
    }

    const clarStage = await generateValidatedClarifications({
      requirements: validated.requirements,
      adapter,
      previousClarifications: prevClarifications,
      signal,
    });

    await adapter.generate_brief_sections(
      validated.summary,
      validated.requirements
    );

    if (await isJobCancelled(jobId, signal)) {
      throw new Error("Analysis was cancelled.");
    }

    return await persistCompletedAnalysisOutcome({
      projectId: project.id,
      jobId,
      providerName: adapter.providerName,
      modelIdentifier: adapter.modelIdentifier,
      validated,
      clarStage,
      includedSourceIds,
      sourceCoverage,
      confirmReplaceApproved,
      genDiagnostics,
      recoveryAttempts,
      claimToken,
      prevAnalysis,
      prevReqs,
    });
  } finally {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
    }
  }
}

export async function persistCompletedAnalysisOutcome(params: {
  projectId: string;
  jobId?: string;
  providerName: string;
  modelIdentifier: string;
  validated: ValidatedAnalysisOutput;
  clarStage: Awaited<ReturnType<typeof generateValidatedClarifications>>;
  includedSourceIds: string[];
  sourceCoverage: Array<Record<string, unknown>>;
  confirmReplaceApproved: boolean;
  genDiagnostics?: GenerationDiagnostics | null;
  recoveryAttempts?: number;
  claimToken?: string;
  prevAnalysis?: { id: string; version_number: number } | undefined;
  prevReqs?: Array<{
    id: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    manually_edited: number;
    user_approved: number;
    reviewed: number;
    rejected: number;
    freelancer_note: string | null;
  }>;
}) {
  const {
    projectId,
    jobId,
    providerName,
    modelIdentifier,
    validated,
    clarStage,
    includedSourceIds,
    sourceCoverage,
    confirmReplaceApproved,
    genDiagnostics,
    recoveryAttempts = 0,
    claimToken,
  } = params;
  const db = getDb();

  const prevAnalysis =
    params.prevAnalysis ??
    (await db
      .prepare(
        "SELECT id, version_number FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get<{ id: string; version_number: number }>(projectId));

  const prevReqs =
    params.prevReqs ??
    (prevAnalysis
      ? ((await db
          .prepare("SELECT * FROM requirements WHERE analysis_id = ?")
          .all(prevAnalysis.id)) as unknown as NonNullable<typeof params.prevReqs>)
      : []);

  let diff: AnalysisDiff | null = null;
  if (prevAnalysis) {
    const prevByTitle = new Map(
      prevReqs.map((r) => [r.title.toLowerCase(), r] as const)
    );
    const newItems: string[] = [];
    const changedItems: string[] = [];
    const resolvedItems: string[] = [];
    const stillOpenItems: string[] = [];
    const protectedManual: string[] = [];

    for (const req of validated.requirements) {
      const old = prevByTitle.get(req.title.toLowerCase());
      if (!old) {
        newItems.push(req.title);
      } else {
        if (
          (old.manually_edited || old.user_approved) &&
          !confirmReplaceApproved
        ) {
          protectedManual.push(old.title);
        }
        if (old.status !== req.status) {
          changedItems.push(`${req.title} (${old.status} → ${req.status})`);
          if (req.status === "confirmed") {
            resolvedItems.push(req.title);
          }
        } else if (req.status !== "confirmed") {
          stillOpenItems.push(req.title);
        }
      }
    }

    diff = {
      previous_version: prevAnalysis.version_number,
      new_items: newItems,
      changed_items: changedItems,
      resolved_items: resolvedItems,
      still_open_items: stillOpenItems,
      protected_manual_items: protectedManual,
    };
  }

  const now = new Date().toISOString();
  const analysisId = `anl_${crypto.randomUUID().slice(0, 12)}`;
  const versionNumber = (prevAnalysis?.version_number ?? 0) + 1;

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `INSERT INTO analyses (
          id, project_id, version_number, provider, model_identifier, summary,
          vague_terms_json, missing_info_json, conflicts_json, open_decisions_json,
          warnings_json, diff_json, included_source_ids_json, source_coverage_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        analysisId,
        projectId,
        versionNumber,
        providerName,
        modelIdentifier,
        validated.summary,
        JSON.stringify(validated.vague_terms),
        JSON.stringify(validated.missing_information),
        JSON.stringify(validated.conflicts),
        JSON.stringify(validated.open_decisions),
        JSON.stringify(validated.analysis_warnings),
        diff ? JSON.stringify(diff) : null,
        JSON.stringify(includedSourceIds),
        JSON.stringify(sourceCoverage),
        now
      );

    const insertReq = tx.prepare(
      `INSERT INTO requirements (
        id, analysis_id, project_id, req_code, title, description, category,
        status, priority, evidence_json, ambiguity_json, conflicts_json,
        clarification_needed, clarification_question, validation_warnings_json,
        user_approved, manually_edited, reviewed, rejected, original_llm_json,
        freelancer_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertClar = tx.prepare(
      `INSERT INTO clarifications (
        id, analysis_id, project_id, requirement_id, req_code, title,
        req_status, priority, question, rationale, reason_for_asking, source_quote, status,
        client_reply, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const prevByTitleMap = new Map(
      prevReqs.map((r) => [r.title.toLowerCase(), r] as const)
    );
    const reqIdByCode = new Map<string, string>();

    for (const req of validated.requirements) {
      const reqId = `req_${crypto.randomUUID().slice(0, 12)}`;
      reqIdByCode.set(req.req_code, reqId);
      const originalLlmSnapshot = JSON.stringify({
        title: req.title,
        description: req.description,
        category: req.category,
        status: req.status,
        priority: req.priority,
        rationale: req.rationale ?? null,
        ambiguity: req.ambiguity ?? null,
      });

      const prevMatch = prevByTitleMap.get(req.title.toLowerCase());
      const preservePrev =
        Boolean(prevMatch) &&
        Boolean(prevMatch!.manually_edited || prevMatch!.user_approved) &&
        !confirmReplaceApproved;

      await insertReq.run(
        reqId,
        analysisId,
        projectId,
        req.req_code,
        preservePrev ? prevMatch!.title : req.title,
        preservePrev ? prevMatch!.description : req.description,
        req.category,
        preservePrev ? prevMatch!.status : req.status,
        preservePrev ? prevMatch!.priority : req.priority,
        JSON.stringify(req.evidence),
        req.ambiguity ? JSON.stringify(req.ambiguity) : null,
        JSON.stringify(req.conflicts),
        req.clarification_needed ? 1 : 0,
        req.clarification_question ?? null,
        JSON.stringify(req.validation_warnings),
        preservePrev ? prevMatch!.user_approved : 0,
        preservePrev ? prevMatch!.manually_edited : 0,
        preservePrev ? prevMatch!.reviewed : 0,
        preservePrev ? prevMatch!.rejected : 0,
        originalLlmSnapshot,
        preservePrev ? prevMatch!.freelancer_note : null,
        now,
        now
      );
    }

    for (const clar of clarStage.clarifications) {
      const linkedReqId = reqIdByCode.get(clar.req_code) ?? null;
      await insertClar.run(
        `clr_${crypto.randomUUID().slice(0, 12)}`,
        analysisId,
        projectId,
        linkedReqId,
        clar.req_code,
        clar.title,
        clar.req_status,
        clar.priority,
        clar.question,
        clar.reason,
        clar.reason,
        clar.source_quote,
        clar.status,
        clar.client_reply,
        now,
        now
      );
    }

    const hasUnclear = validated.requirements.some(
      (r) => r.status !== "confirmed"
    );
    await tx
      .prepare(
        "UPDATE projects SET status_label = ?, updated_at = ? WHERE id = ?"
      )
      .run(
        hasUnclear ? "Needs Clarification" : "Brief Ready",
        now,
        projectId
      );
  });

  await generateOrUpdateProjectBrief({
    projectId,
    createdBy: "BriefReady Analysis",
    changeSummary: `Generated evidence-backed brief from Analysis v${versionNumber}.`,
    preserveManualEdits: true,
  });

  const diagnosticsSummary = {
    analysis_id: analysisId,
    job_id: jobId ?? null,
    project_id: projectId,
    provider: providerName,
    model: modelIdentifier,
    ...(genDiagnostics ?? {}),
    requirement_count: validated.requirements.length,
    unresolved_count: validated.requirements.filter(
      (r) => r.status !== "confirmed"
    ).length,
    clarification_count_before: clarStage.countBeforeValidation,
    clarification_count_after: clarStage.countAfterValidation,
    recovery_attempts: recoveryAttempts + clarStage.recoveryAttempts,
    final_status: "completed",
  };
  logStructured("info", "AnalysisComplete", diagnosticsSummary);

  await updateJobRow(jobId, {
    status: "completed",
    analysis_id: analysisId,
    diagnostics: diagnosticsSummary,
    completed_at: new Date().toISOString(),
    progress_pct: 100,
    current_stage: "completed",
    claim_token: claimToken,
  });

  triggerProjectCloudSync(projectId);
  return getLatestAnalysisForProject(projectId);
}

export interface ProjectProgressCounts {
  total_requirements: number;
  confirmed: number;
  unclear: number;
  missing: number;
  conflicting: number;
  reviewed: number;
  open_clarifications: number;
  addressed_clarifications: number;
}

const EMPTY_PROGRESS_COUNTS: ProjectProgressCounts = {
  total_requirements: 0,
  confirmed: 0,
  unclear: 0,
  missing: 0,
  conflicting: 0,
  reviewed: 0,
  open_clarifications: 0,
  addressed_clarifications: 0,
};

function computeProgressCountsFromRows(
  reqs: Array<{ status: string; reviewed: number; rejected: number }>,
  clars: Array<{ status: string; workflow_status?: string }>
): ProjectProgressCounts {
  const activeReqs = reqs.filter((r) => !r.rejected);
  const isClosedClar = (c: { status: string; workflow_status?: string }) => {
    const wf = c.workflow_status || c.status;
    return wf === "resolved" || wf === "closed_without_answer";
  };

  return {
    total_requirements: activeReqs.length,
    confirmed: activeReqs.filter((r) => r.status === "confirmed").length,
    unclear: activeReqs.filter((r) => r.status === "unclear").length,
    missing: activeReqs.filter((r) => r.status === "missing").length,
    conflicting: activeReqs.filter((r) => r.status === "conflicting").length,
    reviewed: activeReqs.filter((r) => Boolean(r.reviewed)).length,
    open_clarifications: clars.filter((c) => !isClosedClar(c)).length,
    addressed_clarifications: clars.filter((c) => isClosedClar(c)).length,
  };
}

export async function computeProjectProgressCounts(
  projectId: string
): Promise<ProjectProgressCounts> {
  const db = getDb();
  const latest = await db
    .prepare(
      "SELECT id FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get<{ id: string }>(projectId);

  if (!latest) {
    return { ...EMPTY_PROGRESS_COUNTS };
  }

  const [reqs, clars] = await Promise.all([
    db
      .prepare(
        "SELECT status, reviewed, rejected FROM requirements WHERE analysis_id = ?"
      )
      .all<{
        status: string;
        reviewed: number;
        rejected: number;
      }>(latest.id),
    db
      .prepare(
        "SELECT status, workflow_status FROM clarifications WHERE analysis_id = ?"
      )
      .all<{ status: string; workflow_status?: string }>(latest.id),
  ]);

  return computeProgressCountsFromRows(reqs, clars);
}

export async function computeProjectProgressCountsBatch(
  projectIds: string[]
): Promise<Map<string, ProjectProgressCounts>> {
  const result = new Map<string, ProjectProgressCounts>();
  for (const pid of projectIds) {
    result.set(pid, { ...EMPTY_PROGRESS_COUNTS });
  }
  if (projectIds.length === 0) return result;

  const db = getDb();
  const placeholders = projectIds.map(() => "?").join(", ");
  const analysisRows = await db
    .prepare(
      `SELECT id, project_id, version_number
       FROM analyses
       WHERE project_id IN (${placeholders})
       ORDER BY project_id, version_number DESC`
    )
    .all<{ id: string; project_id: string; version_number: number }>(
      ...projectIds
    );

  const latestByProject = new Map<string, string>();
  const projectByAnalysis = new Map<string, string>();
  for (const row of analysisRows) {
    if (!latestByProject.has(row.project_id)) {
      latestByProject.set(row.project_id, row.id);
      projectByAnalysis.set(row.id, row.project_id);
    }
  }

  const analysisIds = Array.from(projectByAnalysis.keys());
  if (analysisIds.length === 0) return result;

  const aPlaceholders = analysisIds.map(() => "?").join(", ");
  const [reqAggs, clarAggs] = await Promise.all([
    db
      .prepare(
        `SELECT analysis_id,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 THEN 1 ELSE 0 END) AS total_requirements,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'unclear' THEN 1 ELSE 0 END) AS unclear,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'missing' THEN 1 ELSE 0 END) AS missing,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'conflicting' THEN 1 ELSE 0 END) AS conflicting,
                SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND COALESCE(reviewed, 0) = 1 THEN 1 ELSE 0 END) AS reviewed
         FROM requirements
         WHERE analysis_id IN (${aPlaceholders})
         GROUP BY analysis_id`
      )
      .all<{
        analysis_id: string;
        total_requirements: number;
        confirmed: number;
        unclear: number;
        missing: number;
        conflicting: number;
        reviewed: number;
      }>(...analysisIds),
    db
      .prepare(
        `SELECT analysis_id,
                SUM(CASE WHEN COALESCE(NULLIF(workflow_status, ''), status) IN ('resolved', 'closed_without_answer') THEN 1 ELSE 0 END) AS addressed_clarifications,
                SUM(CASE WHEN COALESCE(NULLIF(workflow_status, ''), status) NOT IN ('resolved', 'closed_without_answer') THEN 1 ELSE 0 END) AS open_clarifications
         FROM clarifications
         WHERE analysis_id IN (${aPlaceholders})
         GROUP BY analysis_id`
      )
      .all<{
        analysis_id: string;
        addressed_clarifications: number;
        open_clarifications: number;
      }>(...analysisIds),
  ]);

  for (const r of reqAggs) {
    const pid = projectByAnalysis.get(r.analysis_id);
    if (!pid) continue;
    const entry = result.get(pid);
    if (!entry) continue;
    entry.total_requirements = Number(r.total_requirements || 0);
    entry.confirmed = Number(r.confirmed || 0);
    entry.unclear = Number(r.unclear || 0);
    entry.missing = Number(r.missing || 0);
    entry.conflicting = Number(r.conflicting || 0);
    entry.reviewed = Number(r.reviewed || 0);
  }

  for (const c of clarAggs) {
    const pid = projectByAnalysis.get(c.analysis_id);
    if (!pid) continue;
    const entry = result.get(pid);
    if (!entry) continue;
    entry.addressed_clarifications = Number(c.addressed_clarifications || 0);
    entry.open_clarifications = Number(c.open_clarifications || 0);
  }

  return result;
}

export async function getLatestAnalysisForProject(projectId: string) {
  const db = getDb();
  const analysis = await db
    .prepare(
      "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get<{
      id: string;
      project_id: string;
      version_number: number;
      provider: string;
      model_identifier: string;
      summary: string;
      vague_terms_json: string;
      missing_info_json: string;
      conflicts_json: string;
      open_decisions_json: string;
      warnings_json: string;
      diff_json: string | null;
      included_source_ids_json?: string;
      source_coverage_json?: string;
      created_at: string;
    }>(projectId);

  if (!analysis) return null;

  const [reqs, clarifications, brief] = await Promise.all([
    db
      .prepare(
        "SELECT * FROM requirements WHERE analysis_id = ? ORDER BY req_code ASC"
      )
      .all<Record<string, unknown>>(analysis.id),
    db
      .prepare(
        "SELECT * FROM clarifications WHERE analysis_id = ? ORDER BY req_code ASC"
      )
      .all<Record<string, unknown>>(analysis.id),
    db
      .prepare("SELECT * FROM brief_drafts WHERE analysis_id = ? LIMIT 1")
      .get<Record<string, unknown>>(analysis.id),
  ]);

  const progressCounts = computeProgressCountsFromRows(
    reqs.map((r) => ({
      status: String(r.status || ""),
      reviewed: Number(r.reviewed || 0),
      rejected: Number(r.rejected || 0),
    })),
    clarifications.map((c) => ({
      status: String(c.status || ""),
      workflow_status: c.workflow_status ? String(c.workflow_status) : undefined,
    }))
  );

  return {
    progress_counts: progressCounts,
    analysis: {
      id: analysis.id,
      project_id: analysis.project_id,
      version_number: analysis.version_number,
      provider: analysis.provider,
      model_identifier: analysis.model_identifier,
      summary: analysis.summary,
      vague_terms: JSON.parse(analysis.vague_terms_json),
      missing_information: JSON.parse(analysis.missing_info_json),
      conflicts: JSON.parse(analysis.conflicts_json),
      open_decisions: JSON.parse(analysis.open_decisions_json),
      warnings: JSON.parse(analysis.warnings_json),
      diff: analysis.diff_json ? JSON.parse(analysis.diff_json) : null,
      included_source_ids: JSON.parse(
        analysis.included_source_ids_json || "[]"
      ),
      source_coverage: JSON.parse(analysis.source_coverage_json || "[]"),
      created_at: analysis.created_at,
    },
    requirements: reqs.map((r) => ({
      ...r,
      evidence: JSON.parse(String(r.evidence_json || "[]")),
      ambiguity: r.ambiguity_json
        ? JSON.parse(String(r.ambiguity_json))
        : null,
      conflicts: JSON.parse(String(r.conflicts_json || "[]")),
      validation_warnings: JSON.parse(
        String(r.validation_warnings_json || "[]")
      ),
      clarification_needed: Boolean(r.clarification_needed),
      user_approved: Boolean(r.user_approved),
      manually_edited: Boolean(r.manually_edited),
      reviewed: Boolean(r.reviewed),
      rejected: Boolean(r.rejected),
      original_llm: r.original_llm_json
        ? JSON.parse(String(r.original_llm_json))
        : null,
    })),
    clarifications: clarifications.map((c) => ({
      ...c,
      workflow_status: c.workflow_status || (c.status === "resolved" ? "resolved" : "open"),
      freelancer_review_status:
        c.freelancer_review_status ||
        (c.status === "resolved" ? "addressed" : "not_reviewed"),
      proposed_update: c.proposed_update_json
        ? JSON.parse(String(c.proposed_update_json))
        : null,
    })),
    brief: brief
      ? {
          ...brief,
          sections: JSON.parse(String(brief.sections_json || "[]")),
        }
      : null,
  };
}
