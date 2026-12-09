import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import AdmZip from "adm-zip";
import * as fzstd from "fzstd";
import * as kiwi from "kiwi-schema";

export interface FigGuid {
  sessionID: number;
  localID: number;
}

export interface FigNode {
  guid: FigGuid;
  parentIndex?: { guid: FigGuid; position: string };
  type: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  transform?: {
    m00: number;
    m01: number;
    m02: number;
    m10: number;
    m11: number;
    m12: number;
  };
  size?: { x: number; y: number };
  clipsContent?: boolean;
  cornerRadius?: number;
  rectangleTopLeftCornerRadius?: number;
  rectangleTopRightCornerRadius?: number;
  rectangleBottomLeftCornerRadius?: number;
  rectangleBottomRightCornerRadius?: number;
  rectangleCornerRadiiIndependent?: boolean;
  fillPaints?: any[];
  strokePaints?: any[];
  strokeWeight?: number;
  strokeAlign?: string;
  styleIdForFill?: { guid?: FigGuid };
  styleIdForStroke?: { guid?: FigGuid };
  symbolData?: {
    symbolID?: FigGuid;
    symbolOverrides?: Array<{
      guidPath?: { guids?: FigGuid[] };
      [key: string]: any;
    }>;
  };
  overrideKey?: FigGuid;
  fillGeometry?: Array<{ commandsBlob?: number; windingRule?: string }>;
  strokeGeometry?: Array<{ commandsBlob?: number }>;
  textData?: {
    characters?: string;
    characterStyleIDs?: number[];
    styleOverrideTable?: any[];
  };
  fontName?: { family?: string; style?: string };
  fontSize?: number;
  lineHeight?: { value?: number; units?: string };
  letterSpacing?: { value?: number; units?: string };
  textAlignHorizontal?: string;
  textAlignVertical?: string;
  textCase?: string;
  textDecoration?: string;
  effects?: any[];
  blendMode?: string;
  children: FigNode[];
}

export interface ParsedFigDocument {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  meta: Record<string, any>;
  thumbnail: Buffer | null;
  images: Map<string, Buffer>;
  blobs: Uint8Array[];
  root: FigNode | null;
  nodesById: Map<string, FigNode>;
  pages: FigNode[];
}

export interface FigSourceInspection {
  fileName: string;
  filePath: string;
  fileSizeMb: number;
  canvasCount: number;
  portraitPages: Array<{
    id: string;
    name: string;
    width: number;
    height: number;
    textNodeCount: number;
    vectorNodeCount: number;
    imageNodeCount: number;
  }>;
  totalPageFrames: number;
  totalTextNodes: number;
  totalVectorNodes: number;
  imageCount: number;
  fonts: string[];
  hasThumbnail: boolean;
  thumbnailPath?: string;
}

export function guidKey(g?: FigGuid | null): string {
  if (!g) return "";
  return `${g.sessionID}:${g.localID}`;
}

export function parseFigFile(figPath: string): ParsedFigDocument {
  const zip = new AdmZip(figPath);
  const entries = zip.getEntries();
  const images = new Map<string, Buffer>();
  let thumbnail: Buffer | null = null;
  let meta: Record<string, any> = {};
  let canvasBuf: Buffer | null = null;

  for (const e of entries) {
    if (e.isDirectory) continue;
    if (e.entryName === "canvas.fig") {
      canvasBuf = e.getData();
    } else if (e.entryName === "thumbnail.png") {
      thumbnail = e.getData();
    } else if (e.entryName === "meta.json") {
      try {
        meta = JSON.parse(e.getData().toString("utf8"));
      } catch {
        meta = {};
      }
    } else if (e.entryName.startsWith("images/")) {
      const hashName = e.entryName.slice("images/".length);
      if (hashName) images.set(hashName, e.getData());
    }
  }

  if (!canvasBuf) {
    throw new Error(`Missing canvas.fig inside ${figPath}`);
  }
  const magic = canvasBuf.subarray(0, 8).toString("ascii");
  if (magic !== "fig-kiwi") {
    throw new Error(`Invalid .fig magic header "${magic}" in ${figPath}`);
  }

  let offset = 12;
  const len1 = canvasBuf.readUInt32LE(offset);
  offset += 4;
  const chunk1 = canvasBuf.subarray(offset, offset + len1);
  offset += len1;

  const len2 = canvasBuf.readUInt32LE(offset);
  offset += 4;
  const chunk2 = canvasBuf.subarray(offset, offset + len2);

  const schemaBytes = zlib.inflateRawSync(chunk1);
  const schema = kiwi.compileSchema(kiwi.decodeBinarySchema(new Uint8Array(schemaBytes)));

  let dataBytes: Uint8Array;
  if (
    chunk2.length >= 4 &&
    chunk2[0] === 0x28 &&
    chunk2[1] === 0xb5 &&
    chunk2[2] === 0x2f &&
    chunk2[3] === 0xfd
  ) {
    dataBytes = fzstd.decompress(new Uint8Array(chunk2));
  } else {
    dataBytes = new Uint8Array(zlib.inflateRawSync(chunk2));
  }

  const msg = schema.decodeMessage(dataBytes) as {
    nodeChanges?: any[];
    blobs?: Array<{ bytes: Uint8Array }>;
  };

  const rawNodes = msg.nodeChanges || [];
  const blobs = (msg.blobs || []).map((b) =>
    b.bytes instanceof Uint8Array ? b.bytes : new Uint8Array(b.bytes || [])
  );

  const nodesById = new Map<string, FigNode>();
  for (const raw of rawNodes) {
    const node: FigNode = { ...raw, children: [] };
    nodesById.set(guidKey(node.guid), node);
  }

  let root: FigNode | null = null;
  for (const node of nodesById.values()) {
    const pKey = guidKey(node.parentIndex?.guid);
    const parent = pKey ? nodesById.get(pKey) : undefined;
    if (parent && parent !== node) {
      parent.children.push(node);
    } else if (node.type === "DOCUMENT" || !root) {
      if (node.type === "DOCUMENT") root = node;
    }
  }

  const sortChildren = (n: FigNode) => {
    n.children.sort((a, b) => {
      const pa = a.parentIndex?.position || "";
      const pb = b.parentIndex?.position || "";
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    });
    for (const c of n.children) sortChildren(c);
  };
  if (root) sortChildren(root);

  const pages = root ? root.children.filter((c) => c.type === "CANVAS") : [];

  return {
    filePath: figPath,
    fileName: path.basename(figPath),
    fileSizeBytes: fs.statSync(figPath).size,
    meta,
    thumbnail,
    images,
    blobs,
    root,
    nodesById,
    pages,
  };
}

function walkStats(
  node: FigNode,
  fonts: Set<string>,
  counts: { text: number; vector: number; image: number }
) {
  if (node.visible === false) return;
  if (node.type === "TEXT") {
    counts.text += 1;
    if (node.fontName?.family) fonts.add(node.fontName.family);
    for (const ov of node.textData?.styleOverrideTable || []) {
      if (ov?.fontName?.family) fonts.add(ov.fontName.family);
    }
  } else if (
    node.type === "VECTOR" ||
    node.type === "STAR" ||
    node.type === "REGULAR_POLYGON" ||
    node.type === "BOOLEAN_OPERATION"
  ) {
    counts.vector += 1;
  }
  if ((node.fillPaints || []).some((p) => p?.type === "IMAGE" && p?.visible !== false)) {
    counts.image += 1;
  }
  for (const c of node.children) walkStats(c, fonts, counts);
}

export function inspectAllTemplateSources(
  sourcesDir = path.resolve(process.cwd(), "template-sources"),
  thumbOutDir?: string
): FigSourceInspection[] {
  if (!fs.existsSync(sourcesDir)) return [];
  if (thumbOutDir) fs.mkdirSync(thumbOutDir, { recursive: true });

  const results: FigSourceInspection[] = [];
  for (const fileName of fs.readdirSync(sourcesDir).sort()) {
    if (!fileName.toLowerCase().endsWith(".fig")) continue;
    const filePath = path.join(sourcesDir, fileName);
    const parsed = parseFigFile(filePath);
    const fonts = new Set<string>();
    const portraitPages: FigSourceInspection["portraitPages"] = [];
    let totalPageFrames = 0;
    let totalTextNodes = 0;
    let totalVectorNodes = 0;

    for (const canvas of parsed.pages) {
      for (const child of canvas.children) {
        if (child.visible === false) continue;
        if (child.type === "FRAME" && child.size && child.size.x >= 350 && child.size.y >= 450) {
          totalPageFrames += 1;
          const counts = { text: 0, vector: 0, image: 0 };
          walkStats(child, fonts, counts);
          totalTextNodes += counts.text;
          totalVectorNodes += counts.vector;
          if (child.size.y >= child.size.x) {
            portraitPages.push({
              id: guidKey(child.guid),
              name: child.name || "Page",
              width: Math.round(child.size.x),
              height: Math.round(child.size.y),
              textNodeCount: counts.text,
              vectorNodeCount: counts.vector,
              imageNodeCount: counts.image,
            });
          }
        }
      }
    }

    let thumbnailPath: string | undefined;
    if (parsed.thumbnail && thumbOutDir) {
      thumbnailPath = path.join(thumbOutDir, `${fileName.replace(/[^a-z0-9]+/gi, "_")}.png`);
      fs.writeFileSync(thumbnailPath, parsed.thumbnail);
    }

    results.push({
      fileName,
      filePath,
      fileSizeMb: Math.round((parsed.fileSizeBytes / 1048576) * 100) / 100,
      canvasCount: parsed.pages.length,
      portraitPages,
      totalPageFrames,
      totalTextNodes,
      totalVectorNodes,
      imageCount: parsed.images.size,
      fonts: Array.from(fonts).sort(),
      hasThumbnail: Boolean(parsed.thumbnail),
      thumbnailPath,
    });
  }
  return results;
}

function rgbaToCss(c?: { r?: number; g?: number; b?: number; a?: number }, opacity = 1): string {
  if (!c) return "transparent";
  const r = Math.round((c.r ?? 0) * 255);
  const g = Math.round((c.g ?? 0) * 255);
  const b = Math.round((c.b ?? 0) * 255);
  const a = (c.a ?? 1) * opacity;
  if (a >= 0.999) {
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
      .toString(16)
      .padStart(2, "0")}`.toUpperCase();
  }
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function rgbaToHex(c?: { r?: number; g?: number; b?: number }): string | null {
  if (!c) return null;
  const r = Math.round((c.r ?? 0) * 255);
  const g = Math.round((c.g ?? 0) * 255);
  const b = Math.round((c.b ?? 0) * 255);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`.toUpperCase();
}

function decodeCommandsBlob(bytes: Uint8Array): string {
  if (!bytes || bytes.length === 0) return "";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 0;
  const parts: string[] = [];
  const f = (n: number) => Number(n.toFixed(2));
  while (i < bytes.length) {
    const cmd = bytes[i++];
    if (cmd === 0) {
      parts.push("Z");
    } else if (cmd === 1 && i + 8 <= bytes.length) {
      const x = view.getFloat32(i, true);
      const y = view.getFloat32(i + 4, true);
      i += 8;
      parts.push(`M${f(x)} ${f(y)}`);
    } else if (cmd === 2 && i + 8 <= bytes.length) {
      const x = view.getFloat32(i, true);
      const y = view.getFloat32(i + 4, true);
      i += 8;
      parts.push(`L${f(x)} ${f(y)}`);
    } else if (cmd === 3 && i + 16 <= bytes.length) {
      const x1 = view.getFloat32(i, true);
      const y1 = view.getFloat32(i + 4, true);
      const x2 = view.getFloat32(i + 8, true);
      const y2 = view.getFloat32(i + 12, true);
      i += 16;
      parts.push(`Q${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)}`);
    } else if (cmd === 4 && i + 24 <= bytes.length) {
      const x1 = view.getFloat32(i, true);
      const y1 = view.getFloat32(i + 4, true);
      const x2 = view.getFloat32(i + 8, true);
      const y2 = view.getFloat32(i + 12, true);
      const x3 = view.getFloat32(i + 16, true);
      const y3 = view.getFloat32(i + 20, true);
      i += 24;
      parts.push(`C${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)} ${f(x3)} ${f(y3)}`);
    } else {
      break;
    }
  }
  return parts.join(" ");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hashBytesToImageKey(hash: any, images: Map<string, Buffer>): string | null {
  if (!hash) return null;
  const buf = Buffer.from(hash);
  const hex = buf.toString("hex");
  if (images.has(hex)) return hex;
  for (const k of images.keys()) {
    if (k.startsWith(hex.slice(0, 16))) return k;
  }
  return null;
}

function mapFontWeight(style?: string): number {
  const s = (style || "").toLowerCase();
  if (s.includes("black") || s.includes("heavy")) return 900;
  if (s.includes("extrabold") || s.includes("extra bold")) return 800;
  if (s.includes("semibold") || s.includes("semi bold") || s.includes("demi")) return 600;
  if (s.includes("bold")) return 700;
  if (s.includes("medium")) return 500;
  if (s.includes("light")) return 300;
  if (s.includes("thin")) return 100;
  return 400;
}

/**
 * Resolve INSTANCE children by cloning the master SYMBOL subtree and applying
 * symbolOverrides matched by guidPath.guids (recursively handling nested instances).
 */
function resolveInstanceSubtree(
  inst: FigNode,
  nodesById: Map<string, FigNode>,
  depth = 0,
  extraPropAssignments?: any[],
  scopePrefix?: string,
  scopedIdMap?: WeakMap<FigNode, string>
): FigNode[] {
  if (depth > 8 || !inst.symbolData?.symbolID) return inst.children;
  const sym = nodesById.get(guidKey(inst.symbolData.symbolID));
  if (!sym) return inst.children;

  // Map guidPath string -> merged override object
  const overrideMap = new Map<string, Record<string, any>>();
  for (const ov of inst.symbolData.symbolOverrides || []) {
    const guids = ov.guidPath?.guids || [];
    if (guids.length === 0) continue;
    const key = guids.map(guidKey).join("/");
    const prev = overrideMap.get(key) || {};
    overrideMap.set(key, { ...prev, ...ov });
  }

  // Merge componentPropAssignments on this instance (own + ancestor overrides)
  const propAssignmentsMap = new Map<string, any>();
  const rawAssignments: any[] = [
    ...((inst as any).componentPropAssignments || []),
    ...(extraPropAssignments || []),
  ];
  for (const a of rawAssignments) {
    const defId = guidKey(a?.defID);
    if (defId) propAssignmentsMap.set(defId, a);
  }

  // Scale factor if instance size differs from master symbol size
  const sx = sym.size?.x && inst.size?.x ? inst.size.x / sym.size.x : 1;
  const sy = sym.size?.y && inst.size?.y ? inst.size.y / sym.size.y : 1;

  const cloneWithOverrides = (
    src: FigNode,
    pathPrefix: string,
    isTopChild: boolean,
    currentScope: string | undefined
  ): FigNode => {
    const idKey = guidKey(src.guid);
    const fullPath = pathPrefix ? `${pathPrefix}/${idKey}` : idKey;
    const ov = overrideMap.get(fullPath) || overrideMap.get(idKey);

    const cloned: FigNode = {
      ...src,
      children: [],
    };
    if (ov) {
      for (const [k, v] of Object.entries(ov)) {
        if (k === "guidPath") continue;
        if (k === "textData" && src.textData) {
          cloned.textData = { ...src.textData, ...v };
        } else {
          (cloned as any)[k] = v;
        }
      }
    }

    // Apply Figma componentPropRefs bound to this symbol's componentPropAssignments
    const propRefs: any[] = (cloned as any).componentPropRefs || [];
    for (const ref of propRefs) {
      const defId = guidKey(ref?.defID);
      const assigned = defId ? propAssignmentsMap.get(defId) : undefined;
      if (!assigned) continue;
      if (ref.componentPropNodeField === "TEXT_DATA") {
        const tdv = assigned.varValue?.value?.textDataValue;
        const tv = assigned.value?.textValue;
        if (tdv) {
          cloned.textData = {
            ...(cloned.textData || {}),
            ...tdv,
          };
        } else if (tv) {
          cloned.textData = {
            ...(cloned.textData || {}),
            ...tv,
          };
        }
      } else if (ref.componentPropNodeField === "VISIBLE") {
        const bv = assigned.varValue?.value?.boolValue ?? assigned.value?.boolValue;
        if (typeof bv === "boolean") {
          cloned.visible = bv;
        }
      }
    }

    const nodeScope = currentScope ? `${currentScope}/${idKey}` : idKey;
    if (scopedIdMap) {
      scopedIdMap.set(cloned, nodeScope);
    }

    // Apply proportional scale for top-level symbol children if instance was resized
    if (isTopChild && (Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01)) {
      if (cloned.size) {
        cloned.size = { x: cloned.size.x * sx, y: cloned.size.y * sy };
      }
      if (cloned.transform) {
        cloned.transform = {
          ...cloned.transform,
          m02: cloned.transform.m02 * sx,
          m12: cloned.transform.m12 * sy,
        };
      }
    }

    if (cloned.type === "INSTANCE") {
      cloned.children = resolveInstanceSubtree(
        cloned,
        nodesById,
        depth + 1,
        ov?.componentPropAssignments,
        nodeScope,
        scopedIdMap
      );
    } else {
      cloned.children = src.children.map((c) =>
        cloneWithOverrides(c, fullPath, false, nodeScope)
      );
    }
    return cloned;
  };

  return sym.children.map((ch) => cloneWithOverrides(ch, "", true, scopePrefix));
}

function getEffectiveFillPaints(node: FigNode, nodesById: Map<string, FigNode>): any[] {
  if (node.fillPaints && node.fillPaints.length > 0) return node.fillPaints;
  const styleId = guidKey(node.styleIdForFill?.guid);
  if (styleId && nodesById.has(styleId)) {
    return nodesById.get(styleId)!.fillPaints || [];
  }
  return [];
}

function getEffectiveStrokePaints(node: FigNode, nodesById: Map<string, FigNode>): any[] {
  if (node.strokePaints && node.strokePaints.length > 0) return node.strokePaints;
  const styleId = guidKey(node.styleIdForStroke?.guid);
  if (styleId && nodesById.has(styleId)) {
    return nodesById.get(styleId)!.strokePaints || [];
  }
  return [];
}

function detectDominantPalette(
  frames: FigNode[],
  nodesById: Map<string, FigNode>
): {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  headingColor: string;
  bodyTextColor: string;
  backgroundColor: string;
  shapeHexToVar: Map<string, string>;
  textHexToVar: Map<string, string>;
} {
  const shapeArea = new Map<string, number>();
  const textCount = new Map<string, number>();

  const rootBgPaint = getEffectiveFillPaints(frames[0], nodesById).find(
    (p) => p?.type === "SOLID" && p?.visible !== false
  );
  const bgHex = rgbaToHex(rootBgPaint?.color) || "#FFFFFF";

  const visit = (n: FigNode, depth = 0) => {
    if (n.visible === false || depth > 12) return;
    const area = Math.max((n.size?.x || 1) * (n.size?.y || 1), 1);
    if (n.type === "TEXT") {
      const p = getEffectiveFillPaints(n, nodesById).find((x) => x?.type === "SOLID" && x?.visible !== false);
      const h = rgbaToHex(p?.color);
      if (h && h !== "#FFFFFF") {
        textCount.set(h, (textCount.get(h) || 0) + 1);
      }
    } else {
      for (const p of getEffectiveFillPaints(n, nodesById)) {
        if (p?.type === "SOLID" && p?.visible !== false && (p.opacity ?? 1) > 0.4) {
          const h = rgbaToHex(p.color);
          if (h && h !== "#FFFFFF" && h !== "#000000") {
            shapeArea.set(h, (shapeArea.get(h) || 0) + area);
          }
        }
      }
    }
    const children =
      n.type === "INSTANCE" ? resolveInstanceSubtree(n, nodesById) : n.children;
    for (const c of children) visit(c, depth + 1);
  };
  for (const f of frames) visit(f);

  const topShapes = Array.from(shapeArea.entries())
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0]);
  const topTexts = Array.from(textCount.entries())
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0]);

  const primaryColor = topShapes[0] || "#1E3A8A";
  const secondaryColor = topShapes[1] || primaryColor;
  const accentColor = topShapes[2] || secondaryColor;
  const headingColor = topTexts[0] || "#111827";
  const bodyTextColor = topTexts[1] || headingColor;

  const shapeHexToVar = new Map<string, string>();
  if (primaryColor !== "#FFFFFF") shapeHexToVar.set(primaryColor, "--document-primary");
  if (secondaryColor !== primaryColor && secondaryColor !== "#FFFFFF") {
    shapeHexToVar.set(secondaryColor, "--document-secondary");
  }
  if (accentColor !== primaryColor && accentColor !== secondaryColor && accentColor !== "#FFFFFF") {
    shapeHexToVar.set(accentColor, "--document-accent");
  }

  const textHexToVar = new Map<string, string>();
  if (headingColor !== "#FFFFFF" && headingColor !== primaryColor) {
    textHexToVar.set(headingColor, "--document-heading");
  }
  if (bodyTextColor !== "#FFFFFF" && bodyTextColor !== headingColor && bodyTextColor !== primaryColor) {
    textHexToVar.set(bodyTextColor, "--document-text");
  }

  return {
    primaryColor,
    secondaryColor,
    accentColor,
    headingColor,
    bodyTextColor,
    backgroundColor: bgHex,
    shapeHexToVar,
    textHexToVar,
  };
}

export interface FontAssetSpec {
  family: string;
  weight: number;
  style?: "normal" | "italic";
  filePath: string;
}

export interface CompileFigPackOptions {
  packId: string;
  name: string;
  description: string;
  sourceUrl: string;
  author: string;
  license: string;
  maxPages?: number;
  featured?: boolean;
  fontFiles?: FontAssetSpec[];
  canvasName?: string;
  includeInstancePages?: boolean;
  useScopedInstanceIds?: boolean;
  useCssFontVars?: boolean;
  useAutoLayoutStack?: boolean;
}

export function compileFigToTemplatePack(
  figPath: string,
  options: CompileFigPackOptions
): {
  packDir: string;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  textNodesCount: number;
  vectorNodesCount: number;
  imageAssetsCount: number;
  instanceNodesResolved: number;
} {
  const parsed = parseFigFile(figPath);
  const packsRoot = path.resolve(process.cwd(), "server", "documents", "template-packs");
  const packDir = path.join(packsRoot, options.packId);
  for (const sub of ["source", "assets", "layouts", "styles", "previews"]) {
    fs.mkdirSync(path.join(packDir, sub), { recursive: true });
  }

  const candidateFrames: FigNode[] = [];
  for (const canvas of parsed.pages) {
    if (options.canvasName && canvas.name !== options.canvasName) continue;
    for (const child of canvas.children) {
      const isPageType =
        child.type === "FRAME" ||
        (Boolean(options.includeInstancePages) && child.type === "INSTANCE");
      if (
        child.visible !== false &&
        isPageType &&
        child.size &&
        child.size.x >= 400 &&
        child.size.y >= 500 &&
        child.size.y >= child.size.x
      ) {
        candidateFrames.push(child);
      }
    }
  }
  candidateFrames.sort((a, b) => {
    const ay = a.transform?.m12 ?? 0;
    const by = b.transform?.m12 ?? 0;
    if (Math.abs(ay - by) > 120) return ay - by;
    return (a.transform?.m02 ?? 0) - (b.transform?.m02 ?? 0);
  });

  const frames = options.maxPages
    ? candidateFrames.slice(0, options.maxPages)
    : candidateFrames;
  if (frames.length === 0) {
    throw new Error(`No portrait page frames found in ${figPath}`);
  }

  const pageWidth = Math.round(frames[0].size!.x);
  const pageHeight = Math.round(frames[0].size!.y);
  // Exact A4 scale: 210mm = 793.7008 CSS px at 96dpi
  const isA4 = Math.abs(pageWidth / pageHeight - 210 / 297) < 0.02;
  const targetCssWidthPx = isA4 ? 793.7008 : 816; // A4 or US Letter at 96dpi
  const scaleToPage = targetCssWidthPx / pageWidth;
  const pageCssSize = isA4 ? "210mm 297mm" : "8.5in 11in";

  const palette = detectDominantPalette(frames, parsed.nodesById);

  const usedAssetKeys = new Set<string>();
  const fontsUsed = new Set<string>();
  let textNodesCount = 0;
  let vectorNodesCount = 0;
  let instanceNodesResolved = 0;

  const resolvePaintColor = (p: any, isText: boolean, parentBgHex: string | null): string => {
    const op = p.opacity ?? 1;
    const hex = rgbaToHex(p.color);
    const rawCss = rgbaToCss(p.color, op);
    if (op < 0.999 || !hex || hex === "#FFFFFF") return rawCss;
    if (isText) {
      if (parentBgHex && hex === parentBgHex) return rawCss;
      const token = palette.textHexToVar.get(hex);
      return token ? `var(${token})` : rawCss;
    } else {
      const token = palette.shapeHexToVar.get(hex);
      return token ? `var(${token})` : rawCss;
    }
  };

  const paintToBackground = (paints: any[]): string => {
    const visible = paints.filter((p) => p?.visible !== false);
    if (visible.length === 0) return "";
    const layers: string[] = [];
    for (const p of [...visible].reverse()) {
      const op = p.opacity ?? 1;
      if (p.type === "SOLID") {
        const col = resolvePaintColor(p, false, null);
        layers.push(`linear-gradient(${col}, ${col})`);
      } else if (p.type === "GRADIENT_LINEAR" && Array.isArray(p.stops) && p.stops.length >= 2) {
        const stops = p.stops
          .map((st: any) => `${rgbaToCss(st.color, op)} ${Math.round((st.position ?? 0) * 100)}%`)
          .join(", ");
        layers.push(`linear-gradient(135deg, ${stops})`);
      } else if (p.type === "IMAGE") {
        const imgKey = hashBytesToImageKey(p.image?.hash, parsed.images);
        if (imgKey) {
          usedAssetKeys.add(imgKey);
          const fit = p.imageScaleMode === "FIT" ? "contain" : "cover";
          layers.push(`url('{{ASSET:${imgKey}}}') center / ${fit} no-repeat`);
        }
      }
    }
    return layers.join(", ");
  };

  const scopedIdMap = options.useScopedInstanceIds ? new WeakMap<FigNode, string>() : undefined;
  const getNodeDomId = (node: FigNode): string => {
    const scoped = scopedIdMap?.get(node);
    return scoped || guidKey(node.guid);
  };

  const renderTextRuns = (node: FigNode, parentBgHex: string | null): string => {
    const chars = node.textData?.characters || "";
    const styleIDs = node.textData?.characterStyleIDs || [];
    const overrideTable = node.textData?.styleOverrideTable || [];
    const linesMeta: any[] = (node.textData as any)?.lines || [];
    const hasListLines = linesMeta.some(
      (l) => l?.lineType === "ORDERED_LIST" || l?.lineType === "UNORDERED_LIST"
    );

    const formatPlainSegment = (raw: string): string => escapeHtml(raw).replace(/\n/g, "<br>");

    if (hasListLines) {
      const splitLines = chars.split(/\r?\n/);
      let out = "";
      let activeList: "ol" | "ul" | null = null;
      for (let idx = 0; idx < splitLines.length; idx++) {
        const lineText = splitLines[idx];
        const lt = linesMeta[idx]?.lineType;
        const wanted: "ol" | "ul" | null =
          lt === "ORDERED_LIST" ? "ol" : lt === "UNORDERED_LIST" ? "ul" : null;
        if (wanted !== activeList) {
          if (activeList) out += `</${activeList}>`;
          if (wanted) {
            out += `<${wanted} style="margin:0;padding-left:18px;">`;
          }
          activeList = wanted;
        }
        if (activeList) {
          out += `<li>${escapeHtml(lineText)}</li>`;
        } else {
          out += `${escapeHtml(lineText)}${idx < splitLines.length - 1 ? "<br>" : ""}`;
        }
      }
      if (activeList) out += `</${activeList}>`;
      return out;
    }

    if (styleIDs.length === 0 || overrideTable.length === 0) {
      return formatPlainSegment(chars);
    }

    const ovById = new Map<number, any>();
    for (const ov of overrideTable) {
      if (ov?.styleID !== undefined) ovById.set(ov.styleID, ov);
    }

    let html = "";
    let i = 0;
    while (i < chars.length) {
      const sid = styleIDs[i] ?? 0;
      let j = i + 1;
      while (j < chars.length && (styleIDs[j] ?? 0) === sid) j++;
      const chunk = escapeHtml(chars.slice(i, j)).replace(/\n/g, "<br>");
      const ov = sid !== 0 ? ovById.get(sid) : undefined;
      if (!ov) {
        html += chunk;
      } else {
        const st: string[] = [];
        if (ov.fontName?.family) st.push(`font-family:'${escapeHtml(ov.fontName.family)}',sans-serif`);
        if (ov.fontName?.style) {
          st.push(`font-weight:${mapFontWeight(ov.fontName.style)}`);
          if (ov.fontName.style.toLowerCase().includes("italic")) st.push("font-style:italic");
        }
        if (ov.fontSize) st.push(`font-size:${ov.fontSize.toFixed(2)}px`);
        if (ov.fillPaints?.length) {
          const fp = ov.fillPaints.find((x: any) => x?.type === "SOLID" && x?.visible !== false);
          if (fp) st.push(`color:${resolvePaintColor(fp, true, parentBgHex)}`);
        }
        html += st.length ? `<span style="${st.join(";")}">${chunk}</span>` : chunk;
      }
      i = j;
    }
    return html;
  };

  const renderNode = (
    node: FigNode,
    isRootFrame = false,
    parentBgHex: string | null = null
  ): string => {
    if (node.visible === false) return "";
    const w = node.size?.x ?? 0;
    const h = node.size?.y ?? 0;
    const tx = isRootFrame ? 0 : node.transform?.m02 ?? 0;
    const ty = isRootFrame ? 0 : node.transform?.m12 ?? 0;
    const a = node.transform?.m00 ?? 1;
    const b = node.transform?.m10 ?? 0;
    const c = node.transform?.m01 ?? 0;
    const d = node.transform?.m11 ?? 1;
    const hasMatrix =
      !isRootFrame &&
      (Math.abs(a - 1) > 0.001 ||
        Math.abs(b) > 0.001 ||
        Math.abs(c) > 0.001 ||
        Math.abs(d - 1) > 0.001);

    const opacityStyle =
      node.opacity !== undefined && node.opacity < 0.999
        ? `opacity:${node.opacity.toFixed(3)};`
        : "";
    const blendCss =
      node.blendMode && node.blendMode !== "NORMAL" && node.blendMode !== "PASS_THROUGH"
        ? `mix-blend-mode:${node.blendMode.toLowerCase().replace(/_/g, "-")};pointer-events:none;`
        : "";
    const transformCss = hasMatrix
      ? `transform:matrix(${a.toFixed(4)},${b.toFixed(4)},${c.toFixed(4)},${d.toFixed(4)},0,0);transform-origin:0 0;`
      : "";

    const shadow = (node.effects || []).find(
      (e) => e?.type === "DROP_SHADOW" && e?.visible !== false
    );
    const shadowCss = shadow
      ? `box-shadow:${(shadow.offset?.x ?? 0).toFixed(1)}px ${(shadow.offset?.y ?? 2).toFixed(
          1
        )}px ${(shadow.radius ?? 4).toFixed(1)}px ${rgbaToCss(shadow.color, 1)};`
      : "";

    const effectiveFills = getEffectiveFillPaints(node, parsed.nodesById);
    const effectiveStrokes = getEffectiveStrokePaints(node, parsed.nodesById);

    const firstSolidFill = effectiveFills.find((p) => p?.type === "SOLID" && p?.visible !== false);
    const ownBgHex = firstSolidFill ? rgbaToHex(firstSolidFill.color) : parentBgHex;

    if (node.type === "TEXT") {
      textNodesCount += 1;
      const fam = node.fontName?.family || "Roboto";
      fontsUsed.add(fam);
      const weight = mapFontWeight(node.fontName?.style);
      const italic = (node.fontName?.style || "").toLowerCase().includes("italic")
        ? "font-style:italic;"
        : "";
      const fsPt = node.fontSize ?? 12;
      const lh =
        node.lineHeight?.units === "PIXELS" && node.lineHeight.value
          ? `${node.lineHeight.value.toFixed(2)}px`
          : node.lineHeight?.units === "PERCENT" && node.lineHeight.value
          ? `${(node.lineHeight.value / 100).toFixed(3)}`
          : "1.3";
      const ls =
        node.letterSpacing?.units === "PERCENT" && node.letterSpacing.value
          ? `${(node.letterSpacing.value / 100).toFixed(4)}em`
          : node.letterSpacing?.value
          ? `${node.letterSpacing.value.toFixed(2)}px`
          : "normal";
      const align = (node.textAlignHorizontal || "LEFT").toLowerCase();
      const fill = effectiveFills.find((p) => p?.type === "SOLID" && p?.visible !== false);
      const colorCss = fill ? resolvePaintColor(fill, true, parentBgHex) : "#111827";
      const tCase =
        node.textCase === "UPPER"
          ? "text-transform:uppercase;"
          : node.textCase === "LOWER"
          ? "text-transform:lowercase;"
          : "";

      const chars = node.textData?.characters || "";
      const autoResize = (node as any).textAutoResize;
      const isSingleLineAutoWidth =
        autoResize === "WIDTH_AND_HEIGHT" && !chars.includes("\n") && !chars.includes("\u2028");
      let boxGeomCss = `left:${tx.toFixed(2)}px;top:${ty.toFixed(2)}px;width:${Math.max(
        w,
        1
      ).toFixed(2)}px;min-height:${Math.max(h, 1).toFixed(2)}px;`;
      let extraWrapCss = "";
      if (isSingleLineAutoWidth) {
        if (align === "center") {
          boxGeomCss = `left:${(tx - 20).toFixed(2)}px;top:${ty.toFixed(2)}px;width:${Math.max(
            w + 40,
            1
          ).toFixed(2)}px;min-height:${Math.max(h, 1).toFixed(2)}px;`;
        } else if (align === "right") {
          boxGeomCss = `left:${(tx - 24).toFixed(2)}px;top:${ty.toFixed(2)}px;width:${Math.max(
            w + 24,
            1
          ).toFixed(2)}px;min-height:${Math.max(h, 1).toFixed(2)}px;`;
        } else {
          boxGeomCss = `left:${tx.toFixed(2)}px;top:${ty.toFixed(2)}px;min-width:${Math.max(
            w,
            1
          ).toFixed(2)}px;width:auto;min-height:${Math.max(h, 1).toFixed(2)}px;`;
        }
        extraWrapCss = "white-space:nowrap;";
      }

      const fontFamilyCss = options.useCssFontVars
        ? fsPt >= 20
          ? "var(--font-heading)"
          : "var(--font-body)"
        : `'${escapeHtml(fam)}',var(--font-body)`;

      return `<div class="fig-text" data-fig-node-id="${getNodeDomId(
        node
      )}" data-editable="true" style="${boxGeomCss}${extraWrapCss}font-family:${fontFamilyCss};font-size:${fsPt.toFixed(
        2
      )}px;font-weight:${weight};${italic}line-height:${lh};letter-spacing:${ls};text-align:${align};color:${colorCss};${tCase}${opacityStyle}${transformCss}">${renderTextRuns(
        node,
        parentBgHex
      )}</div>`;
    }

    if (node.type === "LINE") {
      const stroke = effectiveStrokes.find((p) => p?.type === "SOLID" && p?.visible !== false);
      const sw = Math.max(node.strokeWeight ?? 1, 0.75);
      const col = stroke ? resolvePaintColor(stroke, false, parentBgHex) : "#111827";
      return `<div class="fig-line" data-fig-node-id="${getNodeDomId(
        node
      )}" style="left:${tx.toFixed(2)}px;top:${ty.toFixed(2)}px;width:${Math.max(
        w,
        1
      ).toFixed(2)}px;height:0;border-top:${sw.toFixed(
        2
      )}px solid ${col};${opacityStyle}${transformCss}"></div>`;
    }

    if (
      (node.type === "VECTOR" ||
        node.type === "STAR" ||
        node.type === "REGULAR_POLYGON" ||
        node.type === "BOOLEAN_OPERATION") &&
      ((node.fillGeometry && node.fillGeometry.length > 0) ||
        (node.strokeGeometry && node.strokeGeometry.length > 0))
    ) {
      vectorNodesCount += 1;
      const fill = effectiveFills.find((p) => p?.type === "SOLID" && p?.visible !== false);
      const fillCss = fill ? resolvePaintColor(fill, false, parentBgHex) : "none";
      const stroke = effectiveStrokes.find((p) => p?.type === "SOLID" && p?.visible !== false);
      const strokeCss = stroke ? resolvePaintColor(stroke, false, parentBgHex) : "none";

      const paths: string[] = [];
      for (const g of node.fillGeometry || []) {
        if (g.commandsBlob !== undefined && parsed.blobs[g.commandsBlob]) {
          const dStr = decodeCommandsBlob(parsed.blobs[g.commandsBlob]);
          if (dStr) paths.push(`<path d="${dStr}" fill="${fillCss}" />`);
        }
      }
      for (const g of node.strokeGeometry || []) {
        if (g.commandsBlob !== undefined && parsed.blobs[g.commandsBlob]) {
          const dStr = decodeCommandsBlob(parsed.blobs[g.commandsBlob]);
          if (dStr) paths.push(`<path d="${dStr}" fill="${strokeCss !== "none" ? strokeCss : fillCss}" />`);
        }
      }
      const vw = Math.max(w, 1);
      const vh = Math.max(h, 1);
      return `<svg class="fig-vector" data-fig-node-id="${getNodeDomId(
        node
      )}" viewBox="0 0 ${vw.toFixed(2)} ${vh.toFixed(2)}" style="left:${tx.toFixed(
        2
      )}px;top:${ty.toFixed(2)}px;width:${vw.toFixed(2)}px;height:${vh.toFixed(
        2
      )}px;${opacityStyle}${blendCss}${transformCss}">${paths.join("")}</svg>`;
    }

    const bgCss = paintToBackground(effectiveFills);
    const stroke = effectiveStrokes.find((p) => p?.type === "SOLID" && p?.visible !== false);
    const sw = node.strokeWeight ?? 0;
    const borderCss =
      stroke && sw > 0
        ? `border:${sw.toFixed(2)}px solid ${resolvePaintColor(
            stroke,
            false,
            parentBgHex
          )};box-sizing:border-box;`
        : "";
    let radiusCss = "";
    if (node.type === "ELLIPSE") {
      radiusCss = "border-radius:50%;";
    } else if (node.rectangleCornerRadiiIndependent) {
      radiusCss = `border-radius:${node.rectangleTopLeftCornerRadius ?? 0}px ${
        node.rectangleTopRightCornerRadius ?? 0
      }px ${node.rectangleBottomRightCornerRadius ?? 0}px ${
        node.rectangleBottomLeftCornerRadius ?? 0
      }px;`;
    } else if (node.cornerRadius && node.cornerRadius > 0) {
      radiusCss = `border-radius:${node.cornerRadius.toFixed(2)}px;`;
    }
    const overflowCss = node.clipsContent ? "overflow:hidden;" : "";

    let effectiveChildren = node.children;
    if (node.type === "INSTANCE") {
      instanceNodesResolved += 1;
      const baseScope = getNodeDomId(node);
      effectiveChildren = resolveInstanceSubtree(
        node,
        parsed.nodesById,
        0,
        undefined,
        options.useScopedInstanceIds ? baseScope : undefined,
        scopedIdMap
      );
    }

    const isVerticalSectionContainer =
      Boolean(options.useAutoLayoutStack) &&
      !isRootFrame &&
      node.name === "Container" &&
      (node as any).stackMode === "VERTICAL" &&
      effectiveChildren.some((ch) => ch.name === "Page/Section");

    const childrenHtml = isVerticalSectionContainer
      ? effectiveChildren
          .map((ch) => {
            const childHtml = renderNode(ch, false, ownBgHex);
            if (ch.name === "Page/Section") {
              // Flow Page/Section vertically inside flex Container so long paragraphs never overlap
              return childHtml
                .replace(
                  /style="left:[^;]+;top:[^;]+;width:([^;]+);height:[^;]+;/,
                  'style="position:relative;left:auto;top:auto;width:$1;height:auto;min-height:40.00px;'
                )
                .replace(
                  /(<div class="fig-text"[^>]*style=")left:162\.00px;top:0\.00px;/,
                  '$1position:relative;left:auto;top:auto;margin-left:162.00px;'
                );
            }
            return childHtml.replace(
              /style="left:[^;]+;top:[^;]+;/,
              'style="position:relative;left:auto;top:auto;'
            );
          })
          .join("")
      : effectiveChildren.map((ch) => renderNode(ch, false, ownBgHex)).join("");

    if (isRootFrame) {
      return `<section class="fig-page" data-fig-node-id="${getNodeDomId(
        node
      )}" data-page-name="${escapeHtml(node.name || "Page")}"><div class="fig-canvas" style="width:${w.toFixed(
        2
      )}px;height:${h.toFixed(2)}px;background:${
        bgCss || "var(--document-background)"
      };${overflowCss}">${childrenHtml}</div></section>`;
    }

    const containerFlexCss = isVerticalSectionContainer
      ? `display:flex;flex-direction:column;gap:${Number((node as any).stackSpacing ?? 36).toFixed(2)}px;height:auto;min-height:${h.toFixed(2)}px;`
      : `height:${h.toFixed(2)}px;`;

    return `<div class="fig-node" data-fig-node-id="${getNodeDomId(
      node
    )}" style="left:${tx.toFixed(2)}px;top:${ty.toFixed(2)}px;width:${w.toFixed(
      2
    )}px;${containerFlexCss}${
      bgCss ? `background:${bgCss};` : ""
    }${borderCss}${radiusCss}${overflowCss}${shadowCss}${opacityStyle}${blendCss}${transformCss}">${childrenHtml}</div>`;
  };

  const layoutHtml = frames.map((fr) => renderNode(fr, true, null)).join("\n");

  for (const key of usedAssetKeys) {
    const buf = parsed.images.get(key);
    if (buf) fs.writeFileSync(path.join(packDir, "assets", key), buf);
  }

  let fontFaceCss = "";
  for (const f of options.fontFiles || []) {
    if (fs.existsSync(f.filePath)) {
      const base = path.basename(f.filePath);
      fs.copyFileSync(f.filePath, path.join(packDir, "assets", base));
      fontFaceCss += `@font-face { font-family: '${f.family}'; font-weight: ${f.weight}; font-style: ${
        f.style || "normal"
      }; src: url('{{ASSET:${base}}}'); }\n`;
    }
  }

  if (parsed.thumbnail) {
    fs.writeFileSync(path.join(packDir, "previews", "original-thumbnail.png"), parsed.thumbnail);
  }

  fs.writeFileSync(
    path.join(packDir, "source", "nodes-summary.json"),
    JSON.stringify(
      {
        fileName: parsed.fileName,
        pageWidth,
        pageHeight,
        physicalSize: pageCssSize,
        scaleToPage: Number(scaleToPage.toFixed(5)),
        importedPageCount: frames.length,
        totalPortraitFramesFound: candidateFrames.length,
        textNodesCount,
        vectorNodesCount,
        instanceNodesResolved,
        usedImageAssets: Array.from(usedAssetKeys),
        fontsUsed: Array.from(fontsUsed),
        palette: {
          primaryColor: palette.primaryColor,
          secondaryColor: palette.secondaryColor,
          accentColor: palette.accentColor,
          headingColor: palette.headingColor,
          bodyTextColor: palette.bodyTextColor,
          backgroundColor: palette.backgroundColor,
        },
      },
      null,
      2
    ),
    "utf8"
  );

  fs.writeFileSync(
    path.join(packDir, "license.txt"),
    `Source: ${options.sourceUrl}\nAuthor: ${options.author}\nLicense: ${options.license}\nImported from user-supplied Figma Community .fig archive: ${parsed.fileName}\n`,
    "utf8"
  );

  const themeCss = `
${fontFaceCss}
@page {
  size: ${pageCssSize};
  margin: 0;
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-left { content: none; }
  @bottom-right { content: none; }
}
html, body {
  margin: 0;
  padding: 0;
  background: var(--document-background);
}
.fig-page {
  position: relative;
  width: ${isA4 ? "210mm" : "8.5in"};
  height: ${isA4 ? "297mm" : "11in"};
  break-after: page;
  page-break-after: always;
  box-sizing: border-box;
  overflow: hidden;
}
.fig-page:last-child {
  break-after: auto;
  page-break-after: auto;
}
.fig-canvas {
  position: relative;
  transform: scale(${scaleToPage.toFixed(6)});
  transform-origin: 0 0;
}
.fig-node, .fig-text, .fig-vector, .fig-line {
  position: absolute;
  box-sizing: border-box;
}
.fig-text {
  white-space: normal;
  word-wrap: break-word;
}
`;
  fs.writeFileSync(path.join(packDir, "styles", "theme.css"), themeCss, "utf8");
  fs.writeFileSync(path.join(packDir, "layouts", "template.html"), layoutHtml, "utf8");

  const manifest = {
    id: options.packId,
    name: options.name,
    description: options.description,
    designCategory: "Professional Collection",
    featured: Boolean(options.featured),
    version: "1.1.0",
    sourceVersion: "1.0.0",
    sourceFormat: "Figma (.fig Kiwi Archive)",
    pageSize: isA4 ? "A4" : "Letter",
    supportedPageLayouts: frames.map((f, i) => f.name || `Page ${i + 1}`),
    sourceAssets: [parsed.fileName, ...Array.from(usedAssetKeys)],
    adaptations: [
      `Parsed ${frames.length} portrait pages (${pageWidth}x${pageHeight}px scaled cleanly to ${pageCssSize}) from canvas.fig Kiwi node hierarchy.`,
      `Resolved ${instanceNodesResolved} Figma COMPONENT/INSTANCE nodes with overrides, ${textNodesCount} editable text layers, ${vectorNodesCount} vector geometries, and ${usedAssetKeys.size} embedded images.`,
    ],
    unsupportedElements: [],
    provenance: {
      sourceName: parsed.fileName,
      author: options.author,
      sourceUrl: options.sourceUrl,
      repositoryUrl: null,
      upstreamRevision: null,
      license: options.license,
      licenseFilePath: `server/documents/template-packs/${options.packId}/license.txt`,
    },
    defaultStyling: {
      primaryColor: palette.primaryColor,
      secondaryColor: palette.secondaryColor,
      accentColor: palette.accentColor,
      headingColor: palette.headingColor,
      bodyTextColor: palette.bodyTextColor,
      backgroundColor: palette.backgroundColor,
      tableHeaderColor: palette.primaryColor,
      tableBorderColor: "#D1D5DB",
      headingFont: options.useCssFontVars
        ? `'${fontsUsed.values().next().value || "Outfit"}', 'Roboto', sans-serif`
        : fontsUsed.values().next().value || "Source Serif Pro, Georgia, serif",
      bodyFont: options.useCssFontVars
        ? `'${fontsUsed.values().next().value || "Outfit"}', 'Roboto', sans-serif`
        : "Roboto, Inter, sans-serif",
      bodySizePt: 10,
      headingScale: 1,
      lineHeight: 1.4,
      paragraphSpacingPt: 8,
      pageSize: isA4 ? "A4" : "Letter",
      orientation: "portrait",
      marginMm: 0,
      showCover: true,
      showHeader: false,
      showFooter: false,
      showPageNumbers: false,
    },
    customizableProperties: [
      { key: "primaryColor", label: "Primary Brand Colour", group: "colors", controlType: "color" },
      { key: "secondaryColor", label: "Secondary Colour", group: "colors", controlType: "color" },
      { key: "accentColor", label: "Accent Colour", group: "colors", controlType: "color" },
      { key: "headingColor", label: "Heading Ink", group: "colors", controlType: "color" },
      { key: "bodyTextColor", label: "Body Text Ink", group: "colors", controlType: "color" },
      { key: "backgroundColor", label: "Page Background", group: "colors", controlType: "color" },
      ...(options.useCssFontVars
        ? [
            {
              key: "headingFont",
              label: "Heading Font",
              group: "typography",
              controlType: "font",
              options: [
                {
                  label: "Outfit (Source Geometric Sans)",
                  value: "'Outfit', 'Roboto', sans-serif",
                },
                { label: "Inter / System Sans", value: "Inter, 'Segoe UI', system-ui, sans-serif" },
                { label: "Georgia (Editorial Serif)", value: "Georgia, 'Times New Roman', serif" },
                { label: "Segoe UI / Clean Sans", value: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif" },
              ],
            },
            {
              key: "bodyFont",
              label: "Body Font",
              group: "typography",
              controlType: "font",
              options: [
                {
                  label: "Outfit (Source Geometric Sans)",
                  value: "'Outfit', 'Roboto', sans-serif",
                },
                { label: "Inter / System Sans", value: "Inter, 'Segoe UI', system-ui, sans-serif" },
                { label: "Georgia (Editorial Serif)", value: "Georgia, 'Times New Roman', serif" },
                { label: "Segoe UI / Clean Sans", value: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif" },
              ],
            },
          ]
        : []),
    ],
    supportedComponents: [
      "figma_exact_frames",
      "figma_component_instances",
      "editable_text_layers",
      "svg_vectors",
      "embedded_images",
    ],
    originalPreviews: {
      cover: "previews/original-thumbnail.png",
      interior: "previews/original-thumbnail.png",
    },
  };
  fs.writeFileSync(
    path.join(packDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  return {
    packDir,
    pageCount: frames.length,
    pageWidth,
    pageHeight,
    textNodesCount,
    vectorNodesCount,
    imageAssetsCount: usedAssetKeys.size,
    instanceNodesResolved,
  };
}
