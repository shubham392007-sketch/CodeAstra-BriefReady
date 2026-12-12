import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  BriefcaseBusiness,
  ExternalLink,
  FolderGit2,
  MapPin,
  MessageCircle,
  Search,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import {
  listClientFreelancers,
  removeShortlistedFreelancerApi,
  resolveConversationApi,
  shortlistFreelancerApi,
  type DiscoverableFreelancer,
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

export const ClientFreelancerMarketplacePage: React.FC = () => {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [skill, setSkill] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [experience, setExperience] = useState("");
  const [availability, setAvailability] = useState("");
  const [location, setLocation] = useState("");
  const [hasSharedProjects, setHasSharedProjects] = useState(false);
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);

  const [freelancers, setFreelancers] = useState<DiscoverableFreelancer[]>([]);
  const [total, setTotal] = useState(0);
  const [liveCount, setLiveCount] = useState(0);
  const [demoCount, setDemoCount] = useState(0);
  const [includeExamples, setIncludeExamples] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [filterOptions, setFilterOptions] = useState<{
    specializations: string[];
    skills: string[];
    availabilities: string[];
    locations: string[];
  }>({
    specializations: [],
    skills: [],
    availabilities: [],
    locations: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listClientFreelancers({
        q,
        skill,
        specialization,
        experience,
        availability,
        location,
        hasSharedProjects,
        includeExamples,
        sort,
        page,
        limit: 12,
      });
      setFreelancers(res.freelancers);
      setTotal(res.total);
      setLiveCount(res.liveCount ?? 0);
      setDemoCount(res.demoCount ?? 0);
      setTotalPages(res.totalPages);
      setFilterOptions(res.filterOptions);
    } catch (err) {
      setFreelancers([]);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load freelancer discovery marketplace."
      );
    } finally {
      setLoading(false);
    }
  }, [
    availability,
    experience,
    hasSharedProjects,
    includeExamples,
    location,
    page,
    q,
    skill,
    sort,
    specialization,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleShortlist = async (item: DiscoverableFreelancer) => {
    setBusyId(item.userId);
    setError(null);
    try {
      if (item.isShortlisted) {
        await removeShortlistedFreelancerApi(item.userId);
      } else {
        await shortlistFreelancerApi({
          freelancerId: item.userId,
          applicationId: item.existingApplicationId,
        });
      }
      setFreelancers((prev) =>
        prev.map((f) =>
          f.userId === item.userId ? { ...f, isShortlisted: !item.isShortlisted } : f
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update shortlist.");
    } finally {
      setBusyId(null);
    }
  };

  const resetFilters = () => {
    setQ("");
    setSkill("");
    setSpecialization("");
    setExperience("");
    setAvailability("");
    setLocation("");
    setHasSharedProjects(false);
    setSort("recent");
    setPage(1);
  };

  return (
    <ClientShell
      activeSection="marketplace"
      pageTitle="FREELANCER MARKETPLACE"
      pageDescription="Discover freelancers who have opted in to share their profiles, skills, portfolios, and BriefReady work."
      breadcrumbLabel="Freelancer Marketplace"
      primaryAction={
        <div className="flex gap-2">
          <Link to="/client/shortlisted" className="br-btn bg-white px-4 py-2.5">
            <BookmarkCheck size={15} />
            <span>Shortlisted</span>
          </Link>
          <Link to="/client/opportunities/new" className="br-btn br-btn-haldi px-4 py-2.5">
            <BriefcaseBusiness size={15} />
            <span>Post Opportunity</span>
          </Link>
        </div>
      }
    >
      {/* Search & Filters */}
      <section className="mb-6 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker space-y-3">
        <div className="grid gap-3 md:grid-cols-12">
          <label className="relative md:col-span-4">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50"
            />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, headline, bio..."
              aria-label="Search freelancers by name or headline"
              className="w-full rounded-md border-[1.5px] border-ink bg-white py-2 pl-9 pr-3 font-ui text-xs text-ink"
            />
          </label>

          <label className="relative md:col-span-3">
            <SlidersHorizontal
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50"
            />
            <input
              list="freelancer-skill-options"
              value={skill}
              onChange={(e) => {
                setSkill(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by skill..."
              aria-label="Search by skill"
              className="w-full rounded-md border-[1.5px] border-ink bg-white py-2 pl-9 pr-3 font-ui text-xs text-ink"
            />
            <datalist id="freelancer-skill-options">
              {filterOptions.skills.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>

          <select
            value={specialization}
            onChange={(e) => {
              setSpecialization(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by specialization"
            className="md:col-span-3 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="">All specializations</option>
            {filterOptions.specializations.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort freelancers"
            className="md:col-span-2 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="recent">Recently updated</option>
            <option value="name">Name (A–Z)</option>
            <option value="skills">Most skills listed</option>
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          <input
            value={experience}
            onChange={(e) => {
              setExperience(e.target.value);
              setPage(1);
            }}
            placeholder="Experience (e.g. 4 years)"
            aria-label="Filter by experience"
            className="rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs text-ink"
          />

          <select
            value={availability}
            onChange={(e) => {
              setAvailability(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by availability"
            className="rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="">Any availability</option>
            {filterOptions.availabilities.map((av) => (
              <option key={av} value={av}>
                {av}
              </option>
            ))}
          </select>

          <select
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by location"
            className="rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
          >
            <option value="">Any location</option>
            {filterOptions.locations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={hasSharedProjects}
              onChange={(e) => {
                setHasSharedProjects(e.target.checked);
                setPage(1);
              }}
              className="h-3.5 w-3.5 accent-[#8FCDEE]"
            />
            <span>Has BriefReady work</span>
          </label>

          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              {total} freelancer{total === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-mono text-[10px] font-bold uppercase underline"
            >
              Reset filters
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold"
        >
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="underline">
            Retry
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border-[1.5px] border-ink/25 bg-cream px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] font-bold uppercase text-ink/75">
            <span>Available freelancers: {liveCount}</span>
            {demoCount > 0 && <span>· Example freelancer profiles: {demoCount}</span>}
          </div>
          {liveCount === 0 && (
            <div className="flex flex-wrap items-center gap-2 font-ui text-xs text-ink/75">
              <span>No live freelancer profiles yet — showing sample profiles.</span>
              <Link to="/client/opportunities/new" className="font-bold underline">Create an opportunity</Link>
              <Link to="/client/opportunities" className="font-bold underline">Manage opportunities</Link>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-72 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2"
            />
          ))}
        </div>
      ) : freelancers.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <Users size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">
            {liveCount === 0 && !q && !skill && !specialization && !experience && !availability && !location
              ? "No live freelancer profiles yet."
              : "No matching public freelancer profiles"}
          </h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            {liveCount === 0 && !q && !skill && !specialization && !experience && !availability && !location
              ? "Explore example freelancer profiles while the BriefReady community grows, or publish an opportunity to attract applicants."
              : "Try broadening your filters or publish an opportunity to invite applications."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeExamples(true)}
              className="br-btn br-btn-haldi px-4 py-2 text-xs"
            >
              Explore sample profiles
            </button>
            <button
              type="button"
              onClick={resetFilters}
              className="br-btn bg-white px-4 py-2 text-xs"
            >
              Clear Filters
            </button>
            <Link
              to="/client/opportunities/new"
              className="br-btn bg-white px-4 py-2 text-xs"
            >
              Create Opportunity
            </Link>
            <Link
              to="/client/opportunities"
              className="br-btn bg-white px-4 py-2 text-xs"
            >
              Manage Opportunities
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {freelancers.map((freelancer) => {
              const safePortfolioCount = freelancer.portfolioLinks.filter((l) =>
                isSafeHttpUrl(l.url)
              ).length;
              return (
                <article
                  key={freelancer.userId}
                  className="flex flex-col rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-mor">
                        <UserRound size={19} />
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/client/freelancers/${freelancer.userId}`}
                          className="block truncate font-display text-2xl uppercase text-ink hover:underline"
                        >
                          {freelancer.displayName}
                        </Link>
                        {freelancer.role && (
                          <p className="truncate font-mono text-[10px] font-bold uppercase text-ink/65">
                            {freelancer.role}
                          </p>
                        )}
                        {freelancer.isDemo && (
                          <span className="mt-1 inline-block rounded-full border border-ink bg-haldi px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                            Demo Freelancer
                          </span>
                        )}
                      </div>
                    </div>

                    {!freelancer.isDemo && (
                      <button
                        type="button"
                        disabled={busyId === freelancer.userId}
                        onClick={() => void toggleShortlist(freelancer)}
                        aria-label={
                          freelancer.isShortlisted
                            ? `Remove ${freelancer.displayName} from shortlist`
                            : `Shortlist ${freelancer.displayName}`
                        }
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-ink transition-colors ${
                          freelancer.isShortlisted
                            ? "bg-haldi text-ink"
                            : "bg-white text-ink/70 hover:bg-haldi/40"
                        }`}
                      >
                        {freelancer.isShortlisted ? (
                          <BookmarkCheck size={16} />
                        ) : (
                          <Bookmark size={16} />
                        )}
                      </button>
                    )}
                  </div>

                  {freelancer.headline && (
                    <p className="mt-3 font-ui text-sm font-bold text-ink">
                      {freelancer.headline}
                    </p>
                  )}

                  {freelancer.bio && (
                    <p className="mt-2 line-clamp-3 font-ui text-xs leading-relaxed text-ink/75">
                      {freelancer.bio}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-ink/65">
                    {freelancer.experience && <span>Exp: {freelancer.experience}</span>}
                    {freelancer.availability && <span>{freelancer.availability}</span>}
                    {freelancer.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={10} />
                        {freelancer.location}
                      </span>
                    )}
                  </div>

                  {freelancer.skills.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {freelancer.skills.slice(0, 5).map((s) => (
                        <span
                          key={s}
                          className="rounded-full border border-ink/35 bg-cream px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
                        >
                          {s}
                        </span>
                      ))}
                      {freelancer.skills.length > 5 && (
                        <span className="rounded-full border border-ink/35 px-2 py-0.5 font-mono text-[9px]">
                          +{freelancer.skills.length - 5}
                        </span>
                      )}
                    </div>
                  )}

                  {(isSafeHttpUrl(freelancer.githubUrl) ||
                    isSafeHttpUrl(freelancer.linkedinUrl) ||
                    safePortfolioCount > 0 ||
                    (freelancer.showBriefReadyProjects &&
                      freelancer.briefReadyProjects.length > 0)) && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-ink/10 pt-2.5 font-ui text-[11px] font-semibold">
                      {isSafeHttpUrl(freelancer.githubUrl) && (
                        <a
                          href={freelancer.githubUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          <ExternalLink size={11} /> GitHub
                        </a>
                      )}
                      {isSafeHttpUrl(freelancer.linkedinUrl) && (
                        <a
                          href={freelancer.linkedinUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          <ExternalLink size={11} /> LinkedIn
                        </a>
                      )}
                      {safePortfolioCount > 0 && (
                        <span className="font-mono text-[10px] text-ink/70">
                          {safePortfolioCount} portfolio link{safePortfolioCount === 1 ? "" : "s"}
                        </span>
                      )}
                      {freelancer.showBriefReadyProjects &&
                        freelancer.briefReadyProjects.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink/75">
                            <FolderGit2 size={11} />
                            {freelancer.briefReadyProjects.length} BriefReady project
                            {freelancer.briefReadyProjects.length === 1 ? "" : "s"}
                          </span>
                        )}
                    </div>
                  )}

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-ink/15 pt-4">
                    <Link
                      to={`/client/freelancers/${freelancer.userId}`}
                      className="br-btn br-btn-mor flex-1 justify-center px-3 py-2 text-xs"
                    >
                      {freelancer.isDemo ? "View Example Profile" : "View Profile"}
                    </Link>
                    {!freelancer.isDemo && (freelancer.existingApplicationId ? (
                      <Link
                        to={`/client/conversations/${freelancer.existingApplicationId}`}
                        className="br-btn br-btn-haldi px-3 py-2 text-xs"
                      >
                        <MessageCircle size={13} /> Message
                      </Link>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await resolveConversationApi({
                                contextType: "direct_inquiry",
                                freelancerId: freelancer.userId,
                              });
                              navigate(`/client/conversations/${encodeURIComponent(res.conversationId)}`);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Could not open conversation.");
                            }
                          }}
                          className="br-btn br-btn-haldi px-3 py-2 text-xs"
                        >
                          <MessageCircle size={13} /> Message
                        </button>
                        <Link
                          to={`/client/freelancers/${freelancer.userId}?invite=1`}
                          className="br-btn bg-white px-3 py-2 text-xs"
                        >
                          Invite
                        </Link>
                      </>
                    ))}
                  </div>
                </article>
              );
            })}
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
    </ClientShell>
  );
};
