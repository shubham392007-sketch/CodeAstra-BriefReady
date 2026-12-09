import { FontPicker } from "./FontPicker";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  Loader2,
  Palette,
  Save,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useProjects } from "@/context/ProjectContext";
import {
  buildDefaultArrangementFromData,
  createCustomTemplateApi,
  fetchProjectDocumentDataApi,
  fetchProjectVisualPreviewPdf,
  fetchVisualDesignPreviewPdf,
  updateCustomTemplateApi,
  type CustomVisualTemplateDto,
  type DesignCustomizationValuesDto,
  type SemanticInformationSelectorDto,
  type TemplateLayoutConfigurationDto,
  type VisualDocumentTemplateDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

interface CustomTemplateDesignerModalProps {
  open: boolean;
  designs: VisualDocumentTemplateDto[];
  defaultSelectors: SemanticInformationSelectorDto[];
  editingTemplate?: CustomVisualTemplateDto | null;
  initialBaseDesignId?: string | null;
  onClose: () => void;
  onSaved: (template: CustomVisualTemplateDto) => void;
}

type DesignerTab = "design" | "information" | "appearance";

export const CustomTemplateDesignerModal: React.FC<
  CustomTemplateDesignerModalProps
> = ({
  open,
  designs,
  defaultSelectors,
  editingTemplate,
  initialBaseDesignId,
  onClose,
  onSaved,
}) => {
  const { projects, activeProject } = useProjects();

  const supportedDesigns = useMemo(
    () => designs.filter((d) => d.creationSupported),
    [designs]
  );

  const [tab, setTab] = useState<DesignerTab>("design");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [baseDesignId, setBaseDesignId] = useState<string>("");
  const [selectors, setSelectors] = useState<SemanticInformationSelectorDto[]>([]);
  const [sectionOrder, setSectionOrder] = useState<string[]>([]);
  const [appearance, setAppearance] = useState<DesignCustomizationValuesDto | null>(
    null
  );
  const [layoutConfig, setLayoutConfig] = useState<TemplateLayoutConfigurationDto>({
    includeRequirements: true,
    includeClarifications: true,
    includeChecklist: true,
    includeEvidence: true,
    includeStatistics: true,
    includeCustomSections: true,
  });

  const [previewMode, setPreviewMode] = useState<"sample" | "project">("sample");
  const [previewProjectId, setPreviewProjectId] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const registryRef = useRef<PluginRegistry | null>(null);

  // Initialize state when opening or switching editingTemplate
  useEffect(() => {
    if (!open) return;
    setSaveError(null);
    setPreviewError(null);
    setPreviewMode("sample");
    setPreviewProjectId(activeProject?.id || projects[0]?.id || "");

    if (editingTemplate) {
      setName(editingTemplate.name);
      setDescription(editingTemplate.description || "");
      setBaseDesignId(editingTemplate.baseDesign.id);
      setSelectors(editingTemplate.informationSelectors);
      setSectionOrder(editingTemplate.sectionOrder);
      setAppearance(editingTemplate.appearance);
      setLayoutConfig(editingTemplate.layoutConfiguration);
    } else {
      const initialId =
        (initialBaseDesignId &&
          supportedDesigns.some((design) => design.id === initialBaseDesignId) &&
          initialBaseDesignId) ||
        supportedDesigns[0]?.id ||
        designs[0]?.id ||
        "";
      const d = designs.find((item) => item.id === initialId);
      setName("");
      setDescription("");
      setBaseDesignId(initialId);
      setSelectors(defaultSelectors);
      setSectionOrder(defaultSelectors.map((s) => s.id));
      setAppearance(d ? { ...d.defaultStyling } : null);
      setLayoutConfig({
        coverVariant: undefined,
        tocVariant: undefined,
        includeRequirements: true,
        includeClarifications: true,
        includeChecklist: true,
        includeEvidence: true,
        includeStatistics: true,
        includeCustomSections: true,
      });
    }
  }, [
    open,
    editingTemplate,
    initialBaseDesignId,
    designs,
    supportedDesigns,
    defaultSelectors,
    activeProject?.id,
    projects,
  ]);

  const orderedSelectors = useMemo(() => {
    const map = new Map(selectors.map((s) => [s.id, s]));
    const ordered: SemanticInformationSelectorDto[] = [];
    for (const id of sectionOrder) {
      const s = map.get(id);
      if (s) ordered.push(s);
    }
    for (const s of selectors) {
      if (!ordered.some((o) => o.id === s.id)) ordered.push(s);
    }
    return ordered;
  }, [selectors, sectionOrder]);

  const loadPreviewPdf = useCallback(async () => {
    if (!baseDesignId || !registryRef.current) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      let buffer: ArrayBuffer;
      if (previewMode === "project" && previewProjectId) {
        const data = await fetchProjectDocumentDataApi(previewProjectId);
        const baseArr = buildDefaultArrangementFromData(data);
        const selMap = new Map(selectors.map((s) => [s.id, s]));
        const projSecs = [...(data.brief?.sections ?? [])];
        const chosenIds: string[] = [];
        const chosenOrder: string[] = [];
        const seen = new Set<string>();
        for (const sid of sectionOrder) {
          const sel = selMap.get(sid);
          if (!sel) continue;
          for (const ps of projSecs) {
            if (seen.has(ps.sectionId)) continue;
            const match =
              sel.kind === "custom_sections"
                ? Boolean(ps.isCustom)
                : sel.matchKeys?.some(
                    (mk) =>
                      ps.key.toLowerCase().includes(mk) ||
                      ps.heading.toLowerCase().includes(mk)
                  );
            if (match) {
              seen.add(ps.sectionId);
              chosenOrder.push(ps.sectionId);
              if (sel.included) chosenIds.push(ps.sectionId);
            }
          }
        }
        for (const ps of projSecs) {
          if (!seen.has(ps.sectionId)) {
            chosenOrder.push(ps.sectionId);
            if (ps.isCustom && layoutConfig.includeCustomSections) {
              chosenIds.push(ps.sectionId);
            }
          }
        }
        const res = await fetchProjectVisualPreviewPdf(
          baseDesignId,
          previewProjectId,
          {
            ...baseArr,
            selectedSectionIds: chosenIds,
            sectionOrder: chosenOrder,
            includeRequirements: layoutConfig.includeRequirements,
            includeClarifications: layoutConfig.includeClarifications,
            includeChecklist: layoutConfig.includeChecklist,
            includeEvidence: layoutConfig.includeEvidence,
            includeStatistics: layoutConfig.includeStatistics,
            coverVariant: layoutConfig.coverVariant,
            tocVariant: layoutConfig.tocVariant,
          },
          appearance ?? undefined
        );
        buffer = res.buffer;
      } else {
        const res = await fetchVisualDesignPreviewPdf(
          baseDesignId,
          appearance ?? undefined
        );
        buffer = res.buffer;
      }

      const registry = registryRef.current;
      const docMgr = registry
        ?.getPlugin<DocumentManagerPlugin>("document-manager")
        ?.provides();
      if (!docMgr) return;
      await docMgr.closeAllDocuments().toPromise();
      await docMgr
        .openDocumentBuffer({
          buffer,
          name: `${name || "Custom Template"}.pdf`,
          autoActivate: true,
        })
        .toPromise();
      window.setTimeout(() => {
        const zoom = registry.getPlugin<ZoomPlugin>("zoom")?.provides();
        zoom?.requestZoom("fit-width" as never);
      }, 150);
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Failed to render preview."
      );
    } finally {
      setPreviewLoading(false);
    }
  }, [
    appearance,
    baseDesignId,
    layoutConfig,
    name,
    previewMode,
    previewProjectId,
    sectionOrder,
    selectors,
  ]);

  useEffect(() => {
    if (!open || !registryRef.current || !baseDesignId) return;
    const t = window.setTimeout(() => {
      void loadPreviewPdf();
    }, 250);
    return () => window.clearTimeout(t);
  }, [open, baseDesignId, previewMode, previewProjectId, loadPreviewPdf]);

  if (!open) return null;

  const moveSelector = (id: string, delta: -1 | 1) => {
    const idx = sectionOrder.indexOf(id);
    if (idx === -1) return;
    const target = idx + delta;
    if (target < 0 || target >= sectionOrder.length) return;
    const next = [...sectionOrder];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setSectionOrder(next);
  };

  const toggleSelector = (id: string) => {
    setSelectors((prev) =>
      prev.map((s) => (s.id === id ? { ...s, included: !s.included } : s))
    );
    if (id === "clarifications") {
      setLayoutConfig((c) => ({
        ...c,
        includeClarifications: !c.includeClarifications,
      }));
    } else if (id === "checklist") {
      setLayoutConfig((c) => ({ ...c, includeChecklist: !c.includeChecklist }));
    } else if (id === "evidence") {
      setLayoutConfig((c) => ({ ...c, includeEvidence: !c.includeEvidence }));
    } else if (id === "statistics") {
      setLayoutConfig((c) => ({
        ...c,
        includeStatistics: !c.includeStatistics,
      }));
    } else if (id === "custom_sections") {
      setLayoutConfig((c) => ({
        ...c,
        includeCustomSections: !c.includeCustomSections,
      }));
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setSaveError("Please enter a template name.");
      return;
    }
    if (!baseDesignId) {
      setSaveError("Please select a supported base design.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const saved = editingTemplate
        ? await updateCustomTemplateApi(editingTemplate.id, {
            name: name.trim(),
            description: description.trim(),
            informationSelectors: selectors,
            sectionOrder,
            appearance: appearance ?? undefined,
            layoutConfiguration: layoutConfig,
          })
        : await createCustomTemplateApi({
            name: name.trim(),
            description: description.trim() || undefined,
            baseDesignId,
            informationSelectors: selectors,
            sectionOrder,
            appearance: appearance ?? undefined,
            layoutConfiguration: layoutConfig,
          });
      onSaved(saved);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save custom template."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="custom-template-designer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4"
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border-2 border-ink bg-cream shadow-sticker">
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-ink bg-cream-2 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Sparkles size={18} className="text-ink" />
            <div>
              <h2 className="font-display text-2xl uppercase leading-none text-ink">
                {editingTemplate
                  ? `Edit Custom Template: ${editingTemplate.name}`
                  : "Custom Template Designer"}
              </h2>
              <p className="font-ui text-xs text-ink/70 mt-0.5">
                Configure reusable, project-independent information selectors, layout options, and appearance.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="ctd-close-btn"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-white hover:bg-haldi"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left Configuration Column */}
          <div className="flex min-h-0 flex-col border-b-2 lg:border-b-0 lg:border-r-2 border-ink bg-white lg:col-span-5">
            {/* Name & Description */}
            <div className="space-y-2 border-b border-ink/15 p-4">
              <div>
                <label className="font-mono text-[10px] font-bold uppercase text-ink/70">
                  Template Name *
                </label>
                <input
                  type="text"
                  data-testid="ctd-name-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Executive SaaS Discovery Brief"
                  className="mt-1 h-9 w-full rounded border-2 border-ink/35 bg-white px-2.5 font-ui text-xs font-semibold text-ink focus:border-ink focus:outline-none"
                />
              </div>
              <div>
                <label className="font-mono text-[10px] font-bold uppercase text-ink/70">
                  Description
                </label>
                <input
                  type="text"
                  data-testid="ctd-desc-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional reusable description..."
                  className="mt-1 h-8 w-full rounded border border-ink/25 bg-white px-2.5 font-ui text-xs text-ink focus:border-ink focus:outline-none"
                />
              </div>
            </div>

            {/* Designer Tabs */}
            <div className="flex border-b border-ink/15 bg-cream-2 px-3 pt-2 gap-1">
              <button
                type="button"
                data-testid="ctd-tab-design"
                onClick={() => setTab("design")}
                className={cn(
                  "rounded-t border border-b-0 px-3 py-1.5 font-mono text-[10px] font-bold uppercase",
                  tab === "design"
                    ? "border-ink bg-white text-ink"
                    : "border-transparent text-ink/65 hover:text-ink"
                )}
              >
                1. Base Design
              </button>
              <button
                type="button"
                data-testid="ctd-tab-information"
                onClick={() => setTab("information")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-t border border-b-0 px-3 py-1.5 font-mono text-[10px] font-bold uppercase",
                  tab === "information"
                    ? "border-ink bg-white text-ink"
                    : "border-transparent text-ink/65 hover:text-ink"
                )}
              >
                <SlidersHorizontal size={11} /> 2. Information
              </button>
              <button
                type="button"
                data-testid="ctd-tab-appearance"
                onClick={() => setTab("appearance")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-t border border-b-0 px-3 py-1.5 font-mono text-[10px] font-bold uppercase",
                  tab === "appearance"
                    ? "border-ink bg-white text-ink"
                    : "border-transparent text-ink/65 hover:text-ink"
                )}
              >
                <Palette size={11} /> 3. Appearance
              </button>
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {tab === "design" && (
                <div className="space-y-3">
                  <p className="font-ui text-xs text-ink/75">
                    Select an immutable professional base design. Only designs with complete deterministic content mapping are creation-ready.
                  </p>
                  {designs.map((d) => {
                    const supported = d.creationSupported;
                    const selected = d.id === baseDesignId;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={!supported || Boolean(editingTemplate)}
                        data-testid={`ctd-base-design-${d.id}`}
                        onClick={() => {
                          setBaseDesignId(d.id);
                          setAppearance({ ...d.defaultStyling });
                        }}
                        className={cn(
                          "flex w-full items-start justify-between gap-2 rounded-lg border-2 p-3 text-left transition-all",
                          selected
                            ? "border-ink bg-haldi/35"
                            : "border-ink/20 bg-white hover:border-ink/60",
                          (!supported || Boolean(editingTemplate)) &&
                            "opacity-55 cursor-not-allowed"
                        )}
                      >
                        <div>
                          <p className="font-display text-lg uppercase text-ink">
                            {d.name}
                          </p>
                          <p className="font-mono text-[10px] text-ink/65">
                            v{d.version} · {d.designCategory} ·{" "}
                            {supported ? "Creation-Ready" : "Preview Only"}
                          </p>
                        </div>
                        {selected && <Check size={16} className="text-ink shrink-0" />}
                      </button>
                    );
                  })}

                  <div className="rounded-lg border border-ink/20 bg-cream p-3 space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink">
                      Compatible Cover & TOC Variants
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block font-mono text-[10px] text-ink/80">
                        <span>Cover Variant</span>
                        <select
                          value={layoutConfig.coverVariant || "Title page 1"}
                          onChange={(e) =>
                            setLayoutConfig((c) => ({
                              ...c,
                              coverVariant: e.target.value,
                            }))
                          }
                          className="mt-1 h-7 w-full rounded border border-ink/30 bg-white px-1.5 text-xs"
                        >
                          <option value="Title page 1">Title Page 1</option>
                          <option value="Title page 2">Title Page 2</option>
                        </select>
                      </label>
                      <label className="block font-mono text-[10px] text-ink/80">
                        <span>TOC Variant</span>
                        <select
                          value={layoutConfig.tocVariant || "Table of contents 1"}
                          onChange={(e) =>
                            setLayoutConfig((c) => ({
                              ...c,
                              tocVariant: e.target.value,
                            }))
                          }
                          className="mt-1 h-7 w-full rounded border border-ink/30 bg-white px-1.5 text-xs"
                        >
                          <option value="Table of contents 1">TOC Style 1</option>
                          <option value="Table of contents 2">TOC Style 2</option>
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {tab === "information" && (
                <div className="space-y-2">
                  <p className="font-ui text-xs text-ink/75">
                    Toggle reusable semantic selectors and order them. When applied to any project, these selectors bind deterministically to that project's records.
                  </p>
                  {orderedSelectors.map((sel, idx) => (
                    <div
                      key={sel.id}
                      data-testid={`ctd-selector-${sel.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-ink/20 bg-cream/60 px-3 py-2"
                    >
                      <label className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sel.included}
                          onChange={() => toggleSelector(sel.id)}
                          className="h-4 w-4 accent-ink"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-ui text-xs font-bold text-ink">
                            {sel.label}
                          </p>
                          <p className="font-mono text-[9px] text-ink/60 uppercase">
                            {sel.kind.replace("_", " ")}
                            {sel.classificationFilter?.length
                              ? ` · ${sel.classificationFilter.join(", ")}`
                              : ""}
                          </p>
                        </div>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          data-testid={`ctd-move-up-${sel.id}`}
                          onClick={() => moveSelector(sel.id, -1)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-ink/25 bg-white hover:bg-haldi disabled:opacity-35"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedSelectors.length - 1}
                          data-testid={`ctd-move-down-${sel.id}`}
                          onClick={() => moveSelector(sel.id, 1)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-ink/25 bg-white hover:bg-haldi disabled:opacity-35"
                        >
                          <ArrowDown size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === "appearance" && appearance && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["primaryColor", "Primary Color"],
                        ["secondaryColor", "Secondary Color"],
                        ["accentColor", "Accent Color"],
                        ["headingColor", "Heading Color"],
                        ["bodyTextColor", "Body Text Color"],
                        ["backgroundColor", "Page Background"],
                        ["tableHeaderColor", "Table Header"],
                        ["tableBorderColor", "Table Border"],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between rounded border border-ink/20 bg-cream/50 px-2.5 py-1.5 font-mono text-[10px] font-bold text-ink"
                      >
                        <span>{label}</span>
                        <input
                          type="color"
                          data-testid={`ctd-color-${key}`}
                          value={appearance[key]}
                          onChange={(e) =>
                            setAppearance((prev) =>
                              prev ? { ...prev, [key]: e.target.value } : prev
                            )
                          }
                          className="h-6 w-8 cursor-pointer border border-ink/30 bg-white p-0"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block font-mono text-[10px] font-bold text-ink">
                      <span>Heading Font</span>
                      <FontPicker label="Heading font" family={appearance.headingFont} selection={appearance.headingFontSelection}
                        local={["Outfit", "Roboto", "Fira Sans", "Inter", "Georgia", "Consolas"].map((value) => ({ label: value, value }))}
                        onChange={(family, selection) => setAppearance((prev) => prev ? { ...prev, headingFont: family, headingFontSelection: selection } : prev)} />
                    </label>
                    <label className="block font-mono text-[10px] font-bold text-ink">
                      <span>Body Font</span>
                      <FontPicker label="Body font" family={appearance.bodyFont} selection={appearance.bodyFontSelection}
                        local={["Outfit", "Roboto", "Fira Sans", "Inter", "Georgia", "Consolas"].map((value) => ({ label: value, value }))}
                        onChange={(family, selection) => setAppearance((prev) => prev ? { ...prev, bodyFont: family, bodyFontSelection: selection } : prev)} />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block font-mono text-[10px] font-bold text-ink">
                      <span>Body (pt)</span>
                      <input
                        type="number"
                        min={8}
                        max={16}
                        value={appearance.bodySizePt}
                        onChange={(e) =>
                          setAppearance((prev) =>
                            prev
                              ? { ...prev, bodySizePt: Number(e.target.value) || 10 }
                              : prev
                          )
                        }
                        className="mt-1 h-8 w-full rounded border border-ink/30 bg-white px-2 text-xs"
                      />
                    </label>
                    <label className="block font-mono text-[10px] font-bold text-ink">
                      <span>Line Height</span>
                      <input
                        type="number"
                        step={0.1}
                        min={1.1}
                        max={2}
                        value={appearance.lineHeight}
                        onChange={(e) =>
                          setAppearance((prev) =>
                            prev
                              ? { ...prev, lineHeight: Number(e.target.value) || 1.4 }
                              : prev
                          )
                        }
                        className="mt-1 h-8 w-full rounded border border-ink/30 bg-white px-2 text-xs"
                      />
                    </label>
                    <label className="block font-mono text-[10px] font-bold text-ink">
                      <span>Margins (mm)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={appearance.marginMm}
                        onChange={(e) =>
                          setAppearance((prev) =>
                            prev
                              ? { ...prev, marginMm: Number(e.target.value) || 0 }
                              : prev
                          )
                        }
                        className="mt-1 h-8 w-full rounded border border-ink/30 bg-white px-2 text-xs"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Preview Column */}
          <div className="flex min-h-0 flex-col bg-[#D5D2CB] lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/20 bg-cream px-4 py-2">
              <div className="inline-flex rounded border border-ink bg-white p-0.5">
                <button
                  type="button"
                  data-testid="ctd-preview-sample-btn"
                  onClick={() => setPreviewMode("sample")}
                  className={cn(
                    "rounded px-2.5 py-1 font-mono text-[10px] font-bold uppercase",
                    previewMode === "sample"
                      ? "bg-ink text-cream"
                      : "text-ink/70 hover:text-ink"
                  )}
                >
                  Sample Preview
                </button>
                <button
                  type="button"
                  data-testid="ctd-preview-project-btn"
                  onClick={() => setPreviewMode("project")}
                  className={cn(
                    "rounded px-2.5 py-1 font-mono text-[10px] font-bold uppercase",
                    previewMode === "project"
                      ? "bg-ink text-cream"
                      : "text-ink/70 hover:text-ink"
                  )}
                >
                  My Project Preview
                </button>
              </div>

              <div className="flex items-center gap-2">
                {previewMode === "project" && (
                  <select
                    aria-label="Preview Project"
                    data-testid="ctd-preview-project-select"
                    value={previewProjectId}
                    onChange={(e) => setPreviewProjectId(e.target.value)}
                    className="h-7 rounded border border-ink/30 bg-white px-2 font-mono text-[10px] font-bold text-ink"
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
                  data-testid="ctd-refresh-preview-btn"
                  onClick={() => void loadPreviewPdf()}
                  className="inline-flex h-7 items-center gap-1 rounded border border-ink bg-white px-2.5 font-mono text-[10px] font-bold uppercase hover:bg-haldi"
                >
                  <Eye size={11} /> Refresh Preview
                </button>
              </div>
            </div>

            {previewError && (
              <div className="bg-[#FFD9C2] px-3 py-1.5 font-mono text-[11px] font-bold text-ink border-b border-ink">
                {previewError}
              </div>
            )}

            <div className="relative min-h-0 flex-1">
              {previewLoading && (
                <div className="absolute right-4 top-3 z-20 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold shadow-sticker">
                  <Loader2 size={12} className="animate-spin" />
                  <span>Rendering preview...</span>
                </div>
              )}
              <PDFViewer
                config={{
                  wasmUrl: "/pdfium.wasm",
                  worker: false,
                  fontFallback: null,
                  fonts: { ui: null, signature: null },
                  theme: { preference: "light" },
                  tabBar: "never",
                }}
                style={{ width: "100%", height: "100%" }}
                onReady={(registry) => {
                  registryRef.current = registry;
                  void loadPreviewPdf();
                }}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink bg-cream-2 px-5 py-3">
          <div className="text-xs font-bold text-red-700">{saveError}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border-2 border-ink bg-white px-4 py-1.5 font-mono text-xs font-bold uppercase text-ink hover:bg-cream"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              data-testid="ctd-save-btn"
              onClick={() => void handleSave()}
              className="br-btn br-btn-haldi px-5 py-1.5 text-xs font-bold disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save size={13} />{" "}
                  {editingTemplate ? "Save Changes" : "Save Custom Template"}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
