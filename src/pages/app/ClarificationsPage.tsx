import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Check,
  CheckSquare,
  Copy,
  MessageSquareQuote,
  Sparkles,
  Square,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import {
  getLatestAnalysis,
  getProject,
  updateClarificationApi,
} from "@/lib/api";
import type {
  ProjectProgressCounts,
  RealClarification,
  RealProject,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

export const ClarificationsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [clarifications, setClarifications] = useState<RealClarification[]>([]);
  const [counts, setCounts] = useState<ProjectProgressCounts | null>(null);
  const [questionDrafts, setQuestionDrafts] = useState<Record<string, string>>(
    {}
  );
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    Promise.all([getProject(id), getLatestAnalysis(id)])
      .then(([proj, bundle]) => {
        setProject(proj);
        const list = bundle?.clarifications ?? [];
        setClarifications(list);
        setCounts(bundle?.progress_counts ?? proj.progress_counts ?? null);
        setQuestionDrafts(
          Object.fromEntries(
            list.map((c) => [c.id, c.user_edited_question || c.question])
          )
        );
        setReplyDrafts(
          Object.fromEntries(list.map((c) => [c.id, c.client_reply || ""]))
        );
      })
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [id]);

  const handleToggleAddressed = async (item: RealClarification) => {
    if (!project) return;
    const nextStatus = item.status === "resolved" ? "open" : "addressed";
    const res = await updateClarificationApi(project.id, item.id, {
      status: nextStatus,
    });
    setClarifications((prev) =>
      prev.map((c) => (c.id === item.id ? res.clarification : c))
    );
    setCounts(res.progress_counts);
  };

  const handleSaveQuestionAndReply = async (item: RealClarification) => {
    if (!project) return;
    const res = await updateClarificationApi(project.id, item.id, {
      user_edited_question: questionDrafts[item.id] ?? item.question,
      client_reply: replyDrafts[item.id] ?? "",
    });
    setClarifications((prev) =>
      prev.map((c) => (c.id === item.id ? res.clarification : c))
    );
    setCounts(res.progress_counts);
  };

  const handlePriorityChange = async (
    item: RealClarification,
    priority: RealClarification["priority"]
  ) => {
    if (!project) return;
    const res = await updateClarificationApi(project.id, item.id, { priority });
    setClarifications((prev) =>
      prev.map((c) => (c.id === item.id ? res.clarification : c))
    );
  };

  const copyText = (key: string, text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleCopyAll = () => {
    const openOnly = clarifications.filter((c) => c.status === "open");
    const target = openOnly.length > 0 ? openOnly : clarifications;
    const text = target
      .map(
        (c, i) =>
          `${i + 1}. [${c.priority.toUpperCase()}] ${
            questionDrafts[c.id] || c.question
          }`
      )
      .join("\n\n");
    copyText("all", text);
  };

  return (
    <AppShell
      activeSection="clarifications"
      project={project}
      pageTitle="CLARIFICATION CENTRE"
      pageDescription="Manage client clarification questions linked directly to your canonical requirements."
      breadcrumbLabel="Clarifications"
      primaryAction={
        project ? (
          <>
            {clarifications.length > 0 && (
              <button
                type="button"
                onClick={handleCopyAll}
                className="br-btn br-btn-mor px-4 py-2.5"
              >
                {copiedKey === "all" ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedKey === "all"
                    ? "Copied All Questions"
                    : "Copy All Questions"}
                </span>
              </button>
            )}
            <Link
              to={`/app/workspace/${project.id}`}
              className="br-btn br-btn-haldi px-4 py-2.5"
            >
              <Sparkles size={14} />
              <span>Back to Workspace</span>
            </Link>
          </>
        ) : undefined
      }
    >
      {/* Real DB-Calculated Progress Tracking */}
      {counts && counts.total_requirements > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {[
            { label: "Total Reqs", val: counts.total_requirements },
            { label: "Confirmed", val: counts.confirmed },
            { label: "Unclear", val: counts.unclear },
            { label: "Missing", val: counts.missing },
            { label: "Conflicting", val: counts.conflicting },
            { label: "Reviewed", val: counts.reviewed },
            { label: "Open Qs", val: counts.open_clarifications },
            { label: "Addressed", val: counts.addressed_clarifications },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-md border-2 border-ink bg-white p-2.5 text-center shadow-sticker"
            >
              <p className="font-mono text-[9px] font-bold uppercase text-ink/65">
                {stat.label}
              </p>
              <p className="mt-1 font-display text-2xl text-ink">{stat.val}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="h-36 animate-pulse rounded-lg bg-cream-2" />
      ) : clarifications.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <MessageSquareQuote size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No clarification questions yet.
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Run AI requirement analysis in the Workspace to generate evidence-grounded clarification questions.
          </p>
          <Link
            to={project ? `/app/workspace/${project.id}` : "/app/dashboard"}
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
          >
            {project ? "Go to Workspace" : "Go to Dashboard"}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {clarifications.map((item) => {
            const isAddressed = item.status !== "open";
            return (
              <article
                key={item.id}
                className={cn(
                  "rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card",
                  isAddressed && "opacity-80 bg-cream"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleAddressed(item)}
                      aria-label={
                        isAddressed
                          ? `Reopen ${item.req_code}`
                          : `Mark ${item.req_code} addressed`
                      }
                      className="mt-0.5 text-ink hover:text-kesari"
                    >
                      {isAddressed ? (
                        <CheckSquare size={20} />
                      ) : (
                        <Square size={20} />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-ink/70">
                          {item.id} · {item.req_code}
                        </span>
                        <RequirementBadge state={item.req_status} />
                        <select
                          aria-label={`Priority for ${item.req_code}`}
                          value={item.priority}
                          onChange={(e) =>
                            handlePriorityChange(
                              item,
                              e.target.value as RealClarification["priority"]
                            )
                          }
                          className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                        <span className="rounded border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {isAddressed
                            ? "Addressed (Freelancer Status)"
                            : "Open"}
                        </span>
                      </div>

                      <h2
                        className={cn(
                          "mt-1.5 font-ui text-sm font-bold text-ink",
                          isAddressed && "line-through"
                        )}
                      >
                        {item.title}
                      </h2>
                      {(item.reason_for_asking || item.rationale) && (
                        <p className="mt-1 font-ui text-xs text-ink/75">
                          Reason: {item.reason_for_asking || item.rationale}
                        </p>
                      )}
                      {item.source_quote && (
                        <p className="mt-1 font-mono text-[11px] text-ink/75">
                          Source evidence: &ldquo;{item.source_quote}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  {project && (
                    <Link
                      to={`/app/workspace/${project.id}?req=${item.requirement_id}`}
                      className="font-mono text-[11px] font-bold underline decoration-kesari"
                    >
                      View Requirement →
                    </Link>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      CLIENT QUESTION (EDITABLE)
                    </label>
                    <textarea
                      rows={2}
                      value={questionDrafts[item.id] ?? item.question}
                      onChange={(e) =>
                        setQuestionDrafts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded border-[1.5px] border-ink bg-cream p-2.5 font-ui text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      RECORDED CLIENT RESPONSE (WHEN RECEIVED)
                    </label>
                    <textarea
                      rows={2}
                      value={replyDrafts[item.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional: paste actual client reply when received..."
                      className="w-full rounded border-[1.5px] border-ink bg-cream p-2.5 font-ui text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          item.id,
                          questionDrafts[item.id] ?? item.question
                        )
                      }
                      className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                    >
                      {copiedKey === item.id ? (
                        <Check size={12} />
                      ) : (
                        <Copy size={12} />
                      )}
                      <span>
                        {copiedKey === item.id ? "Copied" : "Copy Question"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveQuestionAndReply(item)}
                      className="br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
                    >
                      Save Changes
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleAddressed(item)}
                    className={cn(
                      "br-btn px-3.5 py-1.5 text-[11px]",
                      isAddressed ? "br-btn-ghost" : "br-btn-neem"
                    )}
                  >
                    {isAddressed ? "Reopen Question" : "Mark Addressed"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
};
