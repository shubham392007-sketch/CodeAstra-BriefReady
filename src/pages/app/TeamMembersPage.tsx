import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  FolderKanban,
  Mail,
  Pencil,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { InviteMemberModal } from "@/components/app/phase3/InviteMemberModal";
import { MemberDetailsModal } from "@/components/app/phase3/MemberDetailsModal";
import { MemberTable } from "@/components/app/phase3/MemberTable";
import { ProjectAccessMatrix } from "@/components/app/phase3/ProjectAccessMatrix";
import { ProjectAccessModal } from "@/components/app/phase3/ProjectAccessModal";
import { RoleBadge } from "@/components/app/phase3/RoleBadge";
import { useAuth } from "@/context/AuthContext";
import type {
  WorkspaceDashboardData,
  WorkspaceInvitationRecord,
  WorkspaceMemberRecord,
  WorkspaceSummary,
} from "@/data/appTypes";
import {
  getWorkspaceDashboardApi,
  listWorkspacesApi,
  removeWorkspaceMemberApi,
  resendWorkspaceInvitationApi,
  revokeWorkspaceInvitationApi,
  updateWorkspaceMemberRoleApi,
  updateWorkspaceSettingsApi,
} from "@/lib/api";

function formatActionLabel(action: string): string {
  const map: Record<string, string> = {
    invitation_created: "Invitation created",
    invitation_sent: "Invitation email sent",
    invitation_send_failed: "Invitation email delivery failed",
    invitation_accepted: "Invitation accepted",
    invitation_resent: "Invitation resent (token rotated)",
    invitation_revoked: "Invitation revoked",
    member_role_changed: "Member role changed",
    project_access_granted: "Project access granted",
    project_access_changed: "Project access updated",
    project_access_revoked: "Project access revoked",
    member_removed: "Member removed",
    workspace_updated: "Workspace settings updated",
  };
  return map[action] || action.replace(/_/g, " ");
}

export const TeamMembersPage: React.FC = () => {
  const { user: authUser } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>("");
  const [dashboard, setDashboard] = useState<WorkspaceDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [memberSearch, setMemberSearch] = useState("");
  const [inviteFilter, setInviteFilter] = useState<"pending" | "all">("pending");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [viewMember, setViewMember] = useState<WorkspaceMemberRecord | null>(null);
  const [accessMember, setAccessMember] = useState<WorkspaceMemberRecord | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<WorkspaceMemberRecord | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<WorkspaceInvitationRecord | null>(null);

  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [editingWsName, setEditingWsName] = useState(false);
  const [wsNameDraft, setWsNameDraft] = useState("");

  const loadWorkspacesAndDashboard = useCallback(
    async (preferredId?: string) => {
      setLoading(true);
      setError(null);
      try {
        const wsRes = await listWorkspacesApi();
        setWorkspaces(wsRes.workspaces);
        const targetId =
          preferredId && wsRes.workspaces.some((w) => w.id === preferredId)
            ? preferredId
            : activeWorkspaceId &&
                wsRes.workspaces.some((w) => w.id === activeWorkspaceId)
              ? activeWorkspaceId
              : wsRes.owned_workspace_id || wsRes.workspaces[0]?.id || "";
        setActiveWorkspaceId(targetId);

        if (targetId) {
          const data = await getWorkspaceDashboardApi(targetId);
          setDashboard(data);
          setWsNameDraft(data.workspace.name);
        } else {
          setDashboard(null);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load workspace collaboration data."
        );
      } finally {
        setLoading(false);
      }
    },
    [activeWorkspaceId]
  );

  useEffect(() => {
    void loadWorkspacesAndDashboard();
  }, []);

  const refreshActiveDashboard = useCallback(async () => {
    if (!activeWorkspaceId) return;
    const data = await getWorkspaceDashboardApi(activeWorkspaceId);
    setDashboard(data);
    setWsNameDraft(data.workspace.name);
  }, [activeWorkspaceId]);

  const handleWorkspaceSwitch = async (nextId: string) => {
    setActiveWorkspaceId(nextId);
    await loadWorkspacesAndDashboard(nextId);
  };

  const handleSaveWorkspaceName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dashboard || !wsNameDraft.trim()) return;
    setError(null);
    try {
      await updateWorkspaceSettingsApi(dashboard.workspace.id, {
        name: wsNameDraft.trim(),
      });
      setEditingWsName(false);
      setNotice("Workspace name updated.");
      await loadWorkspacesAndDashboard(dashboard.workspace.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update workspace name."
      );
    }
  };

  const handleChangeRole = async (
    memberId: string,
    role: "admin" | "editor" | "viewer"
  ) => {
    if (!dashboard) return;
    setBusyMemberId(memberId);
    setError(null);
    setNotice(null);
    try {
      await updateWorkspaceMemberRoleApi(dashboard.workspace.id, memberId, role);
      setNotice(`Member role updated to ${role.toUpperCase()}.`);
      await refreshActiveDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to change member role."
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!dashboard || !confirmRemove) return;
    setBusyMemberId(confirmRemove.id);
    setError(null);
    setNotice(null);
    try {
      await removeWorkspaceMemberApi(dashboard.workspace.id, confirmRemove.id);
      setNotice(
        `${confirmRemove.display_name || confirmRemove.email} was removed from the workspace and lost all project access.`
      );
      setConfirmRemove(null);
      await refreshActiveDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove workspace member."
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleResendInvitation = async (inv: WorkspaceInvitationRecord) => {
    if (!dashboard) return;
    setBusyInviteId(inv.id);
    setError(null);
    setNotice(null);
    try {
      await resendWorkspaceInvitationApi(dashboard.workspace.id, inv.id);
      setNotice(
        `Fresh invitation sent to ${inv.email}. Any previous invitation link has been invalidated.`
      );
      await refreshActiveDashboard();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to resend invitation email."
      );
      await refreshActiveDashboard();
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleConfirmRevokeInvitation = async () => {
    if (!dashboard || !confirmRevoke) return;
    setBusyInviteId(confirmRevoke.id);
    setError(null);
    setNotice(null);
    try {
      await revokeWorkspaceInvitationApi(
        dashboard.workspace.id,
        confirmRevoke.id
      );
      setNotice(`Invitation for ${confirmRevoke.email} has been revoked.`);
      setConfirmRevoke(null);
      await refreshActiveDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to revoke invitation."
      );
    } finally {
      setBusyInviteId(null);
    }
  };

  const filteredMembers = useMemo(() => {
    const list = dashboard?.members ?? [];
    const q = memberSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [dashboard?.members, memberSearch]);

  const visibleInvitations = useMemo(() => {
    const list = dashboard?.invitations ?? [];
    if (inviteFilter === "pending") {
      return list.filter((i) => i.status === "pending");
    }
    return list;
  }, [dashboard?.invitations, inviteFilter]);

  const canManageTeam =
    dashboard?.current_user_role === "owner" ||
    dashboard?.current_user_role === "admin";
  const isOwner = dashboard?.current_user_role === "owner";

  return (
    <AppShell
      activeSection="team"
      project={null}
      pageTitle="COLLABORATION & MEMBERS"
      pageDescription="Invite teammates by email, manage workspace roles, and control per-project permissions."
      breadcrumbLabel="Collaboration & Members"
      primaryAction={
        canManageTeam ? (
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="br-btn br-btn-haldi px-4 py-2.5 text-xs"
          >
            <UserPlus size={15} />
            <span>Invite Member</span>
          </button>
        ) : undefined
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#FFD9C2] px-4 py-3 font-ui text-xs font-bold text-ink shadow-sticker"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={15} />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#D7F7E3] px-4 py-3 font-ui text-xs font-bold text-ink shadow-sticker"
        >
          <span className="inline-flex items-center gap-2">
            <Check size={15} />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
          <div className="h-64 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
        </div>
      ) : !dashboard ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <Users size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-2xl uppercase text-ink">
            Workspace Unavailable
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
            Unable to load workspace membership details right now.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Workspace Header & Switcher */}
          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                    <Building2 size={11} /> WORKSPACE
                  </span>
                  <RoleBadge role={dashboard.current_user_role} />
                </div>

                {editingWsName ? (
                  <form
                    onSubmit={handleSaveWorkspaceName}
                    className="mt-2 flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={wsNameDraft}
                      onChange={(e) => setWsNameDraft(e.target.value)}
                      maxLength={80}
                      className="rounded-md border-2 border-ink bg-cream px-3 py-1.5 font-display text-xl uppercase text-ink"
                    />
                    <button
                      type="submit"
                      className="br-btn br-btn-haldi px-3 py-1.5 text-xs"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWsName(false);
                        setWsNameDraft(dashboard.workspace.name);
                      }}
                      className="br-btn br-btn-ghost px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="mt-1.5 flex items-center gap-2">
                    <h2 className="font-display text-2xl uppercase text-ink truncate">
                      {dashboard.workspace.name}
                    </h2>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setEditingWsName(true)}
                        aria-label="Edit workspace name"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/30 bg-cream hover:bg-haldi"
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                  </div>
                )}
                <p className="mt-0.5 font-mono text-xs text-ink/70">
                  Owner: {dashboard.overview.owner_name}
                  {dashboard.overview.owner_email
                    ? ` (${dashboard.overview.owner_email})`
                    : ""}
                </p>
              </div>

              {workspaces.length > 1 && (
                <div>
                  <label
                    htmlFor="workspace-switcher"
                    className="block font-mono text-[10px] font-bold uppercase text-ink/60 mb-1"
                  >
                    SWITCH WORKSPACE
                  </label>
                  <select
                    id="workspace-switcher"
                    value={dashboard.workspace.id}
                    onChange={(e) => void handleWorkspaceSwitch(e.target.value)}
                    className="rounded-md border-2 border-ink bg-cream px-3 py-2 font-ui text-xs font-bold text-ink"
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name} ({ws.my_role?.toUpperCase() || "MEMBER"})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {canManageTeam && !dashboard.overview.email_configured && (
              <div className="mt-4 flex items-start gap-2 rounded-md border-[1.5px] border-ink bg-[#FFF3CD] p-3 font-ui text-xs text-ink">
                <Mail size={15} className="shrink-0 mt-0.5" />
                <span>
                  <strong>Resend email delivery is not configured on the server.</strong>{" "}
                  Configure{" "}
                  <code className="font-mono font-bold">
                    {dashboard.overview.email_missing_vars.join(", ") ||
                      "RESEND_API_KEY, RESEND_FROM_EMAIL, APP_BASE_URL"}
                  </code>{" "}
                  in your backend environment to send invitation emails.
                </span>
              </div>
            )}
          </section>

          {/* Real Database-Backed Overview KPIs */}
          <section aria-label="Workspace overview" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker">
              <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                Total Members
              </span>
              <p className="mt-2 font-display text-3xl text-ink">
                {dashboard.overview.total_members}
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-4 shadow-sticker">
              <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                Active Members
              </span>
              <p className="mt-2 font-display text-3xl text-ink">
                {dashboard.overview.active_members}
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-[#FFF3CD] p-4 shadow-sticker">
              <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                Pending Invites
              </span>
              <p className="mt-2 font-display text-3xl text-ink">
                {dashboard.overview.pending_invitations}
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-[#DDF0FA] p-4 shadow-sticker">
              <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                Shared Projects
              </span>
              <p className="mt-2 font-display text-3xl text-ink">
                {dashboard.overview.shared_projects}
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker col-span-2 sm:col-span-1">
              <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                Workspace Owner
              </span>
              <p className="mt-2 font-display text-lg uppercase leading-tight text-ink truncate">
                {dashboard.overview.owner_name}
              </p>
            </div>
          </section>

          {/* Team Members Table */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl uppercase text-ink">
                  TEAM MEMBERS ({filteredMembers.length})
                </h2>
                <p className="font-ui text-xs text-ink/75">
                  Workspace role establishes the maximum project-level permission a member can hold.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
                />
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members..."
                  aria-label="Search team members"
                  className="w-full rounded-full border-[1.5px] border-ink bg-white py-1.5 pl-9 pr-3 font-ui text-xs text-ink"
                />
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center font-ui text-xs text-ink/75">
                No members match your search.
              </div>
            ) : (
              <MemberTable
                members={filteredMembers}
                actorRole={dashboard.current_user_role}
                currentUserId={authUser?.id || ""}
                busyMemberId={busyMemberId}
                onChangeRole={(memberId, role) =>
                  void handleChangeRole(memberId, role)
                }
                onManageAccess={(m) => setAccessMember(m)}
                onViewMember={(m) => setViewMember(m)}
                onRequestRemove={(m) => setConfirmRemove(m)}
              />
            )}
          </section>

          {/* Pending & Recent Invitations (Owner/Admin only) */}
          {canManageTeam && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl uppercase text-ink">
                    INVITATIONS ({visibleInvitations.length})
                  </h2>
                  <p className="font-ui text-xs text-ink/75">
                    Single-use cryptographic invitations bound to the recipient&rsquo;s email address.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteFilter("pending")}
                    className={
                      inviteFilter === "pending"
                        ? "br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
                        : "br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                    }
                  >
                    Pending Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteFilter("all")}
                    className={
                      inviteFilter === "all"
                        ? "br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
                        : "br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                    }
                  >
                    All History
                  </button>
                </div>
              </div>

              {visibleInvitations.length === 0 ? (
                <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
                  <Mail size={26} className="mx-auto text-ink/60" />
                  <p className="mt-2 font-display text-xl uppercase text-ink">
                    No {inviteFilter === "pending" ? "pending " : ""}invitations
                  </p>
                  <p className="mt-1 font-ui text-xs text-ink/70">
                    Click &ldquo;Invite Member&rdquo; to invite a teammate via email.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
                  <table className="w-full min-w-[820px] border-collapse text-left">
                    <thead>
                      <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                        <th className="px-4 py-3">Invited Email</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Project Scope</th>
                        <th className="px-4 py-3">Invited</th>
                        <th className="px-4 py-3">Expires</th>
                        <th className="px-4 py-3">Status &amp; Delivery</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/15 font-ui text-xs">
                      {visibleInvitations.map((inv) => {
                        const busy = busyInviteId === inv.id;
                        const canActOnInvite =
                          inv.status !== "accepted" &&
                          inv.status !== "revoked" &&
                          (isOwner || inv.role !== "admin");
                        return (
                          <tr key={inv.id} className="hover:bg-cream/60">
                            <td className="px-4 py-3 font-mono text-xs font-bold text-ink">
                              {inv.email}
                            </td>
                            <td className="px-4 py-3">
                              <RoleBadge role={inv.role} />
                            </td>
                            <td className="px-4 py-3 text-ink/85">
                              {inv.project_scope === "all"
                                ? "All workspace projects"
                                : inv.project_scope === "none"
                                  ? "No project access"
                                  : `${inv.project_assignments.length} selected project(s)`}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                              {new Date(inv.created_at).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                              {new Date(inv.expires_at).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={
                                    inv.status === "accepted"
                                      ? "rounded border border-ink bg-[#D7F7E3] px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                                      : inv.status === "pending"
                                        ? "rounded border border-ink bg-[#FFF3CD] px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                                        : "rounded border border-ink bg-[#FFD9C2] px-2 py-0.5 font-mono text-[10px] font-bold uppercase"
                                  }
                                >
                                  {inv.status}
                                </span>
                                {inv.status === "pending" && (
                                  <span
                                    title={inv.delivery_error || undefined}
                                    className={
                                      inv.delivery_status === "sent"
                                        ? "rounded border border-ink/30 bg-cream px-2 py-0.5 font-mono text-[10px] font-bold text-ink"
                                        : "rounded border border-ink bg-[#FFD9C2] px-2 py-0.5 font-mono text-[10px] font-bold text-ink"
                                    }
                                  >
                                    {inv.delivery_status === "sent"
                                      ? "Email Sent"
                                      : inv.delivery_status === "failed"
                                        ? "Delivery Failed"
                                        : "Pending Send"}
                                  </span>
                                )}
                              </div>
                              {inv.delivery_status === "failed" &&
                                inv.delivery_error && (
                                  <p className="mt-1 max-w-xs text-[11px] text-kesari font-semibold">
                                    {inv.delivery_error}
                                  </p>
                                )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {canActOnInvite ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleResendInvitation(inv)
                                    }
                                    className="br-btn br-btn-ghost px-2.5 py-1 text-[10px] disabled:opacity-50"
                                  >
                                    <RefreshCw size={11} />
                                    <span>
                                      {inv.delivery_status === "failed"
                                        ? "Retry Send"
                                        : "Resend"}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmRevoke(inv)}
                                    className="inline-flex items-center gap-1 rounded border border-ink bg-[#FFD9C2] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:bg-haldi disabled:opacity-50"
                                  >
                                    <XCircle size={11} />
                                    <span>Revoke</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-[10px] text-ink/45">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Project Access Matrix */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <FolderKanban size={18} className="text-ink" />
              <h2 className="font-display text-2xl uppercase text-ink">
                PROJECT ACCESS MATRIX
              </h2>
            </div>
            <ProjectAccessMatrix
              members={dashboard.members}
              projects={dashboard.projects}
            />
          </section>

          {/* Collaboration Activity History */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-ink" />
              <h2 className="font-display text-2xl uppercase text-ink">
                COLLABORATION ACTIVITY HISTORY
              </h2>
            </div>
            {dashboard.activity.length === 0 ? (
              <div className="rounded-lg border-2 border-dashed border-ink/35 bg-cream-2 p-6 text-center font-ui text-xs text-ink/75">
                Membership and project-sharing events will appear here automatically.
              </div>
            ) : (
              <div className="divide-y divide-ink/15 rounded-lg border-2 border-ink bg-white shadow-card">
                {dashboard.activity.slice(0, 25).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-ui text-xs"
                  >
                    <div>
                      <span className="font-bold text-ink">
                        {formatActionLabel(item.action)}
                      </span>
                      <span className="text-ink/75">
                        {" · "}Actor: <strong>{item.actor_name || item.actor_email}</strong>
                        {item.target_email ? ` · Target: ${item.target_email}` : ""}
                        {item.project_name ? ` · Project: ${item.project_name}` : ""}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink/60">
                      <Clock size={11} />
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modals */}
      {dashboard && (
        <>
          <InviteMemberModal
            open={inviteOpen}
            workspaceId={dashboard.workspace.id}
            workspaceName={dashboard.workspace.name}
            actorRole={dashboard.current_user_role}
            projects={dashboard.projects}
            emailConfigured={dashboard.overview.email_configured}
            onClose={() => setInviteOpen(false)}
            onInvited={async (invitedEmail) => {
              if (invitedEmail) {
                setNotice(
                  `Invitation email sent to ${invitedEmail}. Ask them to check their Inbox (and Spam/Promotions folder if it's their first email from this domain).`
                );
              }
              await refreshActiveDashboard();
            }}
          />

          <ProjectAccessModal
            open={Boolean(accessMember)}
            workspaceId={dashboard.workspace.id}
            member={accessMember}
            projects={dashboard.projects}
            onClose={() => setAccessMember(null)}
            onSaved={refreshActiveDashboard}
          />

          <MemberDetailsModal
            open={Boolean(viewMember)}
            workspaceId={dashboard.workspace.id}
            member={viewMember}
            onClose={() => setViewMember(null)}
          />
        </>
      )}

      {/* Remove Member Confirmation Modal */}
      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-remove-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h2
              id="confirm-remove-title"
              className="font-display text-2xl uppercase text-ink"
            >
              REMOVE TEAM MEMBER?
            </h2>
            <p className="mt-2 font-ui text-xs leading-relaxed text-ink/85">
              Removing{" "}
              <strong>{confirmRemove.display_name || confirmRemove.email}</strong>{" "}
              immediately revokes their workspace membership and all project and file access. Existing projects and documents are preserved.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="br-btn br-btn-ghost px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyMemberId === confirmRemove.id}
                onClick={() => void handleConfirmRemoveMember()}
                className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-[#FFD9C2] px-4 py-2 font-ui text-xs font-bold uppercase text-ink shadow-btn hover:bg-haldi disabled:opacity-50"
              >
                <span>
                  {busyMemberId === confirmRemove.id
                    ? "Removing..."
                    : "Remove Member"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Invitation Confirmation Modal */}
      {confirmRevoke && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-revoke-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h2
              id="confirm-revoke-title"
              className="font-display text-2xl uppercase text-ink"
            >
              REVOKE INVITATION?
            </h2>
            <p className="mt-2 font-ui text-xs leading-relaxed text-ink/85">
              Revoking the invitation for{" "}
              <strong>{confirmRevoke.email}</strong> immediately invalidates their acceptance link.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRevoke(null)}
                className="br-btn br-btn-ghost px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyInviteId === confirmRevoke.id}
                onClick={() => void handleConfirmRevokeInvitation()}
                className="inline-flex items-center gap-1.5 rounded-md border-2 border-ink bg-[#FFD9C2] px-4 py-2 font-ui text-xs font-bold uppercase text-ink shadow-btn hover:bg-haldi disabled:opacity-50"
              >
                <Send size={12} />
                <span>
                  {busyInviteId === confirmRevoke.id
                    ? "Revoking..."
                    : "Revoke Invitation"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
