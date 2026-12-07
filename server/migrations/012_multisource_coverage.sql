-- Track included source IDs and per-source coverage on every consolidated analysis
ALTER TABLE analyses ADD COLUMN included_source_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE analyses ADD COLUMN source_coverage_json TEXT NOT NULL DEFAULT '[]';
