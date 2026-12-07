import React from "react";
import type {
  WorkspaceMemberRecord,
  WorkspaceProjectOption,
} from "@/data/appTypes";
import { RoleBadge } from "./RoleBadge";

interface ProjectAccessMatrixProps {
  members: WorkspaceMemberRecord[];
  projects: WorkspaceProjectOption[];
}

export const ProjectAccessMatrix: React.FC<ProjectAccessMatrixProps> = ({
  members,
  projects,
}) => {
  if (projects.length === 0) {
    return (
      <div className="rounded-lg border-2 border-dashed border-ink/35 bg-cream-2 p-6 text-center font-ui text-xs text-ink/75">
        Create a project first to view or assign project-level permissions across team members.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
      <table className="w-full min-w-[680px] border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
            <th className="px-4 py-3">Member</th>
            {projects.map((proj) => (
              <th key={proj.id} className="px-3 py-3 text-center">
                {proj.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/15 font-ui text-xs">
          {members.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-3 font-bold text-ink">
                {m.display_name || m.email}
              </td>
              {projects.map((proj) => {
                let effective: "owner" | "editor" | "viewer" | null = null;
                if (m.role === "owner") {
                  effective = "owner";
                } else if (m.project_scope === "all") {
                  effective = m.role === "viewer" ? "viewer" : "editor";
                } else if (m.project_scope === "selected") {
                  const grant = m.project_access.find(
                    (a) => a.project_id === proj.id
                  );
                  if (grant) {
                    effective =
                      m.role === "viewer" ? "viewer" : grant.permission;
                  }
                }

                return (
                  <td key={proj.id} className="px-3 py-3 text-center">
                    {effective ? (
                      <RoleBadge role={effective} />
                    ) : (
                      <span className="font-mono text-[10px] text-ink/45">
                        No Access
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
