import crypto from "node:crypto";
import { triggerProjectCloudSync } from "../cloudSync.js";
import { getDb } from "../db.js";
import { shouldUseRemoteLocalWorker } from "../intelligence/pipeline.js";
import { searchProjectEvidence } from "../intelligence/rag.js";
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

function isJobCancelled(jobId: string | undefined, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (!jobId) return false;
  if (cancelledAnalysisJobIds.has(jobId)) return true;
  const row = getDb()
    .prepare("SELECT status FROM analysis_jobs WHERE id = ?")
    .get(jobId) as { status: string } | undefined;
  return row?.status === "cancelled";
}

function updateJobRow(
  jobId: string | undefined,
  fields: {
    status?: AnalysisJobStatus;
    analysis_id?: string | null;
    error_message?: string | null;
    diagnostics?: Record<string, unknown>;
    started_at?: string;
    completed_at?: string;
  }
) {
  if (!jobId) return;
  const db = getDb();
  const current = db
    .prepare("SELECT project_id, status FROM analysis_jobs WHERE id = ?")
    .get(jobId) as { project_id: string; status: string } | undefined;
  if (current?.status === "cancelled" && fields.status !== "cancelled") {
    return;
  }
  const now = new Date().toISOString();
  const sets: string[] = ["updated_at = ?"];
  const vals: Array<string | null> = [now];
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
  vals.push(jobId);
  db.prepare(`UPDATE analysis_jobs SET ${sets.join(", ")} WHERE id = ?`).run(
    ...vals
  );
  if (current?.project_id) {
    triggerProjectCloudSync(current.project_id);
  }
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
    isJobCancelled(jobId)
  ) {
    return false;
  }

  scheduledAnalysisJobIds.add(jobId);
  const ctrl = new AbortController();
  activeJobAbortControllers.set(jobId, ctrl);

  void (async () => {
    try {
      if (isJobCancelled(jobId, ctrl.signal)) {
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
        isJobCancelled(jobId, ctrl.signal) ||
        msg.toLowerCase().includes("cancelled");
      updateJobRow(jobId, {
        status: isCancelled ? "cancelled" : "failed",
        error_message: isCancelled ? "Cancelled by user." : msg,
        completed_at: new Date().toISOString(),
      });
    } finally {
      activeJobAbortControllers.delete(jobId);
      scheduledAnalysisJobIds.delete(jobId);
    }
  })();

  return true;
}

/**
 * Recovers queued and interrupted analysis jobs from SQLite on application startup.
 * Interrupted in-flight jobs are reset to 'queued' (never marked successful) and
 * scheduled at most once per active project job.
 */
export function recoverInterruptedAnalysisJobs(): number {
  const db = getDb();
  const placeholders = ACTIVE_ANALYSIS_JOB_STATUSES.map(() => "?").join(", ");
  const activeRows = db
    .prepare(
      `SELECT id, project_id, status, confirm_replace_approved, diagnostics_json
       FROM analysis_jobs
       WHERE execution_target = 'cloud'
         AND status IN (${placeholders})
       ORDER BY created_at ASC`
    )
    .all(...ACTIVE_ANALYSIS_JOB_STATUSES) as Array<{
    id: string;
    project_id: string;
    status: string;
    confirm_replace_approved: number;
    diagnostics_json: string | null;
  }>;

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

  const now = new Date().toISOString();
  for (const old of supersededRows) {
    db.prepare(
      `UPDATE analysis_jobs
       SET status = 'failed',
           error_message = 'Superseded by newer analysis job.',
           completed_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(now, now, old.id);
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
      db.prepare(
        `UPDATE analysis_jobs
         SET status = 'queued',
             error_message = NULL,
             diagnostics_json = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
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

  return recoveredCount;
}

export function getAnalysisJob(projectId: string, jobId: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM analysis_jobs WHERE id = ? AND project_id = ?")
    .get(jobId, projectId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    ...row,
    confirm_replace_approved: Boolean(row.confirm_replace_approved),
    diagnostics: row.diagnostics_json
      ? JSON.parse(String(row.diagnostics_json))
      : null,
  };
}

export function getActiveAnalysisJob(projectId: string) {
  const db = getDb();
  const placeholders = ACTIVE_ANALYSIS_JOB_STATUSES.map(() => "?").join(", ");
  const row = db
    .prepare(
      `SELECT * FROM analysis_jobs
       WHERE project_id = ?
         AND status IN (${placeholders})
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(projectId, ...ACTIVE_ANALYSIS_JOB_STATUSES) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    ...row,
    confirm_replace_approved: Boolean(row.confirm_replace_approved),
    diagnostics: row.diagnostics_json
      ? JSON.parse(String(row.diagnostics_json))
      : null,
  };
}

export function cancelAnalysisJob(projectId: string, jobId: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM analysis_jobs WHERE id = ? AND project_id = ?")
    .get(jobId, projectId) as { id: string; status: string } | undefined;
  if (!row) return null;

  cancelledAnalysisJobIds.add(jobId);
  const ctrl = activeJobAbortControllers.get(jobId);
  if (ctrl) {
    ctrl.abort();
    activeJobAbortControllers.delete(jobId);
  }
  scheduledAnalysisJobIds.delete(jobId);

  if (
    !["completed", "failed", "cancelled"].includes(row.status)
  ) {
    updateJobRow(jobId, {
      status: "cancelled",
      error_message: "Cancelled by user.",
      completed_at: new Date().toISOString(),
    });
  }
  return getAnalysisJob(projectId, jobId);
}

export function startProjectAnalysisJob(params: {
  projectId: string;
  confirmReplaceApproved?: boolean;
}) {
  const { projectId, confirmReplaceApproved = false } = params;
  const db = getDb();

  const existingActive = getActiveAnalysisJob(projectId);
  if (existingActive) {
    return { job: existingActive, duplicate: true };
  }

  const cfg = db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get(projectId) as
    | { processing_mode: string; model_identifier: string }
    | undefined;

  const mode: "online" | "offline" =
    cfg?.processing_mode === "online" ? "online" : "offline";
  const remoteWorker = shouldUseRemoteLocalWorker(mode);
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO analysis_jobs (
      id, project_id, analysis_id, provider, model_identifier, status,
      confirm_replace_approved, error_message, diagnostics_json,
      execution_target, progress_stage, idempotency_key,
      started_at, completed_at, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, 'queued', ?, NULL, NULL, ?, ?, ?, NULL, NULL, ?, ?)`
  ).run(
    jobId,
    projectId,
    mode === "online" ? "sarvam" : "ollama",
    cfg?.model_identifier || "qwen3:8b",
    confirmReplaceApproved ? 1 : 0,
    remoteWorker ? "local_worker" : "cloud",
    remoteWorker ? "queued_for_local_worker" : "queued",
    `anljob:${projectId}:${jobId}`,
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

  return { job: getAnalysisJob(projectId, jobId), duplicate: false };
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
  updateJobRow(jobId, { status: "initializing", started_at: startedAt });

  const project = db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(projectId) as
    | {
        id: string;
        name: string;
        category: string | null;
        description: string | null;
      }
    | undefined;
  if (!project) {
    throw new Error("Project not found.");
  }

  const cfg = db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get(projectId) as
    | {
        processing_mode: "online" | "offline";
        provider: "sarvam" | "ollama";
        model_identifier: string;
        ollama_base_url: string | null;
        encrypted_api_key: string | null;
        key_iv: string | null;
        key_auth_tag: string | null;
        has_api_key: number;
      }
    | undefined;

  if (!cfg) {
    throw new Error("Project processing configuration not found.");
  }

  const loadProjectSourcesSnapshot = () =>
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
      .all(projectId) as Array<{
      id: string;
      source_label: string;
      source_type: string;
      processing_status: string;
      extraction_status: string;
      error_status: string | null;
      raw_text: string | null;
    }>;

  let rawSources = loadProjectSourcesSnapshot();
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
    rawSources = loadProjectSourcesSnapshot();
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

  const evidenceRows = db
    .prepare(
      "SELECT id, source_id, block_id, exact_quote, location_metadata FROM evidence_units WHERE project_id = ? ORDER BY created_at ASC"
    )
    .all(projectId) as Array<{
    id: string;
    source_id: string;
    block_id: string;
    exact_quote: string;
    location_metadata: string;
  }>;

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

  updateJobRow(jobId, { status: "retrieving_evidence" });
  const ragOut = await searchProjectEvidence({
    projectId,
    query: `${project.name} requirements timeline budget features`,
    topK: 8,
  });

  if (signal?.aborted) {
    throw new Error("Analysis was cancelled.");
  }

  const prevAnalysis = db
    .prepare(
      "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(projectId) as
    | { id: string; version_number: number }
    | undefined;

  const prevReqs = prevAnalysis
    ? (db
        .prepare("SELECT * FROM requirements WHERE analysis_id = ?")
        .all(prevAnalysis.id) as Array<{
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
    ? (db
        .prepare(
          "SELECT title, question, status, client_reply FROM clarifications WHERE analysis_id = ?"
        )
        .all(prevAnalysis.id) as unknown as PreviousClarificationSnapshot[])
    : [];

  const adapter = resolveReasoningAdapter(projectId);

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
  updateJobRow(jobId, { status: "analyzing" });

  const totalEvidenceChars =
    evidenceUnits.reduce((acc, ev) => acc + ev.exact_quote.length, 0) ||
    sources.reduce((acc, s) => acc + (s.raw_text?.length ?? 0), 0);

  const totalEvidenceUnits = evidenceUnits.length;
  let validated: ValidatedAnalysisOutput;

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
    updateJobRow(jobId, { status: "validating" });
    validated = validateAndGuardAnalysis(rawPayload, input);
  } else {
    // Hierarchical chunking across sources and within large documents (<=30 units / <=3500 chars per call)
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
    updateJobRow(jobId, { status: "validating" });
    validated = mergeValidatedAnalyses(batchValidated);
  }

  // Coverage & empty-output recovery: ensure every eligible source is represented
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

  const includedSourceIds = sources.map((s) => s.id);
  const sourceCoverage = sources.map((s) => {
    const totalUnits = evidenceUnits.filter((u) => u.source_id === s.id).length;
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

  updateJobRow(jobId, { status: "generating_clarifications" });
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

  if (isJobCancelled(jobId, signal)) {
    throw new Error("Analysis was cancelled.");
  }

  return persistCompletedAnalysisOutcome({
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
    prevAnalysis,
    prevReqs,
  });
}

export function persistCompletedAnalysisOutcome(params: {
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
  } = params;
  const db = getDb();

  const prevAnalysis =
    params.prevAnalysis ??
    (db
      .prepare(
        "SELECT id, version_number FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get(projectId) as { id: string; version_number: number } | undefined);

  const prevReqs =
    params.prevReqs ??
    (prevAnalysis
      ? (db
          .prepare("SELECT * FROM requirements WHERE analysis_id = ?")
          .all(prevAnalysis.id) as NonNullable<typeof params.prevReqs>)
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
        if ((old.manually_edited || old.user_approved) && !confirmReplaceApproved) {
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

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO analyses (
        id, project_id, version_number, provider, model_identifier, summary,
        vague_terms_json, missing_info_json, conflicts_json, open_decisions_json,
        warnings_json, diff_json, included_source_ids_json, source_coverage_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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

    const insertReq = db.prepare(
      `INSERT INTO requirements (
        id, analysis_id, project_id, req_code, title, description, category,
        status, priority, evidence_json, ambiguity_json, conflicts_json,
        clarification_needed, clarification_question, validation_warnings_json,
        user_approved, manually_edited, reviewed, rejected, original_llm_json,
        freelancer_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertClar = db.prepare(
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

      insertReq.run(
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
      insertClar.run(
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
    db.prepare(
      "UPDATE projects SET status_label = ?, updated_at = ? WHERE id = ?"
    ).run(hasUnclear ? "Needs Clarification" : "Brief Ready", now, projectId);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  generateOrUpdateProjectBrief({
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
  console.info("[BriefReady:Analysis]", JSON.stringify(diagnosticsSummary));

  updateJobRow(jobId, {
    status: "completed",
    analysis_id: analysisId,
    diagnostics: diagnosticsSummary,
    completed_at: new Date().toISOString(),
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

export function computeProjectProgressCounts(
  projectId: string
): ProjectProgressCounts {
  const db = getDb();
  const latest = db
    .prepare(
      "SELECT id FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(projectId) as { id: string } | undefined;

  if (!latest) {
    return {
      total_requirements: 0,
      confirmed: 0,
      unclear: 0,
      missing: 0,
      conflicting: 0,
      reviewed: 0,
      open_clarifications: 0,
      addressed_clarifications: 0,
    };
  }

  const reqs = db
    .prepare(
      "SELECT status, reviewed, rejected FROM requirements WHERE analysis_id = ?"
    )
    .all(latest.id) as Array<{
    status: string;
    reviewed: number;
    rejected: number;
  }>;

  const activeReqs = reqs.filter((r) => !r.rejected);
  const clars = db
    .prepare(
      "SELECT status, workflow_status FROM clarifications WHERE analysis_id = ?"
    )
    .all(latest.id) as Array<{ status: string; workflow_status?: string }>;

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

export function getLatestAnalysisForProject(projectId: string) {
  const db = getDb();
  const analysis = db
    .prepare(
      "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(projectId) as
    | {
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
      }
    | undefined;

  if (!analysis) return null;

  const reqs = db
    .prepare(
      "SELECT * FROM requirements WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id) as Array<Record<string, unknown>>;

  const clarifications = db
    .prepare(
      "SELECT * FROM clarifications WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id) as Array<Record<string, unknown>>;

  const brief = db
    .prepare("SELECT * FROM brief_drafts WHERE analysis_id = ? LIMIT 1")
    .get(analysis.id) as Record<string, unknown> | undefined;

  return {
    progress_counts: computeProjectProgressCounts(projectId),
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
