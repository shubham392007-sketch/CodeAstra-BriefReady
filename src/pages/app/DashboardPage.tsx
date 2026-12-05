import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  FileText,
  FolderOpen,
  MessageSquareQuote,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { SampleDataBadge, Sticker } from "@/components/brand/Sticker";
import { WoodenPencil } from "@/components/brand/FreelancerObjects";
import {
  ALL_PROJECTS,
  BAKERY_PROJECT,
  getStateCounts,
} from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type ProjectFilter = "all" | "Needs Clarification" | "Ready for Review" | "Draft Brief";

export const DashboardPage: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProjectFilter>("all");
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_PROJECTS.filter((project) => {
      const matchesStatus =
        statusFilter === "all" || project.statusLabel === statusFilter;
      const matchesSearch =
        !q ||
        project.name.toLowerCase().includes(q) ||
        project.clientName.toLowerCase().includes(q) ||
        project.source.id.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [searchQuery, statusFilter]);

  const bakeryCounts = getStateCounts(BAKERY_PROJECT.requirements);

  return (
    <AppShell
      activeSection="dashboard"
      project={BAKERY_PROJECT}
      pageTitle="PROJECT DASHBOARD"
      pageDescription="Review client requirement clarity across active projects before quoting or writing code."
      breadcrumbLabel="Dashboard"
      primaryAction={
        <button
          type="button"
          onClick={() => setNewProjectModalOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>New Project (Prototype)</span>
        </button>
      }
    >
      {/* Philosophy & Overview Strip */}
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
              EXTRACT WHAT IS STATED. EXPOSE WHAT IS UNCERTAIN. NEVER INVENT WHAT IS MISSING.
            </p>
          </div>
          <p className="mt-2 font-ui text-xs font-medium text-ink/75">
            Every project tracks Confirmed, Unclear, Missing, and Conflicting requirements back to its raw client source.
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[11px] font-bold uppercase text-ink/65">
              Active Projects
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {ALL_PROJECTS.length}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/70">
              Bakery featured
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[11px] font-bold uppercase text-ink/75">
              Confirmed
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {bakeryCounts.confirmed}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/80">
              Evidence-backed
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-[#FBF3B5] p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[11px] font-bold uppercase text-ink/75">
              Unclear + Missing
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {bakeryCounts.unclear + bakeryCounts.missing}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/80">
              {bakeryCounts.unclear} unclear · {bakeryCounts.missing} missing
            </span>
          </div>

          <div className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-4 shadow-sticker flex flex-col justify-between">
            <span className="font-mono text-[11px] font-bold uppercase text-ink/75">
              Conflicting
            </span>
            <p className="mt-2 font-display text-4xl text-ink">
              {bakeryCounts.conflicting}
            </p>
            <span className="mt-1 font-ui text-[11px] font-semibold text-ink/80">
              Needs resolution
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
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
            placeholder="Search projects or SRC-001..."
            aria-label="Search projects"
            className="w-full rounded-full border-[1.5px] border-ink bg-white py-2 pl-9 pr-4 font-ui text-xs font-medium text-ink placeholder:text-ink/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              "all",
              "Needs Clarification",
              "Ready for Review",
              "Draft Brief",
            ] as ProjectFilter[]
          ).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={cn(
                "rounded-full border-[1.5px] border-ink px-3 py-1.5 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
                statusFilter === status
                  ? "bg-ink text-cream"
                  : "bg-cream-2 text-ink hover:bg-haldi"
              )}
            >
              {status === "all" ? "All Projects" : status}
            </button>
          ))}
        </div>
      </div>

      {/* Project Cards */}
      {filteredProjects.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            NO MATCHING PROJECTS
          </p>
          <p className="mt-1 font-ui text-sm text-ink/75">
            Clear your search or filter to view the Bakery Website sample project.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
            }}
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {filteredProjects.map((project, index) => {
            const counts = getStateCounts(project.requirements);
            const isPrimary = index === 0 && project.id === "bakery-website";
            const openItems =
              counts.unclear + counts.missing + counts.conflicting;

            return (
              <article
                key={project.id}
                className={cn(
                  "flex flex-col justify-between rounded-lg border-2 border-ink bg-cream p-5 shadow-card transition-transform hover:-translate-y-0.5",
                  isPrimary && "lg:col-span-3 bg-white"
                )}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                        <FolderOpen size={11} />
                        {project.source.id} · {project.source.channel}
                      </span>
                      <SampleDataBadge />
                      {isPrimary && (
                        <span className="rounded-[6px] border-[1.5px] border-ink bg-neem px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                          SHARED PHASE 1 EXAMPLE
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-ink/65">
                      Updated {project.updatedAt}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl uppercase leading-none text-ink">
                        {project.name}
                      </h2>
                      <p className="mt-1 font-ui text-xs font-semibold text-ink/75">
                        {project.clientName} · {project.industry} ·{" "}
                        <span className="text-ink underline decoration-kesari decoration-2 underline-offset-2">
                          {project.statusLabel}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <RequirementBadge state="confirmed" />
                      <span className="font-mono text-xs font-bold text-ink mr-1">
                        {counts.confirmed}
                      </span>
                      <RequirementBadge state="unclear" />
                      <span className="font-mono text-xs font-bold text-ink mr-1">
                        {counts.unclear}
                      </span>
                      <RequirementBadge state="missing" />
                      <span className="font-mono text-xs font-bold text-ink mr-1">
                        {counts.missing}
                      </span>
                      <RequirementBadge state="conflicting" />
                      <span className="font-mono text-xs font-bold text-ink">
                        {counts.conflicting}
                      </span>
                    </div>
                  </div>

                  {/* Verbatim Source Quote Preview */}
                  <div className="mt-4 rounded-md border-[1.5px] border-ink bg-cream p-3.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                      RAW CLIENT MESSAGE ({project.source.id})
                    </span>
                    <p className="mt-1 font-mono text-xs leading-relaxed text-ink">
                      &ldquo;{project.source.rawText}&rdquo;
                    </p>
                  </div>
                </div>

                {/* Action Links */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-ink/15 pt-4">
                  <Link
                    to={`/app/workspace/${project.id}`}
                    className="br-btn br-btn-haldi px-4 py-2"
                  >
                    <Sparkles size={14} />
                    <span>Open Workspace</span>
                    <ArrowRight size={14} />
                  </Link>
                  <Link
                    to={`/app/clarifications/${project.id}`}
                    className="br-btn br-btn-mor px-4 py-2"
                  >
                    <MessageSquareQuote size={14} />
                    <span>Clarifications ({openItems})</span>
                  </Link>
                  <Link
                    to={`/app/brief/${project.id}`}
                    className="br-btn br-btn-ghost px-4 py-2"
                  >
                    <FileText size={14} />
                    <span>Brief Studio</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* New Project Prototype Modal */}
      {newProjectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-proj-title"
        >
          <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  UI PROTOTYPE ONLY
                </span>
                <h2
                  id="new-proj-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  CREATE NEW PROJECT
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
            <p className="mt-3 font-ui text-sm text-ink/80">
              Live file uploads, OCR, and AI extraction are disabled in this Phase 1 frontend prototype. Use the shared{" "}
              <strong>Bakery Website (SRC-001)</strong> project to explore the full 3-panel Workspace, Clarification Centre, and Brief Studio.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setNewProjectModalOpen(false)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Cancel
              </button>
              <Link
                to="/app/workspace/bakery-website"
                onClick={() => setNewProjectModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Open Bakery Website
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
