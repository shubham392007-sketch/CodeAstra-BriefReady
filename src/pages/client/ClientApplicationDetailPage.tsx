import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  FolderKanban,
  MessageCircle,
  Shield,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import {
  getClientApplicationDetail,
  reviewClientApplication,
  type ClientApplicationItem,
  type ClientOpportunity,
  type ClientProject,
  type MarketplaceMessage,
  type MarketplaceProfile,
} from "@/lib/api";

function isSafeHttpUrl(raw: string): boolean {
  if (!raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const ClientApplicationDetailPage: React.FC = () => {
  const { id = "" } = useParams();
  const [application, setApplication] = useState<ClientApplicationItem | null>(null);
  const [listing, setListing] = useState<ClientOpportunity | null>(null);
  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [matchedSkills, setMatchedSkills] = useState<string[]>([]);
  const [messages, setMessages] = useState<MarketplaceMessage[]>([]);
  const [linkedProject, setLinkedProject] = useState<ClientProject | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<{
    action: "accepted" | "declined" | "changes_requested";
    feedback: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getClientApplicationDetail(id);
      setApplication(res.application);
      setListing(res.listing);
      setProfile(res.profile);
      setMatchedSkills(res.matchedSkills);
      setMessages(res.messages);
      setLinkedProject(res.linkedProject);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load application.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleShortlist = async () => {
    if (!application) return;
    setBusy(true);
    setError(null);
    try {
      const res = await reviewClientApplication(application.id, {
        isShortlisted: !application.isShortlisted,
      });
      setApplication(res.application);
      setNotice(
        res.application.isShortlisted
          ? "Added freelancer to your shortlist."
          : "Removed freelancer from your shortlist."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update shortlist.");
    } finally {
      setBusy(false);
    }
  };

  const executeDecision = async () => {
    if (!application || !confirmMode) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await reviewClientApplication(application.id, {
        status: confirmMode.action,
        feedback: confirmMode.feedback,
      });
      setApplication(res.application);
      if (res.project) setLinkedProject(res.project);
      setConfirmMode(null);
      setNotice(
        confirmMode.action === "accepted"
          ? "Application accepted and project created."
          : confirmMode.action === "declined"
            ? "Application declined."
            : "Change request sent to the freelancer."
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update application.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClientShell
      activeSection="applications"
      pageTitle="APPLICATION EVALUATION"
      pageDescription="Review proposal details, skill match, permitted freelancer profile, timeline, and conversation history."
      breadcrumbLabel={profile?.displayName || "Application"}
      primaryAction={
        <Link to="/client/applications" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> Applications Inbox
        </Link>
      }
    >
      {loading ? (
        <div className="h-80 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : error && !application ? (
        <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-5 font-ui text-sm font-bold">
          {error}
        </div>
      ) : application && listing && profile ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            {error && (
              <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-bold">
                {notice}
              </div>
            )}

            {/* Proposal & Suggested Changes */}
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-3xl uppercase text-ink">
                      {profile.displayName}
                    </h2>
                    <ClientStatusBadge status={application.status} />
                  </div>
                  <p className="mt-1 font-mono text-[10px] uppercase text-ink/65">
                    For:{" "}
                    <Link
                      to={`/client/opportunities/${listing.id}`}
                      className="underline font-bold"
                    >
                      {listing.title}
                    </Link>{" "}
                    · Submitted {new Date(application.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {application.status !== "declined" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggleShortlist()}
                      className={`br-btn px-3.5 py-2 text-xs ${
                        application.isShortlisted ? "br-btn-haldi" : "bg-white"
                      }`}
                    >
                      {application.isShortlisted ? (
                        <BookmarkCheck size={14} />
                      ) : (
                        <Bookmark size={14} />
                      )}
                      <span>
                        {application.isShortlisted ? "Shortlisted" : "Shortlist"}
                      </span>
                    </button>
                  )}
                  <Link
                    to={`/client/conversations/${application.id}`}
                    className="br-btn br-btn-mor px-3.5 py-2 text-xs"
                  >
                    <MessageCircle size={14} /> Open Conversation
                  </Link>
                </div>
              </div>

              <div className="mt-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                  Submitted Proposal
                </p>
                <div className="mt-2 whitespace-pre-wrap rounded-lg border-[1.5px] border-ink bg-white p-4 font-ui text-sm leading-7 text-ink/90">
                  {application.proposal}
                </div>
              </div>

              {application.proposedChanges && (
                <div className="mt-4">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                    Freelancer Suggested Changes / Questions
                  </p>
                  <div className="mt-2 whitespace-pre-wrap rounded-lg border-[1.5px] border-ink bg-cream p-4 font-ui text-xs leading-relaxed text-ink/85">
                    {application.proposedChanges}
                  </div>
                </div>
              )}

              {application.clientFeedback && (
                <div className="mt-4">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                    Your Review Note
                  </p>
                  <p className="mt-1.5 rounded-lg border border-ink/25 bg-[#FFE7B3]/50 p-3 font-ui text-xs text-ink">
                    {application.clientFeedback}
                  </p>
                </div>
              )}

              {/* Decision Controls */}
              {application.status !== "accepted" && application.status !== "declined" ? (
                <div className="mt-6 flex flex-wrap gap-2.5 border-t border-ink/15 pt-4">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmMode({ action: "changes_requested", feedback: "" })
                    }
                    className="br-btn bg-[#FFE7B3] px-4 py-2 text-xs"
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ action: "accepted", feedback: "" })}
                    className="br-btn br-btn-neem px-4 py-2 text-xs"
                  >
                    <CheckCircle2 size={14} /> Accept Application
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmMode({ action: "declined", feedback: "" })}
                    className="br-btn bg-[#FFD9C2] px-4 py-2 text-xs"
                  >
                    Decline
                  </button>
                </div>
              ) : linkedProject ? (
                <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#D7F7E3] p-4">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      Linked Client Project
                    </p>
                    <p className="font-display text-xl uppercase text-ink">
                      {linkedProject.title}
                    </p>
                  </div>
                  <Link
                    to={`/client/projects/${linkedProject.id}`}
                    className="br-btn br-btn-haldi px-4 py-2 text-xs"
                  >
                    <FolderKanban size={14} /> Manage Project
                  </Link>
                </div>
              ) : null}
            </section>

            {/* Permitted Freelancer Profile */}
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
              <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-3">
                <h3 className="font-display text-2xl uppercase text-ink">
                  Applicant Profile &amp; Portfolio
                </h3>
                <Link
                  to={`/client/freelancers/${profile.userId}`}
                  className="font-mono text-[11px] font-bold uppercase underline"
                >
                  Full Profile →
                </Link>
              </div>

              {profile.allowClientViewProfile ? (
                <div className="mt-4 space-y-4">
                  {profile.headline && (
                    <p className="font-ui text-sm font-bold text-ink">{profile.headline}</p>
                  )}
                  <div className="flex flex-wrap gap-x-5 gap-y-1 font-ui text-xs text-ink/75">
                    {profile.role && (
                      <span>
                        <strong>Specialization:</strong> {profile.role}
                      </span>
                    )}
                    {profile.experience && (
                      <span>
                        <strong>Experience:</strong> {profile.experience}
                      </span>
                    )}
                    {profile.availability && (
                      <span>
                        <strong>Availability:</strong> {profile.availability}
                      </span>
                    )}
                    {profile.location && (
                      <span>
                        <strong>Location:</strong> {profile.location}
                      </span>
                    )}
                  </div>
                  {profile.bio && (
                    <p className="whitespace-pre-wrap font-ui text-xs leading-relaxed text-ink/80">
                      {profile.bio}
                    </p>
                  )}

                  {matchedSkills.length > 0 && (
                    <div>
                      <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                        Matched Opportunity Skills
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {matchedSkills.map((s) => (
                          <span
                            key={s}
                            className="rounded-full border border-ink bg-[#D7F7E3] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {profile.skills.length > 0 && (
                    <div>
                      <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                        All Shared Skills
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {profile.skills.map((s) => (
                          <span
                            key={s}
                            className="rounded-full border border-ink/35 bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3 pt-1">
                    {isSafeHttpUrl(profile.linkedinUrl) && (
                      <a
                        href={profile.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-ui text-xs font-bold underline"
                      >
                        <ExternalLink size={12} /> LinkedIn
                      </a>
                    )}
                    {isSafeHttpUrl(profile.githubUrl) && (
                      <a
                        href={profile.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-ui text-xs font-bold underline"
                      >
                        <ExternalLink size={12} /> GitHub
                      </a>
                    )}
                    {profile.portfolioLinks
                      .filter((l) => isSafeHttpUrl(l.url))
                      .map((l) => (
                        <a
                          key={l.url}
                          href={l.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-ui text-xs font-bold underline"
                        >
                          <ExternalLink size={12} /> {l.label || "Portfolio"}
                        </a>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-ink/20 bg-cream p-4">
                  <Shield size={16} className="shrink-0 mt-0.5 text-ink/65" />
                  <p className="font-ui text-xs text-ink/75">
                    This applicant has not enabled profile sharing. Their enhanced profile details remain private.
                  </p>
                </div>
              )}

              {profile.showBriefReadyProjects && profile.briefReadyProjects.length > 0 && (
                <div className="mt-5 border-t border-ink/15 pt-4">
                  <div className="flex items-center gap-1.5">
                    <FolderGit2 size={14} />
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      Shared BriefReady Projects
                    </p>
                  </div>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    {profile.briefReadyProjects.map((proj) => (
                      <div
                        key={proj.id}
                        className="rounded-lg border border-ink/30 bg-white p-3"
                      >
                        <p className="font-ui text-xs font-bold">{proj.name}</p>
                        {proj.category && (
                          <p className="font-mono text-[9px] uppercase text-ink/60">
                            {proj.category}
                          </p>
                        )}
                        {proj.description && (
                          <p className="mt-1 line-clamp-2 font-ui text-[11px] text-ink/75">
                            {proj.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Sidebar: Timeline & Conversation Snapshot */}
          <aside className="space-y-5">
            <section className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                Application Timeline
              </p>
              {application.statusHistory.length === 0 ? (
                <p className="mt-3 font-ui text-xs text-ink/70">
                  Submitted on {new Date(application.createdAt).toLocaleString()}
                </p>
              ) : (
                <ol className="mt-3 space-y-2.5">
                  {application.statusHistory.map((entry, idx) => (
                    <li
                      key={`${entry.changedAt}-${idx}`}
                      className="rounded-md border border-ink/20 bg-white p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <ClientStatusBadge status={entry.status} />
                        <span className="font-mono text-[9px] text-ink/55">
                          {new Date(entry.changedAt).toLocaleDateString()}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-1.5 font-ui text-[11px] text-ink/80">
                          {entry.note}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                  Recent Messages ({messages.length})
                </p>
                <Link
                  to={`/client/conversations/${application.id}`}
                  className="font-mono text-[10px] font-bold uppercase underline"
                >
                  Reply →
                </Link>
              </div>
              {messages.length === 0 ? (
                <p className="mt-3 font-ui text-xs text-ink/65">
                  No messages exchanged yet.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {messages.slice(-4).map((m) => (
                    <div
                      key={m.id}
                      className="rounded-md border border-ink/20 bg-white p-2.5"
                    >
                      <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                        {m.senderName}
                      </p>
                      <p className="mt-0.5 font-ui text-xs text-ink/85">{m.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      ) : null}

      <ConfirmActionModal
        open={Boolean(confirmMode)}
        title={
          confirmMode?.action === "accepted"
            ? "Accept Application"
            : confirmMode?.action === "declined"
              ? "Decline Application"
              : "Request Proposal Changes"
        }
        description={
          confirmMode?.action === "accepted"
            ? "Accepting this application marks the freelancer as selected and creates a linked project in My Projects."
            : confirmMode?.action === "declined"
              ? "Declining is final. You will not be able to accept or shortlist this application afterward."
              : "Send feedback asking the freelancer to adjust and resubmit their proposal."
        }
        confirmLabel={
          confirmMode?.action === "accepted"
            ? "Accept & Create Project"
            : confirmMode?.action === "declined"
              ? "Decline Application"
              : "Send Request"
        }
        confirmTone={
          confirmMode?.action === "accepted"
            ? "neem"
            : confirmMode?.action === "declined"
              ? "danger"
              : "haldi"
        }
        busy={busy}
        onCancel={() => setConfirmMode(null)}
        onConfirm={() => void executeDecision()}
      >
        {(confirmMode?.action === "changes_requested" ||
          confirmMode?.action === "declined") && (
          <textarea
            rows={3}
            value={confirmMode.feedback}
            onChange={(e) =>
              setConfirmMode((prev) =>
                prev ? { ...prev, feedback: e.target.value } : null
              )
            }
            placeholder="Write clear feedback for the applicant..."
            className="w-full rounded-md border-[1.5px] border-ink bg-white p-2.5 font-ui text-xs"
          />
        )}
      </ConfirmActionModal>
    </ClientShell>
  );
};
