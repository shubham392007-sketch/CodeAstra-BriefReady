export type ProcessingMode = "online" | "offline";
export type ProviderName = "sarvam" | "ollama";

export interface WorkspaceUser {
  id: string;
  email: string;
  displayName: string;
  role?: "freelancer" | "client";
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

export interface ProjectProgressCounts {
  total_requirements: number;
  confirmed: number;
  unclear: number;
  missing: number;
  conflicting: number;
  reviewed: number;
  open_clarifications: number;
  addressed_clarifications: number;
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
  progress_counts?: ProjectProgressCounts;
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

export interface RealRequirement {
  id: string;
  analysis_id: string;
  project_id: string;
  req_code: string;
  title: string;
  description: string;
  category: string;
  status: "confirmed" | "unclear" | "missing" | "conflicting";
  priority: "high" | "medium" | "low";
  evidence: Array<{
    evidence_id: string;
    source_id: string;
    exact_quote: string;
    location: Record<string, unknown>;
  }>;
  ambiguity: string | null;
  conflicts: Array<{
    statement: string;
    evidence_id: string;
    source_id: string;
  }>;
  clarification_needed: boolean;
  clarification_question: string | null;
  validation_warnings: string[];
  user_approved: boolean;
  manually_edited: boolean;
  reviewed: boolean;
  rejected: boolean;
  original_llm: {
    title: string;
    description: string;
    category: string;
    status: string;
    priority: string;
  } | null;
  freelancer_note: string | null;
}

export interface RequirementRevision {
  id: string;
  changed_fields: string[];
  previous_values: Record<string, unknown>;
  new_values: Record<string, unknown>;
  changed_by: string;
  created_at: string;
}

export type ClarificationWorkflowStatus =
  | "open"
  | "ready_to_send"
  | "sent"
  | "response_received"
  | "resolved"
  | "closed_without_answer";

export type FreelancerReviewStatus =
  | "not_reviewed"
  | "reviewed"
  | "addressed"
  | "deferred";

export interface ClientResponseProposal {
  summary: string;
  confirms: string[];
  changes: string[];
  still_unresolved: string[];
  contradictions: string[];
  suggested_status: "confirmed" | "unclear" | "missing" | "conflicting";
  suggested_title: string;
  suggested_description: string;
  resolves_clarification: boolean;
}

export interface ClarificationRevision {
  id: string;
  action: string;
  changed_fields: string[];
  previous_values: Record<string, unknown>;
  new_values: Record<string, unknown>;
  changed_by: string;
  created_at: string;
}

export interface RealClarification {
  id: string;
  analysis_id: string;
  project_id: string;
  requirement_id: string | null;
  req_code: string;
  title: string;
  req_status: "confirmed" | "unclear" | "missing" | "conflicting";
  priority: "high" | "medium" | "low";
  question: string;
  user_edited_question: string | null;
  sent_question_snapshot?: string | null;
  rationale: string | null;
  reason_for_asking: string | null;
  source_quote: string | null;
  status: "open" | "resolved";
  workflow_status?: ClarificationWorkflowStatus;
  freelancer_review_status?: FreelancerReviewStatus;
  client_reply: string | null;
  response_recorded_at?: string | null;
  response_recorded_by?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  proposed_update?: ClientResponseProposal | null;
  created_at?: string;
  updated_at?: string;
}

export interface BriefEvidenceItem {
  evidence_id: string;
  source_id: string;
  source_label?: string;
  exact_quote: string;
  location: Record<string, unknown>;
}

export interface BriefSection {
  section_id: string;
  key: string;
  heading: string;
  content: string;
  generated_content: string;
  requirement_refs: string[];
  evidence_refs: BriefEvidenceItem[];
  editable: boolean;
  visible: boolean;
  is_custom: boolean;
  manually_edited: boolean;
  evidence_warning: string | null;
  status_tag?: string;
  last_modified: string;
}

export interface RealBriefDraft {
  id: string;
  analysis_id: string;
  project_id: string;
  executive_summary: string;
  sections: BriefSection[];
  current_version_number?: number;
  last_autosaved_at?: string | null;
  created_at?: string;
  updated_at: string;
}

export interface BriefChecklistItem {
  id: string;
  brief_id: string;
  project_id: string;
  description: string;
  category: string;
  priority: "high" | "medium" | "low";
  related_requirement_id: string | null;
  related_req_code: string | null;
  evidence_refs: BriefEvidenceItem[];
  completed: boolean;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

export interface BriefVersionRecord {
  id: string;
  brief_id: string;
  project_id: string;
  version_number: number;
  executive_summary: string;
  sections: BriefSection[];
  checklist: BriefChecklistItem[];
  created_by: string;
  change_summary: string;
  created_at: string;
}

export interface BriefExportRecord {
  id: string;
  brief_id: string;
  project_id: string;
  version_number: number;
  format: "pdf" | "docx" | "md" | "txt";
  filename: string;
  byte_size: number;
  created_at: string;
}

export interface FullBriefState {
  brief: RealBriefDraft | null;
  checklist: BriefChecklistItem[];
  versions: BriefVersionRecord[];
  exports: BriefExportRecord[];
}

export interface AnalysisBundle {
  progress_counts?: ProjectProgressCounts;
  analysis: {
    id: string;
    project_id: string;
    version_number: number;
    provider: "sarvam" | "ollama";
    model_identifier: string;
    summary: string;
    vague_terms: Array<{
      phrase: string;
      source_id: string;
      why_vague: string;
      missing_decision: string;
      suggested_clarification: string;
    }>;
    missing_information: Array<{
      field: string;
      category: string;
      why_it_matters: string;
      impact_if_unresolved: string;
      suggested_clarification: string;
    }>;
    conflicts: Array<{
      title: string;
      explanation: string;
      suggested_resolution: string;
    }>;
    warnings: string[];
    diff: {
      previous_version: number;
      new_items: string[];
      changed_items: string[];
      resolved_items: string[];
      still_open_items: string[];
      protected_manual_items: string[];
    } | null;
    created_at: string;
  };
  requirements: RealRequirement[];
  clarifications: RealClarification[];
  brief: RealBriefDraft | null;
}

export interface GlobalAnalysisHistoryRow {
  id: string;
  project_id: string;
  project_name: string;
  version_number: number;
  provider: string;
  model_identifier: string;
  summary: string;
  created_at: string;
  confirmed_count: number;
  unclear_count: number;
  missing_count: number;
  conflicting_count: number;
}

export interface ProviderTestResult {
  status: string;
  detail: string;
  availableModels?: string[];
}
