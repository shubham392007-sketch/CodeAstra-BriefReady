import { z } from "zod";
import {
  ContentBlockSchema,
  parseLegacyContentToBlocks,
  type ContentBlock,
} from "../briefs/contentBlocks.js";
import { getDb } from "../db.js";

export const PROJECT_DOCUMENT_DATA_SCHEMA_VERSION = "1.0.0";

export const EvidenceLocationSchema = z
  .object({
    pageNumber: z.number().int().nullable(),
    paragraphIndex: z.number().int().nullable(),
    lineStart: z.number().int().nullable(),
    lineEnd: z.number().int().nullable(),
  })
  .strict();

export const EvidenceReferenceSchema = z
  .object({
    evidenceId: z.string(),
    sourceId: z.string(),
    sourceTitle: z.string(),
    sourceType: z.string(),
    exactQuote: z.string(),
    location: EvidenceLocationSchema,
  })
  .strict();

export const ProjectMetadataSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    clientName: z.string().nullable(),
    category: z.string().nullable(),
    description: z.string().nullable(),
    statusLabel: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const RequirementRecordSchema = z
  .object({
    id: z.string(),
    reqCode: z.string(),
    title: z.string(),
    description: z.string(),
    category: z.string(),
    classification: z.enum(["confirmed", "unclear", "missing", "conflicting"]),
    priority: z.enum(["high", "medium", "low"]),
    reviewStatus: z
      .object({
        approved: z.boolean(),
        reviewed: z.boolean(),
        rejected: z.boolean(),
        manuallyEdited: z.boolean(),
      })
      .strict(),
    clarificationNeeded: z.boolean(),
    clarificationQuestion: z.string().nullable(),
    evidenceReferences: z.array(EvidenceReferenceSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const BriefSectionRecordSchema = z
  .object({
    sectionId: z.string(),
    key: z.string(),
    heading: z.string(),
    content: z.string(),
    visible: z.boolean(),
    editable: z.boolean(),
    isCustom: z.boolean(),
    manuallyEdited: z.boolean(),
    statusTag: z.string().nullable(),
    requirementRefs: z.array(z.string()),
    evidenceReferences: z.array(EvidenceReferenceSchema),
    evidenceWarning: z.string().nullable(),
    blocks: z.array(ContentBlockSchema),
    orderIndex: z.number().int().nonnegative(),
    lastModified: z.string(),
  })
  .strict();

export const BriefDataSchema = z
  .object({
    id: z.string(),
    analysisId: z.string(),
    executiveSummary: z.string(),
    currentVersionNumber: z.number().int().positive(),
    sections: z.array(BriefSectionRecordSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ClarificationRecordSchema = z
  .object({
    id: z.string(),
    requirementId: z.string().nullable(),
    reqCode: z.string().nullable(),
    title: z.string(),
    classification: z.string(),
    priority: z.enum(["high", "medium", "low"]),
    reason: z.string().nullable(),
    question: z.string(),
    clientResponse: z.string().nullable(),
    resolutionStatus: z
      .object({
        status: z.string(),
        workflowStatus: z.string(),
        freelancerReviewStatus: z.string(),
      })
      .strict(),
    supportingEvidence: z.array(EvidenceReferenceSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ChecklistRecordSchema = z
  .object({
    id: z.string(),
    description: z.string(),
    itemType: z.string(),
    priority: z.enum(["high", "medium", "low"]),
    associatedRequirementId: z.string().nullable(),
    associatedReqCode: z.string().nullable(),
    completed: z.boolean(),
    isCustom: z.boolean(),
    evidenceReferences: z.array(EvidenceReferenceSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const EvidenceRecordSchema = z
  .object({
    id: z.string(),
    sourceId: z.string(),
    originalQuotation: z.string(),
    sourceTitle: z.string(),
    sourceType: z.string(),
    location: EvidenceLocationSchema,
    associatedRequirementIds: z.array(z.string()),
    associatedReqCodes: z.array(z.string()),
  })
  .strict();

export const SourceRecordSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    sourceType: z.string(),
    originalFilename: z.string().nullable(),
    mimeType: z.string(),
    processingStatus: z.string(),
    uploadedAt: z.string(),
  })
  .strict();

export const ProjectStatisticsSchema = z
  .object({
    requirements: z
      .object({
        total: z.number().int().nonnegative(),
        confirmed: z.number().int().nonnegative(),
        unclear: z.number().int().nonnegative(),
        missing: z.number().int().nonnegative(),
        conflicting: z.number().int().nonnegative(),
        approved: z.number().int().nonnegative(),
        reviewed: z.number().int().nonnegative(),
      })
      .strict(),
    clarifications: z
      .object({
        total: z.number().int().nonnegative(),
        open: z.number().int().nonnegative(),
        resolved: z.number().int().nonnegative(),
        withClientResponse: z.number().int().nonnegative(),
      })
      .strict(),
    checklist: z
      .object({
        total: z.number().int().nonnegative(),
        completed: z.number().int().nonnegative(),
        pending: z.number().int().nonnegative(),
        custom: z.number().int().nonnegative(),
        completionRatePercent: z.number().min(0).max(100),
      })
      .strict(),
    brief: z
      .object({
        exists: z.boolean(),
        sectionCount: z.number().int().nonnegative(),
        visibleSectionCount: z.number().int().nonnegative(),
        customSectionCount: z.number().int().nonnegative(),
      })
      .strict(),
    evidenceCount: z.number().int().nonnegative(),
    sourceCount: z.number().int().nonnegative(),
  })
  .strict();

export const ProjectDocumentDataSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_DOCUMENT_DATA_SCHEMA_VERSION),
    project: ProjectMetadataSchema,
    brief: BriefDataSchema.nullable(),
    requirements: z.array(RequirementRecordSchema),
    clarifications: z.array(ClarificationRecordSchema),
    checklist: z.array(ChecklistRecordSchema),
    evidence: z.array(EvidenceRecordSchema),
    sources: z.array(SourceRecordSchema),
    statistics: ProjectStatisticsSchema,
  })
  .strict();

export type EvidenceLocation = z.infer<typeof EvidenceLocationSchema>;
export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;
export type ProjectMetadata = z.infer<typeof ProjectMetadataSchema>;
export type RequirementRecord = z.infer<typeof RequirementRecordSchema>;
export type BriefSectionRecord = z.infer<typeof BriefSectionRecordSchema>;
export type BriefData = z.infer<typeof BriefDataSchema>;
export type ClarificationRecord = z.infer<typeof ClarificationRecordSchema>;
export type ChecklistRecord = z.infer<typeof ChecklistRecordSchema>;
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;
export type SourceRecord = z.infer<typeof SourceRecordSchema>;
export type ProjectStatistics = z.infer<typeof ProjectStatisticsSchema>;
export type ProjectDocumentData = z.infer<typeof ProjectDocumentDataSchema>;

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toNullableInt(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.trunc(val);
  }
  return null;
}

function parseLocation(loc: Record<string, unknown> | undefined): EvidenceLocation {
  if (!loc) {
    return { pageNumber: null, paragraphIndex: null, lineStart: null, lineEnd: null };
  }
  return {
    pageNumber: toNullableInt(loc.page_number ?? loc.page),
    paragraphIndex: toNullableInt(loc.paragraph_index ?? loc.paragraph),
    lineStart: toNullableInt(loc.line_start ?? loc.line),
    lineEnd: toNullableInt(loc.line_end ?? loc.line),
  };
}

function normalizePriority(val: unknown): "high" | "medium" | "low" {
  if (val === "high" || val === "medium" || val === "low") return val;
  return "medium";
}

function normalizeClassification(
  val: unknown
): "confirmed" | "unclear" | "missing" | "conflicting" {
  if (
    val === "confirmed" ||
    val === "unclear" ||
    val === "missing" ||
    val === "conflicting"
  ) {
    return val;
  }
  return "unclear";
}

export class ProjectDocumentDataService {
  static async getProjectDocumentData(
    projectId: string,
    ownerId: string
  ): Promise<ProjectDocumentData | "forbidden" | null> {
    const db = getDb();

    const projectRow = (await db
      .prepare(
        `SELECT id, owner_id, name, client_name, category, description, status_label, created_at, updated_at
         FROM projects
         WHERE id = ?`
      )
      .get(projectId)) as
      | {
          id: string;
          owner_id: string;
          name: string;
          client_name: string | null;
          category: string | null;
          description: string | null;
          status_label: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!projectRow) return null;
    if (projectRow.owner_id !== ownerId) return "forbidden";

    const project: ProjectMetadata = {
      id: projectRow.id,
      name: projectRow.name,
      clientName: projectRow.client_name ?? null,
      category: projectRow.category ?? null,
      description: projectRow.description ?? null,
      statusLabel: projectRow.status_label,
      createdAt: projectRow.created_at,
      updatedAt: projectRow.updated_at,
    };

    const sourceRows = (await db
      .prepare(
        `SELECT id, source_label, source_type, original_filename, mime_type, processing_status, uploaded_at
         FROM source_documents
         WHERE project_id = ?
         ORDER BY uploaded_at ASC`
      )
      .all(projectId)) as Array<{
      id: string;
      source_label: string;
      source_type: string;
      original_filename: string | null;
      mime_type: string;
      processing_status: string;
      uploaded_at: string;
    }>;

    const sourceById = new Map<
      string,
      { title: string; sourceType: string }
    >();
    const sources: SourceRecord[] = sourceRows.map((s) => {
      sourceById.set(s.id, { title: s.source_label, sourceType: s.source_type });
      return {
        id: s.id,
        title: s.source_label,
        sourceType: s.source_type,
        originalFilename: s.original_filename ?? null,
        mimeType: s.mime_type,
        processingStatus: s.processing_status,
        uploadedAt: s.uploaded_at,
      };
    });

    const latestAnalysis = (await db
      .prepare(
        `SELECT id
         FROM analyses
         WHERE project_id = ?
         ORDER BY version_number DESC, created_at DESC
         LIMIT 1`
      )
      .get(projectId)) as { id: string } | undefined;

    const reqRows = latestAnalysis
      ? ((await db
          .prepare(
            `SELECT id, req_code, title, description, category, status, priority,
                    evidence_json, clarification_needed, clarification_question,
                    user_approved, manually_edited, reviewed, rejected,
                    created_at, updated_at
             FROM requirements
             WHERE analysis_id = ?
             ORDER BY req_code ASC, created_at ASC`
          )
          .all(latestAnalysis.id)) as Array<{
          id: string;
          req_code: string;
          title: string;
          description: string;
          category: string;
          status: string;
          priority: string;
          evidence_json: string;
          clarification_needed: number;
          clarification_question: string | null;
          user_approved: number;
          manually_edited: number;
          reviewed: number;
          rejected: number;
          created_at: string;
          updated_at: string;
        }>)
      : [];

    const evidenceMap = new Map<
      string,
      {
        id: string;
        sourceId: string;
        originalQuotation: string;
        sourceTitle: string;
        sourceType: string;
        location: EvidenceLocation;
        associatedRequirementIds: Set<string>;
        associatedReqCodes: Set<string>;
      }
    >();

    // Seed from evidence_units table first
    const unitRows = (await db
      .prepare(
        `SELECT id, source_id, exact_quote, location_metadata
         FROM evidence_units
         WHERE project_id = ?
         ORDER BY created_at ASC`
      )
      .all(projectId)) as Array<{
      id: string;
      source_id: string;
      exact_quote: string;
      location_metadata: string;
    }>;

    for (const u of unitRows) {
      const srcMeta = sourceById.get(u.source_id);
      const locObj = safeJsonParse<Record<string, unknown>>(
        u.location_metadata,
        {}
      );
      evidenceMap.set(u.id, {
        id: u.id,
        sourceId: u.source_id,
        originalQuotation: u.exact_quote,
        sourceTitle: srcMeta?.title || u.source_id,
        sourceType: srcMeta?.sourceType || "unknown",
        location: parseLocation(locObj),
        associatedRequirementIds: new Set<string>(),
        associatedReqCodes: new Set<string>(),
      });
    }

    const mapRawEvidenceList = (
      rawJson: string,
      reqContext?: { id: string; reqCode: string }
    ): EvidenceReference[] => {
      const arr = safeJsonParse<
        Array<{
          evidence_id?: string;
          source_id?: string;
          source_label?: string;
          exact_quote?: string;
          location?: Record<string, unknown>;
        }>
      >(rawJson, []);

      return arr
        .filter((e) => e && (e.evidence_id || e.exact_quote))
        .map((e) => {
          const evId = e.evidence_id || `ev_${e.source_id || "unknown"}`;
          const srcId = e.source_id || "";
          const srcMeta = sourceById.get(srcId);
          const existing = evidenceMap.get(evId);
          const loc = existing?.location ?? parseLocation(e.location);
          const title =
            existing?.sourceTitle || e.source_label || srcMeta?.title || srcId || "Source";
          const sType = existing?.sourceType || srcMeta?.sourceType || "unknown";
          const quote = existing?.originalQuotation || e.exact_quote || "";

          if (!existing) {
            evidenceMap.set(evId, {
              id: evId,
              sourceId: srcId,
              originalQuotation: quote,
              sourceTitle: title,
              sourceType: sType,
              location: loc,
              associatedRequirementIds: new Set<string>(),
              associatedReqCodes: new Set<string>(),
            });
          }

          if (reqContext) {
            const target = evidenceMap.get(evId)!;
            target.associatedRequirementIds.add(reqContext.id);
            target.associatedReqCodes.add(reqContext.reqCode);
          }

          return {
            evidenceId: evId,
            sourceId: srcId,
            sourceTitle: title,
            sourceType: sType,
            exactQuote: quote,
            location: loc,
          };
        });
    };

    const requirements: RequirementRecord[] = reqRows.map((r) => {
      const evidenceReferences = mapRawEvidenceList(r.evidence_json, {
        id: r.id,
        reqCode: r.req_code,
      });
      return {
        id: r.id,
        reqCode: r.req_code,
        title: r.title,
        description: r.description,
        category: r.category,
        classification: normalizeClassification(r.status),
        priority: normalizePriority(r.priority),
        reviewStatus: {
          approved: Boolean(r.user_approved),
          reviewed: Boolean(r.reviewed),
          rejected: Boolean(r.rejected),
          manuallyEdited: Boolean(r.manually_edited),
        },
        clarificationNeeded: Boolean(r.clarification_needed),
        clarificationQuestion: r.clarification_question ?? null,
        evidenceReferences,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    const clarRows = latestAnalysis
      ? ((await db
          .prepare(
            `SELECT id, requirement_id, req_code, title, req_status, priority,
                    reason_for_asking, rationale, question, user_edited_question,
                    client_reply, status, workflow_status, freelancer_review_status,
                    source_quote, created_at, updated_at
             FROM clarifications
             WHERE analysis_id = ?
             ORDER BY created_at ASC`
          )
          .all(latestAnalysis.id)) as Array<{
          id: string;
          requirement_id: string | null;
          req_code: string | null;
          title: string;
          req_status: string;
          priority: string;
          reason_for_asking: string | null;
          rationale: string | null;
          question: string;
          user_edited_question: string | null;
          client_reply: string | null;
          status: string;
          workflow_status: string | null;
          freelancer_review_status: string | null;
          source_quote: string | null;
          created_at: string;
          updated_at: string;
        }>)
      : [];

    const reqEvidenceLookup = new Map(
      requirements.map((r) => [r.id, r.evidenceReferences] as const)
    );

    const clarifications: ClarificationRecord[] = clarRows.map((c) => {
      const supporting =
        (c.requirement_id && reqEvidenceLookup.get(c.requirement_id)) || [];
      return {
        id: c.id,
        requirementId: c.requirement_id ?? null,
        reqCode: c.req_code ?? null,
        title: c.title,
        classification: c.req_status,
        priority: normalizePriority(c.priority),
        reason: c.reason_for_asking ?? c.rationale ?? null,
        question:
          c.user_edited_question && c.user_edited_question.trim()
            ? c.user_edited_question
            : c.question,
        clientResponse: c.client_reply ?? null,
        resolutionStatus: {
          status: c.status,
          workflowStatus: c.workflow_status || c.status,
          freelancerReviewStatus: c.freelancer_review_status || "not_reviewed",
        },
        supportingEvidence: supporting,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      };
    });

    const briefRow = (await db
      .prepare(
        `SELECT id, analysis_id, executive_summary, sections_json, current_version_number, created_at, updated_at
         FROM brief_drafts
         WHERE project_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(projectId)) as
      | {
          id: string;
          analysis_id: string;
          executive_summary: string;
          sections_json: string;
          current_version_number: number;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    let brief: BriefData | null = null;
    if (briefRow) {
      const rawSections = safeJsonParse<
        Array<{
          section_id?: string;
          key?: string;
          heading?: string;
          content?: string;
          requirement_refs?: string[];
          evidence_refs?: Array<{
            evidence_id?: string;
            source_id?: string;
            source_label?: string;
            exact_quote?: string;
            location?: Record<string, unknown>;
          }>;
          editable?: boolean;
          visible?: boolean;
          is_custom?: boolean;
          manually_edited?: boolean;
          evidence_warning?: string | null;
          status_tag?: string | null;
          blocks?: unknown[];
          last_modified?: string;
        }>
      >(briefRow.sections_json, []);

      const sections: BriefSectionRecord[] = rawSections.map((sec, idx) => ({
        sectionId: String(sec.section_id || `sec_${idx}`),
        key: String(sec.key || sec.section_id || `sec_${idx}`),
        heading: String(sec.heading || "Untitled Section"),
        content: String(sec.content || ""),
        visible: sec.visible === undefined ? true : Boolean(sec.visible),
        editable: sec.editable === undefined ? true : Boolean(sec.editable),
        isCustom: Boolean(sec.is_custom),
        manuallyEdited: Boolean(sec.manually_edited),
        statusTag: sec.status_tag ?? null,
        requirementRefs: Array.isArray(sec.requirement_refs)
          ? sec.requirement_refs.map(String)
          : [],
        evidenceReferences: mapRawEvidenceList(
          JSON.stringify(sec.evidence_refs || [])
        ),
        evidenceWarning: sec.evidence_warning ?? null,
        blocks: Array.isArray(sec.blocks)
          ? sec.blocks
              .map((b) => ContentBlockSchema.safeParse(b))
              .filter((r): r is { success: true; data: ContentBlock } => r.success)
              .map((r) => r.data)
          : [],
        orderIndex: idx,
        lastModified: String(sec.last_modified || briefRow.updated_at),
      }));

      brief = {
        id: briefRow.id,
        analysisId: briefRow.analysis_id,
        executiveSummary: briefRow.executive_summary,
        currentVersionNumber: Number(briefRow.current_version_number || 1),
        sections,
        createdAt: briefRow.created_at,
        updatedAt: briefRow.updated_at,
      };
    }

    const checklistRows = (await db
      .prepare(
        `SELECT id, description, category, priority, related_requirement_id,
                related_req_code, evidence_refs_json, completed, is_custom,
                created_at, updated_at
         FROM brief_checklist_items
         WHERE project_id = ?
         ORDER BY is_custom ASC, created_at ASC`
      )
      .all(projectId)) as Array<{
      id: string;
      description: string;
      category: string;
      priority: string;
      related_requirement_id: string | null;
      related_req_code: string | null;
      evidence_refs_json: string;
      completed: number;
      is_custom: number;
      created_at: string;
      updated_at: string;
    }>;

    const checklist: ChecklistRecord[] = checklistRows.map((c) => ({
      id: c.id,
      description: c.description,
      itemType: c.category,
      priority: normalizePriority(c.priority),
      associatedRequirementId: c.related_requirement_id ?? null,
      associatedReqCode: c.related_req_code ?? null,
      completed: Boolean(c.completed),
      isCustom: Boolean(c.is_custom),
      evidenceReferences: mapRawEvidenceList(c.evidence_refs_json),
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));

    const evidence: EvidenceRecord[] = Array.from(evidenceMap.values()).map(
      (ev) => ({
        id: ev.id,
        sourceId: ev.sourceId,
        originalQuotation: ev.originalQuotation,
        sourceTitle: ev.sourceTitle,
        sourceType: ev.sourceType,
        location: ev.location,
        associatedRequirementIds: Array.from(ev.associatedRequirementIds),
        associatedReqCodes: Array.from(ev.associatedReqCodes),
      })
    );

    if (brief) {
      const validReqCodes = new Set(requirements.map((r) => r.reqCode));
      const validReqIds = new Set(requirements.map((r) => r.id));
      const validClarIds = new Set(clarifications.map((c) => c.id));
      const validEvIds = new Set(evidence.map((e) => e.id));
      const validChkIds = new Set(checklist.map((c) => c.id));

      for (const sec of brief.sections) {
        if (sec.blocks.length > 0 && !sec.manuallyEdited) {
          sec.blocks = sec.blocks.filter((b) => {
            if (b.type === "requirement_ref") {
              return (
                validReqCodes.has(b.requirementRef) ||
                validReqIds.has(b.requirementRef)
              );
            }
            if (b.type === "clarification_ref") {
              return validClarIds.has(b.clarificationRef);
            }
            if (b.type === "evidence_ref") {
              return validEvIds.has(b.evidenceRef);
            }
            if (b.type === "checklist_ref") {
              return validChkIds.has(b.checklistRef);
            }
            return true;
          });
        } else {
          // Historical or manually edited section: preserve exact prose & lists deterministically,
          // resolving authoritative [REQ-XX] references only when not manually edited.
          sec.blocks = parseLegacyContentToBlocks(
            sec.sectionId,
            sec.content,
            sec.manuallyEdited ? undefined : { validReqCodes }
          );
        }
      }
    }

    const activeReqs = requirements.filter((r) => !r.reviewStatus.rejected);
    const completedChecklistCount = checklist.filter((c) => c.completed).length;

    const statistics: ProjectStatistics = {
      requirements: {
        total: activeReqs.length,
        confirmed: activeReqs.filter((r) => r.classification === "confirmed").length,
        unclear: activeReqs.filter((r) => r.classification === "unclear").length,
        missing: activeReqs.filter((r) => r.classification === "missing").length,
        conflicting: activeReqs.filter((r) => r.classification === "conflicting").length,
        approved: activeReqs.filter((r) => r.reviewStatus.approved).length,
        reviewed: activeReqs.filter((r) => r.reviewStatus.reviewed).length,
      },
      clarifications: {
        total: clarifications.length,
        open: clarifications.filter((c) => c.resolutionStatus.status !== "resolved")
          .length,
        resolved: clarifications.filter(
          (c) => c.resolutionStatus.status === "resolved"
        ).length,
        withClientResponse: clarifications.filter(
          (c) => Boolean(c.clientResponse && c.clientResponse.trim())
        ).length,
      },
      checklist: {
        total: checklist.length,
        completed: completedChecklistCount,
        pending: checklist.length - completedChecklistCount,
        custom: checklist.filter((c) => c.isCustom).length,
        completionRatePercent:
          checklist.length > 0
            ? Math.round((completedChecklistCount / checklist.length) * 100)
            : 0,
      },
      brief: {
        exists: Boolean(brief),
        sectionCount: brief ? brief.sections.length : 0,
        visibleSectionCount: brief
          ? brief.sections.filter((s) => s.visible).length
          : 0,
        customSectionCount: brief
          ? brief.sections.filter((s) => s.isCustom).length
          : 0,
      },
      evidenceCount: evidence.length,
      sourceCount: sources.length,
    };

    return ProjectDocumentDataSchema.parse({
      schemaVersion: PROJECT_DOCUMENT_DATA_SCHEMA_VERSION,
      project,
      brief,
      requirements,
      clarifications,
      checklist,
      evidence,
      sources,
      statistics,
    });
  }
}
