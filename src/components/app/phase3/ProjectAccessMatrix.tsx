import React from "react";
import type { WorkspaceMember } from "@/data/mockPhase3";
import { RoleBadge } from "./RoleBadge";

const MATRIX_PROJECTS = [
  "Bakery Website",
  "Portfolio Website",
  "Mobile Application",
  "Brand Identity Project",
];

interface ProjectAccessMatrixProps {
  members: WorkspaceMember[];
}

export const ProjectAccessMatrix: React.FC<ProjectAccessMatrixProps> = ({
  members,
}) => (
  <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
    <table className="w-full min-w-[680px] border-collapse text-left">
      <thead>
        <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
          <th className="px-4 py-3">Member</th>
          {MATRIX_PROJECTS.map((proj) => (
            <th key={proj} className="px-3 py-3 text-center">
              {proj}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-ink/15 font-ui text-xs">
        {members.map((m) => (
          <tr key={m.id}>
            <td className="px-4 py-3 font-bold text-ink">{m.name}</td>
            {MATRIX_PROJECTS.map((proj) => {
              const hasAccess = m.projectAccess.includes(proj);
              return (
                <td key={proj} className="px-3 py-3 text-center">
                  {hasAccess ? (
                    <RoleBadge role={m.role} />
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
