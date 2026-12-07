import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import {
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
import { supabase } from "@/lib/supabaseClient";
import { cn } from "@/lib/utils";

export type AuthMode =
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "verify";

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  barColor: string;
} {
  if (!pw) return { score: 0, label: "Minimum 8 characters", barColor: "bg-ink/20" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (pw.length < 8) {
    return { score: 1, label: "Too short (minimum 8 characters)", barColor: "bg-kesari" };
  }
  if (score <= 2) {
    return { score: 2, label: "Fair — add numbers or symbols", barColor: "bg-haldi" };
  }
  if (score === 3) {
    return { score: 3, label: "Good password", barColor: "bg-mor" };
  }
  return { score: 4, label: "Strong password", barColor: "bg-neem" };
}

export const AuthPage: React.FC<{ mode: AuthMode }> = ({ mode }) => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const shouldReduce = useReducedMotion();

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setFocusedField(null);
  }, [mode]);

  useEffect(() => {
    if (!authLoading && user && (mode === "login" || mode === "signup")) {
      navigate("/app/dashboard", { replace: true });
    }
  }, [authLoading, user, mode, navigate]);

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(password),
    [password]
  );

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setError("Supabase authentication is not configured in environment.");
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === "signup") {
        if (!fullName.trim()) {
          throw new Error("Full name is required.");
        }
        if (password.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/verify-email`,
            data: {
              full_name: fullName.trim(),
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (data.session) {
          navigate("/app/dashboard", { replace: true });
          return;
        }
        setNotice(
          "Account created! Check your email inbox to verify your freelancer account before signing in."
        );
      } else if (mode === "login") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        navigate("/app/dashboard", { replace: true });
      } else if (mode === "forgot") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: `${window.location.origin}/reset-password` }
        );
        if (resetErr) throw resetErr;
        setNotice(
          "Password reset instructions sent! Check your email to set a new password."
        );
      } else if (mode === "reset") {
        if (password.length < 8) {
          throw new Error("New password must be at least 8 characters.");
        }
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const { error: updateErr } = await supabase.auth.updateUser({
          password,
        });
        if (updateErr) throw updateErr;
        setNotice("Password updated! Redirecting to your workspace...");
        window.setTimeout(() => navigate("/app/dashboard"), 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyMap: Record<
    AuthMode,
    { badge: string; stamp: string; heading: string; subtitle: string }
  > = {
    login: {
      badge: "FREELANCER WORKSPACE",
      stamp: "PRIVATE RLS",
      heading: "Welcome back.",
      subtitle:
        "Your projects, requirements and evidence-backed briefs are right where you left them.",
    },
    signup: {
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
        "Choose a strong new password for your BriefReady freelancer account.",
    },
    verify: {
      badge: "EMAIL VERIFICATION",
      stamp: "CONFIRMED",
      heading: "Email verification.",
      subtitle:
        "Confirm your email address to activate your BriefReady freelancer workspace.",
    },
  };

  const activeCopy = copyMap[mode];

  return (
    <div className="relative min-h-screen bg-cream text-ink flex flex-col">
      <GlobalDotGrid />

      <header className="relative z-10 border-b-2 border-ink bg-cream/95 px-4 sm:px-6 py-3.5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-2">
            <Logo />
          </Link>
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
              error={error}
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
                    If you opened your verification link from email, your session
                    is verified. Continue to sign in or open your dashboard.
                  </div>
                  <Link
                    to={user ? "/app/dashboard" : "/login"}
                    className="br-btn br-btn-haldi w-full justify-center py-3"
                  >
                    <span>
                      {user ? "Open Dashboard" : "Continue to Sign In"}
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                      {submitting
                        ? "Please wait..."
                        : mode === "login"
                          ? "Sign In"
                          : mode === "signup"
                            ? "Create Freelancer Account"
                            : mode === "forgot"
                              ? "Send Reset Link"
                              : "Update Password"}
                    </span>
                  </button>
                </form>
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
