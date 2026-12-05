import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Eye, FileText } from "lucide-react";
import type {
  ExportFormatId,
  ProjectDocumentRecord,
} from "@/data/mockProjects";

interface ExportPreviewProps {
  document: ProjectDocumentRecord | null;
  selectedFormat: ExportFormatId;
  preparedNote: string | null;
}

export const ExportPreview: React.FC<ExportPreviewProps> = ({
  document,
  selectedFormat,
  preparedNote,
}) => {
  if (!document) {
    return (
      <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
        <p className="font-display text-xl uppercase text-ink">
          NO DOCUMENT SELECTED
        </p>
        <p className="mt-1 font-ui text-xs text-ink/75">
          Select a project document to preview its outline and prototype export status.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            <Eye size={11} />
            EXPORT PREVIEW (PROTOTYPE)
          </span>
          <h3 className="mt-2 font-display text-2xl uppercase leading-tight text-ink">
            {document.documentName}
          </h3>
        </div>
        <span className="rounded-[6px] border-[1.5px] border-ink bg-haldi px-2.5 py-1 font-mono text-xs font-bold uppercase text-ink">
          .{selectedFormat}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md border-[1.5px] border-ink/20 bg-cream p-3 font-ui text-xs">
        <div>
          <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
            ASSOCIATED PROJECT
          </dt>
          <dd className="mt-0.5 font-bold text-ink">{document.projectName}</dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
            DOCUMENT TYPE
          </dt>
          <dd className="mt-0.5 font-bold text-ink">{document.documentType}</dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
            SELECTED FORMAT
          </dt>
          <dd className="mt-0.5 font-mono font-bold text-ink">
            .{selectedFormat}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
            PREPARATION STATUS
          </dt>
          <dd className="mt-0.5 font-semibold text-ink">
            {preparedNote ?? "Ready for prototype preview (no file generated)"}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
          DOCUMENT OUTLINE
        </p>
        <ul className="mt-2 space-y-1.5 rounded-md border-[1.5px] border-ink/20 bg-cream-2/70 p-3 font-ui text-xs font-semibold text-ink">
          {document.outline.map((heading) => (
            <li key={heading} className="flex items-center gap-2">
              <FileText size={12} className="shrink-0 text-ink/65" />
              <span>{heading}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-3">
        <span className="font-mono text-[10px] text-ink/65">
          Prototype only — no real file download occurs.
        </span>
        <Link
          to={`/app/brief/${document.projectId}`}
          className="br-btn br-btn-ghost px-3.5 py-2 text-[11px]"
        >
          <span>Open in Brief Studio</span>
          <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
};
