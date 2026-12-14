import { Router, type Request, type Response } from "express";
import { requireClient, requireFreelancer, requireUser } from "../auth.js";
import { getDb } from "../db.js";

type GuideRole = "freelancer" | "client";

interface GuideProgressRow {
  user_id: string;
  role: string;
  current_step_index: number;
  completed_step_ids: string;
  is_completed: number;
  updated_at: string;
}

let tableEnsured = false;

async function ensureGuideProgressTable(): Promise<void> {
  if (tableEnsured) return;
  const db = getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS user_guide_progress (
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('freelancer', 'client')),
      current_step_index INTEGER NOT NULL DEFAULT 0,
      completed_step_ids TEXT NOT NULL DEFAULT '[]',
      is_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, role)
    )
  `);
  tableEnsured = true;
}

function parseCompletedStepIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
          .slice(0, 100)
      )
    );
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parseCompletedStepIds(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

function formatProgressResponse(userId: string, role: GuideRole, row?: GuideProgressRow) {
  if (!row) {
    return {
      role,
      userId,
      currentStepIndex: 0,
      completedStepIds: [] as string[],
      isCompleted: false,
      updatedAt: new Date(0).toISOString(),
    };
  }
  return {
    role,
    userId,
    currentStepIndex: Math.max(0, Number(row.current_step_index || 0)),
    completedStepIds: parseCompletedStepIds(row.completed_step_ids),
    isCompleted: Boolean(Number(row.is_completed || 0)),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

async function handleGetRoleProgress(
  expectedRole: GuideRole,
  req: Request,
  res: Response
): Promise<void> {
  const user = req.user!;
  // Defense-in-depth: authoritative role from DB must strictly match endpoint role
  if (user.role !== expectedRole) {
    res.status(403).json({
      error: `Forbidden: ${expectedRole} guide is not accessible for ${user.role} accounts.`,
    });
    return;
  }
  await ensureGuideProgressTable();
  const db = getDb();
  const row = (await db
    .prepare(
      `SELECT user_id, role, current_step_index, completed_step_ids, is_completed, updated_at
       FROM user_guide_progress
       WHERE user_id = ? AND role = ?`
    )
    .get(user.id, expectedRole)) as GuideProgressRow | undefined;

  res.json({ progress: formatProgressResponse(user.id, expectedRole, row) });
}

async function handlePutRoleProgress(
  expectedRole: GuideRole,
  req: Request,
  res: Response
): Promise<void> {
  const user = req.user!;
  // Never trust client-supplied role or userId in body/query
  if (user.role !== expectedRole) {
    res.status(403).json({
      error: `Forbidden: ${expectedRole} guide progress cannot be updated by ${user.role} accounts.`,
    });
    return;
  }
  await ensureGuideProgressTable();
  const body = (req.body || {}) as Record<string, unknown>;
  const stepIdx =
    typeof body.currentStepIndex === "number" && Number.isFinite(body.currentStepIndex)
      ? Math.max(0, Math.min(200, Math.floor(body.currentStepIndex)))
      : 0;
  const completedIds = parseCompletedStepIds(body.completedStepIds);
  const isCompleted = body.isCompleted ? 1 : 0;
  const updatedAt = new Date().toISOString();

  const db = getDb();
  await db
    .prepare(
      `INSERT INTO user_guide_progress (user_id, role, current_step_index, completed_step_ids, is_completed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, role) DO UPDATE SET
         current_step_index = excluded.current_step_index,
         completed_step_ids = excluded.completed_step_ids,
         is_completed = excluded.is_completed,
         updated_at = excluded.updated_at`
    )
    .run(user.id, expectedRole, stepIdx, JSON.stringify(completedIds), isCompleted, updatedAt);

  res.json({
    progress: {
      role: expectedRole,
      userId: user.id,
      currentStepIndex: stepIdx,
      completedStepIds: completedIds,
      isCompleted: Boolean(isCompleted),
      updatedAt,
    },
  });
}

export function createGuideRouter(): Router {
  const router = Router();

  router.get("/freelancer/progress", requireUser, requireFreelancer, (req, res, next) => {
    void handleGetRoleProgress("freelancer", req, res).catch(next);
  });

  router.put("/freelancer/progress", requireUser, requireFreelancer, (req, res, next) => {
    void handlePutRoleProgress("freelancer", req, res).catch(next);
  });

  router.get("/client/progress", requireUser, requireClient, (req, res, next) => {
    void handleGetRoleProgress("client", req, res).catch(next);
  });

  router.put("/client/progress", requireUser, requireClient, (req, res, next) => {
    void handlePutRoleProgress("client", req, res).catch(next);
  });

  return router;
}

export const guideRouter = createGuideRouter();
