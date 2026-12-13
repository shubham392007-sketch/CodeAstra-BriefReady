import crypto from "node:crypto";
import type { Response } from "express";
import { getDb, withTransaction } from "../db.js";
import type { AuthenticatedUser } from "../auth.js";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";
export type ProjectPermission = "viewer" | "editor";
export type ProjectScope = "all" | "selected" | "none";
export type MembershipStatus = "active" | "suspended" | "removed";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";

export interface WorkspaceRow {
  id: string;
  owner_id: string;
  name: string;
  max_members: number;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  user_id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: WorkspaceRole;
  status: MembershipStatus;
  project_scope: ProjectScope;
  invited_by: string | null;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceInvitationRow {
  id: string;
  workspace_id: string;
  invited_by: string;
  inviter_name: string;
  email: string;
  role: "admin" | "editor" | "viewer";
  project_scope: ProjectScope;
  project_assignments_json: string;
  message: string;
  token_hash: string;
  status: InvitationStatus;
  delivery_status: "pending" | "sent" | "failed";
  delivery_error: string | null;
  email_message_id: string | null;
  expires_at: string;
  sent_at: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectRow {
  id: string;
  owner_id: string;
  workspace_id: string | null;
  name: string;
  client_name: string | null;
  category: string | null;
  description: string | null;
  status_label: string;
  created_at: string;
  updated_at: string;
}

export interface ResolvedProjectAccess {
  project: ProjectRow;
  workspaceId: string | null;
  workspaceName: string | null;
  workspaceRole: WorkspaceRole;
  projectPermission: ProjectPermission;
  isOwner: boolean;
  canRead: boolean;
  canEdit: boolean;
  canManageConfig: boolean;
  canDeleteProject: boolean;
}

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function generateInvitationToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashInvitationToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function maxProjectPermissionForRole(
  role: WorkspaceRole
): ProjectPermission {
  return role === "viewer" ? "viewer" : "editor";
}

export function clampProjectPermission(
  role: WorkspaceRole,
  requested: ProjectPermission
): ProjectPermission {
  if (role === "viewer") return "viewer";
  return requested === "editor" ? "editor" : "viewer";
}

/**
 * Ensures the given freelancer user has a primary workspace and an active 'owner' membership row.
 * Also keeps the owner's email/display_name synced in workspace_members and links unlinked owned projects.
 */
export async function ensureOwnerWorkspace(user: {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
}): Promise<WorkspaceRow> {
  const now = new Date().toISOString();
  const normalizedEmail = (user.email || "").trim().toLowerCase();
  const cleanName = (user.displayName || "").trim() || "Freelancer";

  // Fast read-only check avoids opening a BEGIN/COMMIT transaction on every read endpoint.
  const db = getDb();
  const [fastWs, fastMember, unlinkedProject] = await Promise.all([
    db
      .prepare("SELECT * FROM workspaces WHERE owner_id = ?")
      .get<WorkspaceRow>(user.id),
    db
      .prepare(
        "SELECT * FROM workspace_members WHERE user_id = ? AND role = 'owner' AND status = 'active' LIMIT 1"
      )
      .get<WorkspaceMemberRow>(user.id),
    db
      .prepare(
        "SELECT 1 AS hit FROM projects WHERE owner_id = ? AND (workspace_id IS NULL OR workspace_id = '') LIMIT 1"
      )
      .get<{ hit: number }>(user.id),
  ]);

  if (
    fastWs &&
    fastMember &&
    fastMember.workspace_id === fastWs.id &&
    (normalizedEmail === "" || fastMember.email === normalizedEmail) &&
    fastMember.display_name === cleanName &&
    !unlinkedProject
  ) {
    return fastWs;
  }

  return withTransaction(async (tx) => {
    let ws = await tx
      .prepare("SELECT * FROM workspaces WHERE owner_id = ?")
      .get<WorkspaceRow>(user.id);

    if (!ws) {
      const wsId = `ws_${crypto.randomUUID().slice(0, 12)}`;
      const defaultName =
        cleanName && cleanName !== "Freelancer"
          ? `${cleanName}'s Workspace`
          : "BriefReady Studio";
      await tx
        .prepare(
          `INSERT INTO workspaces (id, owner_id, name, max_members, created_at, updated_at)
           VALUES (?, ?, ?, 25, ?, ?)`
        )
        .run(wsId, user.id, defaultName, now, now);

      ws = (await tx
        .prepare("SELECT * FROM workspaces WHERE id = ?")
        .get<WorkspaceRow>(wsId))!;
    }

    const existingMember = await tx
      .prepare(
        "SELECT * FROM workspace_members WHERE workspace_id = ? AND user_id = ?"
      )
      .get<WorkspaceMemberRow>(ws.id, user.id);

    if (!existingMember) {
      await tx
        .prepare(
          `INSERT INTO workspace_members (
            id, workspace_id, user_id, email, display_name, avatar_url,
            role, status, project_scope, invited_by, joined_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'owner', 'active', 'all', ?, ?, ?, ?)`
        )
        .run(
          `mem_${crypto.randomUUID().slice(0, 12)}`,
          ws.id,
          user.id,
          normalizedEmail,
          cleanName,
          user.avatarUrl ?? null,
          user.id,
          ws.created_at,
          now,
          now
        );
    } else if (
      existingMember.role !== "owner" ||
      existingMember.status !== "active" ||
      existingMember.email !== normalizedEmail ||
      existingMember.display_name !== cleanName
    ) {
      await tx
        .prepare(
          `UPDATE workspace_members
           SET role = 'owner',
               status = 'active',
               project_scope = 'all',
               email = CASE WHEN ? <> '' THEN ? ELSE email END,
               display_name = CASE WHEN ? <> '' THEN ? ELSE display_name END,
               avatar_url = COALESCE(?, avatar_url),
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          normalizedEmail,
          normalizedEmail,
          cleanName,
          cleanName,
          user.avatarUrl ?? null,
          now,
          existingMember.id
        );
    }

    await tx
      .prepare(
        "UPDATE projects SET workspace_id = ? WHERE owner_id = ? AND (workspace_id IS NULL OR workspace_id = '')"
      )
      .run(ws.id, user.id);

    return ws;
  });
}

/**
 * Keeps active membership profile snapshots fresh when an authenticated teammate hits the API.
 */
export async function syncAuthenticatedMemberIdentity(
  user: AuthenticatedUser
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  const cleanEmail = (user.email || "").trim().toLowerCase();
  const cleanName = (user.displayName || "").trim();
  await db
    .prepare(
      `UPDATE workspace_members
       SET email = CASE WHEN ? <> '' THEN ? ELSE email END,
           display_name = CASE WHEN ? <> '' THEN ? ELSE display_name END,
           avatar_url = COALESCE(?, avatar_url),
           updated_at = ?
       WHERE user_id = ? AND status = 'active'`
    )
    .run(cleanEmail, cleanEmail, cleanName, cleanName, user.avatarUrl ?? null, now, user.id);
}

export async function expireStaleInvitations(workspaceId?: string): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  if (workspaceId) {
    await db
      .prepare(
        `UPDATE workspace_invitations
         SET status = 'expired', updated_at = ?
         WHERE workspace_id = ? AND status = 'pending' AND expires_at <= ?`
      )
      .run(now, workspaceId, now);
  } else {
    await db
      .prepare(
        `UPDATE workspace_invitations
         SET status = 'expired', updated_at = ?
         WHERE status = 'pending' AND expires_at <= ?`
      )
      .run(now, now);
  }
}

export async function resolveWorkspaceForProject(
  project: ProjectRow
): Promise<WorkspaceRow | null> {
  const db = getDb();
  if (project.workspace_id) {
    const byId = await db
      .prepare("SELECT * FROM workspaces WHERE id = ?")
      .get<WorkspaceRow>(project.workspace_id);
    if (byId) return byId;
  }
  const byOwner = await db
    .prepare("SELECT * FROM workspaces WHERE owner_id = ?")
    .get<WorkspaceRow>(project.owner_id);
  return byOwner ?? null;
}

export async function resolveProjectAccess(
  projectId: string,
  userId: string
): Promise<{ found: false } | { found: true; access: ResolvedProjectAccess | null; project: ProjectRow }> {
  const db = getDb();
  const project = await db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get<ProjectRow>(projectId);

  if (!project) {
    return { found: false };
  }

  const ws = await resolveWorkspaceForProject(project);

  if (project.owner_id === userId) {
    return {
      found: true,
      project,
      access: {
        project,
        workspaceId: ws?.id ?? project.workspace_id ?? null,
        workspaceName: ws?.name ?? null,
        workspaceRole: "owner",
        projectPermission: "editor",
        isOwner: true,
        canRead: true,
        canEdit: true,
        canManageConfig: true,
        canDeleteProject: true,
      },
    };
  }

  if (!ws) {
    return { found: true, project, access: null };
  }

  const member = await db
    .prepare(
      `SELECT * FROM workspace_members
       WHERE workspace_id = ? AND user_id = ? AND status = 'active'`
    )
    .get<WorkspaceMemberRow>(ws.id, userId);

  if (!member) {
    return { found: true, project, access: null };
  }

  if (member.role === "owner") {
    return {
      found: true,
      project,
      access: {
        project,
        workspaceId: ws.id,
        workspaceName: ws.name,
        workspaceRole: "owner",
        projectPermission: "editor",
        isOwner: true,
        canRead: true,
        canEdit: true,
        canManageConfig: true,
        canDeleteProject: true,
      },
    };
  }

  if (member.project_scope === "none") {
    return { found: true, project, access: null };
  }

  let effectivePermission: ProjectPermission;
  if (member.project_scope === "all") {
    effectivePermission = maxProjectPermissionForRole(member.role);
  } else {
    const grant = await db
      .prepare(
        `SELECT permission FROM workspace_project_access
         WHERE workspace_id = ? AND project_id = ? AND user_id = ?`
      )
      .get<{ permission: ProjectPermission }>(ws.id, project.id, userId);

    if (!grant) {
      return { found: true, project, access: null };
    }
    effectivePermission = clampProjectPermission(member.role, grant.permission);
  }

  const canEdit = effectivePermission === "editor" && member.role !== "viewer";
  const canManageConfig =
    canEdit && member.role === "admin";

  return {
    found: true,
    project,
    access: {
      project,
      workspaceId: ws.id,
      workspaceName: ws.name,
      workspaceRole: member.role,
      projectPermission: effectivePermission,
      isOwner: false,
      canRead: true,
      canEdit,
      canManageConfig,
      canDeleteProject: false,
    },
  };
}

export type RequiredProjectLevel = "read" | "edit" | "config" | "owner";

export async function assertProjectAccess(
  projectId: string,
  userId: string,
  res: Response,
  requiredLevel: RequiredProjectLevel = "read"
): Promise<ResolvedProjectAccess | null> {
  const resolution = await resolveProjectAccess(projectId, userId);
  if (!resolution.found) {
    res.status(404).json({ error: "Project not found." });
    return null;
  }

  const access = resolution.access;
  if (!access || !access.canRead) {
    res.status(403).json({
      error: "Forbidden: you do not have access to this project.",
    });
    return null;
  }

  if (requiredLevel === "edit" && !access.canEdit) {
    res.status(403).json({
      error: "Forbidden: Viewer permission cannot modify project content.",
    });
    return null;
  }

  if (requiredLevel === "config" && !access.canManageConfig) {
    res.status(403).json({
      error: "Forbidden: only workspace owners or admins with edit access can manage project AI configuration.",
    });
    return null;
  }

  if (requiredLevel === "owner" && !access.canDeleteProject) {
    res.status(403).json({
      error: "Forbidden: only the workspace owner can perform this operation.",
    });
    return null;
  }

  return access;
}

export async function listAccessibleProjectsForUser(userId: string): Promise<Array<{
  project: ProjectRow;
  access: ResolvedProjectAccess;
}>> {
  const db = getDb();
  // Resolve projects + workspace + membership + selected-project grant in a single query
  // (eliminating N sequential resolveProjectAccess() roundtrips).
  const rows = await db
    .prepare(
      `SELECT DISTINCT
         p.*,
         w.id AS resolved_ws_id,
         w.name AS resolved_ws_name,
         wm.role AS member_role,
         wm.project_scope AS member_scope,
         wpa.permission AS grant_permission
       FROM projects p
       LEFT JOIN workspaces w
         ON (w.id = p.workspace_id OR (p.workspace_id IS NULL AND w.owner_id = p.owner_id))
       LEFT JOIN workspace_members wm
         ON wm.workspace_id = w.id AND wm.user_id = ? AND wm.status = 'active'
       LEFT JOIN workspace_project_access wpa
         ON wpa.workspace_id = w.id AND wpa.project_id = p.id AND wpa.user_id = ?
       WHERE p.owner_id = ?
          OR (
            wm.id IS NOT NULL
            AND (
              wm.role = 'owner'
              OR wm.project_scope = 'all'
              OR (wm.project_scope = 'selected' AND wpa.id IS NOT NULL)
            )
          )
       ORDER BY p.updated_at DESC`
    )
    .all<
      ProjectRow & {
        resolved_ws_id: string | null;
        resolved_ws_name: string | null;
        member_role: WorkspaceRole | null;
        member_scope: ProjectScope | null;
        grant_permission: ProjectPermission | null;
      }
    >(userId, userId, userId);

  const result: Array<{ project: ProjectRow; access: ResolvedProjectAccess }> = [];
  for (const row of rows) {
    const {
      resolved_ws_id,
      resolved_ws_name,
      member_role,
      member_scope,
      grant_permission,
      ...project
    } = row;

    if (project.owner_id === userId) {
      result.push({
        project,
        access: {
          project,
          workspaceId: resolved_ws_id ?? project.workspace_id ?? null,
          workspaceName: resolved_ws_name ?? null,
          workspaceRole: "owner",
          projectPermission: "editor",
          isOwner: true,
          canRead: true,
          canEdit: true,
          canManageConfig: true,
          canDeleteProject: true,
        },
      });
      continue;
    }

    if (!resolved_ws_id || !member_role) continue;
    if (member_role === "owner") {
      result.push({
        project,
        access: {
          project,
          workspaceId: resolved_ws_id,
          workspaceName: resolved_ws_name ?? null,
          workspaceRole: "owner",
          projectPermission: "editor",
          isOwner: true,
          canRead: true,
          canEdit: true,
          canManageConfig: true,
          canDeleteProject: true,
        },
      });
      continue;
    }

    if (member_scope === "none") continue;
    let effectivePermission: ProjectPermission;
    if (member_scope === "all") {
      effectivePermission = maxProjectPermissionForRole(member_role);
    } else if (grant_permission) {
      effectivePermission = clampProjectPermission(member_role, grant_permission);
    } else {
      continue;
    }

    const canEdit = effectivePermission === "editor" && member_role !== "viewer";
    const canManageConfig = canEdit && member_role === "admin";
    result.push({
      project,
      access: {
        project,
        workspaceId: resolved_ws_id,
        workspaceName: resolved_ws_name ?? null,
        workspaceRole: member_role,
        projectPermission: effectivePermission,
        isOwner: false,
        canRead: true,
        canEdit,
        canManageConfig,
        canDeleteProject: false,
      },
    });
  }
  return result;
}

export async function recordWorkspaceActivity(params: {
  workspaceId: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  targetUserId?: string | null;
  targetEmail?: string | null;
  projectId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO workspace_activity (
        id, workspace_id, actor_id, actor_name, actor_email,
        action, target_user_id, target_email, project_id, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      `act_${crypto.randomUUID().slice(0, 12)}`,
      params.workspaceId,
      params.actorId,
      params.actorName,
      params.actorEmail,
      params.action,
      params.targetUserId ?? null,
      params.targetEmail ?? null,
      params.projectId ?? null,
      JSON.stringify(params.metadata ?? {}),
      now
    );
}
