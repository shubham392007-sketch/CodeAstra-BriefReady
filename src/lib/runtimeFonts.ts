import { collectFontAliases, faceWeight, fontAlias, type FontCatalog, type FontFamilyRecord, type FontSelection } from "./fontCatalogTypes";

const catalogs = new Map<string, Promise<FontCatalog>>();
const registered = new Map<string, Set<FontFace>>();

export function getFontCatalog(version = "") {
  let result = catalogs.get(version);
  if (!result) {
    result = fetch(import.meta.env.BASE_URL + "font-catalog/index" + (version ? "-" + version : "") + ".json")
      .then(async (response) => {
        if (!response.ok) throw new Error("Font catalog unavailable. Reload or restore the saved catalog version.");
        return await response.json() as FontCatalog;
      }).catch((error) => { catalogs.delete(version); throw error; });
    catalogs.set(version, result);
  }
  return result;
}

export const fontAssetUrl = (revision: string, sha: string) => "/api/visual-fonts/" + revision.slice(0, 12) + "/" + sha;

export function registerFontFamily(family: FontFamilyRecord, revision: string) {
  const alias = fontAlias(family, revision);
  if (!registered.has(alias)) {
    const faces = new Set(family.faces.map((file) => {
      const [min, max] = faceWeight(family, file);
      const stretch = family.axes.find((axis) => axis.tag === "wdth" && file.tags.includes("wdth"));
      const face = new FontFace(alias, 'url("' + fontAssetUrl(revision, file.sha) + '")', {
        weight: min === max ? String(min) : min + " " + max, style: file.style,
        ...(stretch ? { stretch: stretch.min + "% " + stretch.max + "%" } : {}), display: "block",
      });
      document.fonts.add(face);
      return face;
    }));
    registered.set(alias, faces);
  }
  return alias;
}

export function releasePreviewFontFamily(alias: string) {
  const faces = registered.get(alias);
  if (!faces) return;
  for (const face of faces) document.fonts.delete(face);
  registered.delete(alias);
}

export async function loadSelectedFont(selection: FontSelection, sample = "BriefReady") {
  try {
    const faces = await document.fonts.load(selection.style + " " + selection.weight + ' 16px "' + selection.family + '"', sample);
    if (!faces.length || faces.some((face) => face.status !== "loaded")) throw new Error("No matching face");
  } catch {
    throw new Error("This font is unavailable. Reconnect and retry, or choose a cached font.");
  }
}

export async function registerDocumentFonts(...parts: Array<string | undefined>) {
  const aliases = collectFontAliases(...parts);
  if (!aliases.length) return;
  const latest = await getFontCatalog();
  await Promise.all(aliases.map(async (alias) => {
    const version = alias.slice(6, 18);
    const catalog = latest.revision.startsWith(version) ? latest : await getFontCatalog(version);
    const family = catalog.families.find((item) => fontAlias(item, catalog.revision) === alias);
    if (!family) throw new Error("A saved font is missing. Restore the matching font catalog or choose another font.");
    registerFontFamily(family, catalog.revision);
  }));
  await document.fonts.ready;
}

export function defaultFontSelection(family: FontFamilyRecord, revision: string): FontSelection {
  const face = family.faces.find((item) => item.style === "normal" && item.weight === 400)
    ?? family.faces.find((item) => item.style === "normal") ?? family.faces[0];
  return { family: fontAlias(family, revision), weight: face.weight, style: face.style, axes: {} };
}
