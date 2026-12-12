import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BriefcaseBusiness,
  ExternalLink,
  FolderGit2,
  MapPin,
  MessageCircle,
  Send,
  Shield,
  UserRound,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import {
  getClientFreelancerDetail,
  inviteFreelancerToOpportunity,
  listClientOpportunities,
  removeShortlistedFreelancerApi,
  resolveConversationApi,
  shortlistFreelancerApi,
  type ClientOpportunity,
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

export const ClientFreelancerProfilePage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [isShortlisted, setIsShortlisted] = useState(false);
  const [existingApplications, setExistingApplications] = useState<
    Array<{
      id: string;
      listingId: string;
      listingTitle: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [invitations, setInvitations] = useState<
    Array<{
      id: string;
      listingId: string;
      listingTitle: string;
      message: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [openOpportunities, setOpenOpportunities] = useState<ClientOpportunity[]>([]);
  const [selectedListingId, setSelectedListingId] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, opps] = await Promise.all([
        getClientFreelancerDetail(id),
        listClientOpportunities({ status: "open", limit: 50 }),
      ]);
      setProfile(detail.profile);
      setIsShortlisted(detail.isShortlisted);
      setExistingApplications(detail.existingApplications);
      setInvitations(detail.invitations);
      setOpenOpportunities(opps.opportunities);
      if (opps.opportunities[0] && !selectedListingId) {
        setSelectedListingId(opps.opportunities[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load freelancer profile."
      );
    } finally {
      setLoading(false);
    }
  }, [id, selectedListingId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleShortlist = async () => {
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      if (isShortlisted) {
        await removeShortlistedFreelancerApi(profile.userId);
        setIsShortlisted(false);
      } else {
        await shortlistFreelancerApi({
          freelancerId: profile.userId,
          applicationId: existingApplications[0]?.id ?? null,
        });
        setIsShortlisted(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update shortlist.");
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedListingId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await inviteFreelancerToOpportunity(profile.userId, {
        listingId: selectedListingId,
        message: inviteMessage,
      });
      setInviteMessage("");
      setNotice("Invitation sent to freelancer.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send invitation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClientShell
      activeSection="marketplace"
      pageTitle="FREELANCER PROFILE"
      pageDescription="Review shared skills, portfolio links, BriefReady work, and collaboration options."
      breadcrumbLabel={profile?.displayName || "Freelancer Profile"}
      primaryAction={
        <Link to="/client/marketplace" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> Freelancer Marketplace
        </Link>
      }
    >
      {loading ? (
        <div className="h-72 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : error && !profile ? (
        <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-5 font-ui text-sm font-bold">
          {error}
        </div>
      ) : profile ? (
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

            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-ink bg-mor">
                    <UserRound size={24} />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-3xl uppercase text-ink">
                        {profile.displayName}
                      </h2>
                      {profile.isDemo && (
                        <span className="rounded-full border-[1.5px] border-ink bg-haldi px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                          Demo Freelancer
                        </span>
                      )}
                    </div>
                    {profile.allowClientViewProfile && profile.headline && (
                      <p className="mt-0.5 font-ui text-sm font-bold text-ink/80">
                        {profile.headline}
                      </p>
                    )}
                  </div>
                </div>

                {!profile.isDemo && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleShortlist()}
                    className={`br-btn px-4 py-2 text-xs ${
                      isShortlisted ? "br-btn-haldi" : "bg-white"
                    }`}
                  >
                    {isShortlisted ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                    <span>{isShortlisted ? "Shortlisted" : "Shortlist Freelancer"}</span>
                  </button>
                )}
              </div>

              {profile.isDemo && (
                <div className="mt-4 rounded-lg border-[1.5px] border-ink bg-haldi/30 px-3.5 py-2.5 font-ui text-xs text-ink">
                  This is an illustrative marketplace example. It is not a live opportunity or a registered freelancer.
                </div>
              )}

              {profile.allowClientViewProfile ? (
                <>
                  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-y border-ink/15 py-3 font-mono text-[10px] font-bold uppercase text-ink/70">
                    {profile.role && <span>Specialization: {profile.role}</span>}
                    {profile.experience && <span>Experience: {profile.experience}</span>}
                    {profile.availability && <span>Availability: {profile.availability}</span>}
                    {profile.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} /> {profile.location}
                      </span>
                    )}
                  </div>

                  {profile.bio && (
                    <div className="mt-5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                        Professional Summary
                      </p>
                      <p className="mt-2 whitespace-pre-wrap font-ui text-sm leading-7 text-ink/85">
                        {profile.bio}
                      </p>
                    </div>
                  )}

                  {profile.skills.length > 0 && (
                    <div className="mt-5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                        Skills
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {profile.skills.map((skill) => (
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

                  {(isSafeHttpUrl(profile.linkedinUrl) ||
                    isSafeHttpUrl(profile.githubUrl) ||
                    isSafeHttpUrl(profile.instagramUrl) ||
                    profile.portfolioLinks.some((l) => isSafeHttpUrl(l.url))) && (
                    <div className="mt-5 border-t border-ink/15 pt-4">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                        External Links &amp; Portfolio
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2.5">
                        {isSafeHttpUrl(profile.linkedinUrl) && (
                          <a
                            href={profile.linkedinUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="br-btn bg-white px-3 py-1.5 text-xs"
                          >
                            <ExternalLink size={12} /> LinkedIn
                          </a>
                        )}
                        {isSafeHttpUrl(profile.githubUrl) && (
                          <a
                            href={profile.githubUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="br-btn bg-white px-3 py-1.5 text-xs"
                          >
                            <ExternalLink size={12} /> GitHub
                          </a>
                        )}
                        {isSafeHttpUrl(profile.instagramUrl) && (
                          <a
                            href={profile.instagramUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="br-btn bg-white px-3 py-1.5 text-xs"
                          >
                            <ExternalLink size={12} /> Instagram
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
                              className="br-btn bg-cream px-3 py-1.5 text-xs"
                            >
                              <ExternalLink size={12} /> {l.label || "Portfolio"}
                            </a>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-5 rounded-lg border border-ink/25 bg-cream p-4 flex items-start gap-3">
                  <Shield size={18} className="shrink-0 mt-0.5 text-ink/70" />
                  <p className="font-ui text-xs leading-relaxed text-ink/75">
                    This applicant has not enabled full profile sharing. Only their submitted application and any separately shared BriefReady projects are visible.
                  </p>
                </div>
              )}

              {profile.showBriefReadyProjects && (
                <div className="mt-6 border-t border-ink/15 pt-5">
                  <div className="flex items-center gap-2">
                    <FolderGit2 size={15} />
                    <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                      Shared BriefReady Portfolio ({profile.briefReadyProjects.length})
                    </p>
                  </div>
                  {profile.briefReadyProjects.length === 0 ? (
                    <p className="mt-2 font-ui text-xs text-ink/65">
                      No BriefReady projects created yet.
                    </p>
                  ) : (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {profile.briefReadyProjects.map((proj) => (
                        <div
                          key={proj.id}
                          className="rounded-lg border-[1.5px] border-ink bg-white p-3.5"
                        >
                          <p className="font-display text-lg uppercase text-ink">
                            {proj.name}
                          </p>
                          {proj.category && (
                            <p className="font-mono text-[10px] uppercase text-ink/60">
                              {proj.category}
                            </p>
                          )}
                          {proj.description && (
                            <p className="mt-1.5 line-clamp-3 font-ui text-xs text-ink/75">
                              {proj.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Sidebar: Authorized Contact / Invite */}
          <aside className="space-y-5">
            <section className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                Contact &amp; Collaboration
              </p>

              {profile.isDemo ? (
                <p className="mt-3 font-ui text-xs leading-relaxed text-ink/75">
                  This is a demo freelancer profile. You can explore its details, but invitations, shortlisting, and direct messages are available only for live freelancer accounts.
                </p>
              ) : existingApplications.length > 0 ? (
                <div className="mt-3 space-y-3">
                  <p className="font-ui text-xs text-ink/80">
                    This freelancer has applied to your opportunity, unlocking direct private conversation:
                  </p>
                  {existingApplications.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-lg border-[1.5px] border-ink bg-white p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-ui text-xs font-bold truncate">
                          {app.listingTitle}
                        </span>
                        <ClientStatusBadge status={app.status} />
                      </div>
                      <div className="flex gap-2">
                        <Link
                          to={`/client/conversations/${app.id}`}
                          className="br-btn br-btn-haldi flex-1 justify-center px-3 py-1.5 text-[11px]"
                        >
                          <MessageCircle size={12} /> Open Chat
                        </Link>
                        <Link
                          to={`/client/applications/${app.id}`}
                          className="br-btn bg-cream px-3 py-1.5 text-[11px]"
                        >
                          Review
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-2 space-y-2.5">
                  <p className="font-ui text-xs leading-relaxed text-ink/75">
                    Start a direct inquiry with {profile.displayName} or invite them to an open opportunity below.
                  </p>
                  {!profile.isDemo && profile.allowClientViewProfile && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await resolveConversationApi({
                            contextType: "direct_inquiry",
                            freelancerId: profile.userId,
                          });
                          navigate(`/client/conversations/${encodeURIComponent(res.conversationId)}`);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not start conversation.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="br-btn br-btn-haldi w-full justify-center px-4 py-2 text-xs"
                    >
                      <MessageCircle size={14} /> Send Direct Inquiry
                    </button>
                  )}
                </div>
              )}

              {!profile.isDemo && profile.allowClientViewProfile && (
                <div className="mt-4 border-t border-ink/15 pt-4">
                  {openOpportunities.length === 0 ? (
                    <div className="space-y-2">
                      <p className="font-ui text-xs text-ink/70">
                        You have no open opportunities right now. Create one to invite {profile.displayName}.
                      </p>
                      <Link
                        to={`/client/opportunities/new?inviteFreelancerId=${encodeURIComponent(profile.userId)}`}
                        className="br-btn br-btn-haldi w-full justify-center px-4 py-2.5 text-xs"
                      >
                        <BriefcaseBusiness size={14} /> Create Opportunity &amp; Invite
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={handleInvite} className="space-y-3">
                      <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                        Invite to Opportunity
                        <select
                          value={selectedListingId}
                          onChange={(e) => setSelectedListingId(e.target.value)}
                          className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-2.5 py-2 font-ui text-xs text-ink"
                        >
                          {openOpportunities.map((opp) => (
                            <option key={opp.id} value={opp.id}>
                              {opp.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                        Invitation Note (Optional)
                        <textarea
                          rows={3}
                          maxLength={1500}
                          value={inviteMessage}
                          onChange={(e) => setInviteMessage(e.target.value)}
                          placeholder="Share why their background fits your project..."
                          className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-2.5 py-2 font-ui text-xs text-ink"
                        />
                      </label>

                      <button
                        type="submit"
                        disabled={busy || !selectedListingId}
                        className="br-btn br-btn-haldi w-full justify-center px-4 py-2.5 text-xs disabled:opacity-50"
                      >
                        <Send size={13} />
                        <span>{busy ? "Sending..." : "Invite to Apply"}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              {invitations.length > 0 && (
                <div className="mt-4 border-t border-ink/15 pt-3">
                  <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                    Sent Invitations
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {invitations.map((inv) => (
                      <li
                        key={inv.id}
                        className="flex items-center justify-between gap-2 font-ui text-xs"
                      >
                        <span className="truncate">{inv.listingTitle}</span>
                        <ClientStatusBadge status={inv.status} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </aside>
        </div>
      ) : null}
    </ClientShell>
  );
};
