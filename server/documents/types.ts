import { z } from "zod";

export const SCHEMA_VERSION = "1.0";
export const RENDERER_VERSION = "1.0.0";

export type TemplateKind = "standard" | "custom";
export type TemplateRepresentation = "native" | "fixed_pdf";
export type DocumentEditorType = "native" | "pdf";
export type DocumentChangeType =
  | "initial_generation"
  | "manual_save"
  | "ai_revision"
  | "template_change"
  | "pdf_import"
  | "pdf_edit"
  | "restore";

export type GenerationOperation = "generate" | "revise" | "reconstruct";
export type GenerationJobStatus =
  | "queued"
  | "running"
  | "validating"
  | "completed"
  | "failed"
  | "cancelled"
  | "accepted"
  | "rejected";

export type ExportFormatType =
  | "pdf"
  | "docx"
  | "md"
  | "txt"
  | "png"
  | "jpeg"
  | "csv"
  | "xlsx";

export type ThemeId =
  | "classic"
  | "corporate"
  | "minimal"
  | "creative"
  | "technical"
  | "executive";

export type FieldType =
  | "short_text"
  | "long_text"
  | "rich_text"
  | "number"
  | "date"
  | "list"
  | "table"
  | "requirement_collection"
  | "evidence_reference"
  | "image"
  | "user_input";

export type MissingValuePolicy = "to_be_confirmed" | "omit_if_empty" | "require_user_input";

export interface TemplateFieldDefinition {
  id: string;
  label: string;
  type: FieldType;
  description: string;
  required: boolean;
  bindingKey: string;
  missingValuePolicy: MissingValuePolicy;
  evidenceRequired: boolean;
  validationRules?: {
    minLength?: number;
    maxLength?: number;
    pattern?: string;
  };
}

export interface SemanticSectionDefinition {
  sectionId: string;
  title: string;
  description: string;
  required: boolean;
  defaultBlockType: "paragraph" | "bullet_list" | "ordered_list" | "checklist" | "table" | "field_value";
  bindingKeys?: string[];
}

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  description: string;
  bodyFont: string;
  bodySizePt: number;
  headingFont: string;
  h1SizePt: number;
  h2SizePt: number;
  h3SizePt: number;
  monoFont: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  surfaceTint: string;
  borderColor: string;
  paragraphSpacingPt: number;
  lineHeight: number;
  coverPageStyle: "formal" | "band" | "minimal" | "editorial" | "technical" | "executive";
  headerStyle: "rule" | "solid" | "clean";
  tableHeaderBg: string;
  tableHeaderText: string;
  tableBorderColor: string;
  dividerStyle: "solid" | "thin" | "accent" | "dashed";
  pageNumberStyle: "numeric" | "page_of_total";
}

export interface PageConfig {
  pageSize: "A4" | "Letter" | "Legal";
  orientation: "portrait" | "landscape";
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  includeCoverPage: boolean;
  includeHeader: boolean;
  includeFooter: boolean;
  includePageNumbers: boolean;
  headerText?: string;
  footerText?: string;
}

export interface FixedPdfFieldMapping {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fieldId: string;
  bindingKey: string;
  font: "Helvetica" | "TimesRoman" | "Courier";
  fontSize: number;
  color: string;
  alignment: "left" | "center" | "right";
  overflowPolicy: "wrap" | "truncate" | "shrink";
  pdfFormFieldName?: string;
}

export interface EvidenceMappingEntry {
  blockId: string;
  sectionId?: string;
  evidenceIds: string[];
  decisionIds: string[];
  status: "verified" | "needs_review";
  excerpt?: string;
}

export interface PdfEditingCapabilities {
  canView: boolean;
  canAnnotate: boolean;
  canFillForms: boolean;
  canCreateForms: boolean;
  canSignVisual: boolean;
  canSignCryptographic: boolean;
  canManagePages: boolean;
  canRedactPermanent: boolean;
  canEditExistingTextInPlace: boolean;
  deepEditorProvider: "onlyoffice" | "none";
  deepEditorEnabled: boolean;
  honestAlternatives: string[];
}

// Strict Zod schemas for Ollama / Sarvam Structured Outputs (Section 13)
export const ReferencedItemSchema = z
  .object({
    text: z.string().min(1).max(4000),
    evidenceIds: z.array(z.string().max(128)).max(50).default([]),
    decisionIds: z.array(z.string().max(128)).max(50).default([]),
  })
  .strict();

export const ChecklistItemSchema = z
  .object({
    text: z.string().min(1).max(2000),
    evidenceIds: z.array(z.string().max(128)).max(50).default([]),
    decisionIds: z.array(z.string().max(128)).max(50).default([]),
    verified: z.boolean().default(false),
  })
  .strict();

export const TableCellSchema = z
  .object({
    value: z.string().max(2000),
    type: z.enum(["text", "status", "date", "number", "reference"]).default("text"),
    evidenceIds: z.array(z.string().max(128)).max(25).default([]),
  })
  .strict();

export const GeneratedBlockSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("paragraph"),
      text: z.string().min(1).max(8000),
      evidenceIds: z.array(z.string().max(128)).max(50).default([]),
      decisionIds: z.array(z.string().max(128)).max(50).default([]),
    })
    .strict(),
  z
    .object({
      type: z.literal("heading"),
      text: z.string().min(1).max(500),
      level: z.number().int().min(1).max(4),
    })
    .strict(),
  z
    .object({
      type: z.literal("bullet_list"),
      items: z.array(ReferencedItemSchema).min(1).max(100),
    })
    .strict(),
  z
    .object({
      type: z.literal("ordered_list"),
      items: z.array(ReferencedItemSchema).min(1).max(100),
    })
    .strict(),
  z
    .object({
      type: z.literal("checklist"),
      items: z.array(ChecklistItemSchema).min(1).max(100),
    })
    .strict(),
  z
    .object({
      type: z.literal("table"),
      headers: z.array(z.string().min(1).max(200)).min(1).max(20),
      rows: z.array(z.array(TableCellSchema).min(1).max(20)).max(200),
    })
    .strict(),
  z
    .object({
      type: z.literal("field_value"),
      fieldId: z.string().min(1).max(128),
      valueType: z.enum(["short_text", "long_text", "number", "date", "list"]),
      value: z.union([z.string().max(4000), z.number(), z.array(z.string().max(1000)).max(100)]),
      evidenceIds: z.array(z.string().max(128)).max(50).default([]),
      decisionIds: z.array(z.string().max(128)).max(50).default([]),
    })
    .strict(),
]);

export const GeneratedSectionSchema = z
  .object({
    sectionId: z.string().min(1).max(128),
    blocks: z.array(GeneratedBlockSchema).min(1).max(60),
  })
  .strict();

export const UnresolvedItemSchema = z
  .object({
    requirementId: z.string().max(128).optional(),
    fieldId: z.string().max(128).optional(),
    status: z.enum(["unclear", "missing", "conflicting"]),
    explanation: z.string().min(1).max(2000),
    clarificationId: z.string().max(128).optional(),
    evidenceIds: z.array(z.string().max(128)).max(50).default([]),
  })
  .strict();

export const ProposedItemSchema = z
  .object({
    text: z.string().min(1).max(2000),
    rationale: z.string().min(1).max(2000),
    relatedRequirementIds: z.array(z.string().max(128)).max(50).default([]),
  })
  .strict();

export const GeneratedDocumentSchema = z
  .object({
    schemaVersion: z.string().default("1.0"),
    title: z.string().min(1).max(300),
    sections: z.array(GeneratedSectionSchema).min(1).max(60),
    unresolvedItems: z.array(UnresolvedItemSchema).max(200).default([]),
    proposedItems: z.array(ProposedItemSchema).max(200).default([]),
  })
  .strict();

export type GeneratedDocumentPayload = z.infer<typeof GeneratedDocumentSchema>;
export type GeneratedSectionPayload = z.infer<typeof GeneratedSectionSchema>;
export type GeneratedBlockPayload = z.infer<typeof GeneratedBlockSchema>;

// Compact transport schema for schema-constrained Ollama / Sarvam structured outputs.
// TypeScript constructs metadata, tables, and unresolved items deterministically;
// the model only authors narrative paragraphs and proposed recommendations.
export const ModelNarrativeParagraphSchema = z
  .object({
    text: z.string().min(1).max(8000),
    evidenceIds: z.array(z.string().max(128)).max(50),
    decisionIds: z.array(z.string().max(128)).max(50),
  })
  .strict();

export const ModelNarrativeSectionSchema = z
  .object({
    sectionId: z.string().min(1).max(128),
    paragraphs: z.array(ModelNarrativeParagraphSchema).min(1).max(20),
  })
  .strict();

export const ModelProposedItemSchema = z
  .object({
    text: z.string().min(1).max(2000),
    rationale: z.string().min(1).max(2000),
    relatedRequirementIds: z.array(z.string().max(128)).max(50),
  })
  .strict();

export const ModelNarrativeOutputSchema = z
  .object({
    title: z.string().min(1).max(300),
    sections: z.array(ModelNarrativeSectionSchema).min(1).max(60),
    proposedItems: z.array(ModelProposedItemSchema).max(50),
  })
  .strict();

export type ModelNarrativeOutput = z.infer<typeof ModelNarrativeOutputSchema>;
