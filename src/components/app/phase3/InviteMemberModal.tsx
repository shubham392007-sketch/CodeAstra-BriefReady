import React, { useState } from "react";
import { Send, X } from "lucide-react";
import type { WorkspaceRole } from "@/data/mockPhase3";
import { ALL_PROJECTS } from "@/data/mockProjects";

interface InviteMemberModalProps {
  open: boolean;
  onClose: () => void;
  onInviteSubmitted: (payload: {
    email: string;
    role: WorkspaceRole;
    projectAccess: string;
  }) => void;
}

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  open,
  onClose,
  onInviteSubmitted,
}) => {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("REVIEWER");
  const [projectAccess, setProjectAccess] = useState("Bakery Website");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!emailValid) {
      setError("Please enter a valid email address (local validation).");
      return;
    }
    setError(null);
    onInviteSubmitted({ email: trimmed, role, projectAccess });
    setSubmittedNotice(
      `Prototype confirmation: "${trimmed}" added to local pending invitations list (no email sent).`
    );
    setEmail("");
    setMessage("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-member-title"
    >
      <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded-[6px] border border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              PROTOTYPE INVITATION · NO EMAIL SENT
            </span>
            <h2
              id="invite-member-title"
              className="mt-2 font-display text-2xl uppercase text-ink"
            >
              INVITE MEMBER
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubmittedNotice(null);
              setError(null);
              onClose();
            }}
            aria-label="Close invite modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="invite-email"
              className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
            >
              EMAIL ADDRESS
            </label>
            <input
              id="invite-email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="collaborator@example.com"
              className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs text-ink"
            />
            {error && (
              <p className="mt-1 font-ui text-xs font-bold text-kesari">
                {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="invite-role"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                ROLE
              </label>
              <select
                id="invite-role"
                value={role}
                onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
              >
                <option value="OWNER">OWNER</option>
                <option value="EDITOR">EDITOR</option>
                <option value="REVIEWER">REVIEWER</option>
                <option value="VIEWER">VIEWER</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="invite-project"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                PROJECT ACCESS
              </label>
              <select
                id="invite-project"
                value={projectAccess}
                onChange={(e) => setProjectAccess(e.target.value)}
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
              >
                {ALL_PROJECTS.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="invite-msg"
              className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
            >
              OPTIONAL INVITATION MESSAGE
            </label>
            <textarea
              id="invite-msg"
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Hi, please review the Bakery Website proposal..."
              className="w-full rounded-md border-[1.5px] border-ink bg-white p-2.5 font-ui text-xs text-ink"
            />
          </div>

          {submittedNotice && (
            <p className="rounded-md border border-ink bg-[#D7F7E3] p-2.5 font-ui text-xs font-bold text-ink">
              {submittedNotice}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setSubmittedNotice(null);
                setError(null);
                onClose();
              }}
              className="br-btn br-btn-ghost px-4 py-2"
            >
              Close
            </button>
            <button type="submit" className="br-btn br-btn-haldi px-4 py-2">
              <Send size={13} />
              <span>Send Invitation</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
