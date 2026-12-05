import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileEdit,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderOpen,
  GitBranch,
  HelpCircle,
  History,
  LayoutDashboard,
  LayoutTemplate,
  Menu,
  MessageSquareQuote,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { SampleDataBadge } from "@/components/brand/Sticker";
import { PaperClipObj } from "@/components/brand/FreelancerObjects";
import { BAKERY_PROJECT, type BriefProject } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

export type AppSectionId =
  | "dashboard"
  | "projects"
  | "overview"
  | "history"
  | "workspace"
  | "clarifications"
  | "brief"
  | "documents"
  | "templates"
  | "pdf-editor"
  | "exports"
  | "versions"
  | "team"
  | "settings";

interface NavGroup {
  heading: string;
  items: {
    id: AppSectionId;
    label: string;
    to: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[];
}

interface AppShellProps {
  activeSection: AppSectionId;
  project?: BriefProject;
  pageTitle: string;
  pageDescription: string;
  breadcrumbLabel: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  project = BAKERY_PROJECT,
  pageTitle,
  pageDescription,
  breadcrumbLabel,
  primaryAction,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const { pathname } = useLocation();

  const navGroups: NavGroup[] = [
    {
      heading: "MAIN WORKSPACE",
      items: [
        {
          id: "dashboard",
          label: "Dashboard",
          to: "/app/dashboard",
          icon: LayoutDashboard,
        },
        {
          id: "projects",
          label: "All Projects",
          to: "/app/projects",
          icon: FolderKanban,
        },
        {
          id: "history",
          label: "Analysis History",
          to: "/app/history",
          icon: History,
        },
      ],
    },
    ...(project
      ? [
          {
            heading: "CURRENT PROJECT",
            items: [
              {
                id: "overview" as AppSectionId,
                label: "Project Overview",
                to: `/app/projects/${project.id}`,
                icon: FolderOpen,
              },
              {
                id: "workspace" as AppSectionId,
                label: "Requirement Workspace",
                to: `/app/workspace/${project.id}`,
                icon: Sparkles,
              },
              {
                id: "clarifications" as AppSectionId,
                label: "Clarification Centre",
                to: `/app/clarifications/${project.id}`,
                icon: MessageSquareQuote,
              },
              {
                id: "brief" as AppSectionId,
                label: "Brief Studio",
                to: `/app/brief/${project.id}`,
                icon: FileText,
              },
            ],
          },
        ]
      : []),
    {
      heading: "DOCUMENTS",
      items: [
        {
          id: "documents",
          label: "Document Studio",
          to: `/app/documents/${project.id}`,
          icon: FileEdit,
        },
        {
          id: "templates",
          label: "Template Gallery",
          to: "/app/templates",
          icon: LayoutTemplate,
        },
        {
          id: "pdf-editor",
          label: "Advanced PDF Editor",
          to: `/app/pdf-editor/${project.id}`,
          icon: FileSpreadsheet,
        },
        {
          id: "exports",
          label: "Export Centre",
          to: "/app/exports",
          icon: Download,
        },
        {
          id: "versions",
          label: "Version History",
          to: `/app/documents/${project.id}/versions`,
          icon: GitBranch,
        },
      ],
    },
    {
      heading: "WORKSPACE",
      items: [
        {
          id: "team",
          label: "Collaboration & Members",
          to: "/app/team",
          icon: Users,
        },
      ],
    },
    {
      heading: "PREFERENCES",
      items: [
        {
          id: "settings",
          label: "Settings",
          to: "/app/settings",
          icon: Settings,
        },
      ],
    },
  ];

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between overflow-y-auto p-3.5">
      <div>
        {/* Brand header */}
        <div className="flex items-center justify-between gap-2 pb-4 border-b-[1.5px] border-ink/15">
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
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink/25 bg-cream text-ink hover:border-ink hover:bg-haldi transition-colors"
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
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border-2 border-ink bg-haldi text-ink shadow-sticker"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav aria-label="Application navigation" className="mt-4 space-y-4">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              {(!collapsed || isMobile) && (
                <p className="px-2 pb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink/55">
                  {group.heading}
                </p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    aria-current={isActive ? "page" : undefined}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 font-ui text-[12px] font-bold uppercase tracking-wide transition-all",
                      isActive
                        ? "border-2 border-ink bg-haldi text-ink shadow-btn"
                        : "border-[1.5px] border-transparent text-ink/80 hover:border-ink/25 hover:bg-cream hover:text-ink",
                      collapsed && !isMobile && "justify-center px-2"
                    )}
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    {(!collapsed || isMobile) && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Subtle Project Context Area */}
        {(!collapsed || isMobile) && (
          <div className="mt-6 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-sticker">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                ACTIVE PROJECT
              </span>
              <SampleDataBadge />
            </div>
            <p className="mt-1.5 font-display text-lg uppercase leading-tight text-ink">
              {project.name}
            </p>
            <p className="mt-0.5 font-ui text-xs font-medium text-ink/75">
              {project.clientName}
            </p>
            <div className="mt-2.5 flex items-center justify-between border-t border-ink/15 pt-2 font-mono text-[10px] font-semibold text-ink/70">
              <span>Source: {project.source.id}</span>
              <span>{project.requirements.length} Reqs</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Philosophy + Back to Website */}
      <div className="space-y-2.5 pt-4 border-t-[1.5px] border-ink/15">
        {(!collapsed || isMobile) && (
          <div className="rounded-md border-[1.5px] border-ink/25 bg-cream px-3 py-2.5">
            <p className="font-ui text-[11px] font-semibold leading-snug text-ink/80">
              &ldquo;Extract what is stated. Expose what is uncertain. Never
              invent what is missing.&rdquo;
            </p>
          </div>
        )}
        <Link
          to="/"
          onClick={() => setMobileNavOpen(false)}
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

  return (
    <div className="relative z-[1] flex min-h-screen w-full text-ink">
      {/* Desktop / Tablet Persistent Sidebar */}
      <aside
        className={cn(
          "hidden md:flex shrink-0 flex-col border-r-2 border-ink bg-cream-2/95 transition-[width] duration-200 sticky top-0 h-screen",
          sidebarCollapsed ? "w-[74px]" : "w-[258px]"
        )}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

      {/* Mobile / Small-Tablet Slide-over Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="App navigation"
        >
          <div
            className="fixed inset-0 bg-ink/45"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[272px] flex-col border-r-2 border-ink bg-cream-2 shadow-card">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-[64px] items-center justify-between gap-3 border-b-2 border-ink bg-cream/95 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-haldi text-ink shadow-sticker md:hidden"
            >
              <Menu size={18} />
            </button>

            {/* Breadcrumb */}
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 font-ui text-xs sm:text-[13px]"
            >
              <Link
                to="/app/dashboard"
                className="font-semibold text-ink/70 hover:text-ink transition-colors truncate"
              >
                BriefReady App
              </Link>
              <ChevronRight
                size={14}
                className="shrink-0 text-ink/45"
                aria-hidden="true"
              />
              {activeSection !== "dashboard" && (
                <>
                  <span className="hidden sm:inline font-semibold text-ink/70 truncate">
                    {project.name}
                  </span>
                  <ChevronRight
                    size={14}
                    className="hidden sm:inline shrink-0 text-ink/45"
                    aria-hidden="true"
                  />
                </>
              )}
              <span className="font-bold text-ink truncate">
                {breadcrumbLabel}
              </span>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Local Mode Indicator */}
            <span
              title="Frontend UI prototype running with static mock data. No backend or live AI connected."
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink"
            >
              <span className="h-2 w-2 rounded-full bg-neem border border-ink" />
              <span className="hidden sm:inline">LOCAL MODE · UI PROTOTYPE</span>
              <span className="sm:hidden">LOCAL</span>
            </span>

            {/* Help Button */}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="About this prototype and BriefReady philosophy"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi transition-colors"
            >
              <HelpCircle size={17} />
            </button>

            {/* Profile Dropdown (Visual Prototype Only) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ink bg-cream-2 pl-1 pr-2.5 py-1 hover:bg-haldi transition-colors"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-ink bg-mor font-ui text-xs font-bold text-ink">
                  AM
                </span>
                <span className="hidden lg:inline font-ui text-xs font-bold text-ink">
                  Aarav Mehta
                </span>
                <ChevronDown size={13} className="text-ink/70" />
              </button>

              {profileOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setProfileOpen(false)}
                  />
                  <div
                    role="menu"
                    className="absolute right-0 z-20 mt-2 w-60 rounded-lg border-2 border-ink bg-cream p-3 shadow-card"
                  >
                    <div className="border-b border-ink/15 pb-2.5">
                      <p className="font-ui text-xs font-bold text-ink">
                        Aarav Mehta
                      </p>
                      <p className="font-ui text-[11px] text-ink/70">
                        Independent Product Studio · Prototype Profile
                      </p>
                    </div>
                    <div className="mt-2 space-y-1">
                      <Link
                        to="/app/dashboard"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-md px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                      >
                        Switch Project (Dashboard)
                      </Link>
                      <Link
                        to="/app/workspace/bakery-website"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-md px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                      >
                        Open Bakery Website
                      </Link>
                      <Link
                        to="/"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-md px-2.5 py-1.5 font-ui text-xs font-semibold text-ink/80 hover:bg-cream-2"
                      >
                        Exit to Marketing Website
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {/* Page Header */}
          <div className="mb-6 flex flex-col gap-4 border-b-[1.5px] border-ink/15 pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/65">
                  {pathname}
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl uppercase leading-none tracking-tight text-ink">
                {pageTitle}
              </h1>
              <p className="mt-1.5 max-w-[720px] font-ui text-sm font-medium text-ink/80">
                {pageDescription}
              </p>
            </div>
            {primaryAction && (
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                {primaryAction}
              </div>
            )}
          </div>

          {children}
        </main>
      </div>

      {/* Help / Philosophy Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
        >
          <div className="relative w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <PaperClipObj className="pointer-events-none absolute -top-4 right-8 h-8 w-5 rotate-12" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  <ShieldCheck size={12} /> PHASE 1 FRONTEND PROTOTYPE
                </span>
                <h2
                  id="help-modal-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  HOW BRIEFREADY WORKS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 text-ink hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 space-y-3 font-ui text-sm text-ink/85">
              <p className="rounded-md border-[1.5px] border-ink bg-cream-2 p-3 font-semibold text-ink">
                &ldquo;Extract what is stated. Expose what is uncertain. Never
                invent what is missing.&rdquo;
              </p>
              <p>
                Every requirement in this workspace is classified into one of
                four explicit states: <strong>CONFIRMED</strong> (Green),{" "}
                <strong>UNCLEAR</strong> (Amber), <strong>MISSING</strong>{" "}
                (Neutral grey), and <strong>CONFLICTING</strong> (Coral).
              </p>
              <p className="text-xs text-ink/70">
                Note: This Phase 1 build is a frontend UI prototype using shared
                static mock data (Bakery Website · SRC-001). Local edits and
                checklists update component state in your browser without
                calling external AI or backend APIs.
              </p>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="br-btn br-btn-haldi px-5 py-2.5"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
