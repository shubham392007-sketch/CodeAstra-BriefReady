import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  FileText,
  MessageSquareQuote,
  MoreVertical,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { ActivityTimeline } from "@/components/app/phase2/ActivityTimeline";
import { ProjectStatusBadge } from "@/components/app/phase2/ProjectStatusBadge";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  getProjectById,
  getStateCounts,
  type ReqState,
} from "@/data/mockProjects";

export const ProjectOverviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const project = getProjectById(id);
  const counts = getStateCounts(project.requirements);
  const unresolvedCount = counts.unclear + counts.missing + counts.conflicting;

  const [moreOpen, setMoreOpen] = useState(false);
  const [rawModalOpen, setRawModalOpen] = useState(false);

  const confirmedReqs = project.requirements.filter(
    (r) => r.state === "confirmed"
  );

  const statusBreakdown: { state: ReqState; count: number; note: string }[] = [
    { state: "confirmed", count: counts.confirmed, note: "Backed by source" },
    { state: "unclear", count: counts.unclear, note: "Needs definition" },
    { state: "missing", count: counts.missing, note: "Never invented" },
    {
      state: "conflicting",
      count: counts.conflicting,
      note: "Contradiction found",
    },
  ];

  return (
    <AppShell
      activeSection="overview"
      project={project}
      pageTitle={project.name}
      pageDescription={`${project.category} · Created ${project.createdAt} · Last modified ${project.updatedAt}`}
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
            <span>Open Clarifications</span>
          </Link>
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-ghost px-4 py-2.5"
          >
            <FileText size={14} />
            <span>Open Brief Studio</span>
          </Link>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="More project options"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream-2 text-ink hover:bg-haldi"
            >
              <MoreVertical size={16} />
            </button>
            {moreOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMoreOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1.5 w-48 rounded-md border-2 border-ink bg-cream p-1.5 shadow-btn"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setRawModalOpen(true);
                    }}
                    className="block w-full rounded px-2.5 py-1.5 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    View Original Request
                  </button>
                  <Link
                    to="/app/exports"
                    onClick={() => setMoreOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Prepare Export (Prototype)
                  </Link>
                  <Link
                    to="/app/projects"
                    onClick={() => setMoreOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Back to All Projects
                  </Link>
                </div>
              </>
            )}
          </div>
        </>
      }
    >
      {/* Status & Sample Metadata Strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-cream-2 px-4 py-3 shadow-sticker">
        <div className="flex flex-wrap items-center gap-2">
          <ProjectStatusBadge status={project.statusLabel} />
          <SampleDataBadge />
          <span className="font-mono text-xs font-bold text-ink/75">
            Client: {project.clientName} · Source: {project.source.id}
          </span>
        </div>
        <span className="font-mono text-[11px] font-semibold text-ink/70">
          Illustrative Phase 1 &amp; 2 Mock Project
        </span>
      </div>

      {/* Project Progress Overview (No invented % accuracy) */}
      <section aria-label="Project progress overview" className="mb-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Requirements Reviewed
            </span>
            <p className="mt-1.5 font-display text-3xl text-ink">
              {counts.total}
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Confirmed
            </span>
            <p className="mt-1.5 font-display text-3xl text-ink">
              {counts.confirmed}
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-[#FBF3B5] p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Unresolved
            </span>
            <p className="mt-1.5 font-display text-3xl text-ink">
              {unresolvedCount}
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Open Questions
            </span>
            <p className="mt-1.5 font-display text-3xl text-ink">
              {unresolvedCount}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Brief Status
            </span>
            <p className="mt-1.5 font-ui text-xs font-bold leading-snug text-ink">
              {project.briefStatus}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Original Request Summary */}
          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                  READ-ONLY CLIENT SOURCE · {project.source.id}
                </span>
                <h2 className="font-display text-2xl uppercase text-ink">
                  ORIGINAL REQUEST SUMMARY
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRawModalOpen(true)}
                className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
              >
                <Eye size={13} />
                <span>View Original Request</span>
              </button>
            </div>
            <blockquote className="mt-3 rounded-md border-[1.5px] border-ink bg-cream p-4 font-mono text-xs leading-relaxed text-ink">
              &ldquo;{project.source.rawText}&rdquo;
            </blockquote>
          </section>

          {/* Requirement Summary (Clickable -> Filtered Workspace) */}
          <section className="rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card">
            <h2 className="font-display text-2xl uppercase text-ink">
              REQUIREMENT SUMMARY
            </h2>
            <p className="mt-1 font-ui text-xs text-ink/75">
              Select any status to open the Requirement Workspace with that filter applied.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {statusBreakdown.map((item) => (
                <Link
                  key={item.state}
                  to={`/app/workspace/${project.id}?state=${item.state}`}
                  className="group flex items-center justify-between rounded-md border-2 border-ink bg-white p-3.5 shadow-sticker hover:bg-haldi/35 transition-colors"
                >
                  <div>
                    <RequirementBadge state={item.state} size="md" />
                    <p className="mt-1.5 font-ui text-xs font-medium text-ink/75">
                      {item.note}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-3xl text-ink">
                      {item.count}
                    </span>
                    <ArrowRight
                      size={15}
                      className="text-ink/60 transition-transform group-hover:translate-x-0.5"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Open Decisions */}
          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
            <h2 className="font-display text-2xl uppercase text-ink">
              OPEN DECISIONS ({project.openDecisions.length})
            </h2>
            <p className="mt-1 font-ui text-xs text-ink/75">
              Unresolved scope and planning questions linked to Clarifications or Workspace.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {project.openDecisions.map((dec) => {
                const to =
                  dec.target === "clarifications"
                    ? `/app/clarifications/${project.id}`
                    : `/app/workspace/${project.id}?state=${dec.state}`;
                return (
                  <Link
                    key={dec.id}
                    to={to}
                    className="flex flex-col justify-between rounded-md border-[1.5px] border-ink bg-cream p-3 hover:bg-haldi/35 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-ui text-xs font-bold text-ink">
                        {dec.topic}
                      </span>
                      <RequirementBadge state={dec.state} />
                    </div>
                    <p className="mt-1.5 font-ui text-xs text-ink/80">
                      {dec.summary}
                    </p>
                    <span className="mt-2 font-mono text-[10px] font-bold text-ink/65">
                      {dec.reqId} → Open
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Latest Brief Preview */}
          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                  LATEST BRIEF PREVIEW
                </span>
                <h2 className="font-display text-2xl uppercase text-ink">
                  {project.name} — PROJECT BRIEF
                </h2>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-ink/75">
              <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 text-ink">
                {project.briefStatus}
              </span>
              <span>Modified {project.updatedAt}</span>
            </div>

            <div className="mt-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                CONFIRMED SCOPE PREVIEW ({confirmedReqs.length})
              </p>
              <ul className="mt-2 space-y-2">
                {confirmedReqs.map((req) => (
                  <li
                    key={req.id}
                    className="rounded-md border-[1.5px] border-ink bg-[#D7F7E3]/55 p-2.5 font-ui text-xs"
                  >
                    <span className="font-bold text-ink">
                      {req.id}: {req.title}
                    </span>
                    <p className="mt-0.5 text-ink/80">{req.summary}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-4">
              <Link
                to={`/app/brief/${project.id}`}
                className="br-btn br-btn-haldi w-full py-2.5"
              >
                <FileText size={14} />
                <span>Open in Brief Studio</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </section>

          {/* Recent Activity Timeline */}
          <section className="rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-2xl uppercase text-ink">
                RECENT ACTIVITY
              </h2>
              <span className="rounded-[6px] border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink/75">
                SAMPLE RECORDS
              </span>
            </div>
            <ActivityTimeline records={project.activityTimeline} />
          </section>
        </div>
      </div>

      {/* View Original Request Modal */}
      {rawModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="raw-req-title"
        >
          <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  {project.source.id} · {project.source.channel}
                </span>
                <h2
                  id="raw-req-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  ORIGINAL CLIENT REQUEST
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRawModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-2 font-ui text-xs font-semibold text-ink/70">
              From {project.source.sender} · {project.source.receivedAt}
            </p>
            <blockquote className="mt-3 rounded-md border-2 border-ink bg-white p-4 font-mono text-xs leading-relaxed text-ink">
              &ldquo;{project.source.rawText}&rdquo;
            </blockquote>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRawModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
