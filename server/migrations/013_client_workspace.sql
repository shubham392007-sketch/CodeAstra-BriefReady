-- BriefReady Client Workspace Migration (SQLite 013)
-- Additive, non-destructive migration preserving all existing Freelancer and Marketplace tables/rows.

ALTER TABLE marketplace_profiles ADD COLUMN account_role TEXT NOT NULL DEFAULT 'freelancer';

ALTER TABLE marketplace_listings ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'open';
UPDATE marketplace_listings SET lifecycle_status = status WHERE lifecycle_status <> status;
ALTER TABLE marketplace_listings ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_listings ADD COLUMN budget_type TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE marketplace_listings ADD COLUMN budget_min REAL;
ALTER TABLE marketplace_listings ADD COLUMN budget_max REAL;
ALTER TABLE marketplace_listings ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE marketplace_listings ADD COLUMN deadline TEXT;
ALTER TABLE marketplace_listings ADD COLUMN experience_level TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_listings ADD COLUMN work_mode TEXT NOT NULL DEFAULT 'remote';

ALTER TABLE marketplace_applications ADD COLUMN is_shortlisted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE marketplace_applications ADD COLUMN shortlisted_at TEXT;
ALTER TABLE marketplace_applications ADD COLUMN client_feedback TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_applications ADD COLUMN client_last_read_at TEXT;
ALTER TABLE marketplace_applications ADD COLUMN applicant_last_read_at TEXT;
ALTER TABLE marketplace_applications ADD COLUMN status_history_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS client_profiles (
  user_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL DEFAULT '',
  organization_name TEXT NOT NULL DEFAULT '',
  client_type TEXT NOT NULL DEFAULT 'individual',
  industry TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  contact_preferences_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS client_shortlisted_freelancers (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  freelancer_id TEXT NOT NULL,
  listing_id TEXT,
  application_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (client_id, freelancer_id),
  FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id) ON DELETE SET NULL,
  FOREIGN KEY (application_id) REFERENCES marketplace_applications(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_client_shortlisted_client
  ON client_shortlisted_freelancers(client_id, created_at DESC);

CREATE TABLE IF NOT EXISTS client_projects (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  freelancer_id TEXT,
  listing_id TEXT,
  application_id TEXT UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  requirements TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_start'
    CHECK (status IN ('pending_start', 'active', 'on_hold', 'completed', 'cancelled')),
  start_date TEXT,
  expected_deadline TEXT,
  budget TEXT NOT NULL DEFAULT '',
  timeline TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id) ON DELETE SET NULL,
  FOREIGN KEY (application_id) REFERENCES marketplace_applications(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_client_projects_client
  ON client_projects(client_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_projects_freelancer
  ON client_projects(freelancer_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS client_project_activity (
  id TEXT PRIMARY KEY,
  client_project_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'client',
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (client_project_id) REFERENCES client_projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_project_activity_project
  ON client_project_activity(client_project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS opportunity_invitations (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  freelancer_id TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent'
    CHECK (status IN ('sent', 'viewed', 'applied', 'declined')),
  created_at TEXT NOT NULL,
  UNIQUE (listing_id, freelancer_id),
  FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_opportunity_invitations_client
  ON opportunity_invitations(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opportunity_invitations_freelancer
  ON opportunity_invitations(freelancer_id, created_at DESC);
