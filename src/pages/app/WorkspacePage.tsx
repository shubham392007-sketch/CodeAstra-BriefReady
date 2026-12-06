import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  FileText,
  MessageSquareQuote,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { InputCollectionPanel } from "@/components/app/real/InputCollectionPanel";
import { ProjectProviderConfigPanel } from "@/components/app/real/ProjectProviderConfigPanel";
import { SourceListPanel } from "@/components/app/real/SourceListPanel";
import {
  getLatestAnalysis,
  getProject,
  listProjectSources,
  listProjects,
  runProjectAnalysisApi,
  searchProjectEvidenceApi,
  updateRequirementApi,
} from "@/lib/api";
import type {
  AnalysisBundle,
  RagSearchResult,
  RealProject,
  RealRequirement,
  SourceDocument,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

const ACTIVE_STATUSES = new Set([
  "Queued",
  "Extracting",
  "Normalizing",
  "Indexing",
]);

export const WorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [analysisBundle, setAnalysisBundle] = useState<AnalysisBundle | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [reqFilter, setReqFilter] = useState<
    "all" | "confirmed" | "unclear" | "missing" | "conflicting"
  >("all");
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);

  const [ragQuery, setRagQuery] = useState("");
  const [ragSourceFilter, setRagSourceFilter] = useState("");
  const [ragResults, setRagResults] = useState<RagSearchResult[] | null>(null);
  const [ragSearching, setRagSearching] = useState(false);
  const [openSourceId, setOpenSourceId] = useState<string | null>(null);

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
      const [proj, srcList, latest] = await Promise.all([
        getProject(targetId),
        listProjectSources(targetId),
        getLatestAnalysis(targetId),
      ]);
      setProject(proj);
      setSources(srcList);
      setAnalysisBundle(latest);
      if (latest?.requirements[0]) {
        setSelectedReqId(latest.requirements[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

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

  const handleRunAnalysis = async () => {
    if (!project) return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const next = await runProjectAnalysisApi(project.id);
      setAnalysisBundle(next);
      if (next.requirements[0]) {
        setSelectedReqId(next.requirements[0].id);
      }
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : "Requirement analysis failed."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleToggleApprove = async (req: RealRequirement) => {
    if (!project) return;
    const updated = await updateRequirementApi(project.id, req.id, {
      user_approved: !req.user_approved,
    });
    setAnalysisBundle((prev) =>
      prev
        ? {
            ...prev,
            requirements: prev.requirements.map((r) =>
              r.id === req.id ? { ...r, user_approved: Boolean(updated.user_approved) } : r
            ),
          }
        : prev
    );
  };

  const handleRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !ragQuery.trim()) return;
    setRagSearching(true);
    try {
      const res = await searchProjectEvidenceApi(project.id, {
        query: ragQuery.trim(),
        source_id: ragSourceFilter || undefined,
      });
      setRagResults(res.results);
    } finally {
      setRagSearching(false);
    }
  };

  const requirements = analysisBundle?.requirements ?? [];
  const filteredReqs = useMemo(
    () =>
      requirements.filter(
        (r) => reqFilter === "all" || r.status === reqFilter
      ),
    [requirements, reqFilter]
  );

  const selectedReq =
    requirements.find((r) => r.id === selectedReqId) ?? requirements[0] ?? null;

  if (loading) {
    return (
      <AppShell
        activeSection="workspace"
        project={null}
        pageTitle="REQUIREMENT WORKSPACE"
        pageDescription="Loading project inputs and provider configuration..."
        breadcrumbLabel="Workspace"
      >
        <div className="h-48 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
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
          error ||
          "Select or create a project to begin collecting client inputs."
        }
        breadcrumbLabel="Workspace"
      >
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            {error ? "Could not open workspace" : "No project selected"}
          </p>
          <p className="mt-1.5 font-ui text-xs text-ink/75">
            {error ||
              "Create a project on the Dashboard to add client messages and documents."}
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

  return (
    <AppShell
      activeSection="workspace"
      project={project}
      pageTitle="REQUIREMENT WORKSPACE"
      pageDescription="Collect client inputs, run evidence-grounded AI requirement analysis, and inspect citations."
      breadcrumbLabel="Workspace"
      primaryAction={
        <>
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
          <Link
            to={`/app/clarifications/${project.id}`}
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <MessageSquareQuote size={14} />
            <span>
              Clarifications ({analysisBundle?.clarifications.length ?? 0})
            </span>
          </Link>
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-ghost px-4 py-2.5"
          >
            <FileText size={14} />
            <span>Brief Studio</span>
          </Link>
        </>
      }
    >
      {analysisError && (
        <div
          role="alert"
          className="mb-5 rounded-lg border-2 border-ink bg-[#FFD9C2] p-4 font-ui text-xs font-bold text-ink"
        >
          {analysisError}
        </div>
      )}

      {analysisBundle?.analysis.diff && (
        <div className="mb-5 rounded-lg border-2 border-ink bg-[#DDF0FA] p-4 shadow-sticker">
          <p className="font-mono text-[10px] font-bold uppercase text-ink/75">
            RE-ANALYSIS DIFF (v{analysisBundle.analysis.diff.previous_version} →
            v{analysisBundle.analysis.version_number})
          </p>
          <p className="mt-1 font-ui text-xs font-semibold text-ink">
            New: {analysisBundle.analysis.diff.new_items.length} · Changed:{" "}
            {analysisBundle.analysis.diff.changed_items.length} · Resolved:{" "}
            {analysisBundle.analysis.diff.resolved_items.length} · Still Open:{" "}
            {analysisBundle.analysis.diff.still_open_items.length}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-6 space-y-6">
          <InputCollectionPanel
            projectId={project.id}
            onSourcesAdded={(added) => {
              setSources((prev) => [...added, ...prev]);
              setProject((prev) =>
                prev
                  ? { ...prev, source_count: prev.source_count + added.length }
                  : prev
              );
            }}
          />

          <SourceListPanel
            projectId={project.id}
            sources={sources}
            externalOpenSourceId={openSourceId}
            onClearExternalOpen={() => setOpenSourceId(null)}
            onSourceUpdated={(updated) =>
              setSources((prev) =>
                prev.map((s) => (s.id === updated.id ? updated : s))
              )
            }
            onSourceDeleted={(sourceId) => {
              setSources((prev) => prev.filter((s) => s.id !== sourceId));
              setProject((prev) =>
                prev
                  ? {
                      ...prev,
                      source_count: Math.max(0, prev.source_count - 1),
                    }
                  : prev
              );
            }}
          />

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

        <div className="lg:col-span-6 space-y-6">
          {/* Extracted Requirements Panel */}
          <section
            aria-label="Extracted Requirements"
            className="rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                  {analysisBundle
                    ? `ANALYSIS v${analysisBundle.analysis.version_number} · ${analysisBundle.analysis.provider.toUpperCase()} (${analysisBundle.analysis.model_identifier})`
                    : "EXTRACTED REQUIREMENTS"}
                </span>
                <h2 className="mt-0.5 font-display text-2xl uppercase text-ink">
                  REQUIREMENTS ({requirements.length})
                </h2>
              </div>
            </div>

            {requirements.length === 0 ? (
              <div className="mt-4 rounded-md border-2 border-dashed border-ink/40 bg-cream p-6 text-center">
                <p className="font-ui text-xs font-semibold text-ink/85">
                  Add a client message or upload a document to begin extracting
                  requirements.
                </p>
                {sources.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRunAnalysis}
                    disabled={analyzing}
                    className="br-btn br-btn-haldi mt-4 px-4 py-2"
                  >
                    <Sparkles size={14} />
                    <span>
                      {analyzing ? "Analyzing..." : "Run AI Analysis Now"}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(
                    [
                      { k: "all", label: `All ${requirements.length}` },
                      {
                        k: "confirmed",
                        label: `Confirmed ${
                          requirements.filter((r) => r.status === "confirmed")
                            .length
                        }`,
                      },
                      {
                        k: "unclear",
                        label: `Unclear ${
                          requirements.filter((r) => r.status === "unclear")
                            .length
                        }`,
                      },
                      {
                        k: "missing",
                        label: `Missing ${
                          requirements.filter((r) => r.status === "missing")
                            .length
                        }`,
                      },
                      {
                        k: "conflicting",
                        label: `Conflicting ${
                          requirements.filter((r) => r.status === "conflicting")
                            .length
                        }`,
                      },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.k}
                      type="button"
                      onClick={() => setReqFilter(pill.k)}
                      className={cn(
                        "rounded-full border-[1.5px] border-ink px-2.5 py-1 font-ui text-[10px] font-bold uppercase",
                        reqFilter === pill.k
                          ? "bg-ink text-cream"
                          : "bg-cream text-ink hover:bg-haldi"
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="mt-3.5 space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
                  {filteredReqs.map((req) => (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => setSelectedReqId(req.id)}
                      className={cn(
                        "w-full rounded-md border-2 border-ink p-3 text-left transition-all",
                        selectedReq?.id === req.id
                          ? "bg-white shadow-btn ring-2 ring-jamun ring-offset-1"
                          : "bg-cream hover:bg-white"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-ink/70">
                          {req.req_code} · {req.category}
                        </span>
                        <RequirementBadge state={req.status} />
                      </div>
                      <p className="mt-1 font-ui text-xs font-bold text-ink">
                        {req.title}
                      </p>
                      <p className="mt-0.5 font-ui text-[11px] text-ink/75 line-clamp-2">
                        {req.description}
                      </p>
                    </button>
                  ))}
                </div>

                {/* Selected Requirement Inspector */}
                {selectedReq && (
                  <div className="mt-4 rounded-md border-2 border-ink bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-xl uppercase text-ink">
                        {selectedReq.req_code}: {selectedReq.title}
                      </h3>
                      <RequirementBadge state={selectedReq.status} />
                    </div>
                    <p className="font-ui text-xs text-ink/85">
                      {selectedReq.description}
                    </p>

                    {selectedReq.evidence.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                          SUPPORTING QUOTATIONS
                        </p>
                        {selectedReq.evidence.map((ev, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setOpenSourceId(ev.source_id)}
                            className="block w-full rounded border border-ink bg-cream p-2.5 text-left font-mono text-[11px] text-ink hover:bg-haldi/25"
                          >
                            &ldquo;{ev.exact_quote}&rdquo;
                            <span className="mt-1 block text-[10px] text-ink/65">
                              Source: {ev.source_id} · Evidence: {ev.evidence_id}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded border border-dashed border-ink bg-taupe/40 p-2.5 font-ui text-xs font-semibold text-ink">
                        No source quotation —{" "}
                        {selectedReq.status === "missing"
                          ? "not stated in project sources."
                          : "requires clarification."}
                      </div>
                    )}

                    {selectedReq.validation_warnings.length > 0 && (
                      <div className="rounded border border-ink bg-[#FBF3B5] p-2.5 font-ui text-[11px] text-ink">
                        <span className="inline-flex items-center gap-1 font-bold">
                          <AlertTriangle size={12} /> Validation Guard:
                        </span>{" "}
                        {selectedReq.validation_warnings.join(" ")}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleApprove(selectedReq)}
                        className={cn(
                          "br-btn px-3 py-1.5 text-[10px]",
                          selectedReq.user_approved
                            ? "br-btn-neem"
                            : "br-btn-ghost"
                        )}
                      >
                        <Check size={12} />
                        <span>
                          {selectedReq.user_approved
                            ? "Approved (Protected)"
                            : "Approve Requirement"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Vague Language & Ambiguity Panel */}
          {analysisBundle && analysisBundle.analysis.vague_terms.length > 0 && (
            <section className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                VAGUE LANGUAGE DETECTED ({analysisBundle.analysis.vague_terms.length})
              </p>
              <div className="mt-2.5 space-y-2">
                {analysisBundle.analysis.vague_terms.map((vt, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-ink/30 bg-cream p-2.5 font-ui text-xs"
                  >
                    <span className="rounded bg-haldi border border-ink px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                      &ldquo;{vt.phrase}&rdquo;
                    </span>{" "}
                    <span className="font-semibold text-ink">
                      {vt.why_vague}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Hybrid Evidence Search (RAG) */}
          <section
            aria-label="Evidence Retrieval Search"
            className="rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card"
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
              HYBRID RAG RETRIEVAL (PROJECT-SCOPED)
            </span>
            <h2 className="mt-1 font-display text-2xl uppercase text-ink">
              SEARCH EVIDENCE
            </h2>
            <form onSubmit={handleRagSearch} className="mt-3 space-y-2.5">
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
                />
                <input
                  type="search"
                  value={ragQuery}
                  onChange={(e) => setRagQuery(e.target.value)}
                  placeholder="Search extracted evidence (semantic + keyword)..."
                  aria-label="Search extracted evidence"
                  className="w-full rounded-full border-[1.5px] border-ink bg-cream py-2 pl-9 pr-3 font-ui text-xs text-ink"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter evidence by source"
                  value={ragSourceFilter}
                  onChange={(e) => setRagSourceFilter(e.target.value)}
                  className="flex-1 rounded-full border-[1.5px] border-ink bg-cream px-3 py-1.5 font-ui text-xs font-semibold text-ink"
                >
                  <option value="">All Project Sources</option>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.source_label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={ragSearching || !ragQuery.trim()}
                  className="br-btn br-btn-haldi px-4 py-1.5 text-[11px] disabled:opacity-50"
                >
                  {ragSearching ? "Searching..." : "Retrieve"}
                </button>
              </div>
            </form>

            {ragResults !== null && (
              <div className="mt-3.5 space-y-2">
                {ragResults.length === 0 ? (
                  <p className="rounded border border-dashed border-ink/40 bg-cream p-3 font-ui text-xs text-ink/75">
                    No matching evidence found in this project.
                  </p>
                ) : (
                  ragResults.map((res) => (
                    <button
                      key={res.chunk_id}
                      type="button"
                      onClick={() => setOpenSourceId(res.source_id)}
                      className="w-full rounded-md border-[1.5px] border-ink bg-cream p-3 text-left hover:bg-haldi/25 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] font-bold text-ink/70">
                        <span>
                          {res.source_label} · {res.match_type.toUpperCase()}
                        </span>
                        <span>Score {res.score}</span>
                      </div>
                      <p className="mt-1 font-ui text-xs text-ink line-clamp-3">
                        {res.chunk_text}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
};
