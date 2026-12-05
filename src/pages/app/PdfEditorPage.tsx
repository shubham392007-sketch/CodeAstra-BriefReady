import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  Eye,
  FileUp,
  GitBranch,
  MoreVertical,
  PanelLeft,
  PanelRight,
  Redo2,
  Undo2,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { AnnotationPanel } from "@/components/app/phase3/AnnotationPanel";
import { PDFCanvas } from "@/components/app/phase3/PDFCanvas";
import { PDFPageThumbnail } from "@/components/app/phase3/PDFPageThumbnail";
import { PDFToolbar, type PdfToolId } from "@/components/app/phase3/PDFToolbar";
import {
  IMPORTED_PDF_DOC,
  SAMPLE_PDF_ANNOTATIONS,
  SAMPLE_PDF_PAGES,
} from "@/data/mockPhase3";
import { getProjectById } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type MobilePdfTab = "pages" | "canvas" | "inspector";

export const PdfEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const project = getProjectById(id);

  const [hasPdfOpen, setHasPdfOpen] = useState(true);
  const [activePage, setActivePage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [activeTool, setActiveTool] = useState<PdfToolId>("select");
  const [showThumbs, setShowThumbs] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobilePdfTab>("canvas");
  const [moreOpen, setMoreOpen] = useState(false);

  const currentPage =
    SAMPLE_PDF_PAGES.find((p) => p.pageNumber === activePage) ??
    SAMPLE_PDF_PAGES[0];

  return (
    <AppShell
      activeSection="pdf-editor"
      project={project}
      pageTitle="ADVANCED PDF EDITOR"
      pageDescription="Dedicated workspace for reviewing and annotating imported PDF files (prototype only)."
      breadcrumbLabel="PDF Editor"
    >
      {/* PDF Editor Header */}
      <div className="mb-4 rounded-lg border-2 border-ink bg-white p-3.5 sm:p-4 shadow-sticker">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/15 pb-2.5 font-mono text-[11px] font-semibold text-ink/65">
          <span>
            Projects / {project.name} /{" "}
            <strong className="text-ink">PDF Editor</strong>
          </span>
          <span className="rounded border border-ink bg-cream px-2 py-0.5 text-[10px] font-bold uppercase text-ink">
            SEPARATE IMPORTED PDF EDITOR · PROTOTYPE
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={`/app/projects/${project.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream px-3 py-1.5 font-ui text-xs font-bold text-ink hover:bg-haldi"
            >
              <ArrowLeft size={13} />
              <span>Back to Project</span>
            </Link>
            <h2 className="font-display text-2xl uppercase text-ink">
              {hasPdfOpen ? IMPORTED_PDF_DOC.title : "No PDF Selected"}
            </h2>
            {hasPdfOpen && (
              <>
                <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                  {SAMPLE_PDF_PAGES.length} Pages
                </span>
                <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                  {zoom}%
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled
              title="Undo (prototype)"
              aria-label="Undo"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink/25 bg-cream opacity-45"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              disabled
              title="Redo (prototype)"
              aria-label="Redo"
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink/25 bg-cream opacity-45"
            >
              <Redo2 size={14} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
            >
              <Eye size={13} />
              <span>Reset Zoom</span>
            </button>
            <Link
              to={`/app/documents/${project.id}/versions`}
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
                aria-label="More PDF options"
                className="inline-flex h-8 w-8 items-center justify-center rounded border-[1.5px] border-ink bg-cream hover:bg-haldi"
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
                    className="absolute right-0 z-20 mt-1 w-52 rounded-md border-2 border-ink bg-cream p-1.5 shadow-btn"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setHasPdfOpen((v) => !v);
                        setMoreOpen(false);
                      }}
                      className="block w-full rounded px-2.5 py-1.5 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                    >
                      {hasPdfOpen
                        ? "Preview Empty State"
                        : "Load Sample PDF"}
                    </button>
                    <Link
                      to={`/app/documents/${project.id}`}
                      onClick={() => setMoreOpen(false)}
                      className="block rounded px-2.5 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                    >
                      Open Native Document Studio
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {!hasPdfOpen ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-12 text-center shadow-sticker">
          <FileUp size={36} className="mx-auto text-ink/70" />
          <h3 className="mt-3 font-display text-3xl uppercase text-ink">
            OPEN A PDF TO BEGIN EDITING.
          </h3>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
            File upload and PDF parsing are disabled in this frontend prototype. Load the illustrative sample file to preview the PDF workspace.
          </p>
          <button
            type="button"
            onClick={() => setHasPdfOpen(true)}
            className="br-btn br-btn-haldi mt-5 px-5 py-2.5"
          >
            Select PDF (Load Sample)
          </button>
        </div>
      ) : (
        <>
          <PDFToolbar activeTool={activeTool} onSelectTool={setActiveTool} />

          {/* Mobile Tabs / Desktop Panel Toggles */}
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="grid w-full grid-cols-3 gap-1.5 lg:hidden">
              {(
                [
                  { id: "pages", label: "Pages (3)" },
                  { id: "canvas", label: "PDF Canvas" },
                  { id: "inspector", label: "Properties" },
                ] as { id: MobilePdfTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMobileTab(t.id)}
                  className={cn(
                    "rounded-md border-[1.5px] border-ink py-2 font-ui text-xs font-bold uppercase",
                    mobileTab === t.id
                      ? "bg-haldi text-ink shadow-sticker"
                      : "bg-cream-2 text-ink/75"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="hidden lg:flex w-full items-center justify-between">
              <button
                type="button"
                onClick={() => setShowThumbs((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-3 py-1 font-ui text-[11px] font-bold hover:bg-haldi"
              >
                <PanelLeft size={13} />
                <span>{showThumbs ? "Hide Pages" : "Show Pages"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInspector((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-3 py-1 font-ui text-[11px] font-bold hover:bg-haldi"
              >
                <PanelRight size={13} />
                <span>
                  {showInspector ? "Hide Properties" : "Show Properties"}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            {showThumbs && (
              <aside
                aria-label="PDF page thumbnails"
                className={cn(
                  "lg:col-span-2 space-y-2.5",
                  mobileTab !== "pages" && "hidden lg:block"
                )}
              >
                {SAMPLE_PDF_PAGES.map((p) => (
                  <PDFPageThumbnail
                    key={p.pageNumber}
                    page={p}
                    active={activePage === p.pageNumber}
                    onSelect={(num) => {
                      setActivePage(num);
                      setMobileTab("canvas");
                    }}
                  />
                ))}
              </aside>
            )}

            <div
              className={cn(
                showThumbs && showInspector
                  ? "lg:col-span-7"
                  : showThumbs || showInspector
                    ? "lg:col-span-9"
                    : "lg:col-span-12",
                mobileTab !== "canvas" && "hidden lg:block"
              )}
            >
              <PDFCanvas
                fileName={IMPORTED_PDF_DOC.title}
                page={currentPage}
                totalPages={SAMPLE_PDF_PAGES.length}
                zoom={zoom}
                activeTool={activeTool}
                onZoomIn={() => setZoom((z) => Math.min(150, z + 15))}
                onZoomOut={() => setZoom((z) => Math.max(70, z - 15))}
              />
            </div>

            {showInspector && (
              <aside
                className={cn(
                  "lg:col-span-3",
                  mobileTab !== "inspector" && "hidden lg:block"
                )}
              >
                <AnnotationPanel
                  fileName={IMPORTED_PDF_DOC.title}
                  totalPages={SAMPLE_PDF_PAGES.length}
                  zoom={zoom}
                  annotations={SAMPLE_PDF_ANNOTATIONS}
                  onJumpToPage={(page) => {
                    setActivePage(page);
                    setMobileTab("canvas");
                  }}
                />
              </aside>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
};
