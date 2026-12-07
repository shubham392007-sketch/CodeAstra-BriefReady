import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BriefcaseBusiness,
  FilePlus2,
  MapPin,
  MessageCircle,
  LockKeyhole,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import type { MarketplaceApplication, MarketplaceListing } from "@/lib/api";
import {
  createMarketplaceListing,
  fetchSessionUser,
  getMyMarketplaceActivity,
  listMarketplaceListings,
  loginUser,
  registerUser,
} from "@/lib/api";

type Tab = "discover" | "posts" | "applications";
const projectTypes = ["Software development", "Design & creative", "Writing & content", "Marketing", "Data & AI", "Business & operations", "Other"];

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const MarketplacePage: React.FC = () => {
  const [tab, setTab] = useState<Tab>("discover");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [myListings, setMyListings] = useState<MarketplaceListing[]>([]);
  const [myApplications, setMyApplications] = useState<Array<MarketplaceApplication & { listing: MarketplaceListing }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [guest, setGuest] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const user = await fetchSessionUser();
      if (user.isGuest) {
        setGuest(true);
        setListings([]);
        return;
      }
      setGuest(false);
      const [found, mine] = await Promise.all([
        listMarketplaceListings(query, type),
        getMyMarketplaceActivity(),
      ]);
      setListings(found);
      setMyListings(mine.listings);
      setMyApplications(mine.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Marketplace.");
    } finally {
      setLoading(false);
    }
  }, [query, type]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault(); setAuthBusy(true); setError("");
    try {
      if (authMode === "register") await registerUser({ email: authEmail, password: authPassword, display_name: authName });
      else await loginUser({ email: authEmail, password: authPassword });
      setAuthOpen(false); setAuthName(""); setAuthEmail(""); setAuthPassword(""); setRefreshKey((v) => v + 1);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not sign in."); }
    finally { setAuthBusy(false); }
  };

  const visibleListings = useMemo(() => tab === "posts" ? myListings : listings, [tab, myListings, listings]);
  const activeApplications = myApplications.filter((item) => item.status !== "declined");

  return (
    <AppShell
      activeSection="marketplace"
      pageTitle="THE MARKETPLACE"
      pageDescription="Find your next collaboration, or share a project with the BriefReady community."
      breadcrumbLabel="Marketplace"
      primaryAction={!guest ? (
        <>
          <Link to="/app/marketplace/profile" className="br-btn br-btn-mor px-4 py-2.5"><UserRound size={15} /><span>My profile</span></Link>
          <button type="button" onClick={() => setCreateOpen(true)} className="br-btn br-btn-haldi px-4 py-2.5"><FilePlus2 size={15} /><span>Post a project</span></button>
        </>
      ) : undefined}
    >
      {guest ? (
        <section className="rounded-xl border-2 border-ink bg-cream-2 p-8 text-center shadow-card sm:p-12">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-ink bg-haldi"><BriefcaseBusiness size={26} /></span>
          <p className="mt-5 font-mono text-xs font-bold uppercase tracking-widest text-ink/60">Members only</p>
          <h2 className="mt-2 font-display text-3xl uppercase">Sign in to find your next project</h2>
          <p className="mx-auto mt-2 max-w-lg font-ui text-sm text-ink/75">Create a BriefReady account or sign in to browse projects, apply, and connect with clients.</p>
          <button type="button" onClick={() => { setAuthMode("register"); setAuthOpen(true); }} className="br-btn br-btn-haldi mt-5 px-5 py-3">Sign in / Create account</button>
        </section>
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-4 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Marketplace views">
              {([
                ["discover", "Explore projects"],
                ["posts", "My listings"],
                ["applications", `My applications${myApplications.length ? ` · ${myApplications.length}` : ""}`],
              ] as Array<[Tab, string]>).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-full border-2 border-ink px-4 py-2 font-ui text-xs font-bold uppercase transition-colors ${tab === id ? "bg-haldi text-ink shadow-sticker" : "bg-cream text-ink/70 hover:bg-white"}`}>
                  {label}
                </button>
              ))}
            </div>
            {tab !== "applications" && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative min-w-0 sm:w-64">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search skills or projects" aria-label="Search listings" className="w-full rounded-full border-2 border-ink bg-white py-2 pl-9 pr-4 font-ui text-xs text-ink placeholder:text-ink/45" />
                </label>
                <label className="relative">
                  <SlidersHorizontal size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55" />
                  <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter by project type" className="w-full appearance-none rounded-full border-2 border-ink bg-white py-2 pl-9 pr-8 font-ui text-xs font-semibold text-ink sm:w-52">
                    <option value="">All project types</option>
                    {projectTypes.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>

          {error && <div role="alert" className="mb-4 rounded-lg border-2 border-ink bg-tint-conflicting p-4 font-ui text-sm font-semibold">{error}<button type="button" onClick={() => setRefreshKey((v) => v + 1)} className="ml-3 underline">Try again</button></div>}

          {tab === "applications" ? (
            activeApplications.length ? <div className="grid gap-4 md:grid-cols-2">{activeApplications.map((item) => <ApplicationCard key={item.id} application={item} />)}</div> : <EmptyState title="No applications yet" message="When you apply to a project, your proposal and private conversation will show up here." />
          ) : loading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-64 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />)}</div>
          ) : visibleListings.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleListings.map((listing) => <ListingCard key={listing.id} listing={listing} own={tab === "posts"} />)}
            </div>
          ) : (
            <EmptyState title={tab === "posts" ? "No projects posted yet" : "No matching projects"} message={tab === "posts" ? "Post a project brief and invite the community to pitch in." : "Try another search, or check back as new projects are posted."} action={tab === "posts" ? <button type="button" onClick={() => setCreateOpen(true)} className="br-btn br-btn-haldi mt-4 px-4 py-2.5">Post a project</button> : undefined} />
          )}
        </>
      )}
      {createOpen && <CreateListingModal onClose={() => setCreateOpen(false)} onCreated={() => { setCreateOpen(false); setTab("posts"); setRefreshKey((v) => v + 1); }} />}
      {authOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4" role="dialog" aria-modal="true" aria-labelledby="marketplace-auth-title"><form onSubmit={submitAuth} className="relative w-full max-w-md rounded-xl border-2 border-ink bg-cream p-6 shadow-card"><button type="button" onClick={() => setAuthOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-full border-2 border-ink bg-cream-2 p-1.5"><X size={15} /></button><span className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-haldi"><LockKeyhole size={18} /></span><p className="mt-3 font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Marketplace account</p><h2 id="marketplace-auth-title" className="mt-1 font-display text-3xl uppercase">{authMode === "register" ? "Join BriefReady" : "Welcome back"}</h2><div className="mt-4 space-y-3">{authMode === "register" && <label className="block font-mono text-[10px] font-bold uppercase">Your name<input required value={authName} onChange={(e) => setAuthName(e.target.value)} className="mt-1.5 w-full rounded-md border-2 border-ink bg-white px-3 py-2.5 font-ui text-sm normal-case" /></label>}<label className="block font-mono text-[10px] font-bold uppercase">Email<input required type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} className="mt-1.5 w-full rounded-md border-2 border-ink bg-white px-3 py-2.5 font-ui text-sm normal-case" /></label><label className="block font-mono text-[10px] font-bold uppercase">Password<input required type="password" minLength={8} value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} className="mt-1.5 w-full rounded-md border-2 border-ink bg-white px-3 py-2.5 font-ui text-sm normal-case" /></label></div>{error && <p role="alert" className="mt-3 rounded-md border border-ink bg-tint-conflicting p-2 font-ui text-xs font-semibold">{error}</p>}<button disabled={authBusy} className="br-btn br-btn-haldi mt-4 w-full px-4 py-3">{authBusy ? "Please wait…" : authMode === "register" ? "Create account" : "Sign in"}</button><p className="mt-3 text-center font-ui text-xs">{authMode === "register" ? "Already have an account?" : "New to BriefReady?"} <button type="button" onClick={() => setAuthMode(authMode === "register" ? "login" : "register")} className="font-bold underline">{authMode === "register" ? "Sign in" : "Create an account"}</button></p></form></div>}
    </AppShell>
  );
};

const ListingCard: React.FC<{ listing: MarketplaceListing; own?: boolean }> = ({ listing, own }) => (
  <Link to={`/app/marketplace/${listing.id}`} className="group flex min-h-[270px] flex-col rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker transition-all hover:-translate-y-0.5 hover:shadow-card">
    <div className="flex items-start justify-between gap-3">
      <span className="rounded-full border-[1.5px] border-ink bg-mor px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide">{listing.projectType}</span>
      <span className={`rounded-full border-[1.5px] border-ink px-2 py-1 font-mono text-[9px] font-bold uppercase ${listing.status === "open" ? "bg-tint-confirmed" : "bg-taupe"}`}>{listing.status}</span>
    </div>
    <h2 className="mt-4 font-display text-2xl uppercase leading-tight group-hover:underline decoration-2 underline-offset-4">{listing.title}</h2>
    <p className="mt-2 line-clamp-3 font-ui text-sm leading-relaxed text-ink/75">{listing.summary}</p>
    <div className="mt-4 flex flex-wrap gap-1.5">{listing.skills.slice(0, 4).map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-cream px-2 py-1 font-mono text-[9px] font-bold uppercase">{skill}</span>)}{listing.skills.length > 4 && <span className="rounded-full border border-ink/35 px-2 py-1 font-mono text-[9px]">+{listing.skills.length - 4}</span>}</div>
    <div className="mt-auto flex items-end justify-between gap-2 border-t border-ink/15 pt-4">
      <div><p className="font-ui text-xs font-bold">{own ? `${listing.applicationCount} applications` : listing.ownerName}</p><p className="mt-1 font-mono text-[10px] uppercase text-ink/55">{listing.budget} · {listing.timeline}</p></div>
      <div className="text-right">{listing.location && <p className="mb-1 inline-flex items-center gap-1 font-mono text-[9px] uppercase text-ink/60"><MapPin size={11} />{listing.location}</p>}<p className="font-mono text-[9px] uppercase text-ink/50">{formatDate(listing.createdAt)}</p></div>
    </div>
  </Link>
);

const ApplicationCard: React.FC<{ application: MarketplaceApplication & { listing: MarketplaceListing } }> = ({ application }) => (
  <article className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker">
    <div className="flex items-center justify-between gap-2"><span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/55">Your proposal</span><StatusPill status={application.status} /></div>
    <h2 className="mt-2 font-display text-2xl uppercase">{application.listing.title}</h2>
    <p className="mt-1 font-ui text-xs font-semibold text-ink/65">{application.listing.ownerName} · {application.listing.budget}</p>
    <p className="mt-3 line-clamp-3 font-ui text-sm text-ink/75">{application.proposal}</p>
    <div className="mt-4 flex gap-2"><Link to={`/app/marketplace/${application.listing.id}`} className="br-btn br-btn-mor px-3 py-2">View listing</Link><Link to={`/app/marketplace/chat/${application.id}`} className="br-btn br-btn-haldi px-3 py-2"><MessageCircle size={14} />Open chat</Link></div>
  </article>
);

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const label = status.replace(/_/g, " ");
  return <span className={`rounded-full border-[1.5px] border-ink px-2.5 py-1 font-mono text-[9px] font-bold uppercase ${status === "accepted" ? "bg-tint-confirmed" : status === "declined" ? "bg-tint-conflicting" : status === "changes_requested" ? "bg-tint-unclear" : "bg-tint-missing"}`}>{label}</span>;
};

const EmptyState: React.FC<{ title: string; message: string; action?: React.ReactNode }> = ({ title, message, action }) => <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center"><BriefcaseBusiness size={32} className="mx-auto text-ink/55" /><h2 className="mt-3 font-display text-2xl uppercase">{title}</h2><p className="mx-auto mt-1 max-w-md font-ui text-sm text-ink/65">{message}</p>{action}</div>;

const CreateListingModal: React.FC<{ onClose: () => void; onCreated: () => void }> = ({ onClose, onCreated }) => {
  const [form, setForm] = useState({ title: "", summary: "", description: "", skills: "", projectType: projectTypes[0], budget: "", timeline: "", location: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await createMarketplaceListing({ ...form, skills: form.skills.split(",").map((item) => item.trim()).filter(Boolean), attachments: files });
      onCreated();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not post this project."); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="create-marketplace-title">
      <form onSubmit={submit} className="relative max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-xl border-2 border-ink bg-cream p-5 shadow-card sm:p-7">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-cream-2"><X size={16} /></button>
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Marketplace · Client brief</p><h2 id="create-marketplace-title" className="mt-1 font-display text-3xl uppercase">Post a project</h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Field label="Project title"><input required maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Build a booking dashboard" /></Field>
          <Field label="Project type"><select value={form.projectType} onChange={(e) => set("projectType", e.target.value)}>{projectTypes.map((item) => <option key={item}>{item}</option>)}</select></Field>
          <Field label="Budget"><input required value={form.budget} onChange={(e) => set("budget", e.target.value)} placeholder="e.g. ₹40,000–₹60,000" /></Field>
          <Field label="Timeline"><input required value={form.timeline} onChange={(e) => set("timeline", e.target.value)} placeholder="e.g. 4–6 weeks" /></Field>
          <Field label="Location (optional)"><input value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Remote, India" /></Field>
          <Field label="Skills · comma separated"><input value={form.skills} onChange={(e) => set("skills", e.target.value)} placeholder="React, Node.js, UX" /></Field>
          <div className="sm:col-span-2"><Field label="Short summary"><input required maxLength={260} value={form.summary} onChange={(e) => set("summary", e.target.value)} placeholder="A clear one-line project introduction" /></Field></div>
          <div className="sm:col-span-2"><Field label="Project requirements"><textarea required rows={5} maxLength={12000} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Goals, deliverables, must-haves, and any context that helps someone pitch." /></Field></div>
          <Field label="Attachments · up to 5 files"><input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} className="text-xs" /></Field>
          <p className="self-end pb-2 font-mono text-[9px] uppercase text-ink/55">10 MB max per file</p>
        </div>
        {error && <p role="alert" className="mt-3 rounded-md border border-ink bg-tint-conflicting p-2 font-ui text-xs font-semibold">{error}</p>}
        <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="br-btn bg-white px-4 py-2.5">Cancel</button><button disabled={busy} className="br-btn br-btn-haldi px-5 py-2.5">{busy ? "Posting…" : "Publish listing"}</button></div>
      </form>
    </div>
  );
};

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => <label className="block font-mono text-[10px] font-bold uppercase tracking-wide text-ink/65">{label}<div className="mt-1.5 [&_input]:w-full [&_input]:rounded-md [&_input]:border-[1.5px] [&_input]:border-ink [&_input]:bg-white [&_input]:px-3 [&_input]:py-2.5 [&_input]:font-ui [&_input]:text-sm [&_input]:text-ink [&_select]:w-full [&_select]:rounded-md [&_select]:border-[1.5px] [&_select]:border-ink [&_select]:bg-white [&_select]:px-3 [&_select]:py-2.5 [&_select]:font-ui [&_select]:text-sm [&_textarea]:w-full [&_textarea]:resize-y [&_textarea]:rounded-md [&_textarea]:border-[1.5px] [&_textarea]:border-ink [&_textarea]:bg-white [&_textarea]:px-3 [&_textarea]:py-2.5 [&_textarea]:font-ui [&_textarea]:text-sm">{children}</div></label>;
