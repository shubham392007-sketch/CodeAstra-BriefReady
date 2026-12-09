ALTER TABLE document_versions ADD COLUMN version_name TEXT;
ALTER TABLE document_versions ADD COLUMN version_description TEXT;
ALTER TABLE document_versions ADD COLUMN source_draft_revision INTEGER;
ALTER TABLE document_versions ADD COLUMN document_title_snapshot TEXT;
ALTER TABLE document_versions ADD COLUMN page_count_snapshot INTEGER;
