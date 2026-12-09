import type { GraphicVectorItem } from "./designLibraryCatalog";

type Entry = [id: string, shard: string, name: string, keywords: string, sources: Array<[string, string]>];
type Collection = { name: string; author: string; license: string; url: string };
type Payload = { sources: Record<string, Collection>; index: Entry[] };
type Shard = Record<string, [viewBox: string, body: string]>;
export type LibraryGraphic = Omit<GraphicVectorItem, "svgInner"> & {
  shard?: string;
  aliases?: Entry[4];
  svgInner?: string;
};

const folder = import.meta.env.BASE_URL + "design-library/";
let catalog: Promise<{ collections: Payload["sources"]; items: LibraryGraphic[] }> | undefined;
const shards = new Map<string, Promise<Shard>>();

async function getJson<T>(file: string): Promise<T> {
  const response = await fetch(folder + file);
  if (!response.ok) throw new Error("Could not load graphics library (" + response.status + ")");
  return response.json() as Promise<T>;
}

export function loadGraphicCatalog() {
  catalog ??= getJson<Payload>("index.json").then(({ sources, index }) => ({
    collections: sources,
    items: index.map(([id, shard, name, keywords, aliases]): LibraryGraphic => {
      const search = name + " " + keywords;
      const category = /\b(arrow|chevron|direction|caret)\b/.test(search) ? "arrows"
        : /\b(mail|chat|message|phone|comment)\b/.test(search) ? "communication"
        : /\b(code|computer|device|server|cloud|network)\b/.test(search) ? "technology"
        : /\b(chart|office|business|finance|document|briefcase)\b/.test(search) ? "business" : "decorative";
      return { id, shard, aliases, category, label: name.replace(/-/g, " "), keywords: search.split(/[\s-]+/), defaultColor: "#231f20" };
    }),
  })).catch((error) => { catalog = undefined; throw error; });
  return catalog;
}

export async function loadGraphic(item: LibraryGraphic, collection?: string): Promise<GraphicVectorItem> {
  if (item.svgInner !== undefined) return { ...item, svgInner: item.svgInner };
  const file = item.shard!;
  let request = shards.get(file);
  if (!request) {
    request = getJson<Shard>(file).catch((error) => { shards.delete(file); throw error; });
  }
  shards.delete(file);
  shards.set(file, request);
  if (shards.size > 24) {
    const oldest = shards.keys().next().value;
    if (oldest) shards.delete(oldest);
  }
  const [viewBox, svgInner] = (await request)[item.id];
  const source = item.aliases?.find(([id]) => id === collection) ?? item.aliases?.[0];
  const info = source && (await loadGraphicCatalog()).collections[source[0]];
  return {
    ...item, svgInner, viewBox,
    provenance: source && info ? { sourceId: source.join(":"), author: info.author, license: info.license, licenseUrl: info.url } : undefined,
  };
}

export function indexGraphicSearch(items: LibraryGraphic[]) {
  const words = new Map<string, Set<number>>();
  items.forEach((item, i) => {
    for (const token of new Set([item.id, ...item.label.split(/\s+/), ...item.keywords])) {
      if (!token) continue;
      const key = token.toLowerCase();
      const set = words.get(key) ?? new Set<number>();
      set.add(i);
      words.set(key, set);
    }
  });
  return (query: string): LibraryGraphic[] => {
    const terms = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
    if (!terms.length) return items;
    const candidates = terms.map((term) => {
      if (words.has(term)) return words.get(term)!;
      const hits = new Set<number>();
      for (const [token, ids] of words) if (token.startsWith(term)) ids.forEach((id) => hits.add(id));
      return hits;
    }).sort((a, b) => a.size - b.size);
    return [...candidates[0]].filter((id) => candidates.every((set) => set.has(id))).sort((a, b) => a - b).map((id) => items[id]);
  };
}
