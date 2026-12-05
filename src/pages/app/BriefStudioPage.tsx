import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Check,
  Download,
  Eye,
  FileText,
  MessageSquareQuote,
  Sparkles,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { SampleDataBadge } from "@/components/brand/Sticker";
import { getProjectById, getStateCounts } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

interface SectionVisibility {
  summary: boolean;
  confirmed: boolean;
  unclearAndConflicts: boolean;
  missing: boolean;
  nextSteps: boolean;
  appendix: boolean;
}

export const BriefStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const project = getProjectById(id);
  const counts = getStateCounts(project.requirements);

  const [execSummary, setExecSummary] = useState(project.executiveSummary);
  const [sections, setSections] = useState<SectionVisibility>({
    summary: true,
    confirmed: true,
    unclearAndConflicts: true,
    missing: true,
    nextSteps: true,
    appendix: true,
  });
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const confirmedReqs = project.requirements.filter(
    (r) => r.state === "confirmed"
  );
  const unclearAndConflicting = project.requirements.filter(
    (r) => r.state === "unclear" || r.state === "conflicting"
  );
  const missingReqs = project.requirements.filter((r) => r.state === "missing");

  const toggleSection = (key: keyof SectionVisibility) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyMarkdown = () => {
    const md = `# ${project.name} — Project Brief\nClient: ${project.clientName}\nSource: ${project.source.id} (${project.source.channel})\n\n## Executive Summary\n${execSummary}\n\n## Confirmed Scope (${confirmedReqs.length})\n${confirmedReqs
      .map((r) => `- **${r.id} ${r.title}**: ${r.summary} (Evidence: "${r.sourceQuote}")`)
      .join("\n")}\n\n## Open Uncertainties & Conflicts (${unclearAndConflicting.length})\n${unclearAndConflicting
      .map((r) => `- **[${r.state.toUpperCase()}] ${r.id} ${r.title}**: ${r.summary}`)
      .join("\n")}\n\n## Missing Information (${missingReqs.length})\n${missingReqs
      .map((r) => `- **[MISSING] ${r.id} ${r.title}**: ${r.summary}`)
      .join("\n")}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(md).catch(() => {});
    }
    setCopiedBrief(true);
    window.setTimeout(() => setCopiedBrief(false), 1600);
  };

  return (
    <AppShell
      activeSection="brief"
      project={project}
      pageTitle="BRIEF STUDIO"
      pageDescription="Review and assemble a transparent, evidence-backed client brief where gaps and conflicts stay visible."
      breadcrumbLabel="Brief Studio"
      primaryAction={
        <>
          <button
            type="button"
            onClick={() => setPreviewModalOpen(true)}
            className="br-btn br-btn-ghost px-4 py-2.5"
          >
            <Eye size={14} />
            <span>Client Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <Download size={14} />
            <span>Export (Prototype)</span>
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Studio Controls */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 sm:p-5 shadow-card">
            <h2 className="font-display text-xl uppercase text-ink">
              BRIEF SECTIONS
            </h2>
            <p className="mt-1 font-ui text-xs text-ink/75">
              Toggle sections included in this local brief preview.
            </p>

            <div className="mt-3.5 space-y-2">
              {(
                [
                  { key: "summary", label: "Executive Summary" },
                  {
                    key: "confirmed",
                    label: `Confirmed Scope (${counts.confirmed})`,
                  },
                  {
                    key: "unclearAndConflicts",
                    label: `Unclear & Conflicting (${
                      counts.unclear + counts.conflicting
                    })`,
                  },
                  {
                    key: "missing",
                    label: `Missing Information (${counts.missing})`,
                  },
                  { key: "nextSteps", label: "Recommended Next Steps" },
                  {
                    key: "appendix",
                    label: `Source Appendix (${project.source.id})`,
                  },
                ] as { key: keyof SectionVisibility; label: string }[]
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink hover:bg-white"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={sections[item.key]}
                    onChange={() => toggleSection(item.key)}
                    className="h-4 w-4 accent-ink"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-lg border-2 border-ink bg-cream p-4 sm:p-5 shadow-sticker">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
              QUICK NAVIGATION
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <Link
                to={`/app/workspace/${project.id}`}
                className="br-btn br-btn-ghost justify-start px-3.5 py-2 text-xs"
              >
                <Sparkles size={14} />
                <span>Back to Workspace</span>
              </Link>
              <Link
                to={`/app/clarifications/${project.id}`}
                className="br-btn br-btn-mor justify-start px-3.5 py-2 text-xs"
              >
                <MessageSquareQuote size={14} />
                <span>Resolve Open Items ({counts.unclear + counts.missing + counts.conflicting})</span>
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Editorial Document Paper */}
        <article className="lg:col-span-8 rounded-lg border-2 border-ink bg-white p-5 sm:p-8 shadow-card">
          {/* Document Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  <FileText size={11} />
                  BRIEFREADY DOCUMENT
                </span>
                <SampleDataBadge />
              </div>
              <h2 className="font-display text-3xl sm:text-4xl uppercase leading-none text-ink">
                {project.name} — PROJECT BRIEF
              </h2>
              <p className="mt-1.5 font-ui text-xs font-semibold text-ink/75">
                Client: {project.clientName} · Source: {project.source.id} (
                {project.source.channel}) · Status: {project.statusLabel}
              </p>
            </div>

            <div className="rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 text-right">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                CLARITY BREAKDOWN
              </p>
              <p className="mt-0.5 font-mono text-xs font-bold text-ink">
                {counts.confirmed}C · {counts.unclear}U · {counts.missing}M ·{" "}
                {counts.conflicting}X
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-7">
            {/* 1. Executive Summary (Locally Editable) */}
            {sections.summary && (
              <section>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="font-display text-xl uppercase text-ink">
                    1. EXECUTIVE SUMMARY
                  </h3>
                  <span className="font-mono text-[10px] font-semibold uppercase text-ink/60">
                    Editable locally
                  </span>
                </div>
                <textarea
                  rows={3}
                  aria-label="Executive Summary"
                  value={execSummary}
                  onChange={(e) => setExecSummary(e.target.value)}
                  className="w-full rounded-md border-[1.5px] border-ink/35 bg-cream/60 p-3 font-ui text-sm leading-relaxed text-ink focus:border-ink"
                />
              </section>
            )}

            {/* 2. Confirmed Scope */}
            {sections.confirmed && (
              <section>
                <h3 className="font-display text-xl uppercase text-ink mb-3">
                  2. CONFIRMED SCOPE ({confirmedReqs.length})
                </h3>
                <div className="space-y-2.5">
                  {confirmedReqs.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-md border-[1.5px] border-ink bg-[#D7F7E3]/55 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-ui text-sm font-bold text-ink">
                          {req.id}: {req.title}
                        </span>
                        <RequirementBadge state={req.state} />
                      </div>
                      <p className="mt-1 font-ui text-xs text-ink/85">
                        {req.summary}
                      </p>
                      <p className="mt-1.5 font-mono text-[11px] text-ink/70">
                        Evidence ({req.sourceId}): &ldquo;{req.sourceQuote}&rdquo;
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Open Uncertainties & Conflicts */}
            {sections.unclearAndConflicts && (
              <section>
                <h3 className="font-display text-xl uppercase text-ink mb-3">
                  3. OPEN UNCERTAINTIES &amp; CONFLICTS (
                  {unclearAndConflicting.length})
                </h3>
                <div className="space-y-2.5">
                  {unclearAndConflicting.map((req) => (
                    <div
                      key={req.id}
                      className={cn(
                        "rounded-md border-[1.5px] border-ink p-3.5",
                        req.state === "conflicting"
                          ? "bg-[#FFD9C2]/65"
                          : "bg-[#FBF3B5]/65"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-ui text-sm font-bold text-ink">
                          {req.id}: {req.title}
                        </span>
                        <RequirementBadge state={req.state} />
                      </div>
                      <p className="mt-1 font-ui text-xs text-ink/85">
                        {req.summary}
                      </p>
                      <p className="mt-1.5 font-mono text-[11px] text-ink/70">
                        Source ({req.sourceId}): &ldquo;{req.sourceQuote}&rdquo;
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4. Missing Information */}
            {sections.missing && (
              <section>
                <h3 className="font-display text-xl uppercase text-ink mb-3">
                  4. MISSING INFORMATION — NOT INVENTED ({missingReqs.length})
                </h3>
                <div className="space-y-2.5">
                  {missingReqs.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-md border-[1.5px] border-dashed border-ink bg-taupe/35 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-ui text-sm font-bold text-ink">
                          {req.id}: {req.title}
                        </span>
                        <RequirementBadge state={req.state} />
                      </div>
                      <p className="mt-1 font-ui text-xs text-ink/85">
                        {req.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. Recommended Next Steps */}
            {sections.nextSteps && (
              <section>
                <h3 className="font-display text-xl uppercase text-ink mb-2.5">
                  5. RECOMMENDED NEXT STEPS
                </h3>
                <ol className="list-decimal space-y-1.5 pl-5 font-ui text-xs sm:text-sm font-medium text-ink/90">
                  {project.recommendedNextSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </section>
            )}

            {/* 6. Source Appendix */}
            {sections.appendix && (
              <section className="rounded-md border-[1.5px] border-ink bg-cream p-4">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  6. SOURCE APPENDIX · {project.source.id} ({project.source.channel})
                </h3>
                <p className="mt-2 font-mono text-xs leading-relaxed text-ink/85">
                  &ldquo;{project.source.rawText}&rdquo;
                </p>
              </section>
            )}
          </div>
        </article>
      </div>

      {/* Client Preview Modal */}
      {previewModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-preview-title"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-lg border-2 border-ink bg-white p-6 shadow-card">
            <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-neem px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  READ-ONLY CLIENT VIEW (PROTOTYPE)
                </span>
                <h2
                  id="client-preview-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  {project.name} — CLIENT BRIEF
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                aria-label="Close preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-4 font-ui text-sm leading-relaxed text-ink">
              {execSummary}
            </p>
            <div className="mt-4 rounded-md border-[1.5px] border-ink bg-cream p-3.5 font-mono text-xs text-ink">
              Confirmed: {counts.confirmed} · Unclear: {counts.unclear} · Missing:{" "}
              {counts.missing} · Conflicting: {counts.conflicting} (from{" "}
              {project.source.id})
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Prototype Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  UI PROTOTYPE ONLY
                </span>
                <h2
                  id="export-modal-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  EXPORT BRIEF
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label="Close export modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 font-ui text-xs font-medium text-ink/80">
              Real PDF generation and hosted share links are not connected in
              Phase 1. You can copy the structured Markdown brief locally.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="br-btn br-btn-haldi w-full py-2.5"
              >
                {copiedBrief ? (
                  <>
                    <Check size={14} />
                    <span>Copied Markdown Brief</span>
                  </>
                ) : (
                  <span>Copy Markdown Brief</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="br-btn br-btn-ghost w-full py-2"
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
