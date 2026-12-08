-- Decouple marketplace tables from dropped legacy SQLite users(id) foreign keys
PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

CREATE TABLE marketplace_profiles__new (
  user_id TEXT PRIMARY KEY,
  bio TEXT NOT NULL DEFAULT '',
  skills_json TEXT NOT NULL DEFAULT '[]',
  github_url TEXT NOT NULL DEFAULT '',
  portfolio_links_json TEXT NOT NULL DEFAULT '[]',
  show_briefready_projects INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  headline TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  experience TEXT NOT NULL DEFAULT '',
  availability TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  instagram_url TEXT NOT NULL DEFAULT '',
  allow_client_view_profile INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  account_role TEXT NOT NULL DEFAULT 'freelancer'
);

INSERT INTO marketplace_profiles__new (
  user_id, bio, skills_json, github_url, portfolio_links_json,
  show_briefready_projects, updated_at, headline, role, experience,
  availability, location, linkedin_url, instagram_url,
  allow_client_view_profile, display_name, account_role
)
SELECT
  user_id, bio, skills_json, github_url, portfolio_links_json,
  show_briefready_projects, updated_at, headline, role, experience,
  availability, location, linkedin_url, instagram_url,
  allow_client_view_profile, display_name, account_role
FROM marketplace_profiles;

DROP TABLE marketplace_profiles;
ALTER TABLE marketplace_profiles__new RENAME TO marketplace_profiles;

CREATE TABLE marketplace_listings__new (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  skills_json TEXT NOT NULL DEFAULT '[]',
  project_type TEXT NOT NULL,
  budget TEXT NOT NULL,
  timeline TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  lifecycle_status TEXT NOT NULL DEFAULT 'open',
  category TEXT NOT NULL DEFAULT '',
  budget_type TEXT NOT NULL DEFAULT 'fixed',
  budget_min REAL,
  budget_max REAL,
  currency TEXT NOT NULL DEFAULT 'INR',
  deadline TEXT,
  experience_level TEXT NOT NULL DEFAULT '',
  work_mode TEXT NOT NULL DEFAULT 'remote'
);

INSERT INTO marketplace_listings__new (
  id, owner_id, title, summary, description, skills_json, project_type,
  budget, timeline, location, status, created_at, updated_at,
  lifecycle_status, category, budget_type, budget_min, budget_max,
  currency, deadline, experience_level, work_mode
)
SELECT
  id, owner_id, title, summary, description, skills_json, project_type,
  budget, timeline, location, status, created_at, updated_at,
  lifecycle_status, category, budget_type, budget_min, budget_max,
  currency, deadline, experience_level, work_mode
FROM marketplace_listings;

DROP TABLE marketplace_listings;
ALTER TABLE marketplace_listings__new RENAME TO marketplace_listings;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_status_created
  ON marketplace_listings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_owner
  ON marketplace_listings(owner_id, updated_at DESC);

CREATE TABLE marketplace_applications__new (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  applicant_id TEXT NOT NULL,
  proposal TEXT NOT NULL,
  proposed_changes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'changes_requested', 'accepted', 'declined')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_shortlisted INTEGER NOT NULL DEFAULT 0,
  shortlisted_at TEXT,
  client_feedback TEXT NOT NULL DEFAULT '',
  client_last_read_at TEXT,
  applicant_last_read_at TEXT,
  status_history_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE (listing_id, applicant_id),
  FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id) ON DELETE CASCADE
);

INSERT INTO marketplace_applications__new (
  id, listing_id, applicant_id, proposal, proposed_changes, status,
  created_at, updated_at, is_shortlisted, shortlisted_at, client_feedback,
  client_last_read_at, applicant_last_read_at, status_history_json
)
SELECT
  id, listing_id, applicant_id, proposal, proposed_changes, status,
  created_at, updated_at, is_shortlisted, shortlisted_at, client_feedback,
  client_last_read_at, applicant_last_read_at, status_history_json
FROM marketplace_applications;

DROP TABLE marketplace_applications;
ALTER TABLE marketplace_applications__new RENAME TO marketplace_applications;

CREATE INDEX IF NOT EXISTS idx_marketplace_applications_applicant
  ON marketplace_applications(applicant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_applications_listing
  ON marketplace_applications(listing_id, created_at DESC);

CREATE TABLE marketplace_messages__new (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (application_id) REFERENCES marketplace_applications(id) ON DELETE CASCADE
);

INSERT INTO marketplace_messages__new (
  id, application_id, sender_id, body, created_at
)
SELECT
  id, application_id, sender_id, body, created_at
FROM marketplace_messages;

DROP TABLE marketplace_messages;
ALTER TABLE marketplace_messages__new RENAME TO marketplace_messages;

CREATE INDEX IF NOT EXISTS idx_marketplace_messages_application
  ON marketplace_messages(application_id, created_at ASC);

COMMIT;

PRAGMA foreign_keys = ON;
