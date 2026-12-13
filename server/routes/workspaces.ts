import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import { requireFreelancer, requireUser } from "../auth.js";
import { hydrateWorkspacesForUser, syncWorkspaceToCloud } from "../cloudSync.js";
import { getDb, withTransaction } from "../db.js";
import {
  sendTeamInvitationEmail,
  validateEmailServiceConfig,
} from "../services/emailService.js";
import {
  INVITATION_TTL_MS,
  clampProjectPermission,
  ensureOwnerWorkspace,
  expireStaleInvitations,
  generateInvitationToken,
  recordWorkspaceActivity,
  syncAuthenticatedMemberIdentity,
  type ProjectPermission,
  type ProjectRow,
  type ProjectScope,
  type WorkspaceInvitationRow,
  type WorkspaceMemberRow,
  type WorkspaceRole,
  type WorkspaceRow,
} from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const workspacesRouter = Router();
workspacesRouter.use(requireUser, requireFreelancer);

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

// Sliding-window rate limiter specifically for invitation send/resend actions
const inviteRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetInviteRateLimiterForTest(): void {
  inviteRateBuckets.clear();
}

function checkInviteRateLimit(workspaceId: string, actorId: string): boolean {
  const limit = Number(process.env.BRIEFREADY_INVITE_RATE_LIMIT || 25);
  const windowMs = 15 * 60 * 1000;
  const key = `${workspaceId}:${actorId}`;
  const now = Date.now();
  const bucket = inviteRateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    inviteRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

async function getActorWorkspaceMembership(
  workspaceId: string,
  userId: string
): Promise<{ workspace: WorkspaceRow; member: WorkspaceMemberRow } | null> {
  const db = getDb();
  const workspace = await db
    .prepare("SELECT * FROM workspaces WHERE id = ?")
    .get<WorkspaceRow>(workspaceId);
  if (!workspace) return null;

  const member = await db
    .prepare(
      `SELECT * FROM workspace_members
       WHERE workspace_id = ? AND user_id = ? AND status = 'active'`
    )
    .get<WorkspaceMemberRow>(workspaceId, userId);

  if (!member) {
    if (workspace.owner_id === userId) {
      return null;
    }
    return null;
  }
  return { workspace, member };
}

function sanitizeInvitation(inv: WorkspaceInvitationRow) {
  let assignments: Array<{ project_id: string; permission: ProjectPermission }> = [];
  try {
    assignments = JSON.parse(inv.project_assignments_json || "[]");
  } catch {
    assignments = [];
  }
  return {
    id: inv.id,
    workspace_id: inv.workspace_id,
    invited_by: inv.invited_by,
    inviter_name: inv.inviter_name,
    email: inv.email,
    role: inv.role,
    project_scope: inv.project_scope,
    project_assignments: assignments,
    message: inv.message,
    status: inv.status,
    delivery_status: inv.delivery_status,
    delivery_error: inv.delivery_error,
    expires_at: inv.expires_at,
    sent_at: inv.sent_at,
    accepted_at: inv.accepted_at,
    revoked_at: inv.revoked_at,
    created_at: inv.created_at,
    updated_at: inv.updated_at,
  };
}

function buildProjectAccessSummary(
  projectScope: ProjectScope,
  assignments: Array<{ project_id: string; permission: ProjectPermission }>,
  workspaceProjects: ProjectRow[]
): string {
  if (projectScope === "all") {
    return workspaceProjects.length > 0
      ? `All workspace projects (${workspaceProjects.length})`
      : "All workspace projects";
  }
  if (projectScope === "none" || assignments.length === 0) {
    return "No project access assigned yet";
  }
  const byId = new Map(workspaceProjects.map((p) => [p.id, p.name]));
  const names = assignments
    .map((a) => byId.get(a.project_id))
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) {
    return `${assignments.length} selected project(s)`;
  }
  if (names.length <= 2) {
    return names.join(", ");
  }
  return `${names[0]}, ${names[1]} +${names.length - 2} more`;
}

async function parseProjectAssignments(
  rawAssignments: unknown,
  role: WorkspaceRole,
  workspaceId: string,
  ownerId: string
): Promise<
  | { ok: true; assignments: Array<{ project_id: string; permission: ProjectPermission }> }
  | { ok: false; status: number; error: string }
> {
  if (rawAssignments === undefined || rawAssignments === null) {
    return { ok: true, assignments: [] };
  }
  if (!Array.isArray(rawAssignments)) {
    return {
      ok: false,
      status: 400,
      error: "project_assignments must be an array.",
    };
  }

  const db = getDb();
  const wsProjects = await db
    .prepare(
      `SELECT id FROM projects
       WHERE workspace_id = ? OR (workspace_id IS NULL AND owner_id = ?)`
    )
    .all<{ id: string }>(workspaceId, ownerId);
  const validProjectIds = new Set(wsProjects.map((p) => p.id));

  const deduped = new Map<string, ProjectPermission>();
  for (const item of rawAssignments) {
    if (!item || typeof item !== "object") {
      return {
        ok: false,
        status: 400,
        error: "Invalid project assignment entry.",
      };
    }
    const projectId = String((item as { project_id?: unknown }).project_id || "").trim();
    const permission = String((item as { permission?: unknown }).permission || "viewer").trim();
    if (!projectId || !validProjectIds.has(projectId)) {
      return {
        ok: false,
        status: 403,
        error: "One or more selected projects do not belong to this workspace.",
      };
    }
    if (permission !== "viewer" && permission !== "editor") {
      return {
        ok: false,
        status: 400,
        error: "Project permission must be 'viewer' or 'editor'.",
      };
    }
    if (role === "viewer" && permission === "editor") {
      return {
        ok: false,
        status: 400,
        error: "A workspace Viewer cannot be granted Editor access to a project.",
      };
    }
    deduped.set(projectId, clampProjectPermission(role, permission));
  }

  return {
    ok: true,
    assignments: Array.from(deduped.entries()).map(([project_id, permission]) => ({
      project_id,
      permission,
    })),
  };
}

async function getWorkspaceProjects(workspace: WorkspaceRow): Promise<ProjectRow[]> {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM projects
       WHERE workspace_id = ? OR (workspace_id IS NULL AND owner_id = ?)
       ORDER BY updated_at DESC`
    )
    .all<ProjectRow>(workspace.id, workspace.owner_id);
}

workspacesRouter.get("/", async (req: Request, res: Response) => {
  await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);
  const ownedWorkspace = await ensureOwnerWorkspace(req.user!);
  await syncAuthenticatedMemberIdentity(req.user!);
  await syncWorkspaceToCloud(ownedWorkspace.id).catch(() => undefined);

  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT w.*, wm.role AS my_role, wm.project_scope AS my_project_scope, wm.joined_at AS my_joined_at
       FROM workspaces w
       JOIN workspace_members wm ON wm.workspace_id = w.id
       WHERE wm.user_id = ? AND wm.status = 'active'
       ORDER BY CASE WHEN w.owner_id = ? THEN 0 ELSE 1 END, w.created_at ASC`
    )
    .all(req.user!.id, req.user!.id)) as unknown as Array<
    WorkspaceRow & {
      my_role: WorkspaceRole;
      my_project_scope: ProjectScope;
      my_joined_at: string;
    }
  >;

  res.json({
    workspaces: rows,
    owned_workspace_id: ownedWorkspace.id,
  });
});

workspacesRouter.get("/:workspaceId", async (req: Request, res: Response) => {
  await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);
  await ensureOwnerWorkspace(req.user!);
  await syncAuthenticatedMemberIdentity(req.user!);

  const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
  if (!ctx) {
    res.status(403).json({
      error: "Forbidden: you are not an active member of this workspace.",
    });
    return;
  }

  const { workspace, member: actor } = ctx;
  await expireStaleInvitations(workspace.id);

  const db = getDb();
  const allMembers = (await db
    .prepare(
      `SELECT * FROM workspace_members
       WHERE workspace_id = ? AND status != 'removed'
       ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, joined_at ASC`
    )
    .all(workspace.id)) as unknown as WorkspaceMemberRow[];

  const allWorkspaceProjects = await getWorkspaceProjects(workspace);
  const isManager = actor.role === "owner" || actor.role === "admin";

  const accessRows = (await db
    .prepare("SELECT * FROM workspace_project_access WHERE workspace_id = ?")
    .all(workspace.id)) as Array<{
    id: string;
    project_id: string;
    member_id: string;
    user_id: string;
    permission: ProjectPermission;
    granted_by: string;
    created_at: string;
    updated_at: string;
  }>;

  // Determine which projects the current actor can see in this workspace
  const visibleProjects = isManager
    ? allWorkspaceProjects
    : allWorkspaceProjects.filter((p) => {
        if (actor.project_scope === "all") return true;
        if (actor.project_scope === "none") return false;
        return accessRows.some(
          (a) => a.project_id === p.id && a.user_id === actor.user_id
        );
      });
  const visibleProjectIdSet = new Set(visibleProjects.map((p) => p.id));

  const projectNameById = new Map(allWorkspaceProjects.map((p) => [p.id, p.name]));

  const membersWithAccess = allMembers.map((m) => {
    const memberGrants = accessRows
      .filter((a) => a.user_id === m.user_id)
      .filter((a) => isManager || visibleProjectIdSet.has(a.project_id))
      .map((a) => ({
        project_id: a.project_id,
        project_name: projectNameById.get(a.project_id) || "Project",
        permission: clampProjectPermission(m.role, a.permission),
        updated_at: a.updated_at,
      }));

    return {
      ...m,
      project_access: memberGrants,
      effective_project_count:
        m.role === "owner" || m.project_scope === "all"
          ? visibleProjects.length
          : m.project_scope === "none"
            ? 0
            : memberGrants.length,
    };
  });

  const invitations = isManager
    ? (
        (await db
          .prepare(
            `SELECT * FROM workspace_invitations
             WHERE workspace_id = ?
             ORDER BY created_at DESC`
          )
          .all(workspace.id)) as unknown as WorkspaceInvitationRow[]
      ).map(sanitizeInvitation)
    : [];

  const activityRows = (await db
    .prepare(
      `SELECT * FROM workspace_activity
       WHERE workspace_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(workspace.id)) as Array<{
    id: string;
    workspace_id: string;
    actor_id: string;
    actor_name: string;
    actor_email: string;
    action: string;
    target_user_id: string | null;
    target_email: string | null;
    project_id: string | null;
    metadata_json: string;
    created_at: string;
  }>;

  const visibleActivity = activityRows
    .filter(
      (a) =>
        isManager || !a.project_id || visibleProjectIdSet.has(a.project_id)
    )
    .map((a) => ({
      id: a.id,
      workspace_id: a.workspace_id,
      actor_id: a.actor_id,
      actor_name: a.actor_name,
      actor_email: a.actor_email,
      action: a.action,
      target_user_id: a.target_user_id,
      target_email: a.target_email,
      project_id: a.project_id,
      project_name: a.project_id ? projectNameById.get(a.project_id) || null : null,
      metadata: (() => {
        try {
          return JSON.parse(a.metadata_json || "{}");
        } catch {
          return {};
        }
      })(),
      created_at: a.created_at,
    }));

  // Compute shared project count from real project grants & members with 'all' scope
  const hasAllScopeTeammate = allMembers.some(
    (m) =>
      m.status === "active" &&
      m.role !== "owner" &&
      m.project_scope === "all"
  );
  const sharedProjectIds = hasAllScopeTeammate
    ? new Set(visibleProjects.map((p) => p.id))
    : new Set(
        accessRows
          .filter((a) =>
            allMembers.some(
              (m) =>
                m.status === "active" &&
                m.role !== "owner" &&
                m.project_scope === "selected" &&
                m.user_id === a.user_id
            )
          )
          .map((a) => a.project_id)
      );

  const ownerMember =
    allMembers.find((m) => m.role === "owner") || allMembers[0] || null;
  const emailCfg = validateEmailServiceConfig();

  res.json({
    workspace,
    current_user_role: actor.role,
    current_member_id: actor.id,
    overview: {
      total_members: allMembers.length,
      active_members: allMembers.filter((m) => m.status === "active").length,
      pending_invitations: invitations.filter((i) => i.status === "pending").length,
      shared_projects: sharedProjectIds.size,
      total_projects: visibleProjects.length,
      owner_name: ownerMember?.display_name || "Workspace Owner",
      owner_email: ownerMember?.email || "",
      email_configured: emailCfg.ok,
      email_missing_vars: emailCfg.missing,
    },
    members: membersWithAccess,
    projects: visibleProjects.map((p) => ({
      id: p.id,
      name: p.name,
      status_label: p.status_label,
      category: p.category,
      client_name: p.client_name,
      updated_at: p.updated_at,
    })),
    invitations,
    activity: visibleActivity,
  });
});

workspacesRouter.patch("/:workspaceId", async (req: Request, res: Response) => {
  const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
  if (!ctx) {
    res.status(403).json({ error: "Forbidden." });
    return;
  }
  if (ctx.member.role !== "owner") {
    res.status(403).json({
      error: "Forbidden: only the workspace owner can update workspace settings.",
    });
    return;
  }

  const { name, max_members } = req.body ?? {};
  const nextName =
    typeof name === "string" && name.trim().length > 0
      ? name.trim().slice(0, 80)
      : ctx.workspace.name;
  const nextMaxMembers =
    typeof max_members === "number" &&
    Number.isInteger(max_members) &&
    max_members >= 1 &&
    max_members <= 500
      ? max_members
      : ctx.workspace.max_members;

  const now = new Date().toISOString();
  const db = getDb();
  await db
    .prepare(
      "UPDATE workspaces SET name = ?, max_members = ?, updated_at = ? WHERE id = ?"
    )
    .run(nextName, nextMaxMembers, now, ctx.workspace.id);

  await recordWorkspaceActivity({
    workspaceId: ctx.workspace.id,
    actorId: req.user!.id,
    actorName: req.user!.displayName,
    actorEmail: req.user!.email,
    action: "workspace_updated",
    metadata: { name: nextName, max_members: nextMaxMembers },
  });

  await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

  const updated = (await db
    .prepare("SELECT * FROM workspaces WHERE id = ?")
    .get(ctx.workspace.id)) as unknown as WorkspaceRow;
  res.json({ workspace: updated });
});

workspacesRouter.get(
  "/:workspaceId/members/:memberId",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }

    const db = getDb();
    const target = await db
      .prepare(
        "SELECT * FROM workspace_members WHERE id = ? AND workspace_id = ?"
      )
      .get<WorkspaceMemberRow>(paramStr(req.params.memberId), ctx.workspace.id);

    if (!target || target.status === "removed") {
      res.status(404).json({ error: "Workspace member not found." });
      return;
    }

    const isManager =
      ctx.member.role === "owner" || ctx.member.role === "admin";
    if (!isManager && target.user_id !== req.user!.id) {
      res.status(403).json({
        error: "Forbidden: you can only inspect your own detailed access.",
      });
      return;
    }

    const wsProjects = await getWorkspaceProjects(ctx.workspace);
    const projectNameById = new Map(wsProjects.map((p) => [p.id, p.name]));

    const grants = (await db
      .prepare(
        "SELECT * FROM workspace_project_access WHERE workspace_id = ? AND user_id = ?"
      )
      .all(ctx.workspace.id, target.user_id)) as Array<{
      project_id: string;
      permission: ProjectPermission;
      granted_by: string;
      created_at: string;
      updated_at: string;
    }>;

    const history = (await db
      .prepare(
        `SELECT * FROM workspace_activity
         WHERE workspace_id = ? AND (target_user_id = ? OR target_email = ?)
         ORDER BY created_at DESC LIMIT 50`
      )
      .all(ctx.workspace.id, target.user_id, target.email)) as Array<{
      id: string;
      actor_name: string;
      action: string;
      project_id: string | null;
      metadata_json: string;
      created_at: string;
    }>;

    res.json({
      member: {
        ...target,
        project_access: grants.map((g) => ({
          ...g,
          project_name: projectNameById.get(g.project_id) || "Project",
          permission: clampProjectPermission(target.role, g.permission),
        })),
      },
      activity: history.map((h) => ({
        id: h.id,
        actor_name: h.actor_name,
        action: h.action,
        project_id: h.project_id,
        project_name: h.project_id ? projectNameById.get(h.project_id) || null : null,
        metadata: JSON.parse(h.metadata_json || "{}"),
        created_at: h.created_at,
      })),
    });
  }
);

workspacesRouter.patch(
  "/:workspaceId/members/:memberId/role",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can change member roles.",
      });
      return;
    }

    const requestedRole = String(req.body?.role || "").trim().toLowerCase();
    if (!["admin", "editor", "viewer"].includes(requestedRole)) {
      res.status(400).json({
        error: "Invalid role. Allowed roles: admin, editor, viewer.",
      });
      return;
    }

    const db = getDb();
    const target = await db
      .prepare(
        "SELECT * FROM workspace_members WHERE id = ? AND workspace_id = ? AND status = 'active'"
      )
      .get<WorkspaceMemberRow>(paramStr(req.params.memberId), ctx.workspace.id);

    if (!target) {
      res.status(404).json({ error: "Active workspace member not found." });
      return;
    }

    if (target.role === "owner" || target.user_id === ctx.workspace.owner_id) {
      res.status(403).json({
        error: "Forbidden: workspace owner role cannot be changed.",
      });
      return;
    }

    if (target.user_id === req.user!.id) {
      res.status(403).json({
        error: "Forbidden: you cannot change your own workspace role.",
      });
      return;
    }

    if (ctx.member.role === "admin") {
      if (target.role === "admin") {
        res.status(403).json({
          error: "Forbidden: admins cannot modify another admin's role.",
        });
        return;
      }
      if (requestedRole === "admin") {
        res.status(403).json({
          error: "Forbidden: only the workspace owner can promote members to admin.",
        });
        return;
      }
    }

    const nextRole = requestedRole as "admin" | "editor" | "viewer";
    const now = new Date().toISOString();

    await withTransaction(async (tx) => {
      await tx
        .prepare(
          "UPDATE workspace_members SET role = ?, updated_at = ? WHERE id = ?"
        )
        .run(nextRole, now, target.id);

      // Enforce ceiling: a Viewer can never hold Editor project access
      if (nextRole === "viewer") {
        await tx
          .prepare(
            `UPDATE workspace_project_access
             SET permission = 'viewer', updated_at = ?
             WHERE workspace_id = ? AND user_id = ? AND permission = 'editor'`
          )
          .run(now, ctx.workspace.id, target.user_id);
      }

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "member_role_changed",
        targetUserId: target.user_id,
        targetEmail: target.email,
        metadata: { previous_role: target.role, new_role: nextRole },
      });
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    const updated = (await db
      .prepare("SELECT * FROM workspace_members WHERE id = ?")
      .get(target.id)) as unknown as WorkspaceMemberRow;
    res.json({ member: updated });
  }
);

workspacesRouter.put(
  "/:workspaceId/members/:memberId/project-access",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can manage project access.",
      });
      return;
    }

    const db = getDb();
    const target = await db
      .prepare(
        "SELECT * FROM workspace_members WHERE id = ? AND workspace_id = ? AND status = 'active'"
      )
      .get<WorkspaceMemberRow>(paramStr(req.params.memberId), ctx.workspace.id);

    if (!target) {
      res.status(404).json({ error: "Active workspace member not found." });
      return;
    }

    if (target.role === "owner" || target.user_id === ctx.workspace.owner_id) {
      res.status(403).json({
        error: "Forbidden: workspace owner always has access to all workspace projects.",
      });
      return;
    }

    if (ctx.member.role === "admin" && target.role === "admin") {
      res.status(403).json({
        error: "Forbidden: admins cannot modify another admin's project access.",
      });
      return;
    }

    const scopeRaw = String(req.body?.project_scope || "").trim().toLowerCase();
    if (!["all", "selected", "none"].includes(scopeRaw)) {
      res.status(400).json({
        error: "project_scope must be 'all', 'selected', or 'none'.",
      });
      return;
    }
    const nextScope = scopeRaw as ProjectScope;

    const parsed = await parseProjectAssignments(
      req.body?.assignments,
      target.role,
      ctx.workspace.id,
      ctx.workspace.owner_id
    );
    if (!parsed.ok) {
      res.status(parsed.status).json({ error: parsed.error });
      return;
    }

    const existingGrants = (await db
      .prepare(
        "SELECT project_id, permission FROM workspace_project_access WHERE workspace_id = ? AND user_id = ?"
      )
      .all(ctx.workspace.id, target.user_id)) as Array<{
      project_id: string;
      permission: ProjectPermission;
    }>;
    const prevByProject = new Map(existingGrants.map((g) => [g.project_id, g.permission]));

    const now = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx
        .prepare(
          "UPDATE workspace_members SET project_scope = ?, updated_at = ? WHERE id = ?"
        )
        .run(nextScope, now, target.id);

      await tx
        .prepare(
          "DELETE FROM workspace_project_access WHERE workspace_id = ? AND user_id = ?"
        )
        .run(ctx.workspace.id, target.user_id);

      if (nextScope === "selected") {
        for (const item of parsed.assignments) {
          await tx
            .prepare(
              `INSERT INTO workspace_project_access (
                id, workspace_id, project_id, member_id, user_id, permission, granted_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              `wpa_${crypto.randomUUID().slice(0, 12)}`,
              ctx.workspace.id,
              item.project_id,
              target.id,
              target.user_id,
              item.permission,
              req.user!.id,
              now,
              now
            );

          const prevPerm = prevByProject.get(item.project_id);
          if (!prevPerm) {
            await recordWorkspaceActivity({
              workspaceId: ctx.workspace.id,
              actorId: req.user!.id,
              actorName: req.user!.displayName,
              actorEmail: req.user!.email,
              action: "project_access_granted",
              targetUserId: target.user_id,
              targetEmail: target.email,
              projectId: item.project_id,
              metadata: { permission: item.permission },
            });
          } else if (prevPerm !== item.permission) {
            await recordWorkspaceActivity({
              workspaceId: ctx.workspace.id,
              actorId: req.user!.id,
              actorName: req.user!.displayName,
              actorEmail: req.user!.email,
              action: "project_access_changed",
              targetUserId: target.user_id,
              targetEmail: target.email,
              projectId: item.project_id,
              metadata: { previous: prevPerm, permission: item.permission },
            });
          }
        }

        const nextSet = new Set(parsed.assignments.map((a) => a.project_id));
        for (const old of existingGrants) {
          if (!nextSet.has(old.project_id)) {
            await recordWorkspaceActivity({
              workspaceId: ctx.workspace.id,
              actorId: req.user!.id,
              actorName: req.user!.displayName,
              actorEmail: req.user!.email,
              action: "project_access_revoked",
              targetUserId: target.user_id,
              targetEmail: target.email,
              projectId: old.project_id,
              metadata: { previous: old.permission },
            });
          }
        }
      } else {
        await recordWorkspaceActivity({
          workspaceId: ctx.workspace.id,
          actorId: req.user!.id,
          actorName: req.user!.displayName,
          actorEmail: req.user!.email,
          action:
            nextScope === "none"
              ? "project_access_revoked"
              : "project_access_changed",
          targetUserId: target.user_id,
          targetEmail: target.email,
          metadata: {
            previous_scope: target.project_scope,
            project_scope: nextScope,
          },
        });
      }
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    res.json({
      member_id: target.id,
      project_scope: nextScope,
      assignments: nextScope === "selected" ? parsed.assignments : [],
    });
  }
);

workspacesRouter.delete(
  "/:workspaceId/members/:memberId",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can remove members.",
      });
      return;
    }

    const db = getDb();
    const target = await db
      .prepare(
        "SELECT * FROM workspace_members WHERE id = ? AND workspace_id = ?"
      )
      .get<WorkspaceMemberRow>(paramStr(req.params.memberId), ctx.workspace.id);

    if (!target || target.status === "removed") {
      res.status(404).json({ error: "Workspace member not found." });
      return;
    }

    if (target.role === "owner" || target.user_id === ctx.workspace.owner_id) {
      res.status(403).json({
        error: "Forbidden: the workspace owner cannot be removed.",
      });
      return;
    }

    if (target.user_id === req.user!.id) {
      res.status(403).json({
        error: "Forbidden: you cannot remove yourself through member management.",
      });
      return;
    }

    if (ctx.member.role === "admin" && target.role === "admin") {
      res.status(403).json({
        error: "Forbidden: admins cannot remove other admins.",
      });
      return;
    }

    const now = new Date().toISOString();
    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `UPDATE workspace_members
           SET status = 'removed', project_scope = 'none', updated_at = ?
           WHERE id = ?`
        )
        .run(now, target.id);

      await tx
        .prepare(
          "DELETE FROM workspace_project_access WHERE workspace_id = ? AND user_id = ?"
        )
        .run(ctx.workspace.id, target.user_id);

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "member_removed",
        targetUserId: target.user_id,
        targetEmail: target.email,
        metadata: { removed_role: target.role },
      });
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    res.json({ removed: true, member_id: target.id });
  }
);

workspacesRouter.post(
  "/:workspaceId/invitations",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can invite teammates.",
      });
      return;
    }

    if (!checkInviteRateLimit(ctx.workspace.id, req.user!.id)) {
      res.status(429).json({
        error: "Invitation rate limit reached. Please wait a few minutes before sending more invitations.",
      });
      return;
    }

    const {
      email: rawEmail,
      role: rawRole = "viewer",
      project_scope: rawScope = "selected",
      project_assignments: rawAssignments,
      message: rawMessage = "",
    } = req.body ?? {};

    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (!email || !EMAIL_REGEX.test(email) || email.length > 254) {
      res.status(400).json({ error: "Enter a valid teammate email address." });
      return;
    }

    const actorEmail = (req.user!.email || "").trim().toLowerCase();
    if (email === actorEmail) {
      res.status(400).json({ error: "You cannot invite yourself to the workspace." });
      return;
    }

    const role = String(rawRole || "").trim().toLowerCase();
    if (!["admin", "editor", "viewer"].includes(role)) {
      res.status(400).json({
        error: "Invalid invitation role. Choose admin, editor, or viewer.",
      });
      return;
    }
    if (ctx.member.role === "admin" && role === "admin") {
      res.status(403).json({
        error: "Forbidden: only the workspace owner can invite a workspace admin.",
      });
      return;
    }
    const validRole = role as "admin" | "editor" | "viewer";

    const scopeStr = String(rawScope || "selected").trim().toLowerCase();
    if (!["all", "selected", "none"].includes(scopeStr)) {
      res.status(400).json({
        error: "project_scope must be 'all', 'selected', or 'none'.",
      });
      return;
    }
    const projectScope = scopeStr as ProjectScope;

    const parsedAssignments = await parseProjectAssignments(
      projectScope === "selected" ? rawAssignments : [],
      validRole,
      ctx.workspace.id,
      ctx.workspace.owner_id
    );
    if (!parsedAssignments.ok) {
      res.status(parsedAssignments.status).json({ error: parsedAssignments.error });
      return;
    }

    const db = getDb();
    await expireStaleInvitations(ctx.workspace.id);

    // Check existing active member by email (case-insensitive)
    const existingMember = await db
      .prepare(
        `SELECT id, role FROM workspace_members
         WHERE workspace_id = ? AND status = 'active' AND lower(email) = ?`
      )
      .get<{ id: string; role: string }>(ctx.workspace.id, email);

    if (existingMember) {
      res.status(409).json({
        error:
          existingMember.role === "owner"
            ? "This email belongs to the workspace owner."
            : "This email already belongs to an active member of this workspace.",
      });
      return;
    }

    // Check duplicate active pending invitation
    const existingPending = await db
      .prepare(
        `SELECT id, delivery_status FROM workspace_invitations
         WHERE workspace_id = ? AND status = 'pending' AND lower(email) = ?`
      )
      .get<{ id: string; delivery_status: string }>(ctx.workspace.id, email);

    if (existingPending) {
      res.status(409).json({
        error:
          existingPending.delivery_status === "failed"
            ? "A pending invitation for this email already exists with a failed delivery. Use Resend or Revoke on the pending invitation."
            : "An active invitation is already pending for this email address.",
      });
      return;
    }

    // Check configured workspace max_members limit
    const activeCountRow = (await db
      .prepare(
        "SELECT COUNT(*) AS c FROM workspace_members WHERE workspace_id = ? AND status = 'active'"
      )
      .get<{ c: number }>(ctx.workspace.id))!;
    const pendingCountRow = (await db
      .prepare(
        "SELECT COUNT(*) AS c FROM workspace_invitations WHERE workspace_id = ? AND status = 'pending'"
      )
      .get<{ c: number }>(ctx.workspace.id))!;
    if (Number(activeCountRow.c) + Number(pendingCountRow.c) >= ctx.workspace.max_members) {
      res.status(400).json({
        error: `Workspace member limit (${ctx.workspace.max_members}) reached. Remove inactive members or revoke pending invitations first.`,
      });
      return;
    }

    const { rawToken, tokenHash } = generateInvitationToken();
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
    const invitationId = `inv_${crypto.randomUUID().slice(0, 12)}`;
    const cleanMessage =
      typeof rawMessage === "string" ? rawMessage.trim().slice(0, 500) : "";

    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `INSERT INTO workspace_invitations (
            id, workspace_id, invited_by, inviter_name, email, role,
            project_scope, project_assignments_json, message, token_hash,
            status, delivery_status, delivery_error, email_message_id,
            expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', NULL, NULL, ?, ?, ?)`
        )
        .run(
          invitationId,
          ctx.workspace.id,
          req.user!.id,
          req.user!.displayName || req.user!.email,
          email,
          validRole,
          projectScope,
          JSON.stringify(parsedAssignments.assignments),
          cleanMessage,
          tokenHash,
          expiresAt,
          now,
          now
        );

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "invitation_created",
        targetEmail: email,
        metadata: {
          invitation_id: invitationId,
          role: validRole,
          project_scope: projectScope,
          project_count: parsedAssignments.assignments.length,
        },
      });
    });

    const wsProjects = await getWorkspaceProjects(ctx.workspace);
    const projectAccessSummary = buildProjectAccessSummary(
      projectScope,
      parsedAssignments.assignments,
      wsProjects
    );

    const delivery = await sendTeamInvitationEmail({
      invitationId,
      workspaceId: ctx.workspace.id,
      recipientEmail: email,
      inviterName: req.user!.displayName || req.user!.email,
      workspaceName: ctx.workspace.name,
      role: validRole,
      projectAccessSummary,
      customMessage: cleanMessage,
      rawToken,
      expiresAtIso: expiresAt,
    });

    const afterNow = new Date().toISOString();
    if (delivery.ok) {
      await db
        .prepare(
          `UPDATE workspace_invitations
           SET delivery_status = 'sent', delivery_error = NULL, email_message_id = ?, sent_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(delivery.messageId, afterNow, afterNow, invitationId);

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "invitation_sent",
        targetEmail: email,
        metadata: {
          invitation_id: invitationId,
          email_message_id: delivery.messageId,
        },
      });

      await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

      const saved = (await db
        .prepare("SELECT * FROM workspace_invitations WHERE id = ?")
        .get(invitationId)) as unknown as WorkspaceInvitationRow;

      res.status(201).json({
        invitation: sanitizeInvitation(saved),
        email_delivered: true,
      });
      return;
    }

    await db
      .prepare(
        `UPDATE workspace_invitations
         SET delivery_status = 'failed', delivery_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(delivery.userMessage, afterNow, invitationId);

    await recordWorkspaceActivity({
      workspaceId: ctx.workspace.id,
      actorId: req.user!.id,
      actorName: req.user!.displayName,
      actorEmail: req.user!.email,
      action: "invitation_send_failed",
      targetEmail: email,
      metadata: {
        invitation_id: invitationId,
        error_code: delivery.errorCode,
      },
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    const saved = (await db
      .prepare("SELECT * FROM workspace_invitations WHERE id = ?")
      .get(invitationId)) as unknown as WorkspaceInvitationRow;

    const statusCode =
      delivery.errorCode === "EMAIL_NOT_CONFIGURED" ||
      delivery.errorCode === "INVALID_CONFIG"
        ? 503
        : delivery.errorCode === "RATE_LIMITED"
          ? 429
          : 502;

    res.status(statusCode).json({
      error:
        delivery.userMessage ||
        "Invitation email could not be delivered by the email provider.",
      email_delivered: false,
      delivery_error_code: delivery.errorCode,
      invitation: sanitizeInvitation(saved),
    });
  }
);

workspacesRouter.post(
  "/:workspaceId/invitations/:invitationId/resend",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can resend invitations.",
      });
      return;
    }

    if (!checkInviteRateLimit(ctx.workspace.id, req.user!.id)) {
      res.status(429).json({
        error: "Invitation rate limit reached. Please wait a few minutes before resending.",
      });
      return;
    }

    const db = getDb();
    const inv = await db
      .prepare(
        "SELECT * FROM workspace_invitations WHERE id = ? AND workspace_id = ?"
      )
      .get<WorkspaceInvitationRow>(
        paramStr(req.params.invitationId),
        ctx.workspace.id
      );

    if (!inv) {
      res.status(404).json({ error: "Invitation not found." });
      return;
    }

    if (ctx.member.role === "admin" && inv.role === "admin") {
      res.status(403).json({
        error: "Forbidden: admins cannot manage admin-level invitations.",
      });
      return;
    }

    if (inv.status === "accepted") {
      res.status(409).json({ error: "This invitation has already been accepted." });
      return;
    }

    if (inv.status === "revoked") {
      res.status(409).json({
        error: "Revoked invitations cannot be resent. Create a new invitation instead.",
      });
      return;
    }

    // Rotate token and refresh expiration (invalidating any previous token immediately)
    const { rawToken, tokenHash } = generateInvitationToken();
    const now = new Date().toISOString();
    const nextExpiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();

    await db
      .prepare(
        `UPDATE workspace_invitations
         SET token_hash = ?, status = 'pending', expires_at = ?, delivery_status = 'pending', delivery_error = NULL, updated_at = ?
         WHERE id = ?`
      )
      .run(tokenHash, nextExpiresAt, now, inv.id);

    let assignments: Array<{ project_id: string; permission: ProjectPermission }> = [];
    try {
      assignments = JSON.parse(inv.project_assignments_json || "[]");
    } catch {
      assignments = [];
    }
    const wsProjects = await getWorkspaceProjects(ctx.workspace);
    const projectAccessSummary = buildProjectAccessSummary(
      inv.project_scope,
      assignments,
      wsProjects
    );

    const delivery = await sendTeamInvitationEmail({
      invitationId: inv.id,
      workspaceId: ctx.workspace.id,
      recipientEmail: inv.email,
      inviterName: req.user!.displayName || req.user!.email,
      workspaceName: ctx.workspace.name,
      role: inv.role,
      projectAccessSummary,
      customMessage: inv.message,
      rawToken,
      expiresAtIso: nextExpiresAt,
    });

    const afterNow = new Date().toISOString();
    if (delivery.ok) {
      await db
        .prepare(
          `UPDATE workspace_invitations
           SET delivery_status = 'sent', delivery_error = NULL, email_message_id = ?, sent_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(delivery.messageId, afterNow, afterNow, inv.id);

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "invitation_resent",
        targetEmail: inv.email,
        metadata: {
          invitation_id: inv.id,
          email_message_id: delivery.messageId,
        },
      });

      await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

      const updated = (await db
        .prepare("SELECT * FROM workspace_invitations WHERE id = ?")
        .get(inv.id)) as unknown as WorkspaceInvitationRow;
      res.json({ invitation: sanitizeInvitation(updated), email_delivered: true });
      return;
    }

    await db
      .prepare(
        `UPDATE workspace_invitations
         SET delivery_status = 'failed', delivery_error = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(delivery.userMessage, afterNow, inv.id);

    await recordWorkspaceActivity({
      workspaceId: ctx.workspace.id,
      actorId: req.user!.id,
      actorName: req.user!.displayName,
      actorEmail: req.user!.email,
      action: "invitation_send_failed",
      targetEmail: inv.email,
      metadata: {
        invitation_id: inv.id,
        error_code: delivery.errorCode,
        resend: true,
      },
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    const updated = (await db
      .prepare("SELECT * FROM workspace_invitations WHERE id = ?")
      .get(inv.id)) as unknown as WorkspaceInvitationRow;

    const statusCode =
      delivery.errorCode === "EMAIL_NOT_CONFIGURED" ||
      delivery.errorCode === "INVALID_CONFIG"
        ? 503
        : delivery.errorCode === "RATE_LIMITED"
          ? 429
          : 502;

    res.status(statusCode).json({
      error:
        delivery.userMessage ||
        "Could not resend invitation email via email provider.",
      email_delivered: false,
      delivery_error_code: delivery.errorCode,
      invitation: sanitizeInvitation(updated),
    });
  }
);

workspacesRouter.post(
  "/:workspaceId/invitations/:invitationId/revoke",
  async (req: Request, res: Response) => {
    const ctx = await getActorWorkspaceMembership(paramStr(req.params.workspaceId), req.user!.id);
    if (!ctx) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    if (ctx.member.role !== "owner" && ctx.member.role !== "admin") {
      res.status(403).json({
        error: "Forbidden: only workspace owners or admins can revoke invitations.",
      });
      return;
    }

    const db = getDb();
    const inv = await db
      .prepare(
        "SELECT * FROM workspace_invitations WHERE id = ? AND workspace_id = ?"
      )
      .get<WorkspaceInvitationRow>(
        paramStr(req.params.invitationId),
        ctx.workspace.id
      );

    if (!inv) {
      res.status(404).json({ error: "Invitation not found." });
      return;
    }

    if (ctx.member.role === "admin" && inv.role === "admin") {
      res.status(403).json({
        error: "Forbidden: admins cannot revoke admin-level invitations.",
      });
      return;
    }

    if (inv.status === "accepted") {
      res.status(409).json({
        error: "Cannot revoke an invitation that was already accepted. Remove the member instead.",
      });
      return;
    }

    if (inv.status === "revoked") {
      res.json({ invitation: sanitizeInvitation(inv) });
      return;
    }

    const now = new Date().toISOString();
    // Overwrite token_hash as well as status='revoked' so the original token can never match
    const invalidatedHash = `revoked_${crypto.randomBytes(16).toString("hex")}`;

    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `UPDATE workspace_invitations
           SET status = 'revoked', token_hash = ?, revoked_at = ?, revoked_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(invalidatedHash, now, req.user!.id, now, inv.id);

      await recordWorkspaceActivity({
        workspaceId: ctx.workspace.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: req.user!.email,
        action: "invitation_revoked",
        targetEmail: inv.email,
        metadata: { invitation_id: inv.id },
      });
    });

    await syncWorkspaceToCloud(ctx.workspace.id).catch(() => undefined);

    const updated = (await db
      .prepare("SELECT * FROM workspace_invitations WHERE id = ?")
      .get(inv.id)) as unknown as WorkspaceInvitationRow;
    res.json({ invitation: sanitizeInvitation(updated) });
  }
);
