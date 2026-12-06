import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
  LogIn,
  LogOut,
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
import { PaperClipObj } from "@/components/brand/FreelancerObjects";
import {
  fetchSessionUser,
  loginUser,
  logoutUser,
  registerUser,
} from "@/lib/api";
import type { RealProject, WorkspaceUser } from "@/data/appTypes";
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
  project?: RealProject | null;
  pageTitle: string;
  pageDescription: string;
  breadcrumbLabel: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  project = null,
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
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<WorkspaceUser | null>(null);

  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    fetchSessionUser()
      .then((u) => {
        if (mounted) setUser(u);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pathname]);

  const projectId = project?.id;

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
    ...(projectId
      ? [
          {
            heading: "CURRENT PROJECT",
            items: [
              {
                id: "overview" as AppSectionId,
                label: "Project Overview",
                to: `/app/projects/${projectId}`,
                icon: FolderOpen,
              },
              {
                id: "workspace" as AppSectionId,
                label: "Requirement Workspace",
                to: `/app/workspace/${projectId}`,
                icon: Sparkles,
              },
              {
                id: "clarifications" as AppSectionId,
                label: "Clarification Centre",
                to: `/app/clarifications/${projectId}`,
                icon: MessageSquareQuote,
              },
              {
                id: "brief" as AppSectionId,
                label: "Brief Studio",
                to: `/app/brief/${projectId}`,
                icon: FileText,
              },
            ],
          },
        ]
      : []),
    {
      heading: "DOCUMENTS",
      items: [
        ...(projectId
          ? [
              {
                id: "documents" as AppSectionId,
                label: "Document Studio",
                to: `/app/documents/${projectId}`,
                icon: FileEdit,
              },
            ]
          : []),
        {
          id: "templates",
          label: "Template Gallery",
          to: "/app/templates",
          icon: LayoutTemplate,
        },
        ...(projectId
          ? [
              {
                id: "pdf-editor" as AppSectionId,
                label: "Advanced PDF Editor",
                to: `/app/pdf-editor/${projectId}`,
                icon: FileSpreadsheet,
              },
            ]
          : []),
        {
          id: "exports",
          label: "Export Centre",
          to: "/app/exports",
          icon: Download,
        },
        ...(projectId
          ? [
              {
                id: "versions" as AppSectionId,
                label: "Version History",
                to: `/app/documents/${projectId}/versions`,
                icon: GitBranch,
              },
            ]
          : []),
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

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const nextUser =
        authMode === "register"
          ? await registerUser({
              email: authEmail,
              password: authPassword,
              display_name: authName || undefined,
            })
          : await loginUser({
              email: authEmail,
              password: authPassword,
            });
      setUser(nextUser);
      setAuthModalOpen(false);
      setAuthEmail("");
      setAuthPassword("");
      setAuthName("");
      navigate("/app/dashboard");
      window.location.reload();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Authentication failed."
      );
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    const fresh = await fetchSessionUser();
    setUser(fresh);
    setProfileOpen(false);
    navigate("/app/dashboard");
    window.location.reload();
  };

  const initials =
    user?.displayName
      ?.split(/\s+/)
      .map((s) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BR";

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col justify-between overflow-y-auto p-3.5">
      <div>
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

        {/* Active Project Context Area */}
        {(!collapsed || isMobile) && (
          <div className="mt-6 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-sticker">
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
            ) : (
              <p className="mt-1.5 font-ui text-xs font-medium text-ink/70">
                No active project selected. Create or open a project to manage inputs.
              </p>
            )}
          </div>
        )}
      </div>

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
      <aside
        className={cn(
          "hidden md:flex shrink-0 flex-col border-r-2 border-ink bg-cream-2/95 transition-[width] duration-200 sticky top-0 h-screen",
          sidebarCollapsed ? "w-[74px]" : "w-[258px]"
        )}
      >
        {renderSidebarContent(sidebarCollapsed, false)}
      </aside>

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

      <div className="flex min-w-0 flex-1 flex-col">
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
              {project && (
                <>
                  <Link
                    to={`/app/projects/${project.id}`}
                    className="hidden sm:inline font-semibold text-ink/70 hover:text-ink truncate"
                  >
                    {project.name}
                  </Link>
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
            {project?.processing_config && (
              <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full border border-ink",
                    project.processing_config.processing_mode === "online"
                      ? "bg-mor"
                      : "bg-neem"
                  )}
                />
                <span className="hidden sm:inline">
                  {project.processing_config.processing_mode === "online"
                    ? "ONLINE · SARVAM"
                    : "OFFLINE · OLLAMA"}
                </span>
                <span className="sm:hidden">
                  {project.processing_config.processing_mode.toUpperCase()}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="About BriefReady"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi transition-colors"
            >
              <HelpCircle size={17} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ink bg-cream-2 pl-1 pr-2.5 py-1 hover:bg-haldi transition-colors"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-ink bg-mor font-ui text-xs font-bold text-ink">
                  {initials}
                </span>
                <span className="hidden lg:inline font-ui text-xs font-bold text-ink">
                  {user?.displayName || "Workspace"}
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
                    className="absolute right-0 z-20 mt-2 w-64 rounded-lg border-2 border-ink bg-cream p-3 shadow-card"
                  >
                    <div className="border-b border-ink/15 pb-2.5">
                      <p className="font-ui text-xs font-bold text-ink">
                        {user?.displayName || "Local Workspace"}
                      </p>
                      <p className="font-mono text-[10px] text-ink/70 truncate">
                        {user?.email || "Session active"}
                      </p>
                    </div>
                    <div className="mt-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setAuthModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                      >
                        <LogIn size={13} />
                        <span>Sign In / Switch Account</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                      >
                        <LogOut size={13} />
                        <span>New Workspace Session</span>
                      </button>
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

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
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

      {/* Help Modal */}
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
                  <ShieldCheck size={12} /> BRIEFREADY WORKSPACE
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <div className="mt-4 space-y-3 font-ui text-sm text-ink/85">
              <p className="rounded-md border-[1.5px] border-ink bg-cream-2 p-3 font-semibold text-ink">
                &ldquo;Extract what is stated. Expose what is uncertain. Never
                invent what is missing.&rdquo;
              </p>
              <p className="text-xs text-ink/80">
                Each project stores its own Online (Sarvam AI) or Offline (Local
                Ollama · qwen3:8b) configuration and preserves all pasted client
                messages and uploaded documents in SQLite + local disk storage.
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

      {/* Account / Ownership Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="auth-modal-title"
                className="font-display text-2xl uppercase text-ink"
              >
                {authMode === "register" ? "CREATE ACCOUNT" : "SIGN IN"}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close account modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className={cn(
                  "rounded border-[1.5px] border-ink py-1.5 font-ui text-xs font-bold uppercase",
                  authMode === "register" ? "bg-haldi" : "bg-white"
                )}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("login")}
                className={cn(
                  "rounded border-[1.5px] border-ink py-1.5 font-ui text-xs font-bold uppercase",
                  authMode === "login" ? "bg-haldi" : "bg-white"
                )}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
              {authMode === "register" && (
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                    DISPLAY NAME
                  </label>
                  <input
                    type="text"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
                  />
                </div>
              )}
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  EMAIL ADDRESS
                </label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  PASSWORD
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
                />
              </div>
              {authError && (
                <p className="rounded border border-ink bg-[#FFD9C2] p-2 font-ui text-xs font-bold text-ink">
                  {authError}
                </p>
              )}
              <button type="submit" className="br-btn br-btn-haldi w-full py-2.5">
                {authMode === "register" ? "Create & Switch" : "Sign In"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
