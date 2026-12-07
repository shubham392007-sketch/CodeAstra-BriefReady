ALTER TABLE marketplace_profiles ADD COLUMN headline TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN role TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN experience TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN availability TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN location TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN linkedin_url TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN instagram_url TEXT NOT NULL DEFAULT '';
ALTER TABLE marketplace_profiles ADD COLUMN allow_client_view_profile INTEGER NOT NULL DEFAULT 0;
