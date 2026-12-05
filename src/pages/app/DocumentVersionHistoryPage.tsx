import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, GitCompareArrows, RotateCcw, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { VersionComparison } from "@/components/app/phase3/VersionComparison";
import { VersionTimeline } from "@/components/app/phase3/VersionTimeline";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  NATIVE_PROPOSAL_DOC,
  SAMPLE_VERSION_HISTORY,
} from "@/data/mockPhase3";
import { getProjectById } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type VersionFilter = "all" | "Created" | "Edited" | "Restored";

export const DocumentVersionHistoryPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const project = getProjectById(id);

  const [filter, setFilter] = useState<VersionFilter>("all");
  const [selectedVersion, setSelectedVersion] = useState<string>("1.3");
  const [compareOpen, setCompareOpen] = useState(false);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);

  const filteredVersions = useMemo(() => {
    if (filter === "all") return SAMPLE_VERSION_HISTORY;
    return SAMPLE_VERSION_HISTORY.filter((v) => v.actionType === filter);
  }, [filter]);

  const activeRecord =
    SAMPLE_VERSION_HISTORY.find((v) => v.version === selectedVersion) ??
    SAMPLE_VERSION_HISTORY[0];

  return (
    <AppShell
      activeSection="versions"
      project={project}
      pageTitle="VERSION HISTORY"
      pageDescription="Review previous document versions and changes."
      breadcrumbLabel="Version History"
      primaryAction={
        <>
          <Link
            to={`/app/documents/${project.id}`}
            className="br-btn br-btn-ghost px-4 py-2.5"
          >
            <ArrowLeft size={14} />
            <span>Back to Document</span>
          </Link>
          <button
            type="button"
            onClick={() => setCompareOpen((v) => !v)}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <GitCompareArrows size={14} />
            <span>{compareOpen ? "Hide Comparison" : "Compare Versions"}</span>
          </button>
        </>
      }
    >
      {/* Document Metadata Banner */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-cream-2 px-4 py-3 shadow-sticker">
        <div className="flex flex-wrap items-center gap-2.5 font-ui text-xs">
          <SampleDataBadge />
          <span className="font-bold text-ink">
            {project.id === "bakery-website"
              ? NATIVE_PROPOSAL_DOC.title
              : `${project.name} — Project Proposal`}
          </span>
          <span className="text-ink/60">·</span>
          <span className="font-semibold text-ink/80">{project.name}</span>
          <span className="text-ink/60">·</span>
          <span className="font-mono text-[11px] font-bold text-ink">
            {NATIVE_PROPOSAL_DOC.documentType}
          </span>
          <span className="rounded border border-ink bg-[#D7F7E3] px-2 py-0.5 font-mono text-[10px] font-bold">
            Current: {NATIVE_PROPOSAL_DOC.currentVersion}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "Created", "Edited", "Restored"] as VersionFilter[]).map(
            (f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-full border-[1.5px] border-ink px-3 py-1 font-ui text-[11px] font-bold uppercase",
                  filter === f
                    ? "bg-ink text-cream"
                    : "bg-cream text-ink hover:bg-haldi"
                )}
              >
                {f === "all" ? "All Versions" : f}
              </button>
            )
          )}
        </div>
      </div>

      {compareOpen && (
        <div className="mb-6">
          <VersionComparison versions={SAMPLE_VERSION_HISTORY} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section aria-label="Version timeline" className="lg:col-span-6">
          {filteredVersions.length === 0 ? (
            <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
              <p className="font-display text-xl uppercase text-ink">
                NO {filter.toUpperCase()} VERSIONS IN SAMPLE DATA
              </p>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="br-btn br-btn-haldi mt-3 px-4 py-2"
              >
                Show All Versions
              </button>
            </div>
          ) : (
            <VersionTimeline
              versions={filteredVersions}
              selectedVersion={selectedVersion}
              onSelectVersion={setSelectedVersion}
            />
          )}
        </section>

        {/* Version Detail Panel */}
        <section
          aria-label="Version detail panel"
          className="lg:col-span-6 rounded-lg border-2 border-ink bg-white p-5 sm:p-6 shadow-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-4">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                SELECTED VERSION DETAIL · SAMPLE RECORD
              </span>
              <h2 className="mt-1 font-display text-3xl uppercase text-ink">
                VERSION {activeRecord.version}
              </h2>
              <p className="mt-1 font-ui text-xs font-semibold text-ink/75">
                {activeRecord.author} · {activeRecord.date}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRestoreModalOpen(true)}
              className="br-btn br-btn-mor px-3.5 py-2 text-[11px]"
            >
              <RotateCcw size={13} />
              <span>Restore This Version</span>
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                CHANGE SUMMARY
              </p>
              <p className="mt-1 font-ui text-sm font-bold text-ink">
                {activeRecord.summary}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                CHANGED SECTIONS
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {activeRecord.changedSections.map((sec) => (
                  <span
                    key={sec}
                    className="rounded border border-ink bg-cream px-2 py-0.5 font-mono text-[11px] font-semibold text-ink"
                  >
                    {sec}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-md border-[1.5px] border-ink bg-cream p-4">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                DOCUMENT SNAPSHOT PREVIEW (SAMPLE)
              </p>
              <p className="font-ui text-xs leading-relaxed text-ink">
                {activeRecord.previewExcerpt}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Restore Version Prototype Confirmation Modal */}
      {restoreModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-ver-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  PROTOTYPE INTERACTION ONLY
                </span>
                <h2
                  id="restore-ver-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  RESTORE VERSION {activeRecord.version}?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRestoreModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 font-ui text-xs leading-relaxed text-ink/80">
              Restoring a previous version is a frontend prototype simulation.
              No document content is overwritten or persisted.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreModalOpen(false)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setRestoreModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Acknowledge (Prototype)
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
