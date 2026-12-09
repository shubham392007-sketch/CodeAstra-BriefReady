-- Level 2: Visual Design Appearance Presets (overrides only, referencing sourced designs)

CREATE TABLE IF NOT EXISTS visual_design_presets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  design_id TEXT NOT NULL,
  name TEXT NOT NULL,
  customization_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visual_design_presets_owner
  ON visual_design_presets(owner_id, updated_at DESC);
