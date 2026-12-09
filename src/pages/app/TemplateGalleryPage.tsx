import { FontPicker } from "@/components/documents/FontPicker";
import { DesignThumbnail } from "@/components/documents/DesignThumbnail";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ScrollPlugin,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { CustomTemplateDesignerModal } from "@/components/documents/CustomTemplateDesignerModal";
import { DocumentArrangementPanel } from "@/components/documents/DocumentArrangementPanel";
import { useProjects } from "@/context/ProjectContext";
import {
  buildDefaultArrangementFromData,
  deleteCustomTemplateApi,
  deleteVisualDesignPresetApi,
  duplicateCustomTemplateApi,
  fetchProjectDocumentDataApi,
  fetchProjectVisualPreviewPdf,
  fetchVisualDesignPreviewPdf,
  listCustomTemplatesApi,
  listVisualDesignsApi,
  saveVisualDesignPresetApi,
  type CustomVisualTemplateDto,
  type DesignCustomizationValuesDto,
  type DocumentArrangementDto,
  type ProjectDocumentDataDto,
  type SemanticInformationSelectorDto,
  type VisualDesignPresetDto,
  type VisualDocumentTemplateDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  "All Designs",
  "Professional Collection",
  "My Templates",
  "Legacy Designs",
  "My Presets",
] as const;

type GalleryCategory = (typeof CATEGORIES)[number];

const SELECTED_DESIGN_KEY = "briefready_selected_visual_design";

export const TemplateGalleryPage: React.FC = () => {
  const navigate = useNavigate();
  const { projects, activeProjectId } = useProjects();
  const [designs, setDesigns] = useState<VisualDocumentTemplateDto[]>([]);
  const [presets, setPresets] = useState<VisualDesignPresetDto[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomVisualTemplateDto[]>([]);
  const [defaultSelectors, setDefaultSelectors] = useState<SemanticInformationSelectorDto[]>([]);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [editingCustomTemplate, setEditingCustomTemplate] =
    useState<CustomVisualTemplateDto | null>(null);
  const [designerBaseDesignId, setDesignerBaseDesignId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<GalleryCategory>("All Designs");
  const [search, setSearch] = useState("");

  // Selected design state (Level 2: stores selected design + appearance only)
  const [selectedDesignState, setSelectedDesignState] = useState<{
    designId: string;
    designName: string;
    presetId?: string;
    customization: DesignCustomizationValuesDto;
  } | null>(() => {
    try {
      const raw = localStorage.getItem(SELECTED_DESIGN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Attribution popover
  const [infoDesign, setInfoDesign] = useState<VisualDocumentTemplateDto | null>(
    null
  );

  // Preview & Customization modal state
  const [activeDesign, setActiveDesign] =
    useState<VisualDocumentTemplateDto | null>(null);
  const [customization, setCustomization] =
    useState<DesignCustomizationValuesDto | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"appearance" | "arrangement">(
    "appearance"
  );
  const [previewDataMode, setPreviewDataMode] = useState<"sample" | "project">(
    "sample"
  );
  const [previewProjectId, setPreviewProjectId] = useState<string>(
    activeProjectId || projects[0]?.id || ""
  );
  const [projectDocData, setProjectDocData] =
    useState<ProjectDocumentDataDto | null>(null);
  const [projectDocLoading, setProjectDocLoading] = useState(false);
  const [arrangement, setArrangement] =
    useState<DocumentArrangementDto | null>(null);
  const [presetNameInput, setPresetNameInput] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Preview PDF & EmbedPDF state
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number>(3);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const registryRef = useRef<PluginRegistry | null>(null);
  const previewBufferRef = useRef<{ buffer: ArrayBuffer; title: string } | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewReqSeqRef = useRef<number>(0);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, customData] = await Promise.all([
        listVisualDesignsApi(),
        listCustomTemplatesApi().catch(() => ({
          templates: [],
          defaultSelectors: [],
        })),
      ]);
      setDesigns(data.designs);
      setPresets(data.presets);
      setCustomTemplates(customData.templates);
      setDefaultSelectors(customData.defaultSelectors);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load document designs."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const featuredDesign = useMemo(
    () => designs.find((d) => d.featured) ?? designs[0] ?? null,
    [designs]
  );

  const filteredDesigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return designs.filter((d) => {
      if (category === "My Presets" || category === "My Templates") return false;
      const catOk = category === "All Designs" || d.designCategory === category;
      const qOk =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.designCategory.toLowerCase().includes(q) ||
        d.provenance.sourceName.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [designs, category, search]);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presets.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.designId.toLowerCase().includes(q)
    );
  }, [presets, search]);

  const openBufferInPreview = useCallback(
    async (registry: PluginRegistry, buffer: ArrayBuffer, title: string) => {
      const docMgr = registry
        .getPlugin<DocumentManagerPlugin>("document-manager")
        ?.provides();
      if (!docMgr) return;
      const openResult = await docMgr
        .openDocumentBuffer({
          buffer,
          name: `${title}.pdf`,
          autoActivate: true,
        })
        .toPromise();
      if (openResult?.documentId) {
        docMgr.setActiveDocument(openResult.documentId);
      }
      const zoomPlugin = registry.getPlugin<ZoomPlugin>("zoom")?.provides();
      zoomPlugin?.requestZoom("fit-page" as never);
    },
    []
  );

  useEffect(() => {
    if (!previewProjectId && (activeProjectId || projects[0]?.id)) {
      setPreviewProjectId(activeProjectId || projects[0]?.id || "");
    }
  }, [activeProjectId, projects, previewProjectId]);

  useEffect(() => {
    if (previewDataMode !== "project" || !previewProjectId) return;
    const controller = new AbortController();
    setProjectDocData(null);
    setArrangement(null);
    setProjectDocLoading(true);
    fetchProjectDocumentDataApi(previewProjectId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setProjectDocData(data);
        setArrangement(buildDefaultArrangementFromData(data));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPreviewError(
          err instanceof Error ? err.message : "Failed to load project data."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setProjectDocLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [previewDataMode, previewProjectId]);

  const loadPreviewForDesign = useCallback(
    async (
      design: VisualDocumentTemplateDto,
      cfg: DesignCustomizationValuesDto
    ) => {
      previewAbortRef.current?.abort();
      const ctrl = new AbortController();
      previewAbortRef.current = ctrl;
      const seq = ++previewReqSeqRef.current;

      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const isDefault =
          JSON.stringify(cfg) === JSON.stringify(design.defaultStyling);
        let result: { buffer: ArrayBuffer; pageCount: number };
        if (previewDataMode === "project") {
          if (!projectDocData || projectDocData.project.id !== previewProjectId || !arrangement) return;
          result = await fetchProjectVisualPreviewPdf(
            design.id,
            projectDocData.project.id,
            arrangement,
            isDefault ? null : cfg,
            ctrl.signal
          );
        } else {
          result = await fetchVisualDesignPreviewPdf(
            design.id,
            isDefault ? null : cfg,
            ctrl.signal
          );
        }
        const { buffer, pageCount: pc } = result;
        if (ctrl.signal.aborted || seq !== previewReqSeqRef.current) return;
        previewBufferRef.current = { buffer, title: design.name };
        setPageCount(pc);
        setCurrentPage((p) => Math.min(Math.max(1, p), pc));
        if (registryRef.current) {
          await openBufferInPreview(registryRef.current, buffer, design.name);
        }
      } catch (err) {
        if (ctrl.signal.aborted || seq !== previewReqSeqRef.current) return;
        setPreviewError(
          err instanceof Error ? err.message : "Failed to render preview PDF."
        );
      } finally {
        if (seq === previewReqSeqRef.current) {
          setPreviewLoading(false);
        }
      }
    },
    [openBufferInPreview, previewDataMode, previewProjectId, projectDocData, arrangement]
  );

  const openModal = (
    design: VisualDocumentTemplateDto,
    openCustomize: boolean,
    preset?: VisualDesignPresetDto
  ) => {
    const initialCfg = preset
      ? { ...preset.customization }
      : { ...design.defaultStyling };
    setActiveDesign(design);
    setCustomization(initialCfg);
    setCustomizerOpen(openCustomize);
    setCurrentPage(1);
    setPresetNameInput(`${design.name} Custom`);
    setNotice(null);
  };

  // Debounced live preview update when customization changes
  useEffect(() => {
    if (!activeDesign || !customization) return;
    const handle = window.setTimeout(() => {
      void loadPreviewForDesign(activeDesign, customization);
    }, 350);
    return () => {
      window.clearTimeout(handle);
      previewAbortRef.current?.abort();
      previewBufferRef.current = null;
    };
  }, [activeDesign, customization, loadPreviewForDesign]);

  const handleSelectDesign = (
    design: VisualDocumentTemplateDto,
    cfg?: DesignCustomizationValuesDto,
    presetId?: string
  ) => {
    const resolved = cfg ?? design.defaultStyling;
    const nextState = {
      designId: design.id,
      designName: design.name,
      presetId,
      customization: resolved,
    };
    setSelectedDesignState(nextState);
    try {
      localStorage.setItem(SELECTED_DESIGN_KEY, JSON.stringify(nextState));
    } catch {
      // ignore storage errors
    }
    setNotice(
      `Selected "${design.name}" design configuration. Ready for future document generation.`
    );
  };

  const handleSavePreset = async () => {
    if (!activeDesign || !customization || savingPreset) return;
    setSavingPreset(true);
    try {
      const created = await saveVisualDesignPresetApi({
        designId: activeDesign.id,
        name: presetNameInput.trim() || `${activeDesign.name} Preset`,
        customization,
      });
      setPresets((prev) => [created, ...prev]);
      setNotice(`Saved personal preset "${created.name}".`);
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Failed to save preset."
      );
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    try {
      await deleteVisualDesignPresetApi(presetId);
      setPresets((prev) => prev.filter((p) => p.id !== presetId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete preset.");
    }
  };

  const handleEngineReady = useCallback(
    (registry: PluginRegistry) => {
      registryRef.current = registry;
      const scrollMgr = registry.getPlugin<ScrollPlugin>("scroll")?.provides();
      scrollMgr?.onPageChange((ev) => {
        setCurrentPage(ev.pageNumber);
      });
      if (previewBufferRef.current) {
        const { buffer, title } = previewBufferRef.current;
        void openBufferInPreview(registry, buffer, title).catch(() => {
          setPreviewError("Failed to display preview PDF.");
        });
      }
    },
    [openBufferInPreview]
  );

  const goToPage = (pageNumber: number) => {
    const target = Math.max(1, Math.min(pageNumber, pageCount));
    setCurrentPage(target);
    const scrollMgr = registryRef.current
      ?.getPlugin<ScrollPlugin>("scroll")
      ?.provides();
    scrollMgr?.scrollToPage({ pageNumber: target });
  };

  const applyZoom = (mode: "in" | "out" | "fit-page" | "fit-width") => {
    const zoom = registryRef.current?.getPlugin<ZoomPlugin>("zoom")?.provides();
    if (!zoom) return;
    if (mode === "in") {
      const next = Math.min(200, zoomPercent + 15);
      setZoomPercent(next);
      zoom.requestZoom(next / 100);
    } else if (mode === "out") {
      const next = Math.max(50, zoomPercent - 15);
      setZoomPercent(next);
      zoom.requestZoom(next / 100);
    } else {
      zoom.requestZoom(mode as never);
    }
  };

  return (
    <AppShell
      activeSection="templates"
      pageTitle="DOCUMENT TEMPLATES"
      pageDescription="Choose a professional design for your project documents."
      breadcrumbLabel="Template Gallery"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          {selectedDesignState && (
            <div className="inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-haldi px-3 py-1.5 font-ui text-xs font-bold text-ink shadow-sticker">
              <Check size={14} />
              <span>Selected Design: {selectedDesignState.designName}</span>
            </div>
          )}
          <button
            type="button"
            data-testid="create-custom-template-btn"
            onClick={() => {
              setEditingCustomTemplate(null);
              setDesignerBaseDesignId(null);
              setDesignerOpen(true);
            }}
            className="br-btn br-btn-haldi px-4 py-2 text-xs font-bold"
          >
            <Plus size={14} /> Create Template
          </button>
        </div>
      }
    >
      {/* Categories & Search */}
      <div className="mb-6 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  "rounded-full border-[1.5px] border-ink px-3 py-1 font-mono text-[10px] font-bold uppercase transition-colors",
                  category === cat
                    ? "bg-haldi text-ink shadow-sticker"
                    : "bg-white text-ink hover:bg-cream"
                )}
              >
                {cat}
                {cat === "My Presets" ? ` (${presets.length})` : ""}
                {cat === "My Templates" ? ` (${customTemplates.length})` : ""}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search designs or sources..."
              className="w-full rounded-full border-[1.5px] border-ink bg-white py-1.5 pl-8 pr-3 font-ui text-xs"
            />
          </div>
        </div>
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-lg border-2 border-ink bg-[#D7F7E3] px-4 py-2.5 font-ui text-xs font-bold text-ink">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className="h-80 animate-pulse rounded-xl border-2 border-ink/20 bg-cream-2"
            />
          ))}
        </div>
      ) : category === "My Templates" ? (
        <section data-testid="my-templates-section">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl uppercase text-ink">
              MY REUSABLE TEMPLATES ({customTemplates.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingCustomTemplate(null);
                setDesignerBaseDesignId(null);
                setDesignerOpen(true);
              }}
              className="br-btn br-btn-haldi px-3 py-1.5 text-xs font-bold"
            >
              <Plus size={13} /> New Custom Template
            </button>
          </div>
          {customTemplates.length === 0 ? (
            <div className="rounded-xl border-2 border-ink bg-white p-8 text-center">
              <p className="font-ui text-sm font-bold text-ink">
                No custom templates yet.
              </p>
              <p className="mt-1 font-ui text-xs text-ink/70">
                Create a reusable template from any supported professional design to save your preferred information selection, section order, and appearance.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {customTemplates
                .filter((t) =>
                  search.trim()
                    ? t.name.toLowerCase().includes(search.trim().toLowerCase()) ||
                      (t.baseDesign.name || "")
                        .toLowerCase()
                        .includes(search.trim().toLowerCase())
                    : true
                )
                .map((tpl) => {
                  const base = designs.find((d) => d.id === tpl.baseDesign.id);
                  const includedCount = tpl.informationSelectors.filter(
                    (s) => s.included
                  ).length;
                  return (
                    <article
                      key={tpl.id}
                      data-testid={`custom-template-card-${tpl.id}`}
                      className="flex flex-col justify-between rounded-xl border-2 border-ink bg-white p-4 shadow-card"
                    >
                      <div>
                        {base && (
                          <div className="grid grid-cols-3 gap-2 mb-3">
                            <div className="col-span-2">
                              <DesignThumbnail
                                url={base.previewAssets.coverThumbnail}
                                alt={`${tpl.name} cover`}
                                className="h-40"
                              />
                            </div>
                            <div className="flex flex-col gap-2">
                              <DesignThumbnail
                                url={base.previewAssets.interiorThumbnails[0]}
                                alt={`${tpl.name} page 2`}
                                className="h-[76px]"
                              />
                              <DesignThumbnail
                                url={base.previewAssets.interiorThumbnails[1]}
                                alt={`${tpl.name} page 3`}
                                className="h-[76px]"
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                            {tpl.baseDesign.name || tpl.baseDesign.id}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className="h-3.5 w-3.5 rounded-full border border-ink"
                              style={{ background: tpl.appearance.primaryColor }}
                            />
                            <span
                              className="h-3.5 w-3.5 rounded-full border border-ink"
                              style={{ background: tpl.appearance.secondaryColor }}
                            />
                          </div>
                        </div>
                        <h3 className="mt-2 font-display text-xl uppercase text-ink">
                          {tpl.name}
                        </h3>
                        {tpl.description && (
                          <p className="mt-0.5 font-ui text-xs text-ink/75 line-clamp-2">
                            {tpl.description}
                          </p>
                        )}
                        <p className="mt-1.5 font-mono text-[10px] text-ink/70">
                          {includedCount}/{tpl.informationSelectors.length} selectors · Updated{" "}
                          {new Date(tpl.updatedAt).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-ink/15 pt-3">
                        <button
                          type="button"
                          data-testid={`use-custom-template-${tpl.id}`}
                          onClick={() =>
                            navigate(
                              `/app/documents?createWithCustomTemplate=${encodeURIComponent(tpl.id)}`
                            )
                          }
                          className="br-btn br-btn-haldi px-3 py-1.5 text-[11px] font-bold"
                        >
                          Use Template
                        </button>
                        <button
                          type="button"
                          data-testid={`edit-custom-template-${tpl.id}`}
                          onClick={() => {
                            setEditingCustomTemplate(tpl);
                            setDesignerBaseDesignId(tpl.baseDesign.id);
                            setDesignerOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase hover:bg-cream"
                        >
                          <Edit3 size={11} /> Edit
                        </button>
                        <button
                          type="button"
                          title="Duplicate Template"
                          data-testid={`dup-custom-template-${tpl.id}`}
                          onClick={async () => {
                            const cloned = await duplicateCustomTemplateApi(tpl.id);
                            setCustomTemplates((prev) => [cloned, ...prev]);
                            setNotice(`Duplicated "${tpl.name}".`);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-white hover:bg-cream"
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          type="button"
                          title="Delete Template"
                          data-testid={`del-custom-template-${tpl.id}`}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Delete custom template "${tpl.name}"? Existing saved documents will not be affected.`
                              )
                            ) {
                              return;
                            }
                            await deleteCustomTemplateApi(tpl.id);
                            setCustomTemplates((prev) =>
                              prev.filter((item) => item.id !== tpl.id)
                            );
                            setNotice(`Deleted "${tpl.name}".`);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-red-400 bg-red-50 text-red-700 hover:bg-red-100"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </article>
                  );
                })}
            </div>
          )}
        </section>
      ) : category === "My Presets" ? (
        <section>
          <h2 className="mb-3 font-display text-2xl uppercase text-ink">
            MY SAVED APPEARANCE PRESETS
          </h2>
          {filteredPresets.length === 0 ? (
            <div className="rounded-xl border-2 border-ink bg-white p-8 text-center">
              <p className="font-ui text-sm font-bold text-ink">
                No saved appearance presets yet.
              </p>
              <p className="mt-1 font-ui text-xs text-ink/70">
                Open any design, click Customize, adjust colours or typography, and save a personal preset.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredPresets.map((preset) => {
                const base = designs.find((d) => d.id === preset.designId);
                if (!base) return null;
                return (
                  <article
                    key={preset.id}
                    className="flex flex-col justify-between rounded-xl border-2 border-ink bg-white p-4 shadow-card"
                  >
                    <div>
                      <div className="grid grid-cols-3 gap-2 mb-3">
                        <div className="col-span-2">
                          <DesignThumbnail
                            url={base.previewAssets.coverThumbnail}
                            alt={`${preset.name} cover`}
                            className="h-40"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <DesignThumbnail
                            url={base.previewAssets.interiorThumbnails[0]}
                            alt={`${preset.name} page 2`}
                            className="h-[76px]"
                          />
                          <DesignThumbnail
                            url={base.previewAssets.interiorThumbnails[1]}
                            alt={`${preset.name} page 3`}
                            className="h-[76px]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {base.name}
                        </span>
                        <div className="flex items-center gap-1">
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-ink"
                            style={{ background: preset.customization.primaryColor }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-ink"
                            style={{ background: preset.customization.secondaryColor }}
                          />
                        </div>
                      </div>
                      <h3 className="mt-2 font-display text-xl uppercase text-ink">
                        {preset.name}
                      </h3>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink/15 pt-3">
                      <button
                        type="button"
                        onClick={() => openModal(base, false, preset)}
                        className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                      >
                        <Eye size={12} /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal(base, true, preset)}
                        className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                      >
                        <Palette size={12} /> Customize
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectDesign(base, preset.customization, preset.id)
                        }
                        className="br-btn br-btn-haldi px-2.5 py-1.5 text-[11px]"
                      >
                        <Check size={12} /> Select Design
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        aria-label="Delete preset"
                        className="ml-auto inline-flex items-center justify-center rounded border border-ink/30 px-2 py-1 text-ink/70 hover:border-ink hover:bg-[#FFD9C2]"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {/* Featured Design Section (Executive Premium) */}
          {featuredDesign &&
            (category === "All Designs" ||
              category === featuredDesign.designCategory) &&
            !search.trim() && (
              <section aria-label="Featured document design">
                <div className="mb-2.5 flex items-center gap-2">
                  <Sparkles size={15} className="text-ink" />
                  <h2 className="font-display text-2xl uppercase text-ink">
                    FEATURED DESIGN · {featuredDesign.name}
                  </h2>
                </div>
                <article className="grid grid-cols-1 gap-5 rounded-xl border-2 border-ink bg-white p-5 shadow-card lg:grid-cols-12">
                  <div className="lg:col-span-7 grid grid-cols-3 gap-3">
                    <div className="col-span-1">
                      <DesignThumbnail
                        url={featuredDesign.previewAssets.coverThumbnail}
                        alt={`${featuredDesign.name} cover`}
                        className="h-56"
                      />
                      <p className="mt-1 text-center font-mono text-[10px] text-ink/60">
                        Cover Page
                      </p>
                    </div>
                    <div className="col-span-1">
                      <DesignThumbnail
                        url={featuredDesign.previewAssets.interiorThumbnails[0]}
                        alt={`${featuredDesign.name} interior 1`}
                        className="h-56"
                      />
                      <p className="mt-1 text-center font-mono text-[10px] text-ink/60">
                        Interior Page 2
                      </p>
                    </div>
                    <div className="col-span-1">
                      <DesignThumbnail
                        url={featuredDesign.previewAssets.interiorThumbnails[1]}
                        alt={`${featuredDesign.name} interior 2`}
                        className="h-56"
                      />
                      <p className="mt-1 text-center font-mono text-[10px] text-ink/60">
                        Interior Page 3
                      </p>
                    </div>
                  </div>
                  <div className="lg:col-span-5 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          Featured
                        </span>
                        <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {featuredDesign.designCategory}
                        </span>
                      </div>
                      <h3 className="mt-2 font-display text-3xl uppercase text-ink">
                        {featuredDesign.name}
                      </h3>
                      <p className="mt-2 font-ui text-xs leading-relaxed text-ink/80">
                        {featuredDesign.description}
                      </p>
                      <div className="mt-3 rounded-lg border border-ink/20 bg-cream p-2.5 font-mono text-[10px] text-ink/75">
                        Source: {featuredDesign.provenance.sourceName} ·{" "}
                        {featuredDesign.provenance.author} (
                        {featuredDesign.provenance.license})
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openModal(featuredDesign, false)}
                        className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
                      >
                        <Eye size={13} /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal(featuredDesign, true)}
                        className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
                      >
                        <Palette size={13} /> Customize
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectDesign(featuredDesign)}
                        className="br-btn br-btn-haldi px-4 py-2 text-xs"
                      >
                        <Check size={13} /> Select Design
                      </button>
                      <button
                        type="button"
                        onClick={() => setInfoDesign(featuredDesign)}
                        aria-label="Source attribution"
                        className="br-btn br-btn-ghost px-2.5 py-2 text-xs"
                      >
                        <Info size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              </section>
            )}

          {/* 3-Column Responsive Design Grid */}
          <section>
            <h2 className="mb-3 font-display text-2xl uppercase text-ink">
              ALL VISUAL DESIGNS ({filteredDesigns.length})
            </h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredDesigns.map((design) => {
                const isSelected = selectedDesignState?.designId === design.id;
                return (
                  <article
                    key={design.id}
                    className={cn(
                      "flex flex-col justify-between rounded-xl border-2 border-ink bg-white p-4 shadow-card transition-colors",
                      isSelected && "ring-2 ring-haldi"
                    )}
                  >
                    <div>
                      {/* Cover + 2 Interior Page Thumbnails */}
                      <div className="grid grid-cols-3 gap-2 mb-3">
                        <div className="col-span-2">
                          <DesignThumbnail
                            url={design.previewAssets.coverThumbnail}
                            alt={`${design.name} cover preview`}
                            className="h-44"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <DesignThumbnail
                            url={design.previewAssets.interiorThumbnails[0]}
                            alt={`${design.name} interior page 2`}
                            className="h-[84px]"
                          />
                          <DesignThumbnail
                            url={design.previewAssets.interiorThumbnails[1]}
                            alt={`${design.name} interior page 3`}
                            className="h-[84px]"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {design.designCategory}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInfoDesign(design)}
                          className="inline-flex items-center gap-1 font-mono text-[10px] text-ink/70 hover:text-ink underline"
                        >
                          <Info size={11} />
                          <span>{design.provenance.license}</span>
                        </button>
                      </div>

                      <h3 className="mt-2 font-display text-2xl uppercase text-ink">
                        {design.name}
                      </h3>
                      <p className="mt-1 font-ui text-xs text-ink/80 line-clamp-3">
                        {design.description}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink/15 pt-3">
                      <button
                        type="button"
                        onClick={() => openModal(design, false)}
                        className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                      >
                        <Eye size={12} /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal(design, true)}
                        className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                      >
                        <Palette size={12} /> Customize
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectDesign(design)}
                        className={cn(
                          "br-btn px-2.5 py-1.5 text-[11px] ml-auto",
                          isSelected ? "bg-neem text-ink" : "br-btn-haldi"
                        )}
                      >
                        <Check size={12} />{" "}
                        {isSelected ? "Selected" : "Select Design"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Source Attribution Modal */}
      {infoDesign && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Design Source Attribution"
        >
          <div className="w-full max-w-lg rounded-xl border-2 border-ink bg-cream p-5 shadow-card space-y-3">
            <div className="flex items-center justify-between border-b border-ink/15 pb-2">
              <h3 className="font-display text-2xl uppercase text-ink">
                {infoDesign.name} — Source &amp; License
              </h3>
              <button
                type="button"
                onClick={() => setInfoDesign(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-white hover:bg-haldi"
              >
                <X size={15} />
              </button>
            </div>
            <dl className="space-y-1.5 font-ui text-xs">
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  Upstream Source
                </dt>
                <dd className="font-bold">{infoDesign.provenance.sourceName}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  Author
                </dt>
                <dd>{infoDesign.provenance.author || "—"}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  License
                </dt>
                <dd className="font-bold">{infoDesign.provenance.license}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  Source URL
                </dt>
                <dd className="break-all font-mono text-[11px] text-jamun">
                  {infoDesign.provenance.sourceUrl}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  Upstream Revision
                </dt>
                <dd className="font-mono text-[11px]">
                  {infoDesign.provenance.upstreamRevision || "—"}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase text-ink/60">
                  Preserved License File
                </dt>
                <dd className="font-mono text-[11px]">
                  {infoDesign.provenance.licenseFilePath}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* 94vw × 92dvh Professional PDF Preview & Customization Workspace */}
      {activeDesign && customization && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${activeDesign.name}`}
        >
          <div className="flex h-[92dvh] w-[94vw] flex-col overflow-hidden rounded-xl border-2 border-ink bg-cream shadow-card">
            {/* Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-cream-2 px-4 py-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl uppercase text-ink truncate">
                    {activeDesign.name}
                  </h2>
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {activeDesign.designCategory}
                  </span>
                  <span className="rounded border border-ink/30 bg-cream px-2 py-0.5 font-mono text-[10px] text-ink/75">
                    {previewDataMode === "project" && projectDocData
                      ? `My Project: ${projectDocData.project.name}`
                      : "Sample content — design preview only."}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-md border border-ink bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDataMode("sample")}
                    className={cn(
                      "rounded px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors",
                      previewDataMode === "sample"
                        ? "bg-ink text-cream"
                        : "text-ink/70 hover:text-ink"
                    )}
                  >
                    Sample Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewDataMode("project");
                      setCustomizerOpen(true);
                      setDrawerTab("arrangement");
                    }}
                    className={cn(
                      "rounded px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors",
                      previewDataMode === "project"
                        ? "bg-ink text-cream"
                        : "text-ink/70 hover:text-ink"
                    )}
                  >
                    My Project Preview
                  </button>
                </div>

                {previewDataMode === "project" && (
                  <select
                    aria-label="Select Project for Preview"
                    value={previewProjectId}
                    onChange={(e) => setPreviewProjectId(e.target.value)}
                    className="rounded border border-ink bg-white px-2 py-1 font-mono text-[11px] font-bold text-ink max-w-[180px]"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setInfoDesign(activeDesign)}
                  className="br-btn br-btn-ghost px-2.5 py-1.5 text-xs"
                >
                  <Info size={13} /> Source Info
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizerOpen((v) => !v)}
                  className={cn(
                    "br-btn px-3 py-1.5 text-xs",
                    customizerOpen ? "bg-haldi text-ink" : "br-btn-ghost"
                  )}
                >
                  <SlidersHorizontal size={13} />{" "}
                  {customizerOpen ? "Hide Customize" : "Customize"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectDesign(activeDesign, customization);
                    setActiveDesign(null);
                  }}
                  className="br-btn br-btn-haldi px-3.5 py-1.5 text-xs"
                >
                  <Check size={13} /> Select Design
                </button>
                <button
                  type="button"
                  onClick={() => {
                    previewAbortRef.current?.abort();
                    setActiveDesign(null);
                  }}
                  aria-label="Close Preview"
                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-white hover:bg-haldi"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Body: Left Page Thumbnails | Center EmbedPDF Canvas | Right Customization Panel */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Left Thumbnail Rail */}
              <aside className="hidden md:flex w-40 shrink-0 flex-col gap-2.5 overflow-y-auto border-r-2 border-ink bg-cream-2 p-3">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                  PAGES ({pageCount})
                </p>
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => goToPage(p)}
                    className={cn(
                      "rounded-lg border-2 p-1 text-left transition-colors",
                      currentPage === p
                        ? "border-ink bg-haldi shadow-sticker"
                        : "border-ink/25 bg-white hover:border-ink"
                    )}
                  >
                    {previewDataMode === "sample" ? (
                      <DesignThumbnail
                        url={`/api/visual-designs/${activeDesign.id}/pages/${p}.png`}
                        alt={`Page ${p}`}
                        className="h-32"
                      />
                    ) : (
                      <div className="flex h-10 items-center justify-center rounded border border-ink/15 bg-white font-mono text-[10px] font-bold text-ink">
                        Page {p}
                      </div>
                    )}
                    <span className="mt-1 block text-center font-mono text-[10px] font-bold">
                      Page {p}
                    </span>
                  </button>
                ))}
              </aside>

              {/* Central PDF Preview (Neutral grey ground, normal cursor, no DotGrid) */}
              <div
                data-precision-surface="true"
                className="relative min-w-0 flex-1 overflow-hidden bg-[#D5D2CB] cursor-auto"
              >
                {previewLoading && (
                  <div className="absolute right-4 top-3 z-20 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold shadow-sticker">
                    <Loader2 size={12} className="animate-spin" />
                    <span>Rendering PDF preview...</span>
                  </div>
                )}
                {previewError && (
                  <div className="absolute inset-x-6 top-6 z-20 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink">
                    {previewError}
                  </div>
                )}
                <PDFViewer
                  key={JSON.stringify([activeDesign.id, previewDataMode, previewProjectId])}
                  config={{
                    wasmUrl: "/pdfium.wasm",
                    worker: false,
                    fontFallback: null,
                    fonts: { ui: null, signature: null },
                    theme: { preference: "light" },
                    tabBar: "never",
                  }}
                  style={{ width: "100%", height: "100%" }}
                  onReady={handleEngineReady}
                />
              </div>

              {/* Right Collapsible Appearance & Arrangement Customizer */}
              {customizerOpen && (
                <aside className="w-80 shrink-0 overflow-y-auto border-l-2 border-ink bg-cream-2 p-4 space-y-4">
                  {previewDataMode === "project" && (
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-ink bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setDrawerTab("arrangement")}
                        className={cn(
                          "rounded py-1.5 font-mono text-[10px] font-bold uppercase",
                          drawerTab === "arrangement"
                            ? "bg-ink text-cream"
                            : "text-ink/70 hover:text-ink"
                        )}
                      >
                        Information
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawerTab("appearance")}
                        className={cn(
                          "rounded py-1.5 font-mono text-[10px] font-bold uppercase",
                          drawerTab === "appearance"
                            ? "bg-ink text-cream"
                            : "text-ink/70 hover:text-ink"
                        )}
                      >
                        Appearance
                      </button>
                    </div>
                  )}

                  {previewDataMode === "project" && drawerTab === "arrangement" ? (
                    <div className="space-y-3">
                      {projectDocLoading ? (
                        <div className="flex items-center gap-2 py-6 justify-center text-xs text-ink/60">
                          <Loader2 size={14} className="animate-spin" />
                          <span>Loading project data...</span>
                        </div>
                      ) : projectDocData && arrangement ? (
                        <DocumentArrangementPanel
                          documentData={projectDocData}
                          arrangement={arrangement}
                          onChange={setArrangement}
                          onResetDefault={() =>
                            setArrangement(
                              buildDefaultArrangementFromData(projectDocData)
                            )
                          }
                          coverVariants={
                            activeDesign.id.startsWith("fig_white_paper")
                              ? ["Title page 1", "Title page 2"]
                              : undefined
                          }
                          compact
                        />
                      ) : (
                        <p className="text-xs text-ink/60">
                          Select a project to configure its information.
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                  <div className="flex items-center justify-between border-b border-ink/15 pb-2">
                    <h3 className="font-display text-lg uppercase text-ink">
                      CUSTOMIZE DESIGN
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomization({ ...activeDesign.defaultStyling })
                      }
                      className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-haldi"
                    >
                      <RotateCcw size={11} /> Reset
                    </button>
                  </div>

                  {/* Colours */}
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                      COLOURS (--document-* tokens)
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {activeDesign.customizableProperties
                        .filter((c) => c.group === "colors")
                        .map((ctrl) => (
                          <label
                            key={ctrl.key}
                            className="flex items-center justify-between rounded border border-ink/25 bg-white px-2.5 py-1.5 font-ui text-xs"
                          >
                            <span>{ctrl.label}</span>
                            <input
                              type="color"
                              value={String(customization[ctrl.key])}
                              onChange={(e) =>
                                setCustomization((prev) =>
                                  prev
                                    ? { ...prev, [ctrl.key]: e.target.value }
                                    : prev
                                )
                              }
                              className="h-6 w-10 cursor-pointer border-0 bg-transparent p-0"
                            />
                          </label>
                        ))}
                    </div>
                  </div>

                  {/* Typography */}
                  <div className="space-y-2 border-t border-ink/15 pt-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                      TYPOGRAPHY
                    </p>
                    {activeDesign.customizableProperties
                      .filter((c) => c.group === "typography")
                      .map((ctrl) => (
                        <label key={ctrl.key} className="block space-y-1">
                          <span className="flex justify-between font-ui text-[11px] font-semibold">
                            <span>{ctrl.label}</span>
                            {ctrl.controlType === "range" && (
                              <span className="font-mono text-[10px]">
                                {String(customization[ctrl.key])}
                              </span>
                            )}
                          </span>
                          {ctrl.controlType === "font" ? (
                            <FontPicker label={ctrl.label} family={String(customization[ctrl.key] ?? "")}
                              selection={ctrl.key === "headingFont" ? customization.headingFontSelection : customization.bodyFontSelection}
                              local={ctrl.options ?? []}
                              onChange={(family, selection) => setCustomization((prev) => prev ? { ...prev,
                                [ctrl.key]: family, [ctrl.key === "headingFont" ? "headingFontSelection" : "bodyFontSelection"]: selection
                              } : prev)} />
                          ) : (
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              step={ctrl.step}
                              value={Number(customization[ctrl.key])}
                              onChange={(e) =>
                                setCustomization((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        [ctrl.key]: Number(e.target.value),
                                      }
                                    : prev
                                )
                              }
                              className="w-full"
                            />
                          )}
                        </label>
                      ))}
                  </div>

                  {/* Page Appearance */}
                  <div className="space-y-2 border-t border-ink/15 pt-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                      PAGE APPEARANCE
                    </p>
                    {activeDesign.customizableProperties
                      .filter((c) => c.group === "page")
                      .map((ctrl) =>
                        ctrl.controlType === "boolean" ? (
                          <label
                            key={ctrl.key}
                            className="flex items-center justify-between rounded border border-ink/20 bg-white px-2.5 py-1.5 font-ui text-xs"
                          >
                            <span>{ctrl.label}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(customization[ctrl.key])}
                              onChange={(e) =>
                                setCustomization((prev) =>
                                  prev
                                    ? { ...prev, [ctrl.key]: e.target.checked }
                                    : prev
                                )
                              }
                            />
                          </label>
                        ) : ctrl.controlType === "select" && ctrl.options ? (
                          <label key={ctrl.key} className="block space-y-1">
                            <span className="font-ui text-[11px] font-semibold">
                              {ctrl.label}
                            </span>
                            <select
                              value={String(customization[ctrl.key])}
                              onChange={(e) =>
                                setCustomization((prev) =>
                                  prev
                                    ? { ...prev, [ctrl.key]: e.target.value }
                                    : prev
                                )
                              }
                              className="w-full rounded border border-ink bg-white px-2 py-1 font-ui text-xs"
                            >
                              {ctrl.options.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <label key={ctrl.key} className="block space-y-1">
                            <span className="flex justify-between font-ui text-[11px] font-semibold">
                              <span>{ctrl.label}</span>
                              <span className="font-mono text-[10px]">
                                {String(customization[ctrl.key])}
                              </span>
                            </span>
                            <input
                              type="range"
                              min={ctrl.min}
                              max={ctrl.max}
                              step={ctrl.step}
                              value={Number(customization[ctrl.key])}
                              onChange={(e) =>
                                setCustomization((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        [ctrl.key]: Number(e.target.value),
                                      }
                                    : prev
                                )
                              }
                              className="w-full"
                            />
                          </label>
                        )
                      )}
                  </div>

                  {/* Save as Personal Preset */}
                  <div className="space-y-2 border-t border-ink/15 pt-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                      SAVE AS PERSONAL PRESET
                    </p>
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      placeholder="Preset name..."
                      className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                    />
                    <button
                      type="button"
                      disabled={savingPreset}
                      onClick={() => void handleSavePreset()}
                      className="br-btn br-btn-haldi w-full py-2 text-xs"
                    >
                      <Save size={12} />{" "}
                      {savingPreset ? "Saving..." : "Save Personal Preset"}
                    </button>
                  </div>
                    </>
                  )}
                </aside>
              )}
            </div>

            {/* Bottom Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink bg-cream-2 px-4 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="br-btn br-btn-ghost px-2 py-1 text-xs disabled:opacity-40"
                >
                  <ChevronLeft size={13} /> Prev
                </button>
                <span className="px-2 font-mono text-xs font-bold">
                  Page {currentPage} of {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage >= pageCount}
                  className="br-btn br-btn-ghost px-2 py-1 text-xs disabled:opacity-40"
                >
                  Next <ChevronRight size={13} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyZoom("out")}
                  className="br-btn br-btn-ghost px-2 py-1 text-xs"
                >
                  <ZoomOut size={13} />
                </button>
                <span className="px-1.5 font-mono text-xs">{zoomPercent}%</span>
                <button
                  type="button"
                  onClick={() => applyZoom("in")}
                  className="br-btn br-btn-ghost px-2 py-1 text-xs"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => applyZoom("fit-page")}
                  className="br-btn br-btn-ghost px-2.5 py-1 text-xs"
                >
                  <Minimize2 size={12} /> Fit Page
                </button>
                <button
                  type="button"
                  onClick={() => applyZoom("fit-width")}
                  className="br-btn br-btn-ghost px-2.5 py-1 text-xs"
                >
                  <Maximize2 size={12} /> Fit Width
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <CustomTemplateDesignerModal
        open={designerOpen}
        designs={designs}
        defaultSelectors={defaultSelectors}
        editingTemplate={editingCustomTemplate}
        initialBaseDesignId={designerBaseDesignId}
        onClose={() => setDesignerOpen(false)}
        onSaved={(saved) => {
          setCustomTemplates((prev) => {
            const exists = prev.some((t) => t.id === saved.id);
            return exists
              ? prev.map((t) => (t.id === saved.id ? saved : t))
              : [saved, ...prev];
          });
          setNotice(`Saved custom template "${saved.name}".`);
          setCategory("My Templates");
        }}
      />
    </AppShell>
  );
};
