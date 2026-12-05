import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  FileText,
  MessageSquareQuote,
  Search,
  StickyNote,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import {
  REQ_STATE_META,
  RequirementBadge,
} from "@/components/app/RequirementBadge";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  getProjectById,
  getStateCounts,
  type ReqState,
} from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type MobilePanel = "source" | "requirements" | "inspector";
type FilterState = "all" | ReqState;

const SPAN_HIGHLIGHT_CLASS: Record<ReqState, string> = {
  confirmed: "ev-mark-confirmed",
  unclear: "ev-mark-unclear",
  missing: "ev-mark-missing",
  conflicting: "ev-mark-conflicting",
};

export const WorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const project = getProjectById(id);
  const counts = getStateCounts(project.requirements);

  const initialFilter = ((): FilterState => {
    const param = searchParams.get("state");
    if (
      param === "confirmed" ||
      param === "unclear" ||
      param === "missing" ||
      param === "conflicting"
    ) {
      return param;
    }
    return "all";
  })();

  const [selectedReqId, setSelectedReqId] = useState<string>(
    project.requirements[0]?.id ?? "REQ-01"
  );
  const [stateFilter, setStateFilter] = useState<FilterState>(initialFilter);

  useEffect(() => {
    const param = searchParams.get("state");
    if (
      param === "confirmed" ||
      param === "unclear" ||
      param === "missing" ||
      param === "conflicting"
    ) {
      setStateFilter(param);
    }
  }, [searchParams]);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>("requirements");
  const [localNotes, setLocalNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      project.requirements.map((r) => [r.id, r.freelancerNote])
    )
  );
  const [noteSavedId, setNoteSavedId] = useState<string | null>(null);

  const filteredRequirements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return project.requirements.filter((req) => {
      const matchesState = stateFilter === "all" || req.state === stateFilter;
      const matchesQuery =
        !q ||
        req.id.toLowerCase().includes(q) ||
        req.title.toLowerCase().includes(q) ||
        req.summary.toLowerCase().includes(q) ||
        req.category.toLowerCase().includes(q);
      return matchesState && matchesQuery;
    });
  }, [project.requirements, stateFilter, searchQuery]);

  const selectedReq =
    project.requirements.find((r) => r.id === selectedReqId) ??
    project.requirements[0];

  const handleSelectReq = (reqId: string, switchToInspectorOnMobile = false) => {
    setSelectedReqId(reqId);
    if (switchToInspectorOnMobile) {
      setMobilePanel("inspector");
    }
  };

  const handleSaveNote = (reqId: string) => {
    setNoteSavedId(reqId);
    window.setTimeout(() => {
      setNoteSavedId((cur) => (cur === reqId ? null : cur));
    }, 1500);
  };

  return (
    <AppShell
      activeSection="workspace"
      project={project}
      pageTitle="REQUIREMENT WORKSPACE"
      pageDescription="Inspect raw client evidence alongside extracted requirements. Click any requirement or highlighted phrase to trace its source."
      breadcrumbLabel="Workspace"
      primaryAction={
        <>
          <Link
            to={`/app/clarifications/${project.id}`}
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <MessageSquareQuote size={15} />
            <span>Clarifications ({counts.unclear + counts.missing + counts.conflicting})</span>
          </Link>
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <FileText size={15} />
            <span>Open Brief Studio</span>
            <ArrowRight size={14} />
          </Link>
        </>
      }
    >
      {/* Mobile Panel Switcher */}
      <div
        role="tablist"
        aria-label="Workspace panels"
        className="mb-4 grid grid-cols-3 gap-1.5 lg:hidden"
      >
        {(
          [
            { id: "source", label: `Source (${project.source.id})` },
            { id: "requirements", label: `Reqs (${counts.total})` },
            { id: "inspector", label: `Inspector (${selectedReq.id})` },
          ] as { id: MobilePanel; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mobilePanel === tab.id}
            onClick={() => setMobilePanel(tab.id)}
            className={cn(
              "rounded-md border-[1.5px] border-ink px-2 py-2 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
              mobilePanel === tab.id
                ? "bg-haldi text-ink shadow-sticker"
                : "bg-cream-2 text-ink/75"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Three-Panel Workspace Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* PANEL 1: Source Evidence */}
        <section
          aria-label="Client Source Evidence"
          className={cn(
            "lg:col-span-4 rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card",
            mobilePanel !== "source" && "hidden lg:block"
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/65">
                PANEL 1 · RAW SOURCE
              </span>
              <h2 className="font-display text-2xl uppercase text-ink">
                {project.source.id} · {project.source.channel}
              </h2>
            </div>
            <SampleDataBadge />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-ui text-ink/75">
            <span>
              From: <strong className="text-ink">{project.source.sender}</strong>
            </span>
            <span className="font-mono text-[11px]">
              {project.source.receivedAt}
            </span>
          </div>

          {/* Interactive Verbatim Message */}
          <div className="mt-4 rounded-md border-2 border-ink bg-cream p-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/60 mb-2">
              CLICK HIGHLIGHTED PHRASES TO INSPECT
            </p>
            <p className="font-ui text-[14px] leading-7 text-ink">
              {project.source.spans.map((span) => {
                if (!span.reqId || !span.state) {
                  return <span key={span.id}>{span.text}</span>;
                }
                const isSelected = selectedReq.id === span.reqId;
                return (
                  <button
                    key={span.id}
                    type="button"
                    onClick={() => handleSelectReq(span.reqId!, false)}
                    title={`Inspect ${span.reqId}`}
                    className={cn(
                      "inline rounded-[4px] text-left transition-all cursor-pointer",
                      SPAN_HIGHLIGHT_CLASS[span.state],
                      isSelected &&
                        "ring-2 ring-jamun ring-offset-1 font-semibold"
                    )}
                  >
                    {span.text}
                  </button>
                );
              })}
            </p>
          </div>

          {/* Highlight Legend */}
          <div className="mt-4 rounded-md border-[1.5px] border-ink/20 bg-cream-2 p-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/70 mb-2">
              EVIDENCE MARKER KEY
            </p>
            <div className="grid grid-cols-2 gap-2 font-ui text-[11px] font-semibold">
              <div className="flex items-center gap-1.5">
                <span className="ev-mark-confirmed rounded px-1.5 py-0.5 text-[10px]">
                  Confirmed
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="ev-mark-unclear rounded px-1.5 py-0.5 text-[10px]">
                  Unclear
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="ev-mark-conflicting rounded px-1.5 py-0.5 text-[10px]">
                  Conflicting
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-ink/75">
                <span className="inline-block rounded border border-dashed border-ink bg-taupe px-1.5 py-0.5 text-[10px]">
                  Missing = No Quote
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* PANEL 2: Extracted Requirements */}
        <section
          aria-label="Extracted Requirements List"
          className={cn(
            "lg:col-span-4 rounded-lg border-2 border-ink bg-cream-2 p-4 sm:p-5 shadow-card",
            mobilePanel !== "requirements" && "hidden lg:block"
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/65">
                PANEL 2 · EXTRACTED ITEMS
              </span>
              <h2 className="font-display text-2xl uppercase text-ink">
                REQUIREMENTS ({counts.total})
              </h2>
            </div>
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter requirements..."
              aria-label="Filter requirements"
              className="w-full rounded-full border-[1.5px] border-ink bg-white py-1.5 pl-8 pr-3 font-ui text-xs text-ink placeholder:text-ink/50"
            />
          </div>

          {/* State Filter Pills */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: `All ${counts.total}` },
                { key: "confirmed", label: `Confirmed ${counts.confirmed}` },
                { key: "unclear", label: `Unclear ${counts.unclear}` },
                { key: "missing", label: `Missing ${counts.missing}` },
                { key: "conflicting", label: `Conflicting ${counts.conflicting}` },
              ] as { key: FilterState; label: string }[]
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStateFilter(pill.key)}
                className={cn(
                  "rounded-full border-[1.5px] border-ink px-2.5 py-1 font-ui text-[10px] font-bold uppercase tracking-wide transition-colors",
                  stateFilter === pill.key
                    ? "bg-ink text-cream"
                    : "bg-cream text-ink hover:bg-haldi"
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Requirement Cards */}
          <div className="mt-3.5 space-y-2.5 max-h-[560px] overflow-y-auto pr-0.5">
            {filteredRequirements.map((req) => {
              const isSelected = req.id === selectedReq.id;
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => handleSelectReq(req.id, true)}
                  className={cn(
                    "w-full rounded-md border-2 border-ink p-3 text-left transition-all",
                    isSelected
                      ? "bg-white shadow-btn ring-2 ring-jamun ring-offset-1"
                      : "bg-cream hover:bg-white"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-ink/70">
                      {req.id} · {req.category}
                    </span>
                    <RequirementBadge state={req.state} />
                  </div>
                  <p className="mt-1.5 font-ui text-[13px] font-bold leading-snug text-ink">
                    {req.title}
                  </p>
                  <p className="mt-1 font-ui text-xs text-ink/75 line-clamp-2">
                    {req.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* PANEL 3: Requirement Inspector */}
        <section
          aria-label="Requirement Inspector"
          className={cn(
            "lg:col-span-4 rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card",
            mobilePanel !== "inspector" && "hidden lg:block"
          )}
        >
          <div className="flex items-start justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/65">
                PANEL 3 · INSPECTOR ({selectedReq.id})
              </span>
              <h2 className="font-display text-2xl uppercase leading-tight text-ink">
                {selectedReq.title}
              </h2>
            </div>
            <RequirementBadge state={selectedReq.state} size="md" />
          </div>

          <div className="mt-4 space-y-4">
            {/* State explanation */}
            <div
              className={cn(
                "rounded-md border-[1.5px] border-ink p-3",
                REQ_STATE_META[selectedReq.state].tintCls
              )}
            >
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/75">
                CLASSIFICATION RATIONALE
              </p>
              <p className="mt-1 font-ui text-xs font-semibold text-ink">
                {selectedReq.uncertaintyReason ??
                  REQ_STATE_META[selectedReq.state].shortDesc}
              </p>
            </div>

            {/* Source Citation or Explicit Gap */}
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                SOURCE EVIDENCE
              </p>
              {selectedReq.sourceQuote ? (
                <blockquote className="mt-1.5 rounded-md border-[1.5px] border-ink bg-cream p-3 font-mono text-xs text-ink">
                  &ldquo;{selectedReq.sourceQuote}&rdquo;
                  <footer className="mt-1.5 text-[10px] font-bold text-ink/65">
                    — {selectedReq.sourceId} ({project.source.channel})
                  </footer>
                </blockquote>
              ) : (
                <div className="mt-1.5 flex items-start gap-2 rounded-md border-[1.5px] border-dashed border-ink bg-taupe/45 p-3 font-ui text-xs font-semibold text-ink">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    Not mentioned in {project.source.id}. BriefReady exposes
                    this as MISSING instead of guessing.
                  </span>
                </div>
              )}
            </div>

            {/* Clarification prompt if non-confirmed */}
            {selectedReq.clarificationQuestion && (
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                  RECOMMENDED CLIENT QUESTION
                </p>
                <div className="mt-1.5 rounded-md border-[1.5px] border-ink bg-cream-2 p-3 font-ui text-xs font-medium text-ink">
                  &ldquo;{selectedReq.clarificationQuestion}&rdquo;
                </div>
              </div>
            )}

            {/* Local Freelancer Note */}
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor={`note-${selectedReq.id}`}
                  className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65"
                >
                  <StickyNote size={12} />
                  FREELANCER NOTE (LOCAL UI ONLY)
                </label>
                {noteSavedId === selectedReq.id && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-ink bg-neem px-1.5 py-0.5 rounded border border-ink">
                    <Check size={10} /> Saved locally
                  </span>
                )}
              </div>
              <textarea
                id={`note-${selectedReq.id}`}
                rows={3}
                value={localNotes[selectedReq.id] ?? ""}
                onChange={(e) =>
                  setLocalNotes((prev) => ({
                    ...prev,
                    [selectedReq.id]: e.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-md border-[1.5px] border-ink bg-cream p-2.5 font-ui text-xs text-ink"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveNote(selectedReq.id)}
                  className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                >
                  Save Note Locally
                </button>
                {selectedReq.state !== "confirmed" && (
                  <Link
                    to={`/app/clarifications/${project.id}`}
                    className="font-ui text-xs font-bold text-ink underline decoration-kesari decoration-2 underline-offset-2 hover:text-kesari"
                  >
                    Resolve in Clarifications →
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
};
