import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileText, MessageSquareQuote, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { ProjectProviderConfigPanel } from "@/components/app/real/ProjectProviderConfigPanel";
import { SourceListPanel } from "@/components/app/real/SourceListPanel";
import { getProject, listProjectSources } from "@/lib/api";
import type { RealProject, SourceDocument } from "@/data/appTypes";

export const ProjectOverviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [proj, srcList] = await Promise.all([
        getProject(id),
        listProjectSources(id),
      ]);
      setProject(proj);
      setSources(srcList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load project."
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
        activeSection="overview"
        project={null}
        pageTitle="LOADING PROJECT..."
        pageDescription="Fetching project details and stored sources."
        breadcrumbLabel="Project Overview"
      >
        <div className="h-40 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
      </AppShell>
    );
  }

  if (error || !project) {
    return (
      <AppShell
        activeSection="overview"
        project={null}
        pageTitle="PROJECT UNAVAILABLE"
        pageDescription={error || "Could not find or access this project."}
        breadcrumbLabel="Project Overview"
      >
        <div className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-6">
          <p className="font-ui text-sm font-bold text-ink">
            {error || "Project not found."}
          </p>
          <Link to="/app/projects" className="br-btn br-btn-haldi mt-4 px-4 py-2">
            Back to All Projects
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      activeSection="overview"
      project={project}
      pageTitle={project.name}
      pageDescription={
        [
          project.client_name,
          project.category,
          `Created ${new Date(project.created_at).toLocaleDateString()}`,
        ]
          .filter(Boolean)
          .join(" · ") || "Project overview & processing configuration"
      }
      breadcrumbLabel="Project Overview"
      primaryAction={
        <>
          <Link
            to={`/app/workspace/${project.id}`}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <Sparkles size={14} />
            <span>Open Workspace</span>
          </Link>
          <Link
            to={`/app/clarifications/${project.id}`}
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <MessageSquareQuote size={14} />
            <span>Clarifications</span>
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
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

          <section className="rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-sticker">
            <h2 className="font-display text-xl uppercase text-ink">
              REQUIREMENT ANALYSIS STATUS
            </h2>
            <p className="mt-2 font-ui text-xs text-ink/80">
              {sources.length === 0
                ? "Add a client message or upload a document in Requirement Workspace to begin extracting requirements."
                : `${sources.length} source(s) stored and preserved. Requirement extraction will run against this project's ${project.processing_config?.processing_mode.toUpperCase()} configuration in Phase 2.`}
            </p>
          </section>
        </div>

        <div className="lg:col-span-7">
          <SourceListPanel
            projectId={project.id}
            sources={sources}
            onSourceUpdated={(updated) =>
              setSources((prev) =>
                prev.map((s) => (s.id === updated.id ? updated : s))
              )
            }
            onSourceDeleted={(sourceId) =>
              setSources((prev) => prev.filter((s) => s.id !== sourceId))
            }
          />
        </div>
      </div>
    </AppShell>
  );
};
