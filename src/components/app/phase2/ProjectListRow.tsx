import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MoreVertical } from "lucide-react";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import { getStateCounts, type BriefProject } from "@/data/mockProjects";

interface ProjectListRowProps {
  project: BriefProject;
}

export const ProjectListRow: React.FC<ProjectListRowProps> = ({ project }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const counts = getStateCounts(project.requirements);
  const openQuestions = counts.unclear + counts.missing + counts.conflicting;

  return (
    <div className="flex flex-col gap-3 rounded-lg border-2 border-ink bg-white p-4 shadow-sticker lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-xl uppercase text-ink">
            {project.name}
          </h2>
          <ProjectStatusBadge status={project.statusLabel} />
          <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
            {project.category}
          </span>
        </div>
        <p className="mt-1 font-ui text-xs text-ink/75 truncate">
          {project.shortDescription}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] font-bold text-ink">
        <span className="rounded bg-[#D7F7E3] border border-ink px-2 py-0.5">
          {counts.confirmed} Confirmed
        </span>
        <span className="rounded bg-[#FBF3B5] border border-ink px-2 py-0.5">
          {counts.unclear} Unclear
        </span>
        <span className="rounded bg-[#ECE8E2] border border-dashed border-ink px-2 py-0.5">
          {counts.missing} Missing
        </span>
        <span className="rounded bg-[#FFD9C2] border border-ink px-2 py-0.5">
          {counts.conflicting} Conflicting
        </span>
        <span className="text-ink/70">{openQuestions} Open Qs</span>
        <span className="text-ink/60 hidden sm:inline">{project.updatedAt}</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link
          to={`/app/projects/${project.id}`}
          className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
        >
          <span>Open Project</span>
          <ArrowRight size={13} />
        </Link>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={`More options for ${project.name}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi"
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
                className="absolute right-0 z-20 mt-1.5 w-44 rounded-md border-2 border-ink bg-cream p-1.5 shadow-btn"
              >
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
                  Clarifications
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
    </div>
  );
};
