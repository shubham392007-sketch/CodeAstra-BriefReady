import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Star, X } from "lucide-react";
import { faceWeight, fontAlias, type FontCatalog, type FontFamilyRecord, type FontSelection } from "@/lib/fontCatalogTypes";
import { defaultFontSelection, fontAssetUrl, getFontCatalog, loadSelectedFont, registerFontFamily } from "@/lib/runtimeFonts";

const styles = "h-8 min-w-0 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs text-ink transition-colors hover:border-ink/45 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-jamun";
const sampleByScript: Record<string, string> = {
  devanagari: "योजना और प्रगति", arabic: "الخط والتصميم", bengali: "পরিকল্পনা ও অগ্রগতি", tamil: "திட்டம் மற்றும் முன்னேற்றம்",
  "chinese-simplified": "字体预览", japanese: "書体のプレビュー", korean: "글꼴 미리보기", hebrew: "תצוגת גופן",
};

function readList(key: string) {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? data.filter((item): item is string => typeof item === "string").slice(0, 100) : [];
  } catch { return []; }
}

const previewFaces = new Map<string, { face: FontFace; ready: Promise<FontFace> }>();
let previewSequence = 0;

function FontPreview({ family, revision, script }: { family: FontFamilyRecord; revision: string; script: string }) {
  const [name, setName] = useState("");
  const element = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    // Small delay avoids fetching faces as rows fly past during scrolling.
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const file = family.faces.find((item) => item.style === "normal" && item.weight === 400) ?? family.faces[0];
      const key = file.sha;
      let entry = previewFaces.get(key);
      if (!entry) {
        const face = new FontFace("br-font-preview-" + ++previewSequence, 'url("' + fontAssetUrl(revision, key) + '")');
        const ready = face.load().then((loaded) => { if (previewFaces.has(key)) document.fonts.add(loaded); return loaded; })
          .catch((error) => { previewFaces.delete(key); throw error; });
        entry = { face, ready };
      }
      previewFaces.delete(key);
      previewFaces.set(key, entry);
      if (previewFaces.size > 32) {
        const first = previewFaces.keys().next().value;
        if (first) {
          document.fonts.delete(previewFaces.get(first)!.face);
          previewFaces.delete(first);
        }
      }
      void entry.ready.then((face) => { if (!cancelled) setName(face.family); }).catch(() => {});
    }, 120);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [family, revision, visible]);
  const sample = sampleByScript[script] || (!family.scripts.includes("latin") && sampleByScript[family.scripts.find((s) => sampleByScript[s]) || ""]) || "Aa — BriefReady";
  return <span ref={element} className="ml-auto max-w-[45%] truncate text-right text-sm" style={{ fontFamily: name || undefined }}>{sample}</span>;
}

export function FontPicker({ label, family, selection, local = [], disabled, onOpen, onChange }: {
  label: string; family: string; selection?: FontSelection;
  local?: Array<{ label: string; value: string }>; disabled?: boolean;
  onOpen?: () => void; onChange: (family: string, selection?: FontSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<FontCatalog>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [script, setScript] = useState("");
  const [shelf, setShelf] = useState("all");
  const [favourites, setFavourites] = useState(() => readList("br-font-favourites"));
  const [recent, setRecent] = useState(() => readList("br-font-recent"));
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState<FontSelection>();
  const [chosen, setChosen] = useState<FontFamilyRecord>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const current = family.startsWith("br-gf-") ? family : "";
  const [displayName, setDisplayName] = useState("");
  useEffect(() => {
    if (!open && !current) return;
    let live = true;
    void getFontCatalog().then(async (latest) => {
      if (live) setCatalog(latest);
      if (!current) return;
      const version = current.slice(6, 18);
      const record = latest.revision.startsWith(version) ? latest : await getFontCatalog(version);
      if (live) setDisplayName(record.families.find((f) => fontAlias(f, record.revision) === current)?.name || current);
    }).catch((reason: Error) => { if (live) setError(reason.message); });
    return () => { live = false; };
  }, [open, current]);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
    setOffset(0);
  }, [query, category, script, shelf]);
  const index = useMemo(() => (catalog?.families ?? []).map((entry) =>
    ({ entry, terms: (entry.name + " " + (entry.designer ?? "") + " " + entry.scripts.join(" ")).toLowerCase() })), [catalog]);
  const rows = useMemo(() => index.filter(({ entry, terms }) =>
    (!category || entry.categories.includes(category)) && (!script || entry.scripts.includes(script)) &&
    (shelf === "all" || (shelf === "favourites" ? favourites : recent).includes(entry.id)) &&
    query.toLowerCase().trim().split(/\s+/).every((token) => terms.includes(token))), [index, category, script, query, shelf, favourites, recent]);
  const categories = useMemo(() => [...new Set(index.flatMap(({ entry }) => entry.categories))].sort(), [index]);
  const scripts = useMemo(() => [...new Set(index.flatMap(({ entry }) => entry.scripts))].filter((s) => s !== "menu").sort(), [index]);
  const start = Math.max(0, Math.floor(offset / 42) - 2);
  const setPrefs = (key: string, values: string[]) => { try { localStorage.setItem(key, JSON.stringify(values)); } catch { /* preference storage unavailable */ } };
  const select = (entry: FontFamilyRecord) => {
    if (!catalog) return;
    const alias = fontAlias(entry, catalog.revision);
    setChosen(entry);
    setDraft(selection?.family === alias ? selection : defaultFontSelection(entry, catalog.revision));
    setError("");
  };
  const apply = async () => {
    if (!chosen || !draft || !catalog) return;
    setLoading(true);
    setError("");
    try {
      registerFontFamily(chosen, catalog.revision);
      await loadSelectedFont(draft, sampleByScript[script] || "BriefReady");
      setRecent((prev) => {
        const next = [chosen.id, ...prev.filter((id) => id !== chosen.id)].slice(0, 25);
        setPrefs("br-font-recent", next); return next;
      });
      onChange(draft.family, draft);
      setOpen(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load font."); }
    finally { setLoading(false); }
  };
  const faces = chosen?.faces.filter((face) => face.style === draft?.style) ?? [];
  const ranges = chosen ? faces.map((face) => faceWeight(chosen, face)) : [];
  const variableWeight = ranges.find(([min, max]) => min !== max);
  const pickStyle = (style: FontSelection["style"]) => {
    if (!chosen || !draft) return;
    const matching = chosen.faces.filter((face) => face.style === style);
    const weights = matching.map((face) => faceWeight(chosen, face));
    const weight = weights.some(([min, max]) => draft.weight >= min && draft.weight <= max) ? draft.weight : matching[0]?.weight || 400;
    const tags = new Set(matching.flatMap((face) => face.tags));
    setDraft({ ...draft, style, weight, axes: Object.fromEntries(Object.entries(draft.axes).filter(([tag]) => tags.has(tag))) });
  };
  return <>
    <button type="button" aria-label={label} disabled={disabled} title={label} className={styles + " inline-flex max-w-full items-center gap-1"}
      onMouseDown={onOpen ? (event) => { event.preventDefault(); } : undefined}
      onClick={() => { onOpen?.(); setOpen(true); setChosen(undefined); setError(""); }}>
      <span className="truncate">{current ? displayName || current : local.find((option) => option.value === family)?.label || family || "Template default"}</span><ChevronDown size={12} />
    </button>
    {open && createPortal(<div className="fixed inset-0 z-[120] flex items-center justify-center bg-ink/45 p-4"
      onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") setOpen(false); }}>
      <div className="w-full max-w-xl rounded-xl border-2 border-ink bg-cream p-4 shadow-card" role="dialog" aria-modal="true" aria-label={label + " catalog"}>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl uppercase">{label}</h2>
          <button type="button" aria-label="Close font catalog" onClick={() => setOpen(false)}><X size={18} /></button></div>
        <input autoFocus aria-label="Search fonts" className={styles + " mb-2 w-full"} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search families or scripts" />
        <div className="mb-2 grid grid-cols-3 gap-2">
          <select className={styles} aria-label="Font category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}
          </select>
          <select className={styles} aria-label="Font script" value={script} onChange={(event) => setScript(event.target.value)}>
            <option value="">All scripts</option>{scripts.map((value) => <option key={value}>{value}</option>)}
          </select>
          <select className={styles} aria-label="Font collection" value={shelf} onChange={(event) => setShelf(event.target.value)}>
            <option value="all">All fonts</option><option value="favourites">Favourites</option><option value="recent">Recent</option>
          </select>
        </div>
        {local.length > 0 && <select className={styles + " mb-2 w-full"} aria-label="Template fonts" value="__placeholder__"
          onChange={(event) => { onChange(event.target.value); setOpen(false); }}>
          <option value="__placeholder__" disabled>Template and local fonts</option>
          {local.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>}
        <div ref={viewport} data-testid="font-results" className="h-56 overflow-auto rounded-md border border-ink/20 bg-cream-2/35"
          onScroll={(event) => setOffset(event.currentTarget.scrollTop)}>
          <div className="relative" style={{ height: rows.length * 42 }}>
            {rows.slice(start, start + 11).map(({ entry }, i) => <div key={entry.id} className="absolute inset-x-0 flex h-[42px] items-center border-b border-ink/10" style={{ top: (start + i) * 42 }}>
              <button type="button" aria-pressed={chosen?.id === entry.id} onClick={() => select(entry)}
                className={"flex h-full min-w-0 flex-1 items-center gap-2 px-2 text-xs hover:bg-haldi/25 " + (chosen?.id === entry.id ? "bg-haldi/35" : "")}>
                <span className="truncate">{entry.name}</span><FontPreview family={entry} revision={catalog!.revision} script={script} />
              </button>
              <button type="button" title="Favourite font" aria-label={"Favourite " + entry.name} className="px-2"
                onClick={() => setFavourites((values) => {
                  const next = values.includes(entry.id) ? values.filter((id) => id !== entry.id) : [...values, entry.id].slice(-100);
                  setPrefs("br-font-favourites", next); return next;
                })}><Star size={14} fill={favourites.includes(entry.id) ? "#F2DF3F" : "none"} /></button>
            </div>)}
          </div>
          {catalog && rows.length === 0 && <p className="p-2 text-xs">No matching families.</p>}
          {!catalog && !error && <p className="p-2 text-xs">Loading font catalog…</p>}
        </div>
        {draft && chosen && <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label>Style <select className={styles} aria-label="Font style" value={draft.style}
              onChange={(event) => pickStyle(event.target.value as FontSelection["style"])}>
              {[...new Set(chosen.faces.map((face) => face.style))].map((style) => <option key={style}>{style}</option>)}
            </select></label>
            <label>Weight {variableWeight ? <input type="number" className={styles} aria-label="Font weight" min={variableWeight[0]} max={variableWeight[1]} value={draft.weight}
              onChange={(event) => setDraft({ ...draft, weight: Math.max(variableWeight[0], Math.min(variableWeight[1], Number(event.target.value))) })} /> :
              <select className={styles} aria-label="Font weight" value={draft.weight} onChange={(event) => setDraft({ ...draft, weight: Number(event.target.value) })}>
                {[...new Set(faces.map((face) => face.weight))].sort((a, b) => a - b).map((value) => <option key={value}>{value}</option>)}
              </select>}</label>
            {chosen.notices[0] && <a className="ml-auto underline" href={fontAssetUrl(catalog!.revision, chosen.notices[0].sha)} target="_blank" rel="noreferrer">{chosen.license}</a>}
          </div>
          <div className="flex max-h-20 flex-wrap gap-2 overflow-auto">
            {chosen.axes.filter((axis) => axis.tag !== "wght" && faces.some((face) => face.tags.includes(axis.tag))).map((axis) => <label key={axis.tag} className="text-xs">{axis.tag} <input type="number" step="any"
              className={styles + " w-20"} aria-label={"Font axis " + axis.tag} min={axis.min} max={axis.max} placeholder="Default" value={draft.axes[axis.tag] ?? ""}
              onChange={(event) => {
                const axes = { ...draft.axes };
                if (event.target.value === "") delete axes[axis.tag];
                else axes[axis.tag] = Math.max(axis.min, Math.min(axis.max, Number(event.target.value)));
                setDraft({ ...draft, axes });
              }} /></label>)}
          </div>
        </div>}
        {error && <p role="alert" className="mt-2 text-xs text-kesari">{error}</p>}
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-ink/65">{catalog ? rows.length.toLocaleString() + " families" : ""}</span>
          <button type="button" disabled={!draft || loading} onClick={() => void apply()} className="br-btn br-btn-haldi h-8 px-4 text-xs disabled:opacity-45">{loading ? "Loading font…" : "Apply font"}</button>
        </div>
      </div>
    </div>, document.body)}
  </>;
}
