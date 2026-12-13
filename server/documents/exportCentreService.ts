import { documentFontName, documentWordFonts, checkRenderingFonts, fulfillRenderingFont, renderingFontCss, standaloneFontAssets } from "./runtimeFontCatalog.js";
import crypto from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { PDFDocument } from "pdf-lib";
import {
  getSharedChromiumBrowser,
  renderVisualDesignPdfBuffer,
} from "./visualTemplateRenderer.js";
import { renderVisualDocToDocxGeometryAware } from "./visualDocxRenderer.js";
import {
  ProjectDocumentDataService,
  type ProjectDocumentData,
} from "../services/projectDocumentDataService.js";
import { getAuthorizedDocument, getDocumentVersion } from "./documentService.js";
import { readFileAssetBuffer, saveFileAsset } from "./storage.js";
import {
  buildFullHtmlFromSnapshot,
  sanitizeVisualCss,
  sanitizeVisualHtml,
  VISUAL_DOCUMENT_FORMAT,
  type VisualDocumentRepresentationV1,
  type VisualEditableElement,
} from "./visualDocumentService.js";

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

export class ExportCentreError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface ExportCentreResult {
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

export function sanitizeExportFilename(
  raw: string | undefined,
  fallback: string,
  requiredExt?: string
): string {
  const base = (raw || fallback)
    .replace(/[/\\:*?"<>|\x00-\x1f\x7f]+/g, "-")
    .replace(/\.\.+/g, ".")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const clean = base || fallback;
  if (!requiredExt) return clean;
  const dotExt = requiredExt.startsWith(".") ? requiredExt : `.${requiredExt}`;
  return clean.toLowerCase().endsWith(dotExt.toLowerCase())
    ? clean
    : `${clean.replace(/\.(pdf|docx|html|md|markdown|png|zip|xlsx|csv|json)$/i, "")}${dotExt}`;
}

export function sanitizeSpreadsheetCell(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const trimmed = rangeStr.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const tokens = trimmed.split(",").map((t) => t.trim());
  const selected = new Set<number>();
  for (const token of tokens) {
    if (!token) {
      throw new ExportCentreError(400, "Invalid page range: empty segment.");
    }
    const singleMatch = /^(\d+)$/.exec(token);
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (singleMatch) {
      const pageNum = Number.parseInt(singleMatch[1], 10);
      if (pageNum < 1 || pageNum > totalPages) {
        throw new ExportCentreError(
          400,
          `Page ${pageNum} is out of bounds (1-${totalPages}).`
        );
      }
      selected.add(pageNum - 1);
    } else if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (start < 1 || end < start || end > totalPages) {
        throw new ExportCentreError(
          400,
          `Page range "${token}" is invalid for ${totalPages} page(s).`
        );
      }
      for (let p = start; p <= end; p++) {
        selected.add(p - 1);
      }
    } else {
      throw new ExportCentreError(
        400,
        `Invalid page range token "${token}". Use e.g. "1-3,5".`
      );
    }
  }
  if (selected.size === 0) {
    throw new ExportCentreError(400, "Page range selected zero pages.");
  }
  return Array.from(selected).sort((a, b) => a - b);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface InlineRunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  href?: string;
  font?: string;
}

function parseHexColor(styleAttr: string): string | undefined {
  const m = /color\s*:\s*#([0-9a-fA-F]{6})\b/i.exec(styleAttr);
  return m ? m[1].toUpperCase() : undefined;
}

function parseInlineHtmlToRuns(
  html: string,
  inherited: InlineRunStyle = {}
): Array<TextRun | ExternalHyperlink> {
  const runs: Array<TextRun | ExternalHyperlink> = [];
  const tokenRegex =
    /(<br\s*\/?>|<\/?(?:strong|b|em|i|u|s|del|strike|span|a|code)(?:\s+[^>]*)?>)/gi;
  const parts = html.split(tokenRegex);
  const stack: InlineRunStyle[] = [{ ...inherited }];

  const currentStyle = () => stack[stack.length - 1] || inherited;

  for (const part of parts) {
    if (!part) continue;
    if (/^<br\s*\/?>$/i.test(part)) {
      runs.push(new TextRun({ break: 1 }));
      continue;
    }
    const openMatch =
      /^<(strong|b|em|i|u|s|del|strike|span|a|code)(\s+[^>]*)?>$/i.exec(part);
    if (openMatch) {
      const tag = openMatch[1].toLowerCase();
      const attrs = openMatch[2] || "";
      const next: InlineRunStyle = { ...currentStyle() };
      if (tag === "strong" || tag === "b") next.bold = true;
      if (tag === "em" || tag === "i") next.italic = true;
      if (tag === "u") next.underline = true;
      if (tag === "s" || tag === "del" || tag === "strike") next.strike = true;
      if (tag === "a") {
        const hrefM = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
        const href = (hrefM?.[1] || hrefM?.[2] || "").trim();
        if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
          next.href = href;
        }
      }
      const decoded = decodeHtmlEntities(attrs);
      const family = /font-family\s*:\s*([^;]+)/i.exec(decoded)?.[1];
      if (family) next.font = cleanDocxFont(family, next.font || "Calibri");
      const weight = /font-weight\s*:\s*(\d+|bold|normal)/i.exec(decoded)?.[1];
      if (weight) next.bold = weight === "bold" || Number(weight) >= 600;
      const style = /font-style\s*:\s*(italic|normal)/i.exec(decoded)?.[1];
      if (style) next.italic = style === "italic";
      const col = parseHexColor(attrs);
      if (col) next.color = col;
      stack.push(next);
      continue;
    }
    if (/^<\/(strong|b|em|i|u|s|del|strike|span|a|code)>$/i.test(part)) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const cleanText = decodeHtmlEntities(part.replace(/<[^>]+>/g, ""));
    if (!cleanText) continue;
    const st = currentStyle();
    const tr = new TextRun({
      text: cleanText,
      font: st.font ? { ascii: st.font, hAnsi: st.font, eastAsia: st.font, cs: st.font } : undefined,
      bold: st.bold,
      italics: st.italic,
      underline: st.underline ? {} : undefined,
      strike: st.strike,
      color: st.color,
    });
    if (st.href) {
      runs.push(
        new ExternalHyperlink({
          link: st.href,
          children: [tr],
        })
      );
    } else {
      runs.push(tr);
    }
  }
  return runs;
}

function cleanDocxHex(val: string | undefined, fallback: string): string {
  const m = /#([0-9a-fA-F]{6})\b/.exec(val || "");
  return m ? m[1].toUpperCase() : fallback;
}

function cleanDocxFont(val: string | undefined, fallback: string): string {
  val = documentFontName(val);
  if (!val) return fallback;
  const first = val.split(",")[0]?.replace(/['"]/g, "").trim();
  return first || fallback;
}

function parseTableHtmlToDocx(
  tableHtml: string,
  appearance?: VisualDocumentRepresentationV1["appearance"]
): Table | null {
  const rowMatches = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rowMatches.length === 0) return null;
  const headerHex = cleanDocxHex(appearance?.tableHeaderColor || appearance?.primaryColor, "161E24");
  const borderHex = cleanDocxHex(appearance?.tableBorderColor, "D1D5DB");
  const bodyFont = cleanDocxFont(appearance?.bodyFont, "Calibri");
  const rows: TableRow[] = [];
  for (let rIdx = 0; rIdx < rowMatches.length; rIdx++) {
    const rm = rowMatches[rIdx];
    const cellMatches = [
      ...rm[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi),
    ];
    if (cellMatches.length === 0) continue;
    const cells = cellMatches.map((cm) => {
      const isHeader = cm[1].toLowerCase() === "th";
      const runs = parseInlineHtmlToRuns(cm[2], {
        bold: isHeader,
        color: isHeader ? "FFFFFF" : cleanDocxHex(appearance?.bodyTextColor, "1F2937"),
      });
      return new TableCell({
        shading: isHeader
          ? { type: ShadingType.CLEAR, fill: headerHex, color: "auto" }
          : rIdx % 2 === 1
          ? { type: ShadingType.CLEAR, fill: "FAF9F7", color: "auto" }
          : undefined,
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: borderHex },
          left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
          right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        },
        children: [
          new Paragraph({
            children: runs.length
              ? runs
              : [new TextRun({ text: "", font: bodyFont, size: 20 })],
          }),
        ],
      });
    });
    rows.push(new TableRow({ children: cells }));
  }
  if (rows.length === 0) return null;
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

async function parseElementToDocxBlocks(
  el: VisualEditableElement,
  rep: VisualDocumentRepresentationV1,
  warnings: Set<string>
): Promise<Array<Paragraph | Table>> {
  const out: Array<Paragraph | Table> = [];
  const app = rep.appearance;
  const primaryHex = cleanDocxHex(app?.primaryColor, "FE695A");
  const headingHex = cleanDocxHex(app?.headingColor, "161E24");
  const bodyHex = cleanDocxHex(app?.bodyTextColor, "1F2937");
  const headingFont = cleanDocxFont(app?.headingFont, "Calibri");
  const bodyFont = cleanDocxFont(app?.bodyFont, "Calibri");
  const bodyHalfPt = Math.round((app?.bodySizePt ?? 10.5) * 2);

  if (el.type === "line" || el.elementKind === "line") {
    const strokeHex = cleanDocxHex(el.shapeProps?.strokeColor, "CBD5E1");
    const kind = el.shapeProps?.kind;
    const bStyle =
      kind === "dashed-line"
        ? BorderStyle.DASHED
        : kind === "dotted-line"
        ? BorderStyle.DOTTED
        : kind === "double-line"
        ? BorderStyle.DOUBLE
        : BorderStyle.SINGLE;
    out.push(
      new Paragraph({
        border: {
          bottom: {
            style: bStyle,
            size: Math.max(4, Math.round((el.shapeProps?.strokeWidth ?? 1.5) * 4)),
            color: strokeHex,
          },
        },
        spacing: { before: 40, after: 100 },
        children: [],
      })
    );
    return out;
  }

  if (el.type === "vector" || el.elementKind === "shape") {
    if (el.shapeProps?.fillColor && el.shapeProps.fillColor !== "transparent") {
      const fillHex = cleanDocxHex(el.shapeProps.fillColor, "F1F5F9");
      out.push(
        new Paragraph({
          shading: { type: ShadingType.CLEAR, fill: fillHex, color: "auto" },
          spacing: { before: 40, after: 80 },
          children: [new TextRun({ text: " ", size: 8 })],
        })
      );
    }
    warnings.add(
      "Freeform vector shapes are approximated or simplified to preserve editable Word structure."
    );
    return out;
  }

  if (el.type === "image" || el.elementKind === "image") {
    let imgBuf: Buffer | null = null;
    let imgType: "png" | "jpg" | "gif" | "bmp" = "png";

    if (el.assetId) {
      try {
        const asset = await readFileAssetBuffer(el.assetId);
        imgBuf = asset.buffer;
        if (asset.meta.content_type.includes("jpeg") || asset.meta.content_type.includes("jpg")) {
          imgType = "jpg";
        } else if (asset.meta.content_type.includes("gif")) {
          imgType = "gif";
        }
      } catch {
        imgBuf = null;
      }
    }

    if (!imgBuf && el.html) {
      const dataUriM = /src\s*=\s*["'](data:image\/([a-z0-9+]+);base64,([^"']+))["']/i.exec(
        el.html
      );
      if (dataUriM) {
        const mimeSub = dataUriM[2].toLowerCase();
        if (mimeSub === "png" || mimeSub === "jpeg" || mimeSub === "jpg" || mimeSub === "gif") {
          imgBuf = Buffer.from(dataUriM[3], "base64");
          imgType = mimeSub === "jpeg" ? "jpg" : mimeSub;
        }
      }
    }

    if (!imgBuf) {
      for (const dataUri of Object.values(rep.snapshot.assetDataUris || {})) {
        const m = /^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/i.exec(dataUri);
        if (m && el.html?.includes(m[2].slice(0, 24))) {
          imgBuf = Buffer.from(m[2], "base64");
          imgType = m[1].toLowerCase() === "jpeg" ? "jpg" : (m[1].toLowerCase() as "png" | "jpg" | "gif");
          break;
        }
      }
    }

    if (imgBuf) {
      const width = Math.min(540, Math.max(80, Math.round(el.geometry?.width || 320)));
      const height = Math.min(540, Math.max(60, Math.round(el.geometry?.height || 200)));
      out.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: imgType,
              data: imgBuf,
              transformation: { width, height },
            }),
          ],
          spacing: { after: 120 },
        })
      );
    } else {
      warnings.add(
        "One or more SVG/unembedded images could not be converted to DOCX raster images."
      );
    }
    return out;
  }

  const rawHtml = (el.html || "").trim();
  const elColorHex = cleanDocxHex(
    el.styleProps?.color || (/color\s*:\s*#([0-9a-fA-F]{6})/i.exec(el.style || "")?.[0]),
    bodyHex
  );
  const elBgHex = el.styleProps?.backgroundColor
    ? cleanDocxHex(el.styleProps.backgroundColor, "FFFFFF")
    : undefined;
  const elFont = cleanDocxFont(el.styleProps?.fontFamily, bodyFont);
  const elSizeHalfPt = el.styleProps?.fontSize
    ? Math.round(el.styleProps.fontSize * 0.75 * 2)
    : bodyHalfPt;

  if (!rawHtml && el.text) {
    const isHeading = el.elementKind === "heading";
    out.push(
      new Paragraph({
        heading: isHeading ? HeadingLevel.HEADING_2 : undefined,
        shading: elBgHex ? { type: ShadingType.CLEAR, fill: elBgHex, color: "auto" } : undefined,
        children: [
          new TextRun({
            text: el.text,
            font: isHeading ? headingFont : elFont,
            color: isHeading ? headingHex : elColorHex,
            size: isHeading ? Math.max(28, elSizeHalfPt + 6) : elSizeHalfPt,
            bold: isHeading,
          }),
        ],
        spacing: { after: 120 },
      })
    );
    return out;
  }
  if (!rawHtml) return out;

  if (/<table\b/i.test(rawHtml)) {
    const tbl = parseTableHtmlToDocx(rawHtml, app);
    if (tbl) {
      out.push(tbl);
      return out;
    }
  }

  const blockRegex =
    /<(h[1-4]|p|blockquote|li|div)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const matches = [...rawHtml.matchAll(blockRegex)];

  if (matches.length === 0) {
    const runs = parseInlineHtmlToRuns(rawHtml, { color: elColorHex, font: elFont,
      bold: Number(el.styleProps?.fontWeight) >= 600, italic: el.styleProps?.fontStyle === "italic" });
    if (runs.length > 0) {
      const isHeading = el.elementKind === "heading" || /font-size:\s*(?:2[4-9]|[3-9]\d)/i.test(el.style || "");
      out.push(
        new Paragraph({
          heading: isHeading ? HeadingLevel.HEADING_2 : undefined,
          shading: elBgHex ? { type: ShadingType.CLEAR, fill: elBgHex, color: "auto" } : undefined,
          children: runs,
          spacing: { after: 120 },
        })
      );
    }
    return out;
  }

  for (const m of matches) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || "";
    const inner = m[3] || "";
    // Skip nested block wrappers that only wrap inner <div/p> blocks
    if (tag === "div" && /<(h[1-4]|p|blockquote|li|table)\b/i.test(inner)) {
      const nested = await parseElementToDocxBlocks(
        { ...el, html: inner },
        rep,
        warnings
      );
      out.push(...nested);
      continue;
    }
    const runs = parseInlineHtmlToRuns(inner, { color: elColorHex, font: elFont,
      bold: Number(el.styleProps?.fontWeight) >= 600, italic: el.styleProps?.fontStyle === "italic" });
    if (runs.length === 0) continue;

    const align =
      el.styleProps?.textAlign === "center" || /text-align\s*:\s*center/i.test(attrs)
        ? AlignmentType.CENTER
        : el.styleProps?.textAlign === "right" || /text-align\s*:\s*right/i.test(attrs)
        ? AlignmentType.RIGHT
        : el.styleProps?.textAlign === "justify" || /text-align\s*:\s*justify/i.test(attrs)
        ? AlignmentType.JUSTIFIED
        : AlignmentType.LEFT;

    if (tag === "h1") {
      out.push(
        new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: align, children: runs })
      );
    } else if (tag === "h2") {
      out.push(
        new Paragraph({ heading: HeadingLevel.HEADING_2, alignment: align, children: runs })
      );
    } else if (tag === "h3") {
      out.push(
        new Paragraph({ heading: HeadingLevel.HEADING_3, alignment: align, children: runs })
      );
    } else if (tag === "h4") {
      out.push(
        new Paragraph({ heading: HeadingLevel.HEADING_4, alignment: align, children: runs })
      );
    } else if (tag === "li") {
      out.push(
        new Paragraph({
          bullet: { level: 0 },
          alignment: align,
          children: runs,
          spacing: { after: 80 },
        })
      );
    } else if (tag === "blockquote") {
      out.push(
        new Paragraph({
          indent: { left: 360 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 16, color: primaryHex },
          },
          alignment: align,
          children: runs,
          spacing: { before: 60, after: 120 },
        })
      );
    } else {
      out.push(
        new Paragraph({
          alignment: align,
          shading: elBgHex ? { type: ShadingType.CLEAR, fill: elBgHex, color: "auto" } : undefined,
          children: runs,
          spacing: { after: 100 },
        })
      );
    }
  }

  return out;
}

function getElemCoords(el: VisualEditableElement): { x: number; y: number; w: number } {
  if (el.geometry) return { x: el.geometry.x, y: el.geometry.y, w: el.geometry.width };
  const s = el.style || "";
  const xM = /(?:^|;)\s*left\s*:\s*(-?[\d.]+)px/i.exec(s);
  const yM = /(?:^|;)\s*top\s*:\s*(-?[\d.]+)px/i.exec(s);
  const wM = /(?:^|;)\s*width\s*:\s*(-?[\d.]+)px/i.exec(s);
  return {
    x: xM ? Number.parseFloat(xM[1]) : 0,
    y: yM ? Number.parseFloat(yM[1]) : 0,
    w: wM ? Number.parseFloat(wM[1]) : 240,
  };
}

async function renderVisualDocToDocx(
  title: string,
  rep: VisualDocumentRepresentationV1
): Promise<{ buffer: Buffer; warnings: string[] }> {
  return renderVisualDocToDocxGeometryAware(title, rep);
}

export async function _legacyRenderVisualDocToDocx(
  title: string,
  rep: VisualDocumentRepresentationV1
): Promise<{ buffer: Buffer; warnings: string[] }> {
  const warnings = new Set<string>();
  const children: Array<Paragraph | Table> = [];
  const pages = [...(rep.editablePages || [])].sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  const app = rep.appearance;
  const headingFont = cleanDocxFont(app?.headingFont, "Calibri");
  const bodyFont = cleanDocxFont(app?.bodyFont, "Calibri");
  const headingHex = cleanDocxHex(app?.headingColor, "161E24");
  const bodyHex = cleanDocxHex(app?.bodyTextColor, "1F2937");
  const primaryHex = cleanDocxHex(app?.primaryColor, "FE695A");

  let hasPositionedElements = false;
  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    if (pIdx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    const page = pages[pIdx];
    const sorted = [...(page.elements || [])]
      .filter((el) => el.nodeId !== "5:128")
      .sort((a, b) => {
        const ca = getElemCoords(a);
        const cb = getElemCoords(b);
        return Math.abs(ca.y - cb.y) < 20 ? ca.x - cb.x : ca.y - cb.y;
      });

    // Group horizontally aligned side-by-side elements into native 2-column borderless Word tables
    let i = 0;
    while (i < sorted.length) {
      const cur = sorted[i];
      if (cur.geometry) hasPositionedElements = true;
      const cCur = getElemCoords(cur);
      const next = sorted[i + 1];
      if (next) {
        const cNext = getElemCoords(next);
        const sameRow = Math.abs(cCur.y - cNext.y) < 22;
        const nonOverlapping = cCur.x + cCur.w <= cNext.x + 12;
        if (sameRow && nonOverlapping) {
          const leftBlocks = await parseElementToDocxBlocks(cur, rep, warnings);
          const rightBlocks = await parseElementToDocxBlocks(next, rep, warnings);
          if (leftBlocks.length > 0 || rightBlocks.length > 0) {
            children.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        width: { size: 50, type: WidthType.PERCENTAGE },
                        borders: {
                          top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                        },
                        margins: { top: 40, bottom: 40, left: 0, right: 160 },
                        children: leftBlocks.length ? leftBlocks : [new Paragraph("")],
                      }),
                      new TableCell({
                        width: { size: 50, type: WidthType.PERCENTAGE },
                        borders: {
                          top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                          right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                        },
                        margins: { top: 40, bottom: 40, left: 160, right: 0 },
                        children: rightBlocks.length ? rightBlocks : [new Paragraph("")],
                      }),
                    ],
                  }),
                ],
              })
            );
            i += 2;
            continue;
          }
        }
      }
      children.push(...(await parseElementToDocxBlocks(cur, rep, warnings)));
      i += 1;
    }
  }

  if (hasPositionedElements) {
    warnings.add(
      "Absolute canvas coordinates are preserved as structured Word columns and flowing sections."
    );
  }
  if (children.length === 0) {
    children.push(new Paragraph({ text: title }));
  }

  const firstPage = pages[0];
  const pageWTwips = Math.round((firstPage?.widthPx || 595) * 20);
  const pageHTwips = Math.round((firstPage?.heightPx || 842) * 20);
  const isLandscape = pageWTwips > pageHTwips;
  const marginTwips = Math.max(720, Math.round(((app?.marginMm ?? 15) / 25.4) * 1440));

  const fontAssets = await documentWordFonts(buildFullHtmlFromSnapshot(rep));
  fontAssets.warnings.forEach((warning) => warnings.add(warning));
  const doc = new DocxDocument({
    fonts: fontAssets.fonts,
    styles: {
      default: {
        document: {
          run: {
            font: bodyFont,
            color: bodyHex,
            size: Math.round((app?.bodySizePt ?? 10.5) * 2),
          },
        },
        heading1: {
          run: { font: headingFont, color: headingHex, bold: true, size: 40 },
          paragraph: { spacing: { before: 160, after: 120 } },
        },
        heading2: {
          run: { font: headingFont, color: headingHex, bold: true, size: 30 },
          paragraph: { spacing: { before: 140, after: 100 } },
        },
        heading3: {
          run: { font: headingFont, color: primaryHex, bold: true, size: 24 },
          paragraph: { spacing: { before: 100, after: 80 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: pageWTwips,
              height: pageHTwips,
              orientation: isLandscape
                ? PageOrientation.LANDSCAPE
                : PageOrientation.PORTRAIT,
            },
            margin: {
              top: marginTwips,
              right: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: title,
                    font: bodyFont,
                    size: 16,
                    color: "64748B",
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: "Page ",
                    font: bodyFont,
                    size: 16,
                    color: "64748B",
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: bodyFont,
                    size: 16,
                    color: "64748B",
                  }),
                  new TextRun({
                    text: " of ",
                    font: bodyFont,
                    size: 16,
                    color: "64748B",
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: bodyFont,
                    size: 16,
                    color: "64748B",
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  let buffer = await Packer.toBuffer(doc);
  if (fontAssets.notices.length) {
    const zip = await JSZip.loadAsync(buffer);
    const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    zip.file("customXml/briefreadyFontLicenses.xml", "<fontLicenses>" + fontAssets.notices.map(({family, text}) =>
      "<notice><family>" + escape(family) + "</family><text>" + escape(text) + "</text></notice>").join("") + "</fontLicenses>");
    buffer = await zip.generateAsync({ type: "nodebuffer" });
  }
  return { buffer: Buffer.from(buffer), warnings: Array.from(warnings) };
}

function inlineHtmlToMarkdown(html: string): string {
  let out = html;
  out = out.replace(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, h1, h2, label) => {
      const href = (h1 || h2 || "").trim();
      const text = stripTags(label);
      return href ? `[${text}](${href})` : text;
    }
  );
  out = out.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  out = out.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  out = out.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`");
  out = out.replace(/<br\s*\/?>/gi, "  \n");
  return decodeHtmlEntities(out.replace(/<[^>]+>/g, "")).trim();
}

function tableHtmlToMarkdown(tableHtml: string): string {
  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rows.length === 0) return "";
  const matrix: string[][] = [];
  for (const r of rows) {
    const cells = [...r[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(
      (c) => inlineHtmlToMarkdown(c[2]).replace(/\|/g, "\\|").replace(/\n+/g, " ")
    );
    if (cells.length > 0) matrix.push(cells);
  }
  if (matrix.length === 0) return "";
  const colCount = Math.max(...matrix.map((r) => r.length));
  const padRow = (r: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => r[i] || "").join(" | ")} |`;
  const sep = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const lines = [padRow(matrix[0]), sep, ...matrix.slice(1).map(padRow)];
  return lines.join("\n");
}

function renderVisualDocToMarkdown(
  title: string,
  rep: VisualDocumentRepresentationV1
): { markdown: string; warnings: string[] } {
  const warnings: string[] = [
    "Markdown export preserves text hierarchy, lists, quotes, links, and tables; visual layout, styling, and shapes are not preserved.",
  ];
  const pages = [...(rep.editablePages || [])].sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
  const pageChunks: string[] = [];

  for (const page of pages) {
    const blocks: string[] = [];
    for (const el of page.elements || []) {
      if (
        el.type === "vector" ||
        el.type === "line" ||
        el.elementKind === "shape" ||
        el.elementKind === "line"
      ) {
        continue;
      }
      if (el.type === "image" || el.elementKind === "image") {
        blocks.push(`![${el.alt || "Embedded image"}](embedded-image)`);
        continue;
      }
      const html = (el.html || "").trim();
      if (!html && el.text) {
        blocks.push(
          el.elementKind === "heading" ? `## ${el.text.trim()}` : el.text.trim()
        );
        continue;
      }
      if (!html) continue;

      if (/<table\b/i.test(html)) {
        const mdTable = tableHtmlToMarkdown(html);
        if (mdTable) {
          blocks.push(mdTable);
          continue;
        }
      }

      const tagMatches = [
        ...html.matchAll(/<(h[1-4]|p|blockquote|li|div)\b[^>]*>([\s\S]*?)<\/\1>/gi),
      ];
      if (tagMatches.length === 0) {
        const txt = inlineHtmlToMarkdown(html);
        if (txt) {
          blocks.push(el.elementKind === "heading" ? `## ${txt}` : txt);
        }
      } else {
        for (const tm of tagMatches) {
          const tag = tm[1].toLowerCase();
          const txt = inlineHtmlToMarkdown(tm[2]);
          if (!txt) continue;
          if (tag === "h1") blocks.push(`# ${txt}`);
          else if (tag === "h2") blocks.push(`## ${txt}`);
          else if (tag === "h3") blocks.push(`### ${txt}`);
          else if (tag === "h4") blocks.push(`#### ${txt}`);
          else if (tag === "li") blocks.push(`- ${txt}`);
          else if (tag === "blockquote") blocks.push(`> ${txt}`);
          else blocks.push(txt);
        }
      }
    }
    if (blocks.length > 0) {
      pageChunks.push(blocks.join("\n\n"));
    }
  }

  const body = pageChunks.join("\n\n---\n\n") || `# ${title}`;
  return { markdown: body, warnings };
}

async function buildStandaloneVisualHtml(
  title: string,
  rep: VisualDocumentRepresentationV1
): Promise<string> {
  const rawFull = buildFullHtmlFromSnapshot(rep);
  const fontAssets = await standaloneFontAssets(rawFull);
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const notices = [...fontAssets.notices].map(([label, text]) => `<details><summary>${escape(label)}</summary><pre>${escape(text)}</pre></details>`).join("\n");
  const bodyMatch = /<body[^>]*>([\s\S]*)<\/body>/i.exec(rawFull);
  const styleMatch = /<style[^>]*>([\s\S]*)<\/style>/i.exec(rawFull);

  let cleanBody = sanitizeVisualHtml(bodyMatch?.[1] || rep.snapshot.renderedBodyHtml);
  // Strip any leftover localhost or internal /api URLs if present
  cleanBody = cleanBody.replace(
    /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s"'<>]*/gi,
    "#"
  );
  const cleanCss = sanitizeVisualCss(styleMatch?.[1] || rep.snapshot.themeCss);
  const attribution = rep.visualDesign.provenance?.attributionText
    ? rep.visualDesign.provenance.attributionText.replace(/</g, "&lt;")
    : `Template: ${rep.visualDesign.name.replace(/</g, "&lt;")}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="generator" content="BriefReady Export Centre" />
  <meta name="template-attribution" content="${attribution}" />
  <title>${title.replace(/</g, "&lt;")}</title>
  <style>${cleanCss}\n${fontAssets.css}</style>
</head>
<body>
${cleanBody}
<footer style="margin-top:24px;padding:8px 16px;font-size:10px;color:#64748b;text-align:center;border-top:1px solid #e2e8f0;">
  ${attribution} · Exported from BriefReady\n  ${notices}
</footer>
</body>
</html>`;
}

async function renderHtmlPagesToPngOrZip(input: {
  html: string;
  pageIndices: number[];
  totalPages: number;
  imageDpi: 96 | 150 | 200;
  orientation: "portrait" | "landscape";
  baseName: string;
}): Promise<{ buffer: Buffer; contentType: string; ext: "png" | "zip" }> {
  const scale = input.imageDpi === 200 ? 2 : input.imageDpi === 150 ? 1.5 : 1;
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext({
      viewport: {
        width: input.orientation === "landscape" ? 1122 : 794,
        height: input.orientation === "landscape" ? 794 : 1122,
      },
      deviceScaleFactor: scale,
    });
  try {
    const page = await context.newPage();
    const fontErrors: string[] = [];
    await page.route("**/*", async (route) => {
      if (await fulfillRenderingFont(route, fontErrors)) return;
      const url = route.request().url();
      if (
        url === "about:blank" ||
        /^data:image\/(?:png|jpeg|webp);base64,/i.test(url) ||
        /^data:font\//i.test(url)
      ) {
        void route.continue();
      } else {
        void route.abort();
      }
    });
    const css = renderingFontCss(input.html);
    await page.setContent(input.html.replace("</head>", `<style>${css}</style></head>`), { waitUntil: "load" });
    await checkRenderingFonts(page, fontErrors);

    const pageLocators = page.locator(
      ".fig-page, .visual-page, [data-visual-page], .page"
    );
    const domPageCount = await pageLocators.count();
    const images: Array<{ pageNumber: number; buffer: Buffer }> = [];

    if (domPageCount >= 1) {
      for (const idx of input.pageIndices) {
        const targetIdx = Math.min(idx, domPageCount - 1);
        const buf = await pageLocators.nth(targetIdx).screenshot({ type: "png" });
        images.push({ pageNumber: idx + 1, buffer: Buffer.from(buf) });
      }
    } else {
      const buf = await page.screenshot({ type: "png", fullPage: true });
      images.push({ pageNumber: input.pageIndices[0] + 1, buffer: Buffer.from(buf) });
    }

    if (images.length === 1) {
      return {
        buffer: images[0].buffer,
        contentType: "image/png",
        ext: "png",
      };
    }

    const zip = new JSZip();
    for (const img of images) {
      const pad = String(img.pageNumber).padStart(2, "0");
      zip.file(`${input.baseName}-page-${pad}.png`, img.buffer);
    }
    const zipBuf = await zip.generateAsync({ type: "nodebuffer" });
    return {
      buffer: Buffer.from(zipBuf),
      contentType: "application/zip",
      ext: "zip",
    };
  } finally {
    await context.close();
  }
}

export async function exportVisualOrPdfDocument(input: {
  documentId: string;
  ownerId: string;
  format: ExportCentreDocFormat;
  documentVersionId?: string;
  expectedDraftRevision?: number;
  filename?: string;
  pageRange?: string;
  imageDpi?: 96 | 150 | 200;
  flattenAnnotations?: boolean;
}): Promise<ExportCentreResult> {
  const auth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!auth) {
    throw new ExportCentreError(404, "Document not found.");
  }
  if (auth === "forbidden") {
    throw new ExportCentreError(403, "Access denied.");
  }

  const doc = auth.document;
  const baseName = sanitizeExportFilename(input.filename, doc.title);
  const warnings: string[] = [];

  if (doc.editorType === "pdf") {
    const pdfAssetId =
      auth.draftRow?.draft_pdf_asset_id ?? auth.currentVersionRow?.pdf_asset_id;
    if (!pdfAssetId) {
      throw new ExportCentreError(404, "PDF file asset not found.");
    }
    const { buffer: rawPdf } = await readFileAssetBuffer(pdfAssetId);

    if (input.format === "pdf") {
      const srcDoc = await PDFDocument.load(rawPdf);
      const totalPages = srcDoc.getPageCount();
      let outPdf = rawPdf;
      if (input.pageRange?.trim()) {
        const indices = parsePageRange(input.pageRange, totalPages);
        const target = await PDFDocument.create();
        const copied = await target.copyPages(srcDoc, indices);
        copied.forEach((p) => target.addPage(p));
        outPdf = Buffer.from(await target.save());
      } else if (input.flattenAnnotations) {
        try {
          srcDoc.getForm().flatten();
          outPdf = Buffer.from(await srcDoc.save());
        } catch {
          // no AcroForm
        }
      }
      const fname = sanitizeExportFilename(input.filename, baseName, "pdf");
      const asset = await saveFileAsset({
        ownerId: input.ownerId,
        projectId: doc.projectId,
        buffer: outPdf,
        contentType: "application/pdf",
        originalFilename: fname,
      });
      return {
        assetId: asset.id,
        filename: asset.original_filename,
        contentType: "application/pdf",
        byteSize: asset.byte_size,
        format: "pdf",
        documentId: doc.id,
        projectId: doc.projectId,
        warnings,
        createdAt: asset.created_at,
      };
    }

    throw new ExportCentreError(
      422,
      `Format '${input.format}' is only supported for native BriefReady documents.`
    );
  }

  let nativeJson: VisualDocumentRepresentationV1 | undefined;
  let draftRevision: number | undefined;
  let versionNumber: number | undefined;
  let sourcePdfAssetId: string | null | undefined;
  let effectiveTitle = doc.title;

  if (input.documentVersionId) {
    const ver = await getDocumentVersion(doc.id, input.documentVersionId, input.ownerId);
    if (!ver || ver === "forbidden") {
      throw new ExportCentreError(404, "Historical version not found.");
    }
    nativeJson = ver.nativeJson as unknown as VisualDocumentRepresentationV1 | undefined;
    versionNumber = ver.versionNumber;
    sourcePdfAssetId = ver.pdfAssetId;
    effectiveTitle = ver.documentTitleSnapshot || doc.title;
  } else {
    nativeJson = doc.draft?.nativeJson as VisualDocumentRepresentationV1 | undefined;
    draftRevision = auth.draftRow?.revision_counter ?? 1;
    sourcePdfAssetId =
      auth.draftRow?.draft_pdf_asset_id ?? auth.currentVersionRow?.pdf_asset_id;
    if (
      input.expectedDraftRevision !== undefined &&
      input.expectedDraftRevision !== draftRevision
    ) {
      throw new ExportCentreError(
        409,
        `Document has newer saved edits (revision ${draftRevision}). Refresh before exporting.`
      );
    }
  }

  if (!nativeJson || nativeJson.format !== VISUAL_DOCUMENT_FORMAT) {
    throw new ExportCentreError(
      422,
      "Document does not contain a saved visual representation."
    );
  }

  let outBuffer: Buffer;
  let contentType: string;
  let outFilename: string;

  if (input.format === "pdf") {
    let pdfBuffer: Buffer | null = null;
    if (input.documentVersionId || !nativeJson.pdfNeedsSync) {
      if (sourcePdfAssetId) {
        try {
          pdfBuffer = (await readFileAssetBuffer(sourcePdfAssetId)).buffer;
        } catch {
          pdfBuffer = null;
        }
      }
    }
    if (!pdfBuffer) {
      const fullHtml = buildFullHtmlFromSnapshot(nativeJson);
      pdfBuffer = await renderVisualDesignPdfBuffer(
        fullHtml,
        nativeJson.appearance
      );
    }

    if (input.pageRange?.trim()) {
      const srcPdf = await PDFDocument.load(pdfBuffer);
      const indices = parsePageRange(input.pageRange, srcPdf.getPageCount());
      const outPdf = await PDFDocument.create();
      const copied = await outPdf.copyPages(srcPdf, indices);
      copied.forEach((p) => outPdf.addPage(p));
      outBuffer = Buffer.from(await outPdf.save());
    } else {
      outBuffer = pdfBuffer;
    }
    contentType = "application/pdf";
    outFilename = sanitizeExportFilename(input.filename, baseName, "pdf");
  } else if (input.format === "docx") {
    const docxRes = await renderVisualDocToDocx(effectiveTitle, nativeJson);
    outBuffer = docxRes.buffer;
    warnings.push(...docxRes.warnings);
    contentType =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    outFilename = sanitizeExportFilename(input.filename, baseName, "docx");
  } else if (input.format === "html") {
    const html = await buildStandaloneVisualHtml(effectiveTitle, nativeJson);
    outBuffer = Buffer.from(html, "utf8");
    contentType = "text/html; charset=utf-8";
    outFilename = sanitizeExportFilename(input.filename, baseName, "html");
  } else if (input.format === "markdown") {
    const mdRes = renderVisualDocToMarkdown(effectiveTitle, nativeJson);
    outBuffer = Buffer.from(mdRes.markdown, "utf8");
    warnings.push(...mdRes.warnings);
    contentType = "text/markdown; charset=utf-8";
    outFilename = sanitizeExportFilename(input.filename, baseName, "md");
  } else if (input.format === "png") {
    const dpi = input.imageDpi === 96 || input.imageDpi === 200 ? input.imageDpi : 150;
    const totalPages = Math.max(1, nativeJson.editablePages?.length || 1);
    const pageIndices = parsePageRange(input.pageRange || "", totalPages);
    if (pageIndices.length > 50) {
      throw new ExportCentreError(400, "Cannot render more than 50 pages at once.");
    }
    const html = buildFullHtmlFromSnapshot(nativeJson);
    const rendered = await renderHtmlPagesToPngOrZip({
      html,
      pageIndices,
      totalPages,
      imageDpi: dpi,
      orientation: nativeJson.appearance.orientation || "portrait",
      baseName,
    });
    outBuffer = rendered.buffer;
    contentType = rendered.contentType;
    outFilename = sanitizeExportFilename(
      input.filename,
      rendered.ext === "zip" ? `${baseName}-pages` : baseName,
      rendered.ext
    );
  } else {
    throw new ExportCentreError(400, `Unsupported export format: ${input.format}`);
  }

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: doc.projectId,
    buffer: outBuffer,
    contentType,
    originalFilename: outFilename,
  });

  return {
    assetId: asset.id,
    filename: asset.original_filename,
    contentType,
    byteSize: asset.byte_size,
    format: input.format,
    documentId: doc.id,
    documentVersionId: input.documentVersionId,
    versionNumber,
    projectId: doc.projectId,
    draftRevision,
    warnings,
    createdAt: asset.created_at,
  };
}

function csvEscape(val: unknown): string {
  const safe = sanitizeSpreadsheetCell(val);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildCsvString(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

function styleExcelSheet(sheet: ExcelJS.Worksheet, colWidths: number[]) {
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E293B" },
  };
  headerRow.alignment = { vertical: "middle", wrapText: true };
  headerRow.height = 24;
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (sheet.columnCount > 0 && sheet.rowCount > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columnCount },
    };
  }
  colWidths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });
  sheet.eachRow((row, rowNum) => {
    if (rowNum > 1) {
      row.alignment = { vertical: "top", wrapText: true };
    }
  });
}

function addSanitizedRow(sheet: ExcelJS.Worksheet, values: unknown[]) {
  sheet.addRow(values.map((v) => sanitizeSpreadsheetCell(v)));
}

async function buildProjectXlsxBuffer(
  data: ProjectDocumentData,
  worksheets?: ProjectWorksheetKey[]
): Promise<Buffer> {
  const selected = new Set<ProjectWorksheetKey>(
    worksheets && worksheets.length > 0
      ? worksheets
      : [
          "overview",
          "requirements",
          "clarifications",
          "checklist",
          "evidence",
          "brief",
          "statistics",
          "sources",
        ]
  );

  const wb = new ExcelJS.Workbook();
  wb.creator = "BriefReady Export Centre";
  wb.created = new Date();

  if (selected.has("overview")) {
    const s = wb.addWorksheet("Project Overview");
    s.addRow(["Field", "Value"]);
    addSanitizedRow(s, ["Project ID", data.project.id]);
    addSanitizedRow(s, ["Project Name", data.project.name]);
    addSanitizedRow(s, ["Client Name", data.project.clientName || "—"]);
    addSanitizedRow(s, ["Category", data.project.category || "—"]);
    addSanitizedRow(s, ["Status", data.project.statusLabel]);
    addSanitizedRow(s, ["Description", data.project.description || "—"]);
    addSanitizedRow(s, ["Executive Summary", data.brief?.executiveSummary || "—"]);
    addSanitizedRow(s, ["Created At", data.project.createdAt]);
    addSanitizedRow(s, ["Updated At", data.project.updatedAt]);
    styleExcelSheet(s, [24, 72]);
  }

  if (selected.has("requirements")) {
    const s = wb.addWorksheet("Requirements");
    s.addRow([
      "Code",
      "Title",
      "Description",
      "Category",
      "Classification",
      "Priority",
      "Approved",
      "Reviewed",
      "Clarification Question",
      "Evidence Quotes",
    ]);
    for (const r of data.requirements) {
      addSanitizedRow(s, [
        r.reqCode,
        r.title,
        r.description,
        r.category,
        r.classification,
        r.priority,
        r.reviewStatus.approved ? "Yes" : "No",
        r.reviewStatus.reviewed ? "Yes" : "No",
        r.clarificationQuestion || "",
        r.evidenceReferences
          .map((e) => `[${e.sourceTitle}] ${e.exactQuote}`)
          .join(" | "),
      ]);
    }
    styleExcelSheet(s, [12, 28, 48, 18, 16, 12, 12, 12, 36, 48]);
  }

  if (selected.has("clarifications")) {
    const s = wb.addWorksheet("Clarifications");
    s.addRow([
      "ID",
      "Req Code",
      "Title",
      "Priority",
      "Status",
      "Workflow Status",
      "Question",
      "Client Response",
      "Reason",
    ]);
    for (const c of data.clarifications) {
      addSanitizedRow(s, [
        c.id,
        c.reqCode || "—",
        c.title,
        c.priority,
        c.resolutionStatus.status,
        c.resolutionStatus.workflowStatus,
        c.question,
        c.clientResponse || "",
        c.reason || "",
      ]);
    }
    styleExcelSheet(s, [16, 12, 28, 12, 14, 18, 42, 42, 32]);
  }

  if (selected.has("checklist")) {
    const s = wb.addWorksheet("Action Checklist");
    s.addRow(["ID", "Req Code", "Type", "Priority", "Completed", "Description"]);
    for (const item of data.checklist) {
      addSanitizedRow(s, [
        item.id,
        item.associatedReqCode || "—",
        item.itemType,
        item.priority,
        item.completed ? "Yes" : "No",
        item.description,
      ]);
    }
    styleExcelSheet(s, [16, 12, 18, 12, 12, 60]);
  }

  if (selected.has("evidence")) {
    const s = wb.addWorksheet("Evidence");
    s.addRow([
      "Evidence ID",
      "Source Title",
      "Source Type",
      "Req Codes",
      "Page",
      "Exact Quote",
    ]);
    for (const ev of data.evidence) {
      addSanitizedRow(s, [
        ev.id,
        ev.sourceTitle,
        ev.sourceType,
        ev.associatedReqCodes.join(", "),
        ev.location.pageNumber ?? "—",
        ev.originalQuotation,
      ]);
    }
    styleExcelSheet(s, [18, 28, 16, 18, 10, 64]);
  }

  if (selected.has("brief")) {
    const s = wb.addWorksheet("Brief Sections");
    s.addRow(["Order", "Heading", "Status", "Visible", "Req Refs", "Content"]);
    for (const sec of data.brief?.sections || []) {
      addSanitizedRow(s, [
        sec.orderIndex + 1,
        sec.heading,
        sec.statusTag || "—",
        sec.visible ? "Yes" : "No",
        sec.requirementRefs.join(", "),
        sec.content,
      ]);
    }
    styleExcelSheet(s, [10, 28, 16, 10, 20, 68]);
  }

  if (selected.has("statistics")) {
    const s = wb.addWorksheet("Statistics");
    s.addRow(["Metric", "Value"]);
    const st = data.statistics;
    addSanitizedRow(s, ["Total Requirements", st.requirements.total]);
    addSanitizedRow(s, ["Confirmed Requirements", st.requirements.confirmed]);
    addSanitizedRow(s, ["Unclear Requirements", st.requirements.unclear]);
    addSanitizedRow(s, ["Missing Requirements", st.requirements.missing]);
    addSanitizedRow(s, ["Conflicting Requirements", st.requirements.conflicting]);
    addSanitizedRow(s, ["Total Clarifications", st.clarifications.total]);
    addSanitizedRow(s, ["Open Clarifications", st.clarifications.open]);
    addSanitizedRow(s, ["Resolved Clarifications", st.clarifications.resolved]);
    addSanitizedRow(s, ["Checklist Total", st.checklist.total]);
    addSanitizedRow(s, ["Checklist Completed", st.checklist.completed]);
    addSanitizedRow(s, [
      "Checklist Completion %",
      st.checklist.completionRatePercent,
    ]);
    addSanitizedRow(s, ["Evidence Count", st.evidenceCount]);
    addSanitizedRow(s, ["Source Count", st.sourceCount]);
    styleExcelSheet(s, [32, 20]);
  }

  if (selected.has("sources")) {
    const s = wb.addWorksheet("Source Index");
    s.addRow([
      "Source ID",
      "Title",
      "Type",
      "Original Filename",
      "MIME Type",
      "Status",
      "Uploaded At",
    ]);
    for (const src of data.sources) {
      addSanitizedRow(s, [
        src.id,
        src.title,
        src.sourceType,
        src.originalFilename || "—",
        src.mimeType,
        src.processingStatus,
        src.uploadedAt,
      ]);
    }
    styleExcelSheet(s, [18, 28, 14, 28, 24, 16, 24]);
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

function buildCsvCollection(
  data: ProjectDocumentData,
  key: CsvCollectionKey
): string {
  if (key === "requirements") {
    return buildCsvString(
      [
        "Code",
        "Title",
        "Description",
        "Category",
        "Classification",
        "Priority",
        "Approved",
        "ClarificationQuestion",
      ],
      data.requirements.map((r) => [
        r.reqCode,
        r.title,
        r.description,
        r.category,
        r.classification,
        r.priority,
        r.reviewStatus.approved ? "Yes" : "No",
        r.clarificationQuestion || "",
      ])
    );
  }
  if (key === "clarifications") {
    return buildCsvString(
      ["ID", "ReqCode", "Title", "Priority", "Status", "Question", "ClientResponse"],
      data.clarifications.map((c) => [
        c.id,
        c.reqCode || "",
        c.title,
        c.priority,
        c.resolutionStatus.status,
        c.question,
        c.clientResponse || "",
      ])
    );
  }
  if (key === "checklist") {
    return buildCsvString(
      ["ID", "ReqCode", "Type", "Priority", "Completed", "Description"],
      data.checklist.map((item) => [
        item.id,
        item.associatedReqCode || "",
        item.itemType,
        item.priority,
        item.completed ? "Yes" : "No",
        item.description,
      ])
    );
  }
  return buildCsvString(
    ["EvidenceID", "SourceTitle", "SourceType", "ReqCodes", "Page", "ExactQuote"],
    data.evidence.map((ev) => [
      ev.id,
      ev.sourceTitle,
      ev.sourceType,
      ev.associatedReqCodes.join("; "),
      ev.location.pageNumber ?? "",
      ev.originalQuotation,
    ])
  );
}

function buildSanitizedProjectJson(data: ProjectDocumentData): Record<string, unknown> {
  return {
    schemaVersion: "1.0.0",
    exportedAt: new Date().toISOString(),
    project: {
      id: data.project.id,
      name: data.project.name,
      clientName: data.project.clientName,
      category: data.project.category,
      description: data.project.description,
      statusLabel: data.project.statusLabel,
      createdAt: data.project.createdAt,
      updatedAt: data.project.updatedAt,
    },
    statistics: data.statistics,
    requirements: data.requirements,
    clarifications: data.clarifications,
    checklist: data.checklist,
    evidence: data.evidence,
    brief: data.brief
      ? {
          id: data.brief.id,
          executiveSummary: data.brief.executiveSummary,
          currentVersionNumber: data.brief.currentVersionNumber,
          sections: data.brief.sections.map((s) => ({
            sectionId: s.sectionId,
            heading: s.heading,
            content: s.content,
            visible: s.visible,
            statusTag: s.statusTag,
            requirementRefs: s.requirementRefs,
            orderIndex: s.orderIndex,
          })),
        }
      : null,
    sources: data.sources.map((src) => ({
      id: src.id,
      title: src.title,
      sourceType: src.sourceType,
      mimeType: src.mimeType,
      processingStatus: src.processingStatus,
      uploadedAt: src.uploadedAt,
    })),
  };
}

export async function exportProjectStructuredData(input: {
  projectId: string;
  ownerId: string;
  format: ExportCentreDataFormat;
  filename?: string;
  worksheets?: ProjectWorksheetKey[];
  csvCollections?: CsvCollectionKey[];
}): Promise<ExportCentreResult> {
  const data = await ProjectDocumentDataService.getProjectDocumentData(
    input.projectId,
    input.ownerId
  );
  if (!data) {
    throw new ExportCentreError(404, "Project not found.");
  }
  if (data === "forbidden") {
    throw new ExportCentreError(403, "Access denied.");
  }

  const baseName = sanitizeExportFilename(
    input.filename,
    `${data.project.name}-data`
  );

  let outBuffer: Buffer;
  let contentType: string;
  let outFilename: string;

  if (input.format === "xlsx") {
    outBuffer = await buildProjectXlsxBuffer(data, input.worksheets);
    contentType =
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    outFilename = sanitizeExportFilename(input.filename, baseName, "xlsx");
  } else if (input.format === "csv") {
    const collections: CsvCollectionKey[] =
      input.csvCollections && input.csvCollections.length > 0
        ? input.csvCollections
        : ["requirements"];
    if (collections.length === 1) {
      const csv = buildCsvCollection(data, collections[0]);
      outBuffer = Buffer.from(csv, "utf8");
      contentType = "text/csv; charset=utf-8";
      outFilename = sanitizeExportFilename(
        input.filename,
        `${baseName}-${collections[0]}`,
        "csv"
      );
    } else {
      const zip = new JSZip();
      for (const col of collections) {
        zip.file(`${col}.csv`, buildCsvCollection(data, col));
      }
      outBuffer = Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
      contentType = "application/zip";
      outFilename = sanitizeExportFilename(input.filename, `${baseName}-csv`, "zip");
    }
  } else if (input.format === "json") {
    const payload = buildSanitizedProjectJson(data);
    outBuffer = Buffer.from(JSON.stringify(payload, null, 2), "utf8");
    contentType = "application/json; charset=utf-8";
    outFilename = sanitizeExportFilename(input.filename, baseName, "json");
  } else {
    throw new ExportCentreError(400, `Unsupported data export format: ${input.format}`);
  }

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: input.projectId,
    buffer: outBuffer,
    contentType,
    originalFilename: outFilename,
  });

  return {
    assetId: asset.id,
    filename: asset.original_filename,
    contentType,
    byteSize: asset.byte_size,
    format: input.format,
    projectId: input.projectId,
    warnings: [],
    createdAt: asset.created_at,
  };
}

export async function exportCentreBundle(input: {
  ownerId: string;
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
}): Promise<ExportCentreResult> {
  const docFormats = input.documentFormats || [];
  const dataFormats = input.projectDataFormats || [];
  if (docFormats.length === 0 && dataFormats.length === 0) {
    throw new ExportCentreError(
      400,
      "Select at least one document or project data format for the ZIP bundle."
    );
  }
  if (docFormats.length > 0 && !input.documentId) {
    throw new ExportCentreError(
      400,
      "documentId is required when bundling document formats."
    );
  }

  const zip = new JSZip();
  const manifestItems: Array<{
    category: "document" | "project_data";
    format: string;
    filename: string;
    byteSize: number;
    draftRevision?: number;
    warnings: string[];
  }> = [];
  const allWarnings = new Set<string>();
  let docRevision: number | undefined;

  if (input.documentId) {
    for (const fmt of docFormats) {
      const res = await exportVisualOrPdfDocument({
        documentId: input.documentId,
        ownerId: input.ownerId,
        format: fmt,
        documentVersionId: input.documentVersionId,
        expectedDraftRevision: input.expectedDraftRevision,
        pageRange: input.pageRange,
        imageDpi: input.imageDpi,
      });
      const { buffer } = await readFileAssetBuffer(res.assetId);
      zip.file(`document/${res.filename}`, buffer);
      docRevision = res.draftRevision;
      res.warnings.forEach((w) => allWarnings.add(w));
      manifestItems.push({
        category: "document",
        format: fmt,
        filename: `document/${res.filename}`,
        byteSize: res.byteSize,
        draftRevision: res.draftRevision,
        warnings: res.warnings,
      });
    }
  }

  for (const fmt of dataFormats) {
    const res = await exportProjectStructuredData({
      projectId: input.projectId,
      ownerId: input.ownerId,
      format: fmt,
      worksheets: input.worksheets,
      csvCollections: input.csvCollections,
    });
    const { buffer } = await readFileAssetBuffer(res.assetId);
    zip.file(`project-data/${res.filename}`, buffer);
    manifestItems.push({
      category: "project_data",
      format: fmt,
      filename: `project-data/${res.filename}`,
      byteSize: res.byteSize,
      warnings: res.warnings,
    });
  }

  const manifest = {
    schemaVersion: "1.0.0",
    bundleId: `bnd_${crypto.randomUUID().slice(0, 12)}`,
    exportedAt: new Date().toISOString(),
    projectId: input.projectId,
    documentId: input.documentId || null,
    draftRevision: docRevision ?? null,
    items: manifestItems,
    warnings: Array.from(allWarnings),
  };
  zip.file("export-manifest.json", JSON.stringify(manifest, null, 2));

  const zipBuf = Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
  const outFilename = sanitizeExportFilename(
    input.filename,
    "briefready-export-bundle",
    "zip"
  );
  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: input.projectId,
    buffer: zipBuf,
    contentType: "application/zip",
    originalFilename: outFilename,
  });

  return {
    assetId: asset.id,
    filename: asset.original_filename,
    contentType: "application/zip",
    byteSize: asset.byte_size,
    format: "zip",
    documentId: input.documentId,
    projectId: input.projectId,
    draftRevision: docRevision,
    warnings: Array.from(allWarnings),
    createdAt: asset.created_at,
  };
}

export async function getAuthorizedExportAsset(assetId: string, ownerId: string) {
  try {
    const { meta, buffer } = await readFileAssetBuffer(assetId);
    if (meta.owner_id !== ownerId) {
      return "forbidden" as const;
    }
    return { meta, buffer };
  } catch {
    return null;
  }
}
