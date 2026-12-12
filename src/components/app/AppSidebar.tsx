import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import {
  APP_NAVIGATION_CONFIG,
  type AppSectionId,
  type NavGroupConfig,
  type NavItemConfig,
} from "@/components/app/navigationConfig";
import type { RealProject } from "@/data/appTypes";
import { useNotifications } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";

interface AppSidebarItemProps {
  item: NavItemConfig;
  active: boolean;
  collapsed: boolean;
  isMobile: boolean;
  effectiveProjectId: string | null;
  unreadBadge?: number;
  onNavigate?: () => void;
}

export const AppSidebarItem: React.FC<AppSidebarItemProps> = ({
  item,
  active,
  collapsed,
  isMobile,
  effectiveProjectId,
  unreadBadge = 0,
  onNavigate,
}) => {
  const Icon = item.icon;
  const missingProject = Boolean(item.requiresProject && !effectiveProjectId);
  const targetTo = item.buildPath(effectiveProjectId);

  if (missingProject) {
    return (
      <Link
        to="/app/projects"
        onClick={onNavigate}
        title="Select or create a project first"
        aria-disabled="true"
        className={cn(
          "flex items-center gap-2.5 rounded-md px-3 py-2 font-ui text-[12px] font-bold uppercase tracking-wide transition-all border-[1.5px] border-transparent text-ink/45 hover:border-ink/20 hover:bg-cream/60 hover:text-ink/70",
          collapsed && !isMobile && "justify-center px-2"
        )}
      >
        <Icon size={16} className="shrink-0" aria-hidden="true" />
        {(!collapsed || isMobile) && (
          <span className="truncate">{item.label}</span>
        )}
      </Link>
    );
  }

  return (
    <Link
      to={targetTo}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={collapsed && !isMobile ? item.label : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-md px-3 py-2 font-ui text-[12px] font-bold uppercase tracking-wide transition-all",
        active
          ? "border-2 border-ink bg-haldi text-ink shadow-btn"
          : "border-[1.5px] border-transparent text-ink/80 hover:border-ink/25 hover:bg-cream hover:text-ink",
        collapsed && !isMobile && "justify-center px-2"
      )}
    >
      <Icon size={16} className="shrink-0" aria-hidden="true" />
      {(!collapsed || isMobile) && (
        <span className="flex-1 truncate">{item.label}</span>
      )}
      {(!collapsed || isMobile) && unreadBadge > 0 && (
        <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-ink bg-haldi px-1.5 text-[10px] font-extrabold text-ink">
          {unreadBadge > 99 ? "99+" : unreadBadge}
        </span>
      )}
    </Link>
  );
};

interface AppSidebarSectionProps {
  group: NavGroupConfig;
  activeSection: AppSectionId;
  collapsed: boolean;
  isMobile: boolean;
  effectiveProjectId: string | null;
  unreadMessagesCount?: number;
  onNavigate?: () => void;
}

export const AppSidebarSection: React.FC<AppSidebarSectionProps> = ({
  group,
  activeSection,
  collapsed,
  isMobile,
  effectiveProjectId,
  unreadMessagesCount = 0,
  onNavigate,
}) => (
  <div className="space-y-1">
    {(!collapsed || isMobile) && (
      <p className="px-2 pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/55">
        {group.heading}
      </p>
    )}
    {group.items.map((item) => (
      <AppSidebarItem
        key={item.id}
        item={item}
        active={activeSection === item.id}
        collapsed={collapsed}
        isMobile={isMobile}
        effectiveProjectId={effectiveProjectId}
        unreadBadge={item.id === "messages" ? unreadMessagesCount : 0}
        onNavigate={onNavigate}
      />
    ))}
  </div>
);

interface AppSidebarProps {
  activeSection: AppSectionId;
  project: RealProject | null;
  effectiveProjectId: string | null;
  collapsed: boolean;
  isMobile?: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeSection,
  project,
  effectiveProjectId,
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
      {/* Pinned Sidebar Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 pb-4 border-b-[1.5px] border-ink/15">
        <Link
          to="/"
          aria-label="BriefReady Marketing Home"
          className="flex items-center gap-2 overflow-hidden"
        >
          {collapsed && !isMobile ? (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-ink bg-haldi font-display text-lg text-ink shadow-sticker">
              BR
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
            className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink/25 bg-cream text-ink hover:border-ink hover:bg-haldi transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen size={15} />
            ) : (
              <PanelLeftClose size={15} />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-haldi text-ink shadow-sticker"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Independently Scrollable Navigation + Active Project Context */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1.5">
        <nav aria-label="Application navigation" className="mt-4 space-y-4">
          {APP_NAVIGATION_CONFIG.map((group) => (
            <AppSidebarSection
              key={group.heading}
              group={group}
              activeSection={activeSection}
              collapsed={collapsed}
              isMobile={isMobile}
              effectiveProjectId={effectiveProjectId}
              unreadMessagesCount={unreadMessagesCount}
              onNavigate={onCloseMobile}
            />
          ))}
        </nav>

        {(!collapsed || isMobile) && (
          <div className="mt-6 mb-4 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
              ACTIVE PROJECT
            </span>
            {project ? (
              <>
                <p className="mt-1.5 font-display text-lg uppercase leading-tight text-ink">
                  {project.name}
                </p>
                <p className="mt-0.5 font-ui text-xs font-medium text-ink/75">
                  {project.client_name || project.category || "Active workspace"}
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-ink/15 pt-2 font-mono text-[10px] font-semibold text-ink/70">
                  <span>
                    {project.processing_config?.processing_mode === "online"
                      ? "Online (Sarvam)"
                      : "Offline (Ollama)"}
                  </span>
                  <span>{project.source_count} Sources</span>
                </div>
              </>
            ) : effectiveProjectId ? (
              <p className="mt-1.5 font-ui text-xs font-medium text-ink/75">
                Last opened project is linked in Current Project &amp; Documents.
              </p>
            ) : (
              <p className="mt-1.5 font-ui text-xs font-medium text-ink/70">
                No active project selected. Create or open a project to unlock project links.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Pinned Footer */}
      <div className="shrink-0 space-y-2.5 pt-3 border-t-[1.5px] border-ink/15">
        {(!collapsed || isMobile) && (
          <div className="rounded-md border-[1.5px] border-ink/25 bg-cream px-3 py-2">
            <p className="font-ui text-[11px] font-semibold leading-snug text-ink/80">
              &ldquo;Extract what is stated. Expose what is uncertain. Never
              invent what is missing.&rdquo;
            </p>
          </div>
        )}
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
