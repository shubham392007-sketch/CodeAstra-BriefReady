import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Download,
  Edit3,
  FileText,
  MapPin,
  MessageCircle,
  Pause,
  Play,
  Trash2,
  XCircle,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import {
  deleteClientOpportunity,
  downloadMarketplaceAttachment,
  getClientOpportunity,
  updateClientOpportunity,
  type ClientApplicationItem,
  type ClientOpportunity,
  type OpportunityLifecycleStatus,
} from "@/lib/api";

export const ClientOpportunityDetailPage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [opportunity, setOpportunity] = useState<ClientOpportunity | null>(null);
  const [applications, setApplications] = useState<ClientApplicationItem[]>([]);
  const [stats, setStats] = useState<{
    totalApplications: number;
    pendingCount: number;
    shortlistedCount: number;
    changesRequestedCount: number;
    acceptedCount: number;
    declinedCount: number;
    conversationCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmMode, setConfirmMode] = useState<
    null | { kind: "delete" } | { kind: "status"; status: OpportunityLifecycleStatus }
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getClientOpportunity(id);
      setOpportunity(res.opportunity);
      setApplications(res.applications);
      setStats(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load opportunity.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const executeConfirm = async () => {
    if (!confirmMode || !opportunity) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmMode.kind === "delete") {
        await deleteClientOpportunity(opportunity.id);
        navigate("/client/opportunities", { replace: true });
        return;
      }
      await updateClientOpportunity(opportunity.id, {
        lifecycleStatus: confirmMode.status,
      });
      setConfirmMode(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClientShell
      activeSection="opportunities"
      pageTitle="OPPORTUNITY DETAILS"
      pageDescription="Inspect your opportunity scope, performance counts, attachments, and received applications."
      breadcrumbLabel={opportunity?.title || "Opportunity"}
      primaryAction={
        <Link to="/client/opportunities" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> My Opportunities
        </Link>
      }
    >
      {loading ? (
        <div className="h-72 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : error && !opportunity ? (
        <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-4 font-ui text-sm font-bold">
          {error}
        </div>
      ) : opportunity ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            {error && (
              <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
                {error}
              </div>
            )}

            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border-[1.5px] border-ink bg-mor px-3 py-1 font-mono text-[10px] font-bold uppercase">
                  {opportunity.projectType}
                </span>
                {opportunity.category && opportunity.category !== opportunity.projectType && (
                  <span className="rounded-full border-[1.5px] border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold uppercase">
                    {opportunity.category}
                  </span>
                )}
                <ClientStatusBadge status={opportunity.lifecycleStatus} />
              </div>

              <h2 className="mt-4 font-display text-3xl uppercase leading-tight text-ink">
                {opportunity.title}
              </h2>
              <p className="mt-2 font-ui text-sm leading-relaxed text-ink/80">
                {opportunity.summary || "No short summary set yet."}
              </p>

              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-y border-ink/15 py-3 font-mono text-[10px] font-bold uppercase text-ink/70">
                <span>Budget: {opportunity.budget || "TBD"}</span>
                <span className="inline-flex items-center gap-1">
                  <CalendarDays size={12} /> Timeline: {opportunity.timeline || "TBD"}
                </span>
                {opportunity.deadline && <span>Deadline: {opportunity.deadline}</span>}
                <span>Mode: {opportunity.workMode}</span>
                {opportunity.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} /> {opportunity.location}
                  </span>
                )}
              </div>

              <div className="mt-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                  Detailed Requirements
                </p>
                <div className="mt-2 whitespace-pre-wrap font-ui text-sm leading-7 text-ink/85">
                  {opportunity.description || "No detailed requirements added yet."}
                </div>
              </div>

              {opportunity.skills.length > 0 && (
                <div className="mt-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                    Required Skills
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {opportunity.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border-[1.5px] border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold uppercase"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {opportunity.attachments.length > 0 && (
                <div className="mt-5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                    Attachments
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {opportunity.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() =>
                          void downloadMarketplaceAttachment(att.id, att.name).catch((err) =>
                            setError(err instanceof Error ? err.message : "Download failed.")
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold hover:bg-haldi"
                      >
                        <FileText size={13} />
                        <span>{att.name}</span>
                        <Download size={12} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-2 border-t border-ink/15 pt-4">
                <Link
                  to={`/client/opportunities/${opportunity.id}/edit`}
                  className="br-btn br-btn-mor px-4 py-2 text-xs"
                >
                  <Edit3 size={13} /> Edit Opportunity
                </Link>
                {opportunity.lifecycleStatus !== "open" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ kind: "status", status: "open" })}
                    className="br-btn br-btn-neem px-4 py-2 text-xs"
                  >
                    <Play size={13} /> {opportunity.lifecycleStatus === "draft" ? "Publish" : "Reopen"}
                  </button>
                )}
                {opportunity.lifecycleStatus === "open" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ kind: "status", status: "paused" })}
                    className="br-btn bg-[#FFE7B3] px-4 py-2 text-xs"
                  >
                    <Pause size={13} /> Pause
                  </button>
                )}
                {opportunity.lifecycleStatus !== "closed" && opportunity.lifecycleStatus !== "draft" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ kind: "status", status: "closed" })}
                    className="br-btn bg-[#FFD9C2] px-4 py-2 text-xs"
                  >
                    <XCircle size={13} /> Close
                  </button>
                )}
                {opportunity.lifecycleStatus === "draft" && opportunity.applicationCount === 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ kind: "delete" })}
                    className="br-btn bg-kesari text-white px-4 py-2 text-xs"
                  >
                    <Trash2 size={13} /> Delete Draft
                  </button>
                )}
              </div>
            </section>

            {/* Received Applications for this Opportunity */}
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
              <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
                <h2 className="font-display text-2xl uppercase text-ink">
                  Applications ({applications.length})
                </h2>
                <Link
                  to={`/client/applications?listingId=${encodeURIComponent(opportunity.id)}`}
                  className="font-mono text-[11px] font-bold uppercase underline"
                >
                  Open in Inbox →
                </Link>
              </div>

              {applications.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-ink/35 bg-cream p-5 text-center font-ui text-xs text-ink/70">
                  No applications received for this opportunity yet.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {applications.map((app) => (
                    <article
                      key={app.id}
                      className="rounded-lg border-2 border-ink bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-xl uppercase text-ink">
                            {app.profile.displayName}
                          </h3>
                          <ClientStatusBadge status={app.status} />
                        </div>
                        <div className="flex gap-2">
                          <Link
                            to={`/client/conversations/${app.id}`}
                            className="br-btn bg-cream px-3 py-1.5 text-[10px]"
                          >
                            <MessageCircle size={12} /> Chat
                          </Link>
                          <Link
                            to={`/client/applications/${app.id}`}
                            className="br-btn br-btn-haldi px-3 py-1.5 text-[10px]"
                          >
                            Evaluate
                          </Link>
                        </div>
                      </div>
                      <p className="mt-2 line-clamp-2 font-ui text-xs text-ink/80">
                        {app.proposal}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Performance Sidebar */}
          {stats && (
            <aside className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker space-y-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                Opportunity Performance
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  ["Total Apps", stats.totalApplications],
                  ["Pending", stats.pendingCount],
                  ["Shortlisted", stats.shortlistedCount],
                  ["Changes Req.", stats.changesRequestedCount],
                  ["Accepted", stats.acceptedCount],
                  ["Active Chats", stats.conversationCount],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded-md border border-ink/25 bg-cream-2 p-2.5"
                  >
                    <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                      {label}
                    </p>
                    <p className="mt-1 font-display text-2xl text-ink">{val}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-ink/15 pt-3 font-ui text-xs text-ink/75 space-y-1">
                <p>
                  <strong>Experience:</strong> {opportunity.experienceLevel || "Not specified"}
                </p>
                <p>
                  <strong>Budget Type:</strong> {opportunity.budgetType} ({opportunity.currency})
                </p>
              </div>
            </aside>
          )}
        </div>
      ) : null}

      <ConfirmActionModal
        open={Boolean(confirmMode)}
        title={
          confirmMode?.kind === "delete"
            ? "Delete Draft Opportunity"
            : `Set Opportunity to ${confirmMode?.status?.toUpperCase() || ""}`
        }
        description={
          confirmMode?.kind === "delete"
            ? "This draft and any attached files will be permanently deleted."
            : "Update the publication visibility of this opportunity?"
        }
        confirmLabel={confirmMode?.kind === "delete" ? "Delete Draft" : "Confirm"}
        confirmTone={
          confirmMode?.kind === "delete" ||
          (confirmMode?.kind === "status" && confirmMode.status === "closed")
            ? "danger"
            : "haldi"
        }
        busy={busy}
        onCancel={() => setConfirmMode(null)}
        onConfirm={() => void executeConfirm()}
      />
    </ClientShell>
  );
};
