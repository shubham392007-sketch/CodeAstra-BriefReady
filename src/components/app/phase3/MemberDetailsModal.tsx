import React, { useEffect, useState } from "react";
import { Clock, ShieldCheck, X } from "lucide-react";
import type { WorkspaceMemberRecord } from "@/data/appTypes";
import { getWorkspaceMemberDetailApi } from "@/lib/api";
import { RoleBadge } from "./RoleBadge";

interface MemberDetailsModalProps {
  open: boolean;
  workspaceId: string;
  member: WorkspaceMemberRecord | null;
  onClose: () => void;
}

export const MemberDetailsModal: React.FC<MemberDetailsModalProps> = ({
  open,
  workspaceId,
  member,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<WorkspaceMemberRecord | null>(null);
  const [activity, setActivity] = useState<
    Array<{
      id: string;
      actor_name: string;
      action: string;
      project_name: string | null;
      created_at: string;
    }>
  >([]);

  useEffect(() => {
    if (!open || !member) return;
    setLoading(true);
    setError(null);
    getWorkspaceMemberDetailApi(workspaceId, member.id)
      .then((res) => {
        setDetail(res.member);
        setActivity(res.activity);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Failed to load member details."
        );
      })
      .finally(() => setLoading(false));
  }, [open, workspaceId, member]);

  if (!open || !member) return null;

  const shown = detail ?? member;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-detail-title"
    >
      <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card my-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              <ShieldCheck size={11} /> MEMBER PROFILE &amp; ACCESS
            </span>
            <h2
              id="member-detail-title"
              className="mt-2 font-display text-2xl uppercase text-ink"
            >
              {shown.display_name || shown.email}
            </h2>
            <p className="font-mono text-xs text-ink/75">{shown.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close member details"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-lg border-2 border-ink bg-white p-3.5 text-xs">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
              ROLE
            </span>
            <div className="mt-1">
              <RoleBadge role={shown.role} />
            </div>
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
              PROJECT SCOPE
            </span>
            <p className="mt-1 font-bold uppercase text-ink">
              {shown.role === "owner" ? "all" : shown.project_scope}
            </p>
          </div>
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
              JOINED
            </span>
            <p className="mt-1 font-mono text-[11px] font-bold text-ink">
              {new Date(shown.joined_at).toLocaleDateString()}
            </p>
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded border border-ink bg-[#FFD9C2] p-2.5 font-ui text-xs font-bold text-ink">
            {error}
          </p>
        )}

        <div className="mt-4">
          <h3 className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-1.5">
            ASSIGNED PROJECTS
          </h3>
          {shown.role === "owner" || shown.project_scope === "all" ? (
            <p className="rounded-md border border-ink/25 bg-white p-3 font-ui text-xs font-semibold text-ink">
              Access to all workspace projects ({shown.role === "viewer" ? "Viewer" : "Editor"} permission).
            </p>
          ) : shown.project_scope === "none" || shown.project_access.length === 0 ? (
            <p className="rounded-md border border-ink/25 bg-white p-3 font-ui text-xs text-ink/70">
              No individual projects currently assigned.
            </p>
          ) : (
            <div className="divide-y divide-ink/15 rounded-md border border-ink bg-white">
              {shown.project_access.map((grant) => (
                <div
                  key={grant.project_id}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <span className="font-bold text-ink">{grant.project_name}</span>
                  <RoleBadge role={grant.permission} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4">
          <h3 className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-1.5">
            MEMBER ACCESS HISTORY
          </h3>
          {loading ? (
            <div className="h-20 animate-pulse rounded-md bg-cream-2" />
          ) : activity.length === 0 ? (
            <p className="rounded-md border border-ink/25 bg-white p-3 font-ui text-xs text-ink/70">
              No recorded membership changes yet.
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto divide-y divide-ink/15 rounded-md border border-ink bg-white">
              {activity.map((item) => (
                <div key={item.id} className="px-3 py-2 font-ui text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      {item.action.replace(/_/g, " ")}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink/60">
                      <Clock size={10} />
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink/75">
                    By {item.actor_name}
                    {item.project_name ? ` · Project: ${item.project_name}` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="br-btn br-btn-haldi px-4 py-2 text-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
