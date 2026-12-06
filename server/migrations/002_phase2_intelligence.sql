-- Phase 2: Normalized Content Blocks, Evidence Units, Chunks, and Job Metadata

ALTER TABLE source_documents ADD COLUMN warnings_json TEXT;
ALTER TABLE processing_jobs ADD COLUMN external_job_id TEXT;

CREATE TABLE IF NOT EXISTS content_blocks (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  content TEXT NOT NULL,
  content_type TEXT NOT NULL,
  page_number INTEGER,
  paragraph_number INTEGER,
  line_start INTEGER,
  line_end INTEGER,
  bounding_box TEXT,
  extraction_method TEXT NOT NULL,
  extraction_confidence REAL,
  sequence_number INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (source_id) REFERENCES source_documents(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_blocks_source ON content_blocks(source_id);
CREATE INDEX IF NOT EXISTS idx_blocks_project ON content_blocks(project_id);

CREATE TABLE IF NOT EXISTS evidence_units (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  exact_quote TEXT NOT NULL,
  normalized_text TEXT NOT NULL,
  location_metadata TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  extraction_metadata TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES source_documents(id) ON DELETE CASCADE,
  FOREIGN KEY (block_id) REFERENCES content_blocks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_evidence_project ON evidence_units(project_id);
CREATE INDEX IF NOT EXISTS idx_evidence_source ON evidence_units(source_id);
CREATE INDEX IF NOT EXISTS idx_evidence_block ON evidence_units(block_id);

CREATE TABLE IF NOT EXISTS evidence_chunks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  chunk_text TEXT NOT NULL,
  evidence_ids TEXT NOT NULL,
  location_metadata TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  embedding_model TEXT NOT NULL,
  vector_collection TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES source_documents(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chunks_project ON evidence_chunks(project_id);
CREATE INDEX IF NOT EXISTS idx_chunks_source ON evidence_chunks(source_id);
