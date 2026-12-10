import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  FileText,
  History,
  MessageSquareQuote,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { DocumentGenerationWizard } from "@/components/documents/DocumentGenerationWizard";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { InputCollectionPanel } from "@/components/app/real/InputCollectionPanel";
import { ProjectProviderConfigPanel } from "@/components/app/real/ProjectProviderConfigPanel";
import { SourceListPanel } from "@/components/app/real/SourceListPanel";
import {
  cancelAnalysisJobApi,
  getActiveAnalysisJobApi,
  getLatestAnalysis,
  getProject,
  getRequirementRevisionsApi,
  getSourceDetails,
  listProjectSources,
  listProjects,
  openSourceFileApi,
  pollAnalysisJobApi,
  runProjectAnalysisApi,
  updateRequirementApi,
} from "@/lib/api";
import type {
  AnalysisBundle,
  RealProject,
  RealRequirement,
  RequirementRevision,
  SourceDetailsResponse,
  SourceDocument,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

const ACTIVE_STATUSES = new Set([
  "Queued",
  "Extracting",
  "Normalizing",
  "Indexing",
]);

type MobilePanel = "sources" | "requirements" | "inspector";
type StatusFilter = "all" | "confirmed" | "unclear" | "missing" | "conflicting";
type SortBy = "code" | "priority" | "status";

function renderHighlightedText(text: string, quotes: string[]) {
  const valid = quotes.map((q) => q.trim()).filter((q) => q.length >= 4);
  if (valid.length === 0) return text;
  const target = valid[0];
  const idx = text.toLowerCase().indexOf(target.toLowerCase());
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + target.length);
  const after = text.slice(idx + target.length);
  return (
    <>
      {before}
      <mark className="ev-mark-confirmed rounded px-0.5 font-semibold">
        {match}
      </mark>
      {after}
    </>
  );
}

export const WorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();

  const [project, setProject] = useState<RealProject | null>(null);
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [activeSourceId, setActiveSourceId] = useState<string | null>(null);
  const [activeSourceDetails, setActiveSourceDetails] =
    useState<SourceDetailsResponse | null>(null);
  const [showAddInput, setShowAddInput] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);

  const [analysisBundle, setAnalysisBundle] = useState<AnalysisBundle | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [mobilePanel, setMobilePanel] = useState<MobilePanel>("requirements");
  const [reqFilter, setReqFilter] = useState<StatusFilter>(() => {
    const s = searchParams.get("state");
    return s === "confirmed" ||
      s === "unclear" ||
      s === "missing" ||
      s === "conflicting"
      ? s
      : "all";
  });
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortBy>("code");
  const [reqSearch, setReqSearch] = useState("");
  const [selectedReqId, setSelectedReqId] = useState<string | null>(
    searchParams.get("req")
  );

  // Inspector edit state
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editNote, setEditNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [externalOpenSourceId, setExternalOpenSourceId] = useState<string | null>(
    null
  );
  const sourceViewerRef = useRef<HTMLDivElement | null>(null);

  const [revisionsModal, setRevisionsModal] = useState<{
    open: boolean;
    original: RealRequirement["original_llm"];
    revisions: RequirementRevision[];
  }>({ open: false, original: null, revisions: [] });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let targetId = id;
      if (!targetId) {
        const all = await listProjects();
        targetId = all[0]?.id;
      }
      if (!targetId) {
        setProject(null);
        setSources([]);
        setAnalysisBundle(null);
        return;
      }
      const [proj, srcList, latest, activeJob] = await Promise.all([
        getProject(targetId),
        listProjectSources(targetId),
        getLatestAnalysis(targetId),
        getActiveAnalysisJobApi(targetId).catch(() => null),
      ]);
      setProject(proj);
      setSources(srcList);
      if (srcList[0]) {
        setActiveSourceId((prev) => prev || srcList[0].id);
      }
      setAnalysisBundle(latest);
      if (latest?.requirements[0]) {
        setSelectedReqId((prev) => prev || latest.requirements[0].id);
      }
      if (activeJob) {
        pollAbortRef.current?.abort();
        const controller = new AbortController();
        pollAbortRef.current = controller;
        setAnalyzing(true);
        setActiveJobId(activeJob.id);
        setAnalysisStage(activeJob.status);
        void pollAnalysisJobApi(
          targetId,
          activeJob.id,
          (stage, jid) => {
            setAnalysisStage(stage);
            setActiveJobId(jid);
          },
          controller.signal
        )
          .then(async (completedBundle) => {
            if (controller.signal.aborted) return;
            const [freshProj, freshLatest] = await Promise.all([
              getProject(targetId),
              getLatestAnalysis(targetId),
            ]);
            setProject(freshProj);
            const finalBundle = freshLatest ?? completedBundle;
            setAnalysisBundle(finalBundle);
            if (finalBundle?.requirements[0]) {
              setSelectedReqId(finalBundle.requirements[0].id);
            }
          })
          .catch((err) => {
            if (err instanceof DOMException && err.name === "AbortError") return;
            setAnalysisError(
              err instanceof Error ? err.message : "Requirement analysis failed."
            );
          })
          .finally(() => {
            if (controller.signal.aborted) return;
            setAnalyzing(false);
            setAnalysisStage(null);
            setActiveJobId(null);
          });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  const pollAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    load();
    return () => {
      pollAbortRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    if (!project || !activeSourceId) {
      setActiveSourceDetails(null);
      return;
    }
    getSourceDetails(project.id, activeSourceId)
      .then(setActiveSourceDetails)
      .catch(() => setActiveSourceDetails(null));
  }, [project, activeSourceId]);

  const hasActiveJob = sources.some((s) =>
    ACTIVE_STATUSES.has(s.processing_status)
  );
  useEffect(() => {
    if (!project || !hasActiveJob) return;
    const timer = window.setInterval(() => {
      listProjectSources(project.id)
        .then(setSources)
        .catch(() => {});
    }, 1500);
    return () => window.clearInterval(timer);
  }, [project, hasActiveJob]);

  const requirements = analysisBundle?.requirements ?? [];
  const categories = useMemo(
    () => Array.from(new Set(requirements.map((r) => r.category))),
    [requirements]
  );

  const filteredReqs = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    const prioOrder = { high: 0, medium: 1, low: 2 };
    const statusOrder = { conflicting: 0, unclear: 1, missing: 2, confirmed: 3 };

    return requirements
      .filter((r) => {
        if (reqFilter !== "all" && r.status !== reqFilter) return false;
        if (categoryFilter !== "all" && r.category !== categoryFilter)
          return false;
        if (priorityFilter !== "all" && r.priority !== priorityFilter)
          return false;
        if (
          q &&
          !r.title.toLowerCase().includes(q) &&
          !r.description.toLowerCase().includes(q) &&
          !r.req_code.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "priority")
          return prioOrder[a.priority] - prioOrder[b.priority];
        if (sortBy === "status")
          return statusOrder[a.status] - statusOrder[b.status];
        return a.req_code.localeCompare(b.req_code);
      });
  }, [
    requirements,
    reqFilter,
    categoryFilter,
    priorityFilter,
    reqSearch,
    sortBy,
  ]);

  const selectedReq =
    requirements.find((r) => r.id === selectedReqId) ??
    filteredReqs[0] ??
    requirements[0] ??
    null;

  const isInspectorDirty = Boolean(
    selectedReq &&
      (editTitle !== selectedReq.title ||
        editDesc !== selectedReq.description ||
        editNote !== (selectedReq.freelancer_note ?? ""))
  );

  useEffect(() => {
    if (selectedReq) {
      setEditTitle(selectedReq.title);
      setEditDesc(selectedReq.description);
      setEditNote(selectedReq.freelancer_note ?? "");
      setConfirmReject(false);
      setRejectReason("");
      setSaveError(null);
    }
  }, [selectedReq?.id]);

  useEffect(() => {
    if (!isInspectorDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isInspectorDirty]);

  const handleRunAnalysis = async () => {
    if (!project) return;
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    setAnalyzing(true);
    setAnalysisStage("queued");
    setActiveJobId(null);
    setAnalysisError(null);
    try {
      const next = await runProjectAnalysisApi(
        project.id,
        false,
        (stage, jobId) => {
          setAnalysisStage(stage);
          setActiveJobId(jobId);
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      const [freshProj, freshLatest] = await Promise.all([
        getProject(project.id),
        getLatestAnalysis(project.id),
      ]);
      setProject(freshProj);
      const finalBundle = freshLatest ?? next;
      setAnalysisBundle(finalBundle);
      if (finalBundle?.requirements[0]) {
        setSelectedReqId(finalBundle.requirements[0].id);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAnalysisError(
        err instanceof Error ? err.message : "Requirement analysis failed."
      );
    } finally {
      if (!controller.signal.aborted) {
        setAnalyzing(false);
        setAnalysisStage(null);
        setActiveJobId(null);
      }
    }
  };

  const handleCancelAnalysis = async () => {
    if (!project || !activeJobId) return;
    await cancelAnalysisJobApi(project.id, activeJobId).catch(() => undefined);
    setAnalyzing(false);
    setAnalysisStage(null);
    setActiveJobId(null);
  };

  const applyRequirementPatch = async (
    patch: Parameters<typeof updateRequirementApi>[2],
    feedbackMsg: string
  ) => {
    if (!project || !selectedReq) return;
    setSavingEdit(true);
    setSaveFeedback(null);
    setSaveError(null);
    try {
      const res = await updateRequirementApi(project.id, selectedReq.id, patch);
      setAnalysisBundle((prev) =>
        prev
          ? {
              ...prev,
              progress_counts: res.progress_counts,
              clarifications: res.clarifications,
              requirements: prev.requirements.map((r) =>
                r.id === res.requirement.id ? res.requirement : r
              ),
            }
          : prev
      );
      setSaveFeedback(feedbackMsg);
      window.setTimeout(() => setSaveFeedback(null), 1800);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save requirement changes."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOpenRevisions = async () => {
    if (!project || !selectedReq) return;
    const data = await getRequirementRevisionsApi(project.id, selectedReq.id);
    setRevisionsModal({
      open: true,
      original: data.original_llm,
      revisions: data.revisions,
    });
  };

  const activeSource =
    sources.find((s) => s.id === activeSourceId) ?? sources[0] ?? null;

  const selectedReqQuotesForActiveSource = useMemo(() => {
    if (!selectedReq || !activeSource) return [];
    return selectedReq.evidence
      .filter((e) => e.source_id === activeSource.id)
      .map((e) => e.exact_quote);
  }, [selectedReq, activeSource]);

  if (loading) {
    return (
      <AppShell
        activeSection="workspace"
        project={null}
        pageTitle="REQUIREMENT WORKSPACE"
        pageDescription="Loading sources and requirements..."
        breadcrumbLabel="Workspace"
      >
        <div className="h-48 animate-pulse rounded-lg bg-cream-2" />
      </AppShell>
    );
  }

  if (error || !project) {
    return (
      <AppShell
        activeSection="workspace"
        project={null}
        pageTitle="REQUIREMENT WORKSPACE"
        pageDescription={
          error || "Select or create a project to begin extracting requirements."
        }
        breadcrumbLabel="Workspace"
      >
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            {error ? "Could not open workspace" : "No project selected"}
          </p>
          <Link
            to="/app/dashboard"
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            <Plus size={14} />
            <span>Go to Dashboard</span>
          </Link>
        </div>
      </AppShell>
    );
  }

  const counts = analysisBundle?.progress_counts;

  return (
    <AppShell
      activeSection="workspace"
      project={project}
      pageTitle="REQUIREMENT WORKSPACE"
      pageDescription="Inspect original client sources alongside extracted requirements and canonical evidence citations."
      breadcrumbLabel="Workspace"
      primaryAction={
        <>
          <button
            type="button"
            onClick={() => setShowAddInput((v) => !v)}
            className="br-btn br-btn-ghost px-3.5 py-2.5"
          >
            <Plus size={14} />
            <span>{showAddInput ? "Hide Input Form" : "Add Input"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowConfigDrawer((v) => !v)}
            className="br-btn br-btn-ghost px-3.5 py-2.5"
          >
            <span>Provider Config</span>
          </button>
          <button
            type="button"
            onClick={handleRunAnalysis}
            disabled={analyzing || sources.length === 0}
            className="br-btn br-btn-haldi px-4 py-2.5 disabled:opacity-50"
          >
            <Sparkles size={14} />
            <span>
              {analyzing
                ? "Analyzing..."
                : analysisBundle
                  ? "Re-run AI Analysis"
                  : "Run AI Analysis"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="br-btn br-btn-ghost px-3.5 py-2.5"
          >
            <FileText size={14} />
            <span>Generate Document</span>
          </button>
          <Link
            to={
              analysisBundle && (counts?.open_clarifications ?? 0) === 0
                ? `/app/brief/${project.id}`
                : `/app/clarifications/${project.id}`
            }
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <MessageSquareQuote size={14} />
            <span>
              {analysisBundle && (counts?.open_clarifications ?? 0) === 0
                ? "Next: Brief Studio"
                : `Next: Clarifications (${counts?.open_clarifications ?? 0})`}
            </span>
            <ArrowRight size={14} />
          </Link>
        </>
      }
    >
      {analysisError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3.5 font-ui text-xs font-bold text-ink"
        >
          {analysisError}
        </div>
      )}

      {showAddInput && (
        <div className="mb-5">
          <InputCollectionPanel
            projectId={project.id}
            onSourcesAdded={(added) => {
              setSources((prev) => [...added, ...prev]);
              if (added[0]) setActiveSourceId(added[0].id);
            }}
          />
        </div>
      )}

      {showConfigDrawer && (
        <div className="mb-5">
          <ProjectProviderConfigPanel
            projectId={project.id}
            config={project.processing_config}
            onConfigUpdated={(nextCfg) =>
              setProject((prev) =>
                prev ? { ...prev, processing_config: nextCfg } : prev
              )
            }
          />
        </div>
      )}

      {/* Mobile 3-Panel Switcher */}
      <div className="mb-4 grid grid-cols-3 gap-1.5 lg:hidden">
        {(
          [
            { id: "sources", label: `Sources (${sources.length})` },
            { id: "requirements", label: `Reqs (${requirements.length})` },
            { id: "inspector", label: "Inspector" },
          ] as { id: MobilePanel; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePanel(t.id)}
            className={cn(
              "rounded-md border-[1.5px] border-ink py-2 font-ui text-[11px] font-bold uppercase",
              mobilePanel === t.id
                ? "bg-haldi text-ink shadow-sticker"
                : "bg-cream-2 text-ink/75"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* THREE-PANEL WORKSPACE */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT PANEL: ORIGINAL SOURCES */}
        <section
          aria-label="Original Sources"
          className={cn(
            "lg:col-span-4 space-y-4",
            mobilePanel !== "sources" && "hidden lg:block"
          )}
        >
          <div className="rounded-lg border-2 border-ink bg-white p-4 shadow-card">
            <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-2.5">
              <h2 className="font-display text-xl uppercase text-ink">
                1. ORIGINAL SOURCES ({sources.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowAddInput(true)}
                className="font-mono text-[10px] font-bold uppercase underline decoration-kesari decoration-2"
              >
                + Add
              </button>
            </div>

            <div className="mt-2 rounded border border-ink/20 bg-cream-2 px-2.5 py-1.5 font-mono text-[10px] text-ink/80">
              {project.processing_config?.processing_mode === "offline" ? (
                project.processing_config.configuration_status === "Unavailable" ? (
                  <span>
                    Offline AI: Central Local AI Server unavailable · Jobs will queue or switch to Online Mode.
                  </span>
                ) : (
                  <span>
                    Offline AI: Central Local AI Server (Ollama qwen3:8b · OCR · ChromaDB hybrid RAG).
                  </span>
                )
              ) : (
                <span>
                  Online AI (Sarvam): Keyword-only SQLite evidence matching (cloud embeddings not configured).
                </span>
              )}
            </div>

            {sources.length === 0 ? (
              <div className="mt-4 rounded-md border-2 border-dashed border-ink/40 bg-cream p-5 text-center">
                <p className="font-ui text-xs font-semibold text-ink/80">
                  Add a client message or upload a document to begin extracting
                  requirements.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddInput(true)}
                  className="br-btn br-btn-haldi mt-3 px-3.5 py-2 text-[11px]"
                >
                  Add First Input
                </button>
              </div>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {sources.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSourceId(s.id)}
                      className={cn(
                        "rounded-full border-[1.5px] border-ink px-2.5 py-1 font-ui text-[11px] font-bold transition-colors truncate max-w-full",
                        activeSource?.id === s.id
                          ? "bg-haldi text-ink"
                          : "bg-cream text-ink/80 hover:bg-cream-2"
                      )}
                    >
                      {s.source_label}
                    </button>
                  ))}
                </div>

                {activeSource && (
                  <div className="mt-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink/70">
                      <span>
                        {activeSource.id} ·{" "}
                        {activeSource.source_type.toUpperCase()} ·{" "}
                        {activeSource.processing_status}
                      </span>
                      {activeSource.has_file && (
                        <button
                          type="button"
                          onClick={() => {
                            void openSourceFileApi(
                              project.id,
                              activeSource.id,
                              activeSource.original_filename || undefined
                            ).catch((err) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to open source file."
                              )
                            );
                          }}
                          className="font-bold text-ink underline decoration-kesari"
                        >
                          Open Original File →
                        </button>
                      )}
                    </div>

                    {activeSource.raw_text ? (
                      <div ref={sourceViewerRef}>
                        <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border-[1.5px] border-ink bg-cream p-3 pr-2 font-ui text-xs leading-relaxed text-ink">
                          {renderHighlightedText(
                            activeSource.raw_text,
                            selectedReqQuotesForActiveSource
                          )}
                        </pre>
                      </div>
                    ) : (
                      <div ref={sourceViewerRef} className="space-y-2 max-h-72 overflow-y-auto pr-1.5">
                        {(activeSourceDetails?.blocks ?? []).map((blk) => (
                          <div
                            key={blk.id}
                            className="rounded border border-ink/25 bg-cream p-2.5 font-ui text-xs text-ink"
                          >
                            <span className="block font-mono text-[9px] font-bold text-ink/60 mb-1">
                              {blk.page_number !== null
                                ? `Page ${blk.page_number} · `
                                : ""}
                              Para {blk.paragraph_number ?? blk.sequence_number}
                            </span>
                            {renderHighlightedText(
                              blk.content,
                              selectedReqQuotesForActiveSource
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <SourceListPanel
            projectId={project.id}
            sources={sources}
            externalOpenSourceId={externalOpenSourceId}
            onClearExternalOpen={() => setExternalOpenSourceId(null)}
            onSourceUpdated={(u) =>
              setSources((prev) => prev.map((s) => (s.id === u.id ? u : s)))
            }
            onSourceDeleted={async (sid) => {
              setSources((prev) => {
                const remaining = prev.filter((s) => s.id !== sid);
                if (activeSourceId === sid) {
                  setActiveSourceId(remaining[0]?.id ?? null);
                }
                return remaining;
              });
              const [freshProj, freshLatest] = await Promise.all([
                getProject(project.id).catch(() => null),
                getLatestAnalysis(project.id).catch(() => null),
              ]);
              if (freshProj) setProject(freshProj);
              setAnalysisBundle(freshLatest);
            }}
          />
        </section>

        {/* MIDDLE PANEL: EXTRACTED REQUIREMENTS */}
        <section
          aria-label="Extracted Requirements"
          className={cn(
            "lg:col-span-4 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-card",
            mobilePanel !== "requirements" && "hidden lg:block"
          )}
        >
          <div className="border-b-[1.5px] border-ink/15 pb-3">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              2. EXTRACTED REQUIREMENTS
            </span>
            <h2 className="font-display text-2xl uppercase text-ink">
              REQUIREMENTS (
              {filteredReqs.length !== requirements.length
                ? `${filteredReqs.length}/${requirements.length}`
                : requirements.length}
              )
            </h2>
          </div>

          {analyzing ? (
            <div className="mt-4 rounded-lg border-2 border-ink bg-[#FFFBEA] p-5 shadow-sticker">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-haldi">
                    <Sparkles size={16} className="animate-spin text-ink" />
                  </span>
                  <div>
                    <p className="font-display text-xl uppercase leading-none text-ink">
                      ANALYSIS IN PROGRESS
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] font-bold uppercase text-ink/70">
                      Stage: {(analysisStage || "processing").replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                <span className="rounded-[5px] border-[1.5px] border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  {project.processing_config?.processing_mode === "offline"
                    ? "Qwen 3 8B"
                    : "Sarvam 105B"}
                </span>
              </div>

              {/* Animated progress track */}
              <div className="mt-4 h-3 w-full overflow-hidden rounded-full border-[1.5px] border-ink bg-cream">
                <div className="br-scan-bar h-full w-1/3 rounded-full bg-haldi border-r-[1.5px] border-ink" />
              </div>

              {/* 4-step live pipeline indicator */}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  {
                    key: "retrieving_evidence",
                    label: "1. Evidence Retrieval",
                    match: ["queued", "initializing", "retrieving_evidence"],
                  },
                  {
                    key: "analyzing",
                    label: "2. Requirement Extraction",
                    match: ["analyzing"],
                  },
                  {
                    key: "generating_clarifications",
                    label: "3. Clarification Check",
                    match: ["generating_clarifications"],
                  },
                  {
                    key: "validating",
                    label: "4. Citation Validation",
                    match: ["validating"],
                  },
                ].map((step, idx, all) => {
                  const stageNorm = (analysisStage || "initializing").toLowerCase();
                  const activeIdx = all.findIndex((s) =>
                    s.match.includes(stageNorm)
                  );
                  const isDone = activeIdx > idx;
                  const isActive = activeIdx === idx || (activeIdx === -1 && idx === 0);
                  return (
                    <div
                      key={step.key}
                      className={cn(
                        "flex items-center gap-1.5 rounded-md border-[1.5px] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase transition-colors",
                        isDone
                          ? "border-ink bg-tint-confirmed text-ink"
                          : isActive
                            ? "border-ink bg-haldi text-ink animate-pulse"
                            : "border-ink/25 bg-white/70 text-ink/55"
                      )}
                    >
                      {isDone ? (
                        <Check size={11} className="shrink-0" />
                      ) : (
                        <span
                          className={cn(
                            "h-2 w-2 rounded-full shrink-0",
                            isActive ? "bg-ink" : "bg-ink/30"
                          )}
                        />
                      )}
                      <span className="truncate">{step.label}</span>
                    </div>
                  );
                })}
              </div>

              {/* Subtle pulsing preview cards while generating */}
              <div className="mt-4 space-y-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="rounded-md border border-ink/20 bg-white/80 p-2.5 animate-pulse"
                  >
                    <div className="h-2.5 w-24 rounded bg-ink/15" />
                    <div className="mt-2 h-3 w-3/4 rounded bg-ink/10" />
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <p className="font-ui text-[11px] font-medium text-ink/75">
                  {project.processing_config?.processing_mode === "offline"
                    ? "Running on Central Local AI Server (Ollama qwen3:8b)..."
                    : "Running Sarvam AI (sarvam-105b)..."}
                </p>
                {activeJobId && (
                  <button
                    type="button"
                    onClick={handleCancelAnalysis}
                    className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                  >
                    Cancel Analysis
                  </button>
                )}
              </div>
            </div>
          ) : requirements.length === 0 ? (
            <div className="mt-4 rounded-md border-2 border-dashed border-ink/40 bg-cream p-6 text-center">
              <p className="font-ui text-xs font-semibold text-ink/80">
                {analysisError
                  ? "Analysis could not be completed. Your original sources are safe. Please retry."
                  : sources.length === 0
                    ? "Add a client message or upload a document to begin extracting requirements."
                    : analysisBundle
                      ? "Analysis completed, but no explicit requirements were identified in the current sources."
                      : "Analysis has not been run yet for this project."}
              </p>
              {sources.length > 0 && (
                <button
                  type="button"
                  onClick={handleRunAnalysis}
                  disabled={analyzing}
                  className="br-btn br-btn-haldi mt-3 px-4 py-2 text-[11px]"
                >
                  <Sparkles size={13} />
                  <span>
                    {analysisError ? "Retry Analysis" : "Run AI Analysis"}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="relative mt-3">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
                />
                <input
                  type="search"
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  placeholder="Search requirements..."
                  aria-label="Search requirements"
                  className="w-full rounded-full border-[1.5px] border-ink bg-white py-1.5 pl-8 pr-3 font-ui text-xs"
                />
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1">
                {(
                  [
                    "all",
                    "confirmed",
                    "unclear",
                    "missing",
                    "conflicting",
                  ] as StatusFilter[]
                ).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setReqFilter(s)}
                    className={cn(
                      "rounded-full border border-ink px-2 py-0.5 font-ui text-[10px] font-bold uppercase",
                      reqFilter === s
                        ? "bg-ink text-cream"
                        : "bg-cream text-ink hover:bg-haldi"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded border border-ink bg-white px-2 py-1 font-ui text-[10px] font-semibold"
                >
                  <option value="all">Category: All</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by priority"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="rounded border border-ink bg-white px-2 py-1 font-ui text-[10px] font-semibold"
                >
                  <option value="all">Priority: All</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select
                  aria-label="Sort requirements"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="rounded border border-ink bg-white px-2 py-1 font-ui text-[10px] font-semibold"
                >
                  <option value="code">Sort: ID</option>
                  <option value="priority">Sort: Priority</option>
                  <option value="status">Sort: Status</option>
                </select>
              </div>

              <div className="mt-3 space-y-2 max-h-[560px] overflow-y-auto pr-1.5">
                {filteredReqs.length === 0 ? (
                  <div className="rounded-md border-2 border-dashed border-ink/35 bg-cream p-5 text-center">
                    <p className="font-ui text-xs font-semibold text-ink/80">
                      No requirements match your current search or filters.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setReqSearch("");
                        setReqFilter("all");
                        setCategoryFilter("all");
                        setPriorityFilter("all");
                      }}
                      className="br-btn br-btn-ghost mt-2.5 px-3 py-1.5 text-[11px]"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  filteredReqs.map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => {
                      if (
                        req.id !== selectedReq?.id &&
                        isInspectorDirty &&
                        !window.confirm(
                          "You have unsaved edits on this requirement. Discard changes?"
                        )
                      ) {
                        return;
                      }
                      setSelectedReqId(req.id);
                      setMobilePanel("inspector");
                    }}
                    className={cn(
                      "w-full rounded-md border-2 border-ink p-3 text-left transition-all",
                      selectedReq?.id === req.id
                        ? "bg-white shadow-btn ring-2 ring-jamun ring-offset-1"
                        : "bg-cream hover:bg-white",
                      req.rejected && "opacity-55"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-ink/70">
                        {req.req_code} · {req.category} · {req.priority}
                      </span>
                      <RequirementBadge state={req.status} />
                    </div>
                    <p
                      className={cn(
                        "mt-1 font-ui text-xs font-bold text-ink",
                        req.rejected && "line-through"
                      )}
                    >
                      {req.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[9px] font-bold text-ink/65">
                      <span>
                        {req.evidence.length > 0
                          ? `${req.evidence.length} Evidence`
                          : "No Evidence"}
                      </span>
                      {req.reviewed && (
                        <span className="rounded bg-[#D7F7E3] border border-ink px-1">
                          Reviewed
                        </span>
                      )}
                      {req.rejected && (
                        <span className="rounded bg-[#FFD9C2] border border-ink px-1">
                          Rejected
                        </span>
                      )}
                    </div>
                  </button>
                  ))
                )}
              </div>
            </>
          )}
        </section>

        {/* RIGHT PANEL: REQUIREMENT INSPECTOR */}
        <section
          aria-label="Requirement Inspector"
          className={cn(
            "lg:col-span-4 rounded-lg border-2 border-ink bg-white p-4 shadow-card",
            mobilePanel !== "inspector" && "hidden lg:block"
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              3. REQUIREMENT INSPECTOR
            </span>
            {selectedReq && (
              <button
                type="button"
                onClick={handleOpenRevisions}
                className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-ink underline decoration-kesari"
              >
                <History size={11} />
                <span>Revisions</span>
              </button>
            )}
          </div>

          {!selectedReq ? (
            <div className="mt-4 rounded-md border-2 border-dashed border-ink/40 bg-cream p-6 text-center font-ui text-xs text-ink/75">
              Select a requirement from the middle panel to inspect evidence and
              edit details.
            </div>
          ) : (
            <div className="mt-3.5 space-y-3.5">
              {saveFeedback && (
                <div className="rounded border border-ink bg-[#D7F7E3] px-3 py-1.5 font-ui text-xs font-bold text-ink">
                  {saveFeedback}
                </div>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="rounded border border-ink bg-[#FFD9C2] px-3 py-1.5 font-ui text-xs font-bold text-ink"
                >
                  {saveError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-ink/70">
                  {selectedReq.req_code}
                </span>
                <RequirementBadge state={selectedReq.status} size="md" />
              </div>

              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  TITLE
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded border-[1.5px] border-ink bg-cream px-2.5 py-1.5 font-ui text-xs font-bold text-ink"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  DESCRIPTION
                </label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded border-[1.5px] border-ink bg-cream p-2.5 font-ui text-xs text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    CLASSIFICATION
                  </label>
                  <select
                    aria-label="Manual classification"
                    value={selectedReq.status}
                    onChange={(e) =>
                      applyRequirementPatch(
                        {
                          status: e.target.value as RealRequirement["status"],
                        },
                        "Classification updated & synced."
                      )
                    }
                    className="w-full rounded border-[1.5px] border-ink bg-white px-2 py-1.5 font-ui text-xs font-bold"
                  >
                    <option value="confirmed">CONFIRMED</option>
                    <option value="unclear">UNCLEAR</option>
                    <option value="missing">MISSING</option>
                    <option value="conflicting">CONFLICTING</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    PRIORITY
                  </label>
                  <select
                    aria-label="Requirement priority"
                    value={selectedReq.priority}
                    onChange={(e) =>
                      applyRequirementPatch(
                        {
                          priority: e.target
                            .value as RealRequirement["priority"],
                        },
                        "Priority updated."
                      )
                    }
                    className="w-full rounded border-[1.5px] border-ink bg-white px-2 py-1.5 font-ui text-xs font-bold"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              {/* Supporting Evidence */}
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                  SUPPORTING EVIDENCE (CLICK TO NAVIGATE SOURCE)
                </p>
                {selectedReq.evidence.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedReq.evidence.map((ev, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setActiveSourceId(ev.source_id);
                          setMobilePanel("sources");
                          const targetSrc = sources.find(
                            (s) => s.id === ev.source_id
                          );
                          if (targetSrc && targetSrc.source_type !== "message") {
                            setExternalOpenSourceId(ev.source_id);
                          }
                          window.setTimeout(() => {
                            const mark =
                              sourceViewerRef.current?.querySelector("mark");
                            if (mark) {
                              mark.scrollIntoView({
                                behavior: "smooth",
                                block: "center",
                              });
                            } else {
                              sourceViewerRef.current?.scrollIntoView({
                                behavior: "smooth",
                                block: "nearest",
                              });
                            }
                          }, 80);
                        }}
                        className="w-full rounded border-[1.5px] border-ink bg-cream p-2.5 text-left hover:bg-haldi/30"
                      >
                        <p className="font-mono text-[11px] text-ink">
                          &ldquo;{ev.exact_quote}&rdquo;
                        </p>
                        <p className="mt-1 font-mono text-[9px] font-bold text-ink/65">
                          {ev.source_id} · {ev.evidence_id} → View in Source
                        </p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded border border-dashed border-ink bg-taupe/35 p-2.5 font-ui text-xs text-ink">
                    No source evidence available.
                  </p>
                )}
              </div>

              {selectedReq.validation_warnings.length > 0 && (
                <div className="rounded border border-ink bg-[#FBF3B5] p-2.5 font-ui text-[11px] text-ink">
                  <span className="inline-flex items-center gap-1 font-bold">
                    <AlertTriangle size={12} /> Validation Guard:
                  </span>{" "}
                  {selectedReq.validation_warnings.join(" ")}
                </div>
              )}

              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  PRIVATE FREELANCER NOTE
                </label>
                <textarea
                  rows={2}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Add private review notes..."
                  className="w-full rounded border-[1.5px] border-ink bg-cream p-2 font-ui text-xs text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingEdit || !isInspectorDirty}
                  onClick={() =>
                    applyRequirementPatch(
                      {
                        title: editTitle,
                        description: editDesc,
                        freelancer_note: editNote,
                      },
                      "Saved changes to revision history."
                    )
                  }
                  className="br-btn br-btn-haldi w-full justify-center whitespace-nowrap px-2.5 py-1.5 text-[11px] disabled:opacity-50"
                >
                  {savingEdit ? "Saving..." : "Save Edits"}
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() =>
                    applyRequirementPatch(
                      { reviewed: !selectedReq.reviewed },
                      selectedReq.reviewed
                        ? "Unmarked reviewed."
                        : "Marked as reviewed."
                    )
                  }
                  className={cn(
                    "br-btn w-full justify-center whitespace-nowrap px-2.5 py-1.5 text-[11px]",
                    selectedReq.reviewed ? "br-btn-neem" : "br-btn-ghost"
                  )}
                >
                  <Check size={12} />
                  <span>{selectedReq.reviewed ? "Reviewed" : "Mark Reviewed"}</span>
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() =>
                    applyRequirementPatch(
                      { user_approved: !selectedReq.user_approved },
                      selectedReq.user_approved
                        ? "Approval removed."
                        : "Requirement accepted."
                    )
                  }
                  className="br-btn br-btn-mor w-full justify-center whitespace-nowrap px-2.5 py-1.5 text-[11px]"
                >
                  {selectedReq.user_approved ? "Accepted" : "Accept"}
                </button>
                {selectedReq.rejected ? (
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() =>
                      applyRequirementPatch(
                        { rejected: false },
                        "Restored requirement."
                      )
                    }
                    className="br-btn br-btn-ghost w-full justify-center whitespace-nowrap px-2.5 py-1.5 text-[11px]"
                  >
                    Restore
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setConfirmReject((v) => !v)}
                    className="br-btn br-btn-ghost w-full justify-center whitespace-nowrap px-2.5 py-1.5 text-[11px]"
                  >
                    Reject
                  </button>
                )}
              </div>

              {confirmReject && !selectedReq.rejected && (
                <div className="rounded-md border-[1.5px] border-ink bg-[#FFD9C2] p-3 space-y-2">
                  <p className="font-ui text-[11px] font-bold text-ink">
                    Confirm rejecting {selectedReq.req_code}? Original evidence and AI extraction remain preserved.
                  </p>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Optional rejection reason..."
                    className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs text-ink"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={async () => {
                        const combinedNote = rejectReason.trim()
                          ? [
                              editNote.trim(),
                              `[Rejected]: ${rejectReason.trim()}`,
                            ]
                              .filter(Boolean)
                              .join("\n")
                          : editNote;
                        await applyRequirementPatch(
                          {
                            rejected: true,
                            freelancer_note: combinedNote,
                          },
                          "Marked extraction rejected."
                        );
                        setConfirmReject(false);
                        setRejectReason("");
                      }}
                      className="rounded border border-ink bg-kesari px-3 py-1 font-ui text-[11px] font-bold text-white"
                    >
                      Confirm Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReject(false);
                        setRejectReason("");
                      }}
                      className="rounded border border-ink bg-white px-3 py-1 font-ui text-[11px] font-bold text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Revision History Modal */}
      {revisionsModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-2 border-b border-ink/15 pb-3">
              <h2 className="font-display text-2xl uppercase text-ink">
                REQUIREMENT REVISION HISTORY
              </h2>
              <button
                type="button"
                onClick={() =>
                  setRevisionsModal((prev) => ({ ...prev, open: false }))
                }
                aria-label="Close revisions"
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-cream-2"
              >
                <X size={15} />
              </button>
            </div>

            {revisionsModal.original && (
              <div className="mt-4 rounded-md border border-ink bg-white p-3 font-ui text-xs">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                  ORIGINAL LLM OUTPUT (PRESERVED)
                </p>
                <p className="mt-1 font-bold text-ink">
                  {revisionsModal.original.title} (
                  {revisionsModal.original.status})
                </p>
                <p className="mt-0.5 text-ink/80">
                  {revisionsModal.original.description}
                </p>
              </div>
            )}

            <div className="mt-4 space-y-2.5">
              {revisionsModal.revisions.length === 0 ? (
                <p className="font-ui text-xs text-ink/75">
                  No manual edits recorded yet.
                </p>
              ) : (
                revisionsModal.revisions.map((rv, idx) => (
                  <div
                    key={rv.id}
                    className="rounded border border-ink/30 bg-white p-3 font-ui text-xs space-y-1"
                  >
                    <p className="font-mono text-[10px] font-bold text-ink/65">
                      #{revisionsModal.revisions.length - idx} ·{" "}
                      {new Date(rv.created_at).toLocaleString()} ·{" "}
                      {rv.changed_by} · {rv.changed_fields.join(", ")}
                    </p>
                    <p className="text-ink/70">
                      Previous: {JSON.stringify(rv.previous_values)}
                    </p>
                    <p className="font-semibold text-ink">
                      Updated: {JSON.stringify(rv.new_values)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <DocumentGenerationWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        initialProjectId={project?.id}
      />
    </AppShell>
  );
};
