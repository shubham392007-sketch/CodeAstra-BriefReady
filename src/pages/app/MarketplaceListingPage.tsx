import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  MessageCircle,
  Send,
  UserRound,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { useAuth } from "@/context/AuthContext";
import { Field, StatusPill } from "@/pages/app/MarketplacePage";
import type { MarketplaceApplication, MarketplaceListing, MarketplaceProfile } from "@/lib/api";
import {
  applyToMarketplaceListing,
  downloadMarketplaceAttachment,
  getMarketplaceListing,
  setMarketplaceListingStatus,
  updateMarketplaceListing,
  updateMarketplaceApplication,
} from "@/lib/api";

type ApplicationWithProfile = MarketplaceApplication & { profile: MarketplaceProfile };

export const MarketplaceListingPage: React.FC = () => {
  const { id = "" } = useParams();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [listing, setListing] = useState<MarketplaceListing | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [application, setApplication] = useState<MarketplaceApplication | null>(null);
  const [applications, setApplications] = useState<ApplicationWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState("");
  const [changes, setChanges] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyApplication, setBusyApplication] = useState("");
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    if (authLoading) return;
    setLoading(true); setError("");
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    try {
      const data = await getMarketplaceListing(id);
      setListing(data.listing); setIsOwner(data.isOwner); setApplication(data.application); setApplications(data.applications);
      if (data.application) { setProposal(data.application.proposal); setChanges(data.application.proposedChanges); }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load this project."); }
    finally { setLoading(false); }
  }, [authLoading, id, isAuthenticated]);

  useEffect(() => { void load(); }, [load]);

  const handleApply = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const next = await applyToMarketplaceListing(id, { proposal, proposedChanges: changes });
      setApplication(next);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not submit your proposal."); }
    finally { setSaving(false); }
  };

  const updateApplication = async (appId: string, payload: { status: MarketplaceApplication["status"] }) => {
    setBusyApplication(appId); setError("");
    try {
      const next = await updateMarketplaceApplication(appId, payload);
      setApplications((old) => old.map((item) => item.id === appId ? { ...item, ...next } : item));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update this application."); }
    finally { setBusyApplication(""); }
  };

  const toggleListing = async () => {
    if (!listing) return;
    setSaving(true);
    try { setListing(await setMarketplaceListingStatus(listing.id, listing.status === "open" ? "closed" : "open")); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not update this listing."); }
    finally { setSaving(false); }
  };

  return (
    <AppShell activeSection="marketplace" pageTitle="PROJECT BRIEF" pageDescription="Read the full scope and connect with the person behind this project." breadcrumbLabel="Project details" primaryAction={<Link to="/app/marketplace" className="br-btn br-btn-mor px-4 py-2.5"><ArrowLeft size={15} />Back to marketplace</Link>}>
      {loading ? <div className="h-64 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" /> : !isAuthenticated ? <div className="rounded-xl border-2 border-ink bg-cream-2 p-9 text-center shadow-card"><UserRound size={30} className="mx-auto" /><h2 className="mt-3 font-display text-3xl uppercase">Sign in to view this project</h2><p className="mt-2 font-ui text-sm text-ink/70">Marketplace listings are for signed-in members.</p><Link to="/login" className="br-btn br-btn-haldi mt-5 px-5 py-3">Sign in</Link></div> : error && !listing ? <div role="alert" className="rounded-lg border-2 border-ink bg-tint-conflicting p-4 font-ui">{error}<Link to="/app/marketplace" className="ml-3 underline">Back to listings</Link></div> : listing ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-7">
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border-[1.5px] border-ink bg-mor px-3 py-1 font-mono text-[10px] font-bold uppercase">{listing.category || listing.projectType}</span><StatusPill status={listing.status} />{listing.isDemo && <span className="rounded-full border-[1.5px] border-ink bg-haldi px-3 py-1 font-mono text-[10px] font-bold uppercase">Demo Opportunity</span>}</div>
              {listing.isDemo && (
                <div className="mt-3 rounded-lg border-[1.5px] border-ink bg-haldi/30 px-3.5 py-2.5 font-ui text-xs text-ink">
                  This is an illustrative marketplace example. It is not a live opportunity or a registered freelancer.
                </div>
              )}
              <h2 className="mt-4 max-w-3xl font-display text-3xl uppercase leading-tight sm:text-4xl">{listing.title}</h2>
              <p className="mt-3 max-w-3xl font-ui text-base leading-relaxed text-ink/75">{listing.summary}</p>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-y border-ink/15 py-3 font-mono text-[10px] font-bold uppercase tracking-wide text-ink/70">
                <span>{listing.budget}</span><span className="inline-flex items-center gap-1.5"><CalendarDays size={13} />{listing.timeline}</span>{listing.location && <span className="inline-flex items-center gap-1.5"><MapPin size={13} />{listing.location}</span>}<span>By {listing.ownerName}</span>
              </div>
              <div className="mt-6"><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Project requirements</p><div className="mt-2 whitespace-pre-wrap font-ui text-sm leading-7 text-ink/85">{listing.description}</div></div>
              <div className="mt-6"><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Skills &amp; experience</p><div className="mt-2 flex flex-wrap gap-2">{listing.skills.map((skill) => <span key={skill} className="rounded-full border-[1.5px] border-ink bg-cream px-3 py-1.5 font-mono text-[10px] font-bold uppercase">{skill}</span>)}</div></div>
              {listing.attachments.length > 0 && <div className="mt-6"><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Project files</p><div className="mt-2 flex flex-wrap gap-2">{listing.attachments.map((file) => <button key={file.id} type="button" onClick={() => void downloadMarketplaceAttachment(file.id, file.name).catch((err) => setError(err.message))} className="inline-flex max-w-full items-center gap-2 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold hover:bg-haldi"><FileText size={14} className="shrink-0" /><span className="truncate">{file.name}</span><Download size={13} /></button>)}</div></div>}
              {isOwner && <div className="mt-7 flex flex-wrap gap-2"><button type="button" onClick={() => setEditing(true)} className="br-btn br-btn-mor px-4 py-2.5">Edit project details</button><button type="button" disabled={saving} onClick={() => void toggleListing()} className="br-btn bg-white px-4 py-2.5">{listing.status === "open" ? "Close listing" : "Reopen listing"}</button></div>}
            </section>

            {isOwner ? (
              <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-6">
                <div className="flex items-end justify-between gap-2"><div><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Client workspace</p><h2 className="mt-1 font-display text-2xl uppercase">Interested professionals</h2></div><span className="rounded-full border border-ink bg-haldi px-2.5 py-1 font-mono text-[10px] font-bold">{applications.length}</span></div>
                {applications.length ? <div className="mt-4 space-y-4">{applications.map((item) => <ApplicantCard key={item.id} application={item} busy={busyApplication === item.id} onUpdate={(status) => void updateApplication(item.id, { status })} />)}</div> : <p className="mt-4 rounded-lg border border-dashed border-ink/35 p-5 font-ui text-sm text-ink/60">No one has applied yet. Applicants will appear here with the profile details they chose to share.</p>}
              </section>
            ) : application ? (
              <section className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Your application</p><h2 className="mt-1 font-display text-2xl uppercase">Proposal sent</h2></div><StatusPill status={application.status} /></div>
                {application.status === "changes_requested" ? <form onSubmit={async (event) => { event.preventDefault(); setSaving(true); try { const next = await updateMarketplaceApplication(application.id, { proposal, proposedChanges: changes }); setApplication(next); } catch (err) { setError(err instanceof Error ? err.message : "Could not update your proposal."); } finally { setSaving(false); } }} className="mt-4 space-y-3"><Field label="Updated proposal"><textarea required rows={4} value={proposal} onChange={(e) => setProposal(e.target.value)} /></Field><Field label="Proposed adjustments"><textarea rows={3} value={changes} onChange={(e) => setChanges(e.target.value)} /></Field><button disabled={saving} className="br-btn br-btn-haldi px-4 py-2.5">{saving ? "Sending…" : "Resubmit proposal"}</button></form> : <><p className="mt-4 whitespace-pre-wrap rounded-lg border border-ink/20 bg-white p-4 font-ui text-sm leading-relaxed">{application.proposal}</p>{application.proposedChanges && <p className="mt-3 whitespace-pre-wrap rounded-lg border border-ink/20 bg-white p-4 font-ui text-sm"><strong>Suggested adjustments: </strong>{application.proposedChanges}</p>}</>}
                <Link to={`/app/marketplace/chat/${application.id}`} className="br-btn br-btn-haldi mt-4 px-4 py-2.5"><MessageCircle size={15} />Open private chat</Link>
              </section>
            ) : listing.isDemo ? (
              <div className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker font-ui text-sm text-ink">
                <p className="font-bold">Read-only Demo Opportunity</p>
                <p className="mt-1 text-xs text-ink/75">
                  This is a demo opportunity. You can explore its details, but applications are available only for live opportunities.
                </p>
              </div>
            ) : listing.status === "open" ? (
              <form onSubmit={handleApply} className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-6">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Your next step</p><h2 className="mt-1 font-display text-2xl uppercase">Pitch your approach</h2><p className="mt-1 font-ui text-xs text-ink/65">Submitting your proposal opens a private chat with the client.</p>
                <div className="mt-4 space-y-3"><Field label="Your proposal"><textarea required rows={5} value={proposal} onChange={(e) => setProposal(e.target.value)} placeholder="Tell the client how you would approach this work and what makes you a good fit." /></Field><Field label="Suggested changes or questions · optional"><textarea rows={3} value={changes} onChange={(e) => setChanges(e.target.value)} placeholder="Scope, timeline, or requirements you would like to discuss." /></Field></div>
                <button disabled={saving} className="br-btn br-btn-haldi mt-4 px-5 py-2.5"><Send size={14} />{saving ? "Sending…" : "Submit & unlock chat"}</button>
              </form>
            ) : <div className="rounded-xl border-2 border-ink bg-taupe p-5 font-ui text-sm font-semibold">This listing is closed and no longer accepting applications.</div>}
          </div>

          <aside className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">{isOwner ? "Your listing" : "Posted by"}</p><div className="mt-3 flex items-center gap-3"><span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-haldi"><UserRound size={20} /></span><div><p className="font-ui text-sm font-bold">{listing.ownerName}</p><p className="font-mono text-[9px] uppercase text-ink/55">{listing.applicationCount} interested</p></div></div>
            <div className="mt-5 space-y-3 border-t border-ink/15 pt-4 font-ui text-xs text-ink/70"><p><strong>Budget:</strong> {listing.budget}</p><p><strong>Timeline:</strong> {listing.timeline}</p><p><strong>Posted:</strong> {new Date(listing.createdAt).toLocaleDateString()}</p></div>
            {application && !isOwner && <Link to={`/app/marketplace/chat/${application.id}`} className="br-btn br-btn-haldi mt-5 w-full px-4 py-2.5"><MessageCircle size={15} />Chat with client</Link>}
          </aside>
          {error && <p role="alert" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border-2 border-ink bg-tint-conflicting px-4 py-3 font-ui text-sm shadow-card">{error}</p>}
        </div>
      ) : null}
      {editing && listing && <EditListingModal listing={listing} onClose={() => setEditing(false)} onSaved={(next) => { setListing(next); setEditing(false); }} />}
    </AppShell>
  );
};

const EditListingModal: React.FC<{ listing: MarketplaceListing; onClose: () => void; onSaved: (listing: MarketplaceListing) => void }> = ({ listing, onClose, onSaved }) => {
  const [form, setForm] = useState({ title: listing.title, summary: listing.summary, description: listing.description, skills: listing.skills.join(", "), projectType: listing.projectType, budget: listing.budget, timeline: listing.timeline, location: listing.location ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((old) => ({ ...old, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try { const next = await updateMarketplaceListing(listing.id, { ...form, skills: form.skills.split(",").map((item) => item.trim()).filter(Boolean) }); onSaved(next); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not save the listing."); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="edit-marketplace-title"><form onSubmit={submit} className="relative max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-xl border-2 border-ink bg-cream p-5 shadow-card sm:p-7"><button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-full border-2 border-ink bg-cream-2 p-1.5"><X size={15} /></button><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Client controls</p><h2 id="edit-marketplace-title" className="mt-1 font-display text-3xl uppercase">Edit project details</h2><div className="mt-5 grid gap-3 sm:grid-cols-2"><Field label="Project title"><input required maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)} /></Field><Field label="Project type"><select value={form.projectType} onChange={(e) => set("projectType", e.target.value)}>{["Software development", "Design & creative", "Writing & content", "Marketing", "Data & AI", "Business & operations", "Other"].map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Budget"><input required value={form.budget} onChange={(e) => set("budget", e.target.value)} /></Field><Field label="Timeline"><input required value={form.timeline} onChange={(e) => set("timeline", e.target.value)} /></Field><Field label="Location (optional)"><input value={form.location} onChange={(e) => set("location", e.target.value)} /></Field><Field label="Skills · comma separated"><input value={form.skills} onChange={(e) => set("skills", e.target.value)} /></Field><div className="sm:col-span-2"><Field label="Short summary"><input required maxLength={260} value={form.summary} onChange={(e) => set("summary", e.target.value)} /></Field></div><div className="sm:col-span-2"><Field label="Project requirements"><textarea required rows={6} maxLength={12000} value={form.description} onChange={(e) => set("description", e.target.value)} /></Field></div></div>{error && <p role="alert" className="mt-3 rounded-md border border-ink bg-tint-conflicting p-2 font-ui text-xs font-semibold">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="br-btn bg-white px-4 py-2.5">Cancel</button><button disabled={busy} className="br-btn br-btn-haldi px-5 py-2.5">{busy ? "Saving…" : "Save changes"}</button></div></form></div>;
};

const ApplicantCard: React.FC<{ application: ApplicationWithProfile; busy: boolean; onUpdate: (status: MarketplaceApplication["status"]) => void }> = ({ application, busy, onUpdate }) => {
  const profile = application.profile;
  return <article className="rounded-lg border-2 border-ink bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-display text-xl uppercase">{profile.displayName}</h3><div className="mt-1"><StatusPill status={application.status} /></div></div><Link to={`/app/marketplace/chat/${application.id}`} className="br-btn br-btn-haldi px-3 py-2"><MessageCircle size={14} />Message</Link></div>
    <p className="mt-3 whitespace-pre-wrap font-ui text-sm leading-relaxed text-ink/75">{application.proposal}</p>
    {application.proposedChanges && <p className="mt-3 rounded-md border border-ink/20 bg-cream p-3 font-ui text-xs"><strong>Suggested changes: </strong>{application.proposedChanges}</p>}
    <div className="mt-4 rounded-lg border border-ink/20 bg-cream p-3"><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Professional profile</p>{profile.allowClientViewProfile ? <>
      {profile.headline && <p className="mt-2 font-ui text-sm font-bold">{profile.headline}</p>}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-ui text-xs text-ink/70">{profile.role && <span><strong>Role:</strong> {profile.role}</span>}{profile.experience && <span><strong>Experience:</strong> {profile.experience}</span>}{profile.availability && <span><strong>Availability:</strong> {profile.availability}</span>}{profile.location && <span><strong>Location:</strong> {profile.location}</span>}</div>
      {profile.bio && <p className="mt-2 whitespace-pre-wrap font-ui text-xs leading-relaxed">{profile.bio}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">{profile.skills.map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-white px-2 py-1 font-mono text-[9px] font-bold uppercase">{skill}</span>)}</div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">{profile.linkedinUrl && <a href={profile.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />LinkedIn</a>}{profile.instagramUrl && <a href={profile.instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />Instagram</a>}{profile.githubUrl && <a href={profile.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />GitHub</a>}{profile.portfolioLinks.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />{link.label}</a>)}</div>
    </> : <p className="mt-2 font-ui text-xs leading-relaxed text-ink/65">This applicant has not enabled profile sharing. Their proposal and any separately shared BriefReady projects are shown here.</p>}
      {profile.showBriefReadyProjects && profile.briefReadyProjects.length > 0 && <div className="mt-3 border-t border-ink/15 pt-3"><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Shared BriefReady work</p><ul className="mt-2 space-y-2">{profile.briefReadyProjects.map((project) => <li key={project.id}><p className="font-ui text-xs font-bold">{project.name}{project.category ? ` · ${project.category}` : ""}</p>{project.description && <p className="mt-0.5 line-clamp-2 font-ui text-[11px] text-ink/65">{project.description}</p>}</li>)}</ul></div>}
    </div>
    {application.status !== "accepted" && application.status !== "declined" && <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} type="button" onClick={() => onUpdate("changes_requested")} className="br-btn bg-white px-3 py-2 text-[10px]">Request changes</button><button disabled={busy} type="button" onClick={() => onUpdate("accepted")} className="br-btn br-btn-neem px-3 py-2 text-[10px]">Accept</button><button disabled={busy} type="button" onClick={() => onUpdate("declined")} className="br-btn bg-tint-conflicting px-3 py-2 text-[10px]">Decline</button></div>}
  </article>;
};
