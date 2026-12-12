import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckSquare,
  Copy,
  History,
  MessageSquareQuote,
  Search,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import {
  analyzeClarificationResponseApi,
  applyClarificationProposalApi,
  getClarificationRevisionsApi,
  getLatestAnalysis,
  getProject,
  listConversationsApi,
  sendClarificationViaChatApi,
  updateClarificationApi,
  type ConversationSummary,
} from "@/lib/api";
import type {
  ClarificationRevision,
  ClarificationWorkflowStatus,
  ProjectProgressCounts,
  RealClarification,
  RealProject,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

const WORKFLOW_LABELS: Record<ClarificationWorkflowStatus, string> = {
  open: "Open",
  ready_to_send: "Ready to Send",
  sent: "Sent",
  response_received: "Response Received",
  resolved: "Resolved",
  closed_without_answer: "Closed Without Answer",
};

const WORKFLOW_BADGE_CLS: Record<ClarificationWorkflowStatus, string> = {
  open: "bg-[#FCF4A3] text-ink",
  ready_to_send: "bg-[#DDF0FA] text-ink",
  sent: "bg-[#E2DCFF] text-ink",
  response_received: "bg-[#DDF0FA] text-ink",
  resolved: "bg-[#D7F7E3] text-ink",
  closed_without_answer: "bg-taupe text-ink",
};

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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cardFeedback, setCardFeedback] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [classFilter, setClassFilter] = useState<string>("all");

  // Revision modal
  const [historyModal, setHistoryModal] = useState<{
    open: boolean;
    title: string;
    originalQuestion: string;
    sentSnapshot: string | null;
    revisions: ClarificationRevision[];
  }>({
    open: false,
    title: "",
    originalQuestion: "",
    sentSnapshot: null,
    revisions: [],
  });

  const [sendChatTarget, setSendChatTarget] = useState<RealClarification | null>(null);
  const [chatConversations, setChatConversations] = useState<ConversationSummary[]>([]);
  const [selectedChatConvId, setSelectedChatConvId] = useState("");
  const [sendingToChat, setSendingToChat] = useState(false);

  const openSendToChatModal = async (item: RealClarification) => {
    setSendChatTarget(item);
    setSendingToChat(false);
    try {
      const list = await listConversationsApi({ filter: "all" });
      setChatConversations(list);
      const linked = list.find((c) => c.linkedWorkspaceProjectId === project?.id);
      setSelectedChatConvId(linked?.id ?? list[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversations.");
    }
  };

  const handleConfirmSendToChat = async () => {
    if (!project || !sendChatTarget || !selectedChatConvId) return;
    setSendingToChat(true);
    try {
      await sendClarificationViaChatApi(project.id, {
        conversationId: selectedChatConvId,
        clarificationId: sendChatTarget.id,
      });
      setNotice(sendChatTarget.id, "Clarification sent to client via chat.");
      setSendChatTarget(null);
      const refreshed = await getLatestAnalysis(project.id);
      if (refreshed?.clarifications) setClarifications(refreshed.clarifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send clarification via chat.");
    } finally {
      setSendingToChat(false);
    }
  };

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
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "Failed to load clarifications."
        )
      )
      .finally(() => setLoading(false));
  }, [id]);

  const setNotice = (clarId: string, msg: string) => {
    setCardFeedback((prev) => ({ ...prev, [clarId]: msg }));
    window.setTimeout(() => {
      setCardFeedback((prev) => {
        const next = { ...prev };
        delete next[clarId];
        return next;
      });
    }, 2200);
  };

  const replaceClar = (
    updated: RealClarification,
    nextCounts?: ProjectProgressCounts
  ) => {
    setClarifications((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
    if (nextCounts) setCounts(nextCounts);
  };

  const handleWorkflowChange = async (
    item: RealClarification,
    nextWf: ClarificationWorkflowStatus
  ) => {
    if (!project) return;
    setBusyId(item.id);
    setError(null);
    try {
      const res = await updateClarificationApi(project.id, item.id, {
        workflow_status: nextWf,
      });
      replaceClar(res.clarification, res.progress_counts);
      setNotice(item.id, `Status updated to ${WORKFLOW_LABELS[nextWf]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveQuestion = async (item: RealClarification) => {
    if (!project) return;
    const draftQ = (questionDrafts[item.id] ?? "").trim();
    if (!draftQ) {
      setError("Client question cannot be empty.");
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const res = await updateClarificationApi(project.id, item.id, {
        user_edited_question: draftQ,
      });
      replaceClar(res.clarification, res.progress_counts);
      setNotice(item.id, "Question saved to clarification history.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save question.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordResponse = async (item: RealClarification) => {
    if (!project) return;
    const reply = (replyDrafts[item.id] ?? "").trim();
    if (!reply) {
      setError("Enter the actual client reply before recording it.");
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const res = await updateClarificationApi(project.id, item.id, {
        client_reply: reply,
        record_response: true,
      });
      replaceClar(res.clarification, res.progress_counts);
      setNotice(item.id, "Client response recorded (awaiting review).");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to record response."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAnalyzeResponse = async (item: RealClarification) => {
    if (!project) return;
    setBusyId(`analyze-${item.id}`);
    setError(null);
    try {
      const res = await analyzeClarificationResponseApi(project.id, item.id);
      replaceClar(res.clarification);
      setNotice(item.id, "Response analyzed. Review proposed update below.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Response analysis failed."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyProposal = async (
    item: RealClarification,
    resolveClarification: boolean
  ) => {
    if (!project || !item.proposed_update) return;
    setBusyId(`apply-${item.id}`);
    setError(null);
    try {
      const res = await applyClarificationProposalApi(project.id, item.id, {
        title: item.proposed_update.suggested_title,
        description: item.proposed_update.suggested_description,
        status: item.proposed_update.suggested_status,
        resolve_clarification: resolveClarification,
      });
      replaceClar(res.clarification, res.progress_counts);
      setNotice(
        item.id,
        resolveClarification
          ? "Requirement updated & clarification resolved."
          : "Requirement updated; clarification kept open."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to apply requirement update."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePriorityChange = async (
    item: RealClarification,
    priority: RealClarification["priority"]
  ) => {
    if (!project) return;
    setError(null);
    try {
      const res = await updateClarificationApi(project.id, item.id, {
        priority,
      });
      replaceClar(res.clarification);
      setNotice(item.id, `Priority set to ${priority.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Priority update failed.");
    }
  };

  const handleOpenHistory = async (item: RealClarification) => {
    if (!project) return;
    try {
      const res = await getClarificationRevisionsApi(project.id, item.id);
      setHistoryModal({
        open: true,
        title: `${item.req_code} · ${item.title}`,
        originalQuestion: res.original_question,
        sentSnapshot: res.sent_question_snapshot,
        revisions: res.revisions,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load history.");
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable in this browser.");
      }
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to copy text to clipboard."
      );
    }
  };

  const handleCopyAll = () => {
    const eligible = clarifications.filter((c) => {
      const wf = c.workflow_status || c.status;
      return wf !== "resolved" && wf !== "closed_without_answer";
    });
    if (eligible.length === 0) {
      setError("No open or unanswered clarification questions to copy.");
      return;
    }

    const groups: Array<{ label: string; prio: "high" | "medium" | "low" }> = [
      { label: "HIGH PRIORITY", prio: "high" },
      { label: "MEDIUM PRIORITY", prio: "medium" },
      { label: "LOW PRIORITY", prio: "low" },
    ];
    let counter = 1;
    const sections = groups
      .map((g) => {
        const items = eligible.filter((c) => c.priority === g.prio);
        if (items.length === 0) return null;
        const lines = items.map(
          (c) =>
            `${counter++}. ${questionDrafts[c.id] ?? c.user_edited_question ?? c.question}`
        );
        return `${g.label}\n${lines.join("\n")}`;
      })
      .filter(Boolean);

    const text = `Project: ${project?.name || "BriefReady Project"}\n\n${sections.join("\n\n")}`;
    void copyText("all", text);
  };

  const filteredClarifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clarifications.filter((c) => {
      const wf = (c.workflow_status || c.status) as ClarificationWorkflowStatus;
      if (statusFilter !== "all" && wf !== statusFilter) return false;
      if (priorityFilter !== "all" && c.priority !== priorityFilter)
        return false;
      if (classFilter !== "all" && c.req_status !== classFilter) return false;
      if (q) {
        const hay =
          `${c.id} ${c.req_code} ${c.title} ${c.question} ${c.user_edited_question || ""} ${c.client_reply || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    clarifications,
    searchQuery,
    statusFilter,
    priorityFilter,
    classFilter,
  ]);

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
              className="br-btn br-btn-ghost px-3.5 py-2.5"
            >
              <Sparkles size={14} />
              <span>Back to Workspace</span>
            </Link>
            <Link
              to={`/app/brief/${project.id}`}
              className="br-btn br-btn-haldi px-4 py-2.5"
            >
              <span>Next: Brief Studio</span>
              <ArrowRight size={14} />
            </Link>
          </>
        ) : undefined
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] px-4 py-2.5 font-ui text-xs font-bold text-ink"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X size={14} />
          </button>
        </div>
      )}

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

      {/* Filter & Search Toolbar */}
      {!loading && clarifications.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border-2 border-ink bg-cream-2 p-3 shadow-sticker">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={13}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions, requirements, or replies..."
              className="w-full rounded-full border-[1.5px] border-ink bg-white py-1.5 pl-8 pr-3 font-ui text-xs text-ink"
            />
          </div>

          <select
            aria-label="Filter by workflow status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-bold"
          >
            <option value="all">Status: All</option>
            <option value="open">Open</option>
            <option value="ready_to_send">Ready to Send</option>
            <option value="sent">Sent</option>
            <option value="response_received">Response Received</option>
            <option value="resolved">Resolved</option>
            <option value="closed_without_answer">Closed Without Answer</option>
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-bold"
          >
            <option value="all">Priority: All</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            aria-label="Filter by requirement classification"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-bold"
          >
            <option value="all">Classification: All</option>
            <option value="unclear">Unclear</option>
            <option value="missing">Missing</option>
            <option value="conflicting">Conflicting</option>
          </select>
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
      ) : filteredClarifications.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
          <p className="font-ui text-xs font-semibold text-ink/80">
            No clarifications match your current search or filter settings.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
              setPriorityFilter("all");
              setClassFilter("all");
            }}
            className="br-btn br-btn-ghost mt-3 px-3.5 py-1.5 text-xs"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredClarifications.map((item) => {
            const wf = (item.workflow_status ||
              (item.status === "resolved" ? "resolved" : "open")) as ClarificationWorkflowStatus;
            const isClosed =
              wf === "resolved" || wf === "closed_without_answer";
            const savedQ = item.user_edited_question || item.question;
            const questionChanged =
              (questionDrafts[item.id] ?? savedQ).trim() !== savedQ.trim();
            const replyDraft = replyDrafts[item.id] ?? "";

            return (
              <article
                key={item.id}
                className={cn(
                  "rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card",
                  isClosed && "opacity-85 bg-cream"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        handleWorkflowChange(
                          item,
                          isClosed ? "open" : "resolved"
                        )
                      }
                      aria-label={
                        isClosed
                          ? `Reopen ${item.req_code}`
                          : `Mark ${item.req_code} resolved`
                      }
                      className="mt-0.5 text-ink hover:text-kesari"
                    >
                      {isClosed ? (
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
                        <select
                          aria-label={`Workflow status for ${item.req_code}`}
                          value={wf}
                          onChange={(e) =>
                            handleWorkflowChange(
                              item,
                              e.target.value as ClarificationWorkflowStatus
                            )
                          }
                          className={cn(
                            "rounded border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                            WORKFLOW_BADGE_CLS[wf]
                          )}
                        >
                          <option value="open">Open</option>
                          <option value="ready_to_send">Ready to Send</option>
                          <option value="sent">Sent</option>
                          <option value="response_received">
                            Response Received
                          </option>
                          <option value="resolved">Resolved</option>
                          <option value="closed_without_answer">
                            Closed Without Answer
                          </option>
                        </select>
                      </div>

                      <h2
                        className={cn(
                          "mt-1.5 font-ui text-sm font-bold text-ink",
                          isClosed && "line-through"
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

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleOpenHistory(item)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-ink underline"
                    >
                      <History size={12} />
                      <span>History</span>
                    </button>
                    {project && item.requirement_id ? (
                      <Link
                        to={`/app/workspace/${project.id}?req=${item.requirement_id}`}
                        className="font-mono text-[11px] font-bold underline decoration-kesari"
                      >
                        View Requirement →
                      </Link>
                    ) : (
                      <span className="font-mono text-[10px] text-ink/50">
                        Unlinked requirement
                      </span>
                    )}
                  </div>
                </div>

                {cardFeedback[item.id] && (
                  <div className="mt-3 rounded border border-ink bg-[#D7F7E3] px-3 py-1.5 font-ui text-xs font-bold text-ink">
                    {cardFeedback[item.id]}
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                        CLIENT QUESTION (EDITABLE)
                      </label>
                      {item.user_edited_question && (
                        <span className="font-mono text-[9px] font-bold uppercase text-ink/60">
                          Edited (AI original preserved)
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={questionDrafts[item.id] ?? savedQ}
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
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                        RECORDED CLIENT RESPONSE (WHEN RECEIVED)
                      </label>
                      {item.response_recorded_at && (
                        <span className="font-mono text-[9px] font-bold text-ink/60">
                          Recorded{" "}
                          {new Date(
                            item.response_recorded_at
                          ).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={replyDraft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="Paste actual client reply when received..."
                      className="w-full rounded border-[1.5px] border-ink bg-cream p-2.5 font-ui text-xs text-ink"
                    />
                  </div>
                </div>

                {/* Proposed Requirement Update Panel (Phase 9) */}
                {item.proposed_update && (
                  <div className="mt-3 rounded-md border-2 border-ink bg-[#FFFBEA] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase text-ink">
                        PROPOSED REQUIREMENT UPDATE (REQUIRES YOUR APPROVAL)
                      </span>
                      <RequirementBadge
                        state={item.proposed_update.suggested_status}
                      />
                    </div>
                    <p className="font-ui text-xs font-semibold text-ink">
                      {item.proposed_update.summary}
                    </p>
                    <p className="font-ui text-[11px] text-ink/80">
                      Proposed: <strong>{item.proposed_update.suggested_title}</strong>{" "}
                      — {item.proposed_update.suggested_description}
                    </p>
                    {item.proposed_update.still_unresolved.length > 0 && (
                      <p className="font-ui text-[11px] text-kesari font-semibold">
                        Still unresolved:{" "}
                        {item.proposed_update.still_unresolved.join("; ")}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === `apply-${item.id}`}
                        onClick={() => handleApplyProposal(item, true)}
                        className="br-btn br-btn-neem px-3 py-1.5 text-[11px]"
                      >
                        Approve &amp; Apply + Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `apply-${item.id}`}
                        onClick={() => handleApplyProposal(item, false)}
                        className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                      >
                        Apply Update (Keep Open)
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          item.id,
                          questionDrafts[item.id] ?? savedQ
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
                      disabled={busyId === item.id || !questionChanged}
                      onClick={() => handleSaveQuestion(item)}
                      className="br-btn br-btn-haldi px-3 py-1.5 text-[11px] disabled:opacity-50"
                    >
                      Save Question
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id || !replyDraft.trim()}
                      onClick={() => handleRecordResponse(item)}
                      className="br-btn br-btn-mor px-3 py-1.5 text-[11px] disabled:opacity-50"
                    >
                      Record Response
                    </button>
                    {item.client_reply && item.client_reply.trim() && (
                      <button
                        type="button"
                        disabled={busyId === `analyze-${item.id}`}
                        onClick={() => handleAnalyzeResponse(item)}
                        className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                      >
                        <Sparkles size={12} />
                        <span>
                          {busyId === `analyze-${item.id}`
                            ? "Analyzing..."
                            : "Analyze Response"}
                        </span>
                      </button>
                    )}

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => void openSendToChatModal(item)}
                        className="br-btn bg-white px-3 py-1.5 text-[11px] hover:bg-haldi"
                      >
                        <Send size={12} />
                        <span>Send to Client via Chat</span>
                      </button>
                    )}
                  </div>

                  {isClosed ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleWorkflowChange(item, "open")}
                      className="br-btn br-btn-ghost px-3.5 py-1.5 text-[11px]"
                    >
                      Reopen Question
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleWorkflowChange(item, "resolved")}
                      className="br-btn br-btn-neem px-3.5 py-1.5 text-[11px]"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Clarification Audit History Modal */}
      {historyModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-2 border-b border-ink/15 pb-3">
              <div>
                <h2 className="font-display text-2xl uppercase text-ink">
                  CLARIFICATION AUDIT HISTORY
                </h2>
                <p className="font-mono text-[11px] font-bold text-ink/70">
                  {historyModal.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setHistoryModal((p) => ({ ...p, open: false }))
                }
                aria-label="Close history"
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-cream-2"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-4 rounded-md border border-ink bg-white p-3 font-ui text-xs">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                ORIGINAL AI-GENERATED QUESTION (PRESERVED)
              </p>
              <p className="mt-1 font-semibold text-ink">
                {historyModal.originalQuestion}
              </p>
              {historyModal.sentSnapshot && (
                <p className="mt-2 font-mono text-[10px] text-ink/75">
                  Sent snapshot: &ldquo;{historyModal.sentSnapshot}&rdquo;
                </p>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {historyModal.revisions.length === 0 ? (
                <p className="font-ui text-xs text-ink/75">
                  No edits or status transitions recorded yet.
                </p>
              ) : (
                historyModal.revisions.map((rv, idx) => (
                  <div
                    key={rv.id}
                    className="rounded border border-ink/30 bg-white p-3 font-ui text-xs space-y-1"
                  >
                    <p className="font-mono text-[10px] font-bold text-ink/65">
                      #{historyModal.revisions.length - idx} · {rv.action} ·{" "}
                      {rv.changed_by} ·{" "}
                      {new Date(rv.created_at).toLocaleString()}
                    </p>
                    <p className="text-ink/70">
                      Previous: {JSON.stringify(rv.previous_values)}
                    </p>
                    <p className="font-semibold text-ink">
                      Updated: {JSON.stringify(rv.new_values)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {sendChatTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-ink/15 pb-3">
              <div>
                <h2 className="font-display text-xl uppercase text-ink">
                  Send Clarification via Chat
                </h2>
                <p className="font-ui text-xs text-ink/70">
                  Review the exact question before sending it to the client.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSendChatTarget(null)}
                className="rounded p-1 hover:bg-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded border-[1.5px] border-ink bg-white p-3 text-xs text-ink">
              <p className="font-bold">{sendChatTarget.title}</p>
              <p className="mt-1 text-ink/80">
                {questionDrafts[sendChatTarget.id] ??
                  sendChatTarget.user_edited_question ??
                  sendChatTarget.question}
              </p>
            </div>

            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                Target Conversation
              </label>
              {chatConversations.length === 0 ? (
                <p className="text-xs text-ink/70">
                  No active conversations found. Link this project from Messages first.
                </p>
              ) : (
                <select
                  value={selectedChatConvId}
                  onChange={(e) => setSelectedChatConvId(e.target.value)}
                  className="w-full rounded border-[1.5px] border-ink bg-white px-2.5 py-2 text-xs text-ink"
                >
                  {chatConversations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.otherParticipant.displayName} — {c.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSendChatTarget(null)}
                className="br-btn bg-white px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingToChat || !selectedChatConvId}
                onClick={() => void handleConfirmSendToChat()}
                className="br-btn br-btn-haldi px-4 py-1.5 text-xs"
              >
                <Send size={12} />
                <span>{sendingToChat ? "Sending..." : "Send Question"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
