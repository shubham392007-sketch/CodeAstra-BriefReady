import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, KeyRound, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";
import { Logo } from "@/components/brand/Logo";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabaseClient";

export type AuthMode =
  | "login"
  | "signup"
  | "forgot"
  | "reset"
  | "verify";

export const AuthPage: React.FC<{ mode: AuthMode }> = ({ mode }) => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user && (mode === "login" || mode === "signup")) {
      navigate("/app/dashboard", { replace: true });
    }
  }, [authLoading, user, mode, navigate]);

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
          "Account created! Check your email inbox to verify your freelancer account before logging in."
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

  const titleMap: Record<AuthMode, string> = {
    login: "FREELANCER SIGN IN",
    signup: "CREATE FREELANCER ACCOUNT",
    forgot: "FORGOT PASSWORD",
    reset: "SET NEW PASSWORD",
    verify: "EMAIL VERIFICATION",
  };

  const subtitleMap: Record<AuthMode, string> = {
    login: "Access your private BriefReady workspace, sources, and evidence-backed briefs.",
    signup: "Freelancer release — isolate your client projects, evidence, and API keys securely.",
    forgot: "Enter your registered email and we will send a secure password reset link.",
    reset: "Choose a strong new password for your BriefReady freelancer account.",
    verify: "Confirm your email address to activate your BriefReady freelancer workspace.",
  };

  return (
    <div className="relative min-h-screen bg-cream text-ink flex flex-col">
      <GlobalDotGrid />

      <header className="relative z-10 border-b-2 border-ink bg-cream/95 px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/login" className="br-btn br-btn-ghost px-3.5 py-2 text-xs">
              Login
            </Link>
            <Link to="/signup" className="br-btn br-btn-haldi px-3.5 py-2 text-xs">
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-xl border-2 border-ink bg-white p-6 sm:p-8 shadow-card">
          <div className="inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] border-ink bg-haldi px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            <ShieldCheck size={12} />
            <span>Freelancer Account · Private RLS</span>
          </div>

          <h1 className="mt-3 font-display text-3xl sm:text-4xl uppercase leading-none text-ink">
            {titleMap[mode]}
          </h1>
          <p className="mt-2 font-ui text-xs font-medium text-ink/75">
            {subtitleMap[mode]}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-bold text-ink">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode === "verify" ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-lg border-[1.5px] border-ink bg-cream-2 p-4 font-ui text-xs text-ink/85">
                <Mail size={18} className="mb-2 text-ink" />
                If you opened your verification link from email, your session is verified. Continue to sign in or open your dashboard.
              </div>
              <Link
                to={user ? "/app/dashboard" : "/login"}
                className="br-btn br-btn-haldi w-full justify-center py-2.5"
              >
                <span>{user ? "Open Dashboard" : "Continue to Login"}</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "signup" && (
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-ink mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-sm text-ink"
                  />
                </div>
              )}

              {(mode === "login" || mode === "signup" || mode === "forgot") && (
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-ink mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-sm text-ink"
                  />
                </div>
              )}

              {(mode === "login" || mode === "signup" || mode === "reset") && (
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-ink mb-1">
                    {mode === "reset" ? "New Password" : "Password"}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-sm text-ink"
                  />
                </div>
              )}

              {(mode === "signup" || mode === "reset") && (
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase text-ink mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-sm text-ink"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="br-btn br-btn-haldi w-full justify-center py-2.5 disabled:opacity-50"
              >
                {mode === "signup" ? <UserPlus size={15} /> : <KeyRound size={15} />}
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

          <div className="mt-5 border-t border-ink/15 pt-4 flex flex-wrap items-center justify-between gap-2 font-ui text-xs text-ink/75">
            {mode === "login" ? (
              <>
                <Link to="/forgot-password" className="font-semibold underline">
                  Forgot password?
                </Link>
                <Link to="/signup" className="font-bold text-ink underline">
                  Need an account? Sign up
                </Link>
              </>
            ) : (
              <Link to="/login" className="font-bold text-ink underline">
                Back to Sign In
              </Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
