import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { GRAPHIC_VECTORS, type GraphicVectorItem } from "./designLibraryCatalog";
import { indexGraphicSearch, loadGraphic, loadGraphicCatalog, type LibraryGraphic } from "./iconifyLibrary";

type CatalogItem = { id: string; label: string };
type Shelf = "all" | "favourites" | "recent";

function readShelf(key: string): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(values) ? values.filter((value): value is string => typeof value === "string").slice(0, 500) : [];
  } catch {
    return [];
  }
}

export function DesignCatalogGrid<T extends CatalogItem>({
  items, id, columns, preview, insert, resetKey,
}: {
  items: T[]; id: string; columns: number; preview: (item: T) => ReactNode;
  insert: (item: T) => void; resetKey: string;
}) {
  const [shelf, setShelf] = useState<Shelf>("all");
  const favKey = "briefready:" + id + ":favourites";
  const recentKey = "briefready:" + id + ":recent";
  const [favourites, setFavourites] = useState(() => readShelf(favKey));
  const [recent, setRecent] = useState(() => readShelf(recentKey));
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(500);
  const viewport = useRef<HTMLDivElement>(null);
  const favouriteIds = useMemo(() => new Set(favourites), [favourites]);
  const shown = useMemo(() => {
    if (shelf === "all") return items;
    if (shelf === "favourites") return items.filter((item) => favouriteIds.has(item.id));
    const byId = new Map(items.map((item) => [item.id, item]));
    return recent.flatMap((key) => byId.has(key) ? [byId.get(key)!] : []);
  }, [items, shelf, favouriteIds, recent]);
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setHeight(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
    setScrollTop(0);
  }, [resetKey, shelf]);
  const rowHeight = columns === 3 ? 80 : 98;
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const last = Math.min(Math.ceil(shown.length / columns), Math.ceil((scrollTop + height) / rowHeight) + 2);
  const current = shown.slice(first * columns, last * columns);

  return <div className="flex h-full min-h-0 flex-col gap-2">
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      {(["all", "favourites", "recent"] as const).map((option) =>
        <button key={option} type="button" aria-pressed={option === shelf}
          onClick={() => setShelf(option)}
          className={"rounded-md border border-ink/20 px-1.5 py-1 capitalize " + (option === shelf ? "bg-haldi" : "bg-cream-2")}>
          {option}
        </button>)}
      <span className="ml-auto shrink-0 tabular-nums text-ink/65" aria-live="polite">{shown.length.toLocaleString()}</span>
    </div>
    <div ref={viewport} className="min-h-0 flex-1 overflow-auto" data-testid={id + "-viewport"}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
      {shown.length === 0 && <p className="px-1 py-3 text-xs text-ink/65">No matching {id}.</p>}
      <div style={{ height: Math.ceil(shown.length / columns) * rowHeight, position: "relative" }}>
        <div className="absolute inset-x-0 grid gap-x-2" style={{
          top: first * rowHeight, gridTemplateColumns: "repeat(" + columns + ",minmax(0,1fr))", gridAutoRows: rowHeight,
        }}>
          {current.map((item) => <div key={item.id} className="relative mb-2 min-w-0">
            <button type="button" title={item.label} data-testid={(id === "graphics" ? "graphic-" : "element-") + item.id}
              className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border border-ink/20 bg-cream-2 p-1 text-ink hover:border-ink hover:bg-haldi/25"
              onClick={() => {
                insert(item);
                setRecent((values) => {
                  const next = [item.id, ...values.filter((key) => key !== item.id)].slice(0, 40);
                  localStorage.setItem(recentKey, JSON.stringify(next));
                  return next;
                });
              }}>
              {preview(item)}
              <span className="w-full truncate text-center text-[10px] font-medium">{item.label}</span>
            </button>
            <button type="button" aria-label={"Favourite " + item.label} aria-pressed={favouriteIds.has(item.id)}
              className="absolute right-0.5 top-0.5 rounded border border-ink/10 bg-cream p-0.5"
              onClick={() => setFavourites((values) => {
                const next = values.includes(item.id) ? values.filter((key) => key !== item.id) : [...values, item.id].slice(-500);
                localStorage.setItem(favKey, JSON.stringify(next));
                return next;
              })}>
              <Star size={11} fill={favouriteIds.has(item.id) ? "#F2DF3F" : "none"} />
            </button>
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

function GraphicThumb({ item }: { item: LibraryGraphic }) {
  const [graphic, setGraphic] = useState<GraphicVectorItem | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadGraphic(item).then((result) => { if (!cancelled) setGraphic(result); }).catch(() => {});
    return () => { cancelled = true; };
  }, [item]);
  if (!graphic || graphic.id !== item.id) return <div className="h-7 w-7 animate-pulse rounded bg-ink/10" />;
  return <svg aria-hidden="true" width={28} height={28} fill="currentColor" viewBox={graphic.viewBox ?? "0 0 24 24"}
    dangerouslySetInnerHTML={{ __html: graphic.svgInner }} />;
}

export function GraphicsCatalog({ query, category, onInsert }: {
  query: string; category: GraphicVectorItem["category"] | "all"; onInsert: (graphic: GraphicVectorItem) => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadGraphicCatalog>>>();
  const [collection, setCollection] = useState("all");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    loadGraphicCatalog().then((result) => { if (!cancelled) setData(result); })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);
  const search = useMemo(() => indexGraphicSearch([...GRAPHIC_VECTORS, ...(data?.items ?? [])]), [data]);
  const items = useMemo(() => search(query).filter((item) =>
    (category === "all" || item.category === category) &&
    (collection === "all" || (collection === "builtin" ? !item.shard : item.aliases?.some(([id]) => id === collection)))),
  [search, query, category, collection]);
  const attribution = data?.collections[collection];
  return <div className="flex h-full min-h-0 flex-col gap-2">
    <select aria-label="Graphics collection" value={collection} onChange={(event) => setCollection(event.target.value)}
      className="h-8 rounded border border-ink/25 bg-cream-2 px-2 text-xs">
      <option value="all">All collections</option>
      <option value="builtin">BriefReady</option>
      {Object.entries(data?.collections ?? {}).map(([id, info]) => <option key={id} value={id}>{info.name}</option>)}
    </select>
    {attribution && <a href={import.meta.env.BASE_URL + "design-library/" + collection + "-LICENSE.txt"}
      target="_blank" rel="noreferrer" className="text-[10px] text-ink/65 underline">{attribution.author} · {attribution.license}</a>}
    {error && <p role="alert" className="text-xs text-ink">{error}</p>}
    {!data && !error && <p className="text-xs text-ink/65">Loading open-source collections…</p>}
    <div className="min-h-0 flex-1">
      <DesignCatalogGrid items={items} id="graphics" columns={3} resetKey={query + category + collection}
        preview={(item) => <GraphicThumb item={item} />}
        insert={(item) => { void loadGraphic(item, collection).then(onInsert).catch((reason: Error) => setError(reason.message)); }} />
    </div>
  </div>;
}
