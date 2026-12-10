CREATE TABLE IF NOT EXISTS user_editor_preferences (
  user_id TEXT PRIMARY KEY,
  favourites_json TEXT NOT NULL DEFAULT '[]',
  recent_assets_json TEXT NOT NULL DEFAULT '[]',
  font_preferences_json TEXT NOT NULL DEFAULT '{}',
  editor_preferences_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
