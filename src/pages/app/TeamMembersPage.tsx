import React, { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RoleBadge } from "@/components/app/phase3/RoleBadge";
import { fetchSessionUser } from "@/lib/api";
import type { WorkspaceUser } from "@/data/appTypes";

export const TeamMembersPage: React.FC = () => {
  const [user, setUser] = useState<WorkspaceUser | null>(null);

  useEffect(() => {
    fetchSessionUser()
      .then(setUser)
      .catch(() => {});
  }, []);

  return (
    <AppShell
      activeSection="team"
      project={null}
      pageTitle="WORKSPACE MEMBERS"
      pageDescription="Manage the people involved in your projects."
      breadcrumbLabel="Collaboration & Members"
    >
      <section className="mb-6 rounded-lg border-2 border-ink bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
              WORKSPACE OWNER
            </span>
            <h2 className="mt-1 font-display text-2xl uppercase text-ink">
              {user?.displayName || "Local Workspace"}
            </h2>
            <p className="font-mono text-xs text-ink/70">
              {user?.email || "Session active"}
            </p>
          </div>
          <RoleBadge role="OWNER" />
        </div>
      </section>

      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <Users size={34} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-2xl uppercase text-ink">
          No additional collaborators yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
          Projects are isolated to your workspace account. Team invitations and shared roles will be enabled in a future collaboration release.
        </p>
      </div>
    </AppShell>
  );
};
