import { fontReferences } from "./runtimeFontCatalog.js";
import { fontVariation, themeFontProperties } from "./fontCatalogTypes.js";
import { frameClips } from "./frameMasks.js";
import crypto from "node:crypto";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import { PDFDocument } from "pdf-lib";
import { getDb, isPostgresAuthoritative, withTransaction } from "../db.js";
import { ProjectDocumentDataService } from "../services/projectDocumentDataService.js";
import {
  createDocumentWithInitialVersion,
  getAuthorizedDocument,
} from "./documentService.js";
import {
  readFileAssetBuffer,
  saveFileAsset,
  validatePdfBuffer,
} from "./storage.js";
import { getTemplateCompositionAdapter, getTemplatePackById } from "./templatePackLoader.js";
import {
  adaptProjectDocumentData,
  type AdaptedDocumentContent,
  type DocumentArrangement,
} from "./visualTemplateDataAdapter.js";
import {
  computeVisualPreviewConfigHash,
  composeProjectVisualBody,
  getProjectCompositionPack,
  getProjectTemplateTheme,
  mergeCustomization,
  renderVisualDesignPdfBuffer,
} from "./visualTemplateRenderer.js";
import {
  getVisualDesignById,
  type DesignCustomizationValues,
  type TemplateProvenance,
} from "./visualTemplatesRegistry.js";

export const VISUAL_DOCUMENT_FORMAT = "briefready_visual_document" as const;
export const VISUAL_DOCUMENT_SCHEMA_VERSION = "1.0.0" as const;

export function isVisualDesignCreationSupported(designId: string): boolean {
  const design = getVisualDesignById(designId);
  return Boolean(design && getTemplateCompositionAdapter(getProjectCompositionPack(design)));
}

export interface VisualElementGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  rotation?: number;
}

export interface VisualShapeProps {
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

export interface VisualElementStyleProps {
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
  frameMask?: keyof typeof frameClips;
  imageFit?: "cover" | "contain" | "fill";
  brightness?: number;
  contrast?: number;
  saturation?: number;
  cropX?: number;
  cropY?: number;
  cropScale?: number;
  groupId?: string | null;
}

export interface VisualEditableElement {
  instanceId?: string;
  nodeId: string;
  type: "text" | "vector" | "image" | "line" | "container";
  editable: boolean;
  text?: string;
  html?: string;
  appearanceCss?: string;
  style: string;
  pageIndex: number;
  origin?: "template" | "user";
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
  geometry?: VisualElementGeometry;
  assetId?: string;
  alt?: string;
  shapeProps?: VisualShapeProps;
  styleProps?: VisualElementStyleProps;
  groupId?: string | null;
  rotation?: number;
  locked?: boolean;
  flowBehavior?: "flowing" | "fixed";
}

export interface VisualEditablePage {
  pageId?: string;
  pageIndex: number;
  pageName: string;
  sourcePageNodeId: string;
  widthPx?: number;
  heightPx?: number;
  layoutFixed?: boolean;
  blank?: boolean;
  backgroundColor?: string;
  elements: VisualEditableElement[];
}

export interface VisualDocumentRepresentationV1 {
  format: typeof VISUAL_DOCUMENT_FORMAT;
  schemaVersion: typeof VISUAL_DOCUMENT_SCHEMA_VERSION;
  dataSchemaVersion: string;
  idempotencyKey?: string;
  pdfNeedsSync?: boolean;
  fontAssets?: ReturnType<typeof fontReferences>;
  sourceProjectId: string;
  contentHash: string;
  visualDesign: {
    id: string;
    name: string;
    version: string;
    sourceFormat: string;
    provenance: TemplateProvenance;
  };
  arrangement: DocumentArrangement;
  appearance: DesignCustomizationValues;
  adaptedContent: AdaptedDocumentContent;
  editablePages: VisualEditablePage[];
  snapshot: {
    renderedBodyHtml: string;
    themeCss: string;
    assetDataUris: Record<string, string>;
  };
}

const { window: jsdomWindow } = new JSDOM("");
const serverDOMPurify = createDOMPurify(jsdomWindow as unknown as Parameters<typeof createDOMPurify>[0]);

const ALLOWED_VISUAL_HTML_TAGS = [
  "section",
  "div",
  "span",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "sub",
  "sup",
  "mark",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "a",
  "img",
  "table",
  "colgroup",
  "col",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "figure",
  "figcaption",
  "caption",
  "dl",
  "dt",
  "dd",
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "pattern",
  "mask",
  "use",
  "text",
  "tspan",
  "title",
];

const FORBIDDEN_VISUAL_HTML_TAGS = [
  "script",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "base",
  "link",
  "meta",
  "style",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "foreignObject",
  "animate",
  "animateMotion",
  "animateTransform",
  "set",
];

const ALLOWED_VISUAL_HTML_ATTRS = [
  "class",
  "id",
  "style",
  "dir",
  "lang",
  "title",
  "alt",
  "width",
  "height",
  "colspan",
  "rowspan",
  "scope",
  "start",
  "href",
  "target",
  "rel",
  "src",
  "viewBox",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-miterlimit",
  "text-anchor",
  "font-size",
  "font-family",
  "font-weight",
  "dominant-baseline",
  "vector-effect",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "fill-rule",
  "clip-rule",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "points",
  "transform",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
  "patternTransform",
  "patternContentUnits",
  "clip-path",
  "mask",
  "preserveAspectRatio",
  "xmlns",
  "xmlns:xlink",
  "xlink:href",
];

const SAFE_IMG_SRC_RE =
  /^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+|\{\{ASSET:[a-zA-Z0-9_.:-]+\}\})$/i;
const SAFE_LINK_HREF_RE = /^(?:https?:\/\/|mailto:|#)/i;
const SAFE_SVG_USE_HREF_RE = /^#[a-zA-Z0-9_:-]+$/;

function normalizeCssForInspection(raw: string): string {
  // Strip CSS comments and decode simple hex escapes so obfuscated payloads cannot bypass checks
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : "";
    });
}

function sanitizeCssUrlCalls(css: string): string {
  return css.replace(/url\(([^)]*)\)/gi, (full, inner: string) => {
    const trimmed = inner.trim().replace(/^['"]|['"]$/g, "").trim();
    if (
      /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
      /^\{\{ASSET:[a-zA-Z0-9_.:-]+\}\}$/.test(trimmed) ||
      /^#[a-zA-Z0-9_:-]+$/.test(trimmed)
    ) {
      return full;
    }
    return "none";
  });
}

function sanitizeInlineStyleAttribute(styleText: string): string {
  const normalized = normalizeCssForInspection(styleText);
  const safeDecls: string[] = [];
  for (const rawDecl of normalized.split(";")) {
    const colonIdx = rawDecl.indexOf(":");
    if (colonIdx <= 0) continue;
    const prop = rawDecl.slice(0, colonIdx).trim().toLowerCase();
    let val = rawDecl.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;
    if (!/^(?:--[a-z0-9_-]+|[a-z-]+)$/.test(prop)) continue;
    if (/^(?:behavior|-moz-binding)$/i.test(prop)) continue;
    if (/(?:expression\s*\(|javascript\s*:|vbscript\s*:|@import)/i.test(val)) {
      continue;
    }
    val = sanitizeCssUrlCalls(val);
    safeDecls.push(`${prop}:${val}`);
  }
  return safeDecls.join(";");
}

serverDOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
  const attr = data.attrName.toLowerCase();
  if (attr === "src") {
    if (!SAFE_IMG_SRC_RE.test(data.attrValue.trim())) {
      data.attrValue = "#blocked-external";
    }
    return;
  }
  if (attr === "href" || attr === "xlink:href") {
    const tag = node.nodeName.toLowerCase();
    const val = data.attrValue.trim();
    if (tag === "use" || attr === "xlink:href" || (node as Element).namespaceURI === "http://www.w3.org/2000/svg") {
      if (!SAFE_SVG_USE_HREF_RE.test(val)) {
        data.keepAttr = false;
      }
      return;
    }
    if (!SAFE_LINK_HREF_RE.test(val)) {
      data.attrValue = "#blocked-unsafe-link";
    }
    return;
  }
  if (/^(?:fill|stroke|mask|clip-path|filter|marker-(?:start|mid|end))$/.test(attr) &&
      /url\s*\(/i.test(data.attrValue) && !/^url\(#[a-z0-9_:-]+\)$/i.test(data.attrValue.trim())) {
    data.keepAttr = false;
    return;
  }
  if (attr === "style") {
    const cleaned = sanitizeInlineStyleAttribute(data.attrValue);
    if (!cleaned) {
      data.keepAttr = false;
    } else {
      data.attrValue = cleaned;
    }
  }
});

export function sanitizeVisualHtml(html: string): string {
  return serverDOMPurify.sanitize(html, {
    ALLOWED_TAGS: ALLOWED_VISUAL_HTML_TAGS,
    FORBID_TAGS: FORBIDDEN_VISUAL_HTML_TAGS,
    ALLOWED_ATTR: ALLOWED_VISUAL_HTML_ATTRS,
    ALLOW_DATA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

export function sanitizeVisualCss(css: string): string {
  const normalized = normalizeCssForInspection(css)
    .replace(/@import\b[^;]*;?/gi, "")
    .replace(/@charset\b[^;]*;?/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/(?:javascript|vbscript)\s*:/gi, "blocked:")
    .replace(/(?:behavior|-moz-binding)\s*:[^;]*(?:;|$)/gi, "");
  return sanitizeCssUrlCalls(normalized);
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findMatchingTagEnd(
  html: string,
  tagName: string,
  openTagEndIdx: number
): number {
  let depth = 1;
  const regex = new RegExp(`<\\/?${tagName}\\b[^>]*>`, "gi");
  regex.lastIndex = openTagEndIdx;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    if (m[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return m.index;
    } else if (!m[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return html.length;
}

function makePageId(): string {
  return `pg_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function makeInstanceId(prefix = "el"): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function isFlowingTemplatePage(pageName: string): boolean {
  const lower = pageName.toLowerCase();
  if (
    lower.includes("title") ||
    lower.includes("cover") ||
    lower.includes("table of contents") ||
    lower.includes("final")
  ) {
    return false;
  }
  return true;
}

export function extractEditablePagesFromHtml(
  bodyHtml: string
): VisualEditablePage[] {
  const pages: VisualEditablePage[] = [];
  const pageRegex =
    /<section\b([^>]*class="[^"]*fig-page[^"]*"[^>]*)>([\s\S]*?)<\/section>/gi;
  let pm: RegExpExecArray | null;
  let pageIndex = 0;

  while ((pm = pageRegex.exec(bodyHtml)) !== null) {
    const pageAttrs = pm[1];
    const pageContent = pm[2];
    const nodeIdMatch = /data-fig-node-id="([^"]*)"/i.exec(pageAttrs);
    const nameMatch = /data-page-name="([^"]*)"/i.exec(pageAttrs);
    const pageIdMatch = /data-page-id="([^"]*)"/i.exec(pageAttrs);
    const styleAttrMatch = /style="([^"]*)"/i.exec(pageAttrs);
    const pageStyle = styleAttrMatch ? styleAttrMatch[1] : "";
    const wMatch = /width:\s*([\d.]+)px/i.exec(pageStyle);
    const hMatch = /height:\s*([\d.]+)px/i.exec(pageStyle);

    const sourcePageNodeId = nodeIdMatch ? nodeIdMatch[1] : "page";
    const pageName = nameMatch ? nameMatch[1] : `Page ${pageIndex + 1}`;
    const pageId = pageIdMatch ? pageIdMatch[1] : makePageId();
    const widthPx = wMatch ? Number.parseFloat(wMatch[1]) : 595;
    const heightPx = hMatch ? Number.parseFloat(hMatch[1]) : 842;
    const layoutFixed = !/data-flexible-layout="true"/i.test(pageAttrs);
    const elements: VisualEditableElement[] = [];

    const elemRegex =
      /<(div|svg|img)\b([^>]*data-fig-node-id="([^"]*)"[^>]*)>/gi;
    let em: RegExpExecArray | null;
    while ((em = elemRegex.exec(pageContent)) !== null) {
      const tag = em[1].toLowerCase();
      const attrs = em[2];
      const nodeId = em[3];
      const classMatch = /class="([^"]*)"/i.exec(attrs);
      const cls = classMatch ? classMatch[1] : "";
      const styleMatch = /style="([^"]*)"/i.exec(attrs);
      const style = styleMatch ? styleMatch[1] : "";
      const editable = /data-editable="true"/i.test(attrs);
      const instMatch = /data-instance-id="([^"]*)"/i.exec(attrs);

      let type: VisualEditableElement["type"] = "container";
      if (tag === "svg" || cls.includes("fig-vector")) {
        type = "vector";
      } else if (cls.includes("fig-line")) {
        type = "line";
      } else if (tag === "img" || cls.includes("fig-image") || style.includes("url(")) {
        type = "image";
      } else if (cls.includes("fig-text")) {
        type = "text";
      }

      const isUser = /data-user-element="true"/i.test(attrs);
      const flowBehavior: "flowing" | "fixed" =
        !isUser && editable && nodeId !== "5:128" && !/data-flow="fixed"/i.test(attrs) && isFlowingTemplatePage(pageName)
          ? "flowing"
          : "fixed";
      const lockAttr = /data-locked="(true|false)"/i.exec(attrs);
      const locked = lockAttr ? lockAttr[1] === "true" : !isUser && !editable;
      const canvas = /data-canvas-object="true"/i.test(attrs);
      const geometry = canvas ? parseInlineStyleGeometry(style) : undefined;
      const groupId = /data-group-id="([^"]*)"/i.exec(attrs)?.[1];
      const elementKind = /data-element-kind="([^"]*)"/i.exec(attrs)?.[1] as VisualEditableElement["elementKind"];
      const metadata = { geometry, groupId, elementKind };

      if (type === "text") {
        const innerStart = em.index + em[0].length;
        const innerEnd = findMatchingTagEnd(pageContent, "div", innerStart);
        const innerHtml = pageContent.slice(innerStart, innerEnd);
        const instanceId = instMatch ? instMatch[1] : makeInstanceId("el");
        elements.push({
          instanceId,
          nodeId,
          type,
          editable,
          text: stripTags(innerHtml),
          html: innerHtml,
          style,
          pageIndex,
          origin: isUser ? "user" : "template",
          flowBehavior,
          locked,
          ...metadata,
        });
      } else if (type !== "container" || editable || canvas) {
        const instanceId = instMatch ? instMatch[1] : makeInstanceId("el");
        elements.push({
          instanceId,
          nodeId,
          type,
          editable,
          style,
          pageIndex,
          origin: isUser ? "user" : "template",
          flowBehavior,
          locked,
          ...metadata,
        });
      }
    }

    pages.push({
      pageId,
      pageIndex,
      pageName,
      sourcePageNodeId,
      widthPx,
      heightPx,
      layoutFixed,
      elements,
    });
    pageIndex += 1;
  }

  return pages;
}

export function buildFullHtmlFromSnapshot(
  rep: VisualDocumentRepresentationV1
): string {
  const cfg = rep.appearance;
  const pageDims =
    cfg.pageSize === "Letter"
      ? cfg.orientation === "landscape"
        ? "11in 8.5in"
        : "8.5in 11in"
      : cfg.orientation === "landscape"
      ? "297mm 210mm"
      : "210mm 297mm";

  const baseVarsCss = `
    :root {
      --document-primary: ${cfg.primaryColor};
      --document-secondary: ${cfg.secondaryColor};
      --document-accent: ${cfg.accentColor};
      --document-text: ${cfg.bodyTextColor};
      --document-heading: ${cfg.headingColor};
      --document-background: ${cfg.backgroundColor};
      --document-table-header: ${cfg.tableHeaderColor};
      --document-table-border: ${cfg.tableBorderColor};
      --font-heading: ${cfg.headingFont};
      --font-body: ${cfg.bodyFont};
      --font-mono: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      --body-size-pt: ${cfg.bodySizePt}pt;
      --heading-scale: ${cfg.headingScale};
      --line-height: ${cfg.lineHeight};
      --para-spacing-pt: ${cfg.paragraphSpacingPt}pt;
      --page-margin-mm: ${cfg.marginMm}mm;
    }
    @page { size: ${pageDims}; margin: 0; }
  `;

  const blankPagePrintCss = rep.editablePages.map((page, index) => {
    if (!page.blank || !page.pageId || !/^[a-zA-Z0-9_-]+$/.test(page.pageId)) return "";
    const width = clampFinite(page.widthPx, 300, 1600, 595);
    const height = clampFinite(page.heightPx, 300, 1600, 842);
    const paper = "briefready-blank-" + index;
    const selector = `section.fig-page[data-page-id="${page.pageId}"]`;
    return `@page ${paper} { size:${width}pt ${height}pt; margin:0; }
    @media print {
      ${selector} { page:${paper}; box-sizing:border-box; width:${width}pt !important; height:${height}pt !important; margin:0 !important; padding:0 !important; break-after:page; }
      ${selector} > .fig-canvas { width:${width}px !important; height:${height}px !important; transform:scale(1.3333333333) !important; transform-origin:0 0; }
    }`;
  }).join("\n");
  let bodyHtml = rep.snapshot.renderedBodyHtml;
  let themeCss = rep.snapshot.themeCss;
  for (const [assetName, dataUri] of Object.entries(
    rep.snapshot.assetDataUris
  )) {
    bodyHtml = bodyHtml.split(`{{ASSET:${assetName}}}`).join(dataUri);
    themeCss = themeCss.split(`{{ASSET:${assetName}}}`).join(dataUri);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${rep.visualDesign.name.replace(/</g, "&lt;")} — ${rep.adaptedContent.project.name.replace(/</g, "&lt;")}</title>
  <style>${baseVarsCss}\n${themeCss}\n${themeFontProperties(cfg.headingFontSelection, cfg.bodyFontSelection)}\n.fig-page[data-canvas-mode="true"] { overflow:hidden !important; }\n.user-inserted-element[data-compact-text] p { margin:0; }\n${blankPagePrintCss}</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

export type CreateVisualDocumentResult =
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "unsupported_design"; designId: string }
  | { status: "stale"; currentContentHash: string; currentConfigHash: string }
  | {
      status: "ok";
      document: Awaited<ReturnType<typeof createDocumentWithInitialVersion>>;
      deduplicated: boolean;
    };

export async function createVisualDocument(input: {
  ownerId: string;
  projectId: string;
  designId: string;
  title?: string;
  arrangement?: Partial<DocumentArrangement> | null;
  customization?: Partial<DesignCustomizationValues> | null;
  expectedContentHash?: string | null;
  expectedConfigHash?: string | null;
  idempotencyKey?: string | null;
}): Promise<CreateVisualDocumentResult> {
  if (!isVisualDesignCreationSupported(input.designId)) {
    return { status: "unsupported_design", designId: input.designId };
  }

  const design = getVisualDesignById(input.designId);
  const pack = design ? getProjectCompositionPack(design) : undefined;
  if (!design || !pack) {
    return { status: "not_found" };
  }

  const data = await ProjectDocumentDataService.getProjectDocumentData(
    input.projectId,
    input.ownerId
  );
  if (!data) return { status: "not_found" };
  if (data === "forbidden") return { status: "forbidden" };

  if (input.idempotencyKey) {
    const db = getDb();
    const idempotencyPred = isPostgresAuthoritative()
      ? "(dd.native_json::jsonb->>'idempotencyKey') = ?"
      : "json_extract(dd.native_json, '$.idempotencyKey') = ?";
    const existing = (await db
      .prepare(
        `SELECT d.id FROM documents d
         JOIN document_drafts dd ON dd.document_id = d.id
         WHERE d.project_id = ? AND d.owner_id = ?
           AND ${idempotencyPred}
         LIMIT 1`
      )
      .get(input.projectId, input.ownerId, input.idempotencyKey)) as
      | { id: string }
      | undefined;

    if (existing) {
      const auth = await getAuthorizedDocument(existing.id, input.ownerId);
      if (auth && auth !== "forbidden") {
        return {
          status: "ok",
          document: auth.document,
          deduplicated: true,
        };
      }
    }
  }

  const adapted = adaptProjectDocumentData(data, input.arrangement);
  const resolvedAppearance = mergeCustomization(design, input.customization);
  const currentConfigHash = computeVisualPreviewConfigHash({
    designId: design.id,
    designVersion: design.version,
    contentHash: adapted.contentHash,
    customization: resolvedAppearance,
  });

  if (
    (input.expectedContentHash &&
      input.expectedContentHash !== adapted.contentHash) ||
    (input.expectedConfigHash && input.expectedConfigHash !== currentConfigHash)
  ) {
    return {
      status: "stale",
      currentContentHash: adapted.contentHash,
      currentConfigHash,
    };
  }
  const rawBodyHtml = await composeProjectVisualBody(pack, resolvedAppearance, adapted);
  const sanitizedBodyHtml = stampInstanceIdsOnHtml(sanitizeVisualHtml(rawBodyHtml));
  const sanitizedCss = sanitizeVisualCss(
    getProjectTemplateTheme(pack).split("{{DESIGN_NAME}}").join(pack.manifest.name)
  );
  const editablePages = extractEditablePagesFromHtml(sanitizedBodyHtml);

  const representation: VisualDocumentRepresentationV1 = {
    format: VISUAL_DOCUMENT_FORMAT,
    schemaVersion: VISUAL_DOCUMENT_SCHEMA_VERSION,
    dataSchemaVersion: data.schemaVersion,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    sourceProjectId: data.project.id,
    contentHash: adapted.contentHash,
    visualDesign: {
      id: design.id,
      name: design.name,
      version: design.version,
      sourceFormat: pack.manifest.sourceFormat,
      provenance: design.provenance,
    },
    arrangement: adapted.arrangement,
    appearance: resolvedAppearance,
    fontAssets: fontReferences(sanitizedBodyHtml, resolvedAppearance.headingFont, resolvedAppearance.bodyFont),
    adaptedContent: adapted,
    editablePages,
    snapshot: {
      renderedBodyHtml: sanitizedBodyHtml,
      themeCss: sanitizedCss,
      assetDataUris: { ...pack.assetDataUris },
    },
  };

  const fullHtml = buildFullHtmlFromSnapshot(representation);
  const pdfBuffer = await renderVisualDesignPdfBuffer(
    fullHtml,
    resolvedAppearance
  );
  validatePdfBuffer(pdfBuffer);

  const finalTitle =
    input.title && input.title.trim() ? input.title.trim() : data.project.name;

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: data.project.id,
    buffer: pdfBuffer,
    contentType: "application/pdf",
    originalFilename: `${finalTitle.replace(/\s+/g, "_")}.pdf`,
  });

  const document = await createDocumentWithInitialVersion({
    projectId: data.project.id,
    ownerId: input.ownerId,
    title: finalTitle,
    documentType: "visual_layout",
    editorType: "native",
    nativeJson: representation as unknown as Record<string, unknown>,
    pdfAssetId: asset.id,
    pageConfiguration: {
      pageSize: resolvedAppearance.pageSize,
      orientation: resolvedAppearance.orientation,
      marginTopMm: resolvedAppearance.marginMm,
      marginRightMm: resolvedAppearance.marginMm,
      marginBottomMm: resolvedAppearance.marginMm,
      marginLeftMm: resolvedAppearance.marginMm,
      includeCoverPage: resolvedAppearance.showCover,
      includeHeader: resolvedAppearance.showHeader,
      includeFooter: resolvedAppearance.showFooter,
      includePageNumbers: resolvedAppearance.showPageNumbers,
    },
    changeType: "initial_generation",
    changeSummary: `Created deterministic visual document using ${design.name} (${design.id})`,
    createdBy: input.ownerId,
  });

  return {
    status: "ok",
    document,
    deduplicated: false,
  };
}

export async function getSavedVisualDocumentPdf(
  documentId: string,
  ownerId: string
): Promise<
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "invalid_type" }
  | { status: "ok"; buffer: Buffer; filename: string; pageCount: number }
> {
  const auth = await getAuthorizedDocument(documentId, ownerId);
  if (!auth) return { status: "not_found" };
  if (auth === "forbidden") return { status: "forbidden" };

  const nativeJson = auth.document.draft?.nativeJson as
    | VisualDocumentRepresentationV1
    | undefined;
  if (!nativeJson || nativeJson.format !== VISUAL_DOCUMENT_FORMAT) {
    return { status: "invalid_type" };
  }

  let pdfBuffer: Buffer | null = null;
  const pdfAssetId =
    auth.draftRow?.draft_pdf_asset_id ??
    auth.currentVersionRow?.pdf_asset_id ??
    null;

  if (pdfAssetId) {
    try {
      pdfBuffer = (await readFileAssetBuffer(pdfAssetId)).buffer;
    } catch {
      pdfBuffer = null;
    }
  }

  if (!pdfBuffer) {
    const fullHtml = buildFullHtmlFromSnapshot(nativeJson);
    pdfBuffer = await renderVisualDesignPdfBuffer(
      fullHtml,
      nativeJson.appearance
    );
  }

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  return {
    status: "ok",
    buffer: pdfBuffer,
    filename: `${auth.document.title.replace(/\s+/g, "_")}.pdf`,
    pageCount: pdfDoc.getPageCount(),
  };
}

function escapeHtmlWithBreaks(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const paragraphs = escaped.split(/\n{2,}/);
  if (paragraphs.length > 1) {
    return paragraphs
      .map((p) => `<p style="margin:0 0 7px 0;line-height:16px;">${p.replace(/\n/g, "<br/>")}</p>`)
      .join("");
  }
  return escaped.replace(/\n/g, "<br/>");
}

function stampInstanceIdsOnHtml(renderedBodyHtml: string): string {
  let pageIndex = 0;
  return renderedBodyHtml.replace(
    /<section\b([^>]*class="[^"]*fig-page[^"]*"[^>]*)>([\s\S]*?)<\/section>/gi,
    (_fullSec, secAttrs: string, secInner: string) => {
      const hasPageId = /data-page-id=/i.test(secAttrs);
      const nextSecAttrs = hasPageId
        ? secAttrs
        : `${secAttrs} data-page-id="${makePageId()}"`;
      let elemIdx = 0;
      const stampedInner = secInner.replace(
        /<(div|svg)\b([^>]*data-fig-node-id="([^"]*)"[^>]*)>/gi,
        (full, tag: string, attrs: string, nodeId: string) => {
          const isText = /class="[^"]*fig-text/i.test(attrs);
          const isVector =
            tag.toLowerCase() === "svg" || /class="[^"]*fig-vector/i.test(attrs);
          const isLine = /class="[^"]*fig-line/i.test(attrs);
          const isImg = /style="[^"]*url\(/i.test(attrs);
          const isEditable = /data-editable="true"/i.test(attrs);
          if (!isText && !isVector && !isLine && !isImg && !isEditable) {
            return full;
          }
          const instanceId = `p${pageIndex}_${nodeId}_${elemIdx++}`;
          if (/data-instance-id=/i.test(attrs)) return full;
          return `<${tag}${attrs} data-instance-id="${instanceId}">`;
        }
      );
      pageIndex += 1;
      return `<section${nextSecAttrs}>${stampedInner}</section>`;
    }
  );
}

function replaceTextNodeInSectionHtml(
  sectionHtml: string,
  nodeId: string,
  newInnerHtml: string,
  instanceId?: string
): string {
  const targetAttr = instanceId
    ? `data-instance-id="${instanceId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`
    : `data-fig-node-id="${nodeId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`;
  const openRegex = new RegExp(`<div\\b[^>]*${targetAttr}[^>]*>`, "i");
  let match = openRegex.exec(sectionHtml);
  if (!match && instanceId) {
    // Fallback for documents created before data-instance-id was stamped
    const fallbackRegex = new RegExp(
      `<div\\b[^>]*data-fig-node-id="${nodeId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`,
      "i"
    );
    match = fallbackRegex.exec(sectionHtml);
  }
  if (!match) return sectionHtml;
  const contentStart = match.index + match[0].length;
  const contentEnd = findMatchingTagEnd(sectionHtml, "div", contentStart);
  return (
    sectionHtml.slice(0, contentStart) +
    newInnerHtml +
    sectionHtml.slice(contentEnd)
  );
}

function applyEditsToBodyHtml(
  renderedBodyHtml: string,
  edits: Array<{ pageIndex: number; nodeId: string; instanceId?: string; innerHtml: string }>
): string {
  const editsByPage = new Map<
    number,
    Array<{ nodeId: string; instanceId?: string; innerHtml: string }>
  >();
  for (const e of edits) {
    const arr = editsByPage.get(e.pageIndex) ?? [];
    arr.push({ nodeId: e.nodeId, instanceId: e.instanceId, innerHtml: e.innerHtml });
    editsByPage.set(e.pageIndex, arr);
  }

  let currentPageIdx = 0;
  return renderedBodyHtml.replace(
    /<section\b[^>]*class="[^"]*fig-page[^"]*"[^>]*>[\s\S]*?<\/section>/gi,
    (sectionHtml) => {
      const pageEdits = editsByPage.get(currentPageIdx);
      currentPageIdx += 1;
      if (!pageEdits || pageEdits.length === 0) return sectionHtml;
      let updated = sectionHtml;
      for (const edit of pageEdits) {
        updated = replaceTextNodeInSectionHtml(
          updated,
          edit.nodeId,
          edit.innerHtml,
          edit.instanceId
        );
      }
      return updated;
    }
  );
}

export interface VisualDraftTextEdit {
  pageIndex: number;
  nodeId: string;
  instanceId?: string;
  text: string;
  html?: string;
}

export interface VisualElementOperation {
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
  geometry?: VisualElementGeometry;
  html?: string;
  appearanceCss?: string;
  text?: string;
  assetId?: string | null;
  alt?: string;
  shapeProps?: VisualShapeProps;
  styleProps?: VisualElementStyleProps;
  groupId?: string | null;
  rotation?: number;
  locked?: boolean;
  flowBehavior?: "flowing" | "fixed";
}

export interface VisualPageOperation {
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
  restoredPages?: VisualEditablePage[];
  restoredBodyHtml?: string;
}

function pageBackground(value: unknown): string | undefined {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

function sanitizeGeometry(
  raw?: Partial<VisualElementGeometry> | null,
  fallback?: VisualElementGeometry
): VisualElementGeometry {
  const base = fallback ?? { x: 48, y: 120, width: 260, height: 60, zIndex: 30, rotation: 0 };
  return {
    x: clampFinite(raw?.x, -10000, 10000, base.x),
    y: clampFinite(raw?.y, -10000, 10000, base.y),
    width: clampFinite(raw?.width, 1, 10000, base.width),
    height: clampFinite(raw?.height, 1, 10000, base.height),
    zIndex: Math.round(clampFinite(raw?.zIndex, 1, 10000, base.zIndex)),
    ...(raw?.rotation !== undefined || base.rotation !== undefined
      ? { rotation: Math.round(clampFinite(raw?.rotation, -360, 360, base.rotation ?? 0)) }
      : {}),
  };
}

function sanitizeColor(val: unknown, fallback: string): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (trimmed === "transparent" || trimmed === "none") return trimmed;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function sanitizeAttrText(val: unknown): string {
  if (typeof val !== "string") return "";
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildStylePropsCss(sp?: VisualElementStyleProps): string {
  if (!sp) return "";
  const parts: string[] = [];
  if (sp.backgroundGradient && /^linear-gradient\([^;{}<>]+\)$/i.test(sp.backgroundGradient.trim())) {
    parts.push(`background:${sp.backgroundGradient.trim()}`);
  } else if (sp.backgroundColor) {
    parts.push(`background-color:${sanitizeColor(sp.backgroundColor, "transparent")}`);
  }
  if (sp.color) parts.push(`color:${sanitizeColor(sp.color, "#111827")}`);
  if (sp.borderColor && sp.borderWidth !== undefined) {
    const bw = clampFinite(sp.borderWidth, 0, 24, 1);
    parts.push(`border:${bw}px solid ${sanitizeColor(sp.borderColor, "#CBD5E1")}`);
  } else if (sp.borderWidth !== undefined) {
    parts.push(`border-width:${clampFinite(sp.borderWidth, 0, 24, 0)}px`);
  }
  if (sp.borderRadius !== undefined) {
    parts.push(`border-radius:${clampFinite(sp.borderRadius, 0, 200, 0)}px`);
  }
  if (sp.opacity !== undefined) {
    parts.push(`opacity:${clampFinite(sp.opacity, 0.05, 1, 1)}`);
  }
  if (sp.boxShadow && /^[\w\s(),.#%-]+$/i.test(sp.boxShadow) && !/expression|url\(/i.test(sp.boxShadow)) {
    parts.push(`box-shadow:${sp.boxShadow}`);
  }
  if (sp.textShadow && /^[\w\s(),.#%-]+$/i.test(sp.textShadow) && !/expression|url\(/i.test(sp.textShadow)) {
    parts.push(`text-shadow:${sp.textShadow}`);
  }
  if (sp.padding !== undefined) {
    parts.push(`padding:${clampFinite(sp.padding, 0, 64, 0)}px`);
  }
  if (sp.textAlign && /^(left|center|right|justify)$/.test(sp.textAlign)) {
    parts.push(`text-align:${sp.textAlign}`);
  }
  if (sp.fontFamily && /^[\w\s,'"-]+$/i.test(sp.fontFamily)) {
    parts.push(`font-family:${sp.fontFamily}`);
  }
  if (sp.fontSize !== undefined) {
    parts.push(`font-size:${clampFinite(sp.fontSize, 6, 144, 12)}px`);
  }
  if (sp.fontStyle === "italic" || sp.fontStyle === "normal") parts.push(`font-style:${sp.fontStyle}`);
  const axes = fontVariation(sp.fontAxes ?? {});
  if (axes) parts.push(`font-variation-settings:${axes}`);
  if (sp.fontWeight && /^(normal|bold|[1-9][0-9]{0,2}|1000)$/.test(String(sp.fontWeight))) {
    parts.push(`font-weight:${sp.fontWeight}`);
  }
  if (sp.lineHeight !== undefined) {
    parts.push(`line-height:${clampFinite(sp.lineHeight, 0.8, 4, 1.4)}`);
  }
  return parts.length > 0 ? `${parts.join(";")};` : "";
}

function buildImageFilterCss(sp?: VisualElementStyleProps): string {
  if (!sp) return "";
  const b = clampFinite(sp.brightness, 20, 200, 100);
  const c = clampFinite(sp.contrast, 20, 200, 100);
  const s = clampFinite(sp.saturation, 0, 200, 100);
  if (b === 100 && c === 100 && s === 100) return "";
  return `filter:brightness(${b}%) contrast(${c}%) saturate(${s}%);`;
}

function buildShapeSvg(shape: VisualShapeProps, width: number, height: number): string {
  const w = Math.max(16, width);
  const h = Math.max(2, height);
  const fill = sanitizeColor(shape.fillColor, "transparent");
  const stroke = sanitizeColor(shape.strokeColor, "#FE695A");
  const sw = clampFinite(shape.strokeWidth, 0, 24, 2);
  const opacity = clampFinite(shape.opacity, 0.05, 1, 1);

  if (shape.kind === "h-line" || shape.kind === "dashed-line" || shape.kind === "dotted-line") {
    const midY = Math.max(1, h / 2);
    const dash =
      shape.kind === "dashed-line"
        ? ` stroke-dasharray="8 5"`
        : shape.kind === "dotted-line"
        ? ` stroke-dasharray="2 4" stroke-linecap="round"`
        : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${Math.max(4, h)}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${midY}" x2="${w}" y2="${midY}" stroke="${stroke}" stroke-width="${Math.max(1, sw)}"${dash} /></svg>`;
  }
  if (shape.kind === "double-line") {
    const vh = Math.max(8, h);
    const y1 = Math.max(2, vh * 0.3);
    const y2 = Math.min(vh - 2, vh * 0.7);
    const lineW = Math.max(1, sw);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${vh}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${y1}" x2="${w}" y2="${y1}" stroke="${stroke}" stroke-width="${lineW}" /><line x1="0" y1="${y2}" x2="${w}" y2="${y2}" stroke="${stroke}" stroke-width="${lineW}" /></svg>`;
  }
  if (shape.kind === "v-line") {
    const midX = Math.max(1, w / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${Math.max(4, w)} ${h}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="${midX}" y1="0" x2="${midX}" y2="${h}" stroke="${stroke}" stroke-width="${Math.max(1, sw)}" /></svg>`;
  }
  if (shape.kind === "arrow") {
    const midY = Math.max(6, h / 2);
    const vh = Math.max(12, h);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${vh}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${midY}" x2="${Math.max(8, w - 10)}" y2="${midY}" stroke="${stroke}" stroke-width="${Math.max(1.5, sw)}" /><polygon points="${w},${midY} ${Math.max(0, w - 11)},${midY - 5} ${Math.max(0, w - 11)},${midY + 5}" fill="${stroke}" /></svg>`;
  }
  if (shape.kind === "triangle") {
    const pad = sw / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${w / 2},${pad} ${w - pad},${h - pad} ${pad},${h - pad}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "diamond") {
    const pad = sw / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${w / 2},${pad} ${w - pad},${h / 2} ${w / 2},${h - pad} ${pad},${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "hexagon") {
    const pad = sw / 2;
    const x1 = w * 0.25;
    const x2 = w * 0.75;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${x1},${pad} ${x2},${pad} ${w - pad},${h / 2} ${x2},${h - pad} ${x1},${h - pad} ${pad},${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "semicircle") {
    const pad = sw / 2;
    const rx = Math.max(2, w / 2 - pad);
    const ry = Math.max(2, h - sw);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><path d="M ${pad},${h - pad} A ${rx},${ry} 0 0 1 ${w - pad},${h - pad} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "circle" || shape.kind === "ellipse") {
    const cx = w / 2;
    const cy = h / 2;
    const rx = Math.max(2, cx - sw / 2);
    const ry = Math.max(2, cy - sw / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  const rx = shape.kind === "rounded-rect" ? 10 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><rect x="${sw / 2}" y="${sw / 2}" width="${Math.max(2, w - sw)}" height="${Math.max(2, h - sw)}" rx="${rx}" ry="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
}

function buildUserElementHtml(elem: VisualEditableElement): string {
  const g = sanitizeGeometry(elem.geometry);
  const kind = elem.elementKind || "textbox";
  const instanceId = sanitizeAttrText(elem.instanceId || "");
  const nodeId = sanitizeAttrText(elem.nodeId || `user:${instanceId}`);
  const isTextEditable =
    kind === "textbox" || kind === "heading" || kind === "table" || kind === "component";
  const rot = g.rotation ?? elem.rotation ?? 0;
  const rotCss = rot !== 0 ? `transform:rotate(${rot}deg);` : "";
  const lockAttr = elem.locked ? ' data-locked="true"' : ' data-locked="false"';
  const flowAttr = ` data-flow="${elem.flowBehavior === "flowing" ? "flowing" : "fixed"}"`;
  const groupAttr = elem.groupId ? ` data-group-id="${sanitizeAttrText(elem.groupId)}"` : "";
  const extraStyleCss = buildStylePropsCss(elem.styleProps);
  const fallbackFamily = /(?:^|;)font-family:/.test(extraStyleCss) ? "" : "font-family:var(--font-body,Roboto,sans-serif);";

  const baseStyle =
    kind === "shape" || kind === "line" || kind === "vector" || kind === "frame"
      ? `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;height:${g.height}px;z-index:${g.zIndex};${rotCss}${extraStyleCss}`
      : kind === "image"
      ? `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;height:${g.height}px;z-index:${g.zIndex};overflow:hidden;${rotCss}${extraStyleCss}`
      : `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;min-height:${g.height}px;z-index:${g.zIndex};${rotCss}${fallbackFamily}font-size:var(--body-size-pt,10pt);line-height:var(--line-height,1.4);color:var(--document-text,#111827);${extraStyleCss}`;

  let inner = "";
  if (kind === "image" && elem.assetId) {
    const safeAlt = sanitizeAttrText(elem.alt || "Inserted image");
    const mask = elem.styleProps?.frameMask;
    const clip = mask && Object.prototype.hasOwnProperty.call(frameClips, mask) ? "clip-path:" + frameClips[mask] + ";" : "";
    const fit = elem.styleProps?.imageFit || (mask ? "cover" : "contain");
    const filterCss = buildImageFilterCss(elem.styleProps);
    const cropScale = clampFinite(elem.styleProps?.cropScale, 1, 3, 1);
    const cropX = clampFinite(elem.styleProps?.cropX, 0, 100, 50);
    const cropY = clampFinite(elem.styleProps?.cropY, 0, 100, 50);
    const imgTransform = cropScale > 1 ? `transform:scale(${cropScale});transform-origin:${cropX}% ${cropY}%;` : "";
    inner = `<img src="{{ASSET:visual_${sanitizeAttrText(elem.assetId)}}}" alt="${safeAlt}" style="width:100%;height:100%;object-fit:${fit};object-position:${cropX}% ${cropY}%;${imgTransform}${filterCss}${clip}display:block;" />`;
  } else if ((kind === "shape" || kind === "line") && elem.shapeProps) {
    inner = buildShapeSvg(elem.shapeProps, g.width, g.height);
  } else {
    inner = sanitizeVisualHtml(elem.html || "<p>Text</p>");
  }

  const safeStyle = sanitizeAttrText(baseStyle + (elem.appearanceCss || ""));
  return `<div class="fig-node user-inserted-element fig-${kind}" data-user-element="true"${elem.styleProps?.compactText ? ' data-compact-text="true"' : ""} data-origin="user" data-element-kind="${kind}" data-fig-node-id="${nodeId}" data-instance-id="${instanceId}" data-editable="${isTextEditable ? "true" : "false"}"${lockAttr}${flowAttr}${groupAttr} style="${safeStyle}">${inner}</div>`;
}

function splitPageSections(bodyHtml: string): string[] {
  const matches = bodyHtml.match(
    /<section\b[^>]*class="[^"]*fig-page[^"]*"[^>]*>[\s\S]*?<\/section>/gi
  );
  return matches ?? [];
}

function setAttrOnSectionOpenTag(sectionHtml: string, attrName: string, attrVal: string): string {
  const gtIdx = sectionHtml.indexOf(">");
  if (gtIdx === -1) return sectionHtml;
  const openTag = sectionHtml.slice(0, gtIdx);
  const attrRegex = new RegExp(`\\s${attrName}="[^"]*"`, "i");
  const nextOpen = attrRegex.test(openTag)
    ? openTag.replace(attrRegex, ` ${attrName}="${attrVal}"`)
    : `${openTag} ${attrName}="${attrVal}"`;
  return nextOpen + sectionHtml.slice(gtIdx);
}

function duplicateSectionHtmlWithNewIds(
  sectionHtml: string,
  newPageId: string,
  oldToNewInstance: Map<string, string>
): string {
  let out = setAttrOnSectionOpenTag(sectionHtml, "data-page-id", newPageId);
  out = out.replace(/data-instance-id="([^"]*)"/gi, (_m, oldId: string) => {
    let nextId = oldToNewInstance.get(oldId);
    if (!nextId) {
      nextId = makeInstanceId("dup");
      oldToNewInstance.set(oldId, nextId);
    }
    return `data-instance-id="${nextId}"`;
  });
  out = out.replace(/data-fig-node-id="user:([^"]*)"/gi, (_m, oldUserId: string) => {
    const nextId = oldToNewInstance.get(oldUserId);
    return nextId ? `data-fig-node-id="user:${nextId}"` : _m;
  });
  return out;
}

function buildNewPageSectionAndModel(
  designId: string,
  templateKind: NonNullable<VisualPageOperation["templateKind"]>,
  newPageId: string,
  pageIndex: number,
  customName?: string,
  paper?: { width: number; height: number; background: string }
): { sectionHtml: string; pageModel: VisualEditablePage } {
  if (templateKind === "blank" && paper) {
    const { width, height, background } = paper;
    const pageName = customName || "Blank Page";
    const sectionHtml = `<section class="fig-page" data-fig-node-id="user:page" data-page-name="${sanitizeAttrText(pageName)}" data-page-id="${sanitizeAttrText(newPageId)}" data-flexible-layout="true" data-canvas-mode="true" style="position:relative;width:${width}px;height:${height}px;background:${background};overflow:hidden"><div class="fig-canvas" data-canvas-surface="true" style="position:relative;width:100%;height:100%;background:inherit;transform:none"></div></section>`;
    return {
      sectionHtml,
      pageModel: { pageId: newPageId, pageIndex, pageName, sourcePageNodeId: "user:page", widthPx: width, heightPx: height,
        blank: true, backgroundColor: background, layoutFixed: false, elements: [] },
    };
  }
  const pack = getTemplatePackById(designId);
  const bodyInstId = makeInstanceId("body");
  const footerInstId = makeInstanceId("pgnum");

  if (templateKind !== "blank" && pack?.pageHtmls?.length) {
    const matchKey =
      templateKind === "two-column"
        ? "two-column"
        : templateKind === "section-header"
        ? "section"
        : "content";
    const sourceHtml =
      pack.pageHtmls.find((h) => h.toLowerCase().includes(matchKey)) ??
      pack.pageHtmls.find(
        (h) =>
          !h.toLowerCase().includes("title page") &&
          !h.toLowerCase().includes("table of contents")
      );
    if (sourceHtml) {
      let stamped = stampInstanceIdsOnHtml(sanitizeVisualHtml(sourceHtml));
      const oldToNew = new Map<string, string>();
      stamped = duplicateSectionHtmlWithNewIds(stamped, newPageId, oldToNew);
      if (customName) {
        stamped = setAttrOnSectionOpenTag(stamped, "data-page-name", sanitizeAttrText(customName));
      }
      const extracted = extractEditablePagesFromHtml(stamped);
      if (extracted[0]) {
        extracted[0].pageId = newPageId;
        extracted[0].pageIndex = pageIndex;
        return { sectionHtml: stamped, pageModel: extracted[0] };
      }
    }
  }

  const pageName = customName || (templateKind === "blank" ? "Blank Page" : "Content Page");
  const sectionHtml = `<section class="fig-page" data-fig-node-id="user:page" data-page-name="${sanitizeAttrText(pageName)}" data-page-id="${newPageId}" data-flexible-layout="true" style="position:relative;width:595px;height:842px;background:#FFFFFF;overflow:hidden;"><div class="fig-node fig-text" data-fig-node-id="user:${bodyInstId}" data-instance-id="${bodyInstId}" data-editable="true" data-flow="flowing" style="position:absolute;left:48px;top:64px;width:499px;min-height:680px;font-family:var(--font-body,Roboto,sans-serif);font-size:var(--body-size-pt,10pt);line-height:var(--line-height,1.4);color:var(--document-text,#111827);"><p>Start typing on this page...</p></div><div class="fig-node fig-text" data-fig-node-id="5:128" data-instance-id="${footerInstId}" data-editable="false" style="position:absolute;left:277px;top:804px;width:41px;height:18px;text-align:center;font-size:9pt;color:#6B7280;">${pageIndex + 1}</div></section>`;

  const pageModel: VisualEditablePage = {
    pageId: newPageId,
    pageIndex,
    pageName,
    sourcePageNodeId: "user:page",
    widthPx: 595,
    heightPx: 842,
    layoutFixed: false,
    elements: [
      {
        instanceId: bodyInstId,
        nodeId: `user:${bodyInstId}`,
        type: "text",
        editable: true,
        text: "Start typing on this page...",
        html: "<p>Start typing on this page...</p>",
        style: "position:absolute;left:48px;top:64px;width:499px;min-height:680px;",
        pageIndex,
        origin: "user",
        flowBehavior: "flowing",
        locked: false,
      },
    ],
  };
  return { sectionHtml, pageModel };
}

function syncPageNumbersAndToc(
  pages: VisualEditablePage[],
  sections: string[]
): string[] {
  // Update footer page numbers (5:128) on every page
  const updatedSections = sections.map((sec, idx) => {
    const page = pages[idx];
    if (page) {
      page.pageIndex = idx;
      for (const el of page.elements) {
        el.pageIndex = idx;
      }
    }
    return replaceTextNodeInSectionHtml(sec, "5:128", String(idx + 1));
  });

  // Update Table of Contents page numbers if a TOC page exists
  const tocIdx = pages.findIndex((p) =>
    p.pageName.toLowerCase().includes("table of contents")
  );
  if (tocIdx !== -1 && updatedSections[tocIdx]) {
    const tocSlots = [
      ["6:32", "6:31"],
      ["6:30", "6:29"],
      ["6:28", "6:27"],
      ["6:26", "6:25"],
      ["6:24", "6:23"],
      ["6:22", "6:21"],
      ["15:383", "15:382"],
      ["15:381", "15:380"],
      ["15:379", "15:378"],
      ["15:377", "15:376"],
      ["15:375", "15:374"],
      ["15:373", "15:372"],
    ];
    let tocSec = updatedSections[tocIdx];
    const tocPage = pages[tocIdx];
    for (const [labelId, numId] of tocSlots) {
      const labelEl = tocPage.elements.find((e) => e.nodeId === labelId);
      const labelText = labelEl?.text?.trim();
      if (!labelText) continue;
      const targetIdx = pages.findIndex(
        (p, i) =>
          i !== tocIdx &&
          (p.pageName.toLowerCase().includes(labelText.toLowerCase()) ||
            p.elements.some(
              (el) =>
                el.type === "text" &&
                el.text &&
                el.text.toLowerCase().includes(labelText.toLowerCase())
            ))
      );
      if (targetIdx !== -1) {
        tocSec = replaceTextNodeInSectionHtml(tocSec, numId, String(targetIdx + 1));
        const numEl = tocPage.elements.find((e) => e.nodeId === numId);
        if (numEl) {
          numEl.text = String(targetIdx + 1);
          numEl.html = String(targetIdx + 1);
        }
      }
    }
    updatedSections[tocIdx] = tocSec;
  }

  return updatedSections;
}

function parseInlineStyleGeometry(style: string): VisualElementGeometry {
  const num = (prop: string, fb: number) => {
    const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*(-?[\\d.]+)px`, "i").exec(style);
    return m ? Number.parseFloat(m[1]) : fb;
  };
  const z = /(?:^|;)\s*z-index\s*:\s*(\d+)/i.exec(style);
  const rot = /rotate\((-?[\d.]+)deg\)/i.exec(style);
  return {
    x: num("left", 0),
    y: num("top", 0),
    width: num("width", 200),
    height: num("height", num("min-height", 40)),
    zIndex: z ? Number.parseInt(z[1], 10) : 10,
    rotation: rot ? Number.parseFloat(rot[1]) : 0,
  };
}

function mergeStyleCssProperties(existingStyle: string, updates: Record<string, string>): string {
  const map = new Map<string, string>();
  for (const decl of existingStyle.split(";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    const k = decl.slice(0, idx).trim().toLowerCase();
    const v = decl.slice(idx + 1).trim();
    if (k && v) map.set(k, v);
  }
  for (const [k, v] of Object.entries(updates)) {
    if (v === "") map.delete(k.toLowerCase());
    else map.set(k.toLowerCase(), v);
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

function patchTemplateElementInSectionHtml(
  sectionHtml: string,
  elem: VisualEditableElement,
  remove: boolean
): string {
  const escInst = (elem.instanceId || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escNode = (elem.nodeId || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let match: RegExpExecArray | null = null;
  if (escInst) {
    match = new RegExp(`<(div|svg|img)\\b[^>]*data-instance-id="${escInst}"[^>]*>`, "i").exec(sectionHtml);
  }
  if (!match && escNode) {
    match = new RegExp(`<(div|svg|img)\\b[^>]*data-fig-node-id="${escNode}"[^>]*>`, "i").exec(sectionHtml);
  }
  if (!match) return sectionHtml;

  const tagName = match[1].toLowerCase();
  const contentStart = match.index + match[0].length;
  const contentEnd = findMatchingTagEnd(sectionHtml, tagName, contentStart);
  const fullEnd = tagName === "img" ? contentStart : contentEnd + `</${tagName}>`.length;
  if (remove) {
    return sectionHtml.slice(0, match.index) + sectionHtml.slice(fullEnd);
  }

  let openTag = match[0];
  const g = elem.geometry;
  const updates: Record<string, string> = {};
  if (g) {
    updates.left = `${g.x}px`;
    updates.top = `${g.y}px`;
    updates.width = `${g.width}px`;
    if (elem.type === "text") {
      updates["min-height"] = `${g.height}px`;
    } else {
      updates.height = `${g.height}px`;
    }
    updates["z-index"] = `${g.zIndex}`;
    const rot = g.rotation ?? elem.rotation ?? 0;
    updates.transform = rot !== 0 ? `rotate(${rot}deg)` : "";
  }
  const spCss = buildStylePropsCss(elem.styleProps);
  if (spCss) {
    for (const decl of spCss.split(";")) {
      const idx = decl.indexOf(":");
      if (idx === -1) continue;
      updates[decl.slice(0, idx).trim()] = decl.slice(idx + 1).trim();
    }
  }

  const styleMatch = /\bstyle="([^"]*)"/i.exec(openTag);
  // Read the attribute as CSS after decoding HTML entities. Splitting the
  // serialized attribute on semicolons also splits entities such as &quot;.
  const parsedTag = jsdomWindow.document.createElement("template");
  parsedTag.innerHTML = tagName === "img" ? openTag : `${openTag}</${tagName}>`;
  const existingStyle = parsedTag.content.firstElementChild?.getAttribute("style") ?? elem.style ?? "";
  const nextStyle = sanitizeAttrText(mergeStyleCssProperties(existingStyle, updates));
  if (styleMatch) {
    openTag = openTag.replace(/\bstyle="[^"]*"/i, `style="${nextStyle}"`);
  } else {
    openTag = openTag.replace(/>$/, ` style="${nextStyle}">`);
  }
  if (elem.flowBehavior) {
    const flowAttr = `data-flow="${elem.flowBehavior}"`;
    openTag = /\bdata-flow="/i.test(openTag)
      ? openTag.replace(/\bdata-flow="[^"]*"/i, flowAttr)
      : openTag.replace(/>$/, ` ${flowAttr}>`);
  }
  if (elem.locked !== undefined) {
    if (/\bdata-locked="/i.test(openTag)) {
      openTag = openTag.replace(/\bdata-locked="[^"]*"/i, `data-locked="${elem.locked ? "true" : "false"}"`);
    } else {
      openTag = openTag.replace(/>$/, ` data-locked="${elem.locked ? "true" : "false"}">`);
    }
  }
  if (elem.groupId !== undefined) {
    if (/\bdata-group-id="/i.test(openTag)) {
      openTag = elem.groupId
        ? openTag.replace(/\bdata-group-id="[^"]*"/i, `data-group-id="${sanitizeAttrText(elem.groupId)}"`)
        : openTag.replace(/\s*\bdata-group-id="[^"]*"/i, "");
    } else if (elem.groupId) {
      openTag = openTag.replace(/>$/, ` data-group-id="${sanitizeAttrText(elem.groupId)}">`);
    }
  }

  let content = sectionHtml.slice(contentStart);
  if (/^<svg\b/i.test(openTag) && elem.styleProps?.color) {
    content = content.replace(/^[\s\S]*?<\/svg>/i, (svg) =>
      svg.replace(/\b(fill|stroke)="(?!none")[^"]+"/gi, '$1="currentColor"')
    );
  }
  return sectionHtml.slice(0, match.index) + openTag + content;
}

function replaceOrDeleteUserElementInSectionHtml(
  sectionHtml: string,
  instanceId: string,
  replacementHtml: string | null
): string {
  const escapedId = instanceId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const openRegex = new RegExp(
    `<div\\b[^>]*data-instance-id="${escapedId}"[^>]*>`,
    "i"
  );
  const match = openRegex.exec(sectionHtml);
  if (!match) {
    if (!replacementHtml) return sectionHtml;
    const surface = /<div\b[^>]*data-canvas-surface="true"[^>]*>/i.exec(sectionHtml);
    const closeIdx = surface ? findMatchingTagEnd(sectionHtml, "div", surface.index + surface[0].length) : sectionHtml.lastIndexOf("</section>");
    if (closeIdx === -1) return sectionHtml + replacementHtml;
    return (
      sectionHtml.slice(0, closeIdx) +
      replacementHtml +
      sectionHtml.slice(closeIdx)
    );
  }
  const contentStart = match.index + match[0].length;
  const contentEnd = findMatchingTagEnd(sectionHtml, "div", contentStart);
  const fullEnd = contentEnd + "</div>".length;
  if (replacementHtml === null) {
    return sectionHtml.slice(0, match.index) + sectionHtml.slice(fullEnd);
  }
  return (
    sectionHtml.slice(0, match.index) +
    replacementHtml +
    sectionHtml.slice(fullEnd)
  );
}

export type UpdateVisualDraftResult =
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "invalid_type" }
  | { status: "invalid_canvas" }
  | { status: "conflict"; currentRevision: number }
  | {
      status: "ok";
      document: Extract<NonNullable<Awaited<ReturnType<typeof getAuthorizedDocument>>>, { document: unknown }>["document"];
      pageCount: number;
      pdfSynced: boolean;
    };

export async function updateVisualDocumentDraftText(input: {
  documentId: string;
  ownerId: string;
  title?: string;
  edits: VisualDraftTextEdit[];
  operations?: VisualElementOperation[];
  pageOperations?: VisualPageOperation[];
  baseDraftRevision: number;
  skipPdfRender?: boolean;
}): Promise<UpdateVisualDraftResult> {
  const auth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!auth) return { status: "not_found" };
  if (auth === "forbidden") return { status: "forbidden" };
  if (!auth.draftRow) return { status: "not_found" };

  if (auth.draftRow.revision_counter !== input.baseDraftRevision) {
    return { status: "conflict", currentRevision: auth.draftRow.revision_counter };
  }

  const nativeJson = auth.document.draft?.nativeJson as
    | VisualDocumentRepresentationV1
    | undefined;
  if (!nativeJson || nativeJson.format !== VISUAL_DOCUMENT_FORMAT) {
    return { status: "invalid_type" };
  }

  let updatedPages: VisualEditablePage[] = nativeJson.editablePages.map((p) => ({
    ...p,
    pageId: p.pageId || makePageId(),
    elements: p.elements.map((el) => ({
      ...el,
      instanceId: el.instanceId || makeInstanceId("el"),
    })),
  }));
  const nextAssetDataUris: Record<string, string> = {
    ...(nativeJson.snapshot.assetDataUris || {}),
  };

  let sections = splitPageSections(nativeJson.snapshot.renderedBodyHtml);
  sections = sections.map((sec, idx) =>
    updatedPages[idx]?.pageId
      ? setAttrOnSectionOpenTag(sec, "data-page-id", updatedPages[idx].pageId!)
      : sec
  );

  // Apply page operations (add / duplicate / delete / reorder / update_page_meta)
  if (input.pageOperations && input.pageOperations.length > 0) {
    for (const pop of input.pageOperations) {
      if (pop.op === "add") {
        const newId = pop.newPageId || makePageId();
        let insertIdx = updatedPages.length;
        if (pop.targetPageId) {
          const tIdx = updatedPages.findIndex((p) => p.pageId === pop.targetPageId);
          if (tIdx !== -1) {
            insertIdx = pop.position === "before" ? tIdx : tIdx + 1;
          }
        }
        const { sectionHtml, pageModel } = buildNewPageSectionAndModel(
          nativeJson.visualDesign.id,
          pop.templateKind || "blank",
          newId,
          insertIdx,
          pop.pageName,
          {
            width: clampFinite(pop.widthPx, 300, 1600, nativeJson.appearance.pageSize === "Letter"
              ? (nativeJson.appearance.orientation === "landscape" ? 792 : 612)
              : (nativeJson.appearance.orientation === "landscape" ? 842 : 595)),
            height: clampFinite(pop.heightPx, 300, 1600, nativeJson.appearance.pageSize === "Letter"
              ? (nativeJson.appearance.orientation === "landscape" ? 612 : 792)
              : (nativeJson.appearance.orientation === "landscape" ? 595 : 842)),
            background: pageBackground(pop.backgroundColor) || pageBackground(nativeJson.appearance.backgroundColor) || "#ffffff",
          }
        );
        updatedPages.splice(insertIdx, 0, pageModel);
        sections.splice(insertIdx, 0, sectionHtml);
      } else if (pop.op === "duplicate" && pop.targetPageId) {
        const tIdx = updatedPages.findIndex((p) => p.pageId === pop.targetPageId);
        if (tIdx !== -1 && sections[tIdx]) {
          const newId = pop.newPageId || makePageId();
          const oldToNew = new Map<string, string>();
          const clonedElements = updatedPages[tIdx].elements.map((el) => {
            const oldInst = el.instanceId || makeInstanceId("el");
            const newInst = makeInstanceId("dup");
            oldToNew.set(oldInst, newInst);
            return {
              ...el,
              instanceId: newInst,
              nodeId: el.origin === "user" ? `user:${newInst}` : el.nodeId,
              pageIndex: tIdx + 1,
            };
          });
          const clonedPage: VisualEditablePage = {
            ...updatedPages[tIdx],
            pageId: newId,
            pageName: `${updatedPages[tIdx].pageName} (Copy)`,
            pageIndex: tIdx + 1,
            elements: clonedElements,
          };
          const clonedSection = duplicateSectionHtmlWithNewIds(
            sections[tIdx],
            newId,
            oldToNew
          );
          updatedPages.splice(tIdx + 1, 0, clonedPage);
          sections.splice(tIdx + 1, 0, clonedSection);
        }
      } else if (pop.op === "delete" && pop.targetPageId) {
        if (updatedPages.length > 1) {
          const tIdx = updatedPages.findIndex((p) => p.pageId === pop.targetPageId);
          if (tIdx !== -1) {
            updatedPages.splice(tIdx, 1);
            sections.splice(tIdx, 1);
          }
        }
      } else if (pop.op === "reorder" && Array.isArray(pop.orderedPageIds)) {
        const byId = new Map<string, { page: VisualEditablePage; sec: string }>();
        updatedPages.forEach((p, idx) => {
          if (p.pageId && sections[idx] !== undefined) {
            byId.set(p.pageId, { page: p, sec: sections[idx] });
          }
        });
        const nextPages: VisualEditablePage[] = [];
        const nextSecs: string[] = [];
        const seen = new Set<string>();
        for (const pid of pop.orderedPageIds) {
          const pair = byId.get(pid);
          if (pair && !seen.has(pid)) {
            seen.add(pid);
            nextPages.push(pair.page);
            nextSecs.push(pair.sec);
          }
        }
        // Keep any page not mentioned in orderedPageIds at the end safely
        for (const [pid, pair] of byId.entries()) {
          if (!seen.has(pid)) {
            nextPages.push(pair.page);
            nextSecs.push(pair.sec);
          }
        }
        if (nextPages.length === updatedPages.length) {
          updatedPages = nextPages;
          sections = nextSecs;
        }
      } else if (pop.op === "update_page_meta" && pop.targetPageId) {
        const tIdx = updatedPages.findIndex((p) => p.pageId === pop.targetPageId);
        if (tIdx !== -1) {
          const background = pageBackground(pop.backgroundColor);
          if (updatedPages[tIdx].blank && background) {
            updatedPages[tIdx].backgroundColor = background;
            sections[tIdx] = sections[tIdx].replace(/background:#[a-f0-9]{6}/i, "background:" + background);
          }
          if (pop.pageName) {
            updatedPages[tIdx].pageName = pop.pageName;
            sections[tIdx] = setAttrOnSectionOpenTag(
              sections[tIdx],
              "data-page-name",
              sanitizeAttrText(pop.pageName)
            );
          }
          if (
            !updatedPages[tIdx].layoutFixed &&
            pop.widthPx &&
            pop.heightPx
          ) {
            const w = clampFinite(pop.widthPx, 300, 1200, 595);
            const h = clampFinite(pop.heightPx, 300, 1600, 842);
            updatedPages[tIdx].widthPx = w;
            updatedPages[tIdx].heightPx = h;
            sections[tIdx] = sections[tIdx]
              .replace(/width:\s*[\d.]+px/i, `width:${w}px`)
              .replace(/height:\s*[\d.]+px/i, `height:${h}px`);
          }
        }
      } else if (
        pop.op === "restore_state" &&
        Array.isArray(pop.restoredPages) &&
        typeof pop.restoredBodyHtml === "string"
      ) {
        updatedPages = pop.restoredPages.map((p) => ({
          ...p,
          pageId: p.pageId || makePageId(),
          elements: (p.elements || []).map((el) => ({
            ...el,
            instanceId: el.instanceId || makeInstanceId("el"),
          })),
        }));
        sections = splitPageSections(sanitizeVisualHtml(pop.restoredBodyHtml));
      }
    }
    sections = syncPageNumbersAndToc(updatedPages, sections);
  }

  // A canvas promotion freezes the composed page once, before applying its object operations.
  for (const op of input.operations ?? []) {
    if (op.op !== "canvas" || typeof op.html !== "string") continue;
    const oldPage = updatedPages[op.pageIndex];
    if (!oldPage || !sections[op.pageIndex]) return { status: "invalid_canvas" };
    if (/data-canvas-mode="true"/i.test(sections[op.pageIndex])) continue;
    const [section, ...extra] = splitPageSections(sanitizeVisualHtml(op.html));
    if (!section || extra.length || !/data-canvas-mode="true"/i.test(section)) return { status: "invalid_canvas" };
    const [canvas] = extractEditablePagesFromHtml(section);
    if (!canvas || canvas.pageId !== oldPage.pageId) return { status: "invalid_canvas" };
    const previous = new Map(oldPage.elements.map((elem) => [elem.instanceId, elem]));
    oldPage.elements = canvas.elements.map((elem) => ({
      ...previous.get(elem.instanceId),
      ...elem,
      pageIndex: op.pageIndex,
    }));
    sections[op.pageIndex] = section;
  }

  let workingBodyHtml =
    sections.length > 0 ? sections.join("\n") : nativeJson.snapshot.renderedBodyHtml;

  // Apply element insert / update / delete operations first
  const opsByPage = new Map<number, VisualElementOperation[]>();
  for (const op of input.operations ?? []) {
    const page = updatedPages[op.pageIndex];
    if (!page || !op.instanceId || op.op === "canvas") continue;

    if (op.op === "delete") {
      const idx = page.elements.findIndex(
        (el) => el.instanceId === op.instanceId && (el.origin === "user" || !el.locked)
      );
      if (idx === -1 || page.elements[idx].locked) continue;
      page.elements.splice(idx, 1);
    } else if (op.op === "insert") {
      if (page.elements.some((el) => el.instanceId === op.instanceId)) continue;
      const kind = op.elementKind || "textbox";
      const geom = sanitizeGeometry(op.geometry);
      const isText =
        kind === "textbox" || kind === "heading" || kind === "table" || kind === "component";
      const safeHtml = op.html !== undefined || isText ? sanitizeVisualHtml(op.html || "<p>Text</p>") : undefined;
      const shapeProps = op.shapeProps
        ? {
            kind: op.shapeProps.kind,
            fillColor: sanitizeColor(op.shapeProps.fillColor, "transparent"),
            strokeColor: sanitizeColor(op.shapeProps.strokeColor, "#FE695A"),
            strokeWidth: clampFinite(op.shapeProps.strokeWidth, 0, 24, 2),
            opacity: clampFinite(op.shapeProps.opacity, 0.05, 1, 1),
          }
        : undefined;

      if (kind === "image" && op.assetId) {
        const assetKey = `visual_${op.assetId}`;
        if (!nextAssetDataUris[assetKey]) {
          try {
            const loaded = await readFileAssetBuffer(op.assetId);
            if (loaded.meta.owner_id !== input.ownerId) {
              return { status: "forbidden" };
            }
            nextAssetDataUris[assetKey] = `data:${loaded.meta.content_type};base64,${loaded.buffer.toString("base64")}`;
          } catch {
            continue;
          }
        }
      }

      const newElem: VisualEditableElement = {
        instanceId: op.instanceId,
        nodeId: `user:${op.instanceId}`,
        type:
          kind === "image"
            ? "image"
            : kind === "line"
            ? "line"
            : kind === "shape" || kind === "vector" || kind === "frame"
            ? "vector"
            : "text",
        editable: isText,
        ...(safeHtml !== undefined ? { html: safeHtml, text: op.text ?? stripTags(safeHtml) } : {}),
        style: `left:${geom.x}px;top:${geom.y}px;width:${geom.width}px;height:${geom.height}px;`,
        pageIndex: op.pageIndex,
        origin: "user",
        elementKind: kind,
        geometry: geom,
        ...(op.assetId ? { assetId: op.assetId } : {}),
        ...(typeof op.appearanceCss === "string" ? { appearanceCss: sanitizeInlineStyleAttribute(op.appearanceCss) } : {}),
        ...(op.alt !== undefined ? { alt: op.alt } : {}),
        ...(shapeProps ? { shapeProps } : {}),
        ...(op.styleProps ? { styleProps: op.styleProps } : {}),
        ...(op.groupId !== undefined ? { groupId: op.groupId } : {}),
        ...(op.locked !== undefined ? { locked: Boolean(op.locked) } : {}),
        ...(op.flowBehavior ? { flowBehavior: op.flowBehavior } : {}),
        ...(geom.rotation !== undefined ? { rotation: geom.rotation } : {}),
      };
      page.elements.push(newElem);
    } else if (op.op === "update") {
      const elem = page.elements.find(
        (el) =>
          el.instanceId === op.instanceId ||
          op.instanceId.startsWith(`p${op.pageIndex}_${el.nodeId}_`)
      );
      if (!elem) continue;
      if (op.locked !== undefined) elem.locked = Boolean(op.locked);
      if (op.flowBehavior) elem.flowBehavior = op.flowBehavior;
      if (op.groupId !== undefined) elem.groupId = op.groupId;
      if (op.rotation !== undefined) {
        elem.rotation = Math.round(clampFinite(op.rotation, -360, 360, elem.rotation ?? 0));
      }
      if (op.geometry) {
        const baseGeom = elem.geometry ?? parseInlineStyleGeometry(elem.style || "");
        elem.geometry = sanitizeGeometry(op.geometry, baseGeom);
        elem.style = `left:${elem.geometry.x}px;top:${elem.geometry.y}px;width:${elem.geometry.width}px;height:${elem.geometry.height}px;`;
      }
      if (op.styleProps) {
        elem.styleProps = { ...(elem.styleProps ?? {}), ...op.styleProps };
      }
      if (op.html !== undefined && (elem.editable || (elem.origin === "user" && elem.elementKind === "vector"))) {
        elem.html = sanitizeVisualHtml(op.html);
        elem.text = op.text ?? stripTags(elem.html);
      }
      if (op.alt !== undefined) elem.alt = op.alt;
      if (op.assetId === null) delete elem.assetId;
      if (op.assetId) {
        const assetKey = `visual_${op.assetId}`;
        if (!nextAssetDataUris[assetKey]) {
          try {
            const loaded = await readFileAssetBuffer(op.assetId);
            if (loaded.meta.owner_id !== input.ownerId) {
              return { status: "forbidden" };
            }
            nextAssetDataUris[assetKey] = `data:${loaded.meta.content_type};base64,${loaded.buffer.toString("base64")}`;
          } catch {
            // ignore missing asset
          }
        }
        elem.assetId = op.assetId;
      }
      if (op.shapeProps) {
        elem.shapeProps = {
          kind: op.shapeProps.kind ?? elem.shapeProps?.kind ?? "rect",
          fillColor: sanitizeColor(op.shapeProps.fillColor, elem.shapeProps?.fillColor ?? "transparent"),
          strokeColor: sanitizeColor(op.shapeProps.strokeColor, elem.shapeProps?.strokeColor ?? "#FE695A"),
          strokeWidth: clampFinite(op.shapeProps.strokeWidth, 0, 24, elem.shapeProps?.strokeWidth ?? 2),
          opacity: clampFinite(op.shapeProps.opacity, 0.05, 1, elem.shapeProps?.opacity ?? 1),
        };
      }
    }

    const list = opsByPage.get(op.pageIndex) ?? [];
    list.push(op);
    opsByPage.set(op.pageIndex, list);
  }

  if (opsByPage.size > 0) {
    let pIdx = 0;
    workingBodyHtml = workingBodyHtml.replace(
      /<section\b[^>]*class="[^"]*fig-page[^"]*"[^>]*>[\s\S]*?<\/section>/gi,
      (sectionHtml) => {
        const pageOps = opsByPage.get(pIdx);
        const pageModel = updatedPages[pIdx];
        pIdx += 1;
        if (!pageOps || !pageModel) return sectionHtml;
        let updated = sectionHtml;
        for (const op of pageOps) {
          if (op.op === "delete") {
            updated = patchTemplateElementInSectionHtml(updated, { instanceId: op.instanceId, nodeId: "", type: "text", editable: false, style: "", pageIndex: pIdx - 1 }, true);
          } else {
            const elem = pageModel.elements.find(
              (e) =>
                e.instanceId === op.instanceId ||
                op.instanceId.startsWith(`p${pIdx - 1}_${e.nodeId}_`)
            );
            if (elem) {
              if (elem.origin === "user") {
                updated = replaceOrDeleteUserElementInSectionHtml(
                  updated,
                  op.instanceId,
                  buildUserElementHtml(elem)
                );
              } else {
                updated = patchTemplateElementInSectionHtml(updated, elem, false);
              }
            }
          }
        }
        return updated;
      }
    );
  }

  const htmlPatches: Array<{
    pageIndex: number;
    nodeId: string;
    instanceId?: string;
    innerHtml: string;
  }> = [];

  for (const edit of input.edits) {
    const page = updatedPages[edit.pageIndex];
    if (!page) continue;
    const elem = edit.instanceId
      ? page.elements.find(
          (el) =>
            el.instanceId === edit.instanceId &&
            el.type === "text" &&
            el.editable
        ) ??
        page.elements.find(
          (el) => el.nodeId === edit.nodeId && el.type === "text" && el.editable
        )
      : page.elements.find(
          (el) => el.nodeId === edit.nodeId && el.type === "text" && el.editable
        );
    if (!elem) continue;

    const newInnerHtml = sanitizeVisualHtml(
      edit.html ? edit.html : escapeHtmlWithBreaks(edit.text)
    );
    elem.text = edit.text;
    elem.html = newInnerHtml;
    htmlPatches.push({
      pageIndex: edit.pageIndex,
      nodeId: edit.nodeId,
      instanceId: edit.instanceId ?? elem.instanceId,
      innerHtml: newInnerHtml,
    });
  }

  const nextBodyHtml = sanitizeVisualHtml(
    applyEditsToBodyHtml(workingBodyHtml, htmlPatches)
  );

  const nextRep: VisualDocumentRepresentationV1 = {
    ...nativeJson,
    pdfNeedsSync: Boolean(input.skipPdfRender),
    fontAssets: fontReferences(nextBodyHtml, nativeJson.appearance.headingFont, nativeJson.appearance.bodyFont),
    editablePages: updatedPages,
    snapshot: {
      ...nativeJson.snapshot,
      renderedBodyHtml: nextBodyHtml,
      assetDataUris: nextAssetDataUris,
    },
  };

  let nextPdfAssetId = auth.draftRow.draft_pdf_asset_id;
  let pageCount = updatedPages.length;
  let pdfSynced = false;

  const finalTitle =
    input.title && input.title.trim() ? input.title.trim() : auth.document.title;

  if (!input.skipPdfRender) {
    const fullHtml = buildFullHtmlFromSnapshot(nextRep);
    const pdfBuffer = await renderVisualDesignPdfBuffer(fullHtml, nextRep.appearance);
    validatePdfBuffer(pdfBuffer);
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    pageCount = pdfDoc.getPageCount();

    const asset = await saveFileAsset({
      ownerId: input.ownerId,
      projectId: auth.row.project_id,
      buffer: pdfBuffer,
      contentType: "application/pdf",
      originalFilename: `${finalTitle.replace(/\s+/g, "_")}_draft.pdf`,
    });
    nextPdfAssetId = asset.id;
    pdfSynced = true;
  }

  const now = new Date().toISOString();
  const conflictResult = await withTransaction(async (tx) => {
    const draftUpdate = await tx
      .prepare(
        `UPDATE document_drafts
         SET native_json = ?,
             draft_pdf_asset_id = ?,
             revision_counter = revision_counter + 1,
             updated_by = ?,
             updated_at = ?
         WHERE document_id = ? AND revision_counter = ?`
      )
      .run(
        JSON.stringify(nextRep),
        nextPdfAssetId,
        input.ownerId,
        now,
        input.documentId,
        input.baseDraftRevision
      );

    if (draftUpdate.changes === 0) {
      return { conflict: true as const };
    }

    await tx.prepare(
      `UPDATE documents SET title = ?, updated_at = ? WHERE id = ? AND owner_id = ?`
    ).run(finalTitle, now, input.documentId, input.ownerId);
    return { conflict: false as const };
  });

  if (conflictResult.conflict) {
    const latest = await getAuthorizedDocument(input.documentId, input.ownerId);
    return {
      status: "conflict",
      currentRevision:
        latest && latest !== "forbidden"
          ? latest.draftRow?.revision_counter ?? input.baseDraftRevision
          : input.baseDraftRevision,
    };
  }

  const updatedAuth = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!updatedAuth || updatedAuth === "forbidden") {
    return { status: "not_found" };
  }
  return {
    status: "ok",
    document: updatedAuth.document,
    pageCount,
    pdfSynced,
  };
}
