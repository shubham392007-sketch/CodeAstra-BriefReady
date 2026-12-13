import crypto from "node:crypto";
import { getDb, withTransaction } from "../db.js";
import {
  getAuthorizedDocument,
  serializeVersion,
  type DocumentVersionRow,
} from "./documentService.js";
import { readFileAssetBuffer, saveFileAsset } from "./storage.js";
import { SCHEMA_VERSION } from "./types.js";
import {
  buildFullHtmlFromSnapshot,
  VISUAL_DOCUMENT_FORMAT,
  type VisualDocumentRepresentationV1,
  type VisualEditableElement,
  type VisualEditablePage,
} from "./visualDocumentService.js";
import { renderVisualDesignPdfBuffer } from "./visualTemplateRenderer.js";

export class VisualVersionError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface VersionDiffChange {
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

export interface VisualVersionComparisonResult {
  editorType: "native";
  leftVersion: ReturnType<typeof serializeVersion>;
  rightVersion: ReturnType<typeof serializeVersion>;
  summary: {
    total: number;
    text: number;
    formatting: number;
    elements: number;
    geometry: number;
    pages: number;
  };
  changes: VersionDiffChange[];
  uncertainMatches: string[];
}

function sanitizeVersionText(raw: string | undefined, maxLen: number): string {
  return String(raw ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function collectReferencedAssetIds(
  rep: VisualDocumentRepresentationV1,
  pdfAssetId?: string | null
): string[] {
  const ids = new Set<string>();
  if (pdfAssetId) ids.add(pdfAssetId);
  for (const page of rep.editablePages || []) {
    for (const el of page.elements || []) {
      if (el.assetId) ids.add(el.assetId);
    }
  }
  return Array.from(ids);
}

export function computeVisualContentHash(
  title: string,
  rep: VisualDocumentRepresentationV1
): string {
  const canonical = JSON.stringify({
    title,
    editablePages: rep.editablePages,
    appearance: rep.appearance,
    renderedBodyHtml: rep.snapshot?.renderedBodyHtml || "",
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

async function ensurePdfAssetForRepresentation(input: {
  ownerId: string;
  projectId: string;
  title: string;
  rep: VisualDocumentRepresentationV1;
  existingPdfAssetId?: string | null;
  forceRender?: boolean;
}): Promise<string> {
  if (!input.forceRender && input.existingPdfAssetId && !input.rep.pdfNeedsSync) {
    try {
      await readFileAssetBuffer(input.existingPdfAssetId);
      return input.existingPdfAssetId;
    } catch {
      // regenerate below
    }
  }
  const fullHtml = buildFullHtmlFromSnapshot(input.rep);
  const pdfBuf = await renderVisualDesignPdfBuffer(fullHtml, input.rep.appearance);
  const saved = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: input.projectId,
    buffer: pdfBuf,
    contentType: "application/pdf",
    originalFilename: `${input.title.replace(/[^a-zA-Z0-9_-]+/g, "-") || "document"}.pdf`,
  });
  return saved.id;
}

export async function createVisualDocumentVersion(input: {
  documentId: string;
  ownerId: string;
  createdBy: string;
  versionName: string;
  versionDescription?: string;
  expectedDraftRevision?: number;
}) {
  const auth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!auth) throw new VisualVersionError(404, "Document not found.");
  if (auth === "forbidden") throw new VisualVersionError(403, "Access denied.");
  if (!auth.draftRow) throw new VisualVersionError(404, "Document draft missing.");

  if (
    input.expectedDraftRevision !== undefined &&
    input.expectedDraftRevision !== auth.draftRow.revision_counter
  ) {
    throw new VisualVersionError(
      409,
      `Draft revision conflict: expected ${input.expectedDraftRevision}, current is ${auth.draftRow.revision_counter}.`
    );
  }

  const nativeJson = auth.document.draft?.nativeJson as
    | VisualDocumentRepresentationV1
    | undefined;
  if (!nativeJson || nativeJson.format !== VISUAL_DOCUMENT_FORMAT) {
    throw new VisualVersionError(
      422,
      "Document does not contain a saved visual draft."
    );
  }

  const versionName =
    sanitizeVersionText(input.versionName, 120) || "Manual Snapshot";
  const versionDescription = sanitizeVersionText(input.versionDescription, 500);

  const syncedRep: VisualDocumentRepresentationV1 = {
    ...nativeJson,
    pdfNeedsSync: false,
  };

  const pdfAssetId = await ensurePdfAssetForRepresentation({
    ownerId: input.ownerId,
    projectId: auth.row.project_id,
    title: auth.row.title,
    rep: nativeJson,
    existingPdfAssetId: auth.draftRow.draft_pdf_asset_id,
  });

  const referencedAssets = collectReferencedAssetIds(syncedRep, pdfAssetId);
  const contentHash = computeVisualContentHash(auth.row.title, syncedRep);
  const pageCount = Math.max(1, syncedRep.editablePages?.length || 1);
  const now = new Date().toISOString();
  const versionId = `docv_${crypto.randomUUID().slice(0, 12)}`;
  const db = getDb();

  await withTransaction(async (tx) => {
    const maxRow = (await tx
      .prepare(
        "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM document_versions WHERE document_id = ?"
      )
      .get(auth.row.id)) as { max_ver: number };
    const nextVer = maxRow.max_ver + 1;

    await tx.prepare(
      `INSERT INTO document_versions (
        id, document_id, version_number, parent_version_id, restored_from_version_id,
        change_type, change_summary, revision_instruction, native_json, pdf_asset_id,
        template_version_id, theme_snapshot_json, page_configuration_snapshot_json,
        evidence_snapshot_json, referenced_asset_ids_json, schema_version, content_hash,
        version_name, version_description, source_draft_revision, document_title_snapshot,
        page_count_snapshot, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      versionId,
      auth.row.id,
      nextVer,
      auth.row.current_version_id,
      null,
      "manual_save",
      versionDescription ? `${versionName}: ${versionDescription}` : versionName,
      null,
      JSON.stringify(syncedRep),
      pdfAssetId,
      auth.row.template_version_id,
      auth.draftRow!.theme_configuration_json,
      auth.draftRow!.page_configuration_json,
      auth.draftRow!.evidence_mappings_json,
      JSON.stringify(referencedAssets),
      SCHEMA_VERSION,
      contentHash,
      versionName,
      versionDescription || null,
      auth.draftRow!.revision_counter,
      auth.row.title,
      pageCount,
      input.createdBy,
      now
    );

    await tx.prepare(
      `UPDATE document_drafts
       SET base_version_id = ?, draft_pdf_asset_id = ?, native_json = ?, updated_by = ?, updated_at = ?
       WHERE document_id = ?`
    ).run(
      versionId,
      pdfAssetId,
      JSON.stringify(syncedRep),
      input.createdBy,
      now,
      auth.row.id
    );

    await tx.prepare(
      "UPDATE documents SET current_version_id = ?, status = 'saved', updated_at = ? WHERE id = ?"
    ).run(versionId, now, auth.row.id);
  });

  const verRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ?")
    .get(versionId)) as unknown as DocumentVersionRow;
  const refreshed = await getAuthorizedDocument(auth.row.id, input.ownerId);
  return {
    version: serializeVersion(verRow),
    document: refreshed && refreshed !== "forbidden" ? refreshed.document : auth.document,
  };
}

export async function getHistoricalVersionPdf(
  documentId: string,
  versionId: string,
  ownerId: string
): Promise<{ buffer: Buffer; filename: string; versionNumber: number }> {
  const auth = await getAuthorizedDocument(documentId, ownerId);
  if (!auth) throw new VisualVersionError(404, "Document not found.");
  if (auth === "forbidden") throw new VisualVersionError(403, "Access denied.");

  const db = getDb();
  const verRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(versionId, auth.row.id)) as DocumentVersionRow | undefined;
  if (!verRow) throw new VisualVersionError(404, "Version not found.");

  const title = verRow.document_title_snapshot || auth.row.title;
  const fname = `${title.replace(/[^a-zA-Z0-9_-]+/g, "-") || "document"}-v${verRow.version_number}.pdf`;

  if (verRow.pdf_asset_id) {
    try {
      const { buffer } = await readFileAssetBuffer(verRow.pdf_asset_id);
      return { buffer, filename: fname, versionNumber: verRow.version_number };
    } catch {
      // regenerate exclusively from immutable native_json below
    }
  }

  const verNative = verRow.native_json
    ? (JSON.parse(verRow.native_json) as VisualDocumentRepresentationV1)
    : null;
  if (!verNative || verNative.format !== VISUAL_DOCUMENT_FORMAT) {
    throw new VisualVersionError(404, "Historical PDF snapshot unavailable.");
  }

  const fullHtml = buildFullHtmlFromSnapshot(verNative);
  const buffer = await renderVisualDesignPdfBuffer(fullHtml, verNative.appearance);
  return { buffer, filename: fname, versionNumber: verRow.version_number };
}

function normalizePlainText(el: VisualEditableElement): string {
  const raw = el.html
    ? el.html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
        .replace(/<[^>]+>/g, "")
    : el.text || "";
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractFormattingSignature(el: VisualEditableElement): Record<string, string> {
  const html = el.html || "";
  const style = el.style || "";
  const sig: Record<string, string> = {};

  const ff = /font-family\s*:\s*([^;"]+)/i.exec(html + ";" + style);
  if (ff) sig.fontFamily = ff[1].trim().replace(/['"]/g, "");

  const fs = /font-size\s*:\s*([^;"]+)/i.exec(html + ";" + style);
  if (fs) sig.fontSize = fs[1].trim();

  const fw = /font-weight\s*:\s*([^;"]+)/i.exec(html + ";" + style);
  const hasBold = /<(strong|b)\b/i.test(html) || Boolean(fw);
  if (hasBold) sig.weight = fw ? fw[1].trim() : "bold";

  const hasItalic = /<(em|i)\b/i.test(html) || /font-style\s*:\s*italic/i.test(html + style);
  if (hasItalic) sig.italic = "true";

  const hasUnderline = /<u\b/i.test(html) || /text-decoration[^;"]*underline/i.test(html + style);
  if (hasUnderline) sig.underline = "true";

  const col = /color\s*:\s*(#[0-9a-fA-F]{3,8}|rgb\([^)]+\))/i.exec(html + ";" + style);
  if (col) sig.color = col[1].toLowerCase();

  const align = /text-align\s*:\s*(left|center|right|justify)/i.exec(html + ";" + style);
  if (align) sig.align = align[1].toLowerCase();

  if (/<ul\b/i.test(html)) sig.list = "bullet";
  else if (/<ol\b/i.test(html)) sig.list = "ordered";

  return sig;
}

function extractHyperlinks(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = (m[1] || m[2] || "").trim();
    if (href) out.push(href);
  }
  return out.sort();
}

function elementKey(el: VisualEditableElement, idx: number): { key: string; certain: boolean } {
  if (el.instanceId) return { key: `inst:${el.instanceId}`, certain: true };
  if (el.nodeId) return { key: `node:${el.nodeId}`, certain: true };
  return { key: `idx:${idx}`, certain: false };
}

function pageKey(p: VisualEditablePage, idx: number): { key: string; certain: boolean } {
  if (p.pageId) return { key: `pid:${p.pageId}`, certain: true };
  if (p.sourcePageNodeId) return { key: `src:${p.sourcePageNodeId}:${idx}`, certain: false };
  return { key: `pidx:${idx}`, certain: false };
}

export async function compareVisualDocumentVersions(input: {
  documentId: string;
  ownerId: string;
  leftVersionId: string;
  rightVersionId: string;
}): Promise<VisualVersionComparisonResult> {
  const auth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!auth) throw new VisualVersionError(404, "Document not found.");
  if (auth === "forbidden") throw new VisualVersionError(403, "Access denied.");

  const db = getDb();
  const leftRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.leftVersionId, auth.row.id)) as DocumentVersionRow | undefined;
  const rightRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.rightVersionId, auth.row.id)) as DocumentVersionRow | undefined;

  if (!leftRow || !rightRow) {
    throw new VisualVersionError(
      404,
      "One or both versions do not exist for this document."
    );
  }

  const leftRep = leftRow.native_json
    ? (JSON.parse(leftRow.native_json) as VisualDocumentRepresentationV1)
    : null;
  const rightRep = rightRow.native_json
    ? (JSON.parse(rightRow.native_json) as VisualDocumentRepresentationV1)
    : null;

  if (!leftRep || !rightRep) {
    throw new VisualVersionError(
      422,
      "Both versions must be native visual documents for structured comparison."
    );
  }

  const changes: VersionDiffChange[] = [];
  const uncertainMatches: string[] = [];
  let cid = 0;
  const nextId = () => `chg_${++cid}`;

  const leftPages = [...(leftRep.editablePages || [])].sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  const rightPages = [...(rightRep.editablePages || [])].sort(
    (a, b) => a.pageIndex - b.pageIndex
  );

  const leftPageMap = new Map<string, { page: VisualEditablePage; pos: number }>();
  const rightPageMap = new Map<string, { page: VisualEditablePage; pos: number }>();

  leftPages.forEach((p, i) => {
    const pk = pageKey(p, i);
    if (!pk.certain) {
      uncertainMatches.push(`Left page ${i + 1} lacks stable pageId; matched conservatively.`);
    }
    leftPageMap.set(pk.key, { page: p, pos: i });
  });
  rightPages.forEach((p, i) => {
    const pk = pageKey(p, i);
    if (!pk.certain) {
      uncertainMatches.push(`Right page ${i + 1} lacks stable pageId; matched conservatively.`);
    }
    rightPageMap.set(pk.key, { page: p, pos: i });
  });

  // Page additions / removals / reordering / dimensions
  for (const [key, rInfo] of rightPageMap.entries()) {
    const lInfo = leftPageMap.get(key);
    if (!lInfo) {
      changes.push({
        id: nextId(),
        category: "pages",
        changeKind: "page_added",
        pageNumber: rInfo.pos + 1,
        pageId: rInfo.page.pageId,
        label: `Page ${rInfo.pos + 1} (${rInfo.page.pageName}) added`,
        after: `Page ${rInfo.pos + 1}`,
      });
    } else {
      if (lInfo.pos !== rInfo.pos) {
        changes.push({
          id: nextId(),
          category: "pages",
          changeKind: "page_reordered",
          pageNumber: rInfo.pos + 1,
          pageId: rInfo.page.pageId,
          label: `Page "${rInfo.page.pageName}" moved from position ${lInfo.pos + 1} to ${rInfo.pos + 1}`,
          before: `Position ${lInfo.pos + 1}`,
          after: `Position ${rInfo.pos + 1}`,
        });
      }
      if (
        lInfo.page.widthPx !== rInfo.page.widthPx ||
        lInfo.page.heightPx !== rInfo.page.heightPx
      ) {
        changes.push({
          id: nextId(),
          category: "pages",
          changeKind: "page_dimensions_changed",
          pageNumber: rInfo.pos + 1,
          pageId: rInfo.page.pageId,
          label: `Page ${rInfo.pos + 1} dimensions changed`,
          before: `${lInfo.page.widthPx ?? "?"}x${lInfo.page.heightPx ?? "?"}`,
          after: `${rInfo.page.widthPx ?? "?"}x${rInfo.page.heightPx ?? "?"}`,
        });
      }
    }
  }
  for (const [key, lInfo] of leftPageMap.entries()) {
    if (!rightPageMap.has(key)) {
      changes.push({
        id: nextId(),
        category: "pages",
        changeKind: "page_removed",
        pageNumber: lInfo.pos + 1,
        pageId: lInfo.page.pageId,
        label: `Page ${lInfo.pos + 1} (${lInfo.page.pageName}) removed`,
        before: `Page ${lInfo.pos + 1}`,
      });
    }
  }

  // Element-level comparison across all matched pages (or matching instanceId across moved pages)
  const leftElMap = new Map<
    string,
    { el: VisualEditableElement; pageNum: number; pageId?: string }
  >();
  const rightElMap = new Map<
    string,
    { el: VisualEditableElement; pageNum: number; pageId?: string }
  >();

  leftPages.forEach((p, pIdx) => {
    (p.elements || []).forEach((el, eIdx) => {
      const ek = elementKey(el, eIdx);
      const fullKey = el.instanceId ? ek.key : `${pageKey(p, pIdx).key}:${ek.key}`;
      leftElMap.set(fullKey, { el, pageNum: pIdx + 1, pageId: p.pageId });
    });
  });
  rightPages.forEach((p, pIdx) => {
    (p.elements || []).forEach((el, eIdx) => {
      const ek = elementKey(el, eIdx);
      const fullKey = el.instanceId ? ek.key : `${pageKey(p, pIdx).key}:${ek.key}`;
      rightElMap.set(fullKey, { el, pageNum: pIdx + 1, pageId: p.pageId });
    });
  });

  for (const [key, rItem] of rightElMap.entries()) {
    const lItem = leftElMap.get(key);
    const rEl = rItem.el;
    if (!lItem) {
      const previewTxt = normalizePlainText(rEl).slice(0, 80);
      changes.push({
        id: nextId(),
        category: "elements",
        changeKind: "element_added",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Added ${rEl.elementKind || rEl.type} on page ${rItem.pageNum}`,
        after: previewTxt || rEl.alt || rEl.elementKind || rEl.type,
      });
      if (previewTxt) {
        changes.push({
          id: nextId(),
          category: "text",
          changeKind: "text_added",
          pageNumber: rItem.pageNum,
          pageId: rItem.pageId,
          elementId: rEl.instanceId || rEl.nodeId,
          label: `Added text on page ${rItem.pageNum}`,
          after: previewTxt,
        });
      }
      continue;
    }

    const lEl = lItem.el;
    const lText = normalizePlainText(lEl);
    const rText = normalizePlainText(rEl);
    if (lText !== rText) {
      const kindLabel =
        rEl.elementKind === "heading" || /<h[1-4]\b/i.test(rEl.html || "")
          ? "Heading"
          : rEl.elementKind === "table" || /<table\b/i.test(rEl.html || "")
          ? "Table content"
          : /<li\b/i.test(rEl.html || "")
          ? "List content"
          : "Text";
      changes.push({
        id: nextId(),
        category: "text",
        changeKind: !lText ? "text_added" : !rText ? "text_removed" : "text_modified",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `${kindLabel} modified on page ${rItem.pageNum}`,
        before: lText.slice(0, 140),
        after: rText.slice(0, 140),
      });
    }

    // Formatting differences
    const lFmt = extractFormattingSignature(lEl);
    const rFmt = extractFormattingSignature(rEl);
    const fmtKeys = new Set([...Object.keys(lFmt), ...Object.keys(rFmt)]);
    const fmtDiffs: string[] = [];
    for (const fk of fmtKeys) {
      if (lFmt[fk] !== rFmt[fk]) {
        fmtDiffs.push(`${fk}: ${lFmt[fk] ?? "default"} -> ${rFmt[fk] ?? "default"}`);
      }
    }
    if (fmtDiffs.length > 0) {
      changes.push({
        id: nextId(),
        category: "formatting",
        changeKind: "formatting_changed",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Formatting updated on page ${rItem.pageNum}`,
        before: fmtDiffs.join("; "),
      });
    }

    // Hyperlink / image / shape changes
    const lLinks = extractHyperlinks(lEl.html || "");
    const rLinks = extractHyperlinks(rEl.html || "");
    if (JSON.stringify(lLinks) !== JSON.stringify(rLinks)) {
      changes.push({
        id: nextId(),
        category: "elements",
        changeKind: "hyperlink_changed",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Hyperlinks changed on page ${rItem.pageNum}`,
        before: lLinks.join(", ") || "none",
        after: rLinks.join(", ") || "none",
      });
    }
    if (lEl.assetId !== rEl.assetId) {
      changes.push({
        id: nextId(),
        category: "elements",
        changeKind: "image_replaced",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Image asset replaced on page ${rItem.pageNum}`,
        before: lEl.assetId || "none",
        after: rEl.assetId || "none",
      });
    }
    if (JSON.stringify(lEl.shapeProps || null) !== JSON.stringify(rEl.shapeProps || null)) {
      changes.push({
        id: nextId(),
        category: "elements",
        changeKind: "shape_changed",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Shape properties changed on page ${rItem.pageNum}`,
      });
    }

    // Geometry / lock / rotation changes
    const lg = lEl.geometry;
    const rg = rEl.geometry;
    const geomDiffs: string[] = [];
    if (lg && rg) {
      if (Math.round(lg.x) !== Math.round(rg.x) || Math.round(lg.y) !== Math.round(rg.y)) {
        geomDiffs.push(`pos (${Math.round(lg.x)},${Math.round(lg.y)}) -> (${Math.round(rg.x)},${Math.round(rg.y)})`);
      }
      if (Math.round(lg.width) !== Math.round(rg.width) || Math.round(lg.height) !== Math.round(rg.height)) {
        geomDiffs.push(`size ${Math.round(lg.width)}x${Math.round(lg.height)} -> ${Math.round(rg.width)}x${Math.round(rg.height)}`);
      }
      if (lg.zIndex !== rg.zIndex) {
        geomDiffs.push(`zIndex ${lg.zIndex} -> ${rg.zIndex}`);
      }
      if ((lg.rotation || 0) !== (rg.rotation || 0)) {
        geomDiffs.push(`rotation ${lg.rotation || 0} -> ${rg.rotation || 0}`);
      }
    }
    if (Boolean(lEl.locked) !== Boolean(rEl.locked)) {
      geomDiffs.push(`locked ${Boolean(lEl.locked)} -> ${Boolean(rEl.locked)}`);
    }
    if (geomDiffs.length > 0) {
      changes.push({
        id: nextId(),
        category: "geometry",
        changeKind: "geometry_changed",
        pageNumber: rItem.pageNum,
        pageId: rItem.pageId,
        elementId: rEl.instanceId || rEl.nodeId,
        label: `Layout geometry changed on page ${rItem.pageNum}`,
        after: geomDiffs.join("; "),
      });
    }
  }

  for (const [key, lItem] of leftElMap.entries()) {
    if (!rightElMap.has(key)) {
      const lEl = lItem.el;
      const previewTxt = normalizePlainText(lEl).slice(0, 80);
      changes.push({
        id: nextId(),
        category: "elements",
        changeKind: "element_removed",
        pageNumber: lItem.pageNum,
        pageId: lItem.pageId,
        elementId: lEl.instanceId || lEl.nodeId,
        label: `Removed ${lEl.elementKind || lEl.type} from page ${lItem.pageNum}`,
        before: previewTxt || lEl.alt || lEl.elementKind || lEl.type,
      });
      if (previewTxt) {
        changes.push({
          id: nextId(),
          category: "text",
          changeKind: "text_removed",
          pageNumber: lItem.pageNum,
          pageId: lItem.pageId,
          elementId: lEl.instanceId || lEl.nodeId,
          label: `Removed text from page ${lItem.pageNum}`,
          before: previewTxt,
        });
      }
    }
  }

  return {
    editorType: "native",
    leftVersion: serializeVersion(leftRow),
    rightVersion: serializeVersion(rightRow),
    summary: {
      total: changes.length,
      text: changes.filter((c) => c.category === "text").length,
      formatting: changes.filter((c) => c.category === "formatting").length,
      elements: changes.filter((c) => c.category === "elements").length,
      geometry: changes.filter((c) => c.category === "geometry").length,
      pages: changes.filter((c) => c.category === "pages").length,
    },
    changes,
    uncertainMatches: Array.from(new Set(uncertainMatches)),
  };
}

export async function restoreVisualDocumentVersion(input: {
  documentId: string;
  versionId: string;
  ownerId: string;
  restoredBy: string;
  expectedDraftRevision?: number;
  createRecoveryCheckpoint?: boolean;
}) {
  const auth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!auth) throw new VisualVersionError(404, "Document not found.");
  if (auth === "forbidden") throw new VisualVersionError(403, "Access denied.");
  if (!auth.draftRow) throw new VisualVersionError(404, "Document draft missing.");

  if (
    input.expectedDraftRevision !== undefined &&
    input.expectedDraftRevision !== auth.draftRow.revision_counter
  ) {
    throw new VisualVersionError(
      409,
      `Draft revision conflict: expected ${input.expectedDraftRevision}, current is ${auth.draftRow.revision_counter}.`
    );
  }

  const db = getDb();
  const targetRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ? AND document_id = ?")
    .get(input.versionId, auth.row.id)) as DocumentVersionRow | undefined;
  if (!targetRow) throw new VisualVersionError(404, "Target version not found.");

  const targetNative = targetRow.native_json
    ? (JSON.parse(targetRow.native_json) as VisualDocumentRepresentationV1)
    : null;
  if (!targetNative || targetNative.format !== VISUAL_DOCUMENT_FORMAT) {
    throw new VisualVersionError(
      422,
      "Target version does not contain a visual document representation."
    );
  }

  // Detect unsnapshotted changes on current working draft
  let recoveryCheckpointVersion: ReturnType<typeof serializeVersion> | null = null;
  let hadUnsnapshottedChanges = false;
  const currentNative = auth.document.draft?.nativeJson as
    | VisualDocumentRepresentationV1
    | undefined;
  const latestVerRow = (await db
    .prepare(
      "SELECT * FROM document_versions WHERE document_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(auth.row.id)) as DocumentVersionRow | undefined;

  if (currentNative && currentNative.format === VISUAL_DOCUMENT_FORMAT && latestVerRow) {
    const currentHash = computeVisualContentHash(auth.row.title, currentNative);
    const latestTitle = latestVerRow.document_title_snapshot || auth.row.title;
    if (
      currentHash !== latestVerRow.content_hash ||
      auth.row.title !== latestTitle
    ) {
      hadUnsnapshottedChanges = true;
      if (input.createRecoveryCheckpoint !== false) {
        const cp = await createVisualDocumentVersion({
          documentId: auth.row.id,
          ownerId: input.ownerId,
          createdBy: input.restoredBy,
          versionName: "Pre-restore recovery checkpoint",
          versionDescription: `Saved automatically before restoring v${targetRow.version_number}`,
          expectedDraftRevision: auth.draftRow.revision_counter,
        });
        recoveryCheckpointVersion = cp.version;
      }
    }
  }

  const restoredTitle = targetRow.document_title_snapshot || auth.row.title;
  const restoredNative: VisualDocumentRepresentationV1 = {
    ...targetNative,
    pdfNeedsSync: false,
  };
  const restoredPdfAssetId = await ensurePdfAssetForRepresentation({
    ownerId: input.ownerId,
    projectId: auth.row.project_id,
    title: restoredTitle,
    rep: restoredNative,
    existingPdfAssetId: targetRow.pdf_asset_id,
  });

  const referencedAssets = collectReferencedAssetIds(restoredNative, restoredPdfAssetId);
  const contentHash = computeVisualContentHash(restoredTitle, restoredNative);
  const pageCount = Math.max(1, restoredNative.editablePages?.length || 1);
  const now = new Date().toISOString();

  const newVersionId = `docv_${crypto.randomUUID().slice(0, 12)}`;
  await withTransaction(async (tx) => {
    const draftNow = (await tx
      .prepare("SELECT revision_counter FROM document_drafts WHERE document_id = ?")
      .get(auth.row.id)) as { revision_counter: number };
    const newDraftRev = draftNow.revision_counter + 1;
    const maxRow = (await tx
      .prepare(
        "SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM document_versions WHERE document_id = ?"
      )
      .get(auth.row.id)) as { max_ver: number };
    const nextVer = maxRow.max_ver + 1;
    const versionName = `Restored from v${targetRow.version_number}`;

    await tx.prepare(
      `INSERT INTO document_versions (
        id, document_id, version_number, parent_version_id, restored_from_version_id,
        change_type, change_summary, revision_instruction, native_json, pdf_asset_id,
        template_version_id, theme_snapshot_json, page_configuration_snapshot_json,
        evidence_snapshot_json, referenced_asset_ids_json, schema_version, content_hash,
        version_name, version_description, source_draft_revision, document_title_snapshot,
        page_count_snapshot, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newVersionId,
      auth.row.id,
      nextVer,
      latestVerRow?.id ?? auth.row.current_version_id,
      targetRow.id,
      "restore",
      versionName,
      null,
      JSON.stringify(restoredNative),
      restoredPdfAssetId,
      targetRow.template_version_id,
      targetRow.theme_snapshot_json,
      targetRow.page_configuration_snapshot_json,
      targetRow.evidence_snapshot_json,
      JSON.stringify(referencedAssets),
      SCHEMA_VERSION,
      contentHash,
      versionName,
      targetRow.version_name
        ? `Restored "${targetRow.version_name}" (v${targetRow.version_number})`
        : `Restored v${targetRow.version_number}`,
      newDraftRev,
      restoredTitle,
      pageCount,
      input.restoredBy,
      now
    );

    await tx.prepare(
      `UPDATE document_drafts
       SET base_version_id = ?, revision_counter = ?, native_json = ?, draft_pdf_asset_id = ?,
           theme_configuration_json = ?, page_configuration_json = ?, evidence_mappings_json = ?,
           updated_by = ?, updated_at = ?
       WHERE document_id = ?`
    ).run(
      newVersionId,
      newDraftRev,
      JSON.stringify(restoredNative),
      restoredPdfAssetId,
      targetRow.theme_snapshot_json,
      targetRow.page_configuration_snapshot_json,
      targetRow.evidence_snapshot_json,
      input.restoredBy,
      now,
      auth.row.id
    );

    await tx.prepare(
      "UPDATE documents SET title = ?, current_version_id = ?, status = 'saved', updated_at = ? WHERE id = ?"
    ).run(restoredTitle, newVersionId, now, auth.row.id);
  });

  const restoredVerRow = (await db
    .prepare("SELECT * FROM document_versions WHERE id = ?")
    .get(newVersionId)) as unknown as DocumentVersionRow;
  const refreshed = await getAuthorizedDocument(auth.row.id, input.ownerId);

  return {
    document: refreshed && refreshed !== "forbidden" ? refreshed.document : auth.document,
    restoredVersion: serializeVersion(restoredVerRow),
    recoveryCheckpointVersion,
    hadUnsnapshottedChanges,
  };
}
