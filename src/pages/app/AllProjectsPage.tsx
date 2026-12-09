import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Cpu,
  FolderOpen,
  Globe,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { CreateProjectModal } from "@/components/app/real/CreateProjectModal";
import { deleteProject, listProjects } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";
import { cn } from "@/lib/utils";

type ModeFilter = "all" | "online" | "offline";
type SortMode = "modified" | "alpha";
type ViewMode = "grid" | "list";

export const AllProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<RealProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("modified");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProjects(await listProjects());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load projects."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      const mode = p.processing_config?.processing_mode ?? "offline";
      const matchesMode = modeFilter === "all" || mode === modeFilter;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q) ||
        (p.category ?? "").toLowerCase().includes(q) ||
        (p.client_name ?? "").toLowerCase().includes(q);
      return matchesMode && matchesSearch;
    });

    return [...list].sort((a, b) =>
      sortMode === "alpha"
        ? a.name.localeCompare(b.name)
        : new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  }, [projects, searchQuery, modeFilter, sortMode]);

  const handleDelete = async (project: RealProject) => {
    await deleteProject(project.id);
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
  };

  return (
    <AppShell
      activeSection="projects"
      project={projects[0] ?? null}
      pageTitle="ALL PROJECTS"
      pageDescription="Your projects, processing configurations, and client sources — all in one place."
      breadcrumbLabel="All Projects"
      primaryAction={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>New Project</span>
        </button>
      }
    >
      {error ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-tint-conflicting px-4 py-3 font-ui text-sm font-semibold text-ink shadow-sticker">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="br-btn br-btn-haldi px-3 py-1.5 text-xs"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-28 w-full animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2"
            />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <FolderOpen size={36} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No projects yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-sm font-medium text-ink/80">
            Your projects will appear here once you create one.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="br-btn br-btn-haldi mt-5 px-5 py-2.5"
          >
            <Plus size={15} />
            <span>New Project</span>
          </button>
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 rounded-lg border-2 border-ink bg-cream-2 p-3.5 shadow-sticker lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center flex-1">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search projects..."
                  aria-label="Search projects"
                  className="w-full rounded-full border-[1.5px] border-ink bg-white py-2 pl-9 pr-4 font-ui text-xs font-medium text-ink placeholder:text-ink/50"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "online", "offline"] as ModeFilter[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModeFilter(m)}
                    className={cn(
                      "rounded-full border-[1.5px] border-ink px-3 py-1.5 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
                      modeFilter === m
                        ? "bg-ink text-cream"
                        : "bg-cream text-ink hover:bg-haldi"
                    )}
                  >
                    {m === "all" ? "All" : m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <select
                aria-label="Sort projects"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="rounded-full border-[1.5px] border-ink bg-white px-3 py-1.5 font-ui text-xs font-bold text-ink"
              >
                <option value="modified">Sort: Last Modified</option>
                <option value="alpha">Sort: Alphabetical (A–Z)</option>
              </select>

              <div
                role="group"
                aria-label="View layout"
                className="inline-flex rounded-full border-[1.5px] border-ink bg-cream p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-ui text-[11px] font-bold",
                    viewMode === "grid" ? "bg-haldi text-ink" : "text-ink/70"
                  )}
                >
                  <LayoutGrid size={13} />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-ui text-[11px] font-bold",
                    viewMode === "list" ? "bg-haldi text-ink" : "text-ink/70"
                  )}
                >
                  <List size={13} />
                  <span>List</span>
                </button>
              </div>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
              <p className="font-display text-2xl uppercase text-ink">
                No projects match your filters
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setModeFilter("all");
                }}
                className="br-btn br-btn-haldi mt-4 px-4 py-2"
              >
                Clear Filters
              </button>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {filteredProjects.map((project) => {
                const cfg = project.processing_config;
                const isOnline = cfg?.processing_mode === "online";
                return (
                  <article
                    key={project.id}
                    className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-5 shadow-card"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] border-ink px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase",
                              isOnline ? "bg-[#DDF0FA]" : "bg-[#D7F7E3]"
                            )}
                          >
                            {isOnline ? <Globe size={11} /> : <Cpu size={11} />}
                            <span>
                              {isOnline ? "Online · Sarvam" : "Offline · Ollama"}
                            </span>
                          </span>
                          {project.is_shared && (
                            <span className="inline-flex items-center rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                              Shared · {project.project_permission || "viewer"}
                            </span>
                          )}
                        </div>
                        {!project.is_shared && (
                          <button
                            type="button"
                            onClick={() => handleDelete(project)}
                            aria-label={`Delete ${project.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/25 bg-cream text-ink/70 hover:bg-[#FFD9C2] hover:text-ink"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                      <h2 className="mt-3 font-display text-2xl uppercase text-ink">
                        {project.name}
                      </h2>
                      <p className="mt-1 font-ui text-xs font-semibold text-ink/75">
                        {[project.client_name, project.category]
                          .filter(Boolean)
                          .join(" · ") || "No client or category specified"}
                      </p>
                      {project.description && (
                        <p className="mt-1.5 font-ui text-xs text-ink/80">
                          {project.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-3.5">
                      <span className="font-mono text-[10px] font-bold text-ink/70">
                        {project.source_count} source(s) ·{" "}
                        {cfg?.configuration_status ?? "Not Configured"}
                      </span>
                      <Link
                        to={`/app/projects/${project.id}`}
                        className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
                      >
                        <span>Open Project</span>
                        <ArrowRight size={13} />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProjects.map((project) => {
                const cfg = project.processing_config;
                return (
                  <div
                    key={project.id}
                    className="flex flex-col gap-3 rounded-lg border-2 border-ink bg-white p-4 shadow-sticker sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-xl uppercase text-ink">
                          {project.name}
                        </h2>
                        {project.is_shared && (
                          <span className="inline-flex items-center rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                            Shared · {project.project_permission || "viewer"}
                          </span>
                        )}
                      </div>
                      <p className="font-ui text-xs text-ink/75 truncate">
                        {[
                          project.client_name,
                          project.category,
                          `${project.source_count} source(s)`,
                          cfg?.processing_mode === "online"
                            ? "Online (Sarvam)"
                            : "Offline (Ollama)",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/app/projects/${project.id}`}
                        className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
                      >
                        <span>Open Project</span>
                        <ArrowRight size={13} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => {
          setProjects((prev) => [created, ...prev]);
          navigate(`/app/projects/${created.id}`);
        }}
      />
    </AppShell>
  );
};
