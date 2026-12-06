import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/components/app/AppShell";
import { ExportFormatCard } from "@/components/app/phase2/ExportFormatCard";
import {
  EXPORT_FORMATS,
  type ExportFormatId,
} from "@/data/mockProjects";

export const ExportCentrePage: React.FC = () => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormatId>("pdf");

  return (
    <AppShell
      activeSection="exports"
      project={null}
      pageTitle="EXPORT CENTRE"
      pageDescription="Manage and prepare your project documents."
      breadcrumbLabel="Export Centre"
    >
      <section aria-label="Available export formats" className="mb-8">
        <h2 className="font-display text-2xl uppercase text-ink mb-3">
          AVAILABLE EXPORT FORMATS
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {EXPORT_FORMATS.map((fmt) => (
            <ExportFormatCard
              key={fmt.id}
              format={fmt}
              selected={selectedFormat === fmt.id}
              onSelect={setSelectedFormat}
              onPrepare={setSelectedFormat}
            />
          ))}
        </div>
      </section>

      <section className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <h2 className="font-display text-2xl uppercase text-ink">
          No exportable documents yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
          Create a project and generate a brief or proposal before preparing exports.
        </p>
        <Link to="/app/projects" className="br-btn br-btn-haldi mt-5 px-4 py-2.5">
          Go to Projects
        </Link>
      </section>
    </AppShell>
  );
};
