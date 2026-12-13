import type { FontSelection } from "./fontCatalogTypes";
import { supabase } from "@/lib/supabaseClient";
import { cachedGet, getTtlForApiPath, invalidateGetCache } from "@/lib/apiClientCore";

export type ThemeId =
  | "classic"
  | "corporate"
  | "minimal"
  | "creative"
  | "technical"
  | "executive";

export type ExportFormatType =
  | "pdf"
  | "docx"
  | "md"
  | "txt"
  | "png"
  | "jpeg"
  | "csv"
  | "xlsx";

export interface ThemeConfigDto {
  id: ThemeId;
  name: string;
  description: string;
  bodyFont: string;
  bodySizePt: number;
  headingFont: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  surfaceTint: string;
  borderColor: string;
  lineHeight: number;
}

export interface PageConfigDto {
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

export interface SemanticSectionDto {
  sectionId: string;
  title: string;
  description: string;
  required: boolean;
  defaultBlockType: string;
}

export interface TemplateFieldDto {
  id: string;
  label: string;
  type: string;
  description: string;
  required: boolean;
  bindingKey: string;
  missingValuePolicy: string;
  evidenceRequired: boolean;
}

export interface FixedPdfFieldMappingDto {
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

export interface TemplateVersionDto {
  id: string;
  templateId: string;
  versionNumber: number;
  semanticSections: SemanticSectionDto[];
  nativeTemplateJson: Record<string, unknown> | null;
  fieldDefinitions: TemplateFieldDto[];
  themeConfiguration: ThemeConfigDto;
  pageConfiguration: PageConfigDto;
  originalFileAssetId: string | null;
  fixedPdfFieldMappings: FixedPdfFieldMappingDto[];
  createdBy: string;
  createdAt: string;
}

export interface TemplateDto {
  id: string;
  ownerId: string | null;
  name: string;
  description: string;
  category: string;
  kind: "standard" | "custom";
  featured?: boolean;
  intendedAudience?: string;
  representation: "native" | "fixed_pdf";
  currentVersionId: string | null;
  archived: boolean;
  importWarnings: string[];
  createdAt: string;
  updatedAt: string;
  currentVersion?: TemplateVersionDto;
}

export interface EvidenceMappingDto {
  blockId: string;
  sectionId?: string;
  evidenceIds: string[];
  decisionIds: string[];
  status: "verified" | "needs_review";
  excerpt?: string;
}

export interface DocumentDraftDto {
  documentId: string;
  baseVersionId: string | null;
  revisionCounter: number;
  nativeJson: Record<string, unknown> | null;
  draftPdfAssetId: string | null;
  themeConfiguration: ThemeConfigDto;
  pageConfiguration: PageConfigDto;
  evidenceMappings: EvidenceMappingDto[];
  updatedBy: string;
  updatedAt: string;
}

export interface DocumentVersionDto {
  id: string;
  documentId: string;
  versionNumber: number;
  parentVersionId: string | null;
  restoredFromVersionId: string | null;
  changeType: string;
  changeSummary: string;
  revisionInstruction: string | null;
  nativeJson: Record<string, unknown> | null;
  pdfAssetId: string | null;
  themeSnapshot: ThemeConfigDto;
  pageConfigurationSnapshot: PageConfigDto;
  evidenceSnapshot: EvidenceMappingDto[];
  referencedAssetIds?: string[];
  schemaVersion?: string;
  contentHash?: string;
  versionName?: string | null;
  versionDescription?: string | null;
  sourceDraftRevision?: number | null;
  documentTitleSnapshot?: string | null;
  pageCountSnapshot?: number | null;
  createdBy: string;
  createdAt: string;
}

export interface DocumentDto {
  id: string;
  projectId: string;
  projectName?: string | null;
  ownerId: string;
  title: string;
  documentType: string;
  editorType: "native" | "pdf";
  templateVersionId: string | null;
  originDocumentId: string | null;
  originVersionId: string | null;
  originalFileAssetId: string | null;
  currentVersionId: string | null;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  draft?: DocumentDraftDto;
  currentVersion?: DocumentVersionDto;
}

export interface ExportRecordDto {
  id: string;
  documentId: string;
  documentVersionId: string;
  format: ExportFormatType;
  filename: string;
  byteSize: number;
  contentType?: string;
  rendererVersion: string;
  createdAt: string;
  cached?: boolean;
}

export interface PdfCapabilitiesDto {
  canView: boolean;
  canAnnotate: boolean;
  canFillForms: boolean;
  canCreateForms: boolean;
  canSignVisual: boolean;
  canSignCryptographic: boolean;
  canManagePages: boolean;
  canRedactPermanent: boolean;
  canEditExistingTextInPlace: boolean;
  deepEditorProvider: string;
  deepEditorEnabled: boolean;
  honestAlternatives: string[];
}

async function docApiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const runFetch = async (): Promise<T> => {
    const authHeaders: Record<string, string> = {};
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        authHeaders.Authorization = `Bearer ${data.session.access_token}`;
      }
    }
    const res = await fetch(url, {
      credentials: "include",
      ...init,
      headers: {
        ...(init?.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...authHeaders,
        ...(init?.headers ?? {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        (data as { error?: string }).error || `Request failed (${res.status})`
      ) as Error & { status?: number; payload?: unknown };
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data as T;
  };

  if (method === "GET") {
    return cachedGet(`doc:${url}`, getTtlForApiPath(url), runFetch);
  }
  const result = await runFetch();
  invalidateGetCache("doc:");
  return result;
}

export async function listThemesApi(): Promise<ThemeConfigDto[]> {
  const data = await docApiJson<{ themes: ThemeConfigDto[] }>("/api/themes");
  return data.themes;
}

export async function listTemplatesApi(params?: {
  kind?: "standard" | "custom" | "all";
  category?: string;
  search?: string;
  includeArchived?: boolean;
}): Promise<TemplateDto[]> {
  const qs = new URLSearchParams();
  if (params?.kind) qs.set("kind", params.kind);
  if (params?.category) qs.set("category", params.category);
  if (params?.search) qs.set("search", params.search);
  if (params?.includeArchived) qs.set("includeArchived", "true");
  const data = await docApiJson<{ templates: TemplateDto[] }>(
    `/api/templates?${qs.toString()}`
  );
  return data.templates;
}

export async function getTemplateApi(templateId: string) {
  return docApiJson<{ template: TemplateDto; versions: TemplateVersionDto[] }>(
    `/api/templates/${templateId}`
  );
}

export async function createTemplateApi(payload: {
  name: string;
  description?: string;
  category?: string;
  themeId?: string;
  nativeTemplateJson?: Record<string, unknown>;
  semanticSections?: SemanticSectionDto[];
  fieldDefinitions?: TemplateFieldDto[];
}) {
  const data = await docApiJson<{ template: TemplateDto }>("/api/templates", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.template;
}

export async function updateTemplateMetaApi(
  templateId: string,
  payload: { name?: string; description?: string; category?: string; archived?: boolean }
) {
  const data = await docApiJson<{ template: TemplateDto }>(
    `/api/templates/${templateId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.template;
}

export async function duplicateTemplateApi(templateId: string, name?: string) {
  const data = await docApiJson<{ template: TemplateDto }>(
    `/api/templates/${templateId}/duplicate`,
    {
      method: "POST",
      body: JSON.stringify({ name }),
    }
  );
  return data.template;
}

export async function publishTemplateVersionApi(
  templateId: string,
  payload: {
    semanticSections?: SemanticSectionDto[];
    nativeTemplateJson?: Record<string, unknown> | null;
    fieldDefinitions?: TemplateFieldDto[];
    themeId?: string;
    pageConfiguration?: Partial<PageConfigDto>;
    fixedPdfFieldMappings?: FixedPdfFieldMappingDto[];
  }
) {
  const data = await docApiJson<{ template: TemplateDto }>(
    `/api/templates/${templateId}/versions`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.template;
}

export async function importTemplateFileApi(
  file: File,
  options?: { mode?: "reconstruct" | "fixed_pdf"; name?: string; category?: string }
) {
  const fd = new FormData();
  fd.append("file", file);
  if (options?.mode) fd.append("mode", options.mode);
  if (options?.name) fd.append("name", options.name);
  if (options?.category) fd.append("category", options.category);
  return docApiJson<{ template: TemplateDto; warnings: string[] }>(
    "/api/templates/import",
    { method: "POST", body: fd }
  );
}

export async function getTemplatePreviewApi(versionId: string, themeId?: string) {
  const qs = themeId ? `?themeId=${encodeURIComponent(themeId)}` : "";
  return docApiJson<{ html: string; templateName: string }>(
    `/api/templates/versions/${versionId}/preview${qs}`
  );
}

export async function listAllDocumentsApi() {
  const data = await docApiJson<{ documents: DocumentDto[] }>(`/api/documents`);
  return data.documents;
}

export async function listProjectDocumentsApi(projectId: string) {
  const data = await docApiJson<{ documents: DocumentDto[] }>(
    `/api/projects/${projectId}/documents`
  );
  return data.documents;
}

export async function generateDocumentApi(
  projectId: string,
  payload: {
    templateId: string;
    themeId?: string;
    pageConfiguration?: Partial<PageConfigDto>;
    writingPreference?: string;
    userFields?: Record<string, string>;
    idempotencyKey?: string;
  }
) {
  return docApiJson<{ jobId: string; document: DocumentDto }>(
    `/api/projects/${projectId}/documents/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function createBlankDocumentApi(
  projectId: string,
  payload: {
    title?: string;
    pageSize?: "A4" | "Letter" | "Legal";
    orientation?: "portrait" | "landscape";
    themeId?: string;
  }
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/projects/${projectId}/documents/blank`,
    { method: "POST", body: JSON.stringify(payload) }
  );
  return data.document;
}

export async function importNativeDocumentApi(
  projectId: string,
  file: File,
  title?: string
) {
  const fd = new FormData();
  fd.append("file", file);
  if (title) fd.append("title", title);
  const data = await docApiJson<{ document: DocumentDto; warnings?: string[] }>(
    `/api/projects/${projectId}/documents/import-native`,
    { method: "POST", body: fd }
  );
  return data;
}

export async function duplicateDocumentApi(documentId: string, title?: string) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/duplicate`,
    { method: "POST", body: JSON.stringify(title ? { title } : {}) }
  );
  return data.document;
}

export async function importPdfToProjectApi(
  projectId: string,
  file: File,
  title?: string
) {
  const fd = new FormData();
  fd.append("file", file);
  if (title) fd.append("title", title);
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/projects/${projectId}/documents/import-pdf`,
    { method: "POST", body: fd }
  );
  return data.document;
}

export async function getDocumentApi(documentId: string, signal?: AbortSignal) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}`, { signal }
  );
  return data.document;
}

export async function updateDocumentMetaApi(
  documentId: string,
  payload: { title?: string; status?: string }
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.document;
}

export async function saveDocumentDraftApi(
  documentId: string,
  payload: {
    baseDraftRevision: number;
    nativeJson?: Record<string, unknown>;
    themeId?: string;
    pageConfiguration?: Partial<PageConfigDto>;
    evidenceMappings?: EvidenceMappingDto[];
  }
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/draft`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return data.document;
}

export async function saveDocumentVersionApi(
  documentId: string,
  changeSummary?: string
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/save-version`,
    {
      method: "POST",
      body: JSON.stringify({ changeSummary }),
    }
  );
  return data.document;
}

export async function reviseDocumentWithAiApi(
  documentId: string,
  payload: {
    instruction: string;
    scope: "whole_document" | "section" | "selection";
    sectionId?: string;
    selectedText?: string;
  }
) {
  return docApiJson<{
    jobId: string;
    status: string;
    baseDraftRevision: number;
    candidate: {
      title: string;
      tiptapJson: Record<string, unknown>;
      instruction: string;
      scope: string;
    };
    diff: Array<{ value: string; added: boolean; removed: boolean }>;
  }>(`/api/documents/${documentId}/revise`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function acceptDocumentJobApi(jobId: string) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/document-jobs/${jobId}/accept`,
    { method: "POST" }
  );
  return data.document;
}

export async function rejectDocumentJobApi(jobId: string) {
  return docApiJson<{ ok: boolean }>(`/api/document-jobs/${jobId}/reject`, {
    method: "POST",
  });
}

export async function reconstructPdfDocumentApi(
  documentId: string,
  instruction?: string
) {
  return docApiJson<{ document: DocumentDto; revisionJob: unknown }>(
    `/api/documents/${documentId}/reconstruct`,
    {
      method: "POST",
      body: JSON.stringify({ instruction }),
    }
  );
}

export async function openNativeAsPdfApi(documentId: string) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/open-as-pdf`,
    { method: "POST" }
  );
  return data.document;
}

export async function savePdfBytesApi(
  documentId: string,
  blob: Blob,
  filename: string,
  changeSummary?: string
) {
  const fd = new FormData();
  fd.append("file", blob, filename);
  if (changeSummary) fd.append("changeSummary", changeSummary);
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/pdf/save`,
    { method: "POST", body: fd }
  );
  return data.document;
}

export async function saveAsNewPdfApi(
  documentId: string,
  blob: Blob,
  title: string
) {
  const fd = new FormData();
  fd.append("file", blob, `${title}.pdf`);
  fd.append("title", title);
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/pdf/save-as`,
    { method: "POST", body: fd }
  );
  return data.document;
}

export interface PdfTextObjectDto {
  id: string;
  text: string;
  bbox: [number, number, number, number];
  font: string;
  size: number;
  colorHex: string;
}

export interface PdfImageObjectDto {
  id: string;
  xref: number;
  bbox: [number, number, number, number];
  width: number;
  height: number;
}

export interface PdfPageInspectionDto {
  pageCount: number;
  pageIndex: number;
  pageWidth: number;
  pageHeight: number;
  textObjects: PdfTextObjectDto[];
  imageObjects: PdfImageObjectDto[];
}

export async function inspectPdfObjectsApi(documentId: string, pageIndex: number) {
  return docApiJson<PdfPageInspectionDto>(
    `/api/documents/${documentId}/pdf/objects?pageIndex=${pageIndex}`
  );
}

export async function editPdfTextApi(
  documentId: string,
  payload: {
    pageIndex: number;
    action: "replace" | "delete" | "add";
    bbox: [number, number, number, number];
    newText?: string;
    fontSize?: number;
    colorHex?: string;
    fontName?: string;
    align?: "left" | "center" | "right" | "justify";
    bgColorHex?: string;
  }
) {
  return docApiJson<{
    document: DocumentDto;
    fontSubstituted: boolean;
    appliedFont: string;
  }>(`/api/documents/${documentId}/pdf/edit-text`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function editPdfImageApi(
  documentId: string,
  payload: {
    pageIndex: number;
    action: "delete" | "replace" | "move_resize" | "add";
    xref?: number;
    oldBbox?: [number, number, number, number];
    newBbox?: [number, number, number, number];
    rotate?: number;
    imageFile?: File;
  }
) {
  const fd = new FormData();
  fd.append("pageIndex", String(payload.pageIndex));
  fd.append("action", payload.action);
  if (payload.xref !== undefined) fd.append("xref", String(payload.xref));
  if (payload.oldBbox) fd.append("oldBbox", JSON.stringify(payload.oldBbox));
  if (payload.newBbox) fd.append("newBbox", JSON.stringify(payload.newBbox));
  if (payload.rotate !== undefined) fd.append("rotate", String(payload.rotate));
  if (payload.imageFile) fd.append("image", payload.imageFile);
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/pdf/edit-image`,
    { method: "POST", body: fd }
  );
  return data.document;
}

export async function extractPdfPagesApi(
  documentId: string,
  pageIndices: number[],
  title?: string
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/pdf/extract-pages`,
    { method: "POST", body: JSON.stringify({ pageIndices, title }) }
  );
  return data.document;
}

export async function splitPdfApi(documentId: string, splitAfterPage: number) {
  const data = await docApiJson<{ documents: DocumentDto[] }>(
    `/api/documents/${documentId}/pdf/split`,
    { method: "POST", body: JSON.stringify({ splitAfterPage }) }
  );
  return data.documents;
}

export async function getPdfCapabilitiesApi(documentId: string) {
  const data = await docApiJson<{ capabilities: PdfCapabilitiesDto }>(
    `/api/documents/${documentId}/capabilities`
  );
  return data.capabilities;
}

export async function listDocumentVersionsApi(documentId: string) {
  const data = await docApiJson<{ versions: DocumentVersionDto[] }>(
    `/api/documents/${documentId}/versions`
  );
  return data.versions;
}

export async function previewDocumentVersionApi(
  documentId: string,
  versionId: string
) {
  return docApiJson<{
    editorType: "native" | "pdf";
    html?: string;
    assetUrl?: string;
    versionNumber: number;
  }>(`/api/documents/${documentId}/versions/${versionId}/preview`);
}

export async function compareDocumentVersionsApi(
  documentId: string,
  leftVersionId: string,
  rightVersionId: string
) {
  const data = await docApiJson<{
    comparison: {
      editorType: "native" | "pdf";
      leftVersionNumber: number;
      rightVersionNumber: number;
      themeChanged?: boolean;
      leftTheme?: string;
      rightTheme?: string;
      leftPageCount?: number;
      rightPageCount?: number;
      leftAssetId?: string | null;
      rightAssetId?: string | null;
      textDiff: Array<{ value: string; added: boolean; removed: boolean }>;
    };
  }>(`/api/documents/${documentId}/versions/compare`, {
    method: "POST",
    body: JSON.stringify({ leftVersionId, rightVersionId }),
  });
  return data.comparison;
}

export async function restoreDocumentVersionApi(
  documentId: string,
  versionId: string
) {
  const data = await docApiJson<{ document: DocumentDto }>(
    `/api/documents/${documentId}/versions/${versionId}/restore`,
    { method: "POST" }
  );
  return data.document;
}

export async function exportDocumentApi(
  documentId: string,
  payload: {
    documentVersionId?: string;
    format: ExportFormatType;
    settings?: Record<string, unknown>;
  }
) {
  const data = await docApiJson<{ exportRecord: ExportRecordDto }>(
    `/api/documents/${documentId}/exports`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.exportRecord;
}

export async function listDocumentExportsApi(documentId: string) {
  const data = await docApiJson<{ exports: ExportRecordDto[] }>(
    `/api/documents/${documentId}/exports`
  );
  return data.exports;
}

export function getDocumentExportDownloadUrl(exportId: string): string {
  return `/api/exports/${exportId}/download`;
}

export async function fetchAuthorizedBinary(
  url: string,
  options?: { signal?: AbortSignal; expectPdf?: boolean }
): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  const authHeaders: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const res = await fetch(url, {
    credentials: "include",
    signal: options?.signal,
    headers: authHeaders,
  });

  const contentType = res.headers.get("content-type") || "";
  if (!res.ok) {
    let msg = `Unable to retrieve file (${res.status})`;
    if (contentType.includes("application/json")) {
      const errJson = await res.json().catch(() => null);
      if (errJson?.error) msg = String(errJson.error);
    }
    throw new Error(msg);
  }

  if (contentType.includes("text/html") || contentType.includes("application/json")) {
    throw new Error("Server returned an unexpected HTML/JSON response instead of binary file bytes.");
  }

  const buffer = await res.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error("Retrieved file is empty (0 bytes).");
  }

  if (options?.expectPdf) {
    const header = new TextDecoder("latin1").decode(
      new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength))
    );
    if (!header.includes("%PDF-")) {
      throw new Error("The retrieved file is not a valid PDF (%PDF- signature missing).");
    }
  }

  return { buffer, contentType };
}

export async function downloadAuthorizedExport(
  exportId: string,
  filename: string
): Promise<void> {
  const { buffer, contentType } = await fetchAuthorizedBinary(
    getDocumentExportDownloadUrl(exportId)
  );
  const blob = new Blob([buffer], {
    type: contentType || "application/octet-stream",
  });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  }
}

// ---------- Level 2: Visual Document Designs & Presets ----------
export interface DesignCustomizationValuesDto {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  headingColor: string;
  bodyTextColor: string;
  backgroundColor: string;
  tableHeaderColor: string;
  tableBorderColor: string;
  headingFont: string;
  headingFontSelection?: FontSelection;
  bodyFontSelection?: FontSelection;
  bodyFont: string;
  bodySizePt: number;
  headingScale: number;
  lineHeight: number;
  paragraphSpacingPt: number;
  pageSize: "A4" | "Letter";
  orientation: "portrait" | "landscape";
  marginMm: number;
  showCover: boolean;
  showHeader: boolean;
  showFooter: boolean;
  showPageNumbers: boolean;
}

export interface TemplateCustomizationDefinitionDto {
  key: keyof DesignCustomizationValuesDto;
  label: string;
  group: "colors" | "typography" | "page";
  controlType: "color" | "font" | "range" | "select" | "boolean";
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ label: string; value: string }>;
}

export interface VisualDocumentTemplateDto {
  creationSupported?: boolean;
  id: string;
  name: string;
  description: string;
  designCategory:
    | "Professional Collection"
    | "Legacy Designs"
    | "Executive & Luxury"
    | "Corporate & Consulting"
    | "Creative & Agency"
    | "Modern & Geometric"
    | "Technology & Innovation"
    | "Editorial & Minimalist"
    | "Basic & Classic";
  featured: boolean;
  version: string;
  provenance: {
    sourceName: string;
    author: string | null;
    sourceUrl: string;
    repositoryUrl: string | null;
    upstreamRevision: string | null;
    license: string;
    licenseFilePath: string;
  };
  defaultStyling: DesignCustomizationValuesDto;
  customizableProperties: TemplateCustomizationDefinitionDto[];
  supportedComponents: string[];
  previewAssets: {
    coverThumbnail: string;
    interiorThumbnails: string[];
    previewDocument: string;
  };
}

export interface VisualDesignPresetDto {
  id: string;
  designId: string;
  name: string;
  customization: DesignCustomizationValuesDto;
  createdAt: string;
  updatedAt: string;
}

export async function listVisualDesignsApi(): Promise<{
  designs: VisualDocumentTemplateDto[];
  presets: VisualDesignPresetDto[];
}> {
  return docApiJson("/api/visual-designs");
}

export async function fetchVisualDesignPreviewPdf(
  designId: string,
  customization?: Partial<DesignCustomizationValuesDto> | null,
  signal?: AbortSignal
): Promise<{ buffer: ArrayBuffer; pageCount: number }> {
  const authHeaders: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const url = `/api/visual-designs/${encodeURIComponent(designId)}/preview.pdf`;
  const res = await fetch(url, {
    method: customization ? "POST" : "GET",
    credentials: "include",
    signal,
    headers: {
      ...(customization ? { "Content-Type": "application/json" } : {}),
      ...authHeaders,
    },
    ...(customization ? { body: JSON.stringify({ customization }) } : {}),
  });
  if (!res.ok) {
    throw new Error(`Failed to render design preview (${res.status})`);
  }
  const pageCount = Number(res.headers.get("X-Visual-Page-Count") || "1") || 1;
  const buffer = await res.arrayBuffer();
  return { buffer, pageCount };
}

export async function saveVisualDesignPresetApi(input: {
  designId: string;
  name: string;
  customization: Partial<DesignCustomizationValuesDto>;
}): Promise<VisualDesignPresetDto> {
  const data = await docApiJson<{ preset: VisualDesignPresetDto }>(
    "/api/visual-design-presets",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  return data.preset;
}

export async function deleteVisualDesignPresetApi(presetId: string): Promise<void> {
  await docApiJson<{ ok: boolean }>(
    `/api/visual-design-presets/${encodeURIComponent(presetId)}`,
    { method: "DELETE" }
  );
}

// ---------- Level 3: Information Mapping & Arrangement ----------

export interface ProjectBriefSectionDto {
  sectionId: string;
  key: string;
  heading: string;
  content: string;
  visible: boolean;
  editable: boolean;
  isCustom: boolean;
  manuallyEdited: boolean;
  statusTag: string | null;
  requirementRefs: string[];
  evidenceReferences: Array<{
    evidenceId: string;
    sourceId: string;
    sourceTitle: string;
    sourceType: string;
    exactQuote: string;
  }>;
  evidenceWarning: string | null;
  orderIndex: number;
  lastModified: string;
}

export interface ProjectDocumentDataDto {
  schemaVersion: string;
  project: {
    id: string;
    name: string;
    clientName: string | null;
    category: string | null;
    description: string | null;
    statusLabel: string;
    createdAt: string;
    updatedAt: string;
  };
  brief: {
    id: string;
    analysisId: string;
    executiveSummary: string;
    currentVersionNumber: number;
    sections: ProjectBriefSectionDto[];
    createdAt: string;
    updatedAt: string;
  } | null;
  requirements: Array<{
    id: string;
    reqCode: string;
    title: string;
    description: string;
    category: string;
    classification: "confirmed" | "unclear" | "missing" | "conflicting";
    priority: "high" | "medium" | "low";
  }>;
  clarifications: Array<{
    id: string;
    requirementId: string | null;
    reqCode: string | null;
    title: string;
    classification: string;
    priority: "high" | "medium" | "low";
    reason: string | null;
    question: string;
    clientResponse: string | null;
    resolutionStatus: {
      status: string;
      workflowStatus: string;
      freelancerReviewStatus: string;
    };
  }>;
  checklist: Array<{
    id: string;
    description: string;
    itemType: string;
    priority: "high" | "medium" | "low";
    completed: boolean;
    isCustom: boolean;
  }>;
  evidence: Array<{
    id: string;
    sourceId: string;
    originalQuotation: string;
    sourceTitle: string;
    sourceType: string;
  }>;
  sources: Array<{
    id: string;
    title: string;
    sourceType: string;
    originalFilename: string | null;
  }>;
  statistics: {
    requirements: {
      total: number;
      confirmed: number;
      unclear: number;
      missing: number;
      conflicting: number;
      approved: number;
      reviewed: number;
    };
    clarifications: {
      total: number;
      open: number;
      resolved: number;
      withClientResponse: number;
    };
    checklist: {
      total: number;
      completed: number;
      pending: number;
      custom: number;
      completionRatePercent: number;
    };
    brief: {
      exists: boolean;
      sectionCount: number;
      visibleSectionCount: number;
      customSectionCount: number;
    };
    evidenceCount: number;
    sourceCount: number;
  };
}

export interface DocumentArrangementDto {
  projectId: string;
  selectedSectionIds: string[];
  sectionOrder: string[];
  includeRequirements: boolean;
  includeClarifications: boolean;
  includeChecklist: boolean;
  includeEvidence: boolean;
  includeStatistics: boolean;
  showRequirementIds?: boolean;
  coverVariant?: string;
  tocVariant?: string;
}

export function buildDefaultArrangementFromData(
  data: ProjectDocumentDataDto
): DocumentArrangementDto {
  const sorted = [...(data.brief?.sections ?? [])].sort(
    (a, b) => a.orderIndex - b.orderIndex
  );
  return {
    projectId: data.project.id,
    selectedSectionIds: sorted.filter((s) => s.visible).map((s) => s.sectionId),
    sectionOrder: sorted.map((s) => s.sectionId),
    includeRequirements: true,
    includeClarifications: true,
    includeChecklist: true,
    includeEvidence: true,
    includeStatistics: true,
  };
}

export async function fetchProjectDocumentDataApi(
  projectId: string,
  signal?: AbortSignal
): Promise<ProjectDocumentDataDto> {
  return docApiJson(
    `/api/projects/${encodeURIComponent(projectId)}/document-data`, { signal }
  );
}

export async function fetchProjectVisualPreviewPdf(
  designId: string,
  projectId: string,
  arrangement: DocumentArrangementDto,
  customization?: Partial<DesignCustomizationValuesDto> | null,
  signal?: AbortSignal
): Promise<{
  buffer: ArrayBuffer;
  pageCount: number;
  contentHash: string | null;
  configHash: string | null;
}> {
  const authHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const url = `/api/visual-designs/${encodeURIComponent(designId)}/project-preview.pdf`;
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    signal,
    headers: authHeaders,
    body: JSON.stringify({
      projectId,
      arrangement,
      customization: customization ?? undefined,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Failed to render project preview (${res.status})${errText ? `: ${errText}` : ""}`
    );
  }
  const pageCount = Number(res.headers.get("X-Visual-Page-Count") || "1") || 1;
  const contentHash = res.headers.get("X-Content-Hash");
  const configHash = res.headers.get("X-Preview-Config-Hash");
  const buffer = await res.arrayBuffer();
  return { buffer, pageCount, contentHash, configHash };
}

export class VisualDocumentCreateError extends Error {
  status: number;
  code?: string;
  currentContentHash?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    currentContentHash?: string
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.currentContentHash = currentContentHash;
  }
}

export async function createVisualDocumentApi(input: {
  projectId: string;
  designId: string;
  title?: string;
  arrangement: DocumentArrangementDto;
  customization?: Partial<DesignCustomizationValuesDto> | null;
  expectedContentHash?: string | null;
  expectedConfigHash?: string | null;
  idempotencyKey?: string | null;
}): Promise<{ document: DocumentDto; deduplicated: boolean }> {
  const authHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const res = await fetch("/api/visual-documents", {
    method: "POST",
    credentials: "include",
    headers: authHeaders,
    body: JSON.stringify({
      ...input,
      customization: input.customization ?? undefined,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    document?: DocumentDto;
    deduplicated?: boolean;
    error?: string;
    code?: string;
    currentContentHash?: string;
  };
  if (!res.ok || !payload.document) {
    throw new VisualDocumentCreateError(
      payload.error || `Failed to create document (${res.status})`,
      res.status,
      payload.code,
      payload.currentContentHash
    );
  }
  return {
    document: payload.document,
    deduplicated: Boolean(payload.deduplicated),
  };
}

export async function fetchSavedVisualDocumentPdf(
  documentId: string,
  signal?: AbortSignal
): Promise<{ buffer: ArrayBuffer; pageCount: number }> {
  const authHeaders: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const res = await fetch(
    `/api/documents/${encodeURIComponent(documentId)}/visual-preview.pdf`,
    {
      method: "GET",
      credentials: "include",
      signal,
      headers: authHeaders,
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Failed to load saved visual document (${res.status})${errText ? `: ${errText}` : ""}`
    );
  }
  const pageCount = Number(res.headers.get("X-Visual-Page-Count") || "1") || 1;
  const buffer = await res.arrayBuffer();
  return { buffer, pageCount };
}

export interface VisualDraftTextEditDto {
  pageIndex: number;
  nodeId: string;
  instanceId?: string;
  text: string;
  html?: string;
}

export interface VisualElementGeometryDto {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  rotation?: number;
}

export interface VisualShapePropsDto {
  kind:
    | "rect"
    | "rounded-rect"
    | "circle"
    | "ellipse"
    | "triangle"
    | "diamond"
    | "hexagon"
    | "semicircle"
    | "h-line"
    | "v-line"
    | "dashed-line"
    | "dotted-line"
    | "double-line"
    | "arrow";
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface VisualElementStylePropsDto {
  backgroundColor?: string;
  backgroundGradient?: string;
  color?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  opacity?: number;
  boxShadow?: string;
  textShadow?: string;
  padding?: number;
  textAlign?: "left" | "center" | "right" | "justify";
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: "normal" | "italic";
  fontAxes?: Record<string, number>;
  lineHeight?: number;
  compactText?: boolean;
  frameMask?: "rounded" | "arch" | "circle" | "square";
  imageFit?: "cover" | "contain" | "fill";
  brightness?: number;
  contrast?: number;
  saturation?: number;
  cropX?: number;
  cropY?: number;
  cropScale?: number;
  groupId?: string | null;
}

export interface VisualElementOperationDto {
  op: "insert" | "update" | "delete" | "canvas";
  pageIndex: number;
  instanceId: string;
  elementKind?:
    | "textbox"
    | "heading"
    | "table"
    | "image"
    | "shape"
    | "line"
    | "vector"
    | "component"
    | "frame";
  geometry?: VisualElementGeometryDto;
  html?: string;
  appearanceCss?: string;
  text?: string;
  assetId?: string | null;
  alt?: string;
  shapeProps?: VisualShapePropsDto;
  styleProps?: VisualElementStylePropsDto;
  groupId?: string | null;
  rotation?: number;
  locked?: boolean;
  flowBehavior?: "flowing" | "fixed";
}

export interface VisualPageOperationDto {
  op: "add" | "duplicate" | "delete" | "reorder" | "update_page_meta" | "restore_state";
  targetPageId?: string;
  position?: "before" | "after" | "end";
  templateKind?: "blank" | "content" | "two-column" | "section-header";
  orderedPageIds?: string[];
  pageName?: string;
  newPageId?: string;
  widthPx?: number;
  heightPx?: number;
  backgroundColor?: string;
  restoredPages?: unknown[];
  restoredBodyHtml?: string;
}

export async function updateVisualDocumentDraftApi(
  documentId: string,
  input: {
    title?: string;
    edits: VisualDraftTextEditDto[];
    operations?: VisualElementOperationDto[];
    pageOperations?: VisualPageOperationDto[];
    baseDraftRevision: number;
    skipPdfRender?: boolean;
  }
): Promise<{ document: DocumentDto; pageCount: number; pdfSynced?: boolean }> {
  return docApiJson(
    `/api/documents/${encodeURIComponent(documentId)}/visual-draft`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    }
  );
}

export async function uploadVisualAssetApi(
  documentId: string,
  file: File
): Promise<{
  assetId: string;
  assetKey: string;
  contentType: string;
  dataUri: string;
}> {
  const form = new FormData();
  form.append("file", file);
  return docApiJson(
    `/api/documents/${encodeURIComponent(documentId)}/visual-assets`,
    {
      method: "POST",
      body: form,
    }
  );
}

// ---------- Level 6: Custom Visual Templates ----------

export interface SemanticInformationSelectorDto {
  id: string;
  kind: "section_key" | "record_group" | "custom_sections";
  label: string;
  included: boolean;
  matchKeys?: string[];
  classificationFilter?: string[];
  categoryFilter?: string[];
}

export interface TemplateLayoutConfigurationDto {
  coverVariant?: string;
  tocVariant?: string;
  includeRequirements: boolean;
  includeClarifications: boolean;
  includeChecklist: boolean;
  includeEvidence: boolean;
  includeStatistics: boolean;
  includeCustomSections: boolean;
}

export interface CustomVisualTemplateDto {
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
  informationSelectors: SemanticInformationSelectorDto[];
  sectionOrder: string[];
  appearance: DesignCustomizationValuesDto;
  layoutConfiguration: TemplateLayoutConfigurationDto;
  reusableAssetRefs: string[];
  createdAt: string;
  updatedAt: string;
}

export async function listCustomTemplatesApi(): Promise<{
  templates: CustomVisualTemplateDto[];
  defaultSelectors: SemanticInformationSelectorDto[];
}> {
  return docApiJson("/api/custom-templates");
}

export async function getCustomTemplateApi(
  templateId: string
): Promise<CustomVisualTemplateDto> {
  const data = await docApiJson<{ template: CustomVisualTemplateDto }>(
    `/api/custom-templates/${encodeURIComponent(templateId)}`
  );
  return data.template;
}

export async function createCustomTemplateApi(input: {
  name: string;
  description?: string;
  baseDesignId: string;
  informationSelectors?: SemanticInformationSelectorDto[];
  sectionOrder?: string[];
  appearance?: Partial<DesignCustomizationValuesDto>;
  layoutConfiguration?: Partial<TemplateLayoutConfigurationDto>;
  extractFromProject?: {
    projectId: string;
    arrangement: DocumentArrangementDto;
  };
}): Promise<CustomVisualTemplateDto> {
  const data = await docApiJson<{ template: CustomVisualTemplateDto }>(
    "/api/custom-templates",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  return data.template;
}

export async function updateCustomTemplateApi(
  templateId: string,
  patch: {
    name?: string;
    description?: string;
    informationSelectors?: SemanticInformationSelectorDto[];
    sectionOrder?: string[];
    appearance?: Partial<DesignCustomizationValuesDto>;
    layoutConfiguration?: Partial<TemplateLayoutConfigurationDto>;
  }
): Promise<CustomVisualTemplateDto> {
  const data = await docApiJson<{ template: CustomVisualTemplateDto }>(
    `/api/custom-templates/${encodeURIComponent(templateId)}`,
    {
      method: "PUT",
      body: JSON.stringify(patch),
    }
  );
  return data.template;
}

export async function duplicateCustomTemplateApi(
  templateId: string
): Promise<CustomVisualTemplateDto> {
  const data = await docApiJson<{ template: CustomVisualTemplateDto }>(
    `/api/custom-templates/${encodeURIComponent(templateId)}/duplicate`,
    { method: "POST" }
  );
  return data.template;
}

export async function deleteCustomTemplateApi(templateId: string): Promise<void> {
  await docApiJson(
    `/api/custom-templates/${encodeURIComponent(templateId)}`,
    { method: "DELETE" }
  );
}

export async function deleteDocumentApi(documentId: string): Promise<{ ok: boolean; deletedAssets: number }> {
  return docApiJson(
    `/api/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" }
  );
}

export async function resolveCustomTemplateForProjectApi(
  templateId: string,
  projectId: string
): Promise<{
  template: CustomVisualTemplateDto;
  arrangement: DocumentArrangementDto;
  appearance: DesignCustomizationValuesDto;
  warnings: string[];
}> {
  return docApiJson(
    `/api/custom-templates/${encodeURIComponent(templateId)}/resolve-project`,
    {
      method: "POST",
      body: JSON.stringify({ projectId }),
    }
  );
}

// ---------- Level 7: Export Centre ----------
export type ExportCentreDocFormat = "pdf" | "docx" | "html" | "markdown" | "png";
export type ExportCentreDataFormat = "xlsx" | "csv" | "json";
export type ProjectWorksheetKey =
  | "overview"
  | "requirements"
  | "clarifications"
  | "checklist"
  | "evidence"
  | "brief"
  | "statistics"
  | "sources";
export type CsvCollectionKey =
  | "requirements"
  | "clarifications"
  | "checklist"
  | "evidence";

export interface ExportCentreResultDto {
  assetId: string;
  filename: string;
  contentType: string;
  byteSize: number;
  format: string;
  documentId?: string;
  documentVersionId?: string;
  versionNumber?: number;
  projectId: string;
  draftRevision?: number;
  warnings: string[];
  createdAt: string;
}

export async function exportDocumentCentreApi(
  documentId: string,
  payload: {
    format: ExportCentreDocFormat;
    documentVersionId?: string;
    expectedDraftRevision?: number;
    filename?: string;
    pageRange?: string;
    imageDpi?: 96 | 150 | 200;
    flattenAnnotations?: boolean;
  }
): Promise<ExportCentreResultDto> {
  const data = await docApiJson<{ exportResult: ExportCentreResultDto }>(
    `/api/documents/${encodeURIComponent(documentId)}/export-centre`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.exportResult;
}

export async function exportProjectDataApi(
  projectId: string,
  payload: {
    format: ExportCentreDataFormat;
    filename?: string;
    worksheets?: ProjectWorksheetKey[];
    csvCollections?: CsvCollectionKey[];
  }
): Promise<ExportCentreResultDto> {
  const data = await docApiJson<{ exportResult: ExportCentreResultDto }>(
    `/api/projects/${encodeURIComponent(projectId)}/export-data`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.exportResult;
}

export async function exportBundleApi(payload: {
  projectId: string;
  documentId?: string;
  documentVersionId?: string;
  expectedDraftRevision?: number;
  filename?: string;
  documentFormats?: ExportCentreDocFormat[];
  projectDataFormats?: ExportCentreDataFormat[];
  pageRange?: string;
  imageDpi?: 96 | 150 | 200;
  worksheets?: ProjectWorksheetKey[];
  csvCollections?: CsvCollectionKey[];
}): Promise<ExportCentreResultDto> {
  const data = await docApiJson<{ exportResult: ExportCentreResultDto }>(
    `/api/export-centre/bundle`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.exportResult;
}

export async function downloadExportCentreAsset(
  assetId: string,
  filename: string
): Promise<void> {
  const authHeaders: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      authHeaders.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const res = await fetch(
    `/api/export-centre/downloads/${encodeURIComponent(assetId)}`,
    {
      credentials: "include",
      headers: authHeaders,
    }
  );
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new Error(errJson?.error || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Level 8: Persistent Version History ----------
export interface VersionDiffChangeDto {
  id: string;
  category: "text" | "formatting" | "elements" | "geometry" | "pages";
  changeKind: string;
  pageNumber?: number;
  pageId?: string;
  elementId?: string;
  label: string;
  before?: string;
  after?: string;
}

export interface VisualVersionComparisonDto {
  editorType: "native";
  leftVersion: DocumentVersionDto;
  rightVersion: DocumentVersionDto;
  summary: {
    total: number;
    text: number;
    formatting: number;
    elements: number;
    geometry: number;
    pages: number;
  };
  changes: VersionDiffChangeDto[];
  uncertainMatches: string[];
}

export async function createDocumentVersionApi(
  documentId: string,
  payload: {
    versionName: string;
    versionDescription?: string;
    expectedDraftRevision?: number;
  }
): Promise<{ version: DocumentVersionDto; document: DocumentDto }> {
  return docApiJson<{ version: DocumentVersionDto; document: DocumentDto }>(
    `/api/documents/${encodeURIComponent(documentId)}/versions`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchHistoricalVersionPdf(
  documentId: string,
  versionId: string
): Promise<ArrayBuffer> {
  const { buffer } = await fetchAuthorizedBinary(
    `/api/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/pdf`,
    { expectPdf: true }
  );
  return buffer;
}

export async function compareVisualDocumentVersionsApi(
  documentId: string,
  leftVersionId: string,
  rightVersionId: string
): Promise<VisualVersionComparisonDto> {
  const data = await docApiJson<{ comparison: VisualVersionComparisonDto }>(
    `/api/documents/${encodeURIComponent(documentId)}/versions/compare`,
    {
      method: "POST",
      body: JSON.stringify({ leftVersionId, rightVersionId }),
    }
  );
  return data.comparison;
}

export async function restoreVisualDocumentVersionApi(
  documentId: string,
  versionId: string,
  payload?: {
    expectedDraftRevision?: number;
    createRecoveryCheckpoint?: boolean;
  }
): Promise<{
  document: DocumentDto;
  restoredVersion: DocumentVersionDto;
  recoveryCheckpointVersion: DocumentVersionDto | null;
  hadUnsnapshottedChanges: boolean;
}> {
  return docApiJson(
    `/api/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/restore`,
    {
      method: "POST",
      body: JSON.stringify(payload || {}),
    }
  );
}
