import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Send,
  Square,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { getProjectById, type ReqState } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type ClarificationFilter = "all" | "conflicting" | "unclear" | "missing";

export const ClarificationsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const project = getProjectById(id);

  const openItems = useMemo(
    () => project.requirements.filter((r) => r.state !== "confirmed"),
    [project.requirements]
  );

  const [filter, setFilter] = useState<ClarificationFilter>("all");
  const [expandedId, setExpandedId] = useState<string>(
    openItems.find((r) => r.state === "conflicting")?.id ?? openItems[0]?.id ?? ""
  );
  const [addressedIds, setAddressedIds] = useState<Record<string, boolean>>({});
  const [draftQuestions, setDraftQuestions] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        openItems.map((r) => [r.id, r.clarificationQuestion ?? ""])
      )
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const filteredItems = useMemo(() => {
    const order: Record<ReqState, number> = {
      conflicting: 0,
      unclear: 1,
      missing: 2,
      confirmed: 3,
    };
    return openItems
      .filter((item) => filter === "all" || item.state === filter)
      .sort((a, b) => order[a.state] - order[b.state]);
  }, [openItems, filter]);

  const addressedCount = openItems.filter((i) => addressedIds[i.id]).length;

  const toggleAddressed = (reqId: string) => {
    setAddressedIds((prev) => ({ ...prev, [reqId]: !prev[reqId] }));
  };

  const handleCopy = (key: string, text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === key ? null : cur));
    }, 1500);
  };

  const compiledClientMessage = useMemo(() => {
    const pending = openItems.filter((item) => !addressedIds[item.id]);
    const list = (pending.length > 0 ? pending : openItems)
      .map(
        (item, idx) =>
          `${idx + 1}. [${item.state.toUpperCase()}] ${
            draftQuestions[item.id] || item.clarificationQuestion
          }`
      )
      .join("\n\n");

    return `Hi ${project.clientName.split("'")[0]},\n\nThanks for sharing your message (${project.source.id}) for the ${project.name}. Before we lock scope and timeline, could you clarify these ${
      pending.length > 0 ? pending.length : openItems.length
    } points?\n\n${list}\n\nOnce confirmed, I'll send over the finalized project brief.`;
  }, [openItems, addressedIds, draftQuestions, project]);

  return (
    <AppShell
      activeSection="clarifications"
      project={project}
      pageTitle="CLARIFICATION CENTRE"
      pageDescription="Turn every Unclear, Missing, and Conflicting item into focused client questions without guessing."
      breadcrumbLabel="Clarifications"
      primaryAction={
        <>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <Send size={14} />
            <span>Preview Client Message</span>
          </button>
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-mor px-4 py-2.5"
          >
            <FileText size={14} />
            <span>Brief Studio</span>
            <ArrowRight size={14} />
          </Link>
        </>
      }
    >
      {/* Progress & Filter Bar */}
      <div className="mb-5 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase text-ink/70">
              CLARIFICATION CHECKLIST (LOCAL SESSION)
            </span>
            <span className="rounded-[6px] border border-ink bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
              {addressedCount} / {openItems.length} ADDRESSED
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full max-w-sm overflow-hidden rounded-full border-[1.5px] border-ink bg-cream">
            <div
              className="h-full bg-neem transition-all duration-300"
              style={{
                width: `${
                  openItems.length > 0
                    ? Math.round((addressedCount / openItems.length) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `All Open (${openItems.length})` },
              {
                id: "conflicting",
                label: `Conflicting (${
                  openItems.filter((i) => i.state === "conflicting").length
                })`,
              },
              {
                id: "unclear",
                label: `Unclear (${
                  openItems.filter((i) => i.state === "unclear").length
                })`,
              },
              {
                id: "missing",
                label: `Missing (${
                  openItems.filter((i) => i.state === "missing").length
                })`,
              },
            ] as { id: ClarificationFilter; label: string }[]
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={cn(
                "rounded-full border-[1.5px] border-ink px-3 py-1.5 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
                filter === pill.id
                  ? "bg-ink text-cream"
                  : "bg-cream text-ink hover:bg-haldi"
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accordion Clarification Cards */}
      <div className="space-y-3.5">
        {filteredItems.map((item) => {
          const isExpanded = expandedId === item.id;
          const isDone = Boolean(addressedIds[item.id]);

          return (
            <article
              key={item.id}
              className={cn(
                "rounded-lg border-2 border-ink bg-white shadow-card transition-opacity",
                isDone && "opacity-75 bg-cream"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleAddressed(item.id)}
                    aria-label={
                      isDone
                        ? `Mark ${item.id} as pending`
                        : `Mark ${item.id} as addressed locally`
                    }
                    className="mt-0.5 shrink-0 text-ink hover:text-kesari"
                  >
                    {isDone ? <CheckSquare size={20} /> : <Square size={20} />}
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-ink/70">
                        {item.id}
                      </span>
                      <RequirementBadge state={item.state} />
                      <span className="rounded-[6px] border border-ink/30 bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                        {item.priority} Priority
                      </span>
                      {isDone && (
                        <span className="rounded-[6px] border border-ink bg-neem px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                          ADDRESSED (LOCAL)
                        </span>
                      )}
                    </div>
                    <h2
                      className={cn(
                        "mt-1.5 font-ui text-base font-bold text-ink",
                        isDone && "line-through"
                      )}
                    >
                      {item.title}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpandedId((cur) => (cur === item.id ? "" : item.id))
                  }
                  aria-expanded={isExpanded}
                  className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-3 py-1.5 font-ui text-xs font-bold text-ink hover:bg-haldi"
                >
                  <span>{isExpanded ? "Collapse" : "Edit Question"}</span>
                  {isExpanded ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </button>
              </div>

              {isExpanded && (
                <div className="border-t-[1.5px] border-ink/15 bg-cream/65 p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-md border-[1.5px] border-ink bg-white p-3.5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                        WHY THIS NEEDS CLARIFICATION
                      </p>
                      <p className="mt-1 font-ui text-xs font-medium text-ink">
                        {item.uncertaintyReason}
                      </p>
                    </div>

                    <div className="rounded-md border-[1.5px] border-ink bg-white p-3.5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                        SOURCE EVIDENCE ({project.source.id})
                      </p>
                      <p className="mt-1 font-mono text-xs text-ink">
                        {item.sourceQuote
                          ? `“${item.sourceQuote}”`
                          : "No quote in SRC-001 — missing requirement gap."}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`q-${item.id}`}
                      className="block font-mono text-[10px] font-bold uppercase tracking-wider text-ink/70 mb-1.5"
                    >
                      DRAFT CLIENT QUESTION (EDITABLE LOCALLY)
                    </label>
                    <textarea
                      id={`q-${item.id}`}
                      rows={2}
                      value={draftQuestions[item.id] ?? ""}
                      onChange={(e) =>
                        setDraftQuestions((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-md border-[1.5px] border-ink bg-white p-3 font-ui text-xs font-medium text-ink"
                    />
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(item.id, draftQuestions[item.id] ?? "")
                        }
                        className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check size={13} />
                            <span>Copied Question</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} />
                            <span>Copy Question</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleAddressed(item.id)}
                        className={cn(
                          "br-btn px-3.5 py-1.5 text-[11px]",
                          isDone ? "br-btn-ghost" : "br-btn-neem"
                        )}
                      >
                        {isDone ? "Reopen Item" : "Mark Addressed (Local)"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Preview Client Message Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-msg-title"
        >
          <div className="w-full max-w-2xl rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  LOCAL DRAFT PREVIEW · NO EMAIL SENT
                </span>
                <h2
                  id="client-msg-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  CLIENT CLARIFICATION MESSAGE
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close message preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>

            <pre className="mt-4 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-md border-2 border-ink bg-white p-4 font-ui text-xs leading-relaxed text-ink">
              {compiledClientMessage}
            </pre>

            <div className="mt-4 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleCopy("full-msg", compiledClientMessage)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                {copiedId === "full-msg" ? (
                  <>
                    <Check size={14} />
                    <span>Copied Message</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} />
                    <span>Copy Full Message</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
