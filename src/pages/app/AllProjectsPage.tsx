import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { ProjectCard } from "@/components/app/phase2/ProjectCard";
import { ProjectListRow } from "@/components/app/phase2/ProjectListRow";
import { ProjectSummary } from "@/components/app/phase2/ProjectSummary";
import {
  ALL_PROJECTS,
  BAKERY_PROJECT,
  type ProjectStatusLabel,
} from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | ProjectStatusLabel;
type SortMode = "modified" | "alpha";
type ViewMode = "grid" | "list";

export const AllProjectsPage: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("modified");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ALL_PROJECTS.filter((project) => {
      const matchesStatus =
        statusFilter === "all" || project.statusLabel === statusFilter;
      const matchesSearch =
        !q ||
        project.name.toLowerCase().includes(q) ||
        project.shortDescription.toLowerCase().includes(q) ||
        project.category.toLowerCase().includes(q) ||
        project.source.id.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "alpha") {
        return a.name.localeCompare(b.name);
      }
      return a.modifiedOrder - b.modifiedOrder;
    });
  }, [searchQuery, statusFilter, sortMode]);

  return (
    <AppShell
      activeSection="projects"
      project={BAKERY_PROJECT}
      pageTitle="ALL PROJECTS"
      pageDescription="Your projects, requirements and briefs — all in one place."
      breadcrumbLabel="All Projects"
      primaryAction={
        <button
          type="button"
          onClick={() => setNewProjectModalOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>New Project</span>
        </button>
      }
    >
      {/* Compact Illustrative Project Summary */}
      <div className="mb-6">
        <ProjectSummary projects={ALL_PROJECTS} />
      </div>

      {/* Search, Filters, Sort & View Toggle */}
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
            {(
              [
                "all",
                "Needs Clarification",
                "In Progress",
                "Brief Draft",
              ] as StatusFilter[]
            ).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={cn(
                  "rounded-full border-[1.5px] border-ink px-3 py-1.5 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
                  statusFilter === status
                    ? "bg-ink text-cream"
                    : "bg-cream text-ink hover:bg-haldi"
                )}
              >
                {status === "all" ? "All" : status}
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
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-ui text-[11px] font-bold transition-colors",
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
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-ui text-[11px] font-bold transition-colors",
                viewMode === "list" ? "bg-haldi text-ink" : "text-ink/70"
              )}
            >
              <List size={13} />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Empty State or Project Cards / Rows */}
      {filteredProjects.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            NO PROJECTS MATCH YOUR FILTERS
          </p>
          <p className="mt-1 font-ui text-xs font-medium text-ink/75">
            Reset the search term or status filter to view all illustrative mock projects.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
            }}
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            Clear Filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filteredProjects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProjects.map((project) => (
            <ProjectListRow key={project.id} project={project} />
          ))}
        </div>
      )}

      {/* New Project Prototype Modal */}
      {newProjectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="all-proj-new-title"
        >
          <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  VISUAL PROTOTYPE ONLY
                </span>
                <h2
                  id="all-proj-new-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  NEW PROJECT
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 font-ui text-xs leading-relaxed text-ink/80">
              Project creation and persistence are disabled in this frontend prototype. Explore{" "}
              <strong>Bakery Website</strong> to inspect the full requirement extraction, clarification, and brief workflow.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Close
              </button>
              <Link
                to="/app/projects/bakery-website"
                onClick={() => setNewProjectModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                <span>Open Bakery Website</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
