import React, { useEffect, useState } from "react";
import { FolderKey, Save, X } from "lucide-react";
import type {
  ProjectPermission,
  ProjectScope,
  WorkspaceMemberRecord,
  WorkspaceProjectOption,
} from "@/data/appTypes";
import { updateMemberProjectAccessApi } from "@/lib/api";

interface ProjectAccessModalProps {
  open: boolean;
  workspaceId: string;
  member: WorkspaceMemberRecord | null;
  projects: WorkspaceProjectOption[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export const ProjectAccessModal: React.FC<ProjectAccessModalProps> = ({
  open,
  workspaceId,
  member,
  projects,
  onClose,
  onSaved,
}) => {
  const [scope, setScope] = useState<ProjectScope>("selected");
  const [selectedMap, setSelectedMap] = useState<Record<string, ProjectPermission>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    setScope(member.project_scope);
    const map: Record<string, ProjectPermission> = {};
    for (const grant of member.project_access) {
      map[grant.project_id] =
        member.role === "viewer" ? "viewer" : grant.permission;
    }
    setSelectedMap(map);
    setError(null);
  }, [member]);

  if (!open || !member) return null;

  const isViewerRole = member.role === "viewer";

  const toggleProject = (projectId: string) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[projectId]) {
        delete next[projectId];
      } else {
        next[projectId] = isViewerRole ? "viewer" : "editor";
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const assignments =
        scope === "selected"
          ? Object.entries(selectedMap).map(([project_id, permission]) => ({
              project_id,
              permission: isViewerRole ? ("viewer" as const) : permission,
            }))
          : [];
      await updateMemberProjectAccessApi(workspaceId, member.id, {
        project_scope: scope,
        assignments,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update project access."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-access-title"
    >
      <div className="w-full max-w-lg rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              <FolderKey size={11} /> PROJECT ACCESS CONTROL
            </span>
            <h2
              id="project-access-title"
              className="mt-2 font-display text-2xl uppercase text-ink"
            >
              {member.display_name || member.email}
            </h2>
            <p className="font-mono text-[11px] text-ink/70">
              Workspace Role: {member.role.toUpperCase()}
              {isViewerRole ? " (capped at Viewer project permission)" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project access modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="member-project-scope"
              className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
            >
              ACCESS SCOPE
            </label>
            <select
              id="member-project-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as ProjectScope)}
              className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
            >
              <option value="all">All permitted workspace projects</option>
              <option value="selected">Selected projects only</option>
              <option value="none">No project access</option>
            </select>
          </div>

          {scope === "selected" && (
            <div className="max-h-60 overflow-y-auto divide-y divide-ink/15 rounded-md border-[1.5px] border-ink bg-white">
              {projects.length === 0 ? (
                <p className="p-3 font-ui text-xs text-ink/70">
                  No projects exist in this workspace yet.
                </p>
              ) : (
                projects.map((p) => {
                  const checked = Boolean(selectedMap[p.id]);
                  const perm =
                    selectedMap[p.id] ?? (isViewerRole ? "viewer" : "editor");
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <label className="flex items-center gap-2 font-ui text-xs font-bold text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProject(p.id)}
                          className="h-4 w-4 accent-ink"
                        />
                        <span>{p.name}</span>
                      </label>
                      {checked && (
                        <select
                          aria-label={`Project permission for ${p.name}`}
                          value={perm}
                          disabled={isViewerRole}
                          onChange={(e) =>
                            setSelectedMap((prev) => ({
                              ...prev,
                              [p.id]: e.target.value as ProjectPermission,
                            }))
                          }
                          className="rounded border border-ink bg-cream px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink disabled:opacity-70"
                        >
                          <option value="viewer">VIEWER</option>
                          {!isViewerRole && (
                            <option value="editor">EDITOR</option>
                          )}
                        </select>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="br-btn br-btn-ghost px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="br-btn br-btn-haldi px-4 py-2 text-xs disabled:opacity-50"
            >
              <Save size={13} />
              <span>{saving ? "Saving..." : "Save Access"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
