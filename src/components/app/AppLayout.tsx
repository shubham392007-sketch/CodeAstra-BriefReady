import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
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
import { useAuth } from "@/context/AuthContext";
import { useProjects } from "@/context/ProjectContext";
import {
  fetchSessionUser,
  loginUser,
  logoutUser,
  registerUser,
} from "@/lib/api";
import { isSupabaseBrowserConfigured } from "@/lib/supabaseClient";
import type { WorkspaceUser } from "@/data/appTypes";
import { cn } from "@/lib/utils";
import type { AppSectionId } from "./navigationConfig";
import {
  AppLayoutContext,
  useAppLayoutContext,
  type AppHeaderConfig,
  type AppLayoutContextValue,
  type NavigationGuardHandler,
} from "./appLayoutContext";

export type { AppHeaderConfig, NavigationGuardHandler };
export { useAppLayoutContext };

class AppRouteErrorBoundary extends React.Component<
  { resetKey: string; children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { resetKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-6 shadow-card">
          <h2 className="font-display text-2xl uppercase text-ink">
            Page Render Error
          </h2>
          <p className="mt-1 font-ui text-xs font-medium text-ink/85">
            {this.state.error.message}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="br-btn br-btn-haldi px-4 py-2 text-xs"
            >
              Retry View
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="br-btn br-btn-ghost px-4 py-2 text-xs"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// NavigationGuardHandler and useAppLayoutContext imported from ./appLayoutContext

interface StaticNavItem {
  id: AppSectionId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  requiresProject?: boolean;
  resolveTo: (projectId: string | null) => string;
}

interface StaticNavGroup {
  heading: string;
  items: StaticNavItem[];
}

const STATIC_NAV_GROUPS: StaticNavGroup[] = [
  {
    heading: "MAIN WORKSPACE",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        resolveTo: () => "/app/dashboard",
      },
      {
        id: "projects",
        label: "All Projects",
        icon: FolderKanban,
        resolveTo: () => "/app/projects",
      },
      {
        id: "history",
        label: "Analysis History",
        icon: History,
        resolveTo: () => "/app/history",
      },
    ],
  },
  {
    heading: "CURRENT PROJECT",
    items: [
      {
        id: "overview",
        label: "Project Overview",
        icon: FolderOpen,
        requiresProject: true,
        resolveTo: (pid) => (pid ? `/app/projects/${pid}` : "/app/projects"),
      },
      {
        id: "workspace",
        label: "Requirement Workspace",
        icon: Sparkles,
        requiresProject: true,
        resolveTo: (pid) => (pid ? `/app/workspace/${pid}` : "/app/projects"),
      },
      {
        id: "clarifications",
        label: "Clarification Centre",
        icon: MessageSquareQuote,
        requiresProject: true,
        resolveTo: (pid) =>
          pid ? `/app/clarifications/${pid}` : "/app/projects",
      },
      {
        id: "brief",
        label: "Brief Studio",
        icon: FileText,
        requiresProject: true,
        resolveTo: (pid) => (pid ? `/app/brief/${pid}` : "/app/projects"),
      },
    ],
  },
  {
    heading: "DOCUMENTS",
    items: [
      {
        id: "documents",
        label: "Document Studio",
        icon: FileEdit,
        requiresProject: false,
        resolveTo: (pid) =>
          pid ? `/app/projects/${pid}/documents` : "/app/documents",
      },
      {
        id: "templates",
        label: "Template Gallery",
        icon: LayoutTemplate,
        resolveTo: () => "/app/templates",
      },
      {
        id: "pdf-editor",
        label: "Advanced PDF Editor",
        icon: FileSpreadsheet,
        requiresProject: false,
        resolveTo: (pid) => (pid ? `/app/pdf-editor/${pid}` : "/app/pdf-editor"),
      },
      {
        id: "exports",
        label: "Export Centre",
        icon: Download,
        resolveTo: () => "/app/exports",
      },
      {
        id: "versions",
        label: "Version History",
        icon: GitBranch,
        requiresProject: false,
        resolveTo: (pid) =>
          pid ? `/app/documents/${pid}/versions` : "/app/versions",
      },
    ],
  },
  {
    heading: "WORKSPACE",
    items: [
      {
        id: "team",
        label: "Collaboration & Members",
        icon: Users,
        resolveTo: () => "/app/team",
      },
    ],
  },
  {
    heading: "PREFERENCES",
    items: [
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
        resolveTo: () => "/app/settings",
      },
    ],
  },
];

const SIDEBAR_COLLAPSE_KEY = "briefready.sidebar.collapsed";

export const AppLayout: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionUser, setSessionUser] = useState<WorkspaceUser | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  const [headerConfig, setHeaderConfigState] = useState<AppHeaderConfig>({
    activeSection: "dashboard",
    project: null,
    breadcrumbLabel: "Workspace",
  });

  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navigationGuardRef = useRef<NavigationGuardHandler | null>(null);

  const registerNavigationGuard = useCallback(
    (guard: NavigationGuardHandler | null) => {
      navigationGuardRef.current = guard;
    },
    []
  );

  const guardNavigation = useCallback((proceed: () => void) => {
    const guard = navigationGuardRef.current;
    if (guard && guard.hasUnsavedChanges()) {
      guard.requestNavigation(proceed);
    } else {
      proceed();
    }
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);
  const { user: supabaseUser, signOut } = useAuth();
  const {
    projects,
    activeProject,
    activeProjectId,
    setActiveProjectId,
    setActiveProjectDirect,
  } = useProjects();

  const setHeaderConfig = useCallback(
    (next: AppHeaderConfig) => {
      setHeaderConfigState((prev) => {
        if (
          prev.activeSection === next.activeSection &&
          prev.breadcrumbLabel === next.breadcrumbLabel &&
          (prev.project?.id ?? null) === (next.project?.id ?? null)
        ) {
          return prev;
        }
        return next;
      });
      if (next.project) {
        setActiveProjectDirect(next.project);
      }
    },
    [setActiveProjectDirect]
  );

  // Fetch session profile once per auth state (never on every route transition)
  useEffect(() => {
    let mounted = true;
    setUserLoading(true);
    fetchSessionUser()
      .then((u) => {
        if (mounted) setSessionUser(u);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setUserLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [supabaseUser?.id]);

  const toggleCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const effectiveProject = headerConfig.project ?? activeProject;
  const effectiveProjectId = effectiveProject?.id ?? activeProjectId ?? null;

  const navGroups = useMemo(() => STATIC_NAV_GROUPS, []);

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
      setSessionUser(nextUser);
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
    guardNavigation(async () => {
      try {
        window.sessionStorage.removeItem("briefready_active_project_id");
      } catch {
        // ignore
      }
      setProfileOpen(false);
      await signOut().catch(() => undefined);
      await logoutUser().catch(() => undefined);
      setSessionUser(null);
      if (isSupabaseBrowserConfigured) {
        navigate("/login", { replace: true });
        return;
      }
      const fresh = await fetchSessionUser().catch(() => null);
      setSessionUser(fresh);
      navigate("/login", { replace: true });
    });
  };

  const initials =
    sessionUser?.displayName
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
              onClick={toggleCollapse}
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
                const isActive = headerConfig.activeSection === item.id;
                const needsProject =
                  Boolean(item.requiresProject) && !effectiveProjectId;
                const target = item.resolveTo(effectiveProjectId);
                return (
                  <Link
                    key={item.id}
                    to={target}
                    onClick={(e) => {
                      if (needsProject) {
                        e.preventDefault();
                        setProjectPickerOpen(true);
                        return;
                      }
                      setMobileNavOpen(false);
                    }}
                    aria-current={isActive ? "page" : undefined}
                    aria-disabled={needsProject || undefined}
                    title={
                      collapsed && !isMobile
                        ? needsProject
                          ? `${item.label} (Select a project)`
                          : item.label
                        : undefined
                    }
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 font-ui text-[12px] font-bold uppercase tracking-wide transition-colors",
                      isActive
                        ? "border-2 border-ink bg-haldi text-ink shadow-btn"
                        : needsProject
                        ? "border-[1.5px] border-transparent text-ink/45 hover:border-ink/20 hover:bg-cream/70"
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

        {/* Active Project Context Area (dimensionally stable) */}
        {(!collapsed || isMobile) && (
          <div className="mt-6 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-sticker">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                ACTIVE PROJECT
              </span>
              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setProjectPickerOpen(true)}
                  className="font-mono text-[10px] font-bold uppercase text-jamun hover:underline"
                >
                  Switch
                </button>
              )}
            </div>
            {effectiveProject ? (
              <>
                <p className="mt-1.5 font-display text-lg uppercase leading-tight text-ink truncate">
                  {effectiveProject.name}
                </p>
                <p className="mt-0.5 font-ui text-xs font-medium text-ink/75 truncate">
                  {effectiveProject.client_name ||
                    effectiveProject.category ||
                    "Active workspace"}
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-ink/15 pt-2 font-mono text-[10px] font-semibold text-ink/70">
                  <span>
                    {effectiveProject.processing_config?.processing_mode ===
                    "online"
                      ? "Online (Sarvam)"
                      : "Offline (Ollama)"}
                  </span>
                  <span>{effectiveProject.source_count} Sources</span>
                </div>
              </>
            ) : (
              <p className="mt-1.5 font-ui text-xs font-medium text-ink/70">
                No active project selected. Create or open a project to manage
                inputs.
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
        <button
          type="button"
          onClick={() => void handleLogout()}
          title="Log Out"
          className={cn(
            "flex w-full items-center gap-2 rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-bold uppercase tracking-wide text-ink hover:bg-haldi transition-colors",
            collapsed && !isMobile && "justify-center px-2"
          )}
        >
          <LogOut size={15} className="shrink-0" />
          {(!collapsed || isMobile) && <span>Log Out</span>}
        </button>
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

  const layoutCtx = useMemo<AppLayoutContextValue>(
    () => ({
      insideLayout: true,
      setHeaderConfig,
      registerNavigationGuard,
      guardNavigation,
    }),
    [setHeaderConfig, registerNavigationGuard, guardNavigation]
  );

  return (
    <AppLayoutContext.Provider value={layoutCtx}>
      <div
        className={cn(
          "relative z-[1] flex w-full text-ink",
          pathname.startsWith("/app/pdf-editor/doc_")
            ? "h-[100dvh] overflow-hidden"
            : "min-h-screen"
        )}
      >
        <aside
          className={cn(
            "hidden md:flex shrink-0 flex-col border-r-2 border-ink bg-cream-2/95 transition-[width] duration-200 sticky top-0 h-screen",
            sidebarCollapsed ? "w-[64px]" : "w-[258px]"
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

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header
            className={cn(
              "sticky top-0 z-30 flex shrink-0 items-center justify-between gap-3 border-b border-ink/20 bg-cream/95 px-4 sm:px-6",
              pathname.startsWith("/app/pdf-editor/doc_")
                ? "h-9"
                : "h-[64px] border-b-2 border-ink lg:px-8"
            )}
          >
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
                {effectiveProject && (
                  <>
                    <Link
                      to={`/app/projects/${effectiveProject.id}`}
                      className="hidden sm:inline font-semibold text-ink/70 hover:text-ink truncate"
                    >
                      {effectiveProject.name}
                    </Link>
                    <ChevronRight
                      size={14}
                      className="hidden sm:inline shrink-0 text-ink/45"
                      aria-hidden="true"
                    />
                  </>
                )}
                <span className="font-bold text-ink truncate">
                  {headerConfig.breadcrumbLabel}
                </span>
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {effectiveProject?.processing_config && (
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full border border-ink",
                      effectiveProject.processing_config.processing_mode ===
                        "online"
                        ? "bg-mor"
                        : "bg-neem"
                    )}
                  />
                  <span className="hidden sm:inline">
                    {effectiveProject.processing_config.processing_mode ===
                    "online"
                      ? "ONLINE · SARVAM"
                      : "OFFLINE · OLLAMA"}
                  </span>
                  <span className="sm:hidden">
                    {effectiveProject.processing_config.processing_mode.toUpperCase()}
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

              {/* Dimensionally stable profile chip */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  className="inline-flex h-9 min-w-[52px] lg:min-w-[144px] items-center justify-between gap-2 rounded-full border-[1.5px] border-ink bg-cream-2 pl-1 pr-2.5 py-1 hover:bg-haldi transition-colors"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-mor font-ui text-xs font-bold text-ink">
                    {userLoading ? "··" : initials}
                  </span>
                  <span className="hidden lg:inline font-ui text-xs font-bold text-ink truncate max-w-[96px]">
                    {userLoading
                      ? "Loading..."
                      : sessionUser?.displayName || "Workspace"}
                  </span>
                  <ChevronDown size={13} className="shrink-0 text-ink/70" />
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
                          {sessionUser?.displayName || "Local Workspace"}
                        </p>
                        <p className="font-mono text-[10px] text-ink/70 truncate">
                          {sessionUser?.email || "Session active"}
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
                          onClick={() => void handleLogout()}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                        >
                          <LogOut size={13} />
                          <span>Log Out</span>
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

          <main
            className={
              pathname.startsWith("/app/pdf-editor/doc_")
                ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
                : "mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8"
            }
          >
            <AppRouteErrorBoundary resetKey={pathname}>
              <Outlet />
            </AppRouteErrorBoundary>
          </main>
        </div>
      </div>

      {/* Project Selector Modal */}
      {projectPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Select active project"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-5 shadow-card">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-ink/15">
              <h2 className="font-display text-2xl uppercase text-ink">
                SELECT ACTIVE PROJECT
              </h2>
              <button
                type="button"
                onClick={() => setProjectPickerOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
              {projects.length === 0 ? (
                <p className="font-ui text-xs text-ink/75 py-4 text-center">
                  No projects yet. Create a project to access project-scoped
                  workspaces.
                </p>
              ) : (
                projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      guardNavigation(() => {
                        setActiveProjectId(p.id);
                        setProjectPickerOpen(false);
                        navigate(`/app/projects/${p.id}`);
                      });
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md border-2 border-ink px-3 py-2.5 text-left transition-colors",
                      p.id === effectiveProjectId
                        ? "bg-haldi"
                        : "bg-white hover:bg-cream-2"
                    )}
                  >
                    <div className="min-w-0">
                      <p className="font-ui text-xs font-bold text-ink truncate">
                        {p.name}
                      </p>
                      <p className="font-mono text-[10px] text-ink/65 truncate">
                        {p.client_name || p.category} · {p.source_count} sources
                      </p>
                    </div>
                    <ChevronRight size={14} />
                  </button>
                ))
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Link
                to="/app/projects"
                onClick={() => setProjectPickerOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2 text-xs"
              >
                All Projects
              </Link>
            </div>
          </div>
        </div>
      )}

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
                Ollama) configuration and preserves all sources, extracted
                requirements, documents, templates, versions, and exports.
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
              <button
                type="submit"
                className="br-btn br-btn-haldi w-full py-2.5"
              >
                {authMode === "register" ? "Create & Switch" : "Sign In"}
              </button>
            </form>
          </div>
        </div>
      )}
    </AppLayoutContext.Provider>
  );
};
