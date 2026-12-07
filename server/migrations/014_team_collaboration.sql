-- BriefReady Team Members, Email Invitations & Project-Level Access Control (SQLite 014)
-- Additive, backward-compatible migration preserving all existing Freelancer, Client, and Marketplace data.

ALTER TABLE projects ADD COLUMN workspace_id TEXT;

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  max_members INTEGER NOT NULL DEFAULT 25,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_id);

CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'removed')),
  project_scope TEXT NOT NULL DEFAULT 'selected' CHECK (project_scope IN ('all', 'selected', 'none')),
  invited_by TEXT,
  joined_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, user_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_ws_status
  ON workspace_members(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_status
  ON workspace_members(user_id, status);

CREATE TABLE IF NOT EXISTS workspace_invitations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  invited_by TEXT NOT NULL,
  inviter_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  project_scope TEXT NOT NULL DEFAULT 'selected' CHECK (project_scope IN ('all', 'selected', 'none')),
  project_assignments_json TEXT NOT NULL DEFAULT '[]',
  message TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  delivery_error TEXT,
  email_message_id TEXT,
  expires_at TEXT NOT NULL,
  sent_at TEXT,
  accepted_at TEXT,
  accepted_by TEXT,
  revoked_at TEXT,
  revoked_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_ws
  ON workspace_invitations(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspace_invitations_token
  ON workspace_invitations(token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_invitations_pending_email
  ON workspace_invitations(workspace_id, lower(email))
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS workspace_project_access (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('viewer', 'editor')),
  granted_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, user_id),
  UNIQUE (workspace_id, project_id, member_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES workspace_members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_wpa_workspace ON workspace_project_access(workspace_id);
CREATE INDEX IF NOT EXISTS idx_wpa_user ON workspace_project_access(user_id);
CREATE INDEX IF NOT EXISTS idx_wpa_project ON workspace_project_access(project_id);

CREATE TABLE IF NOT EXISTS workspace_activity (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_user_id TEXT,
  target_email TEXT,
  project_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_workspace_activity_ws
  ON workspace_activity(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workspace_activity_project
  ON workspace_activity(project_id, created_at DESC);

-- Backfill workspaces and owner memberships for any existing projects
INSERT OR IGNORE INTO workspaces (id, owner_id, name, max_members, created_at, updated_at)
SELECT
  'ws_' || substr(replace(lower(hex(randomblob(8))), '-', ''), 1, 12),
  p.owner_id,
  'BriefReady Studio',
  25,
  MIN(p.created_at),
  MAX(p.updated_at)
FROM projects p
WHERE p.owner_id IS NOT NULL AND trim(p.owner_id) <> ''
GROUP BY p.owner_id;

UPDATE projects
SET workspace_id = (
  SELECT w.id FROM workspaces w WHERE w.owner_id = projects.owner_id LIMIT 1
)
WHERE workspace_id IS NULL;

INSERT OR IGNORE INTO workspace_members (
  id, workspace_id, user_id, email, display_name, avatar_url, role, status, project_scope, invited_by, joined_at, created_at, updated_at
)
SELECT
  'mem_' || substr(replace(lower(hex(randomblob(8))), '-', ''), 1, 12),
  w.id,
  w.owner_id,
  '',
  'Workspace Owner',
  NULL,
  'owner',
  'active',
  'all',
  w.owner_id,
  w.created_at,
  w.created_at,
  w.updated_at
FROM workspaces w;

CREATE INDEX IF NOT EXISTS idx_projects_workspace ON projects(workspace_id);
