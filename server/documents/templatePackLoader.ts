import fs from "node:fs";
import path from "node:path";
import { sourceLayoutProfiles } from "./sourceLayoutProfiles.js";
import type {
  DesignCustomizationValues,
  TemplateCustomizationDefinition,
  TemplateProvenance,
  VisualDesignCategory,
  VisualDocumentTemplate,
} from "./visualTemplatesRegistry.js";

export interface TemplatePackManifest {
  compositionAdapter?: "fig-white-paper" | "fig-proposal" | "editorial" | "source-editorial";
  editorialLayout?: {
    width: number;
    height: number;
    inset: number;
    contentTop: number;
    contentBottom: number;
    frame?: "studio-report" | "source-layout";
    sourceHeadingHtml?: string;
    columns?: number;
    columnGap?: number;
    blockGap?: number;
    coverAsset?: string;
  };
  id: string;
  name: string;
  description: string;
  designCategory: VisualDesignCategory;
  featured?: boolean;
  version: string;
  sourceVersion: string;
  sourceFormat: string;
  pageSize: "A4" | "Letter";
  supportedPageLayouts: string[];
  sourceAssets: string[];
  adaptations: string[];
  unsupportedElements: string[];
  provenance: TemplateProvenance;
  defaultStyling: DesignCustomizationValues;
  customizableProperties: TemplateCustomizationDefinition[];
  supportedComponents: string[];
  originalPreviews: {
    cover: string;
    interior: string;
  };
}

export interface LoadedTemplatePack {
  manifest: TemplatePackManifest;
  packDir: string;
  layoutHtml: string;
  pageHtmls?: string[];
  themeCss: string;
  assetDataUris: Record<string, string>;
}

export function getTemplateCompositionAdapter(pack: LoadedTemplatePack | undefined) {
  if (!pack || !pack.themeCss.trim()) return undefined;
  for (const match of (pack.layoutHtml + pack.themeCss).matchAll(/\{\{ASSET:([^}]+)\}\}/g)) {
    if (!pack.assetDataUris[match[1]]) return undefined;
  }
  const adapter = pack.manifest.compositionAdapter;
  if (adapter === "source-editorial") {
    return pack.manifest.editorialLayout?.frame === "source-layout" && pack.layoutHtml.trim()
      ? adapter : undefined;
  }
  if (adapter === "editorial") {
    const layout = pack.manifest.editorialLayout;
    if (layout?.frame !== "studio-report" || layout.columns !== 2 ||
        ![layout.width, layout.height, layout.inset, layout.contentTop, layout.contentBottom, layout.columnGap].every(Number.isFinite) ||
        layout.contentTop >= layout.contentBottom || layout.contentBottom >= layout.height ||
        !layout.coverAsset || !pack.assetDataUris[layout.coverAsset]?.startsWith("data:image/jpeg;")) return undefined;
    return adapter;
  }
  if (!pack.layoutHtml.includes('class="fig-page"') || !pack.layoutHtml.includes('data-editable="true"')) return undefined;
  return adapter === "fig-white-paper" || adapter === "fig-proposal" ? adapter : undefined;
}

const TEMPLATE_PACKS_DIR = path.resolve(
  process.cwd(),
  "server",
  "documents",
  "template-packs"
);

function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".ttf") return "font/ttf";
  return "application/octet-stream";
}

function loadPackFromDir(packDir: string): LoadedTemplatePack | null {
  const manifestPath = path.join(packDir, "manifest.json");
  const layoutPath = path.join(packDir, "layouts", "template.html");
  const stylePath = path.join(packDir, "styles", "theme.css");
  if (!fs.existsSync(manifestPath) || !fs.existsSync(layoutPath) || !fs.existsSync(stylePath)) {
    return null;
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as TemplatePackManifest;
  const profile = sourceLayoutProfiles[manifest.id];
  if (profile && !manifest.compositionAdapter) {
    manifest.compositionAdapter = "source-editorial";
    manifest.editorialLayout = {
      frame: "source-layout", width: 793.7008, height: 1122.5197,
      inset: 64, contentTop: 82, contentBottom: 1062, columns: profile.columns, columnGap: 24,
    };
  }
  const layoutHtml = fs.readFileSync(layoutPath, "utf8");
  const themeCss = fs.readFileSync(stylePath, "utf8");

  const assetDataUris: Record<string, string> = {};
  const assetsDir = path.join(packDir, "assets");
  if (fs.existsSync(assetsDir)) {
    for (const file of fs.readdirSync(assetsDir)) {
      const fullPath = path.join(assetsDir, file);
      if (fs.statSync(fullPath).isFile()) {
        const mime = guessMimeType(file);
        const b64 = fs.readFileSync(fullPath).toString("base64");
        assetDataUris[file] = `data:${mime};base64,${b64}`;
      }
    }
  }

  return {
    manifest,
    packDir,
    layoutHtml,
    themeCss,
    assetDataUris,
  };
}

let cachedPacks: LoadedTemplatePack[] | null = null;

export function loadTemplatePacks(forceReload = false): LoadedTemplatePack[] {
  if (cachedPacks && !forceReload) {
    return cachedPacks;
  }
  if (!fs.existsSync(TEMPLATE_PACKS_DIR)) {
    cachedPacks = [];
    return cachedPacks;
  }
  const packs: LoadedTemplatePack[] = [];
  for (const entry of fs.readdirSync(TEMPLATE_PACKS_DIR).sort()) {
    const dir = path.join(TEMPLATE_PACKS_DIR, entry);
    if (!fs.statSync(dir).isDirectory()) continue;
    const loaded = loadPackFromDir(dir);
    if (loaded) packs.push(loaded);
  }
  packs.sort((a, b) => {
    const aFig = a.manifest.id.startsWith("fig_") ? 0 : 1;
    const bFig = b.manifest.id.startsWith("fig_") ? 0 : 1;
    if (aFig !== bFig) return aFig - bFig;
    return a.manifest.id.localeCompare(b.manifest.id);
  });
  cachedPacks = packs;
  return packs;
}

export function getTemplatePackById(id: string): LoadedTemplatePack | undefined {
  return loadTemplatePacks().find((p) => p.manifest.id === id);
}

export function packToVisualDocumentTemplate(
  pack: LoadedTemplatePack
): VisualDocumentTemplate {
  const m = pack.manifest;
  const isFigPack = m.id.startsWith("fig_");
  return {
    id: m.id,
    name: m.name,
    description: m.description,
    designCategory: isFigPack ? "Professional Collection" : "Legacy Designs",
    featured: isFigPack ? Boolean(m.featured) : false,
    version: m.version,
    provenance: m.provenance,
    defaultStyling: m.defaultStyling,
    customizableProperties: m.customizableProperties,
    supportedComponents: m.supportedComponents,
    previewAssets: {
      coverThumbnail: `/visual-design-previews/${m.id}/page-1.jpg`,
      interiorThumbnails: [
        `/visual-design-previews/${m.id}/page-2.jpg`,
        `/visual-design-previews/${m.id}/page-3.jpg`,
      ],
      previewDocument: `/api/visual-designs/${m.id}/preview.pdf`,
    },
  };
}
