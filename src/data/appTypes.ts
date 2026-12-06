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
  processing_mode_used: ProcessingMode;
  uploaded_at: string;
  updated_at: string;
}

export interface ProviderTestResult {
  status: string;
  detail: string;
  availableModels?: string[];
}
