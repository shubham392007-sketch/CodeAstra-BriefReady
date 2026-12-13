export type ProcessingMode = "online" | "offline";
export type ProviderName = "sarvam" | "ollama";

export interface WorkerAvailabilitySummary {
  state: "online" | "busy" | "offline" | "unavailable";
  label: string;
  detail: string;
  active_workers: number;
  busy_workers: number;
  queued_source_jobs: number;
  queued_analysis_jobs: number;
  running_jobs: number;
  last_seen_at: string | null;
  models_ready: boolean;
  missing_models: string[];
}

export interface ProcessingCapabilities {
  cloud_deployment: boolean;
  authoritative_database?: "postgres" | "sqlite";
  vector_backend?: "pgvector" | "chromadb";
  online: {
    available: boolean;
    provider: "sarvam";
    model: string;
    retrieval_mode: "keyword_only";
    semantic_available: false;
    rag_status: "cloud_embedding_not_configured";
    rag_detail: string;
  };
  offline: {
    available: boolean;
    status: string;
    detail: string;
    provider: "ollama";
    model: string;
    base_url_loopback: boolean;
    retrieval_mode: "hybrid" | "keyword_only";
    semantic_available: boolean;
  };
  worker?: WorkerAvailabilitySummary;
}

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

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";
export type ProjectPermission = "viewer" | "editor";
export type ProjectScope = "all" | "selected" | "none";
export type MembershipStatus = "active" | "suspended" | "removed";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";

export interface RealProject {
  id: string;
  owner_id: string;
  workspace_id?: string | null;
  workspace_name?: string | null;
  access_role?: WorkspaceRole;
  project_permission?: ProjectPermission;
  is_shared?: boolean;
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

export interface WorkspaceSummary {
  id: string;
  owner_id: string;
  name: string;
  max_members: number;
  created_at: string;
  updated_at: string;
  my_role?: WorkspaceRole;
  my_project_scope?: ProjectScope;
  my_joined_at?: string;
}

export interface MemberProjectGrant {
  project_id: string;
  project_name: string;
  permission: ProjectPermission;
  updated_at?: string;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspace_id: string;
  user_id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: WorkspaceRole;
  status: MembershipStatus;
  project_scope: ProjectScope;
  invited_by: string | null;
  joined_at: string;
  created_at: string;
  updated_at: string;
  project_access: MemberProjectGrant[];
  effective_project_count: number;
}

export interface WorkspaceInvitationRecord {
  id: string;
  workspace_id: string;
  invited_by: string;
  inviter_name: string;
  email: string;
  role: "admin" | "editor" | "viewer";
  project_scope: ProjectScope;
  project_assignments: Array<{ project_id: string; permission: ProjectPermission }>;
  message: string;
  status: InvitationStatus;
  delivery_status: "pending" | "sent" | "failed";
  delivery_error: string | null;
  expires_at: string;
  sent_at: string | null;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceActivityItem {
  id: string;
  workspace_id: string;
  actor_id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  target_user_id: string | null;
  target_email: string | null;
  project_id: string | null;
  project_name: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceProjectOption {
  id: string;
  name: string;
  status_label: string;
  category: string | null;
  client_name: string | null;
  updated_at: string;
}

export interface WorkspaceDashboardData {
  workspace: WorkspaceSummary;
  current_user_role: WorkspaceRole;
  current_member_id: string;
  overview: {
    total_members: number;
    active_members: number;
    pending_invitations: number;
    shared_projects: number;
    total_projects: number;
    owner_name: string;
    owner_email: string;
    email_configured: boolean;
    email_missing_vars: string[];
  };
  members: WorkspaceMemberRecord[];
  projects: WorkspaceProjectOption[];
  invitations: WorkspaceInvitationRecord[];
  activity: WorkspaceActivityItem[];
}

export interface InvitationInspectionResult {
  valid: boolean;
  status: InvitationStatus | "invalid";
  workspace_id?: string;
  workspace_name?: string;
  inviter_name?: string;
  role?: "admin" | "editor" | "viewer";
  project_access_summary?: string;
  expires_at?: string;
  masked_email?: string;
  email_matches?: boolean | null;
  authenticated_email?: string | null;
  account_role?: string | null;
  error?: string;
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
