import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import {
  requireFreelancer,
  requireUser,
  resolveUserFromRequestAsync,
} from "../auth.js";
import {
  hydrateInvitationByTokenHashFromCloud,
  hydrateWorkspacesForUser,
  syncWorkspaceToCloud,
} from "../cloudSync.js";
import { getDb, withTransaction } from "../db.js";
import {
  clampProjectPermission,
  hashInvitationToken,
  recordWorkspaceActivity,
  type ProjectPermission,
  type WorkspaceInvitationRow,
  type WorkspaceMemberRow,
  type WorkspaceRow,
} from "../services/workspaceService.js";

export const invitationsRouter = Router();

function maskEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return "***";
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function summarizeAssignments(
  scope: string,
  assignmentsJson: string
): string {
  if (scope === "all") return "All workspace projects";
  if (scope === "none") return "No project access";
  try {
    const parsed = JSON.parse(assignmentsJson || "[]") as Array<unknown>;
    return `${parsed.length} selected project${parsed.length === 1 ? "" : "s"}`;
  } catch {
    return "Selected projects";
  }
}

/**
 * Inspect an invitation token safely without automatically granting access.
 * Uses POST body to avoid placing single-use tokens in URL query strings or access logs.
 */
invitationsRouter.post("/inspect", async (req: Request, res: Response) => {
  const rawToken =
    typeof req.body?.token === "string" ? req.body.token.trim() : "";
  if (!rawToken || rawToken.length < 16) {
    res.status(400).json({ error: "Invalid invitation token." });
    return;
  }

  const tokenHash = hashInvitationToken(rawToken);
  const db = getDb();

  let inv = await db
    .prepare("SELECT * FROM workspace_invitations WHERE token_hash = ?")
    .get<WorkspaceInvitationRow>(tokenHash);

  if (!inv) {
    await hydrateInvitationByTokenHashFromCloud(tokenHash).catch(() => undefined);
    inv = await db
      .prepare("SELECT * FROM workspace_invitations WHERE token_hash = ?")
      .get<WorkspaceInvitationRow>(tokenHash);
  }

  if (!inv) {
    res.status(404).json({
      valid: false,
      status: "invalid",
      error: "This invitation link is invalid, revoked, or no longer exists.",
    });
    return;
  }

  const now = new Date().toISOString();
  if (inv.status === "pending" && inv.expires_at <= now) {
    await db
      .prepare(
        "UPDATE workspace_invitations SET status = 'expired', updated_at = ? WHERE id = ?"
      )
      .run(now, inv.id);
    inv.status = "expired";
  }

  const ws = await db
    .prepare("SELECT id, name FROM workspaces WHERE id = ?")
    .get<{ id: string; name: string }>(inv.workspace_id);

  const authedUser = await resolveUserFromRequestAsync(req).catch(() => null);
  const emailMatches = authedUser
    ? authedUser.email.trim().toLowerCase() === inv.email.trim().toLowerCase()
    : null;

  res.json({
    valid: inv.status === "pending",
    status: inv.status,
    workspace_id: inv.workspace_id,
    workspace_name: ws?.name || "BriefReady Workspace",
    inviter_name: inv.inviter_name || "Workspace Owner",
    role: inv.role,
    project_access_summary: summarizeAssignments(
      inv.project_scope,
      inv.project_assignments_json
    ),
    expires_at: inv.expires_at,
    masked_email: maskEmail(inv.email),
    email_matches: emailMatches,
    authenticated_email: authedUser?.email || null,
    account_role: authedUser?.role || null,
  });
});

/**
 * Explicit, authenticated invitation acceptance.
 * Requires verified Supabase session + freelancer account + exact email match.
 */
invitationsRouter.post(
  "/accept",
  requireUser,
  requireFreelancer,
  async (req: Request, res: Response) => {
    const rawToken =
      typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ error: "Invalid invitation token." });
      return;
    }

    const tokenHash = hashInvitationToken(rawToken);
    const db = getDb();

    let inv = await db
      .prepare("SELECT * FROM workspace_invitations WHERE token_hash = ?")
      .get<WorkspaceInvitationRow>(tokenHash);

    if (!inv) {
      await hydrateInvitationByTokenHashFromCloud(tokenHash).catch(() => undefined);
      inv = await db
        .prepare("SELECT * FROM workspace_invitations WHERE token_hash = ?")
        .get<WorkspaceInvitationRow>(tokenHash);
    }

    if (!inv) {
      res.status(404).json({
        error: "Invitation not found, revoked, or already invalidated.",
      });
      return;
    }

    if (inv.status === "revoked") {
      res.status(410).json({ error: "This invitation has been revoked." });
      return;
    }

    if (inv.status === "accepted") {
      res.status(409).json({
        error: "This invitation has already been accepted and cannot be reused.",
      });
      return;
    }

    const now = new Date().toISOString();
    if (inv.status === "expired" || inv.expires_at <= now) {
      if (inv.status === "pending") {
        await db
          .prepare(
            "UPDATE workspace_invitations SET status = 'expired', updated_at = ? WHERE id = ?"
          )
          .run(now, inv.id);
        await syncWorkspaceToCloud(inv.workspace_id).catch(() => undefined);
      }
      res.status(410).json({ error: "This invitation has expired." });
      return;
    }

    // Bind invitation strictly to intended email address
    const userEmail = (req.user!.email || "").trim().toLowerCase();
    const invitedEmail = inv.email.trim().toLowerCase();
    if (!userEmail || userEmail !== invitedEmail) {
      res.status(403).json({
        error:
          "This invitation was sent to a different email address. Sign in with the invited email address to accept.",
      });
      return;
    }

    const ws = await db
      .prepare("SELECT * FROM workspaces WHERE id = ?")
      .get<WorkspaceRow>(inv.workspace_id);
    if (!ws) {
      res.status(404).json({ error: "Target workspace no longer exists." });
      return;
    }

    if (ws.owner_id === req.user!.id) {
      res.status(400).json({
        error: "You are already the owner of this workspace.",
      });
      return;
    }

    const existingMember = await db
      .prepare(
        "SELECT * FROM workspace_members WHERE workspace_id = ? AND user_id = ?"
      )
      .get<WorkspaceMemberRow>(ws.id, req.user!.id);

    if (existingMember && existingMember.status === "active") {
      res.status(409).json({
        error: "You are already an active member of this workspace.",
      });
      return;
    }

    // Parse & validate project assignments belonging to this workspace
    let rawAssignments: Array<{ project_id: string; permission: ProjectPermission }> = [];
    try {
      rawAssignments = JSON.parse(inv.project_assignments_json || "[]");
    } catch {
      rawAssignments = [];
    }

    const validProjects = await db
      .prepare(
        `SELECT id FROM projects
         WHERE workspace_id = ? OR (workspace_id IS NULL AND owner_id = ?)`
      )
      .all<{ id: string }>(ws.id, ws.owner_id);
    const validProjectIds = new Set(validProjects.map((p) => p.id));

    const validAssignments = rawAssignments
      .filter((a) => validProjectIds.has(a.project_id))
      .map((a) => ({
        project_id: a.project_id,
        permission: clampProjectPermission(inv!.role, a.permission),
      }));

    await withTransaction(async (tx) => {
      let memberId: string;
      if (existingMember) {
        memberId = existingMember.id;
        await tx
          .prepare(
            `UPDATE workspace_members
             SET email = ?, display_name = ?, avatar_url = ?, role = ?,
                 status = 'active', project_scope = ?, invited_by = ?,
                 joined_at = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(
            userEmail,
            req.user!.displayName,
            req.user!.avatarUrl,
            inv!.role,
            inv!.project_scope,
            inv!.invited_by,
            now,
            now,
            memberId
          );
      } else {
        memberId = `mem_${crypto.randomUUID().slice(0, 12)}`;
        await tx
          .prepare(
            `INSERT INTO workspace_members (
              id, workspace_id, user_id, email, display_name, avatar_url,
              role, status, project_scope, invited_by, joined_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`
          )
          .run(
            memberId,
            ws.id,
            req.user!.id,
            userEmail,
            req.user!.displayName,
            req.user!.avatarUrl,
            inv!.role,
            inv!.project_scope,
            inv!.invited_by,
            now,
            now,
            now
          );
      }

      await tx
        .prepare(
          "DELETE FROM workspace_project_access WHERE workspace_id = ? AND user_id = ?"
        )
        .run(ws.id, req.user!.id);

      if (inv!.project_scope === "selected") {
        for (const item of validAssignments) {
          await tx
            .prepare(
              `INSERT INTO workspace_project_access (
                id, workspace_id, project_id, member_id, user_id, permission, granted_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              `wpa_${crypto.randomUUID().slice(0, 12)}`,
              ws.id,
              item.project_id,
              memberId,
              req.user!.id,
              item.permission,
              inv!.invited_by,
              now,
              now
            );
        }
      }

      await tx
        .prepare(
          `UPDATE workspace_invitations
           SET status = 'accepted', accepted_at = ?, accepted_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(now, req.user!.id, now, inv!.id);

      await recordWorkspaceActivity({
        workspaceId: ws.id,
        actorId: req.user!.id,
        actorName: req.user!.displayName,
        actorEmail: userEmail,
        action: "invitation_accepted",
        targetUserId: req.user!.id,
        targetEmail: userEmail,
        metadata: {
          invitation_id: inv!.id,
          role: inv!.role,
          project_scope: inv!.project_scope,
        },
      });
    });

    await syncWorkspaceToCloud(ws.id).catch(() => undefined);
    await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);

    res.json({
      accepted: true,
      workspace_id: ws.id,
      workspace_name: ws.name,
      role: inv.role,
      project_scope: inv.project_scope,
    });
  }
);
