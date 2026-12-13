import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  hasLocalProjectsForUser,
  hydrateSingleProjectFromCloud,
  hydrateUserFromCloud,
  hydrateWorkspacesForUser,
  isCloudSyncEnabled,
  syncProjectToCloud,
  triggerProjectCloudSync,
} from "../cloudSync.js";
import { getDb, isPostgresAuthoritative, withTransaction } from "../db.js";
import { shouldUseRemoteLocalWorker } from "../intelligence/pipeline.js";
import {
  cancelAnalysisJob,
  computeProjectProgressCounts,
  getActiveAnalysisJob,
  getAnalysisJob,
  getLatestAnalysisForProject,
  runProjectAnalysis,
  startProjectAnalysisJob,
} from "../reasoning/engine.js";
import { resolveReasoningAdapter } from "../reasoning/router.js";
import {
  assertProjectAccess,
  listAccessibleProjectsForUser,
} from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const analysisRouter = Router({ mergeParams: true });
analysisRouter.use(requireUser);
analysisRouter.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const projectId = paramStr(req.params.id);
    res.on("finish", () => {
      if (res.statusCode < 400 && projectId) {
        triggerProjectCloudSync(projectId);
      }
    });
  }
  next();
});

analysisRouter.get("/latest", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;

  const latest = await getLatestAnalysisForProject(project.id);
  res.json({ result: latest });
});

analysisRouter.get("/history", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT id, version_number, provider, model_identifier, summary, created_at
       FROM analyses WHERE project_id = ? ORDER BY version_number DESC`
    )
    .all(project.id);

  res.json({ analyses: rows });
});

analysisRouter.post("/run", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const confirmReplace = Boolean(req.body?.confirm_replace_approved);
  const runAsync =
    req.body?.async === true || String(req.query.async || "") === "true";

  if (runAsync) {
    const { job, duplicate } = await startProjectAnalysisJob({
      projectId: project.id,
      confirmReplaceApproved: confirmReplace,
    });
    if (isCloudSyncEnabled()) {
      await syncProjectToCloud(project.id).catch(() => undefined);
    }
    res.status(duplicate ? 200 : 202).json({ job, duplicate });
    return;
  }

  // Disable HTTP socket timeout for long-running inference
  req.setTimeout(0);
  res.setTimeout(0);

  try {
    const result = await runProjectAnalysis({
      projectId: project.id,
      confirmReplaceApproved: confirmReplace,
    });
    res.status(201).json({ result });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Requirement analysis failed.";
    res.status(400).json({ error: message });
  }
});

analysisRouter.get("/jobs/active", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  let job = (await getActiveAnalysisJob(access.project.id)) as
    | { execution_target?: string }
    | null;
  if (
    isCloudSyncEnabled() &&
    (job?.execution_target === "local_worker" ||
      (!job && shouldUseRemoteLocalWorker("offline")))
  ) {
    await hydrateSingleProjectFromCloud(access.project.id, req.user!.id).catch(
      () => undefined
    );
    job = (await getActiveAnalysisJob(access.project.id)) as
      | { execution_target?: string }
      | null;
  }
  res.json({ job });
});

analysisRouter.get("/jobs/:jobId", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;
  const jobId = paramStr(req.params.jobId);
  let job = (await getAnalysisJob(project.id, jobId)) as
    | { status?: string; execution_target?: string }
    | null;

  const isTerminal =
    job?.status === "completed" ||
    job?.status === "failed" ||
    job?.status === "cancelled";

  if (
    isCloudSyncEnabled() &&
    (!job || (job.execution_target === "local_worker" && !isTerminal))
  ) {
    await hydrateSingleProjectFromCloud(project.id, req.user!.id).catch(
      () => undefined
    );
    job = (await getAnalysisJob(project.id, jobId)) as
      | { status?: string; execution_target?: string }
      | null;
  }

  if (!job) {
    res.status(404).json({ error: "Analysis job not found." });
    return;
  }
  const result =
    job.status === "completed" ? await getLatestAnalysisForProject(project.id) : null;
  res.json({ job, result });
});

analysisRouter.post("/jobs/:jobId/cancel", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const job = await cancelAnalysisJob(project.id, paramStr(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: "Analysis job not found." });
    return;
  }
  res.json({ job });
});

analysisRouter.get(
  "/requirements/:reqId/revisions",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
    if (!access) return;
    const project = access.project;
    const reqId = paramStr(req.params.reqId);

    const db = getDb();
    const row = await db
      .prepare(
        "SELECT original_llm_json FROM requirements WHERE id = ? AND project_id = ?"
      )
      .get<{ original_llm_json: string | null }>(reqId, project.id);

    if (!row) {
      res.status(404).json({ error: "Requirement not found." });
      return;
    }

    const revisions = await db
      .prepare(
        "SELECT * FROM requirement_revisions WHERE requirement_id = ? ORDER BY created_at DESC"
      )
      .all<{
        id: string;
        changed_fields_json: string;
        previous_values_json: string;
        new_values_json: string;
        changed_by: string;
        created_at: string;
      }>(reqId);

    res.json({
      original_llm: row.original_llm_json
        ? JSON.parse(row.original_llm_json)
        : null,
      revisions: revisions.map((rv) => ({
        id: rv.id,
        changed_fields: JSON.parse(rv.changed_fields_json),
        previous_values: JSON.parse(rv.previous_values_json),
        new_values: JSON.parse(rv.new_values_json),
        changed_by: rv.changed_by,
        created_at: rv.created_at,
      })),
    });
  }
);

analysisRouter.patch("/requirements/:reqId", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const reqId = paramStr(req.params.reqId);

  const db = getDb();
  const existing = await db
    .prepare("SELECT * FROM requirements WHERE id = ? AND project_id = ?")
    .get<Record<string, unknown>>(reqId, project.id);

  if (!existing) {
    res.status(404).json({ error: "Requirement not found." });
    return;
  }

  const {
    title,
    description,
    status,
    priority,
    freelancer_note,
    user_approved,
    reviewed,
    rejected,
  } = req.body ?? {};
  const now = new Date().toISOString();

  const validStatuses = new Set([
    "confirmed",
    "unclear",
    "missing",
    "conflicting",
  ]);
  const validPriorities = new Set(["high", "medium", "low"]);

  const nextTitle =
    typeof title === "string" && title.trim()
      ? title.trim()
      : String(existing.title);
  const nextDesc =
    typeof description === "string" && description.trim()
      ? description.trim()
      : String(existing.description);
  const nextStatus =
    typeof status === "string" && validStatuses.has(status)
      ? status
      : String(existing.status);
  const nextPriority =
    typeof priority === "string" && validPriorities.has(priority)
      ? priority
      : String(existing.priority);
  const nextNote =
    typeof freelancer_note === "string"
      ? freelancer_note
      : (existing.freelancer_note as string | null);
  const nextApproved =
    typeof user_approved === "boolean"
      ? user_approved
        ? 1
        : 0
      : Number(existing.user_approved || 0);
  const nextReviewed =
    typeof reviewed === "boolean"
      ? reviewed
        ? 1
        : 0
      : Number(existing.reviewed || 0);
  const nextRejected =
    typeof rejected === "boolean"
      ? rejected
        ? 1
        : 0
      : Number(existing.rejected || 0);

  const changedFields: string[] = [];
  const prevVals: Record<string, unknown> = {};
  const newVals: Record<string, unknown> = {};

  const track = (field: string, oldV: unknown, newV: unknown) => {
    if (oldV !== newV) {
      changedFields.push(field);
      prevVals[field] = oldV;
      newVals[field] = newV;
    }
  };

  track("title", existing.title, nextTitle);
  track("description", existing.description, nextDesc);
  track("status", existing.status, nextStatus);
  track("priority", existing.priority, nextPriority);
  track("freelancer_note", existing.freelancer_note, nextNote);
  track("user_approved", Boolean(existing.user_approved), Boolean(nextApproved));
  track("reviewed", Boolean(existing.reviewed), Boolean(nextReviewed));
  track("rejected", Boolean(existing.rejected), Boolean(nextRejected));

  const isManualContentEdit =
    nextTitle !== existing.title ||
    nextDesc !== existing.description ||
    nextStatus !== existing.status;

  const updatedProgress = await withTransaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE requirements
         SET title = ?, description = ?, status = ?, priority = ?,
             freelancer_note = ?, user_approved = ?, reviewed = ?, rejected = ?,
             manually_edited = CASE WHEN ? = 1 THEN 1 ELSE manually_edited END,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextTitle,
        nextDesc,
        nextStatus,
        nextPriority,
        nextNote,
        nextApproved,
        nextReviewed,
        nextRejected,
        isManualContentEdit ? 1 : 0,
        now,
        reqId
      );

    if (changedFields.length > 0) {
      await tx
        .prepare(
          `INSERT INTO requirement_revisions (
            id, requirement_id, project_id, changed_fields_json,
            previous_values_json, new_values_json, changed_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `rev_${crypto.randomUUID().slice(0, 12)}`,
          reqId,
          project.id,
          JSON.stringify(changedFields),
          JSON.stringify(prevVals),
          JSON.stringify(newVals),
          req.user!.email,
          now
        );
    }

    // Sync canonical Clarification Centre row
    const linkedClar = await tx
      .prepare("SELECT * FROM clarifications WHERE requirement_id = ?")
      .get<Record<string, unknown>>(reqId);

    if (nextStatus === "confirmed" || nextRejected === 1) {
      if (linkedClar) {
        await tx
          .prepare(
            "UPDATE clarifications SET status = 'resolved', req_status = ?, updated_at = ? WHERE id = ?"
          )
          .run(nextStatus, now, linkedClar.id);
      }
    } else {
      if (linkedClar) {
        await tx
          .prepare(
            "UPDATE clarifications SET title = ?, req_status = ?, priority = ?, status = 'open', updated_at = ? WHERE id = ?"
          )
          .run(nextTitle, nextStatus, nextPriority, now, linkedClar.id);
      } else {
        await tx
          .prepare(
            `INSERT INTO clarifications (
              id, analysis_id, project_id, requirement_id, req_code, title,
              req_status, priority, question, rationale, reason_for_asking,
              source_quote, status, client_reply, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'open', NULL, ?, ?)`
          )
          .run(
            `clr_${crypto.randomUUID().slice(0, 12)}`,
            existing.analysis_id,
            project.id,
            reqId,
            existing.req_code,
            nextTitle,
            nextStatus,
            nextPriority,
            (existing.clarification_question as string | null) ||
              `Please clarify "${nextTitle}" before finalizing scope.`,
            "Updated manually by freelancer in Workspace.",
            "Updated manually by freelancer in Workspace.",
            now,
            now
          );
      }
    }

    const analysisIdStr = String(existing.analysis_id);
    const [reqAgg, clarAgg] = await Promise.all([
      tx
        .prepare(
          `SELECT
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 THEN 1 ELSE 0 END) AS total_requirements,
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'unclear' THEN 1 ELSE 0 END) AS unclear,
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'missing' THEN 1 ELSE 0 END) AS missing,
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND status = 'conflicting' THEN 1 ELSE 0 END) AS conflicting,
             SUM(CASE WHEN COALESCE(rejected, 0) = 0 AND COALESCE(reviewed, 0) = 1 THEN 1 ELSE 0 END) AS reviewed
           FROM requirements WHERE analysis_id = ?`
        )
        .get<{
          total_requirements: number;
          confirmed: number;
          unclear: number;
          missing: number;
          conflicting: number;
          reviewed: number;
        }>(analysisIdStr),
      tx
        .prepare(
          `SELECT
             SUM(CASE WHEN COALESCE(NULLIF(workflow_status, ''), status) IN ('resolved', 'closed_without_answer') THEN 1 ELSE 0 END) AS addressed_clarifications,
             SUM(CASE WHEN COALESCE(NULLIF(workflow_status, ''), status) NOT IN ('resolved', 'closed_without_answer') THEN 1 ELSE 0 END) AS open_clarifications
           FROM clarifications WHERE analysis_id = ?`
        )
        .get<{
          addressed_clarifications: number;
          open_clarifications: number;
        }>(analysisIdStr),
    ]);

    const counts = {
      total_requirements: Number(reqAgg?.total_requirements || 0),
      confirmed: Number(reqAgg?.confirmed || 0),
      unclear: Number(reqAgg?.unclear || 0),
      missing: Number(reqAgg?.missing || 0),
      conflicting: Number(reqAgg?.conflicting || 0),
      reviewed: Number(reqAgg?.reviewed || 0),
      open_clarifications: Number(clarAgg?.open_clarifications || 0),
      addressed_clarifications: Number(clarAgg?.addressed_clarifications || 0),
    };
    const hasOpen =
      counts.unclear + counts.missing + counts.conflicting > 0;
    await tx
      .prepare(
        "UPDATE projects SET status_label = ?, updated_at = ? WHERE id = ?"
      )
      .run(hasOpen ? "Needs Clarification" : "Brief Ready", now, project.id);
    return counts;
  });

  const [updated, clarifications] = await Promise.all([
    db
      .prepare("SELECT * FROM requirements WHERE id = ?")
      .get<Record<string, unknown>>(reqId),
    db
      .prepare(
        "SELECT * FROM clarifications WHERE analysis_id = ? ORDER BY req_code ASC"
      )
      .all(String(existing.analysis_id)),
  ]);

  res.json({
    requirement: {
      ...updated!,
      evidence: JSON.parse(String(updated!.evidence_json || "[]")),
      ambiguity: updated!.ambiguity_json
        ? JSON.parse(String(updated!.ambiguity_json))
        : null,
      conflicts: JSON.parse(String(updated!.conflicts_json || "[]")),
      validation_warnings: JSON.parse(
        String(updated!.validation_warnings_json || "[]")
      ),
      clarification_needed: Boolean(updated!.clarification_needed),
      user_approved: Boolean(updated!.user_approved),
      manually_edited: Boolean(updated!.manually_edited),
      reviewed: Boolean(updated!.reviewed),
      rejected: Boolean(updated!.rejected),
      original_llm: updated!.original_llm_json
        ? JSON.parse(String(updated!.original_llm_json))
        : null,
    },
    clarifications,
    progress_counts: updatedProgress,
  });
});

function formatClarRow(row: Record<string, unknown>) {
  return {
    ...row,
    workflow_status:
      row.workflow_status ||
      (row.status === "resolved" ? "resolved" : "open"),
    freelancer_review_status:
      row.freelancer_review_status ||
      (row.status === "resolved" ? "addressed" : "not_reviewed"),
    proposed_update: row.proposed_update_json
      ? JSON.parse(String(row.proposed_update_json))
      : null,
  };
}

analysisRouter.get(
  "/clarifications/:clarId/revisions",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
    if (!access) return;
    const project = access.project;
    const clarId = paramStr(req.params.clarId);
    const db = getDb();
    const clar = await db
      .prepare(
        "SELECT question, sent_question_snapshot FROM clarifications WHERE id = ? AND project_id = ?"
      )
      .get<{ question: string; sent_question_snapshot: string | null }>(
        clarId,
        project.id
      );

    if (!clar) {
      res.status(404).json({ error: "Clarification not found." });
      return;
    }

    const revisions = await db
      .prepare(
        "SELECT * FROM clarification_revisions WHERE clarification_id = ? ORDER BY created_at DESC"
      )
      .all<{
        id: string;
        action: string;
        changed_fields_json: string;
        previous_values_json: string;
        new_values_json: string;
        changed_by: string;
        created_at: string;
      }>(clarId);

    res.json({
      original_question: clar.question,
      sent_question_snapshot: clar.sent_question_snapshot,
      revisions: revisions.map((r) => ({
        id: r.id,
        action: r.action,
        changed_fields: JSON.parse(r.changed_fields_json),
        previous_values: JSON.parse(r.previous_values_json),
        new_values: JSON.parse(r.new_values_json),
        changed_by: r.changed_by,
        created_at: r.created_at,
      })),
    });
  }
);

analysisRouter.patch(
  "/clarifications/:clarId",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
    if (!access) return;
    const project = access.project;
    const clarId = paramStr(req.params.clarId);

    const db = getDb();
    const existing = await db
      .prepare("SELECT * FROM clarifications WHERE id = ? AND project_id = ?")
      .get<Record<string, unknown>>(clarId, project.id);

    if (!existing) {
      res.status(404).json({ error: "Clarification not found." });
      return;
    }

    const {
      status,
      workflow_status,
      freelancer_review_status,
      priority,
      user_edited_question,
      client_reply,
      record_response,
    } = req.body ?? {};
    const now = new Date().toISOString();
    const actor = req.user!.displayName || req.user!.email;

    if (
      typeof user_edited_question === "string" &&
      user_edited_question.trim().length === 0
    ) {
      res
        .status(400)
        .json({ error: "Clarification question cannot be empty." });
      return;
    }

    const validWorkflows = new Set([
      "open",
      "ready_to_send",
      "sent",
      "response_received",
      "resolved",
      "closed_without_answer",
    ]);
    const validReviews = new Set([
      "not_reviewed",
      "reviewed",
      "addressed",
      "deferred",
    ]);

    const curWorkflow = String(
      existing.workflow_status ||
        (existing.status === "resolved" ? "resolved" : "open")
    );
    let nextWorkflow = curWorkflow;
    if (typeof workflow_status === "string" && validWorkflows.has(workflow_status)) {
      nextWorkflow = workflow_status;
    } else if (status === "resolved" || status === "addressed") {
      nextWorkflow = "resolved";
    } else if (status === "open") {
      nextWorkflow = "open";
    }

    if (record_response === true) {
      if (typeof client_reply !== "string" || !client_reply.trim()) {
        res.status(400).json({
          error: "Enter the actual client response before recording it.",
        });
        return;
      }
      nextWorkflow = "response_received";
    }

    const nextLegacyStatus =
      nextWorkflow === "resolved" || nextWorkflow === "closed_without_answer"
        ? "resolved"
        : "open";

    const nextReviewStatus =
      typeof freelancer_review_status === "string" &&
      validReviews.has(freelancer_review_status)
        ? freelancer_review_status
        : String(existing.freelancer_review_status || "not_reviewed");

    const nextPriority =
      priority === "high" || priority === "medium" || priority === "low"
        ? priority
        : String(existing.priority);

    const nextEditedQuestion =
      typeof user_edited_question === "string"
        ? user_edited_question.trim()
        : (existing.user_edited_question as string | null);

    const nextClientReply =
      typeof client_reply === "string"
        ? client_reply
        : (existing.client_reply as string | null);

    const currentActiveQuestion =
      nextEditedQuestion || String(existing.question);
    const nextSentSnapshot =
      nextWorkflow === "sent" && !existing.sent_question_snapshot
        ? currentActiveQuestion
        : (existing.sent_question_snapshot as string | null);

    const nextResponseRecordedAt =
      record_response === true
        ? now
        : (existing.response_recorded_at as string | null);
    const nextResponseRecordedBy =
      record_response === true
        ? actor
        : (existing.response_recorded_by as string | null);

    const isResolving =
      nextWorkflow === "resolved" || nextWorkflow === "closed_without_answer";
    const nextResolvedAt = isResolving
      ? (existing.resolved_at as string | null) || now
      : null;
    const nextResolvedBy = isResolving
      ? (existing.resolved_by as string | null) || actor
      : null;

    const changedFields: string[] = [];
    const prevVals: Record<string, unknown> = {};
    const newVals: Record<string, unknown> = {};
    const track = (f: string, o: unknown, n: unknown) => {
      if (o !== n) {
        changedFields.push(f);
        prevVals[f] = o;
        newVals[f] = n;
      }
    };
    track("workflow_status", curWorkflow, nextWorkflow);
    track(
      "freelancer_review_status",
      existing.freelancer_review_status || "not_reviewed",
      nextReviewStatus
    );
    track("priority", existing.priority, nextPriority);
    track(
      "user_edited_question",
      existing.user_edited_question ?? null,
      nextEditedQuestion ?? null
    );
    track("client_reply", existing.client_reply ?? null, nextClientReply ?? null);

    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `UPDATE clarifications
           SET status = ?,
               workflow_status = ?,
               freelancer_review_status = ?,
               priority = ?,
               user_edited_question = ?,
               sent_question_snapshot = ?,
               client_reply = ?,
               response_recorded_at = ?,
               response_recorded_by = ?,
               resolved_at = ?,
               resolved_by = ?,
               updated_by = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextLegacyStatus,
          nextWorkflow,
          nextReviewStatus,
          nextPriority,
          nextEditedQuestion,
          nextSentSnapshot,
          nextClientReply,
          nextResponseRecordedAt,
          nextResponseRecordedBy,
          nextResolvedAt,
          nextResolvedBy,
          actor,
          now,
          clarId
        );

      if (changedFields.length > 0) {
        const actionLabel =
          record_response === true
            ? "record_client_response"
            : nextWorkflow === "open" &&
                (curWorkflow === "resolved" ||
                  curWorkflow === "closed_without_answer")
              ? "reopen"
              : isResolving
                ? nextWorkflow
                : "edit";
        await tx
          .prepare(
            `INSERT INTO clarification_revisions (
              id, clarification_id, project_id, action, changed_fields_json,
              previous_values_json, new_values_json, changed_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            `crev_${crypto.randomUUID().slice(0, 12)}`,
            clarId,
            project.id,
            actionLabel,
            JSON.stringify(changedFields),
            JSON.stringify(prevVals),
            JSON.stringify(newVals),
            actor,
            now
          );
      }
    });

    const updated = (await db
      .prepare("SELECT * FROM clarifications WHERE id = ?")
      .get<Record<string, unknown>>(clarId))!;

    triggerProjectCloudSync(project.id);
    res.json({
      clarification: formatClarRow(updated),
      progress_counts: await computeProjectProgressCounts(project.id),
    });
  }
);

analysisRouter.post(
  "/clarifications/:clarId/analyze-response",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
    if (!access) return;
    const project = access.project;

    const db = getDb();
    const clar = await db
      .prepare("SELECT * FROM clarifications WHERE id = ? AND project_id = ?")
      .get<Record<string, unknown>>(paramStr(req.params.clarId), project.id);
    if (!clar) {
      res.status(404).json({ error: "Clarification not found." });
      return;
    }

    const replyText = String(clar.client_reply || "").trim();
    if (!replyText) {
      res.status(400).json({
        error: "Record an actual client response before running response analysis.",
      });
      return;
    }

    const linkedReq = clar.requirement_id
      ? await db
          .prepare("SELECT * FROM requirements WHERE id = ? AND project_id = ?")
          .get<{
            id: string;
            title: string;
            description: string;
            status: "confirmed" | "unclear" | "missing" | "conflicting";
          }>(String(clar.requirement_id), project.id)
      : undefined;

    try {
      const adapter = await resolveReasoningAdapter(project.id);
      if (typeof adapter.analyze_client_response !== "function") {
        res.status(400).json({
          error: "Active AI provider does not support response analysis.",
        });
        return;
      }

      const proposal = await adapter.analyze_client_response({
        requirementTitle: linkedReq?.title || String(clar.title),
        requirementDescription:
          linkedReq?.description || String(clar.reason_for_asking || ""),
        requirementStatus: linkedReq?.status || "unclear",
        questionAsked: String(
          clar.sent_question_snapshot ||
            clar.user_edited_question ||
            clar.question
        ),
        clientReply: replyText,
      });

      const now = new Date().toISOString();
      await db
        .prepare(
          "UPDATE clarifications SET proposed_update_json = ?, updated_at = ? WHERE id = ?"
        )
        .run(JSON.stringify(proposal), now, clar.id);

      const updated = (await db
        .prepare("SELECT * FROM clarifications WHERE id = ?")
        .get<Record<string, unknown>>(clar.id))!;

      res.json({
        proposal,
        clarification: formatClarRow(updated),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : "Response analysis failed.",
      });
    }
  }
);

analysisRouter.post(
  "/clarifications/:clarId/apply-proposal",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
    if (!access) return;
    const project = access.project;

    const db = getDb();
    const clar = await db
      .prepare("SELECT * FROM clarifications WHERE id = ? AND project_id = ?")
      .get<Record<string, unknown>>(paramStr(req.params.clarId), project.id);
    if (!clar) {
      res.status(404).json({ error: "Clarification not found." });
      return;
    }

    const replyText = String(clar.client_reply || "").trim();
    if (!replyText) {
      res.status(400).json({
        error: "Cannot apply client response without a recorded client reply.",
      });
      return;
    }

    const {
      title,
      description,
      status,
      resolve_clarification = true,
    } = req.body ?? {};
    const now = new Date().toISOString();
    const actor = req.user!.displayName || req.user!.email;

    let updatedReq: Record<string, unknown> | null = null;

    await withTransaction(async (tx) => {
      if (clar.requirement_id) {
        const reqRow = await tx
          .prepare("SELECT * FROM requirements WHERE id = ? AND project_id = ?")
          .get<Record<string, unknown>>(
            String(clar.requirement_id),
            project.id
          );

        if (reqRow) {
          const validStatuses = new Set([
            "confirmed",
            "unclear",
            "missing",
            "conflicting",
          ]);
          const nextTitle =
            typeof title === "string" && title.trim()
              ? title.trim()
              : String(reqRow.title);
          const nextDesc =
            typeof description === "string" && description.trim()
              ? description.trim()
              : String(reqRow.description);
          const nextStatus =
            typeof status === "string" && validStatuses.has(status)
              ? status
              : String(reqRow.status);

          const curEvidence = JSON.parse(
            String(reqRow.evidence_json || "[]")
          ) as Array<Record<string, unknown>>;
          const replyEvId = `ev_reply_${clar.id}`;
          if (!curEvidence.some((e) => e.evidence_id === replyEvId)) {
            curEvidence.push({
              evidence_id: replyEvId,
              source_id: String(clar.id),
              exact_quote: replyText,
              location: { source_type: "client_clarification_reply" },
            });
          }

          await tx
            .prepare(
              `UPDATE requirements
               SET title = ?, description = ?, status = ?, evidence_json = ?,
                   manually_edited = 1, updated_at = ?
               WHERE id = ?`
            )
            .run(
              nextTitle,
              nextDesc,
              nextStatus,
              JSON.stringify(curEvidence),
              now,
              reqRow.id
            );

          await tx
            .prepare(
              `INSERT INTO requirement_revisions (
                id, requirement_id, project_id, changed_fields_json,
                previous_values_json, new_values_json, changed_by, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              `rev_${crypto.randomUUID().slice(0, 12)}`,
              reqRow.id,
              project.id,
              JSON.stringify(["title", "description", "status", "evidence"]),
              JSON.stringify({
                title: reqRow.title,
                description: reqRow.description,
                status: reqRow.status,
              }),
              JSON.stringify({
                title: nextTitle,
                description: nextDesc,
                status: nextStatus,
                client_reply_attached: true,
              }),
              actor,
              now
            );

          updatedReq = (await tx
            .prepare("SELECT * FROM requirements WHERE id = ?")
            .get<Record<string, unknown>>(reqRow.id))!;
        }
      }

      if (resolve_clarification) {
        await tx
          .prepare(
            `UPDATE clarifications
             SET status = 'resolved', workflow_status = 'resolved',
                 freelancer_review_status = 'addressed',
                 resolved_at = ?, resolved_by = ?, updated_by = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(now, actor, actor, now, clar.id);

        await tx
          .prepare(
            `INSERT INTO clarification_revisions (
              id, clarification_id, project_id, action, changed_fields_json,
              previous_values_json, new_values_json, changed_by, created_at
            ) VALUES (?, ?, ?, 'apply_proposal_and_resolve', ?, ?, ?, ?, ?)`
          )
          .run(
            `crev_${crypto.randomUUID().slice(0, 12)}`,
            clar.id,
            project.id,
            JSON.stringify(["workflow_status", "requirement_updated"]),
            JSON.stringify({ workflow_status: clar.workflow_status }),
            JSON.stringify({ workflow_status: "resolved" }),
            actor,
            now
          );
      }
    });

    const updatedClar = (await db
      .prepare("SELECT * FROM clarifications WHERE id = ?")
      .get<Record<string, unknown>>(clar.id))!;

    triggerProjectCloudSync(project.id);
    res.json({
      clarification: formatClarRow(updatedClar),
      requirement: updatedReq,
      progress_counts: await computeProjectProgressCounts(project.id),
    });
  }
);

analysisRouter.put("/brief", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const latest = await db
    .prepare(
      "SELECT id FROM brief_drafts WHERE project_id = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get<{ id: string }>(project.id);

  if (!latest) {
    res.status(404).json({ error: "No brief draft exists yet." });
    return;
  }

  const { executive_summary, sections } = req.body ?? {};
  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE brief_drafts
       SET executive_summary = COALESCE(?, executive_summary),
           sections_json = COALESCE(?, sections_json),
           updated_at = ?
       WHERE id = ?`
    )
    .run(
      typeof executive_summary === "string" ? executive_summary : null,
      Array.isArray(sections) ? JSON.stringify(sections) : null,
      now,
      latest.id
    );

  const updated = (await db
    .prepare("SELECT * FROM brief_drafts WHERE id = ?")
    .get<Record<string, unknown>>(latest.id))!;
  res.json({
    brief: {
      ...updated,
      sections: JSON.parse(String(updated.sections_json || "[]")),
    },
  });
});

export const globalHistoryRouter = Router();
globalHistoryRouter.use(requireUser);

globalHistoryRouter.get("/", async (req: Request, res: Response) => {
  if (!isPostgresAuthoritative()) {
    await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);
    if (!(await hasLocalProjectsForUser(req.user!.id))) {
      await hydrateUserFromCloud(req.user!.id);
    } else {
      void hydrateUserFromCloud(req.user!.id);
    }
  }
  const accessibleIds = (await listAccessibleProjectsForUser(req.user!.id)).map(
    (entry) => entry.project.id
  );
  if (accessibleIds.length === 0) {
    res.json({ history: [] });
    return;
  }
  const db = getDb();
  const placeholders = accessibleIds.map(() => "?").join(", ");
  const rows = await db
    .prepare(
      `SELECT a.id, a.project_id, p.name as project_name, a.version_number,
              a.provider, a.model_identifier, a.summary, a.created_at,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.rejected = 0 AND r.status = 'confirmed') as confirmed_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.rejected = 0 AND r.status = 'unclear') as unclear_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.rejected = 0 AND r.status = 'missing') as missing_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.rejected = 0 AND r.status = 'conflicting') as conflicting_count
       FROM analyses a
       JOIN projects p ON p.id = a.project_id
       WHERE p.id IN (${placeholders})
       ORDER BY a.created_at DESC`
    )
    .all(...accessibleIds);

  res.json({ history: rows });
});
