import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { getDb, STORAGE_DIR, withTransaction } from "../db.js";
import { renderHtmlToPdfBuffer } from "./exportService.js";
import { renderDocumentToHtml } from "./htmlRenderer.js";
import {
  buildRealisticTemplateFixture,
  FIXTURE_VERSION,
} from "./previewFixtures.js";
import { resolveTemplateFieldsInTiptap, type AuthorizedProjectContext } from "./templateResolver.js";
import { ensureStandardTemplatesSeeded } from "./templatesRegistry.js";
import { DEFAULT_PAGE_CONFIG, getThemeConfig } from "./themes.js";
import type {
  FixedPdfFieldMapping,
  PageConfig,
  SemanticSectionDefinition,
  TemplateFieldDefinition,
  TemplateKind,
  TemplateRepresentation,
  ThemeConfig,
} from "./types.js";
import { RENDERER_VERSION, SCHEMA_VERSION } from "./types.js";

const PREVIEWS_CACHE_DIR = path.resolve(path.dirname(STORAGE_DIR), "previews");

const CORE_TEMPLATE_IDS = new Set([
  "std_01_general_project_proposal",
  "std_05_general_project_brief",
  "std_16_sow",
  "std_06_website_project_brief",
  "std_07_mobile_app_project_brief",
  "std_08_ui_ux_design_brief",
  "std_09_branding_creative_brief",
  "std_22_client_clarification_report",
  "std_19_change_request",
  "std_21_project_progress_report",
  "std_23_project_handover_document",
  "std_24_acceptance_signoff_checklist",
]);

export interface TemplateRow {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  category: string;
  kind: TemplateKind;
  representation: TemplateRepresentation;
  current_version_id: string | null;
  archived: number;
  import_warnings_json: string;
  created_at: string;
  updated_at: string;
}

export interface TemplateVersionRow {
  id: string;
  template_id: string;
  version_number: number;
  semantic_sections_json: string;
  native_template_json: string | null;
  field_definitions_json: string;
  theme_configuration_json: string;
  page_configuration_json: string;
  original_file_asset_id: string | null;
  fixed_pdf_field_mappings_json: string;
  schema_version: string;
  created_by: string;
  created_at: string;
}

export function serializeTemplateVersion(v: TemplateVersionRow) {
  return {
    id: v.id,
    templateId: v.template_id,
    versionNumber: v.version_number,
    semanticSections: JSON.parse(v.semantic_sections_json) as SemanticSectionDefinition[],
    nativeTemplateJson: v.native_template_json
      ? (JSON.parse(v.native_template_json) as Record<string, unknown>)
      : null,
    fieldDefinitions: JSON.parse(v.field_definitions_json) as TemplateFieldDefinition[],
    themeConfiguration: JSON.parse(v.theme_configuration_json) as ThemeConfig,
    pageConfiguration: JSON.parse(v.page_configuration_json) as PageConfig,
    originalFileAssetId: v.original_file_asset_id,
    fixedPdfFieldMappings: JSON.parse(
      v.fixed_pdf_field_mappings_json
    ) as FixedPdfFieldMapping[],
    schemaVersion: v.schema_version,
    createdBy: v.created_by,
    createdAt: v.created_at,
  };
}

export function serializeTemplate(t: TemplateRow, currentVersion?: TemplateVersionRow | null) {
  return {
    id: t.id,
    ownerId: t.owner_id,
    name: t.name,
    description: t.description,
    category: t.category,
    kind: t.kind,
    featured: CORE_TEMPLATE_IDS.has(t.id),
    intendedAudience:
      t.category === "Project Proposals"
        ? "Client & Stakeholders"
        : t.category === "Requirement Documents"
        ? "Engineering & Product"
        : "Freelancer & Client",
    representation: t.representation,
    currentVersionId: t.current_version_id,
    archived: Boolean(t.archived),
    importWarnings: JSON.parse(t.import_warnings_json || "[]") as string[],
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    currentVersion: currentVersion ? serializeTemplateVersion(currentVersion) : undefined,
  };
}

export async function listTemplates(filters: {
  ownerId: string;
  kind?: "standard" | "custom" | "all";
  category?: string;
  search?: string;
  includeArchived?: boolean;
}) {
  await ensureStandardTemplatesSeeded();
  const db = getDb();
  const clauses: string[] = ["(t.kind = 'standard' OR t.owner_id = ?)"];
  const params: Array<string | number> = [filters.ownerId];

  if (!filters.includeArchived) {
    clauses.push("t.archived = 0");
  }
  if (filters.kind && filters.kind !== "all") {
    clauses.push("t.kind = ?");
    params.push(filters.kind);
  }
  if (filters.category && filters.category !== "All Templates") {
    clauses.push("t.category = ?");
    params.push(filters.category);
  }
  if (filters.search && filters.search.trim()) {
    clauses.push("(LOWER(t.name) LIKE ? OR LOWER(t.description) LIKE ? OR LOWER(t.category) LIKE ?)");
    const q = `%${filters.search.trim().toLowerCase()}%`;
    params.push(q, q, q);
  }

  const rows = (await db
    .prepare(
      `SELECT t.* FROM templates t
       WHERE ${clauses.join(" AND ")}
       ORDER BY CASE WHEN t.kind = 'custom' THEN 0 ELSE 1 END, t.name ASC`
    )
    .all(...params)) as unknown as TemplateRow[];

  const verStmt = db.prepare("SELECT * FROM template_versions WHERE id = ?");
  return Promise.all(
    rows.map(async (t) => {
      const v = t.current_version_id
        ? ((await verStmt.get(t.current_version_id)) as TemplateVersionRow | undefined)
        : undefined;
      return serializeTemplate(t, v);
    })
  );
}

export async function getAuthorizedTemplate(templateId: string, ownerId: string) {
  await ensureStandardTemplatesSeeded();
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM templates WHERE id = ?")
    .get(templateId)) as TemplateRow | undefined;
  if (!row) return null;
  if (row.kind === "custom" && row.owner_id !== ownerId) {
    return "forbidden" as const;
  }
  const ver = row.current_version_id
    ? ((await db
        .prepare("SELECT * FROM template_versions WHERE id = ?")
        .get(row.current_version_id)) as TemplateVersionRow | undefined)
    : undefined;
  const versions = (await db
    .prepare(
      "SELECT * FROM template_versions WHERE template_id = ? ORDER BY version_number DESC"
    )
    .all(row.id)) as unknown as TemplateVersionRow[];

  return {
    row,
    template: serializeTemplate(row, ver),
    versions: versions.map(serializeTemplateVersion),
  };
}

export async function createCustomTemplate(input: {
  ownerId: string;
  createdBy: string;
  name: string;
  description?: string;
  category?: string;
  representation?: TemplateRepresentation;
  semanticSections?: SemanticSectionDefinition[];
  nativeTemplateJson?: Record<string, unknown> | null;
  fieldDefinitions?: TemplateFieldDefinition[];
  themeId?: string;
  pageConfiguration?: Partial<PageConfig>;
  originalFileAssetId?: string | null;
  fixedPdfFieldMappings?: FixedPdfFieldMapping[];
  importWarnings?: string[];
}) {
  await ensureStandardTemplatesSeeded();
  const db = getDb();
  const now = new Date().toISOString();
  const templateId = `tpl_${crypto.randomUUID().slice(0, 12)}`;
  const versionId = `tplv_${crypto.randomUUID().slice(0, 12)}`;
  const representation = input.representation ?? "native";

  const sections: SemanticSectionDefinition[] =
    input.semanticSections && input.semanticSections.length > 0
      ? input.semanticSections
      : [
          {
            sectionId: "overview",
            title: "Project Overview",
            description: "Summary of confirmed project scope and objectives.",
            required: true,
            defaultBlockType: "paragraph",
          },
          {
            sectionId: "open_decisions",
            title: "Open Decisions",
            description: "Unresolved or conflicting items requiring confirmation.",
            required: true,
            defaultBlockType: "bullet_list",
          },
        ];

  const nativeJson =
    representation === "native"
      ? input.nativeTemplateJson ?? {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1, blockId: "blk_1", sectionId: "header" },
              content: [{ type: "text", text: input.name }],
            },
            {
              type: "heading",
              attrs: { level: 2, blockId: "blk_2", sectionId: "overview" },
              content: [{ type: "text", text: "Project Overview" }],
            },
            {
              type: "paragraph",
              attrs: { blockId: "blk_3", sectionId: "overview" },
              content: [
                {
                  type: "dynamicField",
                  attrs: {
                    id: "f_proj_name",
                    label: "Project Name",
                    bindingKey: "project.name",
                    fieldType: "short_text",
                  },
                },
              ],
            },
          ],
        }
      : null;

  const themeCfg = getThemeConfig(input.themeId || "corporate");
  const pageCfg: PageConfig = {
    ...DEFAULT_PAGE_CONFIG,
    ...(input.pageConfiguration ?? {}),
  };

  await withTransaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO templates (
        id, owner_id, name, description, category, kind, representation,
        current_version_id, archived, import_warnings_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'custom', ?, ?, 0, ?, ?, ?)`
    ).run(
      templateId,
      input.ownerId,
      input.name.trim(),
      (input.description || "").trim(),
      input.category || "Custom Templates",
      representation,
      versionId,
      JSON.stringify(input.importWarnings ?? []),
      now,
      now
    );

    await tx.prepare(
      `INSERT INTO template_versions (
        id, template_id, version_number, semantic_sections_json,
        native_template_json, field_definitions_json, theme_configuration_json,
        page_configuration_json, original_file_asset_id, fixed_pdf_field_mappings_json,
        schema_version, created_by, created_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      versionId,
      templateId,
      JSON.stringify(sections),
      nativeJson ? JSON.stringify(nativeJson) : null,
      JSON.stringify(input.fieldDefinitions ?? []),
      JSON.stringify(themeCfg),
      JSON.stringify(pageCfg),
      input.originalFileAssetId ?? null,
      JSON.stringify(input.fixedPdfFieldMappings ?? []),
      SCHEMA_VERSION,
      input.createdBy,
      now
    );
  });

  const created = await getAuthorizedTemplate(templateId, input.ownerId);
  if (!created || created === "forbidden") {
    throw new Error("Failed to reload created template.");
  }
  return created.template;
}

export async function duplicateTemplate(input: {
  sourceTemplateId: string;
  ownerId: string;
  createdBy: string;
  newName?: string;
}) {
  const found = await getAuthorizedTemplate(input.sourceTemplateId, input.ownerId);
  if (!found || found === "forbidden") {
    return found;
  }
  const cur = found.template.currentVersion;
  if (!cur) {
    throw new Error("Template has no current version to duplicate.");
  }

  return createCustomTemplate({
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    name: input.newName?.trim() || `${found.template.name} (Copy)`,
    description: found.template.description,
    category: found.template.category,
    representation: found.template.representation,
    semanticSections: cur.semanticSections,
    nativeTemplateJson: cur.nativeTemplateJson,
    fieldDefinitions: cur.fieldDefinitions,
    themeId: cur.themeConfiguration.id,
    pageConfiguration: cur.pageConfiguration,
    originalFileAssetId: cur.originalFileAssetId,
    fixedPdfFieldMappings: cur.fixedPdfFieldMappings,
    importWarnings: found.template.importWarnings,
  });
}

export async function updateCustomTemplateMeta(input: {
  templateId: string;
  ownerId: string;
  name?: string;
  description?: string;
  category?: string;
  archived?: boolean;
}) {
  const found = await getAuthorizedTemplate(input.templateId, input.ownerId);
  if (!found) return null;
  if (found === "forbidden") return "forbidden" as const;
  if (found.row.kind === "standard") {
    return "readonly_standard" as const;
  }

  const db = getDb();
  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE templates SET
      name = ?,
      description = ?,
      category = ?,
      archived = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    input.name !== undefined ? input.name.trim() : found.row.name,
    input.description !== undefined ? input.description.trim() : found.row.description,
    input.category !== undefined ? input.category : found.row.category,
    input.archived !== undefined ? (input.archived ? 1 : 0) : found.row.archived,
    now,
    found.row.id
  );

  const updated = await getAuthorizedTemplate(found.row.id, input.ownerId);
  if (!updated || updated === "forbidden") throw new Error("Failed to reload template.");
  return updated.template;
}

export async function publishTemplateVersion(input: {
  templateId: string;
  ownerId: string;
  createdBy: string;
  semanticSections?: SemanticSectionDefinition[];
  nativeTemplateJson?: Record<string, unknown> | null;
  fieldDefinitions?: TemplateFieldDefinition[];
  themeId?: string;
  pageConfiguration?: Partial<PageConfig>;
  fixedPdfFieldMappings?: FixedPdfFieldMapping[];
}) {
  const found = await getAuthorizedTemplate(input.templateId, input.ownerId);
  if (!found) return null;
  if (found === "forbidden") return "forbidden" as const;
  if (found.row.kind === "standard") {
    return "readonly_standard" as const;
  }
  const cur = found.template.currentVersion;
  if (!cur) throw new Error("Template has no base version.");

  const db = getDb();
  const now = new Date().toISOString();
  const maxRow = (await db
    .prepare(
      "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM template_versions WHERE template_id = ?"
    )
    .get(found.row.id)) as { max_ver: number };
  const nextVer = maxRow.max_ver + 1;
  const versionId = `tplv_${crypto.randomUUID().slice(0, 12)}`;

  const themeCfg = input.themeId
    ? getThemeConfig(input.themeId)
    : cur.themeConfiguration;
  const pageCfg: PageConfig = {
    ...cur.pageConfiguration,
    ...(input.pageConfiguration ?? {}),
  };

  await withTransaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO template_versions (
        id, template_id, version_number, semantic_sections_json,
        native_template_json, field_definitions_json, theme_configuration_json,
        page_configuration_json, original_file_asset_id, fixed_pdf_field_mappings_json,
        schema_version, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      versionId,
      found.row.id,
      nextVer,
      JSON.stringify(input.semanticSections ?? cur.semanticSections),
      input.nativeTemplateJson !== undefined
        ? input.nativeTemplateJson
          ? JSON.stringify(input.nativeTemplateJson)
          : null
        : cur.nativeTemplateJson
        ? JSON.stringify(cur.nativeTemplateJson)
        : null,
      JSON.stringify(input.fieldDefinitions ?? cur.fieldDefinitions),
      JSON.stringify(themeCfg),
      JSON.stringify(pageCfg),
      cur.originalFileAssetId,
      JSON.stringify(input.fixedPdfFieldMappings ?? cur.fixedPdfFieldMappings),
      SCHEMA_VERSION,
      input.createdBy,
      now
    );

    await tx.prepare(
      "UPDATE templates SET current_version_id = ?, updated_at = ? WHERE id = ?"
    ).run(versionId, now, found.row.id);
  });

  const updated = await getAuthorizedTemplate(found.row.id, input.ownerId);
  if (!updated || updated === "forbidden") throw new Error("Failed to reload template.");
  return updated.template;
}

const SAMPLE_PREVIEW_CONTEXT: AuthorizedProjectContext = {
  project: {
    id: "sample_proj",
    name: "Sample Bakery Website",
    clientName: "Sample Client (Demo)",
    category: "Website Project",
    description: "Sample project data shown strictly for template preview.",
    processingMode: "offline",
  },
  confirmedRequirements: [
    {
      id: "sample_r1",
      reqCode: "REQ-001",
      title: "Customer login page",
      description: "Customers can sign in to view orders.",
      priority: "high",
      evidenceIds: ["ev_sample_1"],
    },
    {
      id: "sample_r2",
      reqCode: "REQ-002",
      title: "Online ordering page",
      description: "Visitors can place bakery orders online.",
      priority: "high",
      evidenceIds: ["ev_sample_1"],
    },
  ],
  unclearRequirements: [
    {
      id: "sample_r3",
      reqCode: "REQ-003",
      title: "Launch before the festival",
      description: "Exact festival launch date is To be confirmed.",
      evidenceIds: ["ev_sample_1"],
    },
  ],
  missingRequirements: [],
  conflictingRequirements: [
    {
      id: "sample_r4",
      reqCode: "REQ-004",
      title: "Page count (5 pages vs 3 pages)",
      description: "Client mentioned 5 pages, then 3 pages — To be confirmed.",
      evidenceIds: ["ev_sample_1"],
    },
  ],
  evidenceItems: [
    {
      id: "ev_sample_1",
      sourceId: "src_sample",
      sourceName: "Sample Client Note",
      excerpt: "It should have a login page for customers and an online ordering page.",
    },
  ],
  clarifications: [
    {
      id: "clr_sample_1",
      question: "Confirm final page count (3 or 5 pages) and exact launch date.",
      answer: null,
      status: "pending",
      relatedRequirementId: "sample_r4",
    },
  ],
  decisions: [],
  allowedEvidenceIds: new Set(["ev_sample_1"]),
  allowedDecisionIds: new Set(),
};

export async function renderTemplateVersionPreviewHtml(input: {
  versionId: string;
  ownerId: string;
  themeId?: string;
}): Promise<{ html: string; templateName: string; pageConfig?: PageConfig; themeId?: string } | "forbidden" | null> {
  await ensureStandardTemplatesSeeded();
  const db = getDb();
  const row = (await db
    .prepare(
      `SELECT tv.*, t.name AS template_name, t.kind, t.owner_id, t.representation
       FROM template_versions tv
       JOIN templates t ON t.id = tv.template_id
       WHERE tv.id = ?`
    )
    .get(input.versionId)) as
    | (TemplateVersionRow & {
        template_name: string;
        kind: TemplateKind;
        owner_id: string | null;
        representation: TemplateRepresentation;
      })
    | undefined;

  if (!row) return null;
  if (row.kind === "custom" && row.owner_id !== input.ownerId) {
    return "forbidden";
  }

  const ver = serializeTemplateVersion(row);
  if (row.representation === "fixed_pdf") {
    const html = renderDocumentToHtml({
      title: `${row.template_name} (Fixed-Layout PDF Template)`,
      tiptapJson: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: row.template_name }],
          },
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: `Fixed-layout PDF template with ${ver.fixedPdfFieldMappings.length} mapped coordinate field(s).`,
              },
            ],
          },
        ],
      },
      themeId: input.themeId ?? ver.themeConfiguration.id,
      pageConfig: ver.pageConfiguration,
      isSamplePreview: true,
    });
    return { html, templateName: row.template_name };
  }

  const resolvedDoc =
    row.kind === "standard"
      ? buildRealisticTemplateFixture(row.template_id, row.template_name)
      : null;

  const tiptapJson = resolvedDoc
    ? resolvedDoc.tiptapJson
    : resolveTemplateFieldsInTiptap(
        ver.nativeTemplateJson || { type: "doc", content: [] },
        SAMPLE_PREVIEW_CONTEXT
      );

  const pageConfig: PageConfig = {
    ...ver.pageConfiguration,
    ...(resolvedDoc?.pageOverrides ?? {}),
  };

  const html = renderDocumentToHtml({
    title: resolvedDoc?.title || row.template_name,
    tiptapJson,
    themeId: input.themeId ?? ver.themeConfiguration.id,
    pageConfig,
    clientName: resolvedDoc?.clientName || SAMPLE_PREVIEW_CONTEXT.project.clientName,
    projectName: resolvedDoc?.projectName || SAMPLE_PREVIEW_CONTEXT.project.name,
    versionNumber: ver.versionNumber,
    isSamplePreview: true,
  });

  return {
    html,
    templateName: row.template_name,
    pageConfig,
    themeId: input.themeId ?? ver.themeConfiguration.id,
  };
}

export async function renderTemplateVersionPreviewPdf(input: {
  versionId: string;
  ownerId: string;
  themeId?: string;
}): Promise<{ buffer: Buffer; templateName: string } | "forbidden" | null> {
  const preview = await renderTemplateVersionPreviewHtml(input);
  if (!preview || preview === "forbidden") return preview;

  const themeKey = (input.themeId || "default").replace(/[^a-z0-9_-]/gi, "_");
  const verKey = input.versionId.replace(/[^a-z0-9_-]/gi, "_");
  const cacheKey = `${verKey}_${themeKey}_f${FIXTURE_VERSION}_r${RENDERER_VERSION}.pdf`;
  const cachePath = path.join(PREVIEWS_CACHE_DIR, cacheKey);

  if (fs.existsSync(cachePath)) {
    return { buffer: fs.readFileSync(cachePath), templateName: preview.templateName };
  }

  fs.mkdirSync(PREVIEWS_CACHE_DIR, { recursive: true });
  const pageConfig: PageConfig = {
    ...DEFAULT_PAGE_CONFIG,
    ...((preview as { pageConfig?: PageConfig }).pageConfig ?? {}),
  };
  const buffer = await renderHtmlToPdfBuffer({
    html: preview.html,
    pageConfig,
    title: preview.templateName,
  });
  fs.writeFileSync(cachePath, buffer);
  return { buffer, templateName: preview.templateName };
}

export async function renderTemplateVersionThumbnailPng(input: {
  versionId: string;
  ownerId: string;
  themeId?: string;
}): Promise<Buffer | "forbidden" | null> {
  const preview = await renderTemplateVersionPreviewHtml(input);
  if (!preview || preview === "forbidden") return preview;

  const themeKey = (input.themeId || "default").replace(/[^a-z0-9_-]/gi, "_");
  const verKey = input.versionId.replace(/[^a-z0-9_-]/gi, "_");
  const cacheKey = `${verKey}_${themeKey}_f${FIXTURE_VERSION}_r${RENDERER_VERSION}.png`;
  const cachePath = path.join(PREVIEWS_CACHE_DIR, cacheKey);

  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }

  fs.mkdirSync(PREVIEWS_CACHE_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 595, height: 842 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("about:")) {
        void route.continue();
      } else {
        void route.abort();
      }
    });
    await page.setContent(preview.html, { waitUntil: "load" });
    const png = Buffer.from(
      await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: 595, height: 842 },
      })
    );
    fs.writeFileSync(cachePath, png);
    return png;
  } finally {
    await browser.close();
  }
}
