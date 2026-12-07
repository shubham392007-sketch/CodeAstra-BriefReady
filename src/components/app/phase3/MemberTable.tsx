import React from "react";
import { Eye, FolderKey, Trash2 } from "lucide-react";
import type { WorkspaceMemberRecord, WorkspaceRole } from "@/data/appTypes";
import { RoleBadge } from "./RoleBadge";

interface MemberTableProps {
  members: WorkspaceMemberRecord[];
  actorRole: WorkspaceRole;
  currentUserId: string;
  busyMemberId: string | null;
  onChangeRole: (memberId: string, role: "admin" | "editor" | "viewer") => void;
  onManageAccess: (member: WorkspaceMemberRecord) => void;
  onViewMember: (member: WorkspaceMemberRecord) => void;
  onRequestRemove: (member: WorkspaceMemberRecord) => void;
}

function formatScopeSummary(m: WorkspaceMemberRecord): string {
  if (m.role === "owner") return "All Workspace Projects";
  if (m.project_scope === "all") return `All Projects (${m.effective_project_count})`;
  if (m.project_scope === "none") return "No Project Access";
  return `${m.project_access.length} Selected Project${m.project_access.length === 1 ? "" : "s"}`;
}

export const MemberTable: React.FC<MemberTableProps> = ({
  members,
  actorRole,
  currentUserId,
  busyMemberId,
  onChangeRole,
  onManageAccess,
  onViewMember,
  onRequestRemove,
}) => {
  const canEditTarget = (target: WorkspaceMemberRecord) => {
    if (target.role === "owner" || target.user_id === currentUserId) return false;
    if (actorRole === "owner") return true;
    if (actorRole === "admin") return target.role !== "admin";
    return false;
  };

  return (
    <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
      <table className="w-full min-w-[860px] border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
            <th className="px-4 py-3">Member</th>
            <th className="px-4 py-3">Email</th>
            <th className="px-4 py-3">Workspace Role</th>
            <th className="px-4 py-3">Project Access</th>
            <th className="px-4 py-3">Member Since</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/15 font-ui text-xs">
          {members.map((m) => {
            const editable = canEditTarget(m);
            const busy = busyMemberId === m.id;
            const initials = (m.display_name || m.email || "BR")
              .split(/\s+/)
              .map((s) => s[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <tr key={m.id} className="hover:bg-cream/60 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    {m.avatar_url ? (
                      <img
                        src={m.avatar_url}
                        alt={m.display_name}
                        className="h-7 w-7 rounded-full border-[1.5px] border-ink object-cover"
                      />
                    ) : (
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-mor font-mono text-[10px] font-bold text-ink">
                        {initials}
                      </span>
                    )}
                    <div>
                      <p className="font-bold text-ink">
                        {m.display_name || "Workspace Member"}
                        {m.user_id === currentUserId ? " (You)" : ""}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                  {m.email || "—"}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <RoleBadge role={m.role} />
                    {editable && (
                      <select
                        aria-label={`Change role for ${m.display_name || m.email}`}
                        disabled={busy}
                        value={m.role}
                        onChange={(e) =>
                          onChangeRole(
                            m.id,
                            e.target.value as "admin" | "editor" | "viewer"
                          )
                        }
                        className="rounded border border-ink/40 bg-cream px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink disabled:opacity-50"
                      >
                        {actorRole === "owner" && (
                          <option value="admin">ADMIN</option>
                        )}
                        <option value="editor">EDITOR</option>
                        <option value="viewer">VIEWER</option>
                      </select>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-ink/85 font-semibold">
                  {formatScopeSummary(m)}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                  {new Date(m.joined_at).toLocaleDateString()}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={
                      m.status === "active"
                        ? "rounded border border-ink bg-[#D7F7E3] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink"
                        : "rounded border border-ink bg-[#FFD9C2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink"
                    }
                  >
                    {m.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {(actorRole === "owner" ||
                      actorRole === "admin" ||
                      m.user_id === currentUserId) && (
                      <button
                        type="button"
                        onClick={() => onViewMember(m)}
                        aria-label={`View ${m.display_name || m.email}`}
                        className="br-btn br-btn-ghost px-2.5 py-1 text-[10px]"
                      >
                        <Eye size={11} />
                        <span>View</span>
                      </button>
                    )}
                    {editable && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onManageAccess(m)}
                          className="br-btn br-btn-ghost px-2.5 py-1 text-[10px] disabled:opacity-50"
                        >
                          <FolderKey size={11} />
                          <span>Projects</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRequestRemove(m)}
                          aria-label={`Remove ${m.display_name || m.email}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/40 bg-cream text-ink hover:bg-[#FFD9C2] disabled:opacity-50"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
