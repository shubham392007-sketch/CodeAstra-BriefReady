import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  listNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  type ChatNotification,
} from "@/lib/api";
import { supabase } from "@/lib/supabaseClient";

interface NotificationStoreState {
  userId: string | null;
  notifications: ChatNotification[];
  unreadCount: number;
  loading: boolean;
}

let storeState: NotificationStoreState = {
  userId: null,
  notifications: [],
  unreadCount: 0,
  loading: false,
};

const listeners = new Set<() => void>();
let activeUserId: string | null = null;
let subscriberCount = 0;
let activeChannel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
let channelSeq = 0;
let activeConversationSuppressId: string | null = null;

function emitStore() {
  for (const listener of listeners) {
    listener();
  }
}

function setStore(partial: Partial<NotificationStoreState>) {
  storeState = { ...storeState, ...partial };
  emitStore();
}

async function fetchNotificationsForUser(userId: string) {
  setStore({ userId, loading: true });
  try {
    const res = await listNotificationsApi(25);
    if (activeUserId !== userId) return;
    setStore({
      userId,
      notifications: res.notifications,
      unreadCount: res.unreadCount,
      loading: false,
    });
  } catch {
    if (activeUserId === userId) {
      setStore({ loading: false });
    }
  }
}

function teardownChannel() {
  if (activeChannel && supabase) {
    try {
      void supabase.removeChannel(activeChannel);
    } catch {
      // Ignore cleanup errors
    }
  }
  activeChannel = null;
}

function ensureRealtimeSubscription(userId: string) {
  if (!supabase || activeChannel) return;
  try {
    channelSeq += 1;
    const channel = supabase
      .channel(`user-notifications:${userId}:${channelSeq}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (activeUserId !== userId) return;
          const row = payload.new as Record<string, unknown>;
          const convId = row.conversation_id ? String(row.conversation_id) : null;
          if (
            convId &&
            activeConversationSuppressId &&
            convId === activeConversationSuppressId
          ) {
            return;
          }
          const incoming: ChatNotification = {
            id: String(row.id),
            userId: String(row.user_id),
            type: row.type as ChatNotification["type"],
            title: String(row.title || "Notification"),
            preview: String(row.preview || ""),
            conversationId: convId,
            messageId: row.message_id ? String(row.message_id) : null,
            linkPath: String(row.link_path || ""),
            readAt: row.read_at ? String(row.read_at) : null,
            createdAt: String(row.created_at || new Date().toISOString()),
          };
          if (storeState.notifications.some((n) => n.id === incoming.id)) return;
          setStore({
            notifications: [incoming, ...storeState.notifications].slice(0, 25),
            unreadCount: incoming.readAt
              ? storeState.unreadCount
              : storeState.unreadCount + 1,
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          if (activeUserId === userId) {
            void fetchNotificationsForUser(userId);
          }
        }
      )
      .subscribe();
    activeChannel = channel;
  } catch {
    activeChannel = null;
  }
}

export function useNotifications(activeConversationId?: string | null) {
  const { user, isAuthenticated } = useAuth();
  const [, setTick] = useState(0);

  useEffect(() => {
    activeConversationSuppressId = activeConversationId ?? null;
  }, [activeConversationId]);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    listeners.add(listener);
    subscriberCount += 1;

    const uid = isAuthenticated && user?.id ? user.id : null;
    if (uid !== activeUserId) {
      teardownChannel();
      activeUserId = uid;
      if (!uid) {
        setStore({ userId: null, notifications: [], unreadCount: 0, loading: false });
      } else {
        // Defer noncritical notification fetch & realtime socket until after workspace shell & dashboard paint
        const timer = setTimeout(() => {
          if (activeUserId === uid) {
            void fetchNotificationsForUser(uid);
            ensureRealtimeSubscription(uid);
          }
        }, 120);
        return () => {
          clearTimeout(timer);
          listeners.delete(listener);
          subscriberCount = Math.max(0, subscriberCount - 1);
          if (subscriberCount === 0) {
            teardownChannel();
            activeUserId = null;
          }
        };
      }
    } else if (uid && !activeChannel) {
      ensureRealtimeSubscription(uid);
    }

    return () => {
      listeners.delete(listener);
      subscriberCount = Math.max(0, subscriberCount - 1);
      if (subscriberCount === 0) {
        teardownChannel();
        activeUserId = null;
      }
    };
  }, [isAuthenticated, user?.id]);

  const refresh = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      setStore({ userId: null, notifications: [], unreadCount: 0, loading: false });
      return;
    }
    await fetchNotificationsForUser(user.id);
  }, [isAuthenticated, user?.id]);

  const markRead = useCallback(
    async (id: string) => {
      const target = storeState.notifications.find((n) => n.id === id);
      if (target && !target.readAt) {
        const now = new Date().toISOString();
        setStore({
          notifications: storeState.notifications.map((n) =>
            n.id === id ? { ...n, readAt: now } : n
          ),
          unreadCount: Math.max(0, storeState.unreadCount - 1),
        });
      }
      try {
        await markNotificationReadApi(id);
      } catch {
        void refresh();
      }
    },
    [refresh]
  );

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setStore({
      notifications: storeState.notifications.map((n) => ({
        ...n,
        readAt: n.readAt ?? now,
      })),
      unreadCount: 0,
    });
    try {
      await markAllNotificationsReadApi();
    } catch {
      void refresh();
    }
  }, [refresh]);

  return {
    notifications: storeState.notifications,
    unreadCount: storeState.unreadCount,
    loading: storeState.loading,
    refresh,
    markRead,
    markAllRead,
  };
}
