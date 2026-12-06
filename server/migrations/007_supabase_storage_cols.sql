-- Track Supabase private Storage bucket and object path for originals and generated exports

ALTER TABLE source_documents ADD COLUMN storage_bucket TEXT;
ALTER TABLE source_documents ADD COLUMN storage_object_path TEXT;

ALTER TABLE brief_exports ADD COLUMN storage_bucket TEXT;
ALTER TABLE brief_exports ADD COLUMN storage_object_path TEXT;
