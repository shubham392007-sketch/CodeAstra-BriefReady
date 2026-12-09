import crypto from "node:crypto";
import JSZip from "jszip";
import {
  Document as DocxDocument,
  Packer,
  PageOrientation,
  Paragraph,
} from "docx";
import {
  checkRenderingFonts,
  documentFontName,
  documentWordFonts,
  fulfillRenderingFont,
  renderingFontCss,
} from "./runtimeFontCatalog.js";
import { themeFontProperties } from "../../src/lib/fontCatalogTypes.js";
import { getSharedChromiumBrowser } from "./visualTemplateRenderer.js";
import {
  buildFullHtmlFromSnapshot,
  type VisualDocumentRepresentationV1,
} from "./visualDocumentService.js";

const TWIPS_PER_PX = 15;
const EMU_PER_PX = 9525;
const HALF_PT_PER_PX = 1.5;

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cleanXmlText(text: string): string {
  // Strip XML-invalid control characters (keep tab, LF, CR)
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function rgbStringToHex(cssColor: string | undefined | null): { hex: string; alpha: number } | null {
  if (!cssColor) return null;
  const s = cssColor.trim().toLowerCase();
  if (!s || s === "transparent" || s === "none") return null;
  const hexM = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (hexM) {
    const alpha = hexM[2] ? parseInt(hexM[2], 16) / 255 : 1;
    return { hex: hexM[1].toUpperCase(), alpha };
  }
  const shortM = /^#([0-9a-f]{3})$/i.exec(s);
  if (shortM) {
    const [r, g, b] = shortM[1].split("");
    return { hex: `${r}${r}${g}${g}${b}${b}`.toUpperCase(), alpha: 1 };
  }
  const rgbM = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(s);
  if (rgbM) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbM[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbM[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbM[3]))));
    const a = rgbM[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbM[4]))) : 1;
    if (a <= 0.005) return null;
    const hex = [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    return { hex, alpha: a };
  }
  return null;
}

function normalizeFontFamily(raw: string | undefined, fallback = "Calibri"): string {
  if (!raw) return fallback;
  const parts = raw.split(",").map((p) => p.replace(/['"]/g, "").trim()).filter(Boolean);
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (
      lower === "sans-serif" ||
      lower === "serif" ||
      lower === "monospace" ||
      lower === "system-ui" ||
      lower === "-apple-system" ||
      lower === "blinkmacsystemfont"
    ) {
      continue;
    }
    const resolved = documentFontName(part);
    if (resolved) return resolved.replace(/['"]/g, "").split(",")[0].trim() || fallback;
    return part;
  }
  return fallback;
}

function allowsEditableEmbeddingTtf(bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  const sig = bytes.subarray(0, 4).toString("hex");
  if (!["00010000", "4f54544f", "74727565"].includes(sig)) return false;
  const tables = bytes.readUInt16BE(4);
  if (!tables || 12 + tables * 16 > bytes.length) return false;
  for (let i = 0; i < tables; i++) {
    const offset = 12 + 16 * i;
    if (bytes.toString("ascii", offset, offset + 4) !== "OS/2") continue;
    const table = bytes.readUInt32BE(offset + 8);
    if (table + 10 > bytes.length) return false;
    const permission = bytes.readUInt16BE(table + 8);
    return (permission & 0x206) === 0;
  }
  return false;
}

interface PackWordFont {
  name: string;
  data: Buffer;
  bold?: Buffer;
  italic?: Buffer;
  boldItalic?: Buffer;
}

function extractPackBundledWordFonts(
  rep: VisualDocumentRepresentationV1,
  warnings: Set<string>
): PackWordFont[] {
  const css = rep.snapshot.themeCss || "";
  const assets = rep.snapshot.assetDataUris || {};
  const byFamily = new Map<
    string,
    { regular?: Buffer; bold?: Buffer; italic?: Buffer; boldItalic?: Buffer }
  >();

  const faceRegex = /@font-face\s*\{((?:\{\{[^}]+\}\}|[^}])+)\}/gi;
  let m: RegExpExecArray | null;
  while ((m = faceRegex.exec(css)) !== null) {
    const block = m[1];
    const famM = /font-family\s*:\s*['"]?([^;'"]+)['"]?/i.exec(block);
    const weightM = /font-weight\s*:\s*(\d+|bold|normal)/i.exec(block);
    const styleM = /font-style\s*:\s*(italic|normal)/i.exec(block);
    const srcM = /url\(\s*['"]?\{\{ASSET:([^}]+)\}\}['"]?\s*\)/i.exec(block);
    if (!famM || !srcM) continue;

    const family = famM[1].trim();
    const assetKey = srcM[1].trim();
    const dataUri = assets[assetKey];
    if (!dataUri) continue;
    const b64M = /^data:[^;]+;base64,(.+)$/i.exec(dataUri);
    if (!b64M) continue;
    const bytes = Buffer.from(b64M[1], "base64");
    if (!allowsEditableEmbeddingTtf(bytes)) {
      warnings.add(`${family} (${assetKey}) has embedding restrictions in its font binary.`);
      continue;
    }

    const weightNum =
      weightM?.[1] === "bold" ? 700 : weightM?.[1] === "normal" || !weightM ? 400 : Number(weightM[1]);
    const isItalic = styleM?.[1]?.toLowerCase() === "italic";
    const isBold = weightNum >= 600;

    let entry = byFamily.get(family);
    if (!entry) {
      entry = {};
      byFamily.set(family, entry);
    }
    if (isBold && isItalic) entry.boldItalic = entry.boldItalic || bytes;
    else if (isBold) entry.bold = entry.bold || bytes;
    else if (isItalic) entry.italic = entry.italic || bytes;
    else if (weightNum === 400 || !entry.regular) entry.regular = bytes;
  }

  const out: PackWordFont[] = [];
  for (const [name, entry] of byFamily.entries()) {
    const base = entry.regular || entry.bold || entry.italic || entry.boldItalic;
    if (!base) continue;
    out.push({
      name,
      data: base,
      bold: entry.bold,
      italic: entry.italic,
      boldItalic: entry.boldItalic,
    });
  }
  return out;
}

interface ExtractedRun {
  text: string;
  fontFamily: string;
  fontSizePx: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  colorHex: string;
  href?: string;
  letterSpacingPx?: number;
  isBreak?: boolean;
  superscript?: boolean;
  subscript?: boolean;
}

interface ExtractedBorderSide {
  widthPx: number;
  style: string;
  color: string;
}

interface ExtractedParagraph {
  tag: string;
  textAlign: "left" | "center" | "right" | "justify";
  lineHeightPx?: number;
  spaceBeforePx: number;
  spaceAfterPx: number;
  indentLeftPx: number;
  isBullet?: boolean;
  listPrefix?: string;
  isQuote?: boolean;
  backgroundColor?: string;
  borders?: {
    top?: ExtractedBorderSide;
    bottom?: ExtractedBorderSide;
    left?: ExtractedBorderSide;
    right?: ExtractedBorderSide;
  };
  runs: ExtractedRun[];
}

interface ExtractedTableCell {
  colSpan: number;
  rowSpan: number;
  widthPx: number;
  backgroundColor?: string;
  verticalAlign: "top" | "center" | "bottom";
  padTopPx: number;
  padBottomPx: number;
  padLeftPx: number;
  padRightPx: number;
  borders?: {
    top?: ExtractedBorderSide;
    bottom?: ExtractedBorderSide;
    left?: ExtractedBorderSide;
    right?: ExtractedBorderSide;
  };
  paragraphs: ExtractedParagraph[];
}

interface ExtractedTable {
  widthPx: number;
  colWidthsPx: number[];
  rows: Array<{
    heightPx?: number;
    isHeader?: boolean;
    cells: ExtractedTableCell[];
  }>;
}

type ExtractedContentBlock =
  | { kind: "paragraph"; paragraph: ExtractedParagraph }
  | { kind: "table"; table: ExtractedTable };

interface ExtractedBoxVisual {
  backgroundColor?: string;
  borderColor?: string;
  borderWidthPx?: number;
  borderStyle?: string;
  borderRadiusPx?: number;
  opacity?: number;
  padTopPx: number;
  padBottomPx: number;
  padLeftPx: number;
  padRightPx: number;
}

type ExtractedPageItem =
  | {
      kind: "textbox";
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotationDeg: number;
      zIndex: number;
      behindDoc: boolean;
      box: ExtractedBoxVisual;
      blocks: ExtractedContentBlock[];
    }
  | {
      kind: "shape";
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotationDeg: number;
      zIndex: number;
      behindDoc: boolean;
      shapePrst:
        | "rect"
        | "roundRect"
        | "ellipse"
        | "triangle"
        | "diamond"
        | "hexagon"
        | "line"
        | "rightArrow";
      fillColor?: string;
      strokeColor?: string;
      strokeWidthPx?: number;
      dashStyle?: "solid" | "dash" | "dot" | "double";
      borderRadiusPx?: number;
      opacity?: number;
    }
  | {
      kind: "image";
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotationDeg: number;
      zIndex: number;
      behindDoc: boolean;
      src: string;
      alt?: string;
      objectFit: "cover" | "contain" | "fill";
      naturalWidth?: number;
      naturalHeight?: number;
      borderRadiusPx?: number;
      borderColor?: string;
      borderWidthPx?: number;
      opacity?: number;
    }
  | {
      kind: "graphic_png";
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotationDeg: number;
      zIndex: number;
      behindDoc: boolean;
      pngBase64: string;
      alt?: string;
    };

interface ExtractedPageData {
  pageIndex: number;
  widthPx: number;
  heightPx: number;
  items: ExtractedPageItem[];
}

function mapShapeKindToPrst(
  kind: string | undefined,
  borderRadiusPx: number,
  w: number,
  h: number
): "rect" | "roundRect" | "ellipse" | "triangle" | "diamond" | "hexagon" | "line" | "rightArrow" {
  switch (kind) {
    case "circle":
    case "ellipse":
      return "ellipse";
    case "triangle":
      return "triangle";
    case "diamond":
      return "diamond";
    case "hexagon":
      return "hexagon";
    case "arrow":
      return "rightArrow";
    case "h-line":
    case "v-line":
    case "dashed-line":
    case "dotted-line":
    case "double-line":
      return "line";
    case "rounded-rect":
      return "roundRect";
    default: {
      if (borderRadiusPx >= Math.min(w, h) * 0.45 && Math.min(w, h) > 0) return "ellipse";
      if (borderRadiusPx >= 2) return "roundRect";
      return "rect";
    }
  }
}

function borderStyleToWordVal(style: string | undefined): string {
  switch ((style || "").toLowerCase()) {
    case "dashed":
      return "dashed";
    case "dotted":
      return "dotted";
    case "double":
      return "double";
    default:
      return "single";
  }
}

function buildParaBordersXml(
  borders: ExtractedParagraph["borders"]
): string {
  if (!borders) return "";
  const sides: Array<["top" | "bottom" | "left" | "right", ExtractedBorderSide | undefined]> = [
    ["top", borders.top],
    ["bottom", borders.bottom],
    ["left", borders.left],
    ["right", borders.right],
  ];
  const parts: string[] = [];
  for (const [name, side] of sides) {
    if (!side || side.widthPx <= 0.2) continue;
    const col = rgbStringToHex(side.color);
    if (!col) continue;
    // w:sz is in eighths of a point: px * 0.75 * 8 = px * 6
    const sz = Math.max(2, Math.min(96, Math.round(side.widthPx * 6)));
    parts.push(
      `<w:${name} w:val="${borderStyleToWordVal(side.style)}" w:sz="${sz}" w:space="4" w:color="${col.hex}"/>`
    );
  }
  return parts.length ? `<w:pBdr>${parts.join("")}</w:pBdr>` : "";
}

function buildParagraphXml(
  para: ExtractedParagraph,
  usedFonts: Set<string>,
  relRegistry: { registerHyperlink: (url: string) => string }
): string {
  const jc = para.textAlign === "justify" ? "both" : para.textAlign;
  const beforeTwips = Math.max(0, Math.round(para.spaceBeforePx * TWIPS_PER_PX));
  const afterTwips = Math.max(0, Math.round(para.spaceAfterPx * TWIPS_PER_PX));
  const leftTwips = Math.max(0, Math.round(para.indentLeftPx * TWIPS_PER_PX));

  let lineAttr = "";
  if (para.lineHeightPx && para.lineHeightPx > 0) {
    const lineTwips = Math.max(120, Math.round(para.lineHeightPx * TWIPS_PER_PX));
    lineAttr = ` w:line="${lineTwips}" w:lineRule="atLeast"`;
  }

  const pBdrXml = buildParaBordersXml(para.borders);
  const bgCol = rgbStringToHex(para.backgroundColor);
  const shdXml = bgCol ? `<w:shd w:val="clear" w:color="auto" w:fill="${bgCol.hex}"/>` : "";
  const indXml = leftTwips > 0 ? `<w:ind w:left="${leftTwips}"/>` : "";

  const pPrXml = `<w:pPr><w:jc w:val="${jc}"/>${pBdrXml}${shdXml}<w:spacing w:before="${beforeTwips}" w:after="${afterTwips}"${lineAttr}/>${indXml}</w:pPr>`;

  const runsXml: string[] = [];
  const prefixText = para.listPrefix || (para.isBullet ? "• " : "");
  if (prefixText) {
    const firstRun = para.runs.find((r) => !r.isBreak && r.text.trim());
    const bulletFont = firstRun ? normalizeFontFamily(firstRun.fontFamily) : "Calibri";
    const bulletSz = firstRun ? Math.max(12, Math.round(firstRun.fontSizePx * HALF_PT_PER_PX)) : 20;
    const bulletColor = firstRun ? rgbStringToHex(firstRun.colorHex)?.hex || "393939" : "393939";
    runsXml.push(
      `<w:r><w:rPr><w:rFonts w:ascii="${xmlEscape(bulletFont)}" w:hAnsi="${xmlEscape(bulletFont)}" w:cs="${xmlEscape(bulletFont)}"/><w:color w:val="${bulletColor}"/><w:sz w:val="${bulletSz}"/><w:szCs w:val="${bulletSz}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(prefixText)}</w:t></w:r>`
    );
  }

  for (const run of para.runs) {
    if (run.isBreak) {
      runsXml.push(`<w:r><w:br/></w:r>`);
      continue;
    }
    const text = cleanXmlText(run.text);
    if (!text) continue;

    const fontName = normalizeFontFamily(run.fontFamily);
    usedFonts.add(fontName);
    const sz = Math.max(8, Math.round(run.fontSizePx * HALF_PT_PER_PX));
    const col = rgbStringToHex(run.colorHex)?.hex || "1F2937";
    const spacingTwips =
      run.letterSpacingPx && Math.abs(run.letterSpacingPx) >= 0.2
        ? `<w:spacing w:val="${Math.round(run.letterSpacingPx * TWIPS_PER_PX)}"/>`
        : "";
    const vertAlign = run.superscript
      ? `<w:vertAlign w:val="superscript"/>`
      : run.subscript
      ? `<w:vertAlign w:val="subscript"/>`
      : "";

    const rPrXml =
      `<w:rPr>` +
      `<w:rFonts w:ascii="${xmlEscape(fontName)}" w:hAnsi="${xmlEscape(fontName)}" w:eastAsia="${xmlEscape(fontName)}" w:cs="${xmlEscape(fontName)}"/>` +
      (run.bold ? `<w:b/><w:bCs/>` : "") +
      (run.italic ? `<w:i/><w:iCs/>` : "") +
      (run.underline ? `<w:u w:val="single"/>` : "") +
      (run.strike ? `<w:strike/>` : "") +
      `<w:color w:val="${col}"/>` +
      spacingTwips +
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
      vertAlign +
      `</w:rPr>`;

    const runXml = `<w:r>${rPrXml}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
    if (run.href && (/^https?:\/\//i.test(run.href) || /^mailto:/i.test(run.href))) {
      const rId = relRegistry.registerHyperlink(run.href);
      runsXml.push(`<w:hyperlink r:id="${rId}" w:history="1">${runXml}</w:hyperlink>`);
    } else {
      runsXml.push(runXml);
    }
  }

  return `<w:p>${pPrXml}${runsXml.join("")}</w:p>`;
}

function buildTableXml(
  table: ExtractedTable,
  usedFonts: Set<string>,
  relRegistry: { registerHyperlink: (url: string) => string }
): string {
  const totalW = Math.max(300, Math.round(table.widthPx * TWIPS_PER_PX));
  const cols =
    table.colWidthsPx.length > 0
      ? table.colWidthsPx.map((w) => Math.max(120, Math.round(w * TWIPS_PER_PX)))
      : [totalW];
  const gridXml = `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>`;

  const rowsXml = table.rows
    .map((row) => {
      const trPr = row.isHeader ? `<w:trPr><w:tblHeader/></w:trPr>` : "";
      const cellsXml = row.cells
        .map((cell) => {
          const cellW = Math.max(120, Math.round(cell.widthPx * TWIPS_PER_PX));
          const spanXml = cell.colSpan > 1 ? `<w:gridSpan w:val="${cell.colSpan}"/>` : "";
          const bgCol = rgbStringToHex(cell.backgroundColor);
          const shdXml = bgCol
            ? `<w:shd w:val="clear" w:color="auto" w:fill="${bgCol.hex}"/>`
            : "";

          const borderParts: string[] = [];
          for (const sideName of ["top", "left", "bottom", "right"] as const) {
            const side = cell.borders?.[sideName];
            if (side && side.widthPx > 0.2) {
              const bCol = rgbStringToHex(side.color);
              if (bCol) {
                const sz = Math.max(2, Math.min(64, Math.round(side.widthPx * 6)));
                borderParts.push(
                  `<w:${sideName} w:val="${borderStyleToWordVal(side.style)}" w:sz="${sz}" w:space="0" w:color="${bCol.hex}"/>`
                );
                continue;
              }
            }
            borderParts.push(`<w:${sideName} w:val="nil"/>`);
          }
          const tcBordersXml = `<w:tcBorders>${borderParts.join("")}</w:tcBorders>`;

          const marTop = Math.max(0, Math.round(cell.padTopPx * TWIPS_PER_PX));
          const marBot = Math.max(0, Math.round(cell.padBottomPx * TWIPS_PER_PX));
          const marLeft = Math.max(0, Math.round(cell.padLeftPx * TWIPS_PER_PX));
          const marRight = Math.max(0, Math.round(cell.padRightPx * TWIPS_PER_PX));
          const tcMarXml = `<w:tcMar><w:top w:w="${marTop}" w:type="dxa"/><w:left w:w="${marLeft}" w:type="dxa"/><w:bottom w:w="${marBot}" w:type="dxa"/><w:right w:w="${marRight}" w:type="dxa"/></w:tcMar>`;

          const vAlignXml = `<w:vAlign w:val="${cell.verticalAlign}"/>`;
          const tcPrXml = `<w:tcPr><w:tcW w:w="${cellW}" w:type="dxa"/>${spanXml}${tcBordersXml}${shdXml}${tcMarXml}${vAlignXml}</w:tcPr>`;

          const parasXml = cell.paragraphs.length
            ? cell.paragraphs.map((p) => buildParagraphXml(p, usedFonts, relRegistry)).join("")
            : `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>`;

          return `<w:tc>${tcPrXml}${parasXml}</w:tc>`;
        })
        .join("");
      return `<w:tr>${trPr}${cellsXml}</w:tr>`;
    })
    .join("");

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>${gridXml}${rowsXml}</w:tbl>`;
}

function buildSrgbColorXml(hex: string, alpha = 1): string {
  if (alpha < 0.995) {
    const pct = Math.max(0, Math.min(100000, Math.round(alpha * 100000)));
    return `<a:srgbClr val="${hex}"><a:alpha val="${pct}"/></a:srgbClr>`;
  }
  return `<a:srgbClr val="${hex}"/>`;
}

function buildPrstGeomXml(
  prst: string,
  borderRadiusPx?: number,
  widthPx?: number,
  heightPx?: number
): string {
  if (prst === "roundRect" && borderRadiusPx && widthPx && heightPx) {
    const minDim = Math.max(1, Math.min(widthPx, heightPx));
    const ratio = Math.max(0, Math.min(0.5, borderRadiusPx / minDim));
    const adj = Math.round(ratio * 100000);
    return `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`;
  }
  return `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>`;
}

function buildAnchoredTextboxXml(
  item: Extract<ExtractedPageItem, { kind: "textbox" }>,
  docPrId: number,
  relHeight: number,
  usedFonts: Set<string>,
  relRegistry: { registerHyperlink: (url: string) => string }
): string {
  const posX = Math.round(item.x * EMU_PER_PX);
  const posY = Math.round(item.y * EMU_PER_PX);
  const extraW = item.width < 600 ? 6 : 2;
  const cx = Math.max(EMU_PER_PX, Math.round((item.width + extraW) * EMU_PER_PX));
  const cy = Math.max(EMU_PER_PX, Math.round((item.height + 4) * EMU_PER_PX));
  const rotAttr =
    item.rotationDeg && Math.abs(item.rotationDeg) > 0.05
      ? ` rot="${Math.round((((item.rotationDeg % 360) + 360) % 360) * 60000)}"`
      : "";

  const opacity = item.box.opacity ?? 1;
  const bg = rgbStringToHex(item.box.backgroundColor);
  const fillXml = bg
    ? `<a:solidFill>${buildSrgbColorXml(bg.hex, bg.alpha * opacity)}</a:solidFill>`
    : `<a:noFill/>`;

  const stroke = item.box.borderWidthPx && item.box.borderWidthPx > 0.2 ? rgbStringToHex(item.box.borderColor) : null;
  const lnXml = stroke
    ? `<a:ln w="${Math.max(3175, Math.round((item.box.borderWidthPx || 1) * EMU_PER_PX))}"><a:solidFill>${buildSrgbColorXml(stroke.hex, stroke.alpha * opacity)}</a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const prst =
    item.box.borderRadiusPx && item.box.borderRadiusPx >= 2
      ? "roundRect"
      : "rect";
  const geomXml = buildPrstGeomXml(prst, item.box.borderRadiusPx, item.width, item.height);

  const lIns = Math.max(0, Math.round(item.box.padLeftPx * EMU_PER_PX));
  const tIns = Math.max(0, Math.round(item.box.padTopPx * EMU_PER_PX));
  const rIns = Math.max(0, Math.round(item.box.padRightPx * EMU_PER_PX));
  const bIns = Math.max(0, Math.round(item.box.padBottomPx * EMU_PER_PX));

  const contentXml = item.blocks
    .map((b) =>
      b.kind === "table"
        ? buildTableXml(b.table, usedFonts, relRegistry)
        : buildParagraphXml(b.paragraph, usedFonts, relRegistry)
    )
    .join("");
  const safeContentXml =
    contentXml || `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>`;

  return (
    `<w:r><w:drawing>` +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${relHeight}" behindDoc="${item.behindDoc ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="page"><wp:posOffset>${posX}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="page"><wp:posOffset>${posY}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:wrapNone/>` +
    `<wp:docPr id="${docPrId}" name="${xmlEscape(item.id)}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">` +
    `<wps:wsp>` +
    `<wps:cNvSpPr txBox="1"/>` +
    `<wps:spPr><a:xfrm${rotAttr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>${geomXml}${fillXml}${lnXml}</wps:spPr>` +
    `<wps:txbx><w:txbxContent>${safeContentXml}</w:txbxContent></wps:txbx>` +
    `<wps:bodyPr rot="0" spcFirstLastPara="0" vertOverflow="overflow" horzOverflow="overflow" vert="horz" wrap="square" lIns="${lIns}" tIns="${tIns}" rIns="${rIns}" bIns="${bIns}" numCol="1" anchor="t" anchorCtr="0" upright="1"><a:noAutofit/></wps:bodyPr>` +
    `</wps:wsp>` +
    `</a:graphicData></a:graphic>` +
    `</wp:anchor></w:drawing></w:r>`
  );
}

function buildAnchoredShapeXml(
  item: Extract<ExtractedPageItem, { kind: "shape" }>,
  docPrId: number,
  relHeight: number
): string {
  const posX = Math.round(item.x * EMU_PER_PX);
  const posY = Math.round(item.y * EMU_PER_PX);
  const cx = Math.max(4763, Math.round(item.width * EMU_PER_PX));
  const cy = Math.max(4763, Math.round(item.height * EMU_PER_PX));
  const rotAttr =
    item.rotationDeg && Math.abs(item.rotationDeg) > 0.05
      ? ` rot="${Math.round((((item.rotationDeg % 360) + 360) % 360) * 60000)}"`
      : "";

  const opacity = item.opacity ?? 1;
  const fill = rgbStringToHex(item.fillColor);
  const fillXml =
    item.shapePrst === "line" || !fill
      ? `<a:noFill/>`
      : `<a:solidFill>${buildSrgbColorXml(fill.hex, fill.alpha * opacity)}</a:solidFill>`;

  const stroke = item.strokeWidthPx && item.strokeWidthPx > 0.1 ? rgbStringToHex(item.strokeColor) : null;
  let dashXml = "";
  if (item.dashStyle === "dash") dashXml = `<a:prstDash val="dash"/>`;
  else if (item.dashStyle === "dot") dashXml = `<a:prstDash val="dot"/>`;
  const cmpdAttr = item.dashStyle === "double" ? ` cmpd="dbl"` : "";

  const lnXml = stroke
    ? `<a:ln w="${Math.max(3175, Math.round((item.strokeWidthPx || 1) * EMU_PER_PX))}"${cmpdAttr}><a:solidFill>${buildSrgbColorXml(stroke.hex, stroke.alpha * opacity)}</a:solidFill>${dashXml}</a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const geomXml = buildPrstGeomXml(item.shapePrst, item.borderRadiusPx, item.width, item.height);

  return (
    `<w:r><w:drawing>` +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${relHeight}" behindDoc="${item.behindDoc ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="page"><wp:posOffset>${posX}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="page"><wp:posOffset>${posY}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:wrapNone/>` +
    `<wp:docPr id="${docPrId}" name="${xmlEscape(item.id)}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">` +
    `<wps:wsp>` +
    `<wps:cNvSpPr/>` +
    `<wps:spPr><a:xfrm${rotAttr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>${geomXml}${fillXml}${lnXml}</wps:spPr>` +
    `<wps:bodyPr rot="0" vert="horz" wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></wps:bodyPr>` +
    `</wps:wsp>` +
    `</a:graphicData></a:graphic>` +
    `</wp:anchor></w:drawing></w:r>`
  );
}

function buildAnchoredPictureXml(
  params: {
    id: string;
    rId: string;
    x: number;
    y: number;
    width: number;
    height: number;
    rotationDeg: number;
    behindDoc: boolean;
    alt?: string;
    prst?: "rect" | "roundRect" | "ellipse";
    borderRadiusPx?: number;
    borderColor?: string;
    borderWidthPx?: number;
    opacity?: number;
    srcRect?: { l: number; t: number; r: number; b: number };
  },
  docPrId: number,
  relHeight: number
): string {
  const posX = Math.round(params.x * EMU_PER_PX);
  const posY = Math.round(params.y * EMU_PER_PX);
  const cx = Math.max(EMU_PER_PX, Math.round(params.width * EMU_PER_PX));
  const cy = Math.max(EMU_PER_PX, Math.round(params.height * EMU_PER_PX));
  const rotAttr =
    params.rotationDeg && Math.abs(params.rotationDeg) > 0.05
      ? ` rot="${Math.round((((params.rotationDeg % 360) + 360) % 360) * 60000)}"`
      : "";

  const alphaXml =
    params.opacity !== undefined && params.opacity < 0.995
      ? `<a:alphaModFix amt="${Math.max(0, Math.min(100000, Math.round(params.opacity * 100000)))}"/>`
      : "";

  const srcRectXml = params.srcRect
    ? `<a:srcRect l="${params.srcRect.l}" t="${params.srcRect.t}" r="${params.srcRect.r}" b="${params.srcRect.b}"/>`
    : `<a:srcRect/>`;

  const geomXml = buildPrstGeomXml(
    params.prst || "rect",
    params.borderRadiusPx,
    params.width,
    params.height
  );

  const stroke =
    params.borderWidthPx && params.borderWidthPx > 0.2
      ? rgbStringToHex(params.borderColor)
      : null;
  const lnXml = stroke
    ? `<a:ln w="${Math.max(3175, Math.round((params.borderWidthPx || 1) * EMU_PER_PX))}"><a:solidFill>${buildSrgbColorXml(stroke.hex, stroke.alpha)}</a:solidFill></a:ln>`
    : "";

  return (
    `<w:r><w:drawing>` +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${relHeight}" behindDoc="${params.behindDoc ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="page"><wp:posOffset>${posX}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="page"><wp:posOffset>${posY}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:wrapNone/>` +
    `<wp:docPr id="${docPrId}" name="${xmlEscape(params.id)}" descr="${xmlEscape(params.alt || "")}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${xmlEscape(params.id)}" descr="${xmlEscape(params.alt || "")}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${params.rId}">${alphaXml}</a:blip>${srcRectXml}<a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm${rotAttr}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>${geomXml}${lnXml}</pic:spPr>` +
    `</pic:pic>` +
    `</a:graphicData></a:graphic>` +
    `</wp:anchor></w:drawing></w:r>`
  );
}

function computeCoverSrcRect(
  boxW: number,
  boxH: number,
  natW: number | undefined,
  natH: number | undefined,
  objectFit: "cover" | "contain" | "fill"
): { l: number; t: number; r: number; b: number } | undefined {
  if (objectFit !== "cover" || !natW || !natH || boxW <= 0 || boxH <= 0) return undefined;
  const boxRatio = boxW / boxH;
  const imgRatio = natW / natH;
  if (Math.abs(boxRatio - imgRatio) < 0.01) return undefined;
  if (imgRatio > boxRatio) {
    // Image is wider than box -> crop left & right evenly
    const keep = boxRatio / imgRatio;
    const cropEach = Math.round(((1 - keep) / 2) * 100000);
    return { l: cropEach, t: 0, r: cropEach, b: 0 };
  } else {
    // Image is taller than box -> crop top & bottom evenly
    const keep = imgRatio / boxRatio;
    const cropEach = Math.round(((1 - keep) / 2) * 100000);
    return { l: 0, t: cropEach, r: 0, b: cropEach };
  }
}

async function extractPagesFromChromium(
  fullHtml: string,
  rep: VisualDocumentRepresentationV1
): Promise<ExtractedPageData[]> {
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext({
    viewport: { width: 1200, height: 1600 },
    deviceScaleFactor: 2,
  });

  try {
    const page = await context.newPage();
    const fontErrors: string[] = [];
    await page.route("**/*", async (route) => {
      if (await fulfillRenderingFont(route, fontErrors)) return;
      const url = route.request().url();
      if (
        url === "about:blank" ||
        /^data:image\/(?:png|jpeg|jpg|gif|webp|svg\+xml);base64,/i.test(url) ||
        /^data:image\/svg\+xml/i.test(url) ||
        /^data:font\//i.test(url)
      ) {
        void route.continue();
      } else {
        void route.abort();
      }
    });

    const cfg = rep.appearance;
    const fonts = renderingFontCss(fullHtml, cfg.headingFont, cfg.bodyFont);
    const style = `<style>${fonts}\n${themeFontProperties(cfg.headingFontSelection, cfg.bodyFontSelection)}</style>`;
    await page.setContent(fullHtml.replace("</head>", style + "</head>"), {
      waitUntil: "load",
    });
    await page.evaluate("window.__name = function(fn) { return fn; };");
    await checkRenderingFonts(page, fontErrors).catch(() => {});

    // First pass: mark complex graphics that need isolated PNG screenshots and extract structured DOM items
    const extracted = await page.evaluate(() => {
      const pagesOut: Array<{
        pageIndex: number;
        widthPx: number;
        heightPx: number;
        captureIds: Array<{ captureId: string; x: number; y: number; w: number; h: number; behindDoc: boolean; zIndex: number; alt?: string }>;
        items: any[];
      }> = [];

      let captureSeq = 0;
      let itemSeq = 0;

      function parseRotationDeg(cs: CSSStyleDeclaration): number {
        const t = cs.transform;
        if (!t || t === "none") return 0;
        const m = /matrix\(([^)]+)\)/.exec(t);
        if (!m) return 0;
        const vals = m[1].split(",").map((v) => parseFloat(v.trim()));
        if (vals.length < 4 || Number.isNaN(vals[0]) || Number.isNaN(vals[1])) return 0;
        const rad = Math.atan2(vals[1], vals[0]);
        return (rad * 180) / Math.PI;
      }

      function getBoxInPage(el: Element, pageRect: DOMRect, cs: CSSStyleDeclaration) {
        const rect = el.getBoundingClientRect();
        const rot = parseRotationDeg(cs);
        if (Math.abs(rot) > 0.1 && el instanceof HTMLElement && el.offsetWidth > 0 && el.offsetHeight > 0) {
          const cx = rect.left - pageRect.left + rect.width / 2;
          const cy = rect.top - pageRect.top + rect.height / 2;
          const w = el.offsetWidth;
          const h = el.offsetHeight;
          return { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rotationDeg: rot };
        }
        return {
          x: rect.left - pageRect.left,
          y: rect.top - pageRect.top,
          width: rect.width,
          height: rect.height,
          rotationDeg: 0,
        };
      }

      function isVisible(cs: CSSStyleDeclaration, rect: DOMRect): boolean {
        if (cs.display === "none" || cs.visibility === "hidden") return false;
        if (parseFloat(cs.opacity || "1") <= 0.01) return false;
        if (rect.width < 0.4 && rect.height < 0.4) return false;
        return true;
      }

      function hasNonTransparentBg(cs: CSSStyleDeclaration): boolean {
        const bg = cs.backgroundColor;
        if (!bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)") return false;
        return true;
      }

      function hasVisibleBorder(cs: CSSStyleDeclaration): boolean {
        return (
          (parseFloat(cs.borderTopWidth) > 0.2 && cs.borderTopStyle !== "none") ||
          (parseFloat(cs.borderRightWidth) > 0.2 && cs.borderRightStyle !== "none") ||
          (parseFloat(cs.borderBottomWidth) > 0.2 && cs.borderBottomStyle !== "none") ||
          (parseFloat(cs.borderLeftWidth) > 0.2 && cs.borderLeftStyle !== "none")
        );
      }

      function hasComplexVisual(cs: CSSStyleDeclaration): boolean {
        if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
        if (cs.boxShadow && cs.boxShadow !== "none") return true;
        if (cs.clipPath && cs.clipPath !== "none") return true;
        return false;
      }

      function applyTextTransform(txt: string, tt: string): string {
        if (tt === "uppercase") return txt.toUpperCase();
        if (tt === "lowercase") return txt.toLowerCase();
        if (tt === "capitalize") return txt.replace(/\b\w/g, (c) => c.toUpperCase());
        return txt;
      }

      function extractRuns(root: Element, inheritedHref?: string): any[] {
        const runs: any[] = [];
        function walk(node: Node, href?: string) {
          if (node.nodeType === Node.TEXT_NODE) {
            const raw = node.textContent || "";
            if (!raw) return;
            const parent = node.parentElement || root;
            const cs = getComputedStyle(parent);
            const text = applyTextTransform(raw.replace(/\s+/g, " "), cs.textTransform);
            if (!text) return;
            const weightNum = cs.fontWeight === "bold" ? 700 : cs.fontWeight === "normal" ? 400 : parseFloat(cs.fontWeight) || 400;
            const td = cs.textDecorationLine || cs.textDecoration || "";
            const ls = parseFloat(cs.letterSpacing);
            runs.push({
              text,
              fontFamily: cs.fontFamily,
              fontSizePx: parseFloat(cs.fontSize) || 13.33,
              bold: weightNum >= 600,
              italic: cs.fontStyle === "italic",
              underline: td.includes("underline") || !!href,
              strike: td.includes("line-through"),
              colorHex: cs.color,
              href,
              letterSpacingPx: Number.isFinite(ls) ? ls : undefined,
              superscript: cs.verticalAlign === "super" || parent.tagName === "SUP",
              subscript: cs.verticalAlign === "sub" || parent.tagName === "SUB",
            });
            return;
          }
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          const el = node as Element;
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") return;
          if (el.tagName === "BR") {
            runs.push({ isBreak: true });
            return;
          }
          const nextHref = el.tagName === "A" ? (el as HTMLAnchorElement).getAttribute("href") || href : href;
          for (const child of Array.from(el.childNodes)) {
            walk(child, nextHref);
          }
        }
        walk(root, inheritedHref);
        // Trim leading/trailing spaces on first/last run if whitespace-only
        while (runs.length && !runs[0].isBreak && runs[0].text === " ") runs.shift();
        while (runs.length && !runs[runs.length - 1].isBreak && runs[runs.length - 1].text === " ") runs.pop();
        return runs;
      }

      function extractBorders(cs: CSSStyleDeclaration) {
        const res: any = {};
        const sides = [
          ["top", cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
          ["bottom", cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor],
          ["left", cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor],
          ["right", cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor],
        ] as const;
        for (const [k, w, st, c] of sides) {
          const wp = parseFloat(w);
          if (wp > 0.2 && st !== "none") {
            res[k] = { widthPx: wp, style: st, color: c };
          }
        }
        return Object.keys(res).length ? res : undefined;
      }

      function extractParagraphFromElement(el: Element, isBullet = false, listPrefix?: string): any | null {
        const cs = getComputedStyle(el);
        const runs = extractRuns(el);
        if (runs.length === 0) return null;
        const alignRaw = cs.textAlign;
        const textAlign =
          alignRaw === "center" || alignRaw === "right" || alignRaw === "justify"
            ? alignRaw
            : alignRaw === "end"
            ? "right"
            : "left";
        const lh = parseFloat(cs.lineHeight);
        return {
          tag: el.tagName.toLowerCase(),
          textAlign,
          lineHeightPx: Number.isFinite(lh) ? lh : undefined,
          spaceBeforePx: Math.max(0, parseFloat(cs.marginTop) || 0),
          spaceAfterPx: Math.max(0, parseFloat(cs.marginBottom) || 0),
          indentLeftPx: Math.max(0, (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.marginLeft) || 0)),
          isBullet,
          listPrefix,
          isQuote: el.tagName === "BLOCKQUOTE",
          backgroundColor: hasNonTransparentBg(cs) ? cs.backgroundColor : undefined,
          borders: extractBorders(cs),
          runs,
        };
      }

      function extractTable(tbl: HTMLTableElement): any {
        const rect = tbl.getBoundingClientRect();
        const rowsOut: any[] = [];
        const trs = Array.from(tbl.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr"));
        let colWidthsPx: number[] = [];
        for (const tr of trs) {
          const isHeader = tr.parentElement?.tagName === "THEAD" || !!tr.querySelector(":scope > th");
          const cellsOut: any[] = [];
          const tds = Array.from(tr.children).filter((c) => c.tagName === "TD" || c.tagName === "TH");
          for (const td of tds) {
            const cRect = td.getBoundingClientRect();
            const cs = getComputedStyle(td);
            const paras: any[] = [];
            const blockKids = Array.from(td.children).filter((k) =>
              ["P", "H1", "H2", "H3", "H4", "H5", "H6", "DIV", "LI", "BLOCKQUOTE"].includes(k.tagName)
            );
            if (blockKids.length > 0 && td.childNodes.length === blockKids.length) {
              for (const k of blockKids) {
                const p = extractParagraphFromElement(k, k.tagName === "LI");
                if (p) paras.push(p);
              }
            }
            if (paras.length === 0) {
              const p = extractParagraphFromElement(td, false);
              if (p) {
                p.spaceBeforePx = 0;
                p.spaceAfterPx = 0;
                p.indentLeftPx = 0;
                paras.push(p);
              }
            }
            const va = cs.verticalAlign === "middle" ? "center" : cs.verticalAlign === "bottom" ? "bottom" : "top";
            cellsOut.push({
              colSpan: (td as HTMLTableCellElement).colSpan || 1,
              rowSpan: (td as HTMLTableCellElement).rowSpan || 1,
              widthPx: cRect.width || 60,
              backgroundColor: hasNonTransparentBg(cs) ? cs.backgroundColor : undefined,
              verticalAlign: va,
              padTopPx: parseFloat(cs.paddingTop) || 0,
              padBottomPx: parseFloat(cs.paddingBottom) || 0,
              padLeftPx: parseFloat(cs.paddingLeft) || 0,
              padRightPx: parseFloat(cs.paddingRight) || 0,
              borders: extractBorders(cs),
              paragraphs: paras,
            });
          }
          if (colWidthsPx.length === 0 && cellsOut.length > 0 && cellsOut.every((c) => c.colSpan === 1)) {
            colWidthsPx = cellsOut.map((c) => c.widthPx);
          }
          rowsOut.push({ isHeader, cells: cellsOut });
        }
        return { widthPx: rect.width || 240, colWidthsPx, rows: rowsOut };
      }

      function extractContentBlocks(container: Element): any[] {
        const blocks: any[] = [];
        function collect(el: Element, inheritedBorders?: any) {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") return;
          if (el.tagName === "TABLE") {
            blocks.push({ kind: "table", table: extractTable(el as HTMLTableElement) });
            return;
          }
          const ownBorders = extractBorders(cs);
          const mergedBorders = ownBorders || inheritedBorders
            ? { ...(inheritedBorders || {}), ...(ownBorders || {}) }
            : undefined;
          if (el.tagName === "UL" || el.tagName === "OL") {
            let olIdx = 0;
            for (const li of Array.from(el.children)) {
              if (li.tagName === "LI") {
                olIdx += 1;
                const p = extractParagraphFromElement(
                  li,
                  el.tagName === "UL",
                  el.tagName === "OL" ? `${olIdx}. ` : undefined
                );
                if (p) {
                  if (mergedBorders && !p.borders) p.borders = mergedBorders;
                  blocks.push({ kind: "paragraph", paragraph: p });
                }
              }
            }
            return;
          }
          const blockTags = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "P", "BLOCKQUOTE", "LI"]);
          if (blockTags.has(el.tagName) && !el.querySelector("table, ul, ol, h1, h2, h3, h4, p, blockquote")) {
            const p = extractParagraphFromElement(el, el.tagName === "LI");
            if (p) {
              if (mergedBorders) p.borders = { ...(mergedBorders || {}), ...(p.borders || {}) };
              blocks.push({ kind: "paragraph", paragraph: p });
            }
            return;
          }
          const hasChildBlocks = Array.from(el.children).some((c) =>
            ["H1", "H2", "H3", "H4", "H5", "H6", "P", "DIV", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE"].includes(c.tagName)
          );
          if (hasChildBlocks) {
            // Also preserve direct text nodes before/between child blocks
            let inlineBuf: Node[] = [];
            const flushInline = () => {
              if (!inlineBuf.length) return;
              const txt = inlineBuf.map((n) => n.textContent || "").join("").trim();
              if (txt) {
                const p = extractParagraphFromElement(el, false);
                if (p) {
                  if (mergedBorders) p.borders = { ...(mergedBorders || {}), ...(p.borders || {}) };
                  blocks.push({ kind: "paragraph", paragraph: p });
                }
              }
              inlineBuf = [];
            };
            for (const child of Array.from(el.childNodes)) {
              if (child.nodeType === Node.ELEMENT_NODE && ["H1", "H2", "H3", "H4", "H5", "H6", "P", "DIV", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE"].includes((child as Element).tagName)) {
                flushInline();
                collect(child as Element, mergedBorders);
              } else {
                inlineBuf.push(child);
              }
            }
            // Only flush inline if no child blocks produced output
            if (blocks.length === 0) flushInline();
          } else {
            const p = extractParagraphFromElement(el, false);
            if (p) {
              if (mergedBorders) p.borders = { ...(mergedBorders || {}), ...(p.borders || {}) };
              blocks.push({ kind: "paragraph", paragraph: p });
            }
          }
        }
        collect(container);
        return blocks;
      }

      let sections = Array.from(document.querySelectorAll("section.fig-page"));
      if (sections.length === 0) {
        sections = Array.from(document.querySelectorAll(".fig-page, section.page, div.page, section"));
      }
      if (sections.length === 0 && document.body) {
        sections = [document.body];
      }
      sections.forEach((section, pIdx) => {
        const pageRect = section.getBoundingClientRect();
        const pageW = pageRect.width || 793.7008;
        const pageH = pageRect.height || 1122.5197;
        const items: any[] = [];
        const captureIds: any[] = [];

        const secCs = getComputedStyle(section);
        if (secCs.backgroundImage && secCs.backgroundImage !== "none") {
          const cid = `cap_${++captureSeq}`;
          section.setAttribute("data-docx-capture-id", cid);
          captureIds.push({
            captureId: cid,
            x: 0,
            y: 0,
            w: pageW,
            h: pageH,
            behindDoc: true,
            zIndex: -1000,
            alt: "Page background",
            backgroundOnly: true,
          });
        } else if (hasNonTransparentBg(secCs)) {
          items.push({
            kind: "shape",
            id: `page_${pIdx}_bg`,
            x: 0,
            y: 0,
            width: pageW,
            height: pageH,
            rotationDeg: 0,
            zIndex: -1000,
            behindDoc: true,
            shapePrst: "rect",
            fillColor: secCs.backgroundColor,
          });
        }

        function visit(el: Element, inheritedZ: number) {
          if (el.getAttribute("data-fig-node-id") === "5:128") return;
          const rect = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (!isVisible(cs, rect)) return;

          const zRaw = parseInt(cs.zIndex, 10);
          const zIndex = Number.isFinite(zRaw) ? zRaw : inheritedZ;
          const box = getBoxInPage(el, pageRect, cs);
          const instId = el.getAttribute("data-instance-id") || el.getAttribute("data-fig-node-id") || `el_${++itemSeq}`;
          const elementKind = el.getAttribute("data-element-kind") || "";
          const opacity = parseFloat(cs.opacity || "1");
          const br = parseFloat(cs.borderTopLeftRadius) || 0;

          // 1. SVG graphic -> isolated high-DPI PNG
          if (el.tagName.toLowerCase() === "svg") {
            const cid = `cap_${++captureSeq}`;
            el.setAttribute("data-docx-capture-id", cid);
            captureIds.push({
              captureId: cid,
              x: box.x,
              y: box.y,
              w: box.width,
              h: box.height,
              behindDoc: zIndex < 0,
              zIndex,
              alt: el.getAttribute("aria-label") || "Vector graphic",
            });
            return;
          }

          // 2. IMG element
          if (el.tagName === "IMG") {
            const img = el as HTMLImageElement;
            const src = img.currentSrc || img.getAttribute("src") || "";
            if (!src) return;
            if (src.startsWith("data:image/svg+xml") || src.endsWith(".svg")) {
              const cid = `cap_${++captureSeq}`;
              el.setAttribute("data-docx-capture-id", cid);
              captureIds.push({
                captureId: cid,
                x: box.x,
                y: box.y,
                w: box.width,
                h: box.height,
                behindDoc: zIndex < 0,
                zIndex,
                alt: img.alt || "Graphic",
              });
              return;
            }
            const fit = cs.objectFit === "contain" ? "contain" : cs.objectFit === "fill" ? "fill" : "cover";
            items.push({
              kind: "image",
              id: instId,
              x: box.x,
              y: box.y,
              width: box.width,
              height: box.height,
              rotationDeg: box.rotationDeg,
              zIndex,
              behindDoc: zIndex < 0,
              src,
              alt: img.alt || "",
              objectFit: fit,
              naturalWidth: img.naturalWidth || undefined,
              naturalHeight: img.naturalHeight || undefined,
              borderRadiusPx: br,
              borderColor: hasVisibleBorder(cs) ? cs.borderTopColor : undefined,
              borderWidthPx: hasVisibleBorder(cs) ? parseFloat(cs.borderTopWidth) : undefined,
              opacity,
            });
            return;
          }

          const hasImgOrSvgChild = !!el.querySelector("img, svg");
          const checkMultiCol = (target: Element): boolean => {
            const tcs = getComputedStyle(target);
            if ((tcs.display.includes("grid") || tcs.display.includes("flex")) && target.children.length >= 2) {
              const childRects = Array.from(target.children)
                .map((c) => c.getBoundingClientRect())
                .filter((r) => r.width > 1 && r.height > 1);
              if (childRects.length >= 2) {
                const firstLeft = childRects[0].left;
                if (childRects.some((r) => Math.abs(r.left - firstLeft) > 12)) return true;
              }
            }
            if (target.children.length === 1 && !(target.textContent && target.childNodes.length > 1)) {
              return checkMultiCol(target.children[0]);
            }
            return false;
          };
          const isMultiColFlexOrGrid = checkMultiCol(el);
          const hasPositionedOrInstanceChild =
            isMultiColFlexOrGrid ||
            Array.from(el.children).some((c) => {
              if (c.hasAttribute("data-instance-id") || c.hasAttribute("data-fig-node-id")) return true;
              const ccs = getComputedStyle(c);
              return ccs.position === "absolute" || ccs.position === "fixed";
            });
          const hasText = (el.textContent || "").trim().length > 0;

          // 3. Leaf background-image element (e.g. cover photo div with no text/children)
          if (!hasText && el.children.length === 0 && cs.backgroundImage && cs.backgroundImage !== "none") {
            const urlM = /url\(\s*["']?(data:image\/(png|jpeg|jpg|gif);base64,[^"')]+)["']?\s*\)/i.exec(cs.backgroundImage);
            if (urlM && !cs.backgroundImage.includes("gradient")) {
              items.push({
                kind: "image",
                id: instId,
                x: box.x,
                y: box.y,
                width: box.width,
                height: box.height,
                rotationDeg: box.rotationDeg,
                zIndex,
                behindDoc: true,
                src: urlM[1],
                alt: "Background image",
                objectFit: cs.backgroundSize === "contain" ? "contain" : "cover",
                borderRadiusPx: br,
                opacity,
              });
              return;
            }
            const cid = `cap_${++captureSeq}`;
            el.setAttribute("data-docx-capture-id", cid);
            captureIds.push({
              captureId: cid,
              x: box.x,
              y: box.y,
              w: box.width,
              h: box.height,
              behindDoc: true,
              zIndex,
              alt: "Decorative graphic",
            });
            return;
          }

          // 4. Pure geometric shape / line / HR with no text and no children
          if (!hasText && el.children.length === 0) {
            if (hasComplexVisual(cs)) {
              const cid = `cap_${++captureSeq}`;
              el.setAttribute("data-docx-capture-id", cid);
              captureIds.push({
                captureId: cid,
                x: box.x,
                y: box.y,
                w: box.width,
                h: box.height,
                behindDoc: zIndex < 0,
                zIndex,
                alt: "Decorative shape",
              });
              return;
            }
            const bg = hasNonTransparentBg(cs) ? cs.backgroundColor : undefined;
            const bVis = hasVisibleBorder(cs);
            if (!bg && !bVis && el.tagName !== "HR") return;
            const isHLine = el.tagName === "HR" || elementKind === "line" || (box.height <= 4 && box.width > 12);
            const isVLine = box.width <= 4 && box.height > 12;
            const strokeColor = bVis
              ? parseFloat(cs.borderBottomWidth) > 0.2
                ? cs.borderBottomColor
                : cs.borderTopColor
              : bg;
            const strokeW = bVis
              ? Math.max(parseFloat(cs.borderBottomWidth) || 0, parseFloat(cs.borderTopWidth) || 0, parseFloat(cs.borderLeftWidth) || 0)
              : isHLine
              ? box.height
              : isVLine
              ? box.width
              : 0;
            items.push({
              kind: "shape",
              id: instId,
              x: box.x,
              y: box.y,
              width: isHLine ? box.width : isVLine ? 0 : box.width,
              height: isHLine ? 0 : box.height,
              rotationDeg: box.rotationDeg,
              zIndex,
              behindDoc: zIndex < 0,
              shapePrst: isHLine || isVLine ? "line" : br >= Math.min(box.width, box.height) * 0.45 ? "ellipse" : br >= 2 ? "roundRect" : "rect",
              fillColor: isHLine || isVLine ? undefined : bg,
              strokeColor,
              strokeWidthPx: strokeW,
              dashStyle: cs.borderBottomStyle === "dashed" ? "dash" : cs.borderBottomStyle === "dotted" ? "dot" : cs.borderBottomStyle === "double" ? "double" : "solid",
              borderRadiusPx: br,
              opacity,
            });
            return;
          }

          // 5. Container with nested positioned/instance children or embedded images/SVGs:
          // Emit container's visual background/border first, then recurse into children.
          if (hasPositionedOrInstanceChild || hasImgOrSvgChild) {
            if (hasComplexVisual(cs)) {
              const cid = `cap_${++captureSeq}`;
              el.setAttribute("data-docx-capture-id", cid);
              captureIds.push({
                captureId: cid,
                x: box.x,
                y: box.y,
                w: box.width,
                h: box.height,
                behindDoc: true,
                zIndex: zIndex - 1,
                alt: "Container background",
                backgroundOnly: true,
              });
            } else if (hasNonTransparentBg(cs) || hasVisibleBorder(cs)) {
              items.push({
                kind: "shape",
                id: `${instId}_bg`,
                x: box.x,
                y: box.y,
                width: box.width,
                height: box.height,
                rotationDeg: box.rotationDeg,
                zIndex: zIndex - 1,
                behindDoc: true,
                shapePrst: br >= 2 ? "roundRect" : "rect",
                fillColor: hasNonTransparentBg(cs) ? cs.backgroundColor : undefined,
                strokeColor: hasVisibleBorder(cs) ? cs.borderTopColor : undefined,
                strokeWidthPx: hasVisibleBorder(cs) ? parseFloat(cs.borderTopWidth) : 0,
                borderRadiusPx: br,
                opacity,
              });
            }
            for (const child of Array.from(el.children)) {
              visit(child, zIndex);
            }
            return;
          }

          // 6. Leaf content/textbox element (text, headings, lists, tables)
          const blocks = extractContentBlocks(el);
          if (blocks.length === 0) return;

          items.push({
            kind: "textbox",
            id: instId,
            x: box.x,
            y: box.y,
            width: Math.max(20, box.width),
            height: Math.max(12, box.height),
            rotationDeg: box.rotationDeg,
            zIndex,
            behindDoc: false,
            box: {
              backgroundColor: hasNonTransparentBg(cs) ? cs.backgroundColor : undefined,
              borderColor: hasVisibleBorder(cs) ? cs.borderTopColor : undefined,
              borderWidthPx: hasVisibleBorder(cs) ? parseFloat(cs.borderTopWidth) : 0,
              borderStyle: cs.borderTopStyle,
              borderRadiusPx: br,
              opacity,
              padTopPx: parseFloat(cs.paddingTop) || 0,
              padBottomPx: parseFloat(cs.paddingBottom) || 0,
              padLeftPx: parseFloat(cs.paddingLeft) || 0,
              padRightPx: parseFloat(cs.paddingRight) || 0,
            },
            blocks,
          });
        }

        for (const child of Array.from(section.children)) {
          visit(child, 0);
        }

        pagesOut.push({ pageIndex: pIdx, widthPx: pageW, heightPx: pageH, items, captureIds });
      });

      return pagesOut;
    });

    // Second pass: screenshot ONLY isolated decorative elements marked with captureIds
    const results: ExtractedPageData[] = [];
    for (const p of extracted) {
      const items: ExtractedPageItem[] = [...p.items];
      for (const cap of p.captureIds) {
        try {
          const loc = page.locator(`[data-docx-capture-id="${cap.captureId}"]`).first();
          if ((await loc.count()) === 0) continue;
          if ((cap as any).backgroundOnly) {
            await loc.evaluate((node) => {
              for (const c of Array.from(node.children)) {
                (c as HTMLElement).dataset.prevVis = (c as HTMLElement).style.visibility || "";
                (c as HTMLElement).style.visibility = "hidden";
              }
            });
          }
          const png = await loc.screenshot({ type: "png", omitBackground: true });
          if ((cap as any).backgroundOnly) {
            await loc.evaluate((node) => {
              for (const c of Array.from(node.children)) {
                (c as HTMLElement).style.visibility = (c as HTMLElement).dataset.prevVis || "";
                delete (c as HTMLElement).dataset.prevVis;
              }
            });
          }
          items.push({
            kind: "graphic_png",
            id: cap.captureId,
            x: cap.x,
            y: cap.y,
            width: Math.max(2, cap.w),
            height: Math.max(2, cap.h),
            rotationDeg: 0,
            zIndex: cap.zIndex,
            behindDoc: cap.behindDoc,
            pngBase64: png.toString("base64"),
            alt: cap.alt,
          });
        } catch {
          // Skip uncapturable tiny/offscreen decorative elements gracefully
        }
      }

      // Sort by zIndex (and preserve paint order for equal zIndex)
      items.sort((a, b) => a.zIndex - b.zIndex);
      results.push({
        pageIndex: p.pageIndex,
        widthPx: p.widthPx,
        heightPx: p.heightPx,
        items,
      });
    }

    return results;
  } finally {
    await context.close();
  }
}

export async function renderVisualDocToDocxGeometryAware(
  title: string,
  rep: VisualDocumentRepresentationV1
): Promise<{ buffer: Buffer; warnings: string[] }> {
  const warnings = new Set<string>();
  const fullHtml = buildFullHtmlFromSnapshot(rep);

  // 1. Collect all embeddable fonts (Google Fonts + Pack-bundled TTF/OTF)
  const fontAssets = await documentWordFonts(fullHtml);
  fontAssets.warnings.forEach((w) => warnings.add(w));
  const packFonts = extractPackBundledWordFonts(rep, warnings);

  const mergedFontsMap = new Map<string, PackWordFont>();
  for (const pf of packFonts) mergedFontsMap.set(pf.name.toLowerCase(), pf);
  for (const gf of fontAssets.fonts) {
    mergedFontsMap.set(gf.name.toLowerCase(), {
      name: gf.name,
      data: gf.data,
      bold: gf.bold,
      italic: gf.italic,
      boldItalic: gf.boldItalic,
    });
  }
  const allEmbeddedFonts = Array.from(mergedFontsMap.values());

  // 2. Extract exact page geometry, computed styles, text runs, tables, images & isolated decorative PNGs
  const pages = await extractPagesFromChromium(fullHtml, rep);

  const firstPage = pages[0];
  const firstWTwips = Math.round((firstPage?.widthPx || 793.7008) * TWIPS_PER_PX);
  const firstHTwips = Math.round((firstPage?.heightPx || 1122.5197) * TWIPS_PER_PX);

  // Build valid base OOXML package using docx (handles [Content_Types], fonts, styles, relationships)
  const baseDoc = new DocxDocument({
    title,
    fonts: allEmbeddedFonts,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: firstWTwips,
              height: firstHTwips,
              orientation: firstWTwips > firstHTwips ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0, gutter: 0 },
          },
        },
        children: [new Paragraph("")],
      },
    ],
  });

  const baseBuffer = await Packer.toBuffer(baseDoc);
  const zip = await JSZip.loadAsync(baseBuffer);

  // 3. Register media & hyperlink relationships
  const mediaRels: Array<{ rId: string; target: string }> = [];
  const hyperlinkRels: Array<{ rId: string; target: string }> = [];
  const mediaHashToRel = new Map<string, string>();
  const hyperlinkToRel = new Map<string, string>();
  let mediaSeq = 0;
  let linkSeq = 0;
  let docPrSeq = 1;

  const registerMediaBuffer = (buf: Buffer, ext: "png" | "jpg" | "gif"): string => {
    const hash = crypto.createHash("sha1").update(buf).digest("hex");
    const existing = mediaHashToRel.get(hash);
    if (existing) return existing;
    mediaSeq += 1;
    const filename = `media_${mediaSeq}.${ext}`;
    const rId = `rIdBrMedia${mediaSeq}`;
    zip.file(`word/media/${filename}`, buf);
    mediaRels.push({ rId, target: `media/${filename}` });
    mediaHashToRel.set(hash, rId);
    return rId;
  };

  const relRegistry = {
    registerHyperlink: (url: string): string => {
      const existing = hyperlinkToRel.get(url);
      if (existing) return existing;
      linkSeq += 1;
      const rId = `rIdBrLink${linkSeq}`;
      hyperlinkRels.push({ rId, target: url });
      hyperlinkToRel.set(url, rId);
      return rId;
    },
  };

  // 4. Build <w:body> XML for every page with exact page-relative DrawingML anchors
  const usedFonts = new Set<string>();
  const bodyParts: string[] = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pg = pages[pIdx];
    const prevPg = pIdx > 0 ? pages[pIdx - 1] : null;
    const wTwips = Math.round(pg.widthPx * TWIPS_PER_PX);
    const hTwips = Math.round(pg.heightPx * TWIPS_PER_PX);
    const prevWTwips = prevPg ? Math.round(prevPg.widthPx * TWIPS_PER_PX) : wTwips;
    const prevHTwips = prevPg ? Math.round(prevPg.heightPx * TWIPS_PER_PX) : hTwips;
    const sizeChanged = pIdx > 0 && (Math.abs(wTwips - prevWTwips) > 10 || Math.abs(hTwips - prevHTwips) > 10);

    if (sizeChanged) {
      const orientAttr = prevWTwips > prevHTwips ? ` w:orient="landscape"` : "";
      bodyParts.push(
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:sectPr><w:pgSz w:w="${prevWTwips}" w:h="${prevHTwips}"${orientAttr}/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:pPr></w:p>`
      );
    } else if (pIdx > 0) {
      bodyParts.push(
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>`
      );
    }

    const drawingRuns: string[] = [];

    for (let idx = 0; idx < pg.items.length; idx++) {
      const item = pg.items[idx];
      const relHeight = 251658240 + idx * 1024;
      const docPrId = docPrSeq++;

      if (item.kind === "textbox") {
        drawingRuns.push(buildAnchoredTextboxXml(item, docPrId, relHeight, usedFonts, relRegistry));
      } else if (item.kind === "shape") {
        drawingRuns.push(buildAnchoredShapeXml(item, docPrId, relHeight));
      } else if (item.kind === "graphic_png") {
        const buf = Buffer.from(item.pngBase64, "base64");
        const rId = registerMediaBuffer(buf, "png");
        drawingRuns.push(
          buildAnchoredPictureXml(
            {
              id: item.id,
              rId,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              rotationDeg: item.rotationDeg,
              behindDoc: item.behindDoc,
              alt: item.alt,
            },
            docPrId,
            relHeight
          )
        );
      } else if (item.kind === "image") {
        const m = /^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/i.exec(item.src);
        if (!m) {
          warnings.add("One or more non-raster images could not be embedded in DOCX.");
          continue;
        }
        const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : (m[1].toLowerCase() as "png" | "jpg" | "gif");
        const buf = Buffer.from(m[2], "base64");
        const rId = registerMediaBuffer(buf, ext);
        const srcRect = computeCoverSrcRect(
          item.width,
          item.height,
          item.naturalWidth,
          item.naturalHeight,
          item.objectFit
        );
        const prst =
          item.borderRadiusPx && item.borderRadiusPx >= Math.min(item.width, item.height) * 0.45
            ? "ellipse"
            : item.borderRadiusPx && item.borderRadiusPx >= 2
            ? "roundRect"
            : "rect";
        drawingRuns.push(
          buildAnchoredPictureXml(
            {
              id: item.id,
              rId,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              rotationDeg: item.rotationDeg,
              behindDoc: item.behindDoc,
              alt: item.alt,
              prst,
              borderRadiusPx: item.borderRadiusPx,
              borderColor: item.borderColor,
              borderWidthPx: item.borderWidthPx,
              opacity: item.opacity,
              srcRect,
            },
            docPrId,
            relHeight
          )
        );
      }
    }

    bodyParts.push(
      `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>${drawingRuns.join("")}</w:p>`
    );
  }

  const lastPg = pages[pages.length - 1];
  const lastWTwips = Math.round((lastPg?.widthPx || 793.7008) * TWIPS_PER_PX);
  const lastHTwips = Math.round((lastPg?.heightPx || 1122.5197) * TWIPS_PER_PX);
  const lastOrientAttr = lastWTwips > lastHTwips ? ` w:orient="landscape"` : "";
  const finalSectPr = `<w:sectPr><w:pgSz w:w="${lastWTwips}" w:h="${lastHTwips}"${lastOrientAttr}/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;

  // 5. Patch word/document.xml
  const docXml = await zip.file("word/document.xml")!.async("string");
  const requiredNamespaces: Record<string, string> = {
    "xmlns:w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "xmlns:wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "xmlns:wp14": "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing",
    "xmlns:a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "xmlns:pic": "http://schemas.openxmlformats.org/drawingml/2006/picture",
    "xmlns:wps": "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
    "xmlns:wpg": "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup",
    "xmlns:mc": "http://schemas.openxmlformats.org/markup-compatibility/2006",
  };
  let patchedDocXml = docXml.replace(/<w:document([^>]*)>/, (_full, attrs) => {
    let nextAttrs = attrs;
    for (const [k, v] of Object.entries(requiredNamespaces)) {
      if (!new RegExp(`\\b${k}=`).test(nextAttrs)) {
        nextAttrs += ` ${k}="${v}"`;
      }
    }
    return `<w:document${nextAttrs}>`;
  });
  patchedDocXml = patchedDocXml.replace(
    /<w:body>[\s\S]*<\/w:body>/,
    `<w:body>${bodyParts.join("")}${finalSectPr}</w:body>`
  );
  zip.file("word/document.xml", patchedDocXml);

  // 6. Patch word/_rels/document.xml.rels
  const relsXml = await zip.file("word/_rels/document.xml.rels")!.async("string");
  const newRelsXml = [
    ...mediaRels.map(
      (r) =>
        `<Relationship Id="${r.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${xmlEscape(r.target)}"/>`
    ),
    ...hyperlinkRels.map(
      (r) =>
        `<Relationship Id="${r.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlEscape(r.target)}" TargetMode="External"/>`
    ),
  ].join("");
  if (newRelsXml) {
    zip.file(
      "word/_rels/document.xml.rels",
      relsXml.replace("</Relationships>", `${newRelsXml}</Relationships>`)
    );
  }

  // 7. Patch [Content_Types].xml for image extensions
  const ctXml = await zip.file("[Content_Types].xml")!.async("string");
  const extraDefaults: Array<[string, string]> = [
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["jpeg", "image/jpeg"],
    ["gif", "image/gif"],
  ];
  let ctAdditions = "";
  for (const [ext, mime] of extraDefaults) {
    if (!new RegExp(`Extension="${ext}"`, "i").test(ctXml)) {
      ctAdditions += `<Default Extension="${ext}" ContentType="${mime}"/>`;
    }
  }
  if (ctAdditions) {
    zip.file("[Content_Types].xml", ctXml.replace("</Types>", `${ctAdditions}</Types>`));
  }

  // 8. Font license notices & non-embedded font reporting
  if (fontAssets.notices.length) {
    zip.file(
      "customXml/briefreadyFontLicenses.xml",
      "<fontLicenses>" +
        fontAssets.notices
          .map(
            ({ family, text }) =>
              `<notice><family>${xmlEscape(family)}</family><text>${xmlEscape(text)}</text></notice>`
          )
          .join("") +
        "</fontLicenses>"
    );
  }

  const unembeddedFonts = Array.from(usedFonts).filter(
    (f) => !mergedFontsMap.has(f.toLowerCase())
  );
  if (unembeddedFonts.length > 0) {
    warnings.add(
      `Fonts not embedded in DOCX (require local installation in Word): ${unembeddedFonts.join(", ")}.`
    );
  }

  const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { buffer: Buffer.from(outBuf), warnings: Array.from(warnings) };
}
