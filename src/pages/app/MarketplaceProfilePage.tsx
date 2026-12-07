import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ExternalLink, Plus, Trash2, UserRound } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { Field } from "@/pages/app/MarketplacePage";
import type { MarketplaceProfile } from "@/lib/api";
import { fetchSessionUser, getMarketplaceProfile, saveMarketplaceProfile } from "@/lib/api";

const blankProfile: MarketplaceProfile = {
  userId: "", displayName: "", bio: "", skills: [], githubUrl: "", portfolioLinks: [], showBriefReadyProjects: false, briefReadyProjects: [],
};

export const MarketplaceProfilePage: React.FC = () => {
  const [profile, setProfile] = useState(blankProfile);
  const [skillsText, setSkillsText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    fetchSessionUser().then(async (user) => {
      if (user.isGuest) { setGuest(true); return; }
      const data = await getMarketplaceProfile();
      setProfile(data);
      setSkillsText(data.skills.join(", "));
    }).catch((err) => setError(err instanceof Error ? err.message : "Could not load your profile.")).finally(() => setLoading(false));
  }, []);

  const updateLink = (index: number, key: "label" | "url", value: string) => {
    setProfile((old) => ({ ...old, portfolioLinks: old.portfolioLinks.map((link, i) => i === index ? { ...link, [key]: value } : link) }));
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setSaved(false);
    try {
      const next = await saveMarketplaceProfile({ ...profile, skills: skillsText.split(",").map((item) => item.trim()).filter(Boolean) });
      setProfile(next); setSkillsText(next.skills.join(", ")); setSaved(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save your profile."); }
    finally { setSaving(false); }
  };

  return <AppShell activeSection="marketplace" pageTitle="YOUR PROFESSIONAL PROFILE" pageDescription="Share the work and experience you want clients to see when you apply." breadcrumbLabel="Marketplace profile" primaryAction={<Link to="/app/marketplace" className="br-btn br-btn-mor px-4 py-2.5"><ArrowLeft size={15} />Marketplace</Link>}>
    {loading ? <div className="h-64 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" /> : guest ? <div className="rounded-xl border-2 border-ink bg-cream-2 p-9 text-center shadow-card"><UserRound size={30} className="mx-auto" /><h2 className="mt-3 font-display text-3xl uppercase">Sign in to edit your profile</h2><Link to="/app/marketplace" className="br-btn br-btn-haldi mt-5 px-5 py-3">Go to Marketplace sign in</Link></div> : <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <form onSubmit={save} className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-7">
        <div className="flex items-center gap-3"><span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-haldi"><UserRound size={20} /></span><div><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Marketplace identity</p><h2 className="font-display text-2xl uppercase">{profile.displayName}</h2></div></div>
        <div className="mt-5 space-y-4">
          <Field label="Short bio"><textarea rows={5} maxLength={1200} value={profile.bio} onChange={(e) => setProfile((old) => ({ ...old, bio: e.target.value }))} placeholder="What do you do, what are you great at, and what kinds of projects interest you?" /></Field>
          <Field label="Skills · comma separated"><input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="React, product design, copywriting" /></Field>
          <Field label="GitHub profile"><input type="url" value={profile.githubUrl} onChange={(e) => setProfile((old) => ({ ...old, githubUrl: e.target.value }))} placeholder="https://github.com/your-name" /></Field>
          <div>
            <div className="flex items-center justify-between gap-2"><p className="font-mono text-[10px] font-bold uppercase tracking-wide text-ink/65">Portfolio links</p><button type="button" onClick={() => setProfile((old) => ({ ...old, portfolioLinks: [...old.portfolioLinks, { label: "Portfolio", url: "" }].slice(0, 12) }))} className="br-btn bg-white px-3 py-1.5 text-[10px]"><Plus size={12} />Add link</button></div>
            <div className="mt-2 space-y-2">{profile.portfolioLinks.map((link, index) => <div key={`${index}-${link.url}`} className="grid gap-2 rounded-md border border-ink/20 bg-cream p-2 sm:grid-cols-[0.75fr_1.5fr_auto]"><input aria-label="Portfolio title" value={link.label} onChange={(e) => updateLink(index, "label", e.target.value)} placeholder="Project name" className="min-w-0 rounded border border-ink/50 bg-white px-2 py-2 font-ui text-xs" /><input aria-label="Portfolio URL" type="url" value={link.url} onChange={(e) => updateLink(index, "url", e.target.value)} placeholder="https://" className="min-w-0 rounded border border-ink/50 bg-white px-2 py-2 font-ui text-xs" /><button type="button" aria-label="Remove link" onClick={() => setProfile((old) => ({ ...old, portfolioLinks: old.portfolioLinks.filter((_, i) => i !== index) }))} className="inline-flex h-9 w-9 items-center justify-center rounded border border-ink bg-white hover:bg-tint-conflicting"><Trash2 size={14} /></button></div>)}</div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border-2 border-ink bg-white p-4"><input type="checkbox" checked={profile.showBriefReadyProjects} onChange={(e) => setProfile((old) => ({ ...old, showBriefReadyProjects: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#F2DF3F]" /><span><span className="block font-ui text-sm font-bold">Show my BriefReady projects to clients</span><span className="mt-1 block font-ui text-xs leading-relaxed text-ink/65">When checked, clients who receive your application can see your project names and brief summaries. You can turn this off anytime.</span></span></label>
        </div>
        {error && <p role="alert" className="mt-4 rounded-md border border-ink bg-tint-conflicting p-3 font-ui text-xs font-semibold">{error}</p>}
        {saved && <p role="status" className="mt-4 rounded-md border border-ink bg-tint-confirmed p-3 font-ui text-xs font-semibold">Profile saved. Your sharing preference has been updated.</p>}
        <div className="mt-5 flex justify-end"><button disabled={saving} className="br-btn br-btn-haldi px-5 py-2.5">{saving ? "Saving…" : "Save profile"}</button></div>
      </form>
      <aside className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker"><p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Profile preview</p><h3 className="mt-2 font-display text-2xl uppercase">{profile.displayName || "Your name"}</h3><p className="mt-3 whitespace-pre-wrap font-ui text-sm leading-relaxed text-ink/75">{profile.bio || "Your short introduction will appear here."}</p><div className="mt-3 flex flex-wrap gap-1.5">{skillsText.split(",").map((skill) => skill.trim()).filter(Boolean).map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-cream-2 px-2 py-1 font-mono text-[9px] font-bold uppercase">{skill}</span>)}</div>{profile.githubUrl && <a href={profile.githubUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 font-ui text-xs font-semibold underline"><ExternalLink size={12} />GitHub profile</a>}{profile.portfolioLinks.filter((item) => item.url).map((item) => <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1.5 font-ui text-xs font-semibold underline"><ExternalLink size={12} />{item.label}</a>)}<div className="mt-5 border-t border-ink/15 pt-4"><p className="font-mono text-[9px] font-bold uppercase text-ink/55">BriefReady project sharing</p><p className="mt-1 font-ui text-xs text-ink/70">{profile.showBriefReadyProjects ? "Clients can see your previous projects after you apply." : "Your previous projects stay private."}</p></div></aside>
    </div>}
  </AppShell>;
};
