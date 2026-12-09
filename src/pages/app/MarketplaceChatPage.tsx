import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, MessageCircle, Send, UserRound } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { useAuth } from "@/context/AuthContext";
import { StatusPill } from "@/pages/app/MarketplacePage";
import type { MarketplaceApplication, MarketplaceListing, MarketplaceMessage, MarketplaceProfile } from "@/lib/api";
import { getMarketplaceApplication, getMarketplaceMessages, sendMarketplaceMessage } from "@/lib/api";

export const MarketplaceChatPage: React.FC = () => {
  const { id = "" } = useParams();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [application, setApplication] = useState<MarketplaceApplication | null>(null);
  const [listing, setListing] = useState<MarketplaceListing | null>(null);
  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [messages, setMessages] = useState<MarketplaceMessage[]>([]);
  const [userId, setUserId] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (quiet = false) => {
    if (authLoading) return;
    if (!quiet) setLoading(true);
    try {
      if (!isAuthenticated || !user) {
        throw new Error("Sign in to access this conversation.");
      }
      const [data, chatMessages] = await Promise.all([
        getMarketplaceApplication(id), getMarketplaceMessages(id),
      ]);
      setUserId(user.id); setApplication(data.application); setListing(data.listing); setProfile(data.profile); setMessages(chatMessages);
      setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load this conversation."); }
    finally { if (!quiet) setLoading(false); }
  }, [authLoading, id, isAuthenticated, user]);

  useEffect(() => { void load(); const timer = window.setInterval(() => { void load(true); }, 5000); return () => window.clearInterval(timer); }, [load]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.length]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    setSending(true); setError("");
    try { const message = await sendMarketplaceMessage(id, text.trim()); setMessages((old) => [...old, message]); setText(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Message could not be sent."); }
    finally { setSending(false); }
  };

  const returnPath = listing ? `/app/marketplace/${listing.id}` : "/app/marketplace";

  return <AppShell activeSection="marketplace" pageTitle="PRIVATE PROJECT CHAT" pageDescription="This conversation is visible only to you and the other person on this application." breadcrumbLabel="Project chat" primaryAction={<Link to={returnPath} className="br-btn br-btn-mor px-4 py-2.5"><ArrowLeft size={15} />Project details</Link>}>
    {loading ? <div className="h-[520px] animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" /> : error && !application ? <div role="alert" className="rounded-xl border-2 border-ink bg-tint-conflicting p-5 font-ui text-sm">{error}<Link to="/app/marketplace" className="ml-2 underline">Return to Marketplace</Link></div> : application && listing ? <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      <section className="flex min-h-[500px] flex-col rounded-xl border-2 border-ink bg-cream-2 shadow-sticker">
        <header className="flex items-center justify-between gap-3 border-b-2 border-ink bg-cream p-4 sm:px-5"><div className="min-w-0"><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Conversation about</p><h2 className="truncate font-display text-xl uppercase">{listing.title}</h2></div><StatusPill status={application.status} /></header>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" aria-live="polite">
          {messages.length === 0 ? <div className="grid min-h-64 place-content-center text-center"><span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border-2 border-ink bg-haldi"><MessageCircle size={21} /></span><p className="mt-3 font-display text-xl uppercase">Start the conversation</p><p className="mt-1 max-w-xs font-ui text-xs text-ink/60">Your application opened this private space. Ask questions and work through the project details.</p></div> : messages.map((message) => <article key={message.id} className={`flex ${message.senderId === userId ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] rounded-xl border-2 border-ink px-4 py-3 sm:max-w-[75%] ${message.senderId === userId ? "bg-haldi shadow-sticker" : "bg-white"}`}><p className="font-mono text-[9px] font-bold uppercase text-ink/55">{message.senderId === userId ? "You" : message.senderName}</p><p className="mt-1 whitespace-pre-wrap break-words font-ui text-sm leading-relaxed">{message.body}</p><p className="mt-2 text-right font-mono text-[8px] uppercase text-ink/45">{new Date(message.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p></div></article>)}
          <div ref={bottomRef} />
        </div>
        <form onSubmit={submit} className="border-t-2 border-ink bg-cream p-3 sm:p-4"><label htmlFor="marketplace-chat-message" className="sr-only">Message</label><div className="flex items-end gap-2"><textarea id="marketplace-chat-message" rows={2} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" className="min-h-12 flex-1 resize-y rounded-lg border-2 border-ink bg-white px-3 py-2.5 font-ui text-sm" /><button type="submit" disabled={sending || !text.trim()} aria-label="Send message" className="br-btn br-btn-haldi h-11 px-4"><Send size={15} /><span className="hidden sm:inline">{sending ? "Sending" : "Send"}</span></button></div><p className="mt-1.5 font-mono text-[8px] uppercase text-ink/45">Messages are saved to this application</p></form>
      </section>
      <aside className="space-y-4">
        <section className="rounded-xl border-2 border-ink bg-cream p-4 shadow-sticker"><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">Project snapshot</p><Link to={returnPath} className="mt-2 block font-display text-xl uppercase underline decoration-1 underline-offset-2">{listing.title}</Link><p className="mt-2 font-ui text-xs text-ink/65">{listing.budget} · {listing.timeline}</p><div className="mt-3 flex flex-wrap gap-1">{listing.skills.slice(0, 5).map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-cream-2 px-2 py-1 font-mono text-[8px] font-bold uppercase">{skill}</span>)}</div></section>
        {profile && <section className="rounded-xl border-2 border-ink bg-cream p-4 shadow-sticker"><p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">{userId === application.applicantId ? "Your profile" : "Applicant profile"}</p><div className="mt-2 flex items-center gap-2"><span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-mor"><UserRound size={16} /></span><p className="font-ui text-sm font-bold">{profile.displayName}</p></div>{profile.allowClientViewProfile ? <>
          {profile.headline && <p className="mt-2 font-ui text-xs font-bold">{profile.headline}</p>}
          <div className="mt-2 space-y-1 font-ui text-[11px] text-ink/70">{profile.role && <p><strong>Role:</strong> {profile.role}</p>}{profile.experience && <p><strong>Experience:</strong> {profile.experience}</p>}{profile.availability && <p><strong>Availability:</strong> {profile.availability}</p>}{profile.location && <p><strong>Location:</strong> {profile.location}</p>}</div>
          {profile.bio && <p className="mt-3 whitespace-pre-wrap font-ui text-xs leading-relaxed text-ink/70">{profile.bio}</p>}
          <div className="mt-2 flex flex-wrap gap-1">{profile.skills.slice(0, 6).map((skill) => <span key={skill} className="rounded-full border border-ink/35 bg-cream-2 px-2 py-1 font-mono text-[8px] font-bold uppercase">{skill}</span>)}</div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2">{profile.linkedinUrl && <a href={profile.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />LinkedIn</a>}{profile.instagramUrl && <a href={profile.instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />Instagram</a>}{profile.githubUrl && <a href={profile.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />GitHub</a>}{profile.portfolioLinks.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-ui text-xs font-semibold underline"><ExternalLink size={12} />{link.label}</a>)}</div>
        </> : userId === application.applicantId ? <p className="mt-3 font-ui text-xs text-ink/65">Profile sharing is off. The client can see your application and any separately shared BriefReady projects.</p> : <p className="mt-3 font-ui text-xs text-ink/65">This applicant has not enabled profile sharing.</p>}{profile.showBriefReadyProjects && profile.briefReadyProjects.length > 0 && <div className="mt-3 border-t border-ink/15 pt-3"><p className="font-mono text-[8px] font-bold uppercase tracking-widest text-ink/55">Shared BriefReady projects</p>{profile.briefReadyProjects.map((project) => <p key={project.id} className="mt-2 font-ui text-xs font-semibold">{project.name}</p>)}</div>}</section>}
      </aside>
      {error && <p role="alert" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border-2 border-ink bg-tint-conflicting px-4 py-3 font-ui text-sm shadow-card">{error}</p>}
    </div> : null}
  </AppShell>;
};
