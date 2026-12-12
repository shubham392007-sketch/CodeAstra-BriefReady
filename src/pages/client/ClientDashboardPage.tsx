import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookmarkCheck,
  BriefcaseBusiness,
  CheckCircle2,
  FilePlus2,
  FolderKanban,
  Inbox,
  MessageSquare,
  Sparkles,
  Users,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import { useAuth } from "@/context/AuthContext";
import { perfMark, perfMeasure } from "@/lib/perfInstrumentation";
import { fetchWithDedupe, getCachedValue, invalidateUserCache } from "@/lib/swrCache";
import {
  getClientDashboard,
  reviewClientApplication,
  updateClientOpportunity,
  type ClientApplicationItem,
  type ClientDashboardData,
  type ClientOpportunity,
} from "@/lib/api";

function formatShortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const ClientDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const initialCached = getCachedValue<ClientDashboardData>(
    user?.id,
    "client_dashboard"
  );
  const [data, setData] = useState<ClientDashboardData | null>(
    initialCached ?? null
  );
  const [loading, setLoading] = useState(!initialCached);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    kind: "accept" | "decline" | "changes" | "close_opp" | "reopen_opp";
    targetId: string;
    title: string;
    description: string;
    feedback: string;
  } | null>(null);

  const load = useCallback(async (force = false) => {
    if (force) {
      invalidateUserCache(user?.id);
    }
    const cached = !force
      ? getCachedValue<ClientDashboardData>(user?.id, "client_dashboard")
      : undefined;
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchWithDedupe(
        user?.id,
        "client_dashboard",
        getClientDashboard
      );
      setData(res);
      perfMark("dashboard:api_done");
      perfMeasure("client_dashboard_load", "auth:profile_ready", "dashboard:api_done");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load client dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    perfMark("workspace:mount");
    void load();
  }, [load]);

  const handleToggleShortlist = async (app: ClientApplicationItem) => {
    setBusyId(app.id);
    setError(null);
    try {
      await reviewClientApplication(app.id, { isShortlisted: !app.isShortlisted });
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update shortlist.");
    } finally {
      setBusyId(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setBusyId(confirmState.targetId);
    setError(null);
    try {
      if (confirmState.kind === "accept") {
        await reviewClientApplication(confirmState.targetId, { status: "accepted" });
      } else if (confirmState.kind === "decline") {
        await reviewClientApplication(confirmState.targetId, {
          status: "declined",
          feedback: confirmState.feedback,
        });
      } else if (confirmState.kind === "changes") {
        await reviewClientApplication(confirmState.targetId, {
          status: "changes_requested",
          feedback: confirmState.feedback,
        });
      } else if (confirmState.kind === "close_opp") {
        await updateClientOpportunity(confirmState.targetId, {
          lifecycleStatus: "closed",
        });
      } else if (confirmState.kind === "reopen_opp") {
        await updateClientOpportunity(confirmState.targetId, {
          lifecycleStatus: "open",
        });
      }
      setConfirmState(null);
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ClientShell
      activeSection="dashboard"
      pageTitle="CLIENT HIRING DASHBOARD"
      pageDescription="Track published opportunities, review incoming freelancer proposals, manage shortlisted talent, and oversee active projects."
      breadcrumbLabel="Dashboard"
      primaryAction={
        <div className="flex flex-wrap gap-2">
          <Link to="/client/marketplace" className="br-btn br-btn-mor px-4 py-2.5">
            <Users size={15} />
            <span>Discover Freelancers</span>
          </Link>
          <Link to="/client/opportunities/new" className="br-btn br-btn-haldi px-4 py-2.5">
            <FilePlus2 size={15} />
            <span>Create Opportunity</span>
          </Link>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-5 rounded-lg border-2 border-ink bg-[#FFD9C2] px-4 py-3 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-lg border-2 border-ink/15 bg-cream-2"
              />
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-72 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2 lg:col-span-7" />
            <div className="h-72 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2 lg:col-span-5" />
          </div>
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* A. Overview Metrics */}
          <section aria-label="Overview metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: "Total Opportunities",
                value: data.metrics.totalOpportunities,
                hint: `${data.metrics.draftOpportunities} drafts`,
                bg: "bg-cream",
              },
              {
                label: "Active Opportunities",
                value: data.metrics.activeOpportunities,
                hint: `${data.metrics.pausedOpportunities} paused`,
                bg: "bg-mor/30",
              },
              {
                label: "Applications Received",
                value: data.metrics.totalApplicationsReceived,
                hint: "All opportunities",
                bg: "bg-cream",
              },
              {
                label: "Pending Review",
                value: data.metrics.pendingReviewApplications,
                hint: "Need decision",
                bg: "bg-haldi/55",
              },
              {
                label: "Shortlisted",
                value: data.metrics.shortlistedFreelancers,
                hint: "Saved freelancers",
                bg: "bg-cream",
              },
              {
                label: "Active Projects",
                value: data.metrics.activeProjects,
                hint: `${data.metrics.unreadConversations} unread chats`,
                bg: "bg-[#D7F7E3]",
              },
            ].map((card) => (
              <div
                key={card.label}
                className={`rounded-lg border-2 border-ink ${card.bg} p-4 shadow-sticker flex flex-col justify-between`}
              >
                <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                  {card.label}
                </span>
                <p className="mt-2 font-display text-4xl leading-none text-ink">
                  {card.value}
                </p>
                <span className="mt-2 font-ui text-[11px] font-semibold text-ink/70">
                  {card.hint}
                </span>
              </div>
            ))}
          </section>

          {/* Recommended Next Actions */}
          {data.nextActions.length > 0 && (
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles size={15} />
                <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink">
                  Recommended Next Actions
                </h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.nextActions.map((act) => (
                  <Link
                    key={act.id}
                    to={act.to}
                    className="group rounded-lg border-2 border-ink bg-cream p-3.5 hover:bg-haldi/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-ui text-xs font-bold text-ink">
                        {act.label}
                      </span>
                      <ArrowRight
                        size={14}
                        className="shrink-0 transition-transform group-hover:translate-x-0.5"
                      />
                    </div>
                    <p className="mt-1 font-ui text-[11px] text-ink/75">
                      {act.description}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* B. Recent Applications */}
            <section className="lg:col-span-7 rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-card">
              <div className="flex items-center justify-between gap-3 border-b border-ink/15 pb-3">
                <div className="flex items-center gap-2">
                  <Inbox size={17} />
                  <h2 className="font-display text-2xl uppercase text-ink">
                    Recent Applications
                  </h2>
                </div>
                <Link
                  to="/client/applications"
                  className="font-mono text-[11px] font-bold uppercase underline underline-offset-2"
                >
                  View all →
                </Link>
              </div>

              {data.recentApplications.length === 0 ? (
                <div className="mt-4 rounded-lg border-2 border-dashed border-ink/35 bg-cream p-6 text-center">
                  <p className="font-display text-xl uppercase text-ink">
                    No applications received yet
                  </p>
                  <p className="mt-1 font-ui text-xs text-ink/70">
                    Publish an opportunity or invite freelancers from the marketplace to receive proposals.
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <Link to="/client/opportunities/new" className="br-btn br-btn-haldi px-3.5 py-2 text-xs">
                      Create Opportunity
                    </Link>
                    <Link to="/client/marketplace" className="br-btn br-btn-mor px-3.5 py-2 text-xs">
                      Browse Talent
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.recentApplications.map((app) => (
                    <article
                      key={app.id}
                      className="rounded-lg border-2 border-ink bg-white p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-xl uppercase text-ink">
                              {app.profile.displayName}
                            </h3>
                            <ClientStatusBadge status={app.status} />
                            {app.isShortlisted && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-haldi px-2 py-0.5 font-mono text-[9px] font-bold uppercase">
                                <BookmarkCheck size={10} /> Shortlisted
                              </span>
                            )}
                          </div>
                          {app.profile.allowClientViewProfile && app.profile.headline && (
                            <p className="mt-0.5 font-ui text-xs font-semibold text-ink/75">
                              {app.profile.headline}
                            </p>
                          )}
                          <p className="mt-1 font-mono text-[10px] uppercase text-ink/60">
                            Applied to: {app.listingTitle || "Opportunity"} · {formatShortDate(app.createdAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Link
                            to={`/client/applications/${app.id}`}
                            className="br-btn br-btn-haldi px-2.5 py-1.5 text-[10px]"
                          >
                            View Application
                          </Link>
                          <Link
                            to={`/client/freelancers/${app.applicantId}`}
                            className="br-btn bg-cream px-2.5 py-1.5 text-[10px]"
                          >
                            Profile
                          </Link>
                        </div>
                      </div>

                      {app.profile.allowClientViewProfile && app.profile.skills.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1">
                          {app.profile.skills.slice(0, 5).map((s) => (
                            <span
                              key={s}
                              className="rounded-full border border-ink/30 bg-cream px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="mt-2.5 line-clamp-2 font-ui text-xs leading-relaxed text-ink/80">
                        {app.proposal}
                      </p>

                      {app.status !== "accepted" && app.status !== "declined" && (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink/10 pt-2.5">
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => void handleToggleShortlist(app)}
                            className="br-btn bg-cream px-2.5 py-1.5 text-[10px]"
                          >
                            {app.isShortlisted ? "Unshortlist" : "Shortlist"}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() =>
                              setConfirmState({
                                kind: "changes",
                                targetId: app.id,
                                title: "Request Proposal Changes",
                                description: `Ask ${app.profile.displayName} to revise their proposal or scope.`,
                                feedback: "",
                              })
                            }
                            className="br-btn bg-white px-2.5 py-1.5 text-[10px]"
                          >
                            Request Changes
                          </button>
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() =>
                              setConfirmState({
                                kind: "accept",
                                targetId: app.id,
                                title: "Accept Application",
                                description: `Accepting ${app.profile.displayName}'s application will create a linked active workspace project.`,
                                feedback: "",
                              })
                            }
                            className="br-btn br-btn-neem px-2.5 py-1.5 text-[10px]"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() =>
                              setConfirmState({
                                kind: "decline",
                                targetId: app.id,
                                title: "Decline Application",
                                description: `Declining ${app.profile.displayName}'s application is final and cannot be reversed.`,
                                feedback: "",
                              })
                            }
                            className="br-btn bg-[#FFD9C2] px-2.5 py-1.5 text-[10px]"
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* C. Active Opportunities + E. Recent Conversations */}
            <div className="lg:col-span-5 space-y-6">
              <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-card">
                <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
                  <div className="flex items-center gap-2">
                    <BriefcaseBusiness size={17} />
                    <h2 className="font-display text-2xl uppercase text-ink">
                      Active Opportunities
                    </h2>
                  </div>
                  <Link
                    to="/client/opportunities"
                    className="font-mono text-[11px] font-bold uppercase underline underline-offset-2"
                  >
                    Manage →
                  </Link>
                </div>

                {data.activeOpportunities.length === 0 ? (
                  <div className="mt-4 rounded-lg border-2 border-dashed border-ink/35 bg-cream p-5 text-center">
                    <p className="font-ui text-xs font-semibold text-ink/75">
                      No open or paused opportunities right now.
                    </p>
                    <Link
                      to="/client/opportunities/new"
                      className="br-btn br-btn-haldi mt-3 inline-flex px-3.5 py-2 text-xs"
                    >
                      Post an Opportunity
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {data.activeOpportunities.map((opp: ClientOpportunity) => (
                      <div
                        key={opp.id}
                        className="rounded-lg border-2 border-ink bg-white p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/client/opportunities/${opp.id}`}
                            className="font-display text-lg uppercase text-ink hover:underline"
                          >
                            {opp.title}
                          </Link>
                          <ClientStatusBadge status={opp.lifecycleStatus} />
                        </div>
                        <p className="mt-1 font-mono text-[10px] uppercase text-ink/60">
                          {opp.applicationCount} application{opp.applicationCount === 1 ? "" : "s"} · Created {formatShortDate(opp.createdAt)}
                          {opp.deadline ? ` · Due ${formatShortDate(opp.deadline)}` : ""}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <Link
                            to={`/client/opportunities/${opp.id}`}
                            className="br-btn bg-cream px-2.5 py-1 text-[10px]"
                          >
                            View
                          </Link>
                          <Link
                            to={`/client/opportunities/${opp.id}/edit`}
                            className="br-btn bg-cream px-2.5 py-1 text-[10px]"
                          >
                            Edit
                          </Link>
                          <Link
                            to={`/client/applications?listingId=${encodeURIComponent(opp.id)}`}
                            className="br-btn br-btn-mor px-2.5 py-1 text-[10px]"
                          >
                            Applications
                          </Link>
                          <button
                            type="button"
                            disabled={busyId === opp.id}
                            onClick={() =>
                              setConfirmState({
                                kind: opp.lifecycleStatus === "open" ? "close_opp" : "reopen_opp",
                                targetId: opp.id,
                                title:
                                  opp.lifecycleStatus === "open"
                                    ? "Close Opportunity"
                                    : "Reopen Opportunity",
                                description:
                                  opp.lifecycleStatus === "open"
                                    ? `Closing "${opp.title}" stops new freelancer applications.`
                                    : `Reopening "${opp.title}" makes it visible to freelancers again.`,
                                feedback: "",
                              })
                            }
                            className="br-btn bg-white px-2.5 py-1 text-[10px]"
                          >
                            {opp.lifecycleStatus === "open" ? "Close" : "Reopen"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-card">
                <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
                  <div className="flex items-center gap-2">
                    <MessageSquare size={17} />
                    <h2 className="font-display text-2xl uppercase text-ink">
                      Recent Conversations
                    </h2>
                  </div>
                  <Link
                    to="/client/conversations"
                    className="font-mono text-[11px] font-bold uppercase underline underline-offset-2"
                  >
                    Inbox →
                  </Link>
                </div>

                {data.recentConversations.length === 0 ? (
                  <p className="mt-4 rounded-lg border border-dashed border-ink/35 bg-cream p-4 text-center font-ui text-xs text-ink/70">
                    No messages yet. Conversations open automatically when freelancers apply.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {data.recentConversations.map((conv) => (
                      <Link
                        key={conv.applicationId}
                        to={`/client/conversations/${conv.applicationId}`}
                        className="block rounded-lg border-2 border-ink bg-white p-3 hover:bg-haldi/25 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-ui text-xs font-bold text-ink truncate">
                            {conv.freelancerName}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {conv.unreadCount > 0 && (
                              <span className="rounded-full border border-ink bg-haldi px-2 py-0.5 font-mono text-[9px] font-bold uppercase">
                                {conv.unreadCount} new
                              </span>
                            )}
                            <span className="font-mono text-[9px] text-ink/55">
                              {formatShortDate(conv.lastMessageAt)}
                            </span>
                          </div>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-ink/60 truncate">
                          {conv.listingTitle}
                        </p>
                        {conv.lastMessage && (
                          <p className="mt-1 line-clamp-1 font-ui text-xs text-ink/80">
                            {conv.lastMessage}
                          </p>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* D. Active Projects */}
          <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
              <div className="flex items-center gap-2">
                <FolderKanban size={17} />
                <h2 className="font-display text-2xl uppercase text-ink">
                  Active &amp; Recent Projects
                </h2>
              </div>
              <Link
                to="/client/projects"
                className="font-mono text-[11px] font-bold uppercase underline underline-offset-2"
              >
                All Projects →
              </Link>
            </div>

            {data.activeProjects.length === 0 ? (
              <div className="mt-4 rounded-lg border-2 border-dashed border-ink/35 bg-cream p-6 text-center">
                <CheckCircle2 size={24} className="mx-auto text-ink/55" />
                <p className="mt-2 font-display text-xl uppercase text-ink">
                  No active client projects yet
                </p>
                <p className="mt-1 font-ui text-xs text-ink/70">
                  Projects are created automatically when you accept an application, or you can create one manually in My Projects.
                </p>
                <Link
                  to="/client/projects"
                  className="br-btn br-btn-haldi mt-3 inline-flex px-4 py-2 text-xs"
                >
                  Open My Projects
                </Link>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.activeProjects.map((proj) => (
                  <Link
                    key={proj.id}
                    to={`/client/projects/${proj.id}`}
                    className="rounded-lg border-2 border-ink bg-white p-4 hover:shadow-sticker transition-shadow"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-xl uppercase text-ink">
                        {proj.title}
                      </h3>
                      <ClientStatusBadge status={proj.status} />
                    </div>
                    <p className="mt-1 font-ui text-xs font-semibold text-ink/75">
                      Freelancer: {proj.freelancerName || "Unassigned"}
                    </p>
                    <div className="mt-3 space-y-1 border-t border-ink/10 pt-2.5 font-mono text-[10px] text-ink/65">
                      <p>Start: {formatShortDate(proj.startDate)}</p>
                      <p>Deadline: {formatShortDate(proj.expectedDeadline)}</p>
                      <p className="truncate">
                        Last activity: {proj.lastActivityTitle} ({formatShortDate(proj.lastActivityAt)})
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      <ConfirmActionModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ""}
        description={confirmState?.description || ""}
        confirmLabel={
          confirmState?.kind === "accept"
            ? "Accept & Create Project"
            : confirmState?.kind === "decline"
              ? "Decline Application"
              : confirmState?.kind === "changes"
                ? "Send Change Request"
                : confirmState?.kind === "close_opp"
                  ? "Close Opportunity"
                  : "Reopen Opportunity"
        }
        confirmTone={
          confirmState?.kind === "accept"
            ? "neem"
            : confirmState?.kind === "decline" || confirmState?.kind === "close_opp"
              ? "danger"
              : "haldi"
        }
        busy={Boolean(busyId)}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void executeConfirmedAction()}
      >
        {(confirmState?.kind === "changes" || confirmState?.kind === "decline") && (
          <div>
            <label
              htmlFor="dashboard-feedback"
              className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1"
            >
              Feedback for freelancer (optional)
            </label>
            <textarea
              id="dashboard-feedback"
              rows={3}
              value={confirmState.feedback}
              onChange={(e) =>
                setConfirmState((prev) =>
                  prev ? { ...prev, feedback: e.target.value } : null
                )
              }
              placeholder="Share specific scope, timeline, or reason notes..."
              className="w-full rounded-md border-[1.5px] border-ink bg-white p-2.5 font-ui text-xs"
            />
          </div>
        )}
      </ConfirmActionModal>
    </ClientShell>
  );
};
