import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";

interface NotificationBellProps {
  activeConversationId?: string | null;
  accentClass?: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  activeConversationId = null,
  accentClass = "hover:bg-haldi",
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { notifications, unreadCount, markRead, markAllRead } =
    useNotifications(activeConversationId);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream text-ink transition-colors",
          accentClass
        )}
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full border-[1.5px] border-ink bg-haldi px-1 font-mono text-[9px] font-bold text-ink">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border-2 border-ink bg-cream p-3 shadow-card"
          >
            <div className="flex items-center justify-between border-b border-ink/15 pb-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/70">
                Notifications ({unreadCount} unread)
              </span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-ink underline"
                >
                  <CheckCheck size={12} /> Mark all read
                </button>
              )}
            </div>

            <div className="mt-2 max-h-80 space-y-1.5 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="py-6 text-center font-ui text-xs text-ink/60">
                  No notifications yet.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.readAt) void markRead(n.id);
                      setOpen(false);
                      if (n.linkPath) navigate(n.linkPath);
                    }}
                    className={cn(
                      "w-full rounded-md border p-2.5 text-left transition-colors",
                      n.readAt
                        ? "border-ink/15 bg-white hover:border-ink"
                        : "border-ink bg-haldi/35 hover:bg-haldi/55"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-ui text-xs font-bold text-ink truncate">
                        {n.title}
                      </span>
                      {!n.readAt && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-kesari" />
                      )}
                    </div>
                    {n.preview && (
                      <p className="mt-0.5 line-clamp-1 font-ui text-[11px] text-ink/75">
                        {n.preview}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[9px] uppercase text-ink/50">
                      {new Date(n.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
