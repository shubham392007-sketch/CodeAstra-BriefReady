import crypto from "node:crypto";
import { diffWords } from "diff";
import { PDFDocument } from "pdf-lib";
import { getDb, withTransaction } from "../db.js";
import { extractPdfTextFromBuffer } from "./pdfTextExtractor.js";
import { tiptapJsonToPlainText } from "./htmlRenderer.js";
import {
  deleteUnreferencedFileAssets,
  readFileAssetBuffer,
  saveFileAsset,
  validatePdfBuffer,
} from "./storage.js";
import { deleteDocumentFromCloud } from "../cloudSync.js";
import { DEFAULT_PAGE_CONFIG, getThemeConfig } from "./themes.js";
import type {
  DocumentChangeType,
  DocumentEditorType,
  EvidenceMappingEntry,
  PageConfig,
  ThemeConfig,
} from "./types.js";
import { SCHEMA_VERSION } from "./types.js";

export interface DocumentRow {
  id: string;
  project_id: string;
  owner_id: string;
  title: string;
  document_type: string;
  editor_type: DocumentEditorType;
  template_version_id: string | null;
  origin_document_id: string | null;
  origin_version_id: string | null;
  original_file_asset_id: string | null;
  current_version_id: string | null;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentDraftRow {
  document_id: string;
  base_version_id: string | null;
  revision_counter: number;
  native_json: string | null;
  draft_pdf_asset_id: string | null;
  theme_configuration_json: string;
  page_configuration_json: string;
  evidence_mappings_json: string;
  updated_by: string;
  updated_at: string;
}

export interface DocumentVersionRow {
  id: string;
  document_id: string;
  version_number: number;
  parent_version_id: string | null;
  restored_from_version_id: string | null;
  change_type: DocumentChangeType;
  change_summary: string;
  revision_instruction: string | null;
  native_json: string | null;
  pdf_asset_id: string | null;
  template_version_id: string | null;
  theme_snapshot_json: string;
  page_configuration_snapshot_json: string;
  evidence_snapshot_json: string;
  referenced_asset_ids_json: string;
  schema_version: string;
  content_hash: string;
  version_name?: string | null;
  version_description?: string | null;
  source_draft_revision?: number | null;
  document_title_snapshot?: string | null;
  page_count_snapshot?: number | null;
  created_by: string;
  created_at: string;
}

function sha256Text(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function serializeDraft(d: DocumentDraftRow) {
  return {
    documentId: d.document_id,
    baseVersionId: d.base_version_id,
    revisionCounter: d.revision_counter,
    nativeJson: d.native_json ? (JSON.parse(d.native_json) as Record<string, unknown>) : null,
    draftPdfAssetId: d.draft_pdf_asset_id,
    themeConfiguration: JSON.parse(d.theme_configuration_json) as ThemeConfig,
    pageConfiguration: JSON.parse(d.page_configuration_json) as PageConfig,
    evidenceMappings: JSON.parse(d.evidence_mappings_json || "[]") as EvidenceMappingEntry[],
    updatedBy: d.updated_by,
    updatedAt: d.updated_at,
  };
}

export function serializeVersion(v: DocumentVersionRow) {
  return {
    id: v.id,
    documentId: v.document_id,
    versionNumber: v.version_number,
    parentVersionId: v.parent_version_id,
    restoredFromVersionId: v.restored_from_version_id,
    changeType: v.change_type,
    changeSummary: v.change_summary,
    revisionInstruction: v.revision_instruction,
    nativeJson: v.native_json ? (JSON.parse(v.native_json) as Record<string, unknown>) : null,
    pdfAssetId: v.pdf_asset_id,
    templateVersionId: v.template_version_id,
    themeSnapshot: JSON.parse(v.theme_snapshot_json) as ThemeConfig,
    pageConfigurationSnapshot: JSON.parse(v.page_configuration_snapshot_json) as PageConfig,
    evidenceSnapshot: JSON.parse(v.evidence_snapshot_json || "[]") as EvidenceMappingEntry[],
    referencedAssetIds: JSON.parse(v.referenced_asset_ids_json || "[]") as string[],
    schemaVersion: v.schema_version,
    contentHash: v.content_hash,
    versionName: v.version_name ?? null,
    versionDescription: v.version_description ?? null,
    sourceDraftRevision: v.source_draft_revision ?? null,
    documentTitleSnapshot: v.document_title_snapshot ?? null,
    pageCountSnapshot: v.page_count_snapshot ?? null,
    createdBy: v.created_by,
    createdAt: v.created_at,
  };
}

export function serializeDocument(
  doc: DocumentRow,
  draft?: DocumentDraftRow | null,
  currentVersion?: DocumentVersionRow | null
) {
  return {
    id: doc.id,
    projectId: doc.project_id,
    ownerId: doc.owner_id,
    title: doc.title,
    documentType: doc.document_type,
    editorType: doc.editor_type,
    templateVersionId: doc.template_version_id,
    originDocumentId: doc.origin_document_id,
    originVersionId: doc.origin_version_id,
    originalFileAssetId: doc.original_file_asset_id,
    currentVersionId: doc.current_version_id,
    status: doc.status,
    createdBy: doc.created_by,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
    draft: draft ? serializeDraft(draft) : undefined,
    currentVersion: currentVersion ? serializeVersion(currentVersion) : undefined,
  };
}

function serializeSummaryDraft(d: DocumentDraftRow) {
  let summaryNative: Record<string, unknown> | null = null;
  if (d.native_json) {
    try {
      const parsed = JSON.parse(d.native_json) as Record<string, unknown> & {
        _summaryPageCount?: unknown;
      };
      if (parsed && typeof parsed === "object") {
        const pageCount = Number(parsed._summaryPageCount ?? 0);
        const { _summaryPageCount: _discard, ...rest } = parsed;
        if (Number.isFinite(pageCount) && pageCount > 0 && !Array.isArray(rest.editablePages)) {
          rest.editablePages = Array.from({ length: pageCount }, (_, idx) => ({
            pageIndex: idx,
          }));
        }
        summaryNative = rest;
      }
    } catch {
      summaryNative = null;
    }
  }
  return {
    documentId: d.document_id,
    baseVersionId: d.base_version_id,
    revisionCounter: d.revision_counter,
    nativeJson: summaryNative,
    draftPdfAssetId: d.draft_pdf_asset_id,
    themeConfiguration: JSON.parse(d.theme_configuration_json) as ThemeConfig,
    pageConfiguration: JSON.parse(d.page_configuration_json) as PageConfig,
    evidenceMappings: [] as EvidenceMappingEntry[],
    updatedBy: d.updated_by,
    updatedAt: d.updated_at,
  };
}

async function hydrateDocumentsWithDraftsAndVersions(rows: DocumentRow[]) {
  if (rows.length === 0) return [];
  const db = getDb();
  const docIds = rows.map((r) => r.id);
  const docPlaceholders = docIds.map(() => "?").join(", ");
  const versionIds = Array.from(
    new Set(rows.map((r) => r.current_version_id).filter((v): v is string => Boolean(v)))
  );
  const verPlaceholders = versionIds.map(() => "?").join(", ");

  const draftSql =
    db.dialect === "postgres"
      ? `SELECT document_id, base_version_id, revision_counter, draft_pdf_asset_id,
                theme_configuration_json, page_configuration_json,
                '[]' AS evidence_mappings_json,
                updated_by, updated_at,
                CASE
                  WHEN native_json IS NULL THEN NULL
                  ELSE jsonb_build_object(
                    'format', (native_json::jsonb)->>'format',
                    'pdfNeedsSync', CASE
                      WHEN ((native_json::jsonb)->>'pdfNeedsSync') = 'true' THEN true
                      ELSE false
                    END,
                    'visualDesign', jsonb_build_object(
                      'name', (native_json::jsonb)->'visualDesign'->>'name'
                    ),
                    '_summaryPageCount', CASE
                      WHEN jsonb_typeof((native_json::jsonb)->'editablePages') = 'array'
                        THEN jsonb_array_length((native_json::jsonb)->'editablePages')
                      ELSE 0
                    END
                  )::text
                END AS native_json
         FROM document_drafts
         WHERE document_id IN (${docPlaceholders})`
      : `SELECT * FROM document_drafts WHERE document_id IN (${docPlaceholders})`;

  const versionSql =
    db.dialect === "postgres"
      ? `SELECT id, document_id, version_number, parent_version_id,
                restored_from_version_id, change_type, change_summary,
                revision_instruction, NULL::text AS native_json,
                pdf_asset_id, template_version_id,
                theme_snapshot_json, page_configuration_snapshot_json,
                '[]' AS evidence_snapshot_json,
                referenced_asset_ids_json, schema_version, content_hash,
                version_name, version_description, source_draft_revision,
                document_title_snapshot, page_count_snapshot,
                created_by, created_at
         FROM document_versions
         WHERE id IN (${verPlaceholders})`
      : `SELECT * FROM document_versions WHERE id IN (${verPlaceholders})`;

  const [drafts, versions] = await Promise.all([
    db.prepare(draftSql).all<DocumentDraftRow>(...docIds),
    versionIds.length > 0
      ? db.prepare(versionSql).all<DocumentVersionRow>(...versionIds)
      : Promise.resolve([] as DocumentVersionRow[]),
  ]);

  const draftByDoc = new Map(drafts.map((d) => [d.document_id, d]));
  const verById = new Map(versions.map((v) => [v.id, v]));

  return rows.map((doc) => {
    const draft = draftByDoc.get(doc.id);
    const ver = doc.current_version_id ? verById.get(doc.current_version_id) : undefined;
    if (db.dialect === "postgres") {
      return {
        ...serializeDocument(doc, undefined, ver),
        draft: draft ? serializeSummaryDraft(draft) : undefined,
      };
    }
    return serializeDocument(doc, draft, ver);
  });
}

export async function listProjectDocuments(projectId: string, ownerId: string) {
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT d.* FROM documents d
       WHERE d.project_id = ? AND d.owner_id = ?
       ORDER BY d.updated_at DESC`
    )
    .all(projectId, ownerId)) as unknown as DocumentRow[];

  return hydrateDocumentsWithDraftsAndVersions(rows);
}

export async function listAllOwnerDocuments(ownerId: string) {
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT d.*, p.name AS project_name
       FROM documents d
       LEFT JOIN projects p ON p.id = d.project_id
       WHERE d.owner_id = ?
       ORDER BY d.updated_at DESC`
    )
    .all(ownerId)) as unknown as Array<DocumentRow & { project_name?: string | null }>;

  const hydrated = await hydrateDocumentsWithDraftsAndVersions(rows);
  return hydrated.map((item, idx) => ({
    ...item,
    projectName: rows[idx]?.project_name ?? null,
  }));
}

export async function getAuthorizedDocument(documentId: string, ownerId: string) {
  const db = getDb();
  const doc = (await db
    .prepare("SELECT * FROM documents WHERE id = ?")
    .get(documentId)) as DocumentRow | undefined;
  if (!doc) return null;
  if (doc.owner_id !== ownerId) return "forbidden" as const;

  const draft = (await db
    .prepare("SELECT * FROM document_drafts WHERE document_id = ?")
    .get(doc.id)) as DocumentDraftRow | undefined;
  const ver = doc.current_version_id
    ? ((await db
        .prepare("SELECT * FROM document_versions WHERE id = ?")
        .get(doc.current_version_id)) as DocumentVersionRow | undefined)
    : undefined;

  return {
    row: doc,
    draftRow: draft ?? null,
    currentVersionRow: ver ?? null,
    document: serializeDocument(doc, draft, ver),
  };
}

export async function createDocumentWithInitialVersion(input: {
  projectId: string;
  ownerId: string;
  title: string;
  documentType: string;
  editorType: DocumentEditorType;
  templateVersionId?: string | null;
  originDocumentId?: string | null;
  originVersionId?: string | null;
  originalFileAssetId?: string | null;
  nativeJson?: Record<string, unknown> | null;
  pdfAssetId?: string | null;
  themeId?: string;
  themeConfiguration?: ThemeConfig;
  pageConfiguration?: Partial<PageConfig>;
  evidenceMappings?: EvidenceMappingEntry[];
  changeType: DocumentChangeType;
  changeSummary: string;
  createdBy: string;
}) {
  const now = new Date().toISOString();
  const documentId = `doc_${crypto.randomUUID().slice(0, 12)}`;
  const versionId = `docv_${crypto.randomUUID().slice(0, 12)}`;

  const theme = input.themeConfiguration ?? getThemeConfig(input.themeId || "corporate");
  const page: PageConfig = {
    ...DEFAULT_PAGE_CONFIG,
    ...(input.pageConfiguration ?? {}),
  };
  const evidenceMappings = input.evidenceMappings ?? [];
  const nativeStr = input.nativeJson ? JSON.stringify(input.nativeJson) : null;
  const contentHash = sha256Text(
    nativeStr || input.pdfAssetId || documentId
  );

  await withTransaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO documents (
        id, project_id, owner_id, title, document_type, editor_type,
        template_version_id, origin_document_id, origin_version_id,
        original_file_asset_id, current_version_id, status, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'saved', ?, ?, ?)`
    ).run(
      documentId,
      input.projectId,
      input.ownerId,
      input.title.trim(),
      input.documentType,
      input.editorType,
      input.templateVersionId ?? null,
      input.originDocumentId ?? null,
      input.originVersionId ?? null,
      input.originalFileAssetId ?? null,
      versionId,
      input.createdBy,
      now,
      now
    );

    await tx.prepare(
      `INSERT INTO document_versions (
        id, document_id, version_number, parent_version_id, restored_from_version_id,
        change_type, change_summary, revision_instruction, native_json, pdf_asset_id,
        template_version_id, theme_snapshot_json, page_configuration_snapshot_json,
        evidence_snapshot_json, referenced_asset_ids_json, schema_version, content_hash,
        created_by, created_at
      ) VALUES (?, ?, 1, NULL, NULL, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      versionId,
      documentId,
      input.changeType,
      input.changeSummary,
      nativeStr,
      input.pdfAssetId ?? null,
      input.templateVersionId ?? null,
      JSON.stringify(theme),
      JSON.stringify(page),
      JSON.stringify(evidenceMappings),
      JSON.stringify(input.pdfAssetId ? [input.pdfAssetId] : []),
      SCHEMA_VERSION,
      contentHash,
      input.createdBy,
      now
    );

    await tx.prepare(
      `INSERT INTO document_drafts (
        document_id, base_version_id, revision_counter, native_json,
        draft_pdf_asset_id, theme_configuration_json, page_configuration_json,
        evidence_mappings_json, updated_by, updated_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      documentId,
      versionId,
      nativeStr,
      input.pdfAssetId ?? null,
      JSON.stringify(theme),
      JSON.stringify(page),
      JSON.stringify(evidenceMappings),
      input.createdBy,
      now
    );
  });

  const created = await getAuthorizedDocument(documentId, input.ownerId);
  if (!created || created === "forbidden") {
    throw new Error("Failed to load created document.");
  }
  return created.document;
}

export async function importPdfIntoProject(input: {
  projectId: string;
  ownerId: string;
  createdBy: string;
  filename: string;
  buffer: Buffer;
  title?: string;
  originDocumentId?: string | null;
  originVersionId?: string | null;
}) {
  validatePdfBuffer(input.buffer);
  const originalAsset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: input.projectId,
    buffer: input.buffer,
    contentType: "application/pdf",
    originalFilename: input.filename,
  });

  // Working copy asset so original file bytes remain untouched
  const workingAsset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: input.projectId,
    buffer: input.buffer,
    contentType: "application/pdf",
    originalFilename: `working_${input.filename}`,
  });

  return createDocumentWithInitialVersion({
    projectId: input.projectId,
    ownerId: input.ownerId,
    title: input.title?.trim() || input.filename.replace(/\.pdf$/i, "") || "Imported PDF",
    documentType: "PDF Document",
    editorType: "pdf",
    originDocumentId: input.originDocumentId ?? null,
    originVersionId: input.originVersionId ?? null,
    originalFileAssetId: originalAsset.id,
    pdfAssetId: workingAsset.id,
    changeType: "pdf_import",
    changeSummary: `Imported PDF (${input.filename})`,
    createdBy: input.createdBy,
  });
}

export async function updateDocumentMetadata(input: {
  documentId: string;
  ownerId: string;
  title?: string;
  status?: string;
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;
  const db = getDb();
  const now = new Date().toISOString();
  await db.prepare(
    "UPDATE documents SET title = ?, status = ?, updated_at = ? WHERE id = ?"
  ).run(
    input.title !== undefined ? input.title.trim() || found.row.title : found.row.title,
    input.status !== undefined ? input.status : found.row.status,
    now,
    found.row.id
  );
  const next = await getAuthorizedDocument(found.row.id, input.ownerId);
  return next && next !== "forbidden" ? next.document : null;
}

export async function saveDocumentDraft(input: {
  documentId: string;
  ownerId: string;
  updatedBy: string;
  baseDraftRevision: number;
  nativeJson?: Record<string, unknown>;
  themeId?: string;
  themeConfiguration?: ThemeConfig;
  pageConfiguration?: Partial<PageConfig>;
  evidenceMappings?: EvidenceMappingEntry[];
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;
  if (!found.draftRow) throw new Error("Document draft missing.");

  if (found.draftRow.revision_counter !== input.baseDraftRevision) {
    return {
      conflict: true as const,
      currentRevision: found.draftRow.revision_counter,
      document: found.document,
    };
  }

  const now = new Date().toISOString();
  const nextRev = found.draftRow.revision_counter + 1;
  const prevTheme = JSON.parse(found.draftRow.theme_configuration_json) as ThemeConfig;
  const nextTheme = input.themeConfiguration
    ? input.themeConfiguration
    : input.themeId
    ? getThemeConfig(input.themeId)
    : prevTheme;
  const prevPage = JSON.parse(found.draftRow.page_configuration_json) as PageConfig;
  const nextPage: PageConfig = {
    ...prevPage,
    ...(input.pageConfiguration ?? {}),
  };

  await withTransaction(async (tx) => {
    await tx.prepare(
      `UPDATE document_drafts SET
        revision_counter = ?,
        native_json = ?,
        theme_configuration_json = ?,
        page_configuration_json = ?,
        evidence_mappings_json = ?,
        updated_by = ?,
        updated_at = ?
       WHERE document_id = ?`
    ).run(
      nextRev,
      input.nativeJson ? JSON.stringify(input.nativeJson) : found.draftRow!.native_json,
      JSON.stringify(nextTheme),
      JSON.stringify(nextPage),
      input.evidenceMappings
        ? JSON.stringify(input.evidenceMappings)
        : found.draftRow!.evidence_mappings_json,
      input.updatedBy,
      now,
      found.row.id
    );

    await tx.prepare(
      "UPDATE documents SET status = 'draft', updated_at = ? WHERE id = ?"
    ).run(now, found.row.id);
  });

  const updated = await getAuthorizedDocument(found.row.id, input.ownerId);
  if (!updated || updated === "forbidden") throw new Error("Failed to reload draft.");
  return { conflict: false as const, document: updated.document };
}

export async function createDocumentVersionFromDraft(input: {
  documentId: string;
  ownerId: string;
  createdBy: string;
  changeType: DocumentChangeType;
  changeSummary: string;
  revisionInstruction?: string | null;
  restoredFromVersionId?: string | null;
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;
  if (!found.draftRow) throw new Error("Document draft missing.");

  const db = getDb();
  const now = new Date().toISOString();
  const maxRow = (await db
    .prepare(
      "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM document_versions WHERE document_id = ?"
    )
    .get(found.row.id)) as { max_ver: number };
  const nextVer = maxRow.max_ver + 1;
  const versionId = `docv_${crypto.randomUUID().slice(0, 12)}`;
  const contentHash = sha256Text(
    found.draftRow.native_json || found.draftRow.draft_pdf_asset_id || versionId
  );

  await withTransaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO document_versions (
        id, document_id, version_number, parent_version_id, restored_from_version_id,
        change_type, change_summary, revision_instruction, native_json, pdf_asset_id,
        template_version_id, theme_snapshot_json, page_configuration_snapshot_json,
        evidence_snapshot_json, referenced_asset_ids_json, schema_version, content_hash,
        created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      versionId,
      found.row.id,
      nextVer,
      found.row.current_version_id,
      input.restoredFromVersionId ?? null,
      input.changeType,
      input.changeSummary,
      input.revisionInstruction ?? null,
      found.draftRow!.native_json,
      found.draftRow!.draft_pdf_asset_id,
      found.row.template_version_id,
      found.draftRow!.theme_configuration_json,
      found.draftRow!.page_configuration_json,
      found.draftRow!.evidence_mappings_json,
      JSON.stringify(
        found.draftRow!.draft_pdf_asset_id ? [found.draftRow!.draft_pdf_asset_id] : []
      ),
      SCHEMA_VERSION,
      contentHash,
      input.createdBy,
      now
    );

    await tx.prepare(
      "UPDATE document_drafts SET base_version_id = ?, revision_counter = revision_counter + 1, updated_by = ?, updated_at = ? WHERE document_id = ?"
    ).run(versionId, input.createdBy, now, found.row.id);

    await tx.prepare(
      "UPDATE documents SET current_version_id = ?, status = 'saved', updated_at = ? WHERE id = ?"
    ).run(versionId, now, found.row.id);
  });

  const updated = await getAuthorizedDocument(found.row.id, input.ownerId);
  if (!updated || updated === "forbidden") throw new Error("Failed to reload document.");
  return updated.document;
}

export async function savePdfBytesVersion(input: {
  documentId: string;
  ownerId: string;
  createdBy: string;
  buffer: Buffer;
  filename?: string;
  changeSummary?: string;
}) {
  validatePdfBuffer(input.buffer);
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: found.row.project_id,
    buffer: input.buffer,
    contentType: "application/pdf",
    originalFilename: input.filename || `${found.row.title}.pdf`,
  });

  const db = getDb();
  const now = new Date().toISOString();
  await db.prepare(
    "UPDATE document_drafts SET draft_pdf_asset_id = ?, updated_by = ?, updated_at = ? WHERE document_id = ?"
  ).run(asset.id, input.createdBy, now, found.row.id);

  return createDocumentVersionFromDraft({
    documentId: found.row.id,
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    changeType: "pdf_edit",
    changeSummary: input.changeSummary?.trim() || "Saved edited PDF bytes.",
  });
}

export async function saveAsNewPdfDocument(input: {
  sourceDocumentId: string;
  ownerId: string;
  createdBy: string;
  buffer: Buffer;
  title?: string;
}) {
  validatePdfBuffer(input.buffer);
  const found = await getAuthorizedDocument(input.sourceDocumentId, input.ownerId);
  if (!found || found === "forbidden") return found;

  return importPdfIntoProject({
    projectId: found.row.project_id,
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    filename: `${input.title?.trim() || found.row.title}_copy.pdf`,
    buffer: input.buffer,
    title: input.title?.trim() || `${found.row.title} (Copy)`,
    originDocumentId: found.row.id,
    originVersionId: found.row.current_version_id,
  });
}

export async function listDocumentVersions(documentId: string, ownerId: string) {
  const found = await getAuthorizedDocument(documentId, ownerId);
  if (!found || found === "forbidden") return found;
  const db = getDb();
  const rows = (await db
    .prepare(
      "SELECT * FROM document_versions WHERE document_id = ? ORDER BY version_number DESC"
    )
    .all(found.row.id)) as unknown as DocumentVersionRow[];
  return rows.map(serializeVersion);
}

export async function getDocumentVersion(
  documentId: string,
  versionId: string,
  ownerId: string
) {
  const found = await getAuthorizedDocument(documentId, ownerId);
  if (!found || found === "forbidden") return found;
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(versionId, found.row.id)) as DocumentVersionRow | undefined;
  return row ? serializeVersion(row) : null;
}

export async function restoreDocumentVersion(input: {
  documentId: string;
  versionId: string;
  ownerId: string;
  createdBy: string;
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;

  const db = getDb();
  const target = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.versionId, found.row.id)) as DocumentVersionRow | undefined;
  if (!target) return null;

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE document_drafts SET
      native_json = ?,
      draft_pdf_asset_id = ?,
      theme_configuration_json = ?,
      page_configuration_json = ?,
      evidence_mappings_json = ?,
      updated_by = ?,
      updated_at = ?
     WHERE document_id = ?`
  ).run(
    target.native_json,
    target.pdf_asset_id,
    target.theme_snapshot_json,
    target.page_configuration_snapshot_json,
    target.evidence_snapshot_json,
    input.createdBy,
    now,
    found.row.id
  );

  return createDocumentVersionFromDraft({
    documentId: found.row.id,
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    changeType: "restore",
    changeSummary: `Restored from v${target.version_number}`,
    restoredFromVersionId: target.id,
  });
}

export async function compareDocumentVersions(input: {
  documentId: string;
  ownerId: string;
  leftVersionId: string;
  rightVersionId: string;
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;

  const db = getDb();
  const left = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.leftVersionId, found.row.id)) as DocumentVersionRow | undefined;
  const right = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.rightVersionId, found.row.id)) as DocumentVersionRow | undefined;
  if (!left || !right) return null;

  if (found.row.editor_type === "pdf") {
    const leftAsset = left.pdf_asset_id ? await readFileAssetBuffer(left.pdf_asset_id) : null;
    const rightAsset = right.pdf_asset_id ? await readFileAssetBuffer(right.pdf_asset_id) : null;

    const leftPdf = leftAsset ? await PDFDocument.load(leftAsset.buffer) : null;
    const rightPdf = rightAsset ? await PDFDocument.load(rightAsset.buffer) : null;

    const leftText = leftAsset
      ? (await extractPdfTextFromBuffer(leftAsset.buffer)).text
      : "";
    const rightText = rightAsset
      ? (await extractPdfTextFromBuffer(rightAsset.buffer)).text
      : "";

    const textDiff = diffWords(leftText, rightText).map((part) => ({
      value: part.value,
      added: Boolean(part.added),
      removed: Boolean(part.removed),
    }));

    return {
      editorType: "pdf" as const,
      leftVersionNumber: left.version_number,
      rightVersionNumber: right.version_number,
      leftPageCount: leftPdf?.getPageCount() ?? 0,
      rightPageCount: rightPdf?.getPageCount() ?? 0,
      leftAssetId: left.pdf_asset_id,
      rightAssetId: right.pdf_asset_id,
      textDiff,
    };
  }

  const leftJson = left.native_json ? (JSON.parse(left.native_json) as Record<string, unknown>) : {};
  const rightJson = right.native_json ? (JSON.parse(right.native_json) as Record<string, unknown>) : {};
  const leftText = tiptapJsonToPlainText(leftJson);
  const rightText = tiptapJsonToPlainText(rightJson);
  const leftTheme = JSON.parse(left.theme_snapshot_json) as ThemeConfig;
  const rightTheme = JSON.parse(right.theme_snapshot_json) as ThemeConfig;

  const textDiff = diffWords(leftText, rightText).map((part) => ({
    value: part.value,
    added: Boolean(part.added),
    removed: Boolean(part.removed),
  }));

  return {
    editorType: "native" as const,
    leftVersionNumber: left.version_number,
    rightVersionNumber: right.version_number,
    themeChanged: leftTheme.id !== rightTheme.id,
    leftTheme: leftTheme.name,
    rightTheme: rightTheme.name,
    textDiff,
  };
}

export async function deleteDocumentForOwner(
  documentId: string,
  ownerId: string
): Promise<{ status: "ok" | "not_found" | "forbidden"; deletedAssets: number }> {
  const db = getDb();
  const doc = (await db
    .prepare("SELECT id, owner_id, original_file_asset_id FROM documents WHERE id = ?")
    .get(documentId)) as { id: string; owner_id: string; original_file_asset_id: string | null } | undefined;
  if (!doc) return { status: "not_found", deletedAssets: 0 };
  if (doc.owner_id !== ownerId) return { status: "forbidden", deletedAssets: 0 };

  const candidateAssets: string[] = [];
  if (doc.original_file_asset_id) candidateAssets.push(doc.original_file_asset_id);
  const draft = (await db
    .prepare("SELECT draft_pdf_asset_id FROM document_drafts WHERE document_id = ?")
    .get(documentId)) as { draft_pdf_asset_id: string | null } | undefined;
  if (draft?.draft_pdf_asset_id) candidateAssets.push(draft.draft_pdf_asset_id);

  const versions = (await db
    .prepare("SELECT pdf_asset_id, referenced_asset_ids_json FROM document_versions WHERE document_id = ?")
    .all(documentId)) as Array<{ pdf_asset_id: string | null; referenced_asset_ids_json: string }>;
  for (const v of versions) {
    if (v.pdf_asset_id) candidateAssets.push(v.pdf_asset_id);
    try {
      const refs = JSON.parse(v.referenced_asset_ids_json || "[]");
      if (Array.isArray(refs)) {
        for (const r of refs) if (typeof r === "string") candidateAssets.push(r);
      }
    } catch { /* ignore */ }
  }

  const exportsRows = (await db
    .prepare("SELECT file_asset_id FROM document_exports WHERE document_id = ?")
    .all(documentId)) as Array<{ file_asset_id: string }>;
  for (const ex of exportsRows) {
    if (ex.file_asset_id) candidateAssets.push(ex.file_asset_id);
  }

  await db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
  const deletedAssets = await deleteUnreferencedFileAssets(candidateAssets);
  await deleteDocumentFromCloud(documentId, candidateAssets);
  return { status: "ok", deletedAssets };
}

export async function duplicateDocumentForOwner(input: {
  documentId: string;
  ownerId: string;
  createdBy: string;
  title?: string;
}): Promise<ReturnType<typeof serializeDocument> | "forbidden" | null> {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found) return null;
  if (found === "forbidden") return "forbidden";

  const src = found.document;
  const cloneTitle =
    input.title && input.title.trim()
      ? input.title.trim()
      : `Copy of ${src.title}`;

  if (src.editorType === "pdf") {
    const assetId =
      found.draftRow?.draft_pdf_asset_id ||
      found.currentVersionRow?.pdf_asset_id ||
      found.row.original_file_asset_id;
    if (!assetId) {
      throw new Error("Source PDF has no stored binary asset to duplicate.");
    }
    const { buffer } = await readFileAssetBuffer(assetId);
    return importPdfIntoProject({
      projectId: src.projectId,
      ownerId: input.ownerId,
      createdBy: input.createdBy,
      filename: `${cloneTitle}.pdf`,
      buffer,
      title: cloneTitle,
      originDocumentId: src.id,
      originVersionId: src.currentVersionId,
    });
  }

  const nativeClone = src.draft?.nativeJson
    ? (JSON.parse(JSON.stringify(src.draft.nativeJson)) as Record<string, unknown>)
    : { type: "doc", content: [{ type: "paragraph" }] };

  return createDocumentWithInitialVersion({
    projectId: src.projectId,
    ownerId: input.ownerId,
    title: cloneTitle,
    documentType: src.documentType,
    editorType: "native",
    templateVersionId: found.row.template_version_id,
    originDocumentId: src.id,
    originVersionId: src.currentVersionId,
    nativeJson: nativeClone,
    themeConfiguration: src.draft?.themeConfiguration ?? getThemeConfig(),
    pageConfiguration: src.draft?.pageConfiguration ?? {
      pageSize: "A4",
      orientation: "portrait",
      marginTopMm: 20,
      marginRightMm: 20,
      marginBottomMm: 20,
      marginLeftMm: 20,
      includeCoverPage: false,
      includeHeader: true,
      includeFooter: true,
      includePageNumbers: true,
    },
    pdfAssetId: found.draftRow?.draft_pdf_asset_id ?? found.currentVersionRow?.pdf_asset_id ?? null,
    createdBy: input.createdBy,
    changeType: "manual_save",
    changeSummary: `Duplicated from "${src.title}"`,
  });
}
