export interface FontBlob {
  path: string;
  sha: string;
  size: number;
}

export interface FontFile extends FontBlob {
  weight: number;
  style: "normal" | "italic";
  tags: string[];
  postscript?: string;
}

export interface FontFamilyRecord {
  id: string;
  name: string;
  designer?: string;
  categories: string[];
  scripts: string[];
  languages: string[];
  license: string;
  notices: FontBlob[];
  axes: Array<{ tag: string; min: number; max: number }>;
  faces: FontFile[];
}

export interface FontCatalog {
  revision: string;
  metadataRecords: number;
  excluded: Array<{ directory: string; name: string; reason: string }>;
  families: FontFamilyRecord[];
}

export interface FontSelection {
  family: string;
  weight: number;
  style: "normal" | "italic";
  axes: Record<string, number>;
}

export const fontAlias = (family: FontFamilyRecord, revision: string) =>
  "br-gf-" + revision.slice(0, 12) + "-" + family.id;

export const fontAliasPattern = /br-gf-[a-f0-9]{12}-(?:ofl|apache|ufl)-[a-z0-9][a-z0-9-]*/g;

export const collectFontAliases = (...parts: Array<string | undefined>) =>
  [...new Set(parts.flatMap((part) => part?.match(fontAliasPattern) ?? []))];

export function faceWeight(family: FontFamilyRecord, file: FontFile) {
  const axis = family.axes.find((record) => record.tag === "wght" && file.tags.includes("wght"));
  return axis ? [axis.min, axis.max] as const : [file.weight, file.weight] as const;
}

export function fontVariation(axes: Record<string, number>) {
  return Object.entries(axes).filter(([tag, value]) => /^[a-zA-Z0-9]{4}$/.test(tag) && Number.isFinite(value))
    .map(([tag, value]) => '"' + tag + '" ' + value).join(", ");
}

export function fontFacesCss(family: FontFamilyRecord, alias: string, url: (file: FontFile) => string) {
  return family.faces.map((file) => {
    const [min, max] = faceWeight(family, file);
    const stretch = family.axes.find((record) => record.tag === "wdth" && file.tags.includes("wdth"));
    return '@font-face{font-family:"' + alias + '";src:url("' + url(file) + '");font-style:' + file.style +
      ";font-weight:" + (min === max ? String(min) : min + " " + max) +
      (stretch ? ";font-stretch:" + stretch.min + "% " + stretch.max + "%" : "") + ";font-display:block}";
  }).join("\n");
}

export function themeFontProperties(heading?: FontSelection, body?: FontSelection) {
  const rule = (selection: FontSelection | undefined, role: "heading" | "body") => {
    if (!selection?.family.match(/^br-gf-[a-f0-9]{12}-(?:ofl|apache|ufl)-[a-z0-9-]+$/)) return "";
    const weight = Number.isFinite(selection.weight) ? Math.max(1, Math.min(1000, selection.weight)) : 400;
    const variation = fontVariation(selection.axes ?? {});
    const selectors = role === "heading"
      ? '[style*="var(--font-heading"], h1:not([style*="font-family"]), h2:not([style*="font-family"]), h3:not([style*="font-family"])'
      : '[style*="var(--font-body"]';
    return selectors + "{font-weight:" + weight + " !important;font-style:" + (selection.style === "italic" ? "italic" : "normal") +
      " !important;" + (variation ? "font-variation-settings:" + variation + " !important;" : "") + "}";
  };
  return rule(heading, "heading") + "\n" + rule(body, "body");
}
