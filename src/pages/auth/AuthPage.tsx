import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import {
  BriefcaseBusiness,
  Building2,
  ArrowRight,
  KeyRound,
  Lock,
  Mail,
  User,
  UserPlus,
} from "lucide-react";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";
import { Logo } from "@/components/brand/Logo";
import { AuthCardShell } from "@/components/auth/AuthCardShell";
import { AuthField } from "@/components/auth/AuthField";
import {
  AuthIllustrationScene,
  type AuthFocusedField,
} from "@/components/auth/AuthIllustrationScene";
import {
  DeadlineCalendarSvg,
  FreelancerInvoiceSvg,
  ReviewStampSvg,
} from "@/components/auth/illustrations/FreelancerPaperwork";
import {
  PortfolioBoardSvg,
  SmallRulerSvg,
  StudioMarkerSvg,
} from "@/components/auth/illustrations/FreelancerStudioGear";
import { useAuth } from "@/context/AuthContext";
import {
  evaluatePasswordStrength,
  toSafeAuthErrorMessage,
  validateAuthForm,
} from "@/lib/authFormValidation";
import {
  INTENDED_SIGNUP_ROLE_STORAGE_KEY,
  POST_AUTH_NEXT_STORAGE_KEY,
  getDefaultDashboardForRole,
  isPathAllowedForRole,
  sanitizeReturnToPath,
} from "@/lib/routeGuardHelpers";
import {
  resendSignupVerificationEmail,
  sendPasswordRecoveryEmail,
  signInWithEmailPassword,
  signInWithGitHubOAuth,
  signInWithGoogleOAuth,
  signUpWithEmailPassword,
} from "@/lib/supabaseAuth";
import { supabase } from "@/lib/supabaseClient";
import { cn } from "@/lib/utils";

export type AuthMode =
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "verify";

type ActiveAuthAction = "email" | "google" | "github" | "demo" | null;

const DEMO_ACCOUNT_EMAIL = "shubham392007@gmail.com";
const DEMO_ACCOUNT_PASSWORD = "Shubham@392007";

type DemoAccount = {
  name: string;
  email: string;
  password: string;
  role: "freelancer" | "client";
};

const FREELANCER_DEMO_ACCOUNTS: DemoAccount[] = [
  {
    name: "Shubham Pokale",
    email: "shubham392007@gmail.com",
    password: DEMO_ACCOUNT_PASSWORD,
    role: "freelancer",
  },
  {
    name: "Rajveer Labde",
    email: "shub392007@gmail.com",
    password: DEMO_ACCOUNT_PASSWORD,
    role: "freelancer",
  },
];

const CLIENT_DEMO_ACCOUNTS: DemoAccount[] = [
  {
    name: "Om Ukarde",
    email: "shubhamprojectuse392007@gmail.com",
    password: DEMO_ACCOUNT_PASSWORD,
    role: "client",
  },
  {
    name: "Pranit Mali",
    email: "shubhamprojectuse2@gmail.com",
    password: DEMO_ACCOUNT_PASSWORD,
    role: "client",
  },
];

const DEMO_ACCOUNT_SECTIONS: Array<{
  id: "freelancer" | "client";
  title: string;
  badgeClass: string;
  hoverClass: string;
  Icon: typeof BriefcaseBusiness;
  accounts: DemoAccount[];
}> = [
  {
    id: "freelancer",
    title: "Freelancer Demo Accounts",
    badgeClass: "bg-haldi text-ink",
    hoverClass: "hover:bg-haldi/35",
    Icon: BriefcaseBusiness,
    accounts: FREELANCER_DEMO_ACCOUNTS,
  },
  {
    id: "client",
    title: "Client Demo Accounts",
    badgeClass: "bg-mor text-white",
    hoverClass: "hover:bg-mor/15",
    Icon: Building2,
    accounts: CLIENT_DEMO_ACCOUNTS,
  },
];

const GoogleIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const GitHubIcon: React.FC = () => (
  <svg
    aria-hidden="true"
    className="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="currentColor"
  >
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.02 11.02 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
  </svg>
);

export const AuthPage: React.FC<{ mode: AuthMode }> = ({ mode }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, profile, authError } = useAuth();
  const shouldReduce = useReducedMotion();

  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search]
  );

  const explicitNextParam = searchParams.get("next");
  const postAuthDestination = useMemo(() => {
    const fallback = getDefaultDashboardForRole(profile?.role);
    const candidate = sanitizeReturnToPath(explicitNextParam, fallback);
    if (profile?.role && !isPathAllowedForRole(candidate, profile.role)) {
      return fallback;
    }
    return candidate;
  }, [explicitNextParam, profile?.role]);

  const initialAccountType =
    searchParams.get("type") === "client" ? "client" : "freelancer";
  const [accountType, setAccountType] = useState<"freelancer" | "client">(
    initialAccountType
  );

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const parallaxX = useSpring(pointerX, { stiffness: 120, damping: 24 });
  const parallaxY = useSpring(pointerY, { stiffness: 120, damping: 24 });

  const handleStudioPointerMove = (e: React.MouseEvent<HTMLElement>) => {
    if (shouldReduce) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = ((e.clientX - rect.left) / rect.width - 0.5) * 14;
    const normY = ((e.clientY - rect.top) / rect.height - 0.5) * 10;
    pointerX.set(normX);
    pointerY.set(normY);
  };

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [focusedField, setFocusedField] = useState<AuthFocusedField>(null);
  const [activeAction, setActiveAction] = useState<ActiveAuthAction>(null);
  const [activeDemoEmail, setActiveDemoEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);
  const [resendingVerify, setResendingVerify] = useState(false);

  const submitting = activeAction !== null;

  useEffect(() => {
    setError(null);
    setNotice(null);
    setPendingVerifyEmail(null);
    setFocusedField(null);
    if (mode === "signup") {
      setAccountType(searchParams.get("type") === "client" ? "client" : "freelancer");
    }

    if (mode === "verify" && typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(
        window.location.hash.replace(/^#/, "")
      );
      const urlErr =
        searchParams.get("error_description") ||
        hashParams.get("error_description") ||
        searchParams.get("error") ||
        hashParams.get("error");
      if (urlErr) {
        setError(
          "Your email verification link is invalid or has expired. Request a new verification link below."
        );
      }
    }
  }, [mode]);

  useEffect(() => {
    if (
      !authLoading &&
      isAuthenticated &&
      (mode === "login" || mode === "signup")
    ) {
      navigate(postAuthDestination, { replace: true });
    }
  }, [authLoading, isAuthenticated, mode, navigate, postAuthDestination]);

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(password),
    [password]
  );

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const handleResendVerification = async () => {
    const targetEmail = (pendingVerifyEmail || email).trim();
    if (!targetEmail || resendingVerify) return;
    setError(null);
    setResendingVerify(true);
    try {
      await resendSignupVerificationEmail(targetEmail);
      setNotice(
        `Verification email re-sent to ${targetEmail}. Check your inbox and spam folder.`
      );
    } catch (err) {
      setError(toSafeAuthErrorMessage(err, "signup"));
    } finally {
      setResendingVerify(false);
    }
  };

  const handleDemoLogin = async (
    account: Pick<DemoAccount, "email" | "password"> = {
      email: DEMO_ACCOUNT_EMAIL,
      password: DEMO_ACCOUNT_PASSWORD,
    }
  ) => {
    if (activeAction !== null) return;
    setError(null);
    setNotice(null);
    setActiveAction("demo");
    setActiveDemoEmail(account.email);

    try {
      const data = await signInWithEmailPassword({
        email: account.email,
        password: account.password,
      });
      if (data.session && mode !== "login" && mode !== "signup") {
        navigate(postAuthDestination, { replace: true });
      }
    } catch (err) {
      setError(toSafeAuthErrorMessage(err, "login"));
    } finally {
      setActiveAction(null);
      setActiveDemoEmail(null);
    }
  };

  const handleOAuthStart = async (provider: "google" | "github") => {
    if (activeAction !== null) return;
    setError(null);
    setNotice(null);
    setActiveAction(provider);

    try {
      try {
        if (explicitNextParam) {
          window.sessionStorage.setItem(
            POST_AUTH_NEXT_STORAGE_KEY,
            postAuthDestination
          );
        } else {
          window.sessionStorage.removeItem(POST_AUTH_NEXT_STORAGE_KEY);
        }
        if (mode === "signup" && accountType === "client") {
          window.sessionStorage.setItem(
            INTENDED_SIGNUP_ROLE_STORAGE_KEY,
            "client"
          );
        } else {
          window.sessionStorage.removeItem(INTENDED_SIGNUP_ROLE_STORAGE_KEY);
        }
      } catch {
        // ignore storage errors
      }
      const result =
        provider === "google"
          ? await signInWithGoogleOAuth()
          : await signInWithGitHubOAuth();

      if (!result.url) {
        throw new Error("Missing OAuth redirect URL.");
      }
      // Supabase SDK handles the browser redirect; keep button disabled until navigation
    } catch (err) {
      setError(toSafeAuthErrorMessage(err, "oauth"));
      setActiveAction(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeAction !== null) return;

    setError(null);
    setNotice(null);

    if (mode !== "verify") {
      const validationError = validateAuthForm(mode, {
        fullName,
        email,
        password,
        confirmPassword,
      });
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    setActiveAction("email");

    try {
      if (mode === "signup") {
        const data = await signUpWithEmailPassword({
          email,
          password,
          fullName,
          accountType,
        });

        if (data.alreadyRegistered) {
          setError(
            "An account with this email is already registered (via Email, Google, or GitHub). Please sign in or reset your password."
          );
          return;
        }

        if (data.session) {
          navigate(
            accountType === "client" ? "/client/dashboard" : postAuthDestination,
            { replace: true }
          );
          return;
        }
        setPendingVerifyEmail(email.trim());
        setNotice(
          `Account created! Check your email inbox (and spam folder) to verify your ${accountType} account before signing in.`
        );
      } else if (mode === "login") {
        await signInWithEmailPassword({ email, password });
      } else if (mode === "forgot") {
        await sendPasswordRecoveryEmail(email);
        setNotice(
          "If an account exists for that email, we've sent password reset instructions. Check your inbox."
        );
      } else if (mode === "reset") {
        if (!supabase) {
          throw new Error("Supabase authentication is not configured.");
        }
        const { error: updateErr } = await supabase.auth.updateUser({
          password,
        });
        if (updateErr) throw updateErr;
        setNotice("Password updated! Redirecting to your workspace...");
        window.setTimeout(
          () => navigate(getDefaultDashboardForRole(profile?.role)),
          1200
        );
      }
    } catch (err) {
      setError(
        toSafeAuthErrorMessage(err, mode === "verify" ? "login" : mode)
      );
    } finally {
      setActiveAction(null);
    }
  };

  const copyMap: Record<
    AuthMode,
    { badge: string; stamp: string; heading: string; subtitle: string }
  > = {
    login: {
      badge: "BRIEFREADY WORKSPACE",
      stamp: "PRIVATE RLS",
      heading: "Welcome back.",
      subtitle:
        "Sign in to open your Freelancer Studio or Client Hiring Workspace.",
    },
    signup:
      accountType === "client"
        ? {
            badge: "CLIENT WORKSPACE",
            stamp: "HIRING PORTAL",
            heading: "Launch your client hiring studio.",
            subtitle:
              "Publish opportunities, discover vetted BriefReady freelancers, evaluate applications, and manage projects.",
          }
        : {
            badge: "FREELANCER WORKSPACE",
            stamp: "NEW STUDIO",
            heading: "Let's get your workspace ready.",
            subtitle:
              "Create your private space for turning client requests into clear project briefs.",
          },
    forgot: {
      badge: "ACCOUNT RECOVERY",
      stamp: "RESET LINK",
      heading: "Let's get you back in.",
      subtitle:
        "Enter your registered email address and we'll help you reset your password.",
    },
    reset: {
      badge: "ACCOUNT RECOVERY",
      stamp: "NEW PASSWORD",
      heading: "Set a fresh password.",
      subtitle:
        "Choose a strong new password for your BriefReady account.",
    },
    verify: {
      badge: "EMAIL VERIFICATION",
      stamp: "CONFIRMED",
      heading: "Email verification.",
      subtitle:
        "Confirm your email address to activate your BriefReady workspace.",
    },
  };

  const activeCopy = copyMap[mode];

  return (
    <div className="relative min-h-screen bg-cream text-ink flex flex-col">
      <GlobalDotGrid />

      <header className="relative z-10 border-b-2 border-ink bg-cream/95 px-4 sm:px-6 py-3.5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="inline-flex items-center gap-2">
              <Logo />
            </Link>
            <button
              type="button"
              onClick={() => void handleDemoLogin()}
              disabled={submitting}
              aria-label="Open Demo Account"
              className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
            >
              {activeAction === "demo" ? "Opening Demo..." : "DEMO"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className={cn(
                "br-btn px-3.5 py-2 text-xs",
                mode === "login" ? "br-btn-haldi" : "br-btn-ghost"
              )}
            >
              Sign In
            </Link>
            <Link
              to="/signup"
              className={cn(
                "br-btn px-3.5 py-2 text-xs",
                mode === "signup" ? "br-btn-haldi" : "br-btn-ghost"
              )}
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      <main
        onMouseMove={handleStudioPointerMove}
        className="relative z-10 flex flex-1 items-center px-4 sm:px-6 py-8 lg:py-10 overflow-x-clip"
      >
        <div className="mx-auto w-full max-w-7xl">
          {/* Upper Studio Shelf: Portfolio Showcase (upper-left) & Deadline Calendar + Ruler (upper-right) */}
          <div className="mb-5 hidden lg:flex items-end justify-between gap-6">
            <motion.div
              style={shouldReduce ? undefined : { x: parallaxX, y: parallaxY }}
              className="flex items-end gap-4"
            >
              <PortfolioBoardSvg className="w-48 -rotate-1" />
            </motion.div>

            <motion.div
              style={shouldReduce ? undefined : { x: parallaxX, y: parallaxY }}
              className="flex items-end gap-4"
            >
              <SmallRulerSvg className="w-28 rotate-3 mb-2" />
              <DeadlineCalendarSvg className="w-28 rotate-2" />
            </motion.div>
          </div>

          <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            {/* LEFT: Visual Brand Experience (~58%) */}
            <div className="lg:col-span-7">
              <AuthIllustrationScene
                mode={mode}
                focusedField={focusedField}
                isSubmitting={submitting}
              />
            </div>

            {/* RIGHT: Authentication Card (~42%) + Surrounding Invoice/Stamp/Marker */}
            <div className="lg:col-span-5 space-y-5">
              <AuthCardShell
              badgeLabel={activeCopy.badge}
              stampText={activeCopy.stamp}
              heading={activeCopy.heading}
              subtitle={activeCopy.subtitle}
              error={error ?? authError?.message ?? null}
              notice={notice}
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 font-ui text-xs text-ink/80">
                  {mode === "login" ? (
                    <>
                      <Link
                        to="/forgot-password"
                        className="font-semibold underline hover:text-ink"
                      >
                        Forgot password?
                      </Link>
                      <Link
                        to="/signup"
                        className="font-bold text-ink underline"
                      >
                        New to BriefReady? Create your account.
                      </Link>
                    </>
                  ) : mode === "signup" ? (
                    <Link to="/login" className="font-bold text-ink underline">
                      Already have an account? Sign in
                    </Link>
                  ) : (
                    <Link to="/login" className="font-bold text-ink underline">
                      Back to Sign In
                    </Link>
                  )}
                </div>
              }
            >
              {mode === "verify" ? (
                <div className="mt-6 space-y-4">
                  <div className="rounded-lg border-[1.5px] border-ink bg-cream-2 p-4 font-ui text-xs leading-relaxed text-ink/85">
                    <Mail size={18} className="mb-2 text-ink" />
                    {isAuthenticated
                      ? "Your email address is verified and your BriefReady session is active."
                      : "If you opened your verification link from email, continue to sign in. If the link expired, enter your email below to resend it."}
                  </div>
                  {!isAuthenticated && (
                    <div className="space-y-2.5">
                      <AuthField
                        id="verify-resend-email"
                        label="Email Address"
                        type="email"
                        value={email}
                        onChange={setEmail}
                        placeholder="you@studio.com"
                        autoComplete="email"
                        disabled={resendingVerify}
                        icon={<Mail size={15} />}
                      />
                      <button
                        type="button"
                        disabled={resendingVerify || !email.trim()}
                        onClick={() => void handleResendVerification()}
                        className="br-btn br-btn-ghost w-full justify-center py-2.5 text-xs disabled:opacity-50"
                      >
                        {resendingVerify
                          ? "Resending..."
                          : "Resend Verification Email"}
                      </button>
                    </div>
                  )}
                  <Link
                    to={
                      isAuthenticated
                        ? getDefaultDashboardForRole(profile?.role)
                        : "/login"
                    }
                    className="br-btn br-btn-haldi w-full justify-center py-3"
                  >
                    <span>
                      {isAuthenticated ? "Open Dashboard" : "Continue to Sign In"}
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  {mode === "signup" && (
                    <div className="space-y-1.5">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
                        Choose your workspace
                      </p>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account workspace type">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={accountType === "freelancer"}
                          disabled={submitting}
                          onClick={() => setAccountType("freelancer")}
                          className={cn(
                            "flex items-center justify-center gap-2 rounded-lg border-2 border-ink px-3 py-2.5 font-ui text-xs font-bold transition-all",
                            accountType === "freelancer"
                              ? "bg-haldi text-ink shadow-sticker"
                              : "bg-cream text-ink/75 hover:bg-white"
                          )}
                        >
                          <BriefcaseBusiness size={14} />
                          <span>Freelancer</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={accountType === "client"}
                          disabled={submitting}
                          onClick={() => setAccountType("client")}
                          className={cn(
                            "flex items-center justify-center gap-2 rounded-lg border-2 border-ink px-3 py-2.5 font-ui text-xs font-bold transition-all",
                            accountType === "client"
                              ? "bg-mor text-ink shadow-sticker"
                              : "bg-cream text-ink/75 hover:bg-white"
                          )}
                        >
                          <Building2 size={14} />
                          <span>Client</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {(mode === "login" || mode === "signup") && (
                    <>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleOAuthStart("google")}
                          className="br-btn br-btn-ghost w-full justify-center py-2.5 text-xs disabled:opacity-50"
                        >
                          <GoogleIcon />
                          <span>
                            {activeAction === "google"
                              ? "Connecting..."
                              : "Google"}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleOAuthStart("github")}
                          className="br-btn br-btn-ghost w-full justify-center py-2.5 text-xs disabled:opacity-50"
                        >
                          <GitHubIcon />
                          <span>
                            {activeAction === "github"
                              ? "Connecting..."
                              : "GitHub"}
                          </span>
                        </button>
                      </div>

                      <div className="relative flex items-center py-1">
                        <div className="flex-grow border-t border-ink/20" />
                        <span className="mx-3 shrink font-mono text-[10px] font-bold uppercase tracking-wider text-ink/55">
                          or with email
                        </span>
                        <div className="flex-grow border-t border-ink/20" />
                      </div>
                    </>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {mode === "signup" && (
                    <AuthField
                      id="auth-full-name"
                      label="Full Name"
                      type="text"
                      value={fullName}
                      onChange={setFullName}
                      onFocus={() => setFocusedField("name")}
                      onBlur={() => setFocusedField(null)}
                      placeholder="e.g. Aarav Sharma"
                      autoComplete="name"
                      disabled={submitting}
                      icon={<User size={15} />}
                    />
                  )}

                  {(mode === "login" || mode === "signup" || mode === "forgot") && (
                    <AuthField
                      id="auth-email"
                      label="Email Address"
                      type="email"
                      value={email}
                      onChange={setEmail}
                      onFocus={() => setFocusedField("email")}
                      onBlur={() => setFocusedField(null)}
                      placeholder="you@studio.com"
                      autoComplete="email"
                      disabled={submitting}
                      icon={<Mail size={15} />}
                    />
                  )}

                  {(mode === "login" || mode === "signup" || mode === "reset") && (
                    <AuthField
                      id="auth-password"
                      label={mode === "reset" ? "New Password" : "Password"}
                      type="password"
                      value={password}
                      onChange={setPassword}
                      onFocus={() => setFocusedField("password")}
                      onBlur={() => setFocusedField(null)}
                      placeholder="Minimum 8 characters"
                      autoComplete={
                        mode === "login" ? "current-password" : "new-password"
                      }
                      minLength={8}
                      disabled={submitting}
                      icon={<Lock size={15} />}
                      hint={
                        mode === "signup" || mode === "reset" ? (
                          <div className="space-y-1">
                            <div className="grid grid-cols-4 gap-1">
                              {[1, 2, 3, 4].map((lvl) => (
                                <span
                                  key={lvl}
                                  className={cn(
                                    "h-1.5 rounded-full border border-ink/30 transition-colors",
                                    passwordStrength.score >= lvl
                                      ? passwordStrength.barColor
                                      : "bg-cream-2"
                                  )}
                                />
                              ))}
                            </div>
                            <p className="font-mono text-[10px] font-bold text-ink/70">
                              {passwordStrength.label}
                            </p>
                          </div>
                        ) : undefined
                      }
                    />
                  )}

                  {(mode === "signup" || mode === "reset") && (
                    <AuthField
                      id="auth-confirm-password"
                      label={
                        mode === "reset"
                          ? "Confirm New Password"
                          : "Confirm Password"
                      }
                      type="password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      onFocus={() => setFocusedField("confirm")}
                      onBlur={() => setFocusedField(null)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      minLength={8}
                      disabled={submitting}
                      icon={<Lock size={15} />}
                      hint={
                        confirmPassword.length > 0 ? (
                          <p
                            className={cn(
                              "font-mono text-[10px] font-bold",
                              passwordsMatch ? "text-ink" : "text-kesari"
                            )}
                          >
                            {passwordsMatch
                              ? "Passwords match"
                              : "Passwords do not match yet"}
                          </p>
                        ) : undefined
                      }
                    />
                  )}

                  {mode === "signup" && (
                    <p className="font-ui text-[11px] leading-relaxed text-ink/70">
                      By creating an account, you agree to the{" "}
                      <Link to="/terms" className="font-bold underline text-ink">
                        Terms of Service
                      </Link>{" "}
                      and{" "}
                      <Link
                        to="/privacy"
                        className="font-bold underline text-ink"
                      >
                        Privacy Policy
                      </Link>
                      .
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="br-btn br-btn-haldi w-full justify-center py-3 disabled:opacity-50"
                  >
                    {mode === "signup" ? (
                      <UserPlus size={15} />
                    ) : (
                      <KeyRound size={15} />
                    )}
                    <span>
                      {activeAction === "email"
                        ? "Please wait..."
                        : mode === "login"
                          ? "Sign In"
                          : mode === "signup"
                            ? accountType === "client"
                              ? "Create Client Account"
                              : "Create Freelancer Account"
                            : mode === "forgot"
                              ? "Send Reset Link"
                              : "Update Password"}
                    </span>
                  </button>
                  {mode === "login" && (
                    <div
                      className="space-y-2.5 pt-1"
                      data-testid="judge-demo-accounts"
                    >
                      {DEMO_ACCOUNT_SECTIONS.map((section) => {
                        const SectionIcon = section.Icon;
                        return (
                          <div
                            key={section.id}
                            className="rounded-xl border-[1.5px] border-ink bg-cream-2 p-2.5"
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                                <span
                                  className={cn(
                                    "inline-flex h-5 w-5 items-center justify-center rounded-md border border-ink",
                                    section.badgeClass
                                  )}
                                >
                                  <SectionIcon size={11} />
                                </span>
                                {section.title}
                              </span>
                              <span className="font-mono text-[9px] uppercase tracking-wider text-ink-muted">
                                1-Click Open
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {section.accounts.map((account, idx) => {
                                const isOpening =
                                  activeAction === "demo" &&
                                  activeDemoEmail === account.email;
                                return (
                                  <button
                                    key={account.email}
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => void handleDemoLogin(account)}
                                    className={cn(
                                      "flex w-full items-center justify-between gap-2 rounded-lg border-[1.5px] border-ink bg-cream px-2.5 py-2 text-left transition-all hover:-translate-y-0.5 hover:shadow-[2px_2px_0px_0px_#141414] disabled:pointer-events-none disabled:opacity-50",
                                      section.hoverClass
                                    )}
                                  >
                                    <span className="min-w-0">
                                      <span className="block truncate text-xs font-bold text-ink">
                                        {idx + 1}. {account.name}
                                      </span>
                                      <span className="block truncate font-mono text-[10px] text-ink/60">
                                        {isOpening ? "Opening..." : account.email}
                                      </span>
                                    </span>
                                    <ArrowRight
                                      size={13}
                                      className="shrink-0 text-ink/70"
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {mode === "signup" && pendingVerifyEmail && (
                    <button
                      type="button"
                      disabled={resendingVerify}
                      onClick={() => void handleResendVerification()}
                      className="br-btn br-btn-ghost w-full justify-center py-2.5 text-xs disabled:opacity-50"
                    >
                      {resendingVerify
                        ? "Resending verification email..."
                        : `Resend verification email to ${pendingVerifyEmail}`}
                    </button>
                  )}
                  </form>
                </div>
              )}
            </AuthCardShell>

              {/* Lower-right Studio Objects: Invoice, Task Stamp & Marker */}
              <div className="hidden md:flex items-center justify-between gap-3 pt-1">
                <FreelancerInvoiceSvg className="w-28 -rotate-2" />
                <div className="flex flex-col items-end gap-2">
                  <ReviewStampSvg className="w-28 rotate-2" />
                  <StudioMarkerSvg className="w-24 -rotate-3" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
