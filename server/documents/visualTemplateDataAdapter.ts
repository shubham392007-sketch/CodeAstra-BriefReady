import crypto from "node:crypto";
import { z } from "zod";
import {
  PROJECT_DOCUMENT_DATA_SCHEMA_VERSION,
  type BriefSectionRecord,
  type ChecklistRecord,
  type ClarificationRecord,
  type EvidenceLocation,
  type EvidenceRecord,
  type ProjectDocumentData,
  type ProjectStatistics,
  type RequirementRecord,
  type SourceRecord,
} from "../services/projectDocumentDataService.js";

export const DocumentArrangementSchema = z
  .object({
    projectId: z.string().min(1),
    selectedSectionIds: z.array(z.string()),
    sectionOrder: z.array(z.string()),
    includeRequirements: z.boolean().default(true),
    includeClarifications: z.boolean().default(true),
    includeChecklist: z.boolean().default(true),
    includeEvidence: z.boolean().default(true),
    includeStatistics: z.boolean().default(true),
    showRequirementIds: z.boolean().optional(),
    includeCover: z.boolean().optional(),
    coverVariant: z.string().optional(),
    tocVariant: z.string().optional(),
  })
  .strict();

export type DocumentArrangement = z.infer<typeof DocumentArrangementSchema>;

export interface AdaptedProjectMetadata {
  id: string;
  name: string;
  clientName: string | null;
  category: string | null;
  description: string | null;
  statusLabel: string;
  createdAt: string;
  updatedAt: string;
  dateLabel: string;
}

export interface AdaptedDocumentContent {
  isSample: false;
  schemaVersion: string;
  project: AdaptedProjectMetadata;
  executiveSummary: string | null;
  sections: BriefSectionRecord[];
  requirements: RequirementRecord[];
  clarifications: ClarificationRecord[];
  checklist: ChecklistRecord[];
  evidence: EvidenceRecord[];
  sources: SourceRecord[];
  statistics: ProjectStatistics | null;
  arrangement: DocumentArrangement;
  contentHash: string;
}

function formatDateLabel(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function formatEvidenceLocationLabel(loc: EvidenceLocation): string {
  const parts: string[] = [];
  if (loc.pageNumber !== null) parts.push(`Page ${loc.pageNumber}`);
  if (loc.paragraphIndex !== null) parts.push(`Para ${loc.paragraphIndex}`);
  if (loc.lineStart !== null && loc.lineEnd !== null && loc.lineEnd !== loc.lineStart) {
    parts.push(`Lines ${loc.lineStart}–${loc.lineEnd}`);
  } else if (loc.lineStart !== null) {
    parts.push(`Line ${loc.lineStart}`);
  }
  return parts.join(", ");
}

export function buildDefaultArrangement(data: ProjectDocumentData): DocumentArrangement {
  const sortedSections = [...(data.brief?.sections ?? [])].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  return {
    projectId: data.project.id,
    selectedSectionIds: sortedSections
      .filter((s) => s.visible)
      .map((s) => s.sectionId),
    sectionOrder: sortedSections.map((s) => s.sectionId),
    includeRequirements: true,
    includeClarifications: true,
    includeChecklist: true,
    includeEvidence: true,
    includeStatistics: true,
  };
}

export function resolveArrangement(
  data: ProjectDocumentData,
  partial?: Partial<DocumentArrangement> | null
): DocumentArrangement {
  const defaults = buildDefaultArrangement(data);
  if (!partial) return defaults;

  const validSectionIds = new Set((data.brief?.sections ?? []).map((s) => s.sectionId));

  // Preserve requested sectionOrder for valid IDs, then append any newly added sections
  const seenOrder = new Set<string>();
  const resolvedOrder: string[] = [];
  for (const id of partial.sectionOrder ?? defaults.sectionOrder) {
    if (validSectionIds.has(id) && !seenOrder.has(id)) {
      seenOrder.add(id);
      resolvedOrder.push(id);
    }
  }
  for (const id of defaults.sectionOrder) {
    if (!seenOrder.has(id)) {
      seenOrder.add(id);
      resolvedOrder.push(id);
    }
  }

  const selectedSource =
    partial.selectedSectionIds !== undefined
      ? partial.selectedSectionIds
      : defaults.selectedSectionIds;
  const selectedSet = new Set(selectedSource.filter((id) => validSectionIds.has(id)));

  // Store selectedSectionIds in resolvedOrder sequence
  const resolvedSelected = resolvedOrder.filter((id) => selectedSet.has(id));

  return {
    projectId: data.project.id,
    selectedSectionIds: resolvedSelected,
    sectionOrder: resolvedOrder,
    includeRequirements:
      partial.includeRequirements ?? defaults.includeRequirements,
    includeClarifications:
      partial.includeClarifications ?? defaults.includeClarifications,
    includeChecklist: partial.includeChecklist ?? defaults.includeChecklist,
    includeEvidence: partial.includeEvidence ?? defaults.includeEvidence,
    includeStatistics: partial.includeStatistics ?? defaults.includeStatistics,
    showRequirementIds: partial.showRequirementIds,
    coverVariant: partial.coverVariant,
    tocVariant: partial.tocVariant,
  };
}

export function adaptProjectDocumentData(
  data: ProjectDocumentData,
  partialArrangement?: Partial<DocumentArrangement> | null
): AdaptedDocumentContent {
  const arrangement = resolveArrangement(data, partialArrangement);
  const selectedSet = new Set(arrangement.selectedSectionIds);
  const sectionById = new Map<string, BriefSectionRecord>();
  for (const s of data.brief?.sections ?? []) {
    sectionById.set(s.sectionId, s);
  }

  const orderedSelectedSections: BriefSectionRecord[] = [];
  for (const id of arrangement.sectionOrder) {
    if (!selectedSet.has(id)) continue;
    const sec = sectionById.get(id);
    if (sec) orderedSelectedSections.push(sec);
  }

  const requirements = arrangement.includeRequirements ? [...data.requirements] : [];
  const clarifications = arrangement.includeClarifications ? [...data.clarifications] : [];
  const checklist = arrangement.includeChecklist ? [...data.checklist] : [];
  const evidence = arrangement.includeEvidence ? [...data.evidence] : [];
  const statistics = arrangement.includeStatistics ? data.statistics : null;

  const project: AdaptedProjectMetadata = {
    id: data.project.id,
    name: data.project.name,
    clientName: data.project.clientName,
    category: data.project.category,
    description: data.project.description,
    statusLabel: data.project.statusLabel,
    createdAt: data.project.createdAt,
    updatedAt: data.project.updatedAt,
    dateLabel: formatDateLabel(data.project.updatedAt || data.project.createdAt),
  };

  const executiveSummary =
    data.brief?.executiveSummary && data.brief.executiveSummary.trim()
      ? data.brief.executiveSummary
      : null;

  const hashPayload = {
    schemaVersion: PROJECT_DOCUMENT_DATA_SCHEMA_VERSION,
    project,
    executiveSummary,
    sections: orderedSelectedSections,
    requirements,
    clarifications,
    checklist,
    evidence,
    statistics,
    arrangement,
  };

  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(hashPayload))
    .digest("hex")
    .slice(0, 24);

  return {
    isSample: false,
    schemaVersion: data.schemaVersion,
    project,
    executiveSummary,
    sections: orderedSelectedSections,
    requirements,
    clarifications,
    checklist,
    evidence,
    sources: [...data.sources],
    statistics,
    arrangement,
    contentHash,
  };
}
