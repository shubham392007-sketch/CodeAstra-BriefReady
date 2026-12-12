import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  deleteChatMessageApi,
  editChatMessageApi,
  getConversationMessagesApi,
  listConversationsApi,
  markChatDeliveredApi,
  markChatReadApi,
  pinChatMessageApi,
  sendChatMessageApi,
  toggleChatReactionApi,
  updateConversationPreferencesApi,
  type ChatMessage,
  type ChatMessageType,
  type ConversationSummary,
} from "@/lib/api";
import { supabase } from "@/lib/supabaseClient";

export function useRealtimeChat(activeConversationId: string | null) {
  const { user, isAuthenticated } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [inboxFilter, setInboxFilter] = useState<"all" | "unread" | "archived">("all");
  const [inboxSearch, setInboxSearch] = useState("");
  const [loadingInbox, setLoadingInbox] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [otherLastDeliveredSeq, setOtherLastDeliveredSeq] = useState(0);
  const [otherLastReadSeq, setOtherLastReadSeq] = useState(0);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUserIds, setTypingUserIds] = useState<Set<string>>(new Set());
  const [realtimeStatus, setRealtimeStatus] = useState<"connected" | "reconnecting" | "offline">(
    "connected"
  );
  const [error, setError] = useState<string | null>(null);

  const latestRevisionRef = useRef<number>(0);
  const lastTypingSentRef = useRef<number>(0);
  const typingTimeoutsRef = useRef<Map<string, number>>(new Map());
  const activeConvRef = useRef<string | null>(activeConversationId);
  activeConvRef.current = activeConversationId;

  const loadInbox = useCallback(
    async (quiet = false) => {
      if (!isAuthenticated || !user?.id) {
        setConversations([]);
        setLoadingInbox(false);
        return;
      }
      if (!quiet) setLoadingInbox(true);
      try {
        const list = await listConversationsApi({
          filter: inboxFilter,
          q: inboxSearch.trim() || undefined,
        });
        setConversations(list);
      } catch (err) {
        if (!quiet) {
          setError(err instanceof Error ? err.message : "Could not load conversations.");
        }
      } finally {
        if (!quiet) setLoadingInbox(false);
      }
    },
    [inboxFilter, inboxSearch, isAuthenticated, user?.id]
  );

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const mergeMessages = useCallback((incoming: ChatMessage[], mode: "replace" | "prepend" | "upsert") => {
    setMessages((prev) => {
      if (mode === "replace") {
        const failedOrSending = prev.filter(
          (m) => m.localStatus === "sending" || m.localStatus === "failed"
        );
        const byClientId = new Set(
          incoming.map((m) => m.clientMessageId).filter((v): v is string => Boolean(v))
        );
        const keptLocal = failedOrSending.filter(
          (m) => !m.clientMessageId || !byClientId.has(m.clientMessageId)
        );
        return [...incoming, ...keptLocal].sort((a, b) => a.seq - b.seq);
      }

      const map = new Map<string, ChatMessage>();
      const clientMap = new Map<string, string>();
      const base = mode === "prepend" ? [...incoming, ...prev] : [...prev, ...incoming];
      for (const m of base) {
        if (m.clientMessageId && !m.localStatus) {
          const existingLocalId = clientMap.get(m.clientMessageId);
          if (existingLocalId && existingLocalId !== m.id) {
            map.delete(existingLocalId);
          }
          clientMap.set(m.clientMessageId, m.id);
        }
        if (m.clientMessageId && m.localStatus && clientMap.has(m.clientMessageId)) {
          continue;
        }
        if (m.clientMessageId) {
          clientMap.set(m.clientMessageId, m.id);
        }
        map.set(m.id, m);
      }
      return Array.from(map.values()).sort((a, b) => {
        if (a.seq !== b.seq) return a.seq - b.seq;
        return a.createdAt.localeCompare(b.createdAt);
      });
    });
  }, []);

  const loadThread = useCallback(
    async (convId: string, opts?: { sinceRevision?: number; quiet?: boolean }) => {
      if (!convId || !isAuthenticated) return;
      if (!opts?.quiet) setLoadingThread(true);
      try {
        const res = await getConversationMessagesApi(convId, {
          sinceRevision: opts?.sinceRevision,
          limit: 50,
        });
        if (activeConvRef.current !== convId) return;

        latestRevisionRef.current = Math.max(
          latestRevisionRef.current,
          res.conversationRevision
        );
        setOtherLastDeliveredSeq(res.otherLastDeliveredSeq);
        setOtherLastReadSeq(res.otherLastReadSeq);

        if (opts?.sinceRevision) {
          if (res.messages.length > 0) {
            mergeMessages(res.messages, "upsert");
          }
        } else {
          setHasMoreOlder(res.hasMoreOlder);
          mergeMessages(res.messages, "replace");
        }

        const maxSeq = res.messages.reduce((max, m) => Math.max(max, m.seq), 0);
        if (maxSeq > 0) {
          void markChatDeliveredApi(convId, maxSeq).catch(() => undefined);
          if (document.visibilityState === "visible") {
            void markChatReadApi(convId, maxSeq)
              .then(() => {
                setConversations((prev) =>
                  prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
                );
              })
              .catch(() => undefined);
          }
        }
        setError(null);
      } catch (err) {
        if (!opts?.quiet) {
          setError(err instanceof Error ? err.message : "Could not load conversation.");
        }
      } finally {
        if (!opts?.quiet) setLoadingThread(false);
      }
    },
    [isAuthenticated, mergeMessages]
  );

  useEffect(() => {
    latestRevisionRef.current = 0;
    setMessages([]);
    setHasMoreOlder(false);
    setTypingUserIds(new Set());
    if (!activeConversationId) return;
    void loadThread(activeConversationId);
  }, [activeConversationId, loadThread]);

  const loadOlderMessages = useCallback(async () => {
    if (!activeConversationId || !hasMoreOlder || loadingOlder || messages.length === 0) {
      return;
    }
    const oldestSeq = messages[0]?.seq;
    if (!oldestSeq || oldestSeq <= 1) {
      setHasMoreOlder(false);
      return;
    }
    setLoadingOlder(true);
    try {
      const res = await getConversationMessagesApi(activeConversationId, {
        beforeSeq: oldestSeq,
        limit: 50,
      });
      if (activeConvRef.current !== activeConversationId) return;
      setHasMoreOlder(res.hasMoreOlder);
      mergeMessages(res.messages, "prepend");
    } catch {
      // ignore transient error
    } finally {
      setLoadingOlder(false);
    }
  }, [activeConversationId, hasMoreOlder, loadingOlder, mergeMessages, messages]);

  // User-scoped Realtime subscription for inbox updates
  useEffect(() => {
    if (!supabase || !isAuthenticated || !user?.id) return;
    const inboxChannel = supabase
      .channel(`user-inbox:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_participants",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadInbox(true);
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(inboxChannel);
    };
  }, [isAuthenticated, loadInbox, user?.id]);

  // Active conversation Realtime subscription (postgres_changes + Presence + Typing Broadcast)
  const convChannelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);

  useEffect(() => {
    if (!supabase || !isAuthenticated || !user?.id || !activeConversationId) {
      convChannelRef.current = null;
      return;
    }

    const channel = supabase.channel(`conv:${activeConversationId}`, {
      config: { presence: { key: user.id } },
    });
    convChannelRef.current = channel;

    const handleSyncTrigger = () => {
      void loadThread(activeConversationId, {
        sinceRevision: latestRevisionRef.current || undefined,
        quiet: true,
      });
    };

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        handleSyncTrigger
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_reactions",
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        handleSyncTrigger
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_participants",
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (String(row.user_id) !== user.id) {
            setOtherLastDeliveredSeq(Number(row.last_delivered_seq ?? 0));
            setOtherLastReadSeq(Number(row.last_read_seq ?? 0));
          }
        }
      )
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .on("broadcast", { event: "typing" }, (payload) => {
        const senderId = String(payload.payload?.userId || "");
        if (!senderId || senderId === user.id) return;
        setTypingUserIds((prev) => new Set(prev).add(senderId));
        const existingTimeout = typingTimeoutsRef.current.get(senderId);
        if (existingTimeout) window.clearTimeout(existingTimeout);
        const timer = window.setTimeout(() => {
          setTypingUserIds((prev) => {
            const next = new Set(prev);
            next.delete(senderId);
            return next;
          });
        }, 3200);
        typingTimeoutsRef.current.set(senderId, timer);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
          void channel.track({ user_id: user.id, online_at: new Date().toISOString() });
          if (latestRevisionRef.current > 0) {
            handleSyncTrigger();
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("reconnecting");
        } else if (status === "CLOSED") {
          setRealtimeStatus("offline");
        }
      });

    const onReconnect = () => {
      if (document.visibilityState === "visible") {
        handleSyncTrigger();
        void loadInbox(true);
      }
    };
    window.addEventListener("online", onReconnect);
    document.addEventListener("visibilitychange", onReconnect);

    return () => {
      window.removeEventListener("online", onReconnect);
      document.removeEventListener("visibilitychange", onReconnect);
      for (const t of typingTimeoutsRef.current.values()) {
        window.clearTimeout(t);
      }
      typingTimeoutsRef.current.clear();
      convChannelRef.current = null;
      void supabase?.removeChannel(channel);
    };
  }, [activeConversationId, isAuthenticated, loadInbox, loadThread, user?.id]);

  const notifyTyping = useCallback(() => {
    const channel = convChannelRef.current;
    if (!channel || !user?.id) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    void channel.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: user.id },
    });
  }, [user?.id]);

  const sendMessageOptimistic = useCallback(
    async (payload: {
      body?: string;
      replyToMessageId?: string | null;
      messageType?: ChatMessageType;
      clarificationId?: string;
      files?: File[];
      durationsMs?: Array<number | null>;
      retryClientMessageId?: string;
    }) => {
      if (!activeConversationId || !user?.id) return;
      const clientMessageId = payload.retryClientMessageId || crypto.randomUUID();
      const maxSeq = messages.reduce((m, item) => Math.max(m, item.seq), 0);
      const nowIso = new Date().toISOString();

      const optimistic: ChatMessage = {
        id: `opt_${clientMessageId}`,
        conversationId: activeConversationId,
        senderId: user.id,
        senderName: "You",
        clientMessageId,
        seq: maxSeq + 0.5,
        conversationRevision: latestRevisionRef.current,
        messageType: payload.messageType ?? (payload.files?.length ? "attachment" : "text"),
        body: (payload.body || "").trim(),
        isDeleted: false,
        isPinned: false,
        pinnedAt: null,
        editedAt: null,
        deletedAt: null,
        replyToMessageId: payload.replyToMessageId ?? null,
        replyTo: null,
        metadata: {},
        attachments: [],
        reactions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        localStatus: "sending",
      };

      setMessages((prev) => {
        const filtered = prev.filter((m) => m.clientMessageId !== clientMessageId);
        return [...filtered, optimistic];
      });

      try {
        const res = await sendChatMessageApi(activeConversationId, {
          ...payload,
          clientMessageId,
        });
        latestRevisionRef.current = Math.max(
          latestRevisionRef.current,
          res.message.conversationRevision
        );
        mergeMessages([res.message], "upsert");
        void loadInbox(true);
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.clientMessageId === clientMessageId ? { ...m, localStatus: "failed" } : m
          )
        );
        throw err;
      }
    },
    [activeConversationId, loadInbox, mergeMessages, messages, user?.id]
  );

  const editMessage = useCallback(
    async (messageId: string, body: string) => {
      if (!activeConversationId) return;
      const updated = await editChatMessageApi(activeConversationId, messageId, body);
      mergeMessages([updated], "upsert");
      void loadInbox(true);
    },
    [activeConversationId, loadInbox, mergeMessages]
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      if (!activeConversationId) return;
      const updated = await deleteChatMessageApi(activeConversationId, messageId);
      mergeMessages([updated], "upsert");
      void loadInbox(true);
    },
    [activeConversationId, loadInbox, mergeMessages]
  );

  const togglePin = useCallback(
    async (messageId: string, pinned: boolean) => {
      if (!activeConversationId) return;
      const updated = await pinChatMessageApi(activeConversationId, messageId, pinned);
      mergeMessages([updated], "upsert");
    },
    [activeConversationId, mergeMessages]
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!activeConversationId) return;
      const updated = await toggleChatReactionApi(activeConversationId, messageId, emoji);
      mergeMessages([updated], "upsert");
    },
    [activeConversationId, mergeMessages]
  );

  const updatePreferences = useCallback(
    async (
      convId: string,
      payload: { archived?: boolean; isMuted?: boolean; emailNotificationsEnabled?: boolean }
    ) => {
      await updateConversationPreferencesApi(convId, payload);
      await loadInbox(true);
    },
    [loadInbox]
  );

  return {
    conversations,
    inboxFilter,
    setInboxFilter,
    inboxSearch,
    setInboxSearch,
    loadingInbox,
    loadInbox,
    messages,
    hasMoreOlder,
    loadingThread,
    loadingOlder,
    loadOlderMessages,
    otherLastDeliveredSeq,
    otherLastReadSeq,
    onlineUserIds,
    typingUserIds,
    realtimeStatus,
    error,
    setError,
    notifyTyping,
    sendMessageOptimistic,
    editMessage,
    deleteMessage,
    togglePin,
    toggleReaction,
    updatePreferences,
    refreshThread: () =>
      activeConversationId ? loadThread(activeConversationId, { quiet: true }) : Promise.resolve(),
  };
}
