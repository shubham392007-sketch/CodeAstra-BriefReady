import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BriefcaseBusiness,
  CalendarDays,
  Edit3,
  Eye,
  FilePlus2,
  MapPin,
  Pause,
  Play,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import {
  deleteClientOpportunity,
  listClientOpportunities,
  updateClientOpportunity,
  type ClientOpportunity,
  type OpportunityLifecycleStatus,
} from "@/lib/api";

type StatusTab = "all" | OpportunityLifecycleStatus;

export const ClientOpportunitiesPage: React.FC = () => {
  const [tab, setTab] = useState<StatusTab>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("updated_desc");
  const [page, setPage] = useState(1);
  const [opportunities, setOpportunities] = useState<ClientOpportunity[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState({
    all: 0,
    draft: 0,
    open: 0,
    paused: 0,
    closed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: "status" | "delete";
    opp: ClientOpportunity;
    nextStatus?: OpportunityLifecycleStatus;
    title: string;
    description: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listClientOpportunities({
        q: query,
        status: tab,
        sort,
        page,
        limit: 9,
      });
      setOpportunities(res.opportunities);
      setTotalPages(res.totalPages);
      setCounts(res.countsByStatus);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load opportunities."
      );
    } finally {
      setLoading(false);
    }
  }, [page, query, sort, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirmed = async () => {
    if (!confirmAction) return;
    setBusyId(confirmAction.opp.id);
    setError(null);
    try {
      if (confirmAction.type === "delete") {
        await deleteClientOpportunity(confirmAction.opp.id);
      } else if (confirmAction.nextStatus) {
        await updateClientOpportunity(confirmAction.opp.id, {
          lifecycleStatus: confirmAction.nextStatus,
        });
      }
      setConfirmAction(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Opportunity update failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ClientShell
      activeSection="opportunities"
      pageTitle="MY OPPORTUNITIES"
      pageDescription="Publish project briefs, manage drafts, pause or reopen listings, and review incoming applications."
      breadcrumbLabel="My Opportunities"
      primaryAction={
        <Link to="/client/opportunities/new" className="br-btn br-btn-haldi px-4 py-2.5">
          <FilePlus2 size={15} />
          <span>Create Opportunity</span>
        </Link>
      }
    >
      <div className="mb-5 flex flex-col gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Opportunity status filter">
          {(
            [
              ["all", `All (${counts.all})`],
              ["open", `Open (${counts.open})`],
              ["draft", `Drafts (${counts.draft})`],
              ["paused", `Paused (${counts.paused})`],
              ["closed", `Closed (${counts.closed})`],
            ] as Array<[StatusTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setPage(1);
              }}
              className={`rounded-full border-2 border-ink px-3.5 py-1.5 font-ui text-xs font-bold uppercase transition-colors ${
                tab === id
                  ? "bg-mor text-ink shadow-sticker"
                  : "bg-cream text-ink/75 hover:bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative sm:w-60">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, skills, category..."
              aria-label="Search my opportunities"
              className="w-full rounded-full border-2 border-ink bg-white py-2 pl-9 pr-3 font-ui text-xs text-ink"
            />
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort opportunities"
            className="rounded-full border-2 border-ink bg-white px-3.5 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="updated_desc">Recently updated</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="most_applications">Most applications</option>
            <option value="deadline">Earliest deadline</option>
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2"
            />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <BriefcaseBusiness size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">
            {tab === "draft" ? "No saved drafts yet." : "No matching opportunities"}
          </h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            {tab === "draft"
              ? "Start an opportunity and save it as a draft anytime to continue editing later."
              : "Create an opportunity to publish your project brief and invite qualified freelancers."}
          </p>
          <Link
            to="/client/opportunities/new"
            className="br-btn br-btn-haldi mt-4 inline-flex px-4 py-2.5 text-xs"
          >
            <FilePlus2 size={14} /> Create Opportunity
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {opportunities.map((opp) => (
              <article
                key={opp.id}
                className="flex flex-col rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full border-[1.5px] border-ink bg-mor/50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {opp.projectType}
                  </span>
                  <ClientStatusBadge status={opp.lifecycleStatus} />
                </div>

                <Link
                  to={`/client/opportunities/${opp.id}`}
                  className="mt-3 font-display text-2xl uppercase leading-tight text-ink hover:underline"
                >
                  {opp.title || "Untitled draft"}
                </Link>
                <p className="mt-2 line-clamp-3 font-ui text-xs leading-relaxed text-ink/75">
                  {opp.summary || "Draft opportunity — complete summary before publishing."}
                </p>

                {opp.skills.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {opp.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-ink/35 bg-cream px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-1 border-t border-ink/15 pt-3 font-mono text-[10px] text-ink/65">
                  <p>
                    {opp.applicationCount} application{opp.applicationCount === 1 ? "" : "s"}
                    {opp.pendingCount > 0 ? ` · ${opp.pendingCount} pending` : ""}
                  </p>
                  <p>
                    {opp.budget || "Budget TBD"} · {opp.timeline || "Timeline TBD"}
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays size={11} />
                      Created {new Date(opp.createdAt).toLocaleDateString()}
                    </span>
                    {opp.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={11} />
                        {opp.location}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5 pt-2">
                  <Link
                    to={`/client/opportunities/${opp.id}`}
                    className="br-btn bg-white px-2.5 py-1.5 text-[10px]"
                  >
                    <Eye size={12} /> View
                  </Link>
                  <Link
                    to={`/client/opportunities/${opp.id}/edit`}
                    className="br-btn bg-white px-2.5 py-1.5 text-[10px]"
                  >
                    <Edit3 size={12} /> Edit
                  </Link>

                  {opp.lifecycleStatus === "draft" && (
                    <button
                      type="button"
                      disabled={busyId === opp.id}
                      onClick={() =>
                        setConfirmAction({
                          type: "status",
                          opp,
                          nextStatus: "open",
                          title: "Publish Opportunity",
                          description: `Publish "${opp.title}" to the Freelancer Marketplace so freelancers can apply?`,
                        })
                      }
                      className="br-btn br-btn-neem px-2.5 py-1.5 text-[10px]"
                    >
                      <Play size={12} /> Publish
                    </button>
                  )}

                  {opp.lifecycleStatus === "open" && (
                    <button
                      type="button"
                      disabled={busyId === opp.id}
                      onClick={() =>
                        setConfirmAction({
                          type: "status",
                          opp,
                          nextStatus: "paused",
                          title: "Pause Opportunity",
                          description: `Pausing "${opp.title}" hides it from new applications until reopened.`,
                        })
                      }
                      className="br-btn bg-[#FFE7B3] px-2.5 py-1.5 text-[10px]"
                    >
                      <Pause size={12} /> Pause
                    </button>
                  )}

                  {(opp.lifecycleStatus === "paused" || opp.lifecycleStatus === "closed") && (
                    <button
                      type="button"
                      disabled={busyId === opp.id}
                      onClick={() =>
                        setConfirmAction({
                          type: "status",
                          opp,
                          nextStatus: "open",
                          title: "Reopen Opportunity",
                          description: `Reopening "${opp.title}" allows freelancers to discover and apply again.`,
                        })
                      }
                      className="br-btn br-btn-haldi px-2.5 py-1.5 text-[10px]"
                    >
                      <Play size={12} /> Reopen
                    </button>
                  )}

                  {(opp.lifecycleStatus === "open" || opp.lifecycleStatus === "paused") && (
                    <button
                      type="button"
                      disabled={busyId === opp.id}
                      onClick={() =>
                        setConfirmAction({
                          type: "status",
                          opp,
                          nextStatus: "closed",
                          title: "Close Opportunity",
                          description: `Closing "${opp.title}" stops accepting applications.`,
                        })
                      }
                      className="br-btn bg-[#FFD9C2] px-2.5 py-1.5 text-[10px]"
                    >
                      <XCircle size={12} /> Close
                    </button>
                  )}

                  {opp.lifecycleStatus === "draft" && opp.applicationCount === 0 && (
                    <button
                      type="button"
                      disabled={busyId === opp.id}
                      onClick={() =>
                        setConfirmAction({
                          type: "delete",
                          opp,
                          title: "Delete Draft",
                          description: `Permanently delete draft "${opp.title}" and its attachments?`,
                        })
                      }
                      className="br-btn bg-kesari text-white px-2.5 py-1.5 text-[10px]"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="br-btn bg-white px-3 py-1.5 text-xs disabled:opacity-45"
              >
                Previous
              </button>
              <span className="font-mono text-xs font-bold">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="br-btn bg-white px-3 py-1.5 text-xs disabled:opacity-45"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      <ConfirmActionModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ""}
        description={confirmAction?.description || ""}
        confirmLabel={confirmAction?.type === "delete" ? "Delete Draft" : "Confirm"}
        confirmTone={
          confirmAction?.type === "delete" || confirmAction?.nextStatus === "closed"
            ? "danger"
            : confirmAction?.nextStatus === "open"
              ? "neem"
              : "haldi"
        }
        busy={Boolean(busyId)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleConfirmed()}
      />
    </ClientShell>
  );
};
