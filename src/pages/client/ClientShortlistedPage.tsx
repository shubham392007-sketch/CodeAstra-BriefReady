import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BookmarkCheck,
  MessageCircle,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import {
  listClientShortlisted,
  removeShortlistedFreelancerApi,
  resolveConversationApi,
  type MarketplaceProfile,
} from "@/lib/api";

interface ShortlistedEntry {
  id: string;
  freelancerId: string;
  listingId: string | null;
  listingTitle: string | null;
  applicationId: string | null;
  applicationStatus: string | null;
  note: string;
  createdAt: string;
  profile: MarketplaceProfile;
}

export const ClientShortlistedPage: React.FC = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<ShortlistedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listClientShortlisted();
      setItems(res.shortlisted);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load shortlisted freelancers."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRemove = async (freelancerId: string) => {
    setBusyId(freelancerId);
    setError(null);
    try {
      await removeShortlistedFreelancerApi(freelancerId);
      setItems((prev) => prev.filter((item) => item.freelancerId !== freelancerId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not remove from shortlist."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ClientShell
      activeSection="shortlisted"
      pageTitle="SHORTLISTED FREELANCERS"
      pageDescription="Keep track of promising freelancers you want to evaluate, invite, or hire."
      breadcrumbLabel="Shortlisted"
      primaryAction={
        <Link to="/client/marketplace" className="br-btn br-btn-mor px-4 py-2.5">
          <Users size={15} />
          <span>Browse Freelancers</span>
        </Link>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <BookmarkCheck size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">
            No shortlisted freelancers yet
          </h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            Shortlist candidates from the Freelancer Marketplace or from incoming Applications.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link to="/client/marketplace" className="br-btn br-btn-haldi px-4 py-2 text-xs">
              Explore Talent
            </Link>
            <Link to="/client/applications" className="br-btn br-btn-mor px-4 py-2 text-xs">
              Review Applications
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-haldi">
                    <UserRound size={18} />
                  </span>
                  <div>
                    <Link
                      to={`/client/freelancers/${item.freelancerId}`}
                      className="font-display text-2xl uppercase text-ink hover:underline"
                    >
                      {item.profile.displayName}
                    </Link>
                    {item.profile.allowClientViewProfile && item.profile.role && (
                      <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                        {item.profile.role}
                      </p>
                    )}
                  </div>
                </div>
                {item.applicationStatus && (
                  <ClientStatusBadge status={item.applicationStatus} />
                )}
              </div>

              {item.profile.allowClientViewProfile && item.profile.headline && (
                <p className="mt-3 font-ui text-xs font-bold text-ink">
                  {item.profile.headline}
                </p>
              )}

              {item.listingTitle && (
                <p className="mt-1 font-mono text-[10px] uppercase text-ink/65">
                  Opportunity: {item.listingTitle}
                </p>
              )}

              {item.profile.allowClientViewProfile && item.profile.skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {item.profile.skills.slice(0, 5).map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-ink/35 bg-cream px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-4">
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/client/freelancers/${item.freelancerId}`}
                    className="br-btn br-btn-mor px-3 py-1.5 text-xs"
                  >
                    View Profile
                  </Link>
                  {item.applicationId ? (
                    <Link
                      to={`/client/conversations/${item.applicationId}`}
                      className="br-btn br-btn-haldi px-3 py-1.5 text-xs"
                    >
                      <MessageCircle size={13} /> Message
                    </Link>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.freelancerId}
                        onClick={async () => {
                          setBusyId(item.freelancerId);
                          try {
                            const res = await resolveConversationApi({
                              contextType: "direct_inquiry",
                              freelancerId: item.freelancerId,
                            });
                            navigate(`/client/conversations/${encodeURIComponent(res.conversationId)}`);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not open conversation.");
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="br-btn br-btn-haldi px-3 py-1.5 text-xs"
                      >
                        <MessageCircle size={13} /> Message
                      </button>
                      <Link
                        to={`/client/freelancers/${item.freelancerId}?invite=1`}
                        className="br-btn bg-white px-3 py-1.5 text-xs"
                      >
                        Invite
                      </Link>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busyId === item.freelancerId}
                  onClick={() => void handleRemove(item.freelancerId)}
                  aria-label={`Remove ${item.profile.displayName} from shortlist`}
                  className="br-btn bg-white px-2.5 py-1.5 text-xs text-ink/80 hover:bg-[#FFD9C2]"
                >
                  <Trash2 size={13} /> Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </ClientShell>
  );
};
