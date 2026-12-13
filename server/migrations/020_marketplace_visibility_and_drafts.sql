ALTER TABLE marketplace_profiles ADD COLUMN hourly_rate INTEGER;
ALTER TABLE marketplace_profiles ADD COLUMN categories_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE marketplace_profiles ADD COLUMN languages_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE marketplace_profiles ADD COLUMN published_at TEXT;

ALTER TABLE marketplace_listings ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE marketplace_listings ADD COLUMN idempotency_key TEXT;
ALTER TABLE marketplace_listings ADD COLUMN scope TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_listings ADD COLUMN deliverables_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE marketplace_listings ADD COLUMN screening_questions_json TEXT NOT NULL DEFAULT '[]';

CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_listings_owner_idempotency
  ON marketplace_listings(owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
