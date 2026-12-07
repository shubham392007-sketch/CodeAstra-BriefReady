import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  FolderKanban,
  MessageCircle,
  Send,
  UserRound,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { useAuth } from "@/context/AuthContext";
import {
  getClientConversationMessages,
  listClientConversations,
  sendClientConversationMessage,
  type ClientApplicationItem,
  type ClientConversationSummary,
  type ClientOpportunity,
  type MarketplaceMessage,
  type MarketplaceProfile,
} from "@/lib/api";

export const ClientConversationsPage: React.FC = () => {
  const { id: activeAppId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [conversations, setConversations] = useState<ClientConversationSummary[]>([]);
  const [selectedApp, setSelectedApp] = useState<ClientApplicationItem | null>(null);
  const [selectedListing, setSelectedListing] = useState<ClientOpportunity | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<MarketplaceProfile | null>(null);
  const [linkedProjectId, setLinkedProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MarketplaceMessage[]>([]);
  const [text, setText] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadInbox = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingList(true);
    try {
      const list = await listClientConversations();
      setConversations(list);
      if (!activeAppId && list.length > 0 && !quiet) {
        navigate(`/client/conversations/${list[0].applicationId}`, { replace: true });
      }
    } catch (err) {
      if (!quiet) {
        setError(
          err instanceof Error ? err.message : "Could not load conversations."
        );
      }
    } finally {
      if (!quiet) setLoadingList(false);
    }
  }, [activeAppId, navigate]);

  const loadThread = useCallback(
    async (quiet = false) => {
      if (!activeAppId) return;
      if (!quiet) setLoadingThread(true);
      try {
        const res = await getClientConversationMessages(activeAppId);
        setSelectedApp(res.application);
        setSelectedListing(res.listing);
        setSelectedProfile(res.profile);
        setLinkedProjectId(res.linkedProjectId);
        setMessages(res.messages);
        setConversations((prev) =>
          prev.map((c) =>
            c.applicationId === activeAppId ? { ...c, unreadCount: 0 } : c
          )
        );
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load conversation."
        );
      } finally {
        if (!quiet) setLoadingThread(false);
      }
    },
    [activeAppId]
  );

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!activeAppId) {
      setSelectedApp(null);
      setMessages([]);
      return;
    }
    void loadThread();
    const timer = window.setInterval(() => {
      void loadThread(true);
      void loadInbox(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeAppId, loadInbox, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAppId || !text.trim()) return;
    setSending(true);
    setError(null);
    try {
      const msg = await sendClientConversationMessage(activeAppId, text.trim());
      setMessages((prev) => [...prev, msg]);
      setText("");
      await loadInbox(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <ClientShell
      activeSection="conversations"
      pageTitle="CLIENT CONVERSATIONS"
      pageDescription="Communicate directly with applicants on your opportunities inside authorized private threads."
      breadcrumbLabel="Conversations"
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
          {error}
        </div>
      )}

      {loadingList ? (
        <div className="h-[520px] animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : conversations.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <MessageCircle size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">No conversations yet</h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            Conversations are created automatically when freelancers apply to your published opportunities.
          </p>
          <Link
            to="/client/opportunities"
            className="br-btn br-btn-haldi mt-4 inline-flex px-4 py-2 text-xs"
          >
            View My Opportunities
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
          {/* Conversation Inbox List */}
          <aside className="lg:col-span-4 rounded-xl border-2 border-ink bg-cream-2 p-3 shadow-sticker space-y-2 max-h-[640px] overflow-y-auto">
            <p className="px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/60">
              Applicant Threads ({conversations.length})
            </p>
            {conversations.map((conv) => {
              const active = conv.applicationId === activeAppId;
              return (
                <Link
                  key={conv.applicationId}
                  to={`/client/conversations/${conv.applicationId}`}
                  className={`block rounded-lg border-2 p-3 transition-colors ${
                    active
                      ? "border-ink bg-mor/35 shadow-sticker"
                      : "border-ink/25 bg-white hover:border-ink"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-xs font-bold text-ink truncate">
                      {conv.freelancerName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {conv.unreadCount > 0 && (
                        <span className="rounded-full border border-ink bg-haldi px-2 py-0.5 font-mono text-[9px] font-bold uppercase">
                          {conv.unreadCount} new
                        </span>
                      )}
                      <ClientStatusBadge status={conv.applicationStatus} />
                    </div>
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-ink/60 truncate">
                    {conv.listingTitle}
                  </p>
                  <p className="mt-1 line-clamp-1 font-ui text-xs text-ink/75">
                    {conv.lastMessage || "No messages yet — start the conversation."}
                  </p>
                </Link>
              );
            })}
          </aside>

          {/* Active Thread */}
          <section className="lg:col-span-8 flex min-h-[540px] max-h-[640px] flex-col rounded-xl border-2 border-ink bg-cream-2 shadow-card">
            {!activeAppId ? (
              <div className="grid flex-1 place-content-center p-8 text-center">
                <p className="font-display text-2xl uppercase">Select a conversation</p>
              </div>
            ) : loadingThread ? (
              <div className="flex-1 animate-pulse p-6" />
            ) : selectedApp && selectedListing && selectedProfile ? (
              <>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-cream p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-mor">
                      <UserRound size={16} />
                    </span>
                    <div className="min-w-0">
                      <Link
                        to={`/client/freelancers/${selectedProfile.userId}`}
                        className="font-display text-xl uppercase text-ink hover:underline"
                      >
                        {selectedProfile.displayName}
                      </Link>
                      <p className="truncate font-mono text-[10px] text-ink/65">
                        Opportunity:{" "}
                        <Link
                          to={`/client/opportunities/${selectedListing.id}`}
                          className="underline"
                        >
                          {selectedListing.title}
                        </Link>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ClientStatusBadge status={selectedApp.status} />
                    <Link
                      to={`/client/applications/${selectedApp.id}`}
                      className="br-btn bg-white px-3 py-1.5 text-[10px]"
                    >
                      Review Application
                    </Link>
                    {linkedProjectId && (
                      <Link
                        to={`/client/projects/${linkedProjectId}`}
                        className="br-btn br-btn-haldi px-3 py-1.5 text-[10px]"
                      >
                        <FolderKanban size={12} /> Project
                      </Link>
                    )}
                  </div>
                </header>

                <div
                  className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5"
                  aria-live="polite"
                >
                  {messages.length === 0 ? (
                    <div className="grid min-h-56 place-content-center text-center">
                      <p className="font-display text-xl uppercase">Start the conversation</p>
                      <p className="mt-1 max-w-xs font-ui text-xs text-ink/65">
                        Discuss scope, deliverables, or next steps with {selectedProfile.displayName}.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.senderId === user?.id;
                      return (
                        <article
                          key={msg.id}
                          className={`flex ${mine ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl border-2 border-ink px-4 py-3 ${
                              mine ? "bg-haldi shadow-sticker" : "bg-white"
                            }`}
                          >
                            <p className="font-mono text-[9px] font-bold uppercase text-ink/60">
                              {mine ? "You" : msg.senderName}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap break-words font-ui text-sm leading-relaxed">
                              {msg.body}
                            </p>
                            <p className="mt-1.5 text-right font-mono text-[8px] uppercase text-ink/50">
                              {new Date(msg.createdAt).toLocaleString(undefined, {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </p>
                          </div>
                        </article>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={handleSend}
                  className="border-t-2 border-ink bg-cream p-3 sm:p-4"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      maxLength={5000}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Write a message to the freelancer..."
                      aria-label="Message text"
                      className="min-h-12 flex-1 resize-y rounded-lg border-2 border-ink bg-white px-3 py-2 font-ui text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sending || !text.trim()}
                      className="br-btn br-btn-haldi h-11 px-4 disabled:opacity-50"
                    >
                      <Send size={15} />
                      <span className="hidden sm:inline">
                        {sending ? "Sending" : "Send"}
                      </span>
                    </button>
                  </div>
                </form>
              </>
            ) : null}
          </section>
        </div>
      )}
    </ClientShell>
  );
};
