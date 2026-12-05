import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, FolderOpen, MoreVertical } from "lucide-react";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import { SampleDataBadge } from "@/components/brand/Sticker";
import { getStateCounts, type BriefProject } from "@/data/mockProjects";

interface ProjectCardProps {
  project: BriefProject;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({ project }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const counts = getStateCounts(project.requirements);
  const openQuestions = counts.unclear + counts.missing + counts.conflicting;

  return (
    <article className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-5 shadow-card transition-transform hover:-translate-y-0.5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <ProjectStatusBadge status={project.statusLabel} />
            <SampleDataBadge />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={`More options for ${project.name}`}
              aria-expanded={menuOpen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink/25 bg-cream text-ink hover:border-ink hover:bg-haldi"
            >
              <MoreVertical size={15} />
            </button>
            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1.5 w-48 rounded-md border-2 border-ink bg-cream p-1.5 shadow-btn"
                >
                  <Link
                    to={`/app/projects/${project.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Project Overview
                  </Link>
                  <Link
                    to={`/app/workspace/${project.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Open Workspace
                  </Link>
                  <Link
                    to={`/app/clarifications/${project.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Clarification Centre
                  </Link>
                  <Link
                    to={`/app/brief/${project.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Brief Studio
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-3">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
            <FolderOpen size={11} />
            {project.category} · {project.source.id}
          </span>
          <h2 className="mt-1 font-display text-2xl uppercase leading-tight text-ink">
            {project.name}
          </h2>
          <p className="mt-1.5 font-ui text-xs font-medium leading-relaxed text-ink/80">
            {project.shortDescription}
          </p>
        </div>

        {/* Requirement Status Summary */}
        <div className="mt-4 rounded-md border-[1.5px] border-ink/20 bg-cream p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <RequirementBadge state="confirmed" />
            <span className="font-mono text-[11px] font-bold mr-1">
              {counts.confirmed}
            </span>
            <RequirementBadge state="unclear" />
            <span className="font-mono text-[11px] font-bold mr-1">
              {counts.unclear}
            </span>
            <RequirementBadge state="missing" />
            <span className="font-mono text-[11px] font-bold mr-1">
              {counts.missing}
            </span>
            <RequirementBadge state="conflicting" />
            <span className="font-mono text-[11px] font-bold">
              {counts.conflicting}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-2 font-mono text-[10px] font-semibold text-ink/75">
            <span>{openQuestions} Open Questions</span>
            <span>{project.briefStatus}</span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-ink/15 pt-3.5">
        <span className="font-mono text-[10px] font-semibold text-ink/60">
          Modified {project.updatedAt}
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
};
