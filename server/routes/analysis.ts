import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import { getDb } from "../db.js";
import {
  getLatestAnalysisForProject,
  runProjectAnalysis,
} from "../reasoning/engine.js";
import { assertProjectOwnership } from "./projects.js";

export const analysisRouter = Router({ mergeParams: true });
analysisRouter.use(requireUser);

analysisRouter.get("/latest", (req: Request, res: Response) => {
  const project = assertProjectOwnership(req.params.id, req.user!.id, res);
  if (!project) return;

  const latest = getLatestAnalysisForProject(project.id);
  res.json({ result: latest });
});

analysisRouter.get("/history", (req: Request, res: Response) => {
  const project = assertProjectOwnership(req.params.id, req.user!.id, res);
  if (!project) return;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, version_number, provider, model_identifier, summary, created_at
       FROM analyses WHERE project_id = ? ORDER BY version_number DESC`
    )
    .all(project.id);

  res.json({ analyses: rows });
});

analysisRouter.post("/run", async (req: Request, res: Response) => {
  const project = assertProjectOwnership(req.params.id, req.user!.id, res);
  if (!project) return;

  try {
    const confirmReplace = Boolean(req.body?.confirm_replace_approved);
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

analysisRouter.patch("/requirements/:reqId", (req: Request, res: Response) => {
  const project = assertProjectOwnership(req.params.id, req.user!.id, res);
  if (!project) return;

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM requirements WHERE id = ? AND project_id = ?")
    .get(req.params.reqId, project.id) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: "Requirement not found." });
    return;
  }

  const { title, description, freelancer_note, user_approved } = req.body ?? {};
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE requirements
     SET title = COALESCE(?, title),
         description = COALESCE(?, description),
         freelancer_note = COALESCE(?, freelancer_note),
         user_approved = COALESCE(?, user_approved),
         manually_edited = CASE WHEN ? IS NOT NULL OR ? IS NOT NULL THEN 1 ELSE manually_edited END,
         updated_at = ?
     WHERE id = ?`
  ).run(
    typeof title === "string" && title.trim() ? title.trim() : null,
    typeof description === "string" && description.trim()
      ? description.trim()
      : null,
    typeof freelancer_note === "string" ? freelancer_note : null,
    typeof user_approved === "boolean" ? (user_approved ? 1 : 0) : null,
    title ?? null,
    description ?? null,
    now,
    req.params.reqId
  );

  const updated = db
    .prepare("SELECT * FROM requirements WHERE id = ?")
    .get(req.params.reqId);
  res.json({ requirement: updated });
});

analysisRouter.patch(
  "/clarifications/:clarId",
  (req: Request, res: Response) => {
    const project = assertProjectOwnership(req.params.id, req.user!.id, res);
    if (!project) return;

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM clarifications WHERE id = ? AND project_id = ?")
      .get(req.params.clarId, project.id);

    if (!existing) {
      res.status(404).json({ error: "Clarification not found." });
      return;
    }

    const { status, question, client_reply } = req.body ?? {};
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE clarifications
       SET status = COALESCE(?, status),
           question = COALESCE(?, question),
           client_reply = COALESCE(?, client_reply),
           updated_at = ?
       WHERE id = ?`
    ).run(
      status === "open" || status === "resolved" ? status : null,
      typeof question === "string" && question.trim() ? question.trim() : null,
      typeof client_reply === "string" ? client_reply : null,
      now,
      req.params.clarId
    );

    const updated = db
      .prepare("SELECT * FROM clarifications WHERE id = ?")
      .get(req.params.clarId);
    res.json({ clarification: updated });
  }
);

analysisRouter.put("/brief", (req: Request, res: Response) => {
  const project = assertProjectOwnership(req.params.id, req.user!.id, res);
  if (!project) return;

  const db = getDb();
  const latest = db
    .prepare(
      "SELECT id FROM brief_drafts WHERE project_id = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get(project.id) as { id: string } | undefined;

  if (!latest) {
    res.status(404).json({ error: "No brief draft exists yet." });
    return;
  }

  const { executive_summary, sections } = req.body ?? {};
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE brief_drafts
     SET executive_summary = COALESCE(?, executive_summary),
         sections_json = COALESCE(?, sections_json),
         updated_at = ?
     WHERE id = ?`
  ).run(
    typeof executive_summary === "string" ? executive_summary : null,
    Array.isArray(sections) ? JSON.stringify(sections) : null,
    now,
    latest.id
  );

  const updated = db
    .prepare("SELECT * FROM brief_drafts WHERE id = ?")
    .get(latest.id) as Record<string, unknown>;
  res.json({
    brief: {
      ...updated,
      sections: JSON.parse(String(updated.sections_json || "[]")),
    },
  });
});

export const globalHistoryRouter = Router();
globalHistoryRouter.use(requireUser);

globalHistoryRouter.get("/", (req: Request, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.id, a.project_id, p.name as project_name, a.version_number,
              a.provider, a.model_identifier, a.summary, a.created_at,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.status = 'confirmed') as confirmed_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.status = 'unclear') as unclear_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.status = 'missing') as missing_count,
              (SELECT COUNT(*) FROM requirements r WHERE r.analysis_id = a.id AND r.status = 'conflicting') as conflicting_count
       FROM analyses a
       JOIN projects p ON p.id = a.project_id
       WHERE p.owner_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(req.user!.id);

  res.json({ history: rows });
});
