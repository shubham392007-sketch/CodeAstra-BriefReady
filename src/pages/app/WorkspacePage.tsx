import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileText, MessageSquareQuote, Plus } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { InputCollectionPanel } from "@/components/app/real/InputCollectionPanel";
import { ProjectProviderConfigPanel } from "@/components/app/real/ProjectProviderConfigPanel";
import { SourceListPanel } from "@/components/app/real/SourceListPanel";
import { getProject, listProjectSources, listProjects } from "@/lib/api";
import type { RealProject, SourceDocument } from "@/data/appTypes";

export const WorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
          error || "Select or create a project to begin collecting client inputs."
        }
        breadcrumbLabel="Workspace"
      >
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            {error ? "Could not open workspace" : "No project selected"}
          </p>
          <p className="mt-1.5 font-ui text-xs text-ink/75">
            {error || "Create a project on the Dashboard to add client messages and documents."}
          </p>
          <Link to="/app/dashboard" className="br-btn br-btn-haldi mt-4 px-4 py-2">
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
      pageDescription="Collect pasted client messages and documents, preserve original evidence, and manage this project's AI processing mode."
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
              {sources.length > 0 && (
                <p className="mt-2 font-mono text-[10px] text-ink/65">
                  {sources.length} source(s) saved in SQLite and ready for Phase
                  2 requirement extraction.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
};
