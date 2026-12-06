export type RequirementStatus =
  | "confirmed"
  | "unclear"
  | "missing"
  | "conflicting";

export type RequirementPriority = "high" | "medium" | "low";

export interface EvidenceRef {
  evidence_id: string;
  source_id: string;
  exact_quote: string;
  location: Record<string, unknown>;
}

export interface ConflictStatementRef {
  statement: string;
  evidence_id: string;
  source_id: string;
  location?: Record<string, unknown>;
}

export interface RawRequirementItem {
  requirement_id?: string;
  title: string;
  description: string;
  category: string;
  status: RequirementStatus;
  priority: RequirementPriority;
  evidence: EvidenceRef[];
  ambiguity: string | null;
  conflicts: ConflictStatementRef[];
  clarification_needed: boolean;
  clarification_question?: string | null;
  rationale?: string | null;
}

export interface VagueTermItem {
  phrase: string;
  source_id: string;
  evidence_id?: string;
  why_vague: string;
  missing_decision: string;
  suggested_clarification: string;
}

export interface MissingInfoItem {
  field: string;
  category: string;
  status: "not_stated" | "not_applicable" | "already_answered" | "requires_confirmation";
  why_it_matters: string;
  impact_if_unresolved: string;
  suggested_clarification: string;
}

export interface ConflictItem {
  title: string;
  explanation: string;
  statements: ConflictStatementRef[];
  suggested_resolution: string;
}

export interface OpenDecisionItem {
  topic: string;
  summary: string;
  priority: RequirementPriority;
  related_requirement_id?: string;
}

export interface BriefSectionOutput {
  heading: string;
  content: string;
  status_tag?: string;
}

export interface RawAnalysisPayload {
  summary: string;
  requirements: RawRequirementItem[];
  vague_terms: VagueTermItem[];
  missing_information: MissingInfoItem[];
  conflicts: ConflictItem[];
  open_decisions: OpenDecisionItem[];
  analysis_warnings?: string[];
}

export interface AnalysisContextInput {
  projectId: string;
  projectName: string;
  projectCategory?: string | null;
  projectDescription?: string | null;
  sources: Array<{
    id: string;
    source_label: string;
    source_type: string;
    raw_text: string | null;
  }>;
  evidenceUnits: Array<{
    id: string;
    source_id: string;
    block_id: string;
    exact_quote: string;
    location_metadata: Record<string, unknown>;
  }>;
  ragPassages: Array<{
    source_id: string;
    chunk_text: string;
    evidence_ids: string[];
  }>;
  existingApprovedRequirements?: Array<{
    id: string;
    req_code: string;
    title: string;
    status: RequirementStatus;
  }>;
}

export interface AIReasoningProvider {
  readonly providerName: "sarvam" | "ollama";
  readonly modelIdentifier: string;
  analyze_requirements(input: AnalysisContextInput): Promise<RawAnalysisPayload>;
  classify_requirement(
    requirement: RawRequirementItem,
    evidence: AnalysisContextInput["evidenceUnits"]
  ): Promise<RequirementStatus>;
  detect_ambiguity(input: AnalysisContextInput): Promise<VagueTermItem[]>;
  detect_conflicts(input: AnalysisContextInput): Promise<ConflictItem[]>;
  identify_missing_information(
    input: AnalysisContextInput
  ): Promise<MissingInfoItem[]>;
  generate_clarification_questions(
    requirements: RawRequirementItem[]
  ): Promise<string[]>;
  generate_brief_sections(
    summary: string,
    requirements: RawRequirementItem[]
  ): Promise<BriefSectionOutput[]>;
}
