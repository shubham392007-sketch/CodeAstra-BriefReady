import React, { useState } from "react";
import { UserPlus, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { InviteMemberModal } from "@/components/app/phase3/InviteMemberModal";
import { MemberTable } from "@/components/app/phase3/MemberTable";
import { ProjectAccessMatrix } from "@/components/app/phase3/ProjectAccessMatrix";
import { RoleBadge } from "@/components/app/phase3/RoleBadge";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  INITIAL_PENDING_INVITATIONS,
  ROLE_DESCRIPTIONS,
  SAMPLE_MEMBERS,
  type PendingInvitation,
  type WorkspaceMember,
  type WorkspaceRole,
} from "@/data/mockPhase3";
import { BAKERY_PROJECT } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

export const TeamMembersPage: React.FC = () => {
  const [members, setMembers] = useState<WorkspaceMember[]>(SAMPLE_MEMBERS);
  const [invitations, setInvitations] = useState<PendingInvitation[]>(
    INITIAL_PENDING_INVITATIONS
  );
  const [selectedRolePreview, setSelectedRolePreview] =
    useState<WorkspaceRole>("OWNER");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [viewMember, setViewMember] = useState<WorkspaceMember | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] =
    useState<WorkspaceMember | null>(null);
  const [confirmCancelInvite, setConfirmCancelInvite] =
    useState<PendingInvitation | null>(null);

  const handleChangeRole = (memberId: string, role: WorkspaceRole) => {
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, role } : m))
    );
  };

  const handleInviteSubmitted = (payload: {
    email: string;
    role: WorkspaceRole;
    projectAccess: string;
  }) => {
    const newInvite: PendingInvitation = {
      id: `INV-${Date.now()}`,
      email: payload.email,
      role: payload.role,
      projectAccess: payload.projectAccess,
      invitedDate: "Just now (Prototype)",
      status: "Pending",
    };
    setInvitations((prev) => [newInvite, ...prev]);
  };

  return (
    <AppShell
      activeSection="team"
      project={BAKERY_PROJECT}
      pageTitle="WORKSPACE MEMBERS"
      pageDescription="Manage the people involved in your projects."
      breadcrumbLabel="Collaboration & Members"
      primaryAction={
        <button
          type="button"
          onClick={() => setInviteOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <UserPlus size={15} />
          <span>Invite Member</span>
        </button>
      }
    >
      {/* Workspace Summary */}
      <section aria-label="Workspace summary" className="mb-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Workspace Name
            </span>
            <p className="mt-1 font-ui text-xs font-bold text-ink">
              BriefReady Studio (Sample)
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-cream p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Workspace Owner
            </span>
            <p className="mt-1 font-ui text-xs font-bold text-ink">
              Alex Morgan
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Total Members
            </span>
            <p className="mt-1 font-display text-3xl text-ink">
              {members.length}
            </p>
          </div>
          <div className="rounded-lg border-2 border-ink bg-[#FBF3B5] p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/75">
              Pending Invitations
            </span>
            <p className="mt-1 font-display text-3xl text-ink">
              {invitations.length}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker">
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              Your Role (Sample)
            </span>
            <div className="mt-1.5">
              <RoleBadge role="OWNER" />
            </div>
          </div>
        </div>
      </section>

      {/* Member List */}
      <section aria-label="Member list" className="mb-8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl uppercase text-ink">
            MEMBERS ({members.length})
          </h2>
          <SampleDataBadge />
        </div>
        <MemberTable
          members={members}
          onChangeRole={handleChangeRole}
          onViewMember={setViewMember}
          onRequestRemove={setConfirmRemoveMember}
        />
      </section>

      {/* Role Management & Description Panel */}
      <section
        aria-label="Role management"
        className="mb-8 rounded-lg border-2 border-ink bg-cream-2 p-5 shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-2xl uppercase text-ink">
            ROLE DESCRIPTIONS (PROPOSED PROTOTYPE ROLES)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 grid grid-cols-2 gap-2">
            {(["OWNER", "EDITOR", "REVIEWER", "VIEWER"] as WorkspaceRole[]).map(
              (r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRolePreview(r)}
                  className={cn(
                    "rounded-md border-2 border-ink p-3 text-left transition-all",
                    selectedRolePreview === r
                      ? "bg-haldi shadow-btn"
                      : "bg-white hover:bg-cream"
                  )}
                >
                  <RoleBadge role={r} />
                </button>
              )
            )}
          </div>

          <div className="lg:col-span-7 rounded-md border-2 border-ink bg-white p-4">
            <div className="flex items-center gap-2">
              <RoleBadge role={selectedRolePreview} />
              <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                PROPOSED PERMISSION SCOPE
              </span>
            </div>
            <p className="mt-2 font-ui text-sm font-semibold text-ink">
              {ROLE_DESCRIPTIONS[selectedRolePreview]}
            </p>
            <p className="mt-1 font-ui text-xs text-ink/70">
              Visual role preview only — no server-side permission enforcement is active in this frontend prototype.
            </p>
          </div>
        </div>
      </section>

      {/* Project Access Matrix */}
      <section aria-label="Project access matrix" className="mb-8 space-y-3">
        <h2 className="font-display text-2xl uppercase text-ink">
          PROJECT ACCESS MATRIX
        </h2>
        <ProjectAccessMatrix members={members} />
      </section>

      {/* Pending Invitations */}
      <section aria-label="Pending invitations" className="space-y-3">
        <h2 className="font-display text-2xl uppercase text-ink">
          PENDING INVITATIONS ({invitations.length})
        </h2>
        {invitations.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-6 text-center font-ui text-xs text-ink/75">
            No pending prototype invitations.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-sticker">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                  <th className="px-4 py-2.5">Invitee</th>
                  <th className="px-4 py-2.5">Assigned Role</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Invitation Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15 font-ui text-xs">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-bold text-ink">
                      {inv.email}
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={inv.role} />
                    </td>
                    <td className="px-4 py-3 text-ink/80">
                      {inv.projectAccess}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                      {inv.invitedDate}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-ink bg-[#FBF3B5] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setConfirmCancelInvite(inv)}
                        className="br-btn br-btn-ghost px-2.5 py-1 text-[10px]"
                      >
                        Cancel Invitation
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Invite Member Modal */}
      <InviteMemberModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInviteSubmitted={handleInviteSubmitted}
      />

      {/* View Member Modal */}
      {viewMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <RoleBadge role={viewMember.role} />
                <h2 className="mt-2 font-display text-2xl uppercase text-ink">
                  {viewMember.name}
                </h2>
                <p className="font-mono text-xs text-ink/75">
                  {viewMember.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMember(null)}
                aria-label="Close member details"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-ink bg-cream-2"
              >
                <X size={15} />
              </button>
            </div>
            <p className="mt-3 font-ui text-xs text-ink/80">
              {ROLE_DESCRIPTIONS[viewMember.role]}
            </p>
            <div className="mt-3 rounded border border-ink/25 bg-white p-3 font-ui text-xs">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                ASSIGNED PROJECTS
              </p>
              <p className="mt-1 font-semibold text-ink">
                {viewMember.projectAccess.join(", ")}
              </p>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setViewMember(null)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Remove Member Prototype Modal */}
      {confirmRemoveMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h2 className="font-display text-2xl uppercase text-ink">
              REMOVE MEMBER (PROTOTYPE)?
            </h2>
            <p className="mt-2 font-ui text-xs text-ink/80">
              Remove <strong>{confirmRemoveMember.name}</strong> from the local
              mock list? No real user account or permissions are affected.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveMember(null)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setMembers((prev) =>
                    prev.filter((m) => m.id !== confirmRemoveMember.id)
                  );
                  setConfirmRemoveMember(null);
                }}
                className="br-btn bg-kesari text-cream px-4 py-2"
              >
                Remove Locally
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Invitation Prototype Modal */}
      {confirmCancelInvite && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h2 className="font-display text-2xl uppercase text-ink">
              CANCEL INVITATION (PROTOTYPE)?
            </h2>
            <p className="mt-2 font-ui text-xs text-ink/80">
              Cancel the sample invitation for{" "}
              <strong>{confirmCancelInvite.email}</strong>?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelInvite(null)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => {
                  setInvitations((prev) =>
                    prev.filter((i) => i.id !== confirmCancelInvite.id)
                  );
                  setConfirmCancelInvite(null);
                }}
                className="br-btn bg-kesari text-cream px-4 py-2"
              >
                Cancel Invitation
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
