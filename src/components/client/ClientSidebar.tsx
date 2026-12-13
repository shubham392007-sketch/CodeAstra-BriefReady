import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import {
  CLIENT_NAVIGATION_CONFIG,
  type ClientSectionId,
} from "@/components/client/clientNavigationConfig";
import { useNotifications } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";

interface ClientSidebarProps {
  activeSection: ClientSectionId;
  collapsed: boolean;
  isMobile?: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
}

export const ClientSidebar: React.FC<ClientSidebarProps> = ({
  activeSection,
  collapsed,
  isMobile = false,
  onToggleCollapse,
  onCloseMobile,
}) => {
  const { notifications } = useNotifications();
  const unreadMessagesCount = notifications.filter(
    (n) => !n.readAt && n.type === "new_message"
  ).length;

  return (
    <div className="flex h-full flex-col overflow-hidden p-3.5">
      <div className="shrink-0 flex items-center justify-between gap-2 pb-4 border-b-[1.5px] border-ink/15">
        <Link
          to="/client/dashboard"
          aria-label="BriefReady Client Home"
          className="flex items-center gap-2 overflow-hidden"
        >
          {collapsed && !isMobile ? (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-ink bg-mor font-display text-lg text-ink shadow-sticker">
              BC
            </span>
          ) : (
            <Logo className="scale-[0.88] origin-left" />
          )}
        </Link>

        {!isMobile ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink/25 bg-cream text-ink hover:border-ink hover:bg-mor transition-colors"
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        ) : (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-mor text-ink shadow-sticker"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {(!collapsed || isMobile) && (
        <div className="mt-3 shrink-0">
          <Link
            to="/client/opportunities/new"
            onClick={onCloseMobile}
            className="br-btn br-btn-haldi w-full justify-center py-2.5 text-xs"
          >
            <Plus size={14} />
            <span>New Opportunity</span>
          </Link>
        </div>
      )}

      <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1.5">
        <nav aria-label="Client workspace navigation" className="mt-4 space-y-4">
          {CLIENT_NAVIGATION_CONFIG.map((group) => (
            <div key={group.heading} className="space-y-1">
              {(!collapsed || isMobile) && (
                <p className="px-2 pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/55">
                  {group.heading}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    onClick={onCloseMobile}
                    aria-current={active ? "page" : undefined}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 font-ui text-[12px] font-bold uppercase tracking-wide transition-all",
                      active
                        ? "border-2 border-ink bg-mor text-ink shadow-btn"
                        : "border-[1.5px] border-transparent text-ink/80 hover:border-ink/25 hover:bg-cream hover:text-ink",
                      collapsed && !isMobile && "justify-center px-2"
                    )}
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    {(!collapsed || isMobile) && (
                      <span className="flex-1 truncate">{item.label}</span>
                    )}
                    {(!collapsed || isMobile) &&
                      item.id === "conversations" &&
                      unreadMessagesCount > 0 && (
                        <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-ink bg-haldi px-1.5 text-[10px] font-extrabold text-ink">
                          {unreadMessagesCount > 99 ? "99+" : unreadMessagesCount}
                        </span>
                      )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {(!collapsed || isMobile) && (
          <div className="mt-6 mb-4 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-sticker">
            <span className="inline-block rounded border border-ink bg-mor px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-ink">
              CLIENT PORTAL
            </span>
            <p className="mt-2 font-ui text-xs font-medium leading-relaxed text-ink/75">
              Publish structured requirements, discover opt-in freelancers, evaluate proposals, and oversee projects.
            </p>
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 pt-3 border-t-[1.5px] border-ink/15">
        <Link
          to="/"
          onClick={onCloseMobile}
          className={cn(
            "flex items-center gap-2 rounded-md border-[1.5px] border-ink/25 bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink hover:border-ink hover:bg-cream-2 transition-colors",
            collapsed && !isMobile && "justify-center px-2"
          )}
          title="Back to BriefReady website"
        >
          <ArrowLeft size={14} className="shrink-0" />
          {(!collapsed || isMobile) && <span>Marketing Site</span>}
        </Link>
      </div>
    </div>
  );
};
