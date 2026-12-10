import { DesignCatalogGrid, GraphicsCatalog } from "./DesignCatalogGrid";
import React, {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  FilePlus2,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
} from "lucide-react";
import {
  DESIGN_ELEMENTS,
  TEXT_PRESETS,
  type DesignElementTemplate,
  type ElementCategoryId,
  type GraphicVectorItem,
  type TextPresetItem,
} from "./designLibraryCatalog";
import { cn } from "@/lib/utils";

export type SidebarTabId =
  | "pages"
  | "text"
  | "elements"
  | "graphics"
  | "uploads"
  | "layers";

export interface SidebarPageItem {
  pageId: string;
  pageName: string;
  widthPx: number;
  heightPx: number;
  previewText: string;
  previewHtml: string;
  overflowCount: number;
}

export interface SidebarLayerItem {
  instanceId: string;
  label: string;
  kind: string;
  origin: "template" | "user";
  locked: boolean;
  zIndex: number;
  groupId?: string | null;
}

export interface UploadedAssetItem {
  assetId: string;
  name: string;
  dataUri: string;
}

interface CanvaLeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: SidebarTabId;
  onChangeTab: (tab: SidebarTabId) => void;
  pages: SidebarPageItem[];
  themeCss?: string;
  activePageIndex: number;
  onSelectPage: (idx: number) => void;
  onAddPage: (kind: "blank" | "content" | "two-column" | "section-header") => void;
  onDuplicatePage: (idx: number) => void;
  onDeletePage: (idx: number) => void;
  onMovePage: (idx: number, dir: -1 | 1) => void;
  onInsertTextPreset: (preset: TextPresetItem) => void;
  onInsertElement: (el: DesignElementTemplate) => void;
  onInsertGraphic: (gfx: GraphicVectorItem) => void;
  uploadedAssets: UploadedAssetItem[];
  uploadingAsset: boolean;
  uploadError?: string | null;
  onUploadFile: (file: File) => void;
  onInsertUploadedAsset: (assetId: string, name: string) => void;
  layers: SidebarLayerItem[];
  selectedIds: string[];
  onSelectLayer: (instanceId: string, additive: boolean) => void;
  onToggleLayerLock: (instanceId: string) => void;
  onMoveLayerZ: (instanceId: string, dir: "up" | "down") => void;
}

const TABS: Array<{
  id: SidebarTabId;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  searchable: boolean;
}> = [
  { id: "pages", label: "Pages", icon: FilePlus2, searchable: true },
  { id: "text", label: "Text", icon: Type, searchable: true },
  { id: "elements", label: "Elements", icon: Shapes, searchable: true },
  { id: "graphics", label: "Graphics", icon: Sparkles, searchable: true },
  { id: "uploads", label: "Uploads", icon: ImagePlus, searchable: true },
  { id: "layers", label: "Layers", icon: Layers, searchable: true },
];

const ELEMENT_CATEGORIES: Array<{ id: ElementCategoryId | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "shapes", label: "Shapes" },
  { id: "lines", label: "Lines" },
  { id: "accents", label: "Accents" },
  { id: "components", label: "Blocks" },
  { id: "frames", label: "Frames" },
  { id: "borders", label: "Borders" },
  { id: "connectors", label: "Connectors" },
  { id: "backgrounds", label: "Backgrounds" },
  { id: "illustrations", label: "Illustrations" },
  { id: "diagrams", label: "Diagrams" },
  { id: "charts", label: "Charts" },
  { id: "infographics", label: "Infographics" },
  { id: "typography", label: "Typography" },
];

const GRAPHIC_CATEGORIES: Array<{
  id: GraphicVectorItem["category"] | "all";
  label: string;
}> = [
  { id: "all", label: "All" },
  { id: "business", label: "Business" },
  { id: "arrows", label: "Arrows" },
  { id: "communication", label: "Comms" },
  { id: "technology", label: "Tech" },
  { id: "decorative", label: "Decor" },
];

/* Shared item styling: one hover + selection treatment for every panel. */
const ITEM_BASE =
  "rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jamun";
const ITEM_IDLE = "border-ink/20 bg-cream-2/60 hover:border-ink/50 hover:bg-haldi/20";
const ITEM_SELECTED = "border-ink bg-haldi/30 ";
const ICON_BTN =
  "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink/70 transition-colors hover:bg-ink/10 hover:text-ink disabled:opacity-35 disabled:pointer-events-none";

/** Loading / empty / error block shared by every panel. */
const PanelState: React.FC<{
  kind: "loading" | "empty" | "error";
  title: string;
  hint?: string;
}> = ({ kind, title, hint }) => (
  <div
    role={kind === "error" ? "alert" : "status"}
    data-testid={`panel-state-${kind}`}
    className={cn(
      "flex flex-col items-center gap-1 rounded-md border px-3 py-5 text-center",
      kind === "error"
        ? "border-kesari/50 bg-[#FFD9C2]/50"
        : "border-dashed border-ink/25 bg-cream-2/40"
    )}
  >
    {kind === "loading" && <Loader2 size={16} className="animate-spin text-ink/60" />}
    {kind === "error" && <AlertTriangle size={16} className="text-kesari" />}
    <p className="font-ui text-xs font-semibold text-ink">{title}</p>
    {hint && <p className="font-ui text-[11px] text-ink/60">{hint}</p>}
  </div>
);

/** Live HTML/CSS page thumbnail, rendered in its own shadow root and only when near the viewport. */
const PageThumb = memo(function PageThumb({
  html,
  css,
  widthPx,
  heightPx,
  width,
}: {
  html: string;
  css: string;
  widthPx: number;
  heightPx: number;
  width: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<ShadowRoot | null>(null);
  const [visible, setVisible] = useState(false);
  const scale = width / Math.max(200, widthPx || 595);
  const height = Math.round((heightPx || 842) * scale);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !visible) return;
    if (!shadowRef.current) shadowRef.current = el.attachShadow({ mode: "open" });
    shadowRef.current.innerHTML = `<style>:host{display:block}${css}</style><div class="edit-pages-root" style="display:block;padding:0;gap:0;zoom:1;pointer-events:none"><div style="width:${widthPx}px;height:${heightPx}px;transform:scale(${scale});transform-origin:top left;">${html}</div></div>`;
  }, [visible, html, css, widthPx, heightPx, scale]);

  return (
    <div
      data-testid="page-thumb-live"
      className="relative shrink-0 overflow-hidden rounded-sm border border-ink/25 bg-white pointer-events-none"
      style={{ width, height }}
    >
      <div ref={hostRef} style={{ width, height }} />
    </div>
  );
});

/** Scaled preview for catalog elements/text presets using their real markup. */
const MarkupPreview: React.FC<{
  html: string;
  width: number;
  height: number;
  boxW: number;
  boxH: number;
  background?: string;
}> = ({ html, width, height, boxW, boxH, background }) => {
  const s = Math.min(boxW / Math.max(1, width), boxH / Math.max(1, height), 1);
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-sm pointer-events-none",
        background ? "bg-white" : "bg-transparent"
      )}
      style={{ width: boxW, height: boxH }}
      aria-hidden
    >
      <div
        style={{
          width,
          height,
          transform: `scale(${s})`,
          transformOrigin: "top left",
          background,
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
};

const ElementPreview: React.FC<{ el: DesignElementTemplate }> = ({ el }) => {
  if (el.thumbnail) {
    return <img alt="" className="h-12 w-full object-contain"
      src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(el.thumbnail)} />;
  }
  if (el.html) {
    return (
      <MarkupPreview
        html={el.html}
        width={el.width}
        height={el.height}
        boxW={92}
        boxH={44}
        background={el.styleProps?.backgroundColor}
      />
    );
  }
  const sp = el.shapeProps;
  if (el.category === "lines") {
    const style =
      sp?.kind === "dashed-line"
        ? "dashed"
        : sp?.kind === "dotted-line"
        ? "dotted"
        : sp?.kind === "double-line"
        ? "double"
        : "solid";
    return (
      <div className="flex h-11 w-[92px] items-center justify-center" aria-hidden>
        <div
          className="w-16"
          style={{
            borderTop: `${Math.max(2, Math.min(5, sp?.strokeWidth ?? 2))}px ${style} ${
              sp?.strokeColor && sp.strokeColor !== "transparent" ? sp.strokeColor : "#231F20"
            }`,
          }}
        />
      </div>
    );
  }
  const stroke =
    sp?.strokeColor && sp.strokeColor !== "transparent" ? sp.strokeColor : "#231F20";
  return (
    <div className="flex h-11 w-[92px] items-center justify-center" aria-hidden>
      <div
        className="h-8 w-12 border-2"
        style={{
          borderColor: stroke,
          backgroundColor: sp?.fillColor || "transparent",
          borderRadius:
            sp?.kind === "circle" || sp?.kind === "ellipse"
              ? "9999px"
              : sp?.kind === "rounded-rect"
              ? "8px"
              : "2px",
        }}
      />
    </div>
  );
};

const Chip: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "h-6 rounded-full border px-2.5 font-ui text-[11px] font-medium transition-colors",
      active
        ? "border-ink bg-ink text-cream"
        : "border-ink/20 bg-cream-2/60 text-ink/75 hover:border-ink/50 hover:text-ink"
    )}
  >
    {children}
  </button>
);

export const CanvaLeftSidebar: React.FC<CanvaLeftSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  pages,
  themeCss = "",
  activePageIndex,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onMovePage,
  onInsertTextPreset,
  onInsertElement,
  onInsertGraphic,
  uploadedAssets,
  uploadingAsset,
  uploadError,
  onUploadFile,
  onInsertUploadedAsset,
  layers,
  selectedIds,
  onSelectLayer,
  onToggleLayerLock,
  onMoveLayerZ,
}) => {
  const [queries, setQueries] = useState<Record<SidebarTabId, string>>({
    pages: "",
    text: "",
    elements: "",
    graphics: "",
    uploads: "",
    layers: "",
  });
  const query = queries[activeTab];
  const q = query.trim().toLowerCase();
  const setQuery = (v: string) => setQueries((s) => ({ ...s, [activeTab]: v }));
  const [elemCategory, setElemCategory] = useState<ElementCategoryId | "all">("all");
  const [gfxCategory, setGfxCategory] = useState<GraphicVectorItem["category"] | "all">("all");
  const [addPageKind, setAddPageKind] = useState<
    "blank" | "content" | "two-column" | "section-header"
  >("content");

  const filteredPages = useMemo(
    () =>
      pages
        .map((p, idx) => ({ p, idx }))
        .filter(({ p, idx }) => !q || p.pageName.toLowerCase().includes(q) || String(idx + 1) === q),
    [pages, q]
  );
  const filteredText = useMemo(
    () =>
      TEXT_PRESETS.filter(
        (t) => !q || t.label.toLowerCase().includes(q) || t.previewText.toLowerCase().includes(q)
      ),
    [q]
  );
  const filteredElements = useMemo(
    () =>
      DESIGN_ELEMENTS.filter((el) => {
        if (elemCategory !== "all" && el.category !== elemCategory) return false;
        return !q || el.label.toLowerCase().includes(q) || el.keywords.some((k) => k.includes(q));
      }),
    [elemCategory, q]
  );
  const filteredUploads = useMemo(
    () => uploadedAssets.filter((a) => !q || a.name.toLowerCase().includes(q)),
    [uploadedAssets, q]
  );
  const filteredLayers = useMemo(
    () => layers.filter((l) => !q || l.label.toLowerCase().includes(q) || l.kind.toLowerCase().includes(q)),
    [layers, q]
  );

  const activeMeta = TABS.find((t) => t.id === activeTab)!;
  const count =
    activeTab === "pages"
      ? pages.length
      : activeTab === "text"
      ? TEXT_PRESETS.length
      : activeTab === "elements"
      ? filteredElements.length
      : activeTab === "graphics"
      ? ""
      : activeTab === "uploads"
      ? uploadedAssets.length
      : layers.length;

  return (
    <div
      data-testid="canva-left-sidebar"
      className="flex shrink-0 min-h-0 select-none border-r border-ink/20 bg-cream"
    >
      {/* Tool rail (56px) */}
      <div className="flex w-[52px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-ink/15 bg-cream-2/65 py-2">
        <button
          type="button"
          data-testid="editor-library-toggle"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand library panel" : "Collapse library panel"}
          aria-label={collapsed ? "Expand library panel" : "Collapse library panel"}
          aria-expanded={!collapsed}
          className="mb-1 flex h-8 w-8 items-center justify-center rounded-md text-ink/70 hover:bg-ink/10 hover:text-ink"
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = !collapsed && activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`sidebar-tab-${t.id}`}
              aria-pressed={active}
              onClick={() => {
                onChangeTab(t.id);
                if (collapsed) onToggleCollapse();
              }}
              className={cn(
                "flex w-[45px] flex-col items-center gap-0.5 rounded-md py-1.5 font-ui text-[10px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jamun",
                active
                  ? "bg-haldi/65 text-ink"
                  : "text-ink/70 hover:bg-ink/10 hover:text-ink"
              )}
            >
              <Icon size={16} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Drawer */}
      {!collapsed && (
        <section
          data-testid={`editor-panel-${activeTab}`}
          aria-label={`${activeMeta.label} panel`}
          className="editor-library-drawer flex min-h-0 min-w-0 flex-col overflow-hidden"
        >
          {/* Header: 40px */}
          <header className="editor-panel-header">
            <h2 className="font-ui text-sm font-semibold text-ink">{activeMeta.label}</h2>
            <span className="font-mono text-[11px] text-ink/55">
              {activeTab === "pages" ? `${activePageIndex + 1}/${count}` : count}
            </span>
          </header>

          {/* Search + category controls */}
          <div className="shrink-0 space-y-2 border-b border-ink/10 px-3 py-2">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink/45"
              />
              <input
                type="search"
                data-testid="panel-search"
                aria-label={`Search ${activeMeta.label.toLowerCase()}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${activeMeta.label.toLowerCase()}`}
                className="h-8 w-full rounded-md border border-ink/20 bg-cream-2/60 pl-8 pr-2 font-ui text-xs text-ink placeholder:text-ink/45 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-jamun"
              />
            </div>
            {activeTab === "elements" && (
              <select aria-label="Element category" value={elemCategory}
                onChange={(event) => setElemCategory(event.target.value as ElementCategoryId | "all")}
                className="h-8 w-full rounded border border-ink/20 bg-cream-2 px-2 text-xs">
                {ELEMENT_CATEGORIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            )}
            {activeTab === "graphics" && (
              <div className="flex flex-wrap gap-1">
                {GRAPHIC_CATEGORIES.map((c) => (
                  <Chip key={c.id} active={gfxCategory === c.id} onClick={() => setGfxCategory(c.id)}>
                    {c.label}
                  </Chip>
                ))}
              </div>
            )}
            {activeTab === "pages" && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="New page type"
                  value={addPageKind}
                  onChange={(e) => setAddPageKind(e.target.value as typeof addPageKind)}
                  className="h-8 min-w-0 flex-1 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs text-ink focus:border-ink focus:outline-none"
                >
                  <option value="content">Content</option>
                  <option value="blank">Blank</option>
                  <option value="two-column">Two columns</option>
                  <option value="section-header">Section</option>
                </select>
                <button
                  type="button"
                  data-testid="sidebar-add-page-btn"
                  onClick={() => onAddPage(addPageKind)}
                  className="br-btn br-btn-haldi h-8 shrink-0 px-2.5 text-xs"
                >
                  <Plus size={14} /> Add
                </button>
              </div>
            )}
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-3">
            {activeTab === "pages" &&
              (pages.length === 0 ? (
                <PanelState kind="loading" title="Rendering pages" hint="Thumbnails appear once the document finishes rendering." />
              ) : filteredPages.length === 0 ? (
                <PanelState kind="empty" title="No matching pages" hint="Try a page number or title." />
              ) : (
                filteredPages.map(({ p, idx }) => {
                  const isCurrent = idx === activePageIndex;
                  return (
                    <div
                      key={p.pageId}
                      role="button"
                      tabIndex={0}
                      data-testid={`sidebar-page-${idx}`}
                      aria-current={isCurrent ? "page" : undefined}
                      onClick={() => onSelectPage(idx)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectPage(idx);
                        }
                      }}
                      className={cn(
                        ITEM_BASE,
                        "group relative flex cursor-pointer items-start gap-1.5 overflow-hidden p-2",
                        isCurrent ? ITEM_SELECTED : ITEM_IDLE
                      )}
                    >
                      <PageThumb
                        html={p.previewHtml}
                        css={themeCss}
                        widthPx={p.widthPx}
                        heightPx={p.heightPx}
                        width={64}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[11px] font-bold text-ink">{idx + 1}</span>
                          {p.overflowCount > 0 && (
                            <span
                              title={`${p.overflowCount} overflow alert${p.overflowCount > 1 ? "s" : ""}`}
                              className="inline-flex items-center gap-0.5 rounded-full bg-[#FFD9C2] px-1.5 text-[10px] font-semibold text-ink"
                            >
                              <AlertTriangle size={10} className="text-kesari" />
                              {p.overflowCount}
                            </span>
                          )}
                        </div>
                        <span title={p.pageName} className="line-clamp-2 font-ui text-[11px] font-medium leading-tight text-ink">
                          {p.pageName}
                        </span>
                        <div
                          className="mt-auto flex flex-wrap items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button type="button" aria-label="Move page up" title="Move page up" disabled={idx === 0} onClick={() => onMovePage(idx, -1)} className={ICON_BTN}><ArrowUp size={12} /></button>
                          <button type="button" aria-label="Move page down" title="Move page down" disabled={idx === pages.length - 1} onClick={() => onMovePage(idx, 1)} className={ICON_BTN}><ArrowDown size={12} /></button>
                          <button type="button" aria-label="Duplicate page" title="Duplicate page" onClick={() => onDuplicatePage(idx)} className={ICON_BTN}><Copy size={12} /></button>
                          <button type="button" aria-label="Delete page" title="Delete page" disabled={pages.length <= 1} onClick={() => onDeletePage(idx)} className={cn(ICON_BTN, "hover:bg-kesari/25")}><Trash2 size={12} /></button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ))}

            {activeTab === "text" &&
              (filteredText.length === 0 ? (
                <PanelState kind="empty" title="No matching text styles" />
              ) : (
                filteredText.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`text-preset-${preset.id}`}
                    onClick={() => onInsertTextPreset(preset)}
                    className={cn(ITEM_BASE, ITEM_IDLE, "block w-full p-2 text-left")}
                  >
                    <MarkupPreview
                      html={preset.html}
                      width={Math.max(preset.width, 300)}
                      height={preset.height}
                      boxW={184}
                      boxH={Math.min(56, Math.max(28, Math.round(preset.height * 0.62)))}
                    />
                    <span className="mt-1 block font-ui text-[11px] font-medium text-ink/70">{preset.label}</span>
                  </button>
                ))
              ))}

            {activeTab === "elements" && (
              <DesignCatalogGrid id="elements" items={filteredElements} columns={2} resetKey={q + elemCategory}
                preview={(item) => <ElementPreview el={item} />} insert={onInsertElement} />
            )}
            {activeTab === "graphics" && <GraphicsCatalog query={q} category={gfxCategory} onInsert={onInsertGraphic} />}

            {activeTab === "uploads" && (
              <>
                <label
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-ink/30 bg-cream-2/40 px-3 py-3 font-ui text-xs font-semibold text-ink transition-colors hover:border-ink hover:bg-haldi/20",
                    uploadingAsset && "pointer-events-none opacity-60"
                  )}
                >
                  <ImagePlus size={16} />
                  <span>{uploadingAsset ? "Uploading" : "Upload PNG, JPG, WebP or SVG"}</span>
                  <input
                    type="file"
                    data-testid="panel-upload-input"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    disabled={uploadingAsset}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {uploadError && <PanelState kind="error" title="Upload failed" hint={uploadError} />}
                {uploadingAsset && <PanelState kind="loading" title="Uploading image" />}
                {!uploadingAsset &&
                  !uploadError &&
                  (filteredUploads.length === 0 ? (
                    <PanelState
                      kind="empty"
                      title={uploadedAssets.length === 0 ? "No uploads yet" : "No matching uploads"}
                      hint={uploadedAssets.length === 0 ? "Uploaded images appear here for reuse." : undefined}
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {filteredUploads.map((asset) => (
                        <button
                          key={asset.assetId}
                          type="button"
                          onClick={() => onInsertUploadedAsset(asset.assetId, asset.name)}
                          title={asset.name}
                          className={cn(ITEM_BASE, ITEM_IDLE, "min-w-0 overflow-hidden text-left")}
                        >
                          <img src={asset.dataUri} alt={asset.name} className="h-20 w-full bg-cream-2 object-contain p-1" />
                          <div className="truncate border-t border-ink/10 px-2 py-1 font-ui text-[11px] font-medium text-ink">{asset.name}</div>
                        </button>
                      ))}
                    </div>
                  ))}
              </>
            )}

            {activeTab === "layers" &&
              (layers.length === 0 ? (
                <PanelState kind="empty" title="No layers on this page" hint="Select a page with objects to see its layers." />
              ) : filteredLayers.length === 0 ? (
                <PanelState kind="empty" title="No matching layers" />
              ) : (
                filteredLayers.map((layer) => {
                  const isSel = selectedIds.includes(layer.instanceId);
                  return (
                    <div
                      key={layer.instanceId}
                      role="button"
                      tabIndex={0}
                      data-testid={`layer-${layer.instanceId}`}
                      aria-pressed={isSel}
                      onClick={(e) => onSelectLayer(layer.instanceId, e.shiftKey)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectLayer(layer.instanceId, e.shiftKey);
                        }
                      }}
                      className={cn(
                        ITEM_BASE,
                        "flex min-w-0 cursor-pointer items-center gap-1 px-2 py-1.5",
                        isSel ? ITEM_SELECTED : ITEM_IDLE
                      )}
                    >
                      <span className="shrink-0 rounded-sm bg-ink/10 px-1.5 py-0.5 font-mono text-[10px] text-ink/75">{layer.kind}</span>
                      <span className="min-w-0 flex-1 truncate font-ui text-xs font-medium text-ink">{layer.label}</span>
                      {layer.groupId && <span className="shrink-0 font-mono text-[10px] font-bold text-ink/60">GRP</span>}
                      <button type="button" aria-label="Bring forward" title="Bring forward" onClick={(e) => { e.stopPropagation(); onMoveLayerZ(layer.instanceId, "up"); }} className={ICON_BTN}><ArrowUp size={14} /></button>
                      <button type="button" aria-label="Send backward" title="Send backward" onClick={(e) => { e.stopPropagation(); onMoveLayerZ(layer.instanceId, "down"); }} className={ICON_BTN}><ArrowDown size={14} /></button>
                      <button type="button" aria-label={layer.locked ? "Unlock object" : "Lock object"} title={layer.locked ? "Unlock object" : "Lock object"} onClick={(e) => { e.stopPropagation(); onToggleLayerLock(layer.instanceId); }} className={ICON_BTN}>
                        {layer.locked ? <Lock size={14} className="text-ink" /> : <Unlock size={14} />}
                      </button>
                    </div>
                  );
                })
              ))}
          </div>
        </section>
      )}
    </div>
  );
};
