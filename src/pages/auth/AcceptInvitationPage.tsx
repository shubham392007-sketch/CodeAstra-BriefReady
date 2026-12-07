import React, { useCallback, useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  LogOut,
  MailCheck,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { GlobalDotGrid } from "@/components/effects/GlobalDotGrid";
import { RoleBadge } from "@/components/app/phase3/RoleBadge";
import { useAuth } from "@/context/AuthContext";
import type { InvitationInspectionResult } from "@/data/appTypes";
import {
  acceptInvitationTokenApi,
  inspectInvitationTokenApi,
} from "@/lib/api";

export const AcceptInvitationPage: React.FC = () => {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, user, profile, loading: authLoading, signOut } =
    useAuth();

  const token = (paramToken || searchParams.get("token") || "").trim();
  const [inspection, setInspection] =
    useState<InvitationInspectionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [acceptedInfo, setAcceptedInfo] = useState<{
    workspace_name: string;
    role: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadInspection = useCallback(async () => {
    if (!token) {
      setInspection({
        valid: false,
        status: "invalid",
        error: "Invitation token is missing from the link.",
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await inspectInvitationTokenApi(token);
      setInspection(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify this invitation link."
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!authLoading) {
      void loadInspection();
    }
  }, [authLoading, isAuthenticated, user?.id, loadInspection]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    setError(null);
    try {
      const result = await acceptInvitationTokenApi(token);
      setAcceptedInfo({
        workspace_name: result.workspace_name,
        role: result.role,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not accept invitation. Please verify your account email."
      );
    } finally {
      setAccepting(false);
    }
  };

  const nextPath = token ? `/invite/${encodeURIComponent(token)}` : "/app/team";
  const signedInEmail = user?.email || inspection?.authenticated_email || "";

  return (
    <div className="relative min-h-screen bg-cream text-ink flex flex-col">
      <GlobalDotGrid />

      <header className="relative z-10 border-b-2 border-ink bg-cream/95 px-4 sm:px-6 py-3.5">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-2">
            <Logo />
          </Link>
          {isAuthenticated ? (
            <Link to="/app/dashboard" className="br-btn br-btn-ghost px-3.5 py-2 text-xs">
              Go to Workspace
            </Link>
          ) : (
            <Link to="/login" className="br-btn br-btn-haldi px-3.5 py-2 text-xs">
              Sign In
            </Link>
          )}
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-white p-6 sm:p-8 shadow-card">
          {loading || authLoading ? (
            <div className="space-y-3">
              <div className="h-6 w-40 animate-pulse rounded bg-cream-2" />
              <div className="h-10 w-full animate-pulse rounded bg-cream-2" />
              <div className="h-24 w-full animate-pulse rounded bg-cream-2" />
            </div>
          ) : acceptedInfo ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border-2 border-ink bg-[#D7F7E3]">
                <CheckCircle2 size={24} className="text-ink" />
              </div>
              <h1 className="font-display text-3xl uppercase text-ink">
                WELCOME TO {acceptedInfo.workspace_name}
              </h1>
              <p className="font-ui text-xs text-ink/80">
                Your invitation has been accepted with{" "}
                <strong className="uppercase">{acceptedInfo.role}</strong> access.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => navigate("/app/projects", { replace: true })}
                  className="br-btn br-btn-haldi px-5 py-2.5 text-xs"
                >
                  <span>Open Authorized Projects</span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/app/team", { replace: true })}
                  className="br-btn br-btn-ghost px-4 py-2.5 text-xs"
                >
                  View Team Members
                </button>
              </div>
            </div>
          ) : !inspection?.valid ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-[#FFD9C2]">
                  <AlertTriangle size={20} className="text-ink" />
                </div>
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    INVITATION {String(inspection?.status || "INVALID").toUpperCase()}
                  </span>
                  <h1 className="font-display text-2xl uppercase text-ink">
                    Invitation Unavailable
                  </h1>
                  <p className="mt-1 font-ui text-xs leading-relaxed text-ink/80">
                    {error ||
                      inspection?.error ||
                      (inspection?.status === "accepted"
                        ? "This invitation has already been accepted and cannot be reused."
                        : inspection?.status === "revoked"
                          ? "This invitation was revoked by the workspace owner or admin."
                          : inspection?.status === "expired"
                            ? "This invitation link has expired. Ask the workspace owner to resend a fresh invitation."
                            : "This invitation link is invalid or no longer exists.")}
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Link to="/login" className="br-btn br-btn-haldi px-4 py-2 text-xs">
                  Go to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink bg-haldi px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  <MailCheck size={12} /> WORKSPACE INVITATION
                </span>
                <h1 className="mt-2 font-display text-3xl uppercase text-ink">
                  JOIN {inspection.workspace_name}
                </h1>
                <p className="mt-1 font-ui text-xs text-ink/80">
                  <strong>{inspection.inviter_name}</strong> invited{" "}
                  <strong className="font-mono">{inspection.masked_email}</strong> to collaborate on BriefReady.
                </p>
              </div>

              <div className="rounded-lg border-2 border-ink bg-cream p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                    ASSIGNED ROLE
                  </span>
                  {inspection.role && <RoleBadge role={inspection.role} />}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                    PROJECT ACCESS
                  </span>
                  <span className="font-bold text-ink">
                    {inspection.project_access_summary}
                  </span>
                </div>
                {inspection.expires_at && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                      EXPIRES
                    </span>
                    <span className="font-mono text-[11px] text-ink/80">
                      {new Date(inspection.expires_at).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
                >
                  {error}
                </div>
              )}

              {!isAuthenticated ? (
                <div className="space-y-3">
                  <p className="font-ui text-xs text-ink/80">
                    Sign in or create a BriefReady Freelancer account using the invited email address to review and accept this invitation.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Link
                      to={`/login?next=${encodeURIComponent(nextPath)}`}
                      className="br-btn br-btn-haldi justify-center py-2.5 text-xs"
                    >
                      <span>Sign In to Accept</span>
                      <ArrowRight size={13} />
                    </Link>
                    <Link
                      to={`/signup?next=${encodeURIComponent(nextPath)}`}
                      className="br-btn br-btn-ghost justify-center py-2.5 text-xs"
                    >
                      <UserPlus size={13} />
                      <span>Create Account</span>
                    </Link>
                  </div>
                </div>
              ) : profile?.role === "client" ? (
                <div className="space-y-3 rounded-md border-2 border-ink bg-[#FFD9C2] p-4 text-xs">
                  <p className="font-bold text-ink">
                    Signed in as a Client account ({signedInEmail}).
                  </p>
                  <p className="text-ink/85">
                    Workspace team collaboration is for BriefReady Freelancer accounts. Sign out and sign in with a Freelancer account matching the invited email.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="br-btn br-btn-ghost px-3 py-1.5 text-xs"
                  >
                    <LogOut size={12} />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : inspection.email_matches === false ? (
                <div className="space-y-3 rounded-md border-2 border-ink bg-[#FFD9C2] p-4 text-xs">
                  <p className="font-bold text-ink">
                    Signed-in email does not match this invitation.
                  </p>
                  <p className="text-ink/85">
                    You are currently signed in as{" "}
                    <strong className="font-mono">{signedInEmail}</strong>, but this invitation is bound strictly to{" "}
                    <strong className="font-mono">{inspection.masked_email}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
                  >
                    <LogOut size={12} />
                    <span>Sign Out &amp; Switch Account</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-md border border-ink/25 bg-[#D7F7E3] px-3 py-2 font-ui text-xs text-ink">
                    <ShieldCheck size={15} />
                    <span>
                      Signed in as <strong className="font-mono">{signedInEmail}</strong>. Click below to accept access.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={accepting}
                    onClick={() => void handleAccept()}
                    className="br-btn br-btn-haldi w-full justify-center py-3 text-xs disabled:opacity-50"
                  >
                    <CheckCircle2 size={15} />
                    <span>
                      {accepting ? "Accepting Invitation..." : "Accept Invitation"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
