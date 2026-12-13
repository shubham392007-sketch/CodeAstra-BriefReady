import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Plus, Sparkles, Trash2, UserRound } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { useAuth } from "@/context/AuthContext";
import { Field } from "@/pages/app/MarketplacePage";
import type { MarketplaceProfile } from "@/lib/api";
import { getMarketplaceProfile, saveMarketplaceProfile } from "@/lib/api";

function isSafeHttpUrl(raw: string): boolean {
  if (!raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const blankProfile: MarketplaceProfile = {
  userId: "",
  displayName: "",
  headline: "",
  role: "",
  experience: "",
  availability: "",
  location: "",
  bio: "",
  skills: [],
  githubUrl: "",
  linkedinUrl: "",
  instagramUrl: "",
  portfolioLinks: [],
  allowClientViewProfile: false,
  showBriefReadyProjects: false,
  briefReadyProjects: [],
};

export const MarketplaceProfilePage: React.FC = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState(blankProfile);
  const [skillsText, setSkillsText] = useState("");
  const [categoriesText, setCategoriesText] = useState("");
  const [languagesText, setLanguagesText] = useState("");
  const [hourlyRateText, setHourlyRateText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getMarketplaceProfile()
      .then((data) => {
        setProfile(data);
        setSkillsText(data.skills.join(", "));
        setCategoriesText((data.categories ?? []).join(", "));
        setLanguagesText((data.languages ?? []).join(", "));
        setHourlyRateText(data.hourlyRate ? String(data.hourlyRate) : "");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load your profile."))
      .finally(() => setLoading(false));
  }, [authLoading, isAuthenticated]);

  const updateLink = (index: number, key: "label" | "url", value: string) => {
    setProfile((old) => ({
      ...old,
      portfolioLinks: old.portfolioLinks.map((link, i) => i === index ? { ...link, [key]: value } : link),
    }));
  };

  const saveWithVisibility = async (nextVisible?: boolean) => {
    setSaving(true);
    setError("");
    setSaved(false);
    setStatusMessage("");
    const targetVisible =
      nextVisible !== undefined ? nextVisible : profile.allowClientViewProfile;
    try {
      const next = await saveMarketplaceProfile({
        ...profile,
        allowClientViewProfile: targetVisible,
        hourlyRate: hourlyRateText.trim() ? Number(hourlyRateText) : null,
        categories: categoriesText.split(",").map((item) => item.trim()).filter(Boolean),
        languages: languagesText.split(",").map((item) => item.trim()).filter(Boolean),
        skills: skillsText.split(",").map((item) => item.trim()).filter(Boolean),
      });
      setProfile(next);
      setSkillsText(next.skills.join(", "));
      setCategoriesText((next.categories ?? []).join(", "));
      setLanguagesText((next.languages ?? []).join(", "));
      setHourlyRateText(next.hourlyRate ? String(next.hourlyRate) : "");
      setSaved(true);
      setStatusMessage(
        nextVisible === true
          ? "Profile published! Clients can now discover you in the Freelancer Marketplace."
          : nextVisible === false
            ? "Profile unpublished. It is now hidden from client discovery."
            : "Profile saved. Your sharing preferences are updated."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    await saveWithVisibility();
  };

  return (
    <AppShell
      activeSection="freelancer-profile"
      pageTitle="MY FREELANCER PROFILE"
      pageDescription="Manage your professional profile, portfolio links, and client sharing preferences."
      breadcrumbLabel="My Freelancer Profile"
    >
      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : !isAuthenticated ? (
        <div className="rounded-xl border-2 border-ink bg-cream-2 p-9 text-center shadow-card">
          <UserRound size={30} className="mx-auto" />
          <h2 className="mt-3 font-display text-3xl uppercase">Sign in to enhance your profile</h2>
          <Link to="/login" className="br-btn br-btn-haldi mt-5 px-5 py-3">Sign in</Link>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <form onSubmit={save} className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-haldi"><Sparkles size={19} /></span>
                <div>
                  <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Marketplace identity</p>
                  <h2 className="font-display text-2xl uppercase">{profile.displayName}</h2>
                </div>
              </div>
              <span
                className={`rounded-full border-[1.5px] border-ink px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                  profile.allowClientViewProfile
                    ? "bg-tint-confirmed text-ink"
                    : "bg-white text-ink/70"
                }`}
              >
                {profile.allowClientViewProfile ? "Published · Discoverable" : "Private · Not Listed"}
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Display name">
                <input maxLength={100} value={profile.displayName} onChange={(e) => setProfile((old) => ({ ...old, displayName: e.target.value }))} placeholder="Your public display name" />
              </Field>
              <Field label="Hourly rate (INR) · optional">
                <input type="number" min={0} value={hourlyRateText} onChange={(e) => setHourlyRateText(e.target.value)} placeholder="e.g. 1800" />
              </Field>
              <Field label="Professional headline">
                <input maxLength={120} value={profile.headline} onChange={(e) => setProfile((old) => ({ ...old, headline: e.target.value }))} placeholder="e.g. Product designer building useful tools" />
              </Field>
              <Field label="Role or specialty">
                <input maxLength={100} value={profile.role} onChange={(e) => setProfile((old) => ({ ...old, role: e.target.value }))} placeholder="e.g. Full-stack developer" />
              </Field>
              <Field label="Experience">
                <input maxLength={100} value={profile.experience} onChange={(e) => setProfile((old) => ({ ...old, experience: e.target.value }))} placeholder="e.g. 4 years in web development" />
              </Field>
              <Field label="Availability">
                <input maxLength={120} value={profile.availability} onChange={(e) => setProfile((old) => ({ ...old, availability: e.target.value }))} placeholder="e.g. Available for part-time projects" />
              </Field>
              <Field label="Location · optional">
                <input maxLength={120} value={profile.location} onChange={(e) => setProfile((old) => ({ ...old, location: e.target.value }))} placeholder="e.g. Bengaluru, India · Remote" />
              </Field>
              <Field label="Skills · comma separated">
                <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="React, product design, copywriting" />
              </Field>
              <Field label="Categories · comma separated">
                <input value={categoriesText} onChange={(e) => setCategoriesText(e.target.value)} placeholder="Web Development, UI/UX Design" />
              </Field>
              <Field label="Languages · comma separated">
                <input value={languagesText} onChange={(e) => setLanguagesText(e.target.value)} placeholder="English, Hindi" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Bio">
                  <textarea rows={5} maxLength={1200} value={profile.bio} onChange={(e) => setProfile((old) => ({ ...old, bio: e.target.value }))} placeholder="Introduce yourself, explain what you do well, and describe the projects you enjoy." />
                </Field>
              </div>
            </div>

            <section className="mt-6 border-t border-ink/15 pt-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Your links</p>
              <p className="mt-1 font-ui text-xs text-ink/65">Add public profile and project links. Clients open the original pages to inspect your work; links are not verified automatically.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="LinkedIn profile"><input type="url" value={profile.linkedinUrl} onChange={(e) => setProfile((old) => ({ ...old, linkedinUrl: e.target.value }))} placeholder="https://linkedin.com/in/your-name" /></Field>
                <Field label="Instagram profile"><input type="url" value={profile.instagramUrl} onChange={(e) => setProfile((old) => ({ ...old, instagramUrl: e.target.value }))} placeholder="https://instagram.com/your-name" /></Field>
                <Field label="GitHub profile"><input type="url" value={profile.githubUrl} onChange={(e) => setProfile((old) => ({ ...old, githubUrl: e.target.value }))} placeholder="https://github.com/your-name" /></Field>
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-ink/65">Personal projects &amp; portfolio</p>
                    <p className="mt-1 font-ui text-[11px] text-ink/55">Links only · up to 12 projects</p>
                  </div>
                  <button type="button" disabled={profile.portfolioLinks.length >= 12} onClick={() => setProfile((old) => ({ ...old, portfolioLinks: [...old.portfolioLinks, { label: "Project", url: "" }].slice(0, 12) }))} className="br-btn bg-white px-3 py-1.5 text-[10px] disabled:opacity-50">
                    <Plus size={12} /> Add project link
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {profile.portfolioLinks.map((link, index) => (
                    <div key={`${index}-${link.url}`} className="grid gap-2 rounded-md border border-ink/20 bg-cream p-2 sm:grid-cols-[0.75fr_1.5fr_auto]">
                      <input aria-label="Project title" value={link.label} onChange={(e) => updateLink(index, "label", e.target.value)} placeholder="Project name" className="min-w-0 rounded border border-ink/50 bg-white px-2 py-2 font-ui text-xs" />
                      <input aria-label="Project URL" type="url" value={link.url} onChange={(e) => updateLink(index, "url", e.target.value)} placeholder="https://project-link" className="min-w-0 rounded border border-ink/50 bg-white px-2 py-2 font-ui text-xs" />
                      <button type="button" aria-label="Remove project link" onClick={() => setProfile((old) => ({ ...old, portfolioLinks: old.portfolioLinks.filter((_, i) => i !== index) }))} className="inline-flex h-9 w-9 items-center justify-center rounded border border-ink bg-white hover:bg-tint-conflicting"><Trash2 size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <div className="mt-6 space-y-3 border-t border-ink/15 pt-5">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border-2 border-ink bg-white p-4">
                <input type="checkbox" checked={profile.allowClientViewProfile} onChange={(e) => setProfile((old) => ({ ...old, allowClientViewProfile: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#F2DF3F]" />
                <span>
                  <span className="block font-ui text-sm font-bold">Allow client to see profile</span>
                  <span className="mt-1 block font-ui text-xs leading-relaxed text-ink/65">Off by default. When enabled, only the client whose listing you apply to can see these profile details and links. You can turn it off anytime.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border-2 border-ink bg-white p-4">
                <input type="checkbox" checked={profile.showBriefReadyProjects} onChange={(e) => setProfile((old) => ({ ...old, showBriefReadyProjects: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#F2DF3F]" />
                <span>
                  <span className="block font-ui text-sm font-bold">Also share my BriefReady projects</span>
                  <span className="mt-1 block font-ui text-xs leading-relaxed text-ink/65">This is a separate permission for your previous BriefReady project names and summaries.</span>
                </span>
              </label>
            </div>

            {error && <p role="alert" className="mt-4 rounded-md border border-ink bg-tint-conflicting p-3 font-ui text-xs font-semibold">{error}</p>}
            {saved && <p role="status" className="mt-4 rounded-md border border-ink bg-tint-confirmed p-3 font-ui text-xs font-semibold">{statusMessage || "Profile saved."}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              {profile.allowClientViewProfile ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveWithVisibility(false)}
                  className="br-btn bg-white px-4 py-2.5 text-xs"
                >
                  Unpublish Profile
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveWithVisibility(true)}
                  className="br-btn br-btn-mor px-4 py-2.5 text-xs"
                >
                  Publish to Client Marketplace
                </button>
              )}
              <button disabled={saving} className="br-btn br-btn-haldi px-5 py-2.5">{saving ? "Saving…" : "Save profile"}</button>
            </div>
          </form>

          <aside className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/55">Profile preview</p>
            <h3 className="mt-2 font-display text-2xl uppercase">{profile.displayName || "Your name"}</h3>
            {profile.headline && <p className="mt-1 font-ui text-sm font-bold">{profile.headline}</p>}
            <p className="mt-3 whitespace-pre-wrap font-ui text-sm leading-relaxed text-ink/75">{profile.bio || "Your short introduction will appear here."}</p>
            {(profile.role || profile.experience || profile.availability || profile.location) && <div className="mt-3 space-y-1 font-ui text-xs text-ink/65">{profile.role && <p><strong>Role:</strong> {profile.role}</p>}{profile.experience && <p><strong>Experience:</strong> {profile.experience}</p>}{profile.availability && <p><strong>Availability:</strong> {profile.availability}</p>}{profile.location && <p><strong>Location:</strong> {profile.location}</p>}</div>}
            <div className="mt-3 flex flex-wrap gap-1.5">{skillsText.split(",").map((skill) => skill.trim()).filter(Boolean).map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-cream-2 px-2 py-1 font-mono text-[9px] font-bold uppercase">{skill}</span>)}</div>
            {[
              ["LinkedIn", profile.linkedinUrl],
              ["Instagram", profile.instagramUrl],
              ["GitHub", profile.githubUrl],
              ...profile.portfolioLinks.map((item) => [item.label, item.url]),
            ].filter(([, url]) => isSafeHttpUrl(url)).map(([label, url]) => <a key={url} href={url} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1.5 font-ui text-xs font-semibold underline"><ExternalLink size={12} />{label}</a>)}
            <div className="mt-5 border-t border-ink/15 pt-4"><p className="font-mono text-[9px] font-bold uppercase text-ink/55">Client profile visibility</p><p className="mt-1 font-ui text-xs text-ink/70">{profile.allowClientViewProfile ? "Visible only to clients whose listings you apply to." : "Hidden from clients until you enable sharing."}</p><p className="mt-3 font-mono text-[9px] font-bold uppercase text-ink/55">BriefReady project sharing</p><p className="mt-1 font-ui text-xs text-ink/70">{profile.showBriefReadyProjects ? "Your previous BriefReady projects are also shared after you apply." : "Your previous BriefReady projects stay private."}</p></div>
          </aside>
        </div>
      )}
    </AppShell>
  );
};
