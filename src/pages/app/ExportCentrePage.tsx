import React, { useState } from "react";
import { Eye, FileText } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { ExportFormatCard } from "@/components/app/phase2/ExportFormatCard";
import { ExportPreview } from "@/components/app/phase2/ExportPreview";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  BAKERY_PROJECT,
  EXPORT_FORMATS,
  PROJECT_DOCUMENTS,
  RECENT_EXPORTS,
  type ExportFormatId,
  type ProjectDocumentRecord,
} from "@/data/mockProjects";
import { cn } from "@/lib/utils";

export const ExportCentrePage: React.FC = () => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormatId>("pdf");
  const [selectedDocId, setSelectedDocId] = useState<string>(
    PROJECT_DOCUMENTS[0]?.id ?? "DOC-01"
  );
  const [preparedNote, setPreparedNote] = useState<string | null>(null);

  const selectedDoc: ProjectDocumentRecord | null =
    PROJECT_DOCUMENTS.find((d) => d.id === selectedDocId) ?? null;

  const handlePrepareExport = (formatId: ExportFormatId) => {
    setSelectedFormat(formatId);
    setPreparedNote(
      `Prototype preview prepared for .${formatId} (no real file generated)`
    );
  };

  return (
    <AppShell
      activeSection="exports"
      project={BAKERY_PROJECT}
      pageTitle="EXPORT CENTRE"
      pageDescription="Manage and prepare your project documents."
      breadcrumbLabel="Export Centre"
    >
      {/* Prototype Notice */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream-2 px-4 py-3 shadow-sticker">
        <div className="flex flex-wrap items-center gap-2">
          <SampleDataBadge />
          <p className="font-ui text-xs font-semibold text-ink/85">
            Prototype Export Centre: preview document outlines and formats without generating real files.
          </p>
        </div>
      </div>

      {/* Section 1: Available Export Formats */}
      <section aria-label="Available export formats" className="mb-8">
        <h2 className="font-display text-2xl uppercase text-ink mb-3">
          1. AVAILABLE EXPORT FORMATS
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {EXPORT_FORMATS.map((fmt) => (
            <ExportFormatCard
              key={fmt.id}
              format={fmt}
              selected={selectedFormat === fmt.id}
              onSelect={setSelectedFormat}
              onPrepare={handlePrepareExport}
            />
          ))}
        </div>
      </section>

      {/* Section 2 & 3: Project Documents + Export Preview */}
      <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section
          aria-label="Project documents"
          className="lg:col-span-7 space-y-3"
        >
          <h2 className="font-display text-2xl uppercase text-ink">
            2. PROJECT DOCUMENTS
          </h2>
          {PROJECT_DOCUMENTS.length === 0 ? (
            <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
              <p className="font-display text-xl uppercase text-ink">
                NO DOCUMENTS AVAILABLE
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                    <th className="px-3.5 py-2.5">Document</th>
                    <th className="px-3.5 py-2.5">Type</th>
                    <th className="px-3.5 py-2.5">Modified</th>
                    <th className="px-3.5 py-2.5">Format</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/15 font-ui text-xs">
                  {PROJECT_DOCUMENTS.map((doc) => {
                    const isSelected = doc.id === selectedDocId;
                    return (
                      <tr
                        key={doc.id}
                        className={cn(
                          "transition-colors",
                          isSelected ? "bg-haldi/30" : "hover:bg-cream/60"
                        )}
                      >
                        <td className="px-3.5 py-3 font-bold text-ink">
                          <div className="flex items-center gap-2">
                            <FileText size={14} className="shrink-0" />
                            <span>{doc.documentName}</span>
                          </div>
                          <span className="font-mono text-[10px] font-semibold text-ink/60">
                            {doc.projectName}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-ink/80">
                          {doc.documentType}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-[11px] text-ink/70">
                          {doc.lastModified}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-[11px] font-bold">
                          .{doc.defaultFormat}
                        </td>
                        <td className="px-3.5 py-3 text-ink/80">
                          {doc.status}
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDocId(doc.id);
                              setSelectedFormat(doc.defaultFormat);
                              setPreparedNote(null);
                            }}
                            className={cn(
                              "br-btn px-2.5 py-1.5 text-[10px]",
                              isSelected ? "br-btn-haldi" : "br-btn-ghost"
                            )}
                          >
                            <Eye size={11} />
                            <span>{isSelected ? "Selected" : "Preview"}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Section 3: Export Preview */}
        <section aria-label="Export preview" className="lg:col-span-5">
          <h2 className="font-display text-2xl uppercase text-ink mb-3">
            3. EXPORT PREVIEW
          </h2>
          <ExportPreview
            document={selectedDoc}
            selectedFormat={selectedFormat}
            preparedNote={preparedNote}
          />
        </section>
      </div>

      {/* Section 4: Recent Exports */}
      <section aria-label="Recent exports">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-2xl uppercase text-ink">
            4. RECENT EXPORTS
          </h2>
          <span className="rounded-[6px] border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            PROTOTYPE RECORDS ONLY
          </span>
        </div>

        {RECENT_EXPORTS.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-6 text-center font-ui text-xs text-ink/75">
            No recent prototype exports recorded.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-sticker">
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                  <th className="px-4 py-2.5">Document</th>
                  <th className="px-4 py-2.5">Format</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/15 font-ui text-xs">
                {RECENT_EXPORTS.map((exp) => (
                  <tr key={exp.id}>
                    <td className="px-4 py-3 font-bold text-ink">
                      {exp.documentName}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-ink">
                      {exp.format}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink/75">
                      {exp.date}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-[6px] border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                        {exp.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
};
