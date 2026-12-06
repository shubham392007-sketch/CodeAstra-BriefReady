import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileText, MessageSquareQuote, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { InputCollectionPanel } from "@/components/app/real/InputCollectionPanel";
import { ProjectProviderConfigPanel } from "@/components/app/real/ProjectProviderConfigPanel";
import { SourceListPanel } from "@/components/app/real/SourceListPanel";
import {
  getProject,
  listProjectSources,
  listProjects,
  searchProjectEvidenceApi,
} from "@/lib/api";
import type {
  RagSearchResult,
  RealProject,
  SourceDocument,
} from "@/data/appTypes";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        return;
      }
      const [proj, srcList] = await Promise.all([
        getProject(targetId),
        listProjectSources(targetId),
      ]);
      setProject(proj);
      setSources(srcList);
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

  // Poll source statuses while extraction/indexing is in progress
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
      pageDescription="Collect client inputs, run normalized extraction & evidence segmentation, and search project-scoped RAG chunks."
      breadcrumbLabel="Workspace"
      primaryAction={
        <>
          <Link
            to={`/app/clarifications/${project.id}`}
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <MessageSquareQuote size={14} />
            <span>Clarifications</span>
          </Link>
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <FileText size={14} />
            <span>Brief Studio</span>
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7 space-y-6">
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
        </div>

        <div className="lg:col-span-5 space-y-6">
          <ProjectProviderConfigPanel
            projectId={project.id}
            config={project.processing_config}
            onConfigUpdated={(nextCfg) =>
              setProject((prev) =>
                prev ? { ...prev, processing_config: nextCfg } : prev
              )
            }
          />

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
                      <p className="mt-1 font-mono text-[10px] text-ink/65">
                        Evidence IDs: {res.evidence_ids.join(", ")}
                        {res.location_metadata.page_number !== null
                          ? ` · Page ${res.location_metadata.page_number}`
                          : ""}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </section>

          <section
            aria-label="Extracted Requirements"
            className="rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card"
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
              EXTRACTED REQUIREMENTS
            </span>
            <h2 className="mt-1 font-display text-2xl uppercase text-ink">
              REQUIREMENTS (0)
            </h2>
            <div className="mt-3 rounded-md border-2 border-dashed border-ink/40 bg-cream p-5 text-center">
              <p className="font-ui text-xs font-semibold text-ink/85">
                Add a client message or upload a document to begin extracting
                requirements.
              </p>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
};
