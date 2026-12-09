import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAppLayoutContext } from "./appLayoutContext";
import {
  ChevronDown,
  ChevronRight,
  HelpCircle,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppSidebar } from "@/components/app/AppSidebar";
import type { AppSectionId } from "@/components/app/navigationConfig";
import { PaperClipObj } from "@/components/brand/FreelancerObjects";
import {
  fetchSessionUser,
  loginUser,
  logoutUser,
  registerUser,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import {
  isSupabaseBrowserConfigured,
  supabase,
} from "@/lib/supabaseClient";
import type { RealProject, WorkspaceUser } from "@/data/appTypes";
import { cn } from "@/lib/utils";

export type { AppSectionId };

const ACTIVE_PROJECT_KEY = "briefready_active_project_id";

interface AppShellProps {
  activeSection: AppSectionId;
  project?: RealProject | null;
  pageTitle: string;
  pageDescription: string;
  breadcrumbLabel: string;
  primaryAction?: React.ReactNode;
  hidePageHeader?: boolean;
  children: React.ReactNode;
}

const EmbeddedAppShell: React.FC<AppShellProps> = ({
  activeSection,
  project = null,
  pageTitle,
  pageDescription,
  breadcrumbLabel,
  primaryAction,
  hidePageHeader = false,
  children,
}) => {
  const { setHeaderConfig } = useAppLayoutContext();
  const { pathname } = useLocation();
  const projectId = project?.id ?? null;

  useEffect(() => {
    setHeaderConfig({
      activeSection,
      project,
      breadcrumbLabel,
    });
  }, [setHeaderConfig, activeSection, projectId, breadcrumbLabel]);

  return (
    <>
      {!hidePageHeader && (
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
      )}
      {children}
    </>
  );
};

export const AppShell: React.FC<AppShellProps> = (props) => {
  const { insideLayout } = useAppLayoutContext();
  if (insideLayout) {
    return <EmbeddedAppShell {...props} />;
  }
  return <StandaloneAppShell {...props} />;
};

const StandaloneAppShell: React.FC<AppShellProps> = ({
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
  const { user: authUser } = useAuth();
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
  }, [pathname, authUser?.id]);

  const [rememberedProjectId, setRememberedProjectId] = useState<string | null>(
    () => {
      try {
        return window.sessionStorage.getItem(ACTIVE_PROJECT_KEY);
      } catch {
        return null;
      }
    }
  );

  useEffect(() => {
    if (project?.id) {
      setRememberedProjectId(project.id);
      try {
        window.sessionStorage.setItem(ACTIVE_PROJECT_KEY, project.id);
      } catch {
        // ignore storage errors
      }
    }
  }, [project?.id]);

  const effectiveProjectId = project?.id ?? rememberedProjectId;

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
    try {
      window.sessionStorage.removeItem(ACTIVE_PROJECT_KEY);
    } catch {
      // ignore storage errors
    }
    if (isSupabaseBrowserConfigured && supabase) {
      await supabase.auth.signOut().catch(() => undefined);
      await logoutUser().catch(() => undefined);
      setUser(null);
      setProfileOpen(false);
      navigate("/login", { replace: true });
      return;
    }
    await logoutUser();
    const fresh = await fetchSessionUser();
    setUser(fresh);
    setProfileOpen(false);
    navigate("/app/dashboard");
    window.location.reload();
  };

  const effectiveDisplayName =
    user?.displayName ||
    (typeof authUser?.user_metadata?.full_name === "string" &&
    authUser.user_metadata.full_name.trim()
      ? authUser.user_metadata.full_name.trim()
      : authUser?.email?.split("@")[0]) ||
    undefined;

  const effectiveEmail = user?.email || authUser?.email || undefined;

  const initials =
    effectiveDisplayName
      ?.split(/\s+/)
      .map((s) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BR";

  return (
    <div className="relative z-[1] flex min-h-screen w-full text-ink">
      <aside
        className={cn(
          "hidden md:flex shrink-0 flex-col border-r-2 border-ink bg-cream-2/95 transition-[width] duration-200 sticky top-0 h-screen",
          sidebarCollapsed ? "w-[74px]" : "w-[258px]"
        )}
      >
        <AppSidebar
          activeSection={activeSection}
          project={project}
          effectiveProjectId={effectiveProjectId}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        />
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
            <AppSidebar
              activeSection={activeSection}
              project={project}
              effectiveProjectId={effectiveProjectId}
              collapsed={false}
              isMobile
              onCloseMobile={() => setMobileNavOpen(false)}
            />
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
                  {effectiveDisplayName || "Workspace"}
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
                        {effectiveDisplayName || "Local Workspace"}
                      </p>
                      <p className="font-mono text-[10px] text-ink/70 truncate">
                        {effectiveEmail || "Session active"}
                      </p>
                    </div>
                    <div className="mt-2 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          if (isSupabaseBrowserConfigured) {
                            void handleLogout();
                          } else {
                            setAuthModalOpen(true);
                          }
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
                        <span>
                          {isSupabaseBrowserConfigured
                            ? "Log Out"
                            : "New Workspace Session"}
                        </span>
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
