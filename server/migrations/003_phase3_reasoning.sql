-- Phase 3: AI Requirement Intelligence Engine Tables

CREATE TABLE IF NOT EXISTS analyses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  provider TEXT NOT NULL CHECK (provider IN ('sarvam', 'ollama')),
  model_identifier TEXT NOT NULL,
  summary TEXT NOT NULL,
  vague_terms_json TEXT NOT NULL DEFAULT '[]',
  missing_info_json TEXT NOT NULL DEFAULT '[]',
  conflicts_json TEXT NOT NULL DEFAULT '[]',
  open_decisions_json TEXT NOT NULL DEFAULT '[]',
  warnings_json TEXT NOT NULL DEFAULT '[]',
  diff_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_analyses_project ON analyses(project_id);

CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  req_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'unclear', 'missing', 'conflicting')),
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  evidence_json TEXT NOT NULL DEFAULT '[]',
  ambiguity_json TEXT,
  conflicts_json TEXT NOT NULL DEFAULT '[]',
  clarification_needed INTEGER NOT NULL DEFAULT 0,
  clarification_question TEXT,
  validation_warnings_json TEXT NOT NULL DEFAULT '[]',
  user_approved INTEGER NOT NULL DEFAULT 0,
  manually_edited INTEGER NOT NULL DEFAULT 0,
  freelancer_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reqs_analysis ON requirements(analysis_id);
CREATE INDEX IF NOT EXISTS idx_reqs_project ON requirements(project_id);

CREATE TABLE IF NOT EXISTS clarifications (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  requirement_id TEXT NOT NULL,
  req_code TEXT NOT NULL,
  title TEXT NOT NULL,
  req_status TEXT NOT NULL,
  priority TEXT NOT NULL,
  question TEXT NOT NULL,
  rationale TEXT,
  source_quote TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  client_reply TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_clar_analysis ON clarifications(analysis_id);
CREATE INDEX IF NOT EXISTS idx_clar_project ON clarifications(project_id);

CREATE TABLE IF NOT EXISTS brief_drafts (
  id TEXT PRIMARY KEY,
  analysis_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  executive_summary TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_briefs_project ON brief_drafts(project_id);
