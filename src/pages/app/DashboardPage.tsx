import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Cpu,
  FolderOpen,
  Globe,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { CreateProjectModal } from "@/components/app/real/CreateProjectModal";
import { WoodenPencil } from "@/components/brand/FreelancerObjects";
import { Sticker } from "@/components/brand/Sticker";
import { useAuth } from "@/context/AuthContext";
import { listProjects } from "@/lib/api";
import { perfMark, perfMeasure } from "@/lib/perfInstrumentation";
import { fetchWithDedupe, getCachedValue, invalidateUserCache } from "@/lib/swrCache";
import type { RealProject } from "@/data/appTypes";
import { cn } from "@/lib/utils";

type ModeFilter = "all" | "online" | "offline";

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const initialCached = getCachedValue<RealProject[]>(user?.id, "projects");
  const [projects, setProjects] = useState<RealProject[]>(initialCached ?? []);
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async (force = false) => {
    if (!force) {
      const cached = getCachedValue<RealProject[]>(user?.id, "projects");
      if (cached) {
        setProjects(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      invalidateUserCache(user?.id);
      setLoading(true);
    }
    setError(null);
    try {
      const data = await fetchWithDedupe(user?.id, "projects", listProjects);
      setProjects(data);
      perfMark("dashboard:api_done");
      perfMeasure("dashboard_load", "auth:profile_ready", "dashboard:api_done");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load projects."
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    perfMark("workspace:mount");
    void load();
  }, [load]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const mode = p.processing_config?.processing_mode ?? "offline";
      const matchesMode = modeFilter === "all" || mode === modeFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.client_name ?? "").toLowerCase().includes(q) ||
        (p.category ?? "").toLowerCase().includes(q);
      return matchesMode && matchesQuery;
    });
  }, [projects, searchQuery, modeFilter]);

  const totalSources = projects.reduce((acc, p) => acc + p.source_count, 0);
  const onlineCount = projects.filter(
    (p) => p.processing_config?.processing_mode === "online"
  ).length;
  const offlineCount = projects.filter(
    (p) => p.processing_config?.processing_mode === "offline"
  ).length;

  return (
    <AppShell
      activeSection="dashboard"
      project={projects[0] ?? null}
      pageTitle="PROJECT DASHBOARD"
      pageDescription="Create projects, configure Online or Offline AI processing per project, and collect real client inputs."
      breadcrumbLabel="Dashboard"
      primaryAction={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>Create Project</span>
        </button>
      }
    >
      {/* Philosophy & Real Counts Strip */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <Sticker color="haldi" rotate={-2}>
                CORE PHILOSOPHY
              </Sticker>
              <WoodenPencil className="h-4 w-12 -rotate-6" />
            </div>
            <p className="mt-3 font-display text-2xl uppercase leading-tight text-ink">
              EXTRACT WHAT IS STATED. EXPOSE WHAT IS UNCERTAIN. NEVER INVENT WHAT
              IS MISSING.
            </p>
          </div>
          <p className="mt-2 font-ui text-xs font-medium text-ink/75">
            Every project keeps its own Online (Sarvam AI) or Offline (Ollama qwen3:8b) configuration and preserved source files.
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Projects
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {loading && projects.length === 0 ? "—" : projects.length}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/70">
              Owned by you
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Stored Sources
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {loading && projects.length === 0 ? "—" : totalSources}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/70">
              Messages &amp; files
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-[#DDF0FA] p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Online Mode
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {loading && projects.length === 0 ? "—" : onlineCount}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/80">
              Sarvam AI
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Offline Mode
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {loading && projects.length === 0 ? "—" : offlineCount}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/80">
              Local Ollama
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-lg border-2 border-ink bg-[#FFD9C2] p-4 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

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
            Create your first project to start understanding client requirements.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="br-btn br-btn-haldi mt-5 px-5 py-2.5"
          >
            <Plus size={15} />
            <span>Create Project</span>
          </button>
        </div>
      ) : (
        <>
          {/* Search & Mode Filter */}
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search your projects..."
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
                      : "bg-cream-2 text-ink hover:bg-haldi"
                  )}
                >
                  {m === "all"
                    ? "All Modes"
                    : m === "online"
                      ? "Online (Sarvam)"
                      : "Offline (Ollama)"}
                </button>
              ))}
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
              <p className="font-display text-2xl uppercase text-ink">
                No matching projects
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setModeFilter("all");
                }}
                className="br-btn br-btn-haldi mt-3 px-4 py-2"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {filteredProjects.map((project) => {
                const cfg = project.processing_config;
                const isOnline = cfg?.processing_mode === "online";
                const counts = project.progress_counts;
                return (
                  <article
                    key={project.id}
                    className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-5 shadow-card"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] border-ink px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase",
                              isOnline ? "bg-[#DDF0FA]" : "bg-[#D7F7E3]"
                            )}
                          >
                            {isOnline ? <Globe size={11} /> : <Cpu size={11} />}
                            <span>
                              {isOnline
                                ? "Online · Sarvam AI"
                                : `Offline · ${cfg?.model_identifier || "qwen3:8b"}`}
                            </span>
                          </span>
                          {project.is_shared && (
                            <span className="inline-flex items-center rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                              Shared · {project.project_permission || "viewer"}
                            </span>
                          )}
                        </div>

                        <span className="rounded border border-ink/30 bg-cream px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                          {cfg?.configuration_status ?? "Not Configured"}
                        </span>
                      </div>

                      <h2 className="mt-3 font-display text-2xl uppercase leading-tight text-ink">
                        {project.name}
                      </h2>
                      <p className="mt-1 font-ui text-xs font-semibold text-ink/75">
                        {[project.client_name, project.category]
                          .filter(Boolean)
                          .join(" · ") || "No client or category specified"}
                      </p>
                      {project.description && (
                        <p className="mt-2 font-ui text-xs text-ink/80">
                          {project.description}
                        </p>
                      )}

                      {counts && counts.total_requirements > 0 ? (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/app/workspace/${project.id}?state=confirmed`}
                            className="rounded border border-ink bg-[#D7F7E3] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                          >
                            {counts.confirmed} Confirmed
                          </Link>
                          <Link
                            to={`/app/workspace/${project.id}?state=unclear`}
                            className="rounded border border-ink bg-[#FCF4A3] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                          >
                            {counts.unclear} Unclear
                          </Link>
                          <Link
                            to={`/app/workspace/${project.id}?state=missing`}
                            className="rounded border border-ink bg-[#FCD8F8] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                          >
                            {counts.missing} Missing
                          </Link>
                          {counts.conflicting > 0 && (
                            <Link
                              to={`/app/workspace/${project.id}?state=conflicting`}
                              className="rounded border border-ink bg-[#FFD9C2] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                            >
                              {counts.conflicting} Conflicting
                            </Link>
                          )}
                          <Link
                            to={`/app/clarifications/${project.id}`}
                            className="rounded border border-ink bg-[#DDF0FA] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                          >
                            {counts.open_clarifications} Open Clarifications
                          </Link>
                        </div>
                      ) : (
                        <p className="mt-3 font-mono text-[10px] font-semibold uppercase text-ink/55">
                          No requirements analyzed yet
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-3.5">
                      <span className="font-mono text-[11px] font-bold text-ink/70">
                        {project.source_count} source(s)
                        {counts && counts.total_requirements > 0
                          ? ` · ${counts.reviewed}/${counts.total_requirements} reviewed`
                          : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/app/projects/${project.id}`}
                          className="br-btn br-btn-ghost px-3 py-2 text-[11px]"
                        >
                          Overview
                        </Link>
                        <Link
                          to={`/app/workspace/${project.id}`}
                          className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
                        >
                          <Sparkles size={13} />
                          <span>Workspace</span>
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                    </div>
                  </article>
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
          navigate(`/app/workspace/${created.id}`);
        }}
      />
    </AppShell>
  );
};
