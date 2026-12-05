import React from "react";
import { Eye, Trash2 } from "lucide-react";
import type { WorkspaceMember, WorkspaceRole } from "@/data/mockPhase3";
import { RoleBadge } from "./RoleBadge";

interface MemberTableProps {
  members: WorkspaceMember[];
  onChangeRole: (memberId: string, role: WorkspaceRole) => void;
  onViewMember: (member: WorkspaceMember) => void;
  onRequestRemove: (member: WorkspaceMember) => void;
}

export const MemberTable: React.FC<MemberTableProps> = ({
  members,
  onChangeRole,
  onViewMember,
  onRequestRemove,
}) => (
  <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
    <table className="w-full min-w-[780px] border-collapse text-left">
      <thead>
        <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
          <th className="px-4 py-3">Member</th>
          <th className="px-4 py-3">Email</th>
          <th className="px-4 py-3">Role (Prototype)</th>
          <th className="px-4 py-3">Project Access</th>
          <th className="px-4 py-3">Joined Date</th>
          <th className="px-4 py-3">Status</th>
          <th className="px-4 py-3 text-right">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink/15 font-ui text-xs">
        {members.map((m) => (
          <tr key={m.id} className="hover:bg-cream/60 transition-colors">
            <td className="px-4 py-3 font-bold text-ink">{m.name}</td>
            <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
              {m.email}
            </td>
            <td className="px-4 py-3">
              <div className="flex items-center gap-2">
                <RoleBadge role={m.role} />
                <select
                  aria-label={`Change role for ${m.name}`}
                  value={m.role}
                  onChange={(e) =>
                    onChangeRole(m.id, e.target.value as WorkspaceRole)
                  }
                  className="rounded border border-ink/35 bg-cream px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink"
                >
                  <option value="OWNER">OWNER</option>
                  <option value="EDITOR">EDITOR</option>
                  <option value="REVIEWER">REVIEWER</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
              </div>
            </td>
            <td className="px-4 py-3 text-ink/80">
              {m.projectAccess.length} Projects
            </td>
            <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
              {m.joinedDate}
            </td>
            <td className="px-4 py-3">
              <span className="rounded border border-ink bg-[#D7F7E3] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                {m.status}
              </span>
            </td>
            <td className="px-4 py-3 text-right">
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onViewMember(m)}
                  aria-label={`View ${m.name}`}
                  className="br-btn br-btn-ghost px-2.5 py-1 text-[10px]"
                >
                  <Eye size={11} />
                  <span>View</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRequestRemove(m)}
                  aria-label={`Remove ${m.name}`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/35 bg-cream text-ink hover:bg-[#FFD9C2]"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
