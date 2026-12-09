import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookmarkCheck,
  Eye,
  Inbox,
  MessageCircle,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import {
  listClientApplications,
  listClientOpportunities,
  reviewClientApplication,
  type ClientApplicationItem,
  type ClientOpportunity,
} from "@/lib/api";

type AppTab = "all" | "pending" | "shortlisted" | "changes_requested" | "accepted" | "declined";

export const ClientApplicationsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = (searchParams.get("status") as AppTab) || "all";
  const initialListingId = searchParams.get("listingId") || "";

  const [tab, setTab] = useState<AppTab>(initialStatus);
  const [listingId, setListingId] = useState(initialListingId);
  const [q, setQ] = useState("");
  const [applications, setApplications] = useState<ClientApplicationItem[]>([]);
  const [opportunities, setOpportunities] = useState<ClientOpportunity[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    shortlisted: 0,
    changes_requested: 0,
    accepted: 0,
    declined: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    app: ClientApplicationItem;
    action: "accepted" | "declined" | "changes_requested";
    feedback: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appsRes, oppsRes] = await Promise.all([
        listClientApplications({ status: tab, listingId, q }),
        listClientOpportunities({ limit: 50 }),
      ]);
      setApplications(appsRes.applications);
      setCounts(appsRes.counts);
      setOpportunities(oppsRes.opportunities);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load applications inbox."
      );
    } finally {
      setLoading(false);
    }
  }, [listingId, q, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleShortlist = async (app: ClientApplicationItem) => {
    setBusyId(app.id);
    setError(null);
    try {
      await reviewClientApplication(app.id, { isShortlisted: !app.isShortlisted });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update shortlist.");
    } finally {
      setBusyId(null);
    }
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setBusyId(confirmState.app.id);
    setError(null);
    try {
      await reviewClientApplication(confirmState.app.id, {
        status: confirmState.action,
        feedback: confirmState.feedback,
      });
      setConfirmState(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Application review failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ClientShell
      activeSection="applications"
      pageTitle="APPLICATIONS INBOX"
      pageDescription="Evaluate freelancer proposals across your published opportunities, shortlist candidates, and make hiring decisions."
      breadcrumbLabel="Applications"
    >
      <div className="mb-5 space-y-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Application status tabs">
          {(
            [
              ["all", `All (${counts.all})`],
              ["pending", `Pending Review (${counts.pending})`],
              ["shortlisted", `Shortlisted (${counts.shortlisted})`],
              ["changes_requested", `Changes Requested (${counts.changes_requested})`],
              ["accepted", `Accepted (${counts.accepted})`],
              ["declined", `Declined (${counts.declined})`],
            ] as Array<[AppTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                const next = new URLSearchParams(searchParams);
                if (id === "all") next.delete("status");
                else next.set("status", id);
                setSearchParams(next, { replace: true });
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

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search applicant, proposal, skills..."
              aria-label="Search applications"
              className="w-full rounded-md border-[1.5px] border-ink bg-white py-2 pl-9 pr-3 font-ui text-xs text-ink"
            />
          </label>
          <select
            value={listingId}
            onChange={(e) => setListingId(e.target.value)}
            aria-label="Filter by opportunity"
            className="rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="">All opportunities</option>
            {opportunities.map((opp) => (
              <option key={opp.id} value={opp.id}>
                {opp.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
          ))}
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <Inbox size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">No applications in this view</h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            Applications submitted to your opportunities appear here for structured review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map((app) => (
            <article
              key={app.id}
              className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-2xl uppercase text-ink">
                      {app.profile.displayName}
                    </h2>
                    <ClientStatusBadge status={app.status} />
                    {app.isShortlisted && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-haldi px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                        <BookmarkCheck size={11} /> Shortlisted
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border border-ink/40 px-2 py-0.5 font-mono text-[9px] uppercase ${
                        app.profile.allowClientViewProfile ? "bg-[#D7F7E3]" : "bg-cream"
                      }`}
                    >
                      {app.profile.allowClientViewProfile ? (
                        <>
                          <ShieldCheck size={10} /> Profile shared
                        </>
                      ) : (
                        <>
                          <ShieldOff size={10} /> Profile private
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[10px] uppercase text-ink/65">
                    Opportunity: {app.listingTitle || "Opportunity"} · Applied{" "}
                    {new Date(app.createdAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/client/conversations/${app.id}`}
                    className="br-btn bg-white px-3 py-2 text-xs"
                  >
                    <MessageCircle size={13} />
                    <span>
                      Chat{app.unreadCount ? ` (${app.unreadCount})` : ""}
                    </span>
                  </Link>
                  <Link
                    to={`/client/applications/${app.id}`}
                    className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
                  >
                    <Eye size={13} /> Evaluate
                  </Link>
                </div>
              </div>

              <p className="mt-3 line-clamp-3 rounded-lg border border-ink/15 bg-white p-3.5 font-ui text-xs leading-relaxed text-ink/85">
                {app.proposal}
              </p>

              {app.proposedChanges && (
                <p className="mt-2 font-ui text-xs text-ink/75">
                  <strong>Suggested changes:</strong> {app.proposedChanges}
                </p>
              )}

              {app.status !== "accepted" && app.status !== "declined" && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-ink/15 pt-3">
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => void toggleShortlist(app)}
                    className="br-btn bg-white px-3 py-1.5 text-[11px]"
                  >
                    {app.isShortlisted ? "Remove Shortlist" : "Shortlist"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() =>
                      setConfirmState({
                        app,
                        action: "changes_requested",
                        feedback: "",
                      })
                    }
                    className="br-btn bg-[#FFE7B3] px-3 py-1.5 text-[11px]"
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() =>
                      setConfirmState({
                        app,
                        action: "accepted",
                        feedback: "",
                      })
                    }
                    className="br-btn br-btn-neem px-3 py-1.5 text-[11px]"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() =>
                      setConfirmState({
                        app,
                        action: "declined",
                        feedback: "",
                      })
                    }
                    className="br-btn bg-[#FFD9C2] px-3 py-1.5 text-[11px]"
                  >
                    Decline
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmState)}
        title={
          confirmState?.action === "accepted"
            ? "Accept Application"
            : confirmState?.action === "declined"
              ? "Decline Application"
              : "Request Proposal Changes"
        }
        description={
          confirmState?.action === "accepted"
            ? `Accept ${confirmState.app.profile.displayName}'s proposal and create a project in My Projects?`
            : confirmState?.action === "declined"
              ? `Declining ${confirmState?.app.profile.displayName} is permanent and prevents reopening.`
              : `Ask ${confirmState?.app.profile.displayName} to revise and resubmit their proposal.`
        }
        confirmLabel={
          confirmState?.action === "accepted"
            ? "Accept & Create Project"
            : confirmState?.action === "declined"
              ? "Confirm Decline"
              : "Request Changes"
        }
        confirmTone={
          confirmState?.action === "accepted"
            ? "neem"
            : confirmState?.action === "declined"
              ? "danger"
              : "haldi"
        }
        busy={Boolean(busyId)}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void executeConfirm()}
      >
        {(confirmState?.action === "changes_requested" ||
          confirmState?.action === "declined") && (
          <textarea
            rows={3}
            value={confirmState.feedback}
            onChange={(e) =>
              setConfirmState((prev) =>
                prev ? { ...prev, feedback: e.target.value } : null
              )
            }
            placeholder="Optional note or requested changes..."
            className="w-full rounded-md border-[1.5px] border-ink bg-white p-2.5 font-ui text-xs"
          />
        )}
      </ConfirmActionModal>
    </ClientShell>
  );
};
