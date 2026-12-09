import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, Send, ShieldAlert, X } from "lucide-react";
import type {
  ProjectPermission,
  ProjectScope,
  WorkspaceProjectOption,
  WorkspaceRole,
} from "@/data/appTypes";
import { sendWorkspaceInvitationApi } from "@/lib/api";
import { cn } from "@/lib/utils";

interface InviteMemberModalProps {
  open: boolean;
  workspaceId: string;
  workspaceName: string;
  actorRole: WorkspaceRole;
  projects: WorkspaceProjectOption[];
  emailConfigured: boolean;
  onClose: () => void;
  onInvited: (invitedEmail?: string) => Promise<void> | void;
}

const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

const ROLE_SUMMARY: Record<"admin" | "editor" | "viewer", string> = {
  admin:
    "Can invite editors/viewers, manage permitted project assignments, and edit assigned projects.",
  editor:
    "Can create and edit content, upload sources, and export briefs on permitted projects.",
  viewer:
    "Read-only access to permitted projects, analyses, briefs, and exports. Cannot modify or upload.",
};

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  open,
  workspaceId,
  workspaceName,
  actorRole,
  projects,
  emailConfigured,
  onClose,
  onInvited,
}) => {
  const [step, setStep] = useState<"configure" | "review">("configure");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "editor" | "viewer">("editor");
  const [projectScope, setProjectScope] = useState<ProjectScope>("selected");
  const [selectedMap, setSelectedMap] = useState<Record<string, ProjectPermission>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setStep("configure");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (role === "viewer") {
      setSelectedMap((prev) => {
        const next: Record<string, ProjectPermission> = {};
        for (const pid of Object.keys(prev)) {
          next[pid] = "viewer";
        }
        return next;
      });
    }
  }, [role]);

  if (!open) return null;

  const toggleProject = (projectId: string) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[projectId]) {
        delete next[projectId];
      } else {
        next[projectId] = role === "viewer" ? "viewer" : "editor";
      }
      return next;
    });
  };

  const setProjectPerm = (projectId: string, perm: ProjectPermission) => {
    setSelectedMap((prev) => ({
      ...prev,
      [projectId]: role === "viewer" ? "viewer" : perm,
    }));
  };

  const assignments: Array<{ project_id: string; permission: ProjectPermission }> =
    projectScope === "selected"
      ? Object.entries(selectedMap).map(([project_id, permission]) => ({
          project_id,
          permission: role === "viewer" ? "viewer" : permission,
        }))
      : [];

  const handleGoReview = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_RE.test(trimmed)) {
      setError("Please enter a valid teammate email address.");
      return;
    }
    if (projectScope === "selected" && assignments.length === 0) {
      setError(
        "Select at least one project or switch Project Access to 'All permitted projects' or 'No project access'."
      );
      return;
    }
    setError(null);
    setStep("review");
  };

  const handleConfirmSend = async () => {
    setSubmitting(true);
    setError(null);
    const targetEmail = email.trim().toLowerCase();
    try {
      await sendWorkspaceInvitationApi(workspaceId, {
        email: targetEmail,
        role,
        project_scope: projectScope,
        project_assignments: assignments,
        message: message.trim() || undefined,
      });
      await onInvited(targetEmail);
      setEmail("");
      setMessage("");
      setSelectedMap({});
      setProjectScope("selected");
      setStep("configure");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to send workspace invitation."
      );
      await onInvited();
    } finally {
      setSubmitting(false);
    }
  };

  const selectedNames = assignments
    .map((a) => {
      const p = projects.find((item) => item.id === a.project_id);
      return p ? `${p.name} (${a.permission})` : null;
    })
    .filter((v): v is string => Boolean(v));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-member-title"
    >
      <div className="w-full max-w-xl rounded-lg border-2 border-ink bg-cream p-6 shadow-card my-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              <Mail size={11} />
              <span>{step === "configure" ? "STEP 1 OF 2 · CONFIGURE" : "STEP 2 OF 2 · REVIEW & SEND"}</span>
            </span>
            <h2
              id="invite-member-title"
              className="mt-2 font-display text-2xl uppercase text-ink"
            >
              INVITE TEAMMATE TO {workspaceName}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close invite modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {!emailConfigured && (
          <div className="mt-4 flex items-start gap-2 rounded-md border-2 border-ink bg-[#FFF3CD] p-3 font-ui text-xs text-ink">
            <ShieldAlert size={16} className="shrink-0 mt-0.5" />
            <span>
              <strong>Email delivery not configured:</strong> Set{" "}
              <code className="font-mono font-bold">RESEND_API_KEY</code>,{" "}
              <code className="font-mono font-bold">RESEND_FROM_EMAIL</code>, and{" "}
              <code className="font-mono font-bold">APP_BASE_URL</code> on the server to deliver live invitation emails.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
          >
            {error}
          </div>
        )}

        {step === "configure" ? (
          <form onSubmit={handleGoReview} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="invite-email"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                TEAMMATE EMAIL ADDRESS
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@studio.com"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs text-ink"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="invite-role"
                  className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
                >
                  WORKSPACE ROLE
                </label>
                <select
                  id="invite-role"
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as "admin" | "editor" | "viewer")
                  }
                  className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
                >
                  {actorRole === "owner" && <option value="admin">ADMIN</option>}
                  <option value="editor">EDITOR</option>
                  <option value="viewer">VIEWER</option>
                </select>
                <p className="mt-1 font-ui text-[11px] text-ink/75">
                  {ROLE_SUMMARY[role]}
                </p>
              </div>

              <div>
                <label
                  htmlFor="invite-project-scope"
                  className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
                >
                  PROJECT ACCESS SCOPE
                </label>
                <select
                  id="invite-project-scope"
                  value={projectScope}
                  onChange={(e) =>
                    setProjectScope(e.target.value as ProjectScope)
                  }
                  className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
                >
                  <option value="selected">Selected projects only</option>
                  <option value="all">All permitted workspace projects</option>
                  <option value="none">No project access yet</option>
                </select>
                <p className="mt-1 font-ui text-[11px] text-ink/75">
                  {projectScope === "all"
                    ? `Grants ${role === "viewer" ? "Viewer" : "Editor"} access across all workspace projects.`
                    : projectScope === "none"
                      ? "Member joins the workspace with zero project access until assigned later."
                      : "Choose specific projects and individual Viewer/Editor permissions."}
                </p>
              </div>
            </div>

            {projectScope === "selected" && (
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-1.5">
                  SELECT PROJECTS &amp; PERMISSIONS
                </p>
                {projects.length === 0 ? (
                  <p className="rounded-md border border-dashed border-ink/40 bg-cream-2 p-3 font-ui text-xs text-ink/70">
                    No projects in this workspace yet. Switch Project Access to &ldquo;No project access yet&rdquo; or &ldquo;All permitted workspace projects&rdquo;.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-ink/15 rounded-md border-[1.5px] border-ink bg-white">
                    {projects.map((p) => {
                      const checked = Boolean(selectedMap[p.id]);
                      const perm = selectedMap[p.id] ?? (role === "viewer" ? "viewer" : "editor");
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <label className="flex items-center gap-2 font-ui text-xs font-bold text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleProject(p.id)}
                              className="h-4 w-4 accent-ink"
                            />
                            <span className="truncate">{p.name}</span>
                          </label>
                          {checked && (
                            <select
                              aria-label={`Permission for ${p.name}`}
                              value={perm}
                              disabled={role === "viewer"}
                              onChange={(e) =>
                                setProjectPerm(
                                  p.id,
                                  e.target.value as ProjectPermission
                                )
                              }
                              className={cn(
                                "rounded border border-ink bg-cream px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink",
                                role === "viewer" && "opacity-70"
                              )}
                            >
                              <option value="viewer">VIEWER</option>
                              {role !== "viewer" && (
                                <option value="editor">EDITOR</option>
                              )}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="invite-msg"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                PERSONAL NOTE (OPTIONAL)
              </label>
              <textarea
                id="invite-msg"
                rows={2}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Join our BriefReady studio to collaborate on upcoming client briefs..."
                className="w-full rounded-md border-[1.5px] border-ink bg-white p-2.5 font-ui text-xs text-ink"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="br-btn br-btn-ghost px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="br-btn br-btn-haldi px-4 py-2 text-xs">
                <span>Review Invitation</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-lg border-2 border-ink bg-white p-4 space-y-2.5 font-ui text-xs">
              <div className="flex items-center gap-2 font-bold text-ink">
                <CheckCircle2 size={15} className="text-ink" />
                <span>Review Invitation Summary</span>
              </div>
              <div className="grid grid-cols-1 gap-2 border-t border-ink/15 pt-2.5 sm:grid-cols-2">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    RECIPIENT EMAIL
                  </span>
                  <p className="font-bold text-ink">{email.trim().toLowerCase()}</p>
                </div>
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    WORKSPACE ROLE
                  </span>
                  <p className="font-bold uppercase text-ink">{role}</p>
                </div>
              </div>
              <div>
                <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  PROJECT ACCESS
                </span>
                <p className="font-semibold text-ink">
                  {projectScope === "all"
                    ? `All permitted workspace projects (${projects.length})`
                    : projectScope === "none"
                      ? "No project access assigned yet"
                      : selectedNames.join(", ")}
                </p>
              </div>
              {message.trim() && (
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    PERSONAL NOTE
                  </span>
                  <p className="text-ink/85">{message.trim()}</p>
                </div>
              )}
              <p className="rounded border border-ink/25 bg-cream-2 p-2 text-[11px] text-ink/80">
                A cryptographically secure single-use invitation link (expires in 7 days) will be emailed exclusively to{" "}
                <strong>{email.trim().toLowerCase()}</strong>. Only that email address can accept it.
              </p>
            </div>

            <div className="flex justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep("configure")}
                className="br-btn br-btn-ghost px-4 py-2 text-xs disabled:opacity-50"
              >
                <ArrowLeft size={13} />
                <span>Back</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSend()}
                className="br-btn br-btn-haldi px-4 py-2 text-xs disabled:opacity-50"
              >
                <Send size={13} />
                <span>{submitting ? "Sending..." : "Send Invitation"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
