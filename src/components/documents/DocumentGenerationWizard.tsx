import { DesignThumbnail } from "./DesignThumbnail";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Info,
  Loader2,
  Palette,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { DocumentArrangementPanel } from "@/components/documents/DocumentArrangementPanel";
import { useProjects } from "@/context/ProjectContext";
import {
  VisualDocumentCreateError,
  buildDefaultArrangementFromData,
  createCustomTemplateApi,
  createVisualDocumentApi,
  fetchProjectDocumentDataApi,
  fetchProjectVisualPreviewPdf,
  fetchVisualDesignPreviewPdf,
  listCustomTemplatesApi,
  listVisualDesignsApi,
  resolveCustomTemplateForProjectApi,
  type CustomVisualTemplateDto,
  type DesignCustomizationValuesDto,
  type DocumentArrangementDto,
  type DocumentDto,
  type ProjectDocumentDataDto,
  type VisualDesignPresetDto,
  type VisualDocumentTemplateDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

interface DocumentGenerationWizardProps {
  open: boolean;
  onClose: () => void;
  initialProjectId?: string | null;
  initialTemplateId?: string | null;
  initialCustomTemplateId?: string | null;
  onGenerated?: (doc: DocumentDto) => void;
}

const SELECTED_DESIGN_KEY = "briefready_selected_visual_design";

const WIZARD_CATEGORIES = [
  "All Designs",
  "Professional Collection",
  "My Templates",
  "Legacy Designs",
  "My Presets",
] as const;

type WizardCategory = (typeof WIZARD_CATEGORIES)[number];

export const DocumentGenerationWizard: React.FC<
  DocumentGenerationWizardProps
> = ({
  open,
  onClose,
  initialProjectId,
  initialTemplateId,
  initialCustomTemplateId,
  onGenerated,
}) => {
  const navigate = useNavigate();
  const { projects, activeProjectId } = useProjects();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || activeProjectId || projects[0]?.id || ""
  );

  const [designs, setDesigns] = useState<VisualDocumentTemplateDto[]>([]);
  const [presets, setPresets] = useState<VisualDesignPresetDto[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomVisualTemplateDto[]>([]);
  const [activeCustomTemplateId, setActiveCustomTemplateId] = useState<string | null>(
    null
  );
  const [customAppearance, setCustomAppearance] =
    useState<DesignCustomizationValuesDto | null>(null);
  const [templateWarnings, setTemplateWarnings] = useState<string[]>([]);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [saveTemplateNotice, setSaveTemplateNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<WizardCategory>("All Designs");
  const [search, setSearch] = useState("");
  const [selectedDesignId, setSelectedDesignId] = useState<string>("");
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  // Level 3: Project Document Data & Arrangement
  const [projectDocData, setProjectDocData] =
    useState<ProjectDocumentDataDto | null>(null);
  const [projectDocLoading, setProjectDocLoading] = useState(false);
  const [projectDocError, setProjectDocError] = useState<string | null>(null);
  const [arrangement, setArrangement] =
    useState<DocumentArrangementDto | null>(null);

  // Step 4: Live PDF Preview & Document Creation
  const [previewMode, setPreviewMode] = useState<"project" | "sample">(
    "project"
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewOpened, setPreviewOpened] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPageCount, setPreviewPageCount] = useState<number>(1);
  const [approvedPreview, setApprovedPreview] = useState<{
    fingerprint: string;
    contentHash: string;
    configHash: string | null;
  } | null>(null);
  const [documentTitle, setDocumentTitle] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>("");
  const registryRef = useRef<PluginRegistry | null>(null);
  const lastPreviewRef = useRef<{ buffer: ArrayBuffer; title: string } | null>(
    null
  );
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError(null);
    setCreateError(null);
    setStaleWarning(null);
    setApprovedPreview(null);
    setPreviewMode("project");
    setSelectedProjectId(
      initialProjectId || activeProjectId || projects[0]?.id || ""
    );

    let storedDesignId = "";
    let storedPresetId: string | null = null;
    let storedAppearance: DesignCustomizationValuesDto | null = null;
    try {
      const raw = localStorage.getItem(SELECTED_DESIGN_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          designId?: string;
          presetId?: string;
          customization?: DesignCustomizationValuesDto;
        };
        if (parsed.designId) storedDesignId = parsed.designId;
        if (parsed.presetId) storedPresetId = parsed.presetId;
        storedAppearance = parsed.customization ?? null;
      }
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    setLoading(true);
    setActiveCustomTemplateId(initialCustomTemplateId ?? null);
    setCustomAppearance(null);
    setTemplateWarnings([]);
    setSaveTemplateNotice(null);
    Promise.all([
      listVisualDesignsApi(),
      listCustomTemplatesApi().catch(() => ({
        templates: [],
        defaultSelectors: [],
      })),
    ])
      .then(([res, customRes]) => {
        if (cancelled) return;
        setDesigns(res.designs);
        setPresets(res.presets);
        setCustomTemplates(customRes.templates);
        if (initialCustomTemplateId) {
          const foundCt = customRes.templates.find(
            (t) => t.id === initialCustomTemplateId
          );
          if (foundCt) {
            setSelectedDesignId(foundCt.baseDesign.id);
            setSelectedPresetId(null);
            setCustomAppearance(foundCt.appearance);
            setCategory("My Templates");
            return;
          }
        }
        const preferred =
          (initialTemplateId &&
            res.designs.some((d) => d.id === initialTemplateId) &&
            initialTemplateId) ||
          (storedDesignId &&
            res.designs.some((d) => d.id === storedDesignId) &&
            storedDesignId) ||
          res.designs.find((d) => d.featured)?.id ||
          res.designs[0]?.id ||
          "";
        setSelectedDesignId(preferred);
        setSelectedPresetId(preferred === storedDesignId ? storedPresetId : null);
        if (preferred === storedDesignId && !storedPresetId) setCustomAppearance(storedAppearance);
      })
      .catch((err) => {
        if (!cancelled) setError(
          err instanceof Error ? err.message : "Failed to load visual designs."
        );
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [
    open,
    initialProjectId,
    initialTemplateId,
    initialCustomTemplateId,
  ]);

  useEffect(() => {
    if (!open || selectedProjectId) return;
    const fallbackProjectId =
      initialProjectId || activeProjectId || projects[0]?.id || "";
    if (fallbackProjectId) {
      setSelectedProjectId(fallbackProjectId);
    }
  }, [open, selectedProjectId, initialProjectId, activeProjectId, projects]);

  // Load project document data whenever selectedProjectId changes while open
  useEffect(() => {
    if (!open || !selectedProjectId) return;
    const controller = new AbortController();
    setProjectDocData(null);
    setArrangement(null);
    setProjectDocLoading(true);
    setProjectDocError(null);
    setTemplateWarnings([]);
    fetchProjectDocumentDataApi(selectedProjectId, controller.signal)
      .then(async (data) => {
        if (controller.signal.aborted) return;
        setProjectDocData(data);
        if (activeCustomTemplateId) {
          try {
            const resolved = await resolveCustomTemplateForProjectApi(
              activeCustomTemplateId,
              selectedProjectId
            );
            if (controller.signal.aborted) return;
            setArrangement(resolved.arrangement);
            setCustomAppearance(resolved.appearance);
            setSelectedDesignId(resolved.template.baseDesign.id);
            setTemplateWarnings(resolved.warnings);
            return;
          } catch {
            // Fall back to default arrangement if resolution fails
          }
        }
        setTemplateWarnings([]);
        setArrangement(buildDefaultArrangementFromData(data));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setProjectDocData(null);
        setArrangement(null);
        setProjectDocError(
          err instanceof Error ? err.message : "Failed to load project data."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setProjectDocLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [open, selectedProjectId, activeCustomTemplateId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const selectedDesign = useMemo(
    () => designs.find((d) => d.id === selectedDesignId) ?? null,
    [designs, selectedDesignId]
  );

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) ?? null,
    [presets, selectedPresetId]
  );

  const filteredDesigns = useMemo(() => {
    if (category === "My Presets" || category === "My Templates") return [];
    const q = search.trim().toLowerCase();
    return designs.filter((d) => {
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
    if (category !== "My Presets") return [];
    const q = search.trim().toLowerCase();
    return presets.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.designId.toLowerCase().includes(q)
    );
  }, [presets, category, search]);

  const persistSelectedDesign = (
    design: VisualDocumentTemplateDto,
    preset?: VisualDesignPresetDto | null
  ) => {
    const keepAppearance = design.id === selectedDesignId && !preset && !selectedPresetId;
    setSelectedDesignId(design.id);
    setSelectedPresetId(preset?.id ?? null);
    if (!keepAppearance) setCustomAppearance(null);
    try {
      localStorage.setItem(
        SELECTED_DESIGN_KEY,
        JSON.stringify({
          designId: design.id,
          designName: design.name,
          presetId: preset?.id,
          customization: preset?.customization ?? (keepAppearance ? customAppearance : null) ?? design.defaultStyling,
        })
      );
    } catch {
      // ignore storage errors
    }
  };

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
      setPreviewOpened(true);
      const zoomPlugin = registry.getPlugin<ZoomPlugin>("zoom")?.provides();
      zoomPlugin?.requestZoom("fit-page" as never);
    },
    []
  );

  const currentPreviewFingerprint = useMemo(() => {
    const effectiveCustomization =
      customAppearance ?? selectedPreset?.customization ?? null;
    return JSON.stringify({
      previewMode,
      projectId: projectDocData?.project.id ?? selectedProjectId,
      projectUpdatedAt: projectDocData?.project.updatedAt ?? "",
      briefVersion: projectDocData?.brief?.currentVersionNumber ?? 0,
      designId: selectedDesign?.id ?? selectedDesignId,
      designVersion: selectedDesign?.version ?? "",
      presetId: selectedPresetId ?? "",
      customization: effectiveCustomization,
      arrangement,
    });
  }, [
    previewMode,
    projectDocData?.project.id,
    projectDocData?.project.updatedAt,
    projectDocData?.brief?.currentVersionNumber,
    selectedProjectId,
    selectedDesign?.id,
    selectedDesign?.version,
    selectedDesignId,
    selectedPresetId,
    selectedPreset?.customization,
    customAppearance,
    arrangement,
  ]);

  const currentFingerprintRef = useRef<string>(currentPreviewFingerprint);
  currentFingerprintRef.current = currentPreviewFingerprint;

  const loadLivePreview = useCallback(async () => {
    if (!selectedDesign) return;
    previewAbortRef.current?.abort();
    const ctrl = new AbortController();
    previewAbortRef.current = ctrl;
    const seq = ++previewSeqRef.current;
    const requestFingerprint = currentFingerprintRef.current;

    setPreviewLoading(true);
    setPreviewOpened(false);
    setPreviewError(null);
    setCreateError(null);
    setStaleWarning(null);
    try {
      const customization =
        customAppearance ?? selectedPreset?.customization ?? null;
      let res: {
        buffer: ArrayBuffer;
        pageCount: number;
        contentHash?: string | null;
        configHash?: string | null;
      };
      if (previewMode === "project") {
        if (!projectDocData || projectDocData.project.id !== selectedProjectId || !arrangement) return;
        res = await fetchProjectVisualPreviewPdf(
          selectedDesign.id,
          projectDocData.project.id,
          arrangement,
          customization,
          ctrl.signal
        );
        if (
          ctrl.signal.aborted ||
          seq !== previewSeqRef.current ||
          currentFingerprintRef.current !== requestFingerprint
        ) {
          return;
        }
        if (res.contentHash) {
          setApprovedPreview({
            fingerprint: requestFingerprint,
            contentHash: res.contentHash,
            configHash: res.configHash ?? null,
          });
        } else {
          setApprovedPreview(null);
        }
        idempotencyKeyRef.current = `vdoc_${selectedDesign.id}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        setDocumentTitle((prev) =>
          prev.trim() ? prev : projectDocData.project.name
        );
      } else {
        res = await fetchVisualDesignPreviewPdf(
          selectedDesign.id,
          customization,
          ctrl.signal
        );
        if (
          ctrl.signal.aborted ||
          seq !== previewSeqRef.current ||
          currentFingerprintRef.current !== requestFingerprint
        ) {
          return;
        }
        setApprovedPreview(null);
      }
      if (
        ctrl.signal.aborted ||
        seq !== previewSeqRef.current ||
        currentFingerprintRef.current !== requestFingerprint
      ) {
        return;
      }
      setPreviewPageCount(res.pageCount);
      const previewTitle = selectedProject?.name || selectedDesign.name;
      lastPreviewRef.current = { buffer: res.buffer, title: previewTitle };
      // Rendering and fingerprint approval are complete. Opening the bytes in
      // the PDF viewer is separate from the server preview request.
      setPreviewLoading(false);
      if (registryRef.current) {
        void openBufferInPreview(
          registryRef.current,
          res.buffer,
          previewTitle
        ).catch((error: unknown) => {
          if (!ctrl.signal.aborted && seq === previewSeqRef.current) {
            setPreviewError(error instanceof Error ? error.message : "Failed to display preview.");
          }
        });
      }
    } catch (err) {
      if (ctrl.signal.aborted || seq !== previewSeqRef.current) return;
      setApprovedPreview(null);
      setPreviewError(
        err instanceof Error ? err.message : "Failed to render live preview."
      );
    } finally {
      if (seq === previewSeqRef.current) {
        setPreviewLoading(false);
      }
    }
  }, [
    selectedDesign,
    selectedPreset,
    customAppearance,
    previewMode,
    projectDocData,
    arrangement,
    selectedProject?.name,
    openBufferInPreview,
  ]);

  const hasMatchingApprovedPreview = Boolean(
    approvedPreview &&
      approvedPreview.fingerprint === currentPreviewFingerprint &&
      approvedPreview.contentHash
  );

  const designSupportsCreation = Boolean(
    selectedDesign?.creationSupported
  );

  const canCreateDocument =
    step === 4 &&
    previewMode === "project" &&
    designSupportsCreation &&
    Boolean(
      projectDocData &&
        projectDocData.project.id === selectedProjectId &&
        arrangement &&
        hasMatchingApprovedPreview
    ) &&
    !projectDocLoading &&
    !previewLoading &&
    !creating;

  const handleCreateDocument = async () => {
    if (
      !selectedDesign ||
      !projectDocData ||
      !arrangement ||
      !hasMatchingApprovedPreview ||
      !approvedPreview ||
      creating
    ) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    setStaleWarning(null);
    try {
      const { document } = await createVisualDocumentApi({
        projectId: projectDocData.project.id,
        designId: selectedDesign.id,
        title: documentTitle.trim() || projectDocData.project.name,
        arrangement,
        customization: customAppearance ?? selectedPreset?.customization ?? null,
        expectedContentHash: approvedPreview.contentHash,
        expectedConfigHash: approvedPreview.configHash,
        idempotencyKey: idempotencyKeyRef.current || undefined,
      });
      idempotencyKeyRef.current = "";
      onGenerated?.(document);
      onClose();
      navigate(`/app/documents/${document.id}`);
    } catch (err) {
      if (err instanceof VisualDocumentCreateError && err.code === "PREVIEW_STALE") {
        setApprovedPreview(null);
        setStaleWarning(err.message);
      } else {
        setCreateError(
          err instanceof Error ? err.message : "Failed to create document."
        );
      }
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    if (!open || step !== 4) return;
    const timer = window.setTimeout(() => {
      void loadLivePreview();
    }, 350);
    return () => {
      window.clearTimeout(timer);
      previewAbortRef.current?.abort();
      lastPreviewRef.current = null;
    };
  }, [open, step, loadLivePreview]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Visual Document Workflow"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border-2 border-ink bg-[#F7F4EB] shadow-card">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-ink/15 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink text-cream">
              <Sparkles size={16} />
            </div>
            <div>
              <h2 className="font-display text-xl uppercase tracking-tight text-ink">
                Visual Document Workflow
              </h2>
              <p className="text-xs text-ink/60">
                Step {step} of 4 &middot;{" "}
                {step === 1
                  ? "Select Project"
                  : step === 2
                  ? "Select & Arrange Information"
                  : step === 3
                  ? "Select Visual Design"
                  : "Live Project Preview"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              previewAbortRef.current?.abort();
              onClose();
            }}
            aria-label="Close wizard"
            className="rounded-lg p-1.5 text-ink/60 hover:bg-ink/5 hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-2 border-b border-ink/10 bg-[#FAF8F4] px-6 py-2.5 text-xs overflow-x-auto">
          {[
            { n: 1, label: "1. Project" },
            { n: 2, label: "2. Information" },
            { n: 3, label: "3. Visual Design" },
            { n: 4, label: "4. Live Preview" },
          ].map((s, idx) => (
            <React.Fragment key={s.n}>
              <button
                type="button"
                disabled={s.n > step && s.n !== 2 && s.n !== 3}
                onClick={() => {
                  if (s.n <= step) setStep(s.n as 1 | 2 | 3 | 4);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors",
                  step === s.n
                    ? "bg-ink text-cream"
                    : step > s.n
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-ink/5 text-ink/50"
                )}
              >
                {step > s.n && <Check size={12} />}
                {s.label}
              </button>
              {idx < 3 && <span className="text-ink/25">/</span>}
            </React.Fragment>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Step 1: Select Project */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Which project’s information would you like to preview?
                </h3>
                <p className="text-xs text-ink/60">
                  Visual designs are independent of project domain — any design
                  works with any project.
                </p>
              </div>
              {projects.length === 0 ? (
                <div className="rounded-lg border border-dashed border-ink/25 bg-white p-8 text-center text-sm text-ink/60">
                  No projects found. Create a project first.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {projects.map((p) => {
                    const active = p.id === selectedProjectId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProjectId(p.id)}
                        className={cn(
                          "flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all",
                          active
                            ? "border-ink bg-white ring-2 ring-ink shadow-sm"
                            : "border-ink/15 bg-white hover:border-ink/40"
                        )}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-semibold text-ink">
                            {p.name}
                          </span>
                          {active && (
                            <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-medium text-cream">
                              Selected
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-ink/60">
                          {p.client_name || "No client"} &middot;{" "}
                          {p.status_label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedProject && projectDocData && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
                  Project data loaded:{" "}
                  <strong>{projectDocData.requirements.length}</strong>{" "}
                  requirements,{" "}
                  <strong>{projectDocData.clarifications.length}</strong>{" "}
                  clarifications,{" "}
                  <strong>{projectDocData.checklist.length}</strong>{" "}
                  checklist items.
                </div>
              )}
            </div>
          )}

          {/* Step 2: Select & Arrange Information */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Select & Arrange Project Information
                </h3>
                <p className="text-xs text-ink/60">
                  Retrieved directly from{" "}
                  <code>ProjectDocumentDataService</code> for{" "}
                  <strong>{selectedProject?.name}</strong>. Exact wording and
                  statuses are preserved without AI rewriting.
                </p>
              </div>

              {projectDocLoading ? (
                <div className="flex items-center justify-center py-12 text-sm text-ink/60">
                  <Loader2 size={18} className="mr-2 animate-spin" />
                  Loading project document data...
                </div>
              ) : projectDocError ? (
                <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700">
                  {projectDocError}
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
                    selectedDesign?.id.startsWith("fig_white_paper")
                      ? ["Title page 1", "Title page 2"]
                      : undefined
                  }
                />
              ) : null}
            </div>
          )}

          {/* Step 3: Visual Template Gallery */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {WIZARD_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={cn(
                        "rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase transition-colors",
                        category === cat
                          ? "border-ink bg-ink text-cream"
                          : "border-ink/20 bg-white text-ink hover:border-ink/50"
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink/45"
                  />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search visual designs..."
                    className="w-full rounded-lg border border-ink/25 bg-white pl-8 pr-3 py-1.5 text-xs text-ink focus:outline-none focus:border-ink"
                  />
                </div>
              </div>

              {templateWarnings.length > 0 && (
                <div
                  data-testid="wizard-template-warnings"
                  className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <p className="font-semibold">Template Binding Notices:</p>
                  <ul className="mt-1 list-disc pl-4">
                    {templateWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-12 text-sm text-ink/60">
                  <Loader2 size={18} className="mr-2 animate-spin" />
                  Loading Visual Template Gallery...
                </div>
              ) : category === "My Templates" ? (
                customTemplates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-ink/25 bg-white p-8 text-center text-xs text-ink/60">
                    No reusable custom templates yet. Create one in Template Gallery or click &ldquo;Save as Custom Template&rdquo; below.
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {customTemplates.map((ct) => {
                      const baseDesign = designs.find(
                        (d) => d.id === ct.baseDesign.id
                      );
                      if (!baseDesign) return null;
                      const active = activeCustomTemplateId === ct.id;
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          data-testid={`wizard-custom-template-${ct.id}`}
                          onClick={async () => {
                            setActiveCustomTemplateId(ct.id);
                            setSelectedDesignId(ct.baseDesign.id);
                            setSelectedPresetId(null);
                            setCustomAppearance(ct.appearance);
                            if (selectedProjectId) {
                              const resolved =
                                await resolveCustomTemplateForProjectApi(
                                  ct.id,
                                  selectedProjectId
                                );
                              setArrangement(resolved.arrangement);
                              setTemplateWarnings(resolved.warnings);
                            }
                          }}
                          className={cn(
                            "flex flex-col overflow-hidden rounded-xl border bg-white text-left transition-all",
                            active
                              ? "border-ink ring-2 ring-ink shadow-md"
                              : "border-ink/15 hover:border-ink/45"
                          )}
                        >
                          <div className="grid grid-cols-2 gap-1.5 bg-[#EFECE3] p-2">
                            <DesignThumbnail
                              url={baseDesign.previewAssets.coverThumbnail}
                              alt={`${ct.name} cover`}
                              className="h-28 w-full rounded border border-ink/15"
                            />
                            <DesignThumbnail
                              url={
                                baseDesign.previewAssets
                                  .interiorThumbnails[0] ||
                                baseDesign.previewAssets.coverThumbnail
                              }
                              alt={`${ct.name} interior`}
                              className="h-28 w-full rounded border border-ink/15"
                            />
                          </div>
                          <div className="p-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs text-ink truncate">
                                {ct.name}
                              </span>
                              {active && <Check size={13} className="text-ink" />}
                            </div>
                            <p className="text-[11px] text-ink/60 truncate">
                              Base: {baseDesign.name}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : category === "My Presets" ? (
                filteredPresets.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-ink/25 bg-white p-8 text-center text-xs text-ink/60">
                    No saved appearance presets yet. You can customize any
                    design and save a preset in Template Gallery.
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredPresets.map((preset) => {
                      const baseDesign = designs.find(
                        (d) => d.id === preset.designId
                      );
                      if (!baseDesign) return null;
                      const active =
                        selectedDesignId === baseDesign.id &&
                        selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            persistSelectedDesign(baseDesign, preset)
                          }
                          className={cn(
                            "flex flex-col overflow-hidden rounded-xl border bg-white text-left transition-all",
                            active
                              ? "border-ink ring-2 ring-ink shadow-md"
                              : "border-ink/15 hover:border-ink/45"
                          )}
                        >
                          <div className="grid grid-cols-2 gap-1.5 bg-[#EFECE3] p-2">
                            <DesignThumbnail
                              url={baseDesign.previewAssets.coverThumbnail}
                              alt={`${preset.name} cover`}
                              className="h-28 w-full rounded border border-ink/15"
                            />
                            <DesignThumbnail
                              url={
                                baseDesign.previewAssets
                                  .interiorThumbnails[0] ||
                                baseDesign.previewAssets.coverThumbnail
                              }
                              alt={`${preset.name} interior`}
                              className="h-28 w-full rounded border border-ink/15"
                            />
                          </div>
                          <div className="p-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs text-ink truncate">
                                {preset.name}
                              </span>
                              {active && (
                                <Check
                                  size={14}
                                  className="shrink-0 text-emerald-700"
                                />
                              )}
                            </div>
                            <p className="text-[11px] text-ink/60 truncate">
                              Base: {baseDesign.name}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredDesigns.map((d) => {
                    const active =
                      selectedDesignId === d.id && !selectedPresetId;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => persistSelectedDesign(d, null)}
                        className={cn(
                          "flex flex-col overflow-hidden rounded-xl border bg-white text-left transition-all",
                          active
                            ? "border-ink ring-2 ring-ink shadow-md"
                            : "border-ink/15 hover:border-ink/45"
                        )}
                      >
                        <div className="grid grid-cols-2 gap-1.5 bg-[#EFECE3] p-2">
                          <DesignThumbnail
                            url={d.previewAssets.coverThumbnail}
                            alt={`${d.name} cover preview`}
                            className="h-28 w-full rounded border border-ink/15"
                          />
                          <DesignThumbnail
                            url={
                              d.previewAssets.interiorThumbnails[0] ||
                              d.previewAssets.coverThumbnail
                            }
                            alt={`${d.name} interior preview`}
                            className="h-28 w-full rounded border border-ink/15"
                          />
                        </div>
                        <div className="p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-xs text-ink truncate">
                              {d.name}
                            </span>
                            {active && (
                              <Check
                                size={14}
                                className="shrink-0 text-emerald-700"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-ink/5 px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink/70">
                              {d.designCategory}
                            </span>
                            {d.featured && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-900">
                                Original
                              </span>
                            )}
                          </div>
                          <p className="line-clamp-2 text-[11px] text-ink/60">
                            {d.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Step 4: Live Project Preview */}
          {step === 4 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-md border border-ink bg-white p-0.5">
                    <button
                      type="button"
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
                    <button
                      type="button"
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
                  </div>
                  <span className="font-mono text-[11px] text-ink/65">
                    {selectedDesign?.name} &middot; {previewPageCount} pages
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/app/templates");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/5"
                >
                  <Palette size={13} /> Open in Template Gallery
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex flex-1 min-w-[220px] items-center gap-2 rounded-lg border border-ink/20 bg-white px-3 py-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/60 shrink-0">
                    Document Title
                  </span>
                  <input
                    type="text"
                    aria-label="Document Title"
                    value={documentTitle}
                    onChange={(e) => setDocumentTitle(e.target.value)}
                    placeholder={selectedProject?.name || "Untitled Document"}
                    className="w-full bg-transparent text-xs font-semibold text-ink focus:outline-none"
                  />
                </label>
              </div>

              <div className="relative h-[400px] w-full overflow-hidden rounded-xl border border-ink/25 bg-[#D5D2CB]">
                {(previewLoading || previewError || !previewOpened) && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-cream/95 p-6 text-center">
                    {previewError ? (
                      <>
                        <div className="max-w-lg rounded-lg border-2 border-red-400 bg-red-50 px-4 py-3 text-left text-xs text-red-900">
                          {previewError}
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadLivePreview()}
                          className="rounded-lg border-2 border-ink bg-haldi px-3.5 py-1.5 font-ui text-xs font-bold text-ink hover:brightness-95"
                        >
                          Retry Live Preview
                        </button>
                      </>
                    ) : (
                      <>
                        <Loader2 size={28} className="animate-spin text-ink" />
                        <div>
                          <p className="font-display text-xl uppercase text-ink">
                            Rendering Live Preview...
                          </p>
                          <p className="mt-1 font-ui text-xs text-ink/70">
                            Applying layout, project content, and typography.
                          </p>
                        </div>
                      </>
                    )}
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
                    if (lastPreviewRef.current) {
                      void openBufferInPreview(
                        registry,
                        lastPreviewRef.current.buffer,
                        lastPreviewRef.current.title
                      );
                    }
                  }}
                />
              </div>

              {staleWarning && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                  <span>{staleWarning}</span>
                  <button
                    type="button"
                    onClick={() => void loadLivePreview()}
                    className="shrink-0 rounded-md border border-amber-700 bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-amber-900 hover:bg-amber-100"
                  >
                    Refresh Preview
                  </button>
                </div>
              )}

              {createError && (
                <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs text-red-800">
                  {createError}
                </div>
              )}

              {previewMode === "sample" ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-950">
                  <Info size={15} className="mt-0.5 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">
                      Sample Preview Cannot Be Saved as a Project Document
                    </p>
                    <p className="mt-0.5 text-amber-900/90">
                      Switch back to <strong>My Project Preview</strong> to save
                      this layout with your verified project information.
                    </p>
                  </div>
                </div>
              ) : !designSupportsCreation ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-950">
                  <Info size={15} className="mt-0.5 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">
                      Design Not Yet Enabled for Document Creation
                    </p>
                    <p className="mt-0.5 text-amber-900/90">
                      Deterministic document creation is currently enabled for{" "}
                      <strong>White Paper Template</strong>. Select White Paper
                      Template in Step 3 to save a persistent document.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-emerald-950">
                  <Check size={15} className="mt-0.5 shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-semibold">
                      Approved Preview Ready to Save
                    </p>
                    <p className="mt-0.5 text-emerald-900/90">
                      Clicking <strong>Create Document</strong> saves this exact
                      preview, arrangement, and editable Figma node structure
                      independently of future project edits.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-ink/15 bg-white px-6 py-3.5">
          <button
            type="button"
            onClick={() =>
              step === 1
                ? onClose()
                : setStep((s) => (s - 1) as 1 | 2 | 3 | 4)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink/20 px-3.5 py-2 text-xs font-medium text-ink hover:bg-ink/5"
          >
            <ArrowLeft size={14} /> {step === 1 ? "Cancel" : "Back"}
          </button>

          {step === 3 && selectedDesignId && arrangement && selectedProjectId && (
            <div className="flex items-center gap-2">
              {saveTemplateNotice && (
                <span className="text-xs font-semibold text-emerald-700">
                  {saveTemplateNotice}
                </span>
              )}
              <button
                type="button"
                disabled={
                  savingTemplate ||
                  !selectedDesign?.creationSupported
                }
                data-testid="wizard-save-as-template-btn"
                onClick={async () => {
                  const tplName = window.prompt(
                    "Name for reusable custom template:",
                    `${selectedDesign?.name || "Custom"} Template`
                  );
                  if (!tplName || !tplName.trim()) return;
                  setSavingTemplate(true);
                  setSaveTemplateNotice(null);
                  try {
                    const created = await createCustomTemplateApi({
                      name: tplName.trim(),
                      baseDesignId: selectedDesignId,
                      appearance:
                        customAppearance ??
                        selectedPreset?.customization ??
                        undefined,
                      extractFromProject: {
                        projectId: selectedProjectId,
                        arrangement,
                      },
                    });
                    setCustomTemplates((prev) => [created, ...prev]);
                    setSaveTemplateNotice(`Saved "${created.name}"`);
                  } finally {
                    setSavingTemplate(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink/30 bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-haldi/35 disabled:opacity-40"
              >
                <Sparkles size={13} /> Save as Custom Template
              </button>
            </div>
          )}

          {step < 4 ? (
            <button
              type="button"
              disabled={
                (step === 1 && !selectedProjectId) ||
                (step === 2 && (projectDocLoading || !arrangement)) ||
                (step === 3 && !selectedDesignId)
              }
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-cream hover:bg-ink/90 disabled:opacity-40"
            >
              Next <ArrowRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              disabled={!canCreateDocument}
              onClick={() => void handleCreateDocument()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-cream hover:bg-ink/90 disabled:opacity-40"
            >
              {creating ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Creating Document...
                </>
              ) : (
                <>
                  <Check size={14} /> Create Document
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
