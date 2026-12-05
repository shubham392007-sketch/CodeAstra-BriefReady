import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  Eye,
  GitBranch,
  MoreVertical,
  Redo2,
  Undo2,
} from "lucide-react";

interface DocumentEditorHeaderProps {
  projectId: string;
  projectName: string;
  title: string;
  onTitleChange: (next: string) => void;
  draftStatus: string;
  lastSavedLabel: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  previewMode: boolean;
  onTogglePreview: () => void;
  templateBanner?: string | null;
}

export const DocumentEditorHeader: React.FC<DocumentEditorHeaderProps> = ({
  projectId,
  projectName,
  title,
  onTitleChange,
  draftStatus,
  lastSavedLabel,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  previewMode,
  onTogglePreview,
  templateBanner,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="mb-4 rounded-lg border-2 border-ink bg-white p-3.5 sm:p-4 shadow-sticker">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono font-semibold text-ink/65 pb-2.5 border-b border-ink/15">
        <span>
          Projects / {projectName} / Documents /{" "}
          <strong className="text-ink">Project Proposal</strong>
        </span>
        {templateBanner && (
          <span className="rounded bg-haldi border border-ink px-2 py-0.5 text-[10px] font-bold uppercase text-ink">
            Template: {templateBanner}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <Link
            to={`/app/projects/${projectId}`}
            className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream px-3 py-1.5 font-ui text-xs font-bold text-ink hover:bg-haldi"
          >
            <ArrowLeft size={13} />
            <span>Back to Project</span>
          </Link>

          <input
            type="text"
            aria-label="Document title"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className="min-w-[220px] flex-1 rounded-md border-[1.5px] border-ink/30 bg-cream/60 px-2.5 py-1.5 font-display text-lg sm:text-xl uppercase text-ink focus:border-ink focus:bg-white"
          />

          <span className="rounded-[6px] border border-ink bg-[#FBF3B5] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            {draftStatus}
          </span>
          <span className="font-mono text-[10px] font-semibold text-ink/65">
            {lastSavedLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (local simulation)"
            aria-label="Undo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi disabled:opacity-40"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (local simulation)"
            aria-label="Redo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi disabled:opacity-40"
          >
            <Redo2 size={14} />
          </button>

          <button
            type="button"
            onClick={onTogglePreview}
            className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
          >
            <Eye size={13} />
            <span>{previewMode ? "Return to Editor" : "Preview"}</span>
          </button>

          <Link
            to={`/app/documents/${projectId}/versions`}
            className="br-btn br-btn-mor px-3 py-1.5 text-[11px]"
          >
            <GitBranch size={13} />
            <span>Version History</span>
          </Link>

          <Link
            to="/app/exports"
            className="br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
          >
            <Download size={13} />
            <span>Export</span>
          </Link>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-label="More document options"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream hover:bg-haldi"
            >
              <MoreVertical size={14} />
            </button>
            {moreOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setMoreOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1 w-48 rounded-md border-2 border-ink bg-cream p-1.5 shadow-btn"
                >
                  <Link
                    to="/app/templates"
                    onClick={() => setMoreOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Browse Templates
                  </Link>
                  <Link
                    to={`/app/workspace/${projectId}`}
                    onClick={() => setMoreOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Requirement Workspace
                  </Link>
                  <Link
                    to={`/app/pdf-editor/${projectId}`}
                    onClick={() => setMoreOpen(false)}
                    className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                  >
                    Open PDF Editor
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
