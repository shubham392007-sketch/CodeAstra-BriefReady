export type ProcessingMode = "online" | "offline";
export type ProviderName = "sarvam" | "ollama";

export interface WorkspaceUser {
  id: string;
  email: string;
  displayName: string;
  isGuest: boolean;
}

export interface ProjectProcessingConfig {
  id: string;
  project_id: string;
  processing_mode: ProcessingMode;
  provider: ProviderName;
  model_identifier: string;
  ollama_base_url: string | null;
  has_api_key: boolean;
  configuration_status: string;
  last_error: string | null;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RealProject {
  id: string;
  owner_id: string;
  name: string;
  client_name: string | null;
  category: string | null;
  description: string | null;
  status_label: string;
  created_at: string;
  updated_at: string;
  source_count: number;
  processing_config: ProjectProcessingConfig | null;
}

export interface SourceDocument {
  id: string;
  project_id: string;
  source_label: string;
  original_filename: string | null;
  sender_name: string | null;
  source_type: "message" | "pdf" | "docx" | "txt" | "image";
  mime_type: string;
  has_file: boolean;
  raw_text: string | null;
  file_size: number;
  processing_status: string;
  extraction_status: string;
  error_status: string | null;
  warnings?: string[];
  processing_mode_used: ProcessingMode;
  uploaded_at: string;
  updated_at: string;
}

export interface ContentBlock {
  id: string;
  source_id: string;
  project_id: string;
  content: string;
  content_type: string;
  page_number: number | null;
  paragraph_number: number | null;
  line_start: number | null;
  line_end: number | null;
  bounding_box: string | null;
  extraction_method: string;
  extraction_confidence: number | null;
  sequence_number: number;
}

export interface EvidenceUnit {
  id: string;
  project_id: string;
  source_id: string;
  block_id: string;
  exact_quote: string;
  normalized_text: string;
  location_metadata: string;
  evidence_type: string;
}

export interface ProcessingJob {
  id: string;
  status: string;
  processing_mode: ProcessingMode;
  provider: ProviderName;
  model_identifier: string;
  external_job_id: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface SourceDetailsResponse {
  source: SourceDocument;
  blocks: ContentBlock[];
  evidence: EvidenceUnit[];
  jobs: ProcessingJob[];
}

export interface RagSearchResult {
  chunk_id: string;
  chunk_text: string;
  source_id: string;
  source_label: string;
  evidence_ids: string[];
  location_metadata: {
    page_number: number | null;
    paragraph_number: number | null;
    line_start: number | null;
    line_end: number | null;
  };
  score: number;
  match_type: "hybrid" | "semantic" | "keyword";
}

export interface ProviderTestResult {
  status: string;
  detail: string;
  availableModels?: string[];
}
