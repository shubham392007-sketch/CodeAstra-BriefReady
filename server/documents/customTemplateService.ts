import crypto from "node:crypto";
import { z } from "zod";
import { getDb } from "../db.js";
import type { ProjectDocumentData } from "../services/projectDocumentDataService.js";
import { isVisualDesignCreationSupported } from "./visualDocumentService.js";
import type { DocumentArrangement } from "./visualTemplateDataAdapter.js";
import { mergeCustomization } from "./visualTemplateRenderer.js";
import {
  getVisualDesignById,
  type DesignCustomizationValues,
} from "./visualTemplatesRegistry.js";

export const CUSTOM_TEMPLATE_SCHEMA_VERSION = "1.0.0" as const;

export const SemanticInformationSelectorSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["section_key", "record_group", "custom_sections"]),
  label: z.string().min(1),
  included: z.boolean(),
  matchKeys: z.array(z.string()).optional(),
  classificationFilter: z.array(z.string()).optional(),
  categoryFilter: z.array(z.string()).optional(),
});

export type SemanticInformationSelector = z.infer<
  typeof SemanticInformationSelectorSchema
>;

export const TemplateLayoutConfigurationSchema = z.object({
  coverVariant: z.string().optional(),
  tocVariant: z.string().optional(),
  includeRequirements: z.boolean().default(true),
  includeClarifications: z.boolean().default(true),
  includeChecklist: z.boolean().default(true),
  includeEvidence: z.boolean().default(true),
  includeStatistics: z.boolean().default(true),
  includeCustomSections: z.boolean().default(true),
});

export type TemplateLayoutConfiguration = z.infer<
  typeof TemplateLayoutConfigurationSchema
>;

export interface CustomVisualTemplate {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  schemaVersion: string;
  baseDesign: {
    id: string;
    version: string;
    name?: string;
    sourceFormat?: string;
  };
  informationSelectors: SemanticInformationSelector[];
  sectionOrder: string[];
  appearance: DesignCustomizationValues;
  layoutConfiguration: TemplateLayoutConfiguration;
  reusableAssetRefs: string[];
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_SEMANTIC_SELECTORS: SemanticInformationSelector[] = [
  {
    id: "overview",
    kind: "section_key",
    label: "Project Overview",
    included: true,
    matchKeys: ["overview", "project_overview", "introduction", "intro"],
  },
  {
    id: "executive_summary",
    kind: "section_key",
    label: "Executive Summary",
    included: true,
    matchKeys: ["executive_summary", "summary"],
  },
  {
    id: "goals",
    kind: "section_key",
    label: "Goals & Objectives",
    included: true,
    matchKeys: ["goals", "objectives", "vision"],
  },
  {
    id: "scope",
    kind: "section_key",
    label: "Scope & Deliverables",
    included: true,
    matchKeys: ["scope", "deliverables", "features", "functional"],
  },
  {
    id: "confirmed_requirements",
    kind: "record_group",
    label: "Confirmed Requirements",
    included: true,
    classificationFilter: ["confirmed"],
    matchKeys: ["requirements", "confirmed_requirements"],
  },
  {
    id: "unclear_requirements",
    kind: "record_group",
    label: "Unclear Requirements",
    included: true,
    classificationFilter: ["unclear"],
    matchKeys: ["unclear", "ambiguous"],
  },
  {
    id: "missing_requirements",
    kind: "record_group",
    label: "Missing Requirements",
    included: true,
    classificationFilter: ["missing"],
    matchKeys: ["missing", "gaps"],
  },
  {
    id: "design_requirements",
    kind: "section_key",
    label: "Design & Content Requirements",
    included: true,
    categoryFilter: ["design", "content", "ui", "ux", "brand"],
    matchKeys: ["design", "content", "ui", "ux", "branding"],
  },
  {
    id: "technical_requirements",
    kind: "section_key",
    label: "Technical Requirements",
    included: true,
    categoryFilter: ["technical", "architecture", "security", "api", "infra"],
    matchKeys: ["technical", "architecture", "non_functional", "security"],
  },
  {
    id: "timeline",
    kind: "section_key",
    label: "Timeline & Milestones",
    included: true,
    matchKeys: ["timeline", "milestones", "schedule", "roadmap"],
  },
  {
    id: "responsibilities",
    kind: "section_key",
    label: "Responsibilities",
    included: true,
    matchKeys: ["responsibilities", "roles", "team", "stakeholders"],
  },
  {
    id: "clarifications",
    kind: "record_group",
    label: "Clarifications",
    included: true,
    matchKeys: ["clarifications", "questions"],
  },
  {
    id: "evidence",
    kind: "record_group",
    label: "Evidence Citations",
    included: true,
    matchKeys: ["evidence", "sources"],
  },
  {
    id: "checklist",
    kind: "record_group",
    label: "Actionable Checklist",
    included: true,
    matchKeys: ["checklist", "action_items", "next_steps"],
  },
  {
    id: "statistics",
    kind: "record_group",
    label: "Project Statistics",
    included: true,
  },
  {
    id: "custom_sections",
    kind: "custom_sections",
    label: "Custom Project Sections",
    included: true,
  },
];

export function getDefaultSelectors(): SemanticInformationSelector[] {
  return DEFAULT_SEMANTIC_SELECTORS.map((s) => ({
    ...s,
    ...(s.matchKeys ? { matchKeys: [...s.matchKeys] } : {}),
    ...(s.classificationFilter
      ? { classificationFilter: [...s.classificationFilter] }
      : {}),
    ...(s.categoryFilter ? { categoryFilter: [...s.categoryFilter] } : {}),
  }));
}

interface CustomTemplateRow {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  schema_version: string;
  base_design_id: string;
  base_design_version: string;
  template_json: string;
  created_at: string;
  updated_at: string;
}

function rowToTemplate(row: CustomTemplateRow): CustomVisualTemplate {
  return JSON.parse(row.template_json) as CustomVisualTemplate;
}

export async function listCustomTemplates(ownerId: string): Promise<CustomVisualTemplate[]> {
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT * FROM custom_visual_templates WHERE owner_id = ? ORDER BY updated_at DESC`
    )
    .all(ownerId)) as unknown as CustomTemplateRow[];
  return rows.map(rowToTemplate);
}

export async function getAuthorizedCustomTemplate(
  templateId: string,
  ownerId: string
): Promise<CustomVisualTemplate | "forbidden" | null> {
  const db = getDb();
  const row = (await db
    .prepare(`SELECT * FROM custom_visual_templates WHERE id = ? LIMIT 1`)
    .get(templateId)) as CustomTemplateRow | undefined;
  if (!row) return null;
  if (row.owner_id !== ownerId) return "forbidden";
  return rowToTemplate(row);
}

export async function createCustomTemplate(
  ownerId: string,
  input: {
    name: string;
    description?: string;
    baseDesignId: string;
    informationSelectors?: SemanticInformationSelector[];
    sectionOrder?: string[];
    appearance?: Partial<DesignCustomizationValues>;
    layoutConfiguration?: Partial<TemplateLayoutConfiguration>;
    reusableAssetRefs?: string[];
  }
): Promise<{ status: "ok"; template: CustomVisualTemplate } | { status: "invalid_design"; error: string }> {
  const design = getVisualDesignById(input.baseDesignId);
  if (!design || !isVisualDesignCreationSupported(design.id)) {
    return {
      status: "invalid_design",
      error: `Base design "${input.baseDesignId}" is not supported for custom templates.`,
    };
  }

  const now = new Date().toISOString();
  const id = `ctpl_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const selectors =
    input.informationSelectors && input.informationSelectors.length > 0
      ? input.informationSelectors
      : getDefaultSelectors();

  const selectorIds = selectors.map((s) => s.id);
  const orderSet = new Set(selectorIds);
  const sectionOrder = (input.sectionOrder ?? selectorIds).filter((sid) =>
    orderSet.has(sid)
  );
  for (const sid of selectorIds) {
    if (!sectionOrder.includes(sid)) sectionOrder.push(sid);
  }

  const selMap = new Map(selectors.map((s) => [s.id, s]));
  const layoutConfig: TemplateLayoutConfiguration = {
    coverVariant: input.layoutConfiguration?.coverVariant,
    tocVariant: input.layoutConfiguration?.tocVariant,
    includeRequirements:
      input.layoutConfiguration?.includeRequirements ??
      Boolean(
        selMap.get("confirmed_requirements")?.included ||
          selMap.get("unclear_requirements")?.included ||
          selMap.get("missing_requirements")?.included ||
          selMap.get("design_requirements")?.included ||
          selMap.get("technical_requirements")?.included
      ),
    includeClarifications:
      input.layoutConfiguration?.includeClarifications ??
      Boolean(selMap.get("clarifications")?.included ?? true),
    includeChecklist:
      input.layoutConfiguration?.includeChecklist ??
      Boolean(selMap.get("checklist")?.included ?? true),
    includeEvidence:
      input.layoutConfiguration?.includeEvidence ??
      Boolean(selMap.get("evidence")?.included ?? true),
    includeStatistics:
      input.layoutConfiguration?.includeStatistics ??
      Boolean(selMap.get("statistics")?.included ?? true),
    includeCustomSections:
      input.layoutConfiguration?.includeCustomSections ??
      Boolean(selMap.get("custom_sections")?.included ?? true),
  };

  const mergedAppearance = mergeCustomization(design, input.appearance);

  const template: CustomVisualTemplate = {
    id,
    ownerId,
    name: input.name.trim(),
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    schemaVersion: CUSTOM_TEMPLATE_SCHEMA_VERSION,
    baseDesign: {
      id: design.id,
      version: design.version,
      name: design.name,
      sourceFormat: (design as { sourceFormat?: string }).sourceFormat ?? "visual_design",
    },
    informationSelectors: selectors,
    sectionOrder,
    appearance: mergedAppearance,
    layoutConfiguration: layoutConfig,
    reusableAssetRefs: Array.isArray(input.reusableAssetRefs)
      ? input.reusableAssetRefs.filter((r) => typeof r === "string")
      : [],
    createdAt: now,
    updatedAt: now,
  };

  const db = getDb();
  await db.prepare(
    `INSERT INTO custom_visual_templates
     (id, owner_id, name, description, schema_version, base_design_id, base_design_version, template_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    template.id,
    ownerId,
    template.name,
    template.description ?? null,
    template.schemaVersion,
    design.id,
    design.version,
    JSON.stringify(template),
    now,
    now
  );

  return { status: "ok", template };
}

export async function updateCustomTemplate(
  templateId: string,
  ownerId: string,
  patch: {
    name?: string;
    description?: string;
    informationSelectors?: SemanticInformationSelector[];
    sectionOrder?: string[];
    appearance?: Partial<DesignCustomizationValues>;
    layoutConfiguration?: Partial<TemplateLayoutConfiguration>;
  }
): Promise<CustomVisualTemplate | "forbidden" | null> {
  const existing = await getAuthorizedCustomTemplate(templateId, ownerId);
  if (!existing || existing === "forbidden") return existing;

  const design = getVisualDesignById(existing.baseDesign.id);
  const now = new Date().toISOString();
  const nextSelectors =
    patch.informationSelectors && patch.informationSelectors.length > 0
      ? patch.informationSelectors
      : existing.informationSelectors;
  const nextOrder =
    patch.sectionOrder && patch.sectionOrder.length > 0
      ? patch.sectionOrder
      : existing.sectionOrder;
  const nextAppearance = design
    ? mergeCustomization(design, { ...existing.appearance, ...patch.appearance })
    : { ...existing.appearance, ...patch.appearance };
  const nextLayout: TemplateLayoutConfiguration = {
    ...existing.layoutConfiguration,
    ...patch.layoutConfiguration,
  };

  const updated: CustomVisualTemplate = {
    ...existing,
    name: patch.name?.trim() ? patch.name.trim() : existing.name,
    description:
      patch.description !== undefined
        ? patch.description.trim() || undefined
        : existing.description,
    informationSelectors: nextSelectors,
    sectionOrder: nextOrder,
    appearance: nextAppearance,
    layoutConfiguration: nextLayout,
    updatedAt: now,
  };

  const db = getDb();
  await db.prepare(
    `UPDATE custom_visual_templates
     SET name = ?, description = ?, template_json = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`
  ).run(
    updated.name,
    updated.description ?? null,
    JSON.stringify(updated),
    now,
    templateId,
    ownerId
  );

  return updated;
}

export async function duplicateCustomTemplate(
  templateId: string,
  ownerId: string
): Promise<CustomVisualTemplate | "forbidden" | null> {
  const existing = await getAuthorizedCustomTemplate(templateId, ownerId);
  if (!existing || existing === "forbidden") return existing;

  const now = new Date().toISOString();
  const newId = `ctpl_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const cloned: CustomVisualTemplate = {
    ...existing,
    id: newId,
    name: `${existing.name} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };

  const db = getDb();
  await db.prepare(
    `INSERT INTO custom_visual_templates
     (id, owner_id, name, description, schema_version, base_design_id, base_design_version, template_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cloned.id,
    ownerId,
    cloned.name,
    cloned.description ?? null,
    cloned.schemaVersion,
    cloned.baseDesign.id,
    cloned.baseDesign.version,
    JSON.stringify(cloned),
    now,
    now
  );

  return cloned;
}

export async function deleteCustomTemplate(
  templateId: string,
  ownerId: string
): Promise<"deleted" | "forbidden" | "not_found"> {
  const existing = await getAuthorizedCustomTemplate(templateId, ownerId);
  if (!existing) return "not_found";
  if (existing === "forbidden") return "forbidden";
  const db = getDb();
  await db.prepare(
    `DELETE FROM custom_visual_templates WHERE id = ? AND owner_id = ?`
  ).run(templateId, ownerId);
  return "deleted";
}

/**
 * Resolves a project-independent CustomVisualTemplate onto an authorized project's
 * ProjectDocumentData, returning a concrete DocumentArrangement and missing-data warnings.
 */
export function resolveCustomTemplateToArrangement(
  template: CustomVisualTemplate,
  data: ProjectDocumentData
): { arrangement: DocumentArrangement; warnings: string[] } {
  const projectSections = [...(data.brief?.sections ?? [])].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  const selectorById = new Map(
    template.informationSelectors.map((s) => [s.id, s])
  );

  const selectedSectionIds: string[] = [];
  const sectionOrder: string[] = [];
  const seenSecIds = new Set<string>();
  const warnings: string[] = [];

  const matchesSection = (
    sec: { key: string; heading: string; isCustom?: boolean },
    sel: SemanticInformationSelector
  ): boolean => {
    if (sel.kind === "custom_sections") {
      return Boolean(sec.isCustom);
    }
    const keyLower = (sec.key || "").toLowerCase();
    const headLower = (sec.heading || "").toLowerCase();
    for (const mk of sel.matchKeys ?? []) {
      const m = mk.toLowerCase();
      if (keyLower.includes(m) || headLower.includes(m)) {
        return true;
      }
    }
    return false;
  };

  for (const selId of template.sectionOrder) {
    const sel = selectorById.get(selId);
    if (!sel) continue;

    if (sel.kind === "section_key" || sel.kind === "custom_sections") {
      const matched = projectSections.filter(
        (s) => !seenSecIds.has(s.sectionId) && matchesSection(s, sel)
      );
      if (matched.length === 0 && sel.included && sel.kind === "section_key") {
        // Only warn for standard sections if the project has a brief but lacks that section
        if (projectSections.length > 0) {
          warnings.push(
            `Section "${sel.label}" is not present in "${data.project.name}" and was omitted.`
          );
        }
      }
      for (const sec of matched) {
        seenSecIds.add(sec.sectionId);
        sectionOrder.push(sec.sectionId);
        if (sel.included) {
          selectedSectionIds.push(sec.sectionId);
        }
      }
    }
  }

  // Append any remaining project sections (e.g. custom sections if custom_sections selector is included)
  const customSelectorIncluded =
    selectorById.get("custom_sections")?.included ??
    template.layoutConfiguration.includeCustomSections;
  for (const sec of projectSections) {
    if (!seenSecIds.has(sec.sectionId)) {
      seenSecIds.add(sec.sectionId);
      sectionOrder.push(sec.sectionId);
      if (sec.isCustom && customSelectorIncluded) {
        selectedSectionIds.push(sec.sectionId);
      }
    }
  }

  const reqSelectorsIncluded = template.informationSelectors.some(
    (s) =>
      s.included &&
      (s.id.includes("requirements") || s.classificationFilter?.length)
  );
  const includeRequirements =
    template.layoutConfiguration.includeRequirements && reqSelectorsIncluded;
  const includeClarifications =
    (selectorById.get("clarifications")?.included ?? true) &&
    template.layoutConfiguration.includeClarifications;
  const includeChecklist =
    (selectorById.get("checklist")?.included ?? true) &&
    template.layoutConfiguration.includeChecklist;
  const includeEvidence =
    (selectorById.get("evidence")?.included ?? true) &&
    template.layoutConfiguration.includeEvidence;
  const includeStatistics =
    (selectorById.get("statistics")?.included ?? true) &&
    template.layoutConfiguration.includeStatistics;

  if (includeRequirements && data.requirements.length === 0) {
    warnings.push(`No requirements exist in "${data.project.name}".`);
  }
  if (includeClarifications && data.clarifications.length === 0) {
    warnings.push(`No clarifications exist in "${data.project.name}".`);
  }
  if (includeEvidence && data.evidence.length === 0) {
    warnings.push(`No evidence quotations exist in "${data.project.name}".`);
  }

  return {
    arrangement: {
      projectId: data.project.id,
      selectedSectionIds,
      sectionOrder,
      includeRequirements,
      includeClarifications,
      includeChecklist,
      includeEvidence,
      includeStatistics,
      coverVariant: template.layoutConfiguration.coverVariant,
      tocVariant: template.layoutConfiguration.tocVariant,
    },
    warnings,
  };
}

/**
 * Converts a project-specific DocumentArrangement + ProjectDocumentData into
 * project-independent SemanticInformationSelector[] and sectionOrder.
 */
export function extractSelectorsFromProjectArrangement(
  arrangement: DocumentArrangement,
  data: ProjectDocumentData
): {
  informationSelectors: SemanticInformationSelector[];
  sectionOrder: string[];
  layoutConfiguration: TemplateLayoutConfiguration;
} {
  const baseSelectors = getDefaultSelectors();
  const secById = new Map(
    (data.brief?.sections ?? []).map((s) => [s.sectionId, s])
  );
  const selectedSet = new Set(arrangement.selectedSectionIds);
  const resolvedOrder: string[] = [];
  const includedMap = new Map<string, boolean>();

  for (const secId of arrangement.sectionOrder) {
    const sec = secById.get(secId);
    if (!sec) continue;
    const isSel = selectedSet.has(secId);
    if (sec.isCustom) {
      if (!resolvedOrder.includes("custom_sections")) {
        resolvedOrder.push("custom_sections");
      }
      if (isSel) includedMap.set("custom_sections", true);
      continue;
    }
    const keyLower = (sec.key || "").toLowerCase();
    const headLower = (sec.heading || "").toLowerCase();
    const matchedSel = baseSelectors.find(
      (sel) =>
        sel.kind === "section_key" &&
        sel.matchKeys?.some(
          (mk) => keyLower.includes(mk) || headLower.includes(mk)
        )
    );
    if (matchedSel) {
      if (!resolvedOrder.includes(matchedSel.id)) {
        resolvedOrder.push(matchedSel.id);
      }
      includedMap.set(matchedSel.id, isSel);
    }
  }

  const finalSelectors = baseSelectors.map((sel) => {
    if (sel.id === "clarifications") {
      return { ...sel, included: arrangement.includeClarifications };
    }
    if (sel.id === "checklist") {
      return { ...sel, included: arrangement.includeChecklist };
    }
    if (sel.id === "evidence") {
      return { ...sel, included: arrangement.includeEvidence };
    }
    if (sel.id === "statistics") {
      return { ...sel, included: arrangement.includeStatistics };
    }
    if (sel.id.includes("requirements")) {
      return { ...sel, included: arrangement.includeRequirements };
    }
    if (includedMap.has(sel.id)) {
      return { ...sel, included: Boolean(includedMap.get(sel.id)) };
    }
    return sel;
  });

  for (const sel of finalSelectors) {
    if (!resolvedOrder.includes(sel.id)) {
      resolvedOrder.push(sel.id);
    }
  }

  return {
    informationSelectors: finalSelectors,
    sectionOrder: resolvedOrder,
    layoutConfiguration: {
      coverVariant: arrangement.coverVariant,
      tocVariant: arrangement.tocVariant,
      includeRequirements: arrangement.includeRequirements,
      includeClarifications: arrangement.includeClarifications,
      includeChecklist: arrangement.includeChecklist,
      includeEvidence: arrangement.includeEvidence,
      includeStatistics: arrangement.includeStatistics,
      includeCustomSections: includedMap.get("custom_sections") ?? true,
    },
  };
}
