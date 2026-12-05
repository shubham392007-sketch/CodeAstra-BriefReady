import React, { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { PanelLeft, PanelRight } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { DocumentCanvas } from "@/components/app/phase3/DocumentCanvas";
import { DocumentEditorHeader } from "@/components/app/phase3/DocumentEditorHeader";
import { DocumentOutline } from "@/components/app/phase3/DocumentOutline";
import { DocumentPropertiesPanel } from "@/components/app/phase3/DocumentPropertiesPanel";
import {
  DocumentToolbar,
  type DocFormatState,
} from "@/components/app/phase3/DocumentToolbar";
import {
  INITIAL_PROPOSAL_SECTIONS,
  NATIVE_PROPOSAL_DOC,
  type NativeDocSection,
} from "@/data/mockPhase3";
import { getProjectById } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type MobileTab = "outline" | "document" | "properties";

export const DocumentStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const project = getProjectById(id);
  const templateParam = searchParams.get("template");

  const [title, setTitle] = useState(
    project.id === "bakery-website"
      ? NATIVE_PROPOSAL_DOC.title
      : `${project.name} — Project Proposal`
  );
  const [sections, setSections] = useState<NativeDocSection[]>(
    INITIAL_PROPOSAL_SECTIONS
  );
  const [historyStack, setHistoryStack] = useState<NativeDocSection[][]>([]);
  const [redoStack, setRedoStack] = useState<NativeDocSection[][]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>("cover");
  const [previewMode, setPreviewMode] = useState(false);
  const [showOutline, setShowOutline] = useState(true);
  const [showProperties, setShowProperties] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>("document");
  const [insertedBlocks, setInsertedBlocks] = useState<string[]>([]);
  const [lastSavedLabel, setLastSavedLabel] = useState(
    "Saved locally (prototype)"
  );

  const [format, setFormat] = useState<DocFormatState>({
    textStyle: "Body",
    fontSize: "14px",
    bold: false,
    italic: false,
    underline: false,
    align: "left",
    bulletList: false,
    numberedList: false,
    textColor: "#231F20",
    highlight: false,
    pageLayout: "Portrait",
  });

  const [docProps, setDocProps] = useState({
    pageSize: "A4",
    orientation: "Portrait",
    margins: "Normal",
    fontFamily: "Inter",
    lineSpacing: "Standard",
  });

  const handleUpdateSectionBody = (secId: string, body: string) => {
    setHistoryStack((prev) => [...prev.slice(-9), sections]);
    setRedoStack([]);
    setSections((prev) =>
      prev.map((s) => (s.id === secId ? { ...s, body } : s))
    );
    setLastSavedLabel("Edited locally (not persisted)");
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const prev = historyStack[historyStack.length - 1];
    setRedoStack((r) => [...r, sections]);
    setHistoryStack((h) => h.slice(0, -1));
    setSections(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistoryStack((h) => [...h, sections]);
    setRedoStack((r) => r.slice(0, -1));
    setSections(next);
  };

  const handleChangeFormat = <K extends keyof DocFormatState>(
    key: K,
    value: DocFormatState[K]
  ) => {
    setFormat((prev) => ({ ...prev, [key]: value }));
  };

  const handleInsertPlaceholder = (kind: "Image" | "Table" | "Divider") => {
    const labels = {
      Image: "[Image Placeholder — Visual asset slot (prototype)]",
      Table: "[Table Placeholder — Scope & milestone table (prototype)]",
      Divider: "─── Section Divider (prototype) ───",
    };
    setInsertedBlocks((prev) => [...prev, labels[kind]]);
  };

  return (
    <AppShell
      activeSection="documents"
      project={project}
      pageTitle="DOCUMENT STUDIO"
      pageDescription="Native evidence-aware document editor for structured BriefReady proposals."
      breadcrumbLabel="Document Studio"
    >
      <DocumentEditorHeader
        projectId={project.id}
        projectName={project.name}
        title={title}
        onTitleChange={setTitle}
        draftStatus={NATIVE_PROPOSAL_DOC.status}
        lastSavedLabel={lastSavedLabel}
        canUndo={historyStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        previewMode={previewMode}
        onTogglePreview={() => setPreviewMode((v) => !v)}
        templateBanner={templateParam}
      />

      {!previewMode && (
        <DocumentToolbar
          format={format}
          onChangeFormat={handleChangeFormat}
          onInsertPlaceholder={handleInsertPlaceholder}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={historyStack.length > 0}
          canRedo={redoStack.length > 0}
        />
      )}

      {/* Tablet / Desktop Panel Toggles & Mobile Tabs */}
      {!previewMode && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="grid w-full grid-cols-3 gap-1.5 lg:hidden">
            {(
              [
                { id: "outline", label: "Outline" },
                { id: "document", label: "Document" },
                { id: "properties", label: "Properties" },
              ] as { id: MobileTab; label: string }[]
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
              onClick={() => setShowOutline((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-3 py-1 font-ui text-[11px] font-bold hover:bg-haldi"
            >
              <PanelLeft size={13} />
              <span>{showOutline ? "Hide Outline" : "Show Outline"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProperties((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2 px-3 py-1 font-ui text-[11px] font-bold hover:bg-haldi"
            >
              <PanelRight size={13} />
              <span>
                {showProperties ? "Hide Properties" : "Show Properties"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Three-Panel Editor or Preview */}
      {previewMode ? (
        <DocumentCanvas
          title={title}
          sections={sections}
          activeSectionId={activeSectionId}
          onSelectSection={setActiveSectionId}
          onUpdateSectionBody={handleUpdateSectionBody}
          format={format}
          marginLabel={docProps.margins}
          lineSpacing={docProps.lineSpacing}
          insertedBlocks={insertedBlocks}
          previewMode={true}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {showOutline && (
            <aside
              className={cn(
                "lg:col-span-3",
                mobileTab !== "outline" && "hidden lg:block"
              )}
            >
              <DocumentOutline
                sections={sections}
                activeSectionId={activeSectionId}
                onSelectSection={(secId) => {
                  setActiveSectionId(secId);
                  setMobileTab("document");
                }}
              />
            </aside>
          )}

          <div
            className={cn(
              showOutline && showProperties
                ? "lg:col-span-6"
                : showOutline || showProperties
                  ? "lg:col-span-9"
                  : "lg:col-span-12",
              mobileTab !== "document" && "hidden lg:block"
            )}
          >
            <DocumentCanvas
              title={title}
              sections={sections}
              activeSectionId={activeSectionId}
              onSelectSection={setActiveSectionId}
              onUpdateSectionBody={handleUpdateSectionBody}
              format={format}
              marginLabel={docProps.margins}
              lineSpacing={docProps.lineSpacing}
              insertedBlocks={insertedBlocks}
            />
          </div>

          {showProperties && (
            <aside
              className={cn(
                "lg:col-span-3",
                mobileTab !== "properties" && "hidden lg:block"
              )}
            >
              <DocumentPropertiesPanel
                title={title}
                pageSize={docProps.pageSize}
                orientation={docProps.orientation}
                margins={docProps.margins}
                fontFamily={docProps.fontFamily}
                lineSpacing={docProps.lineSpacing}
                onChangeProp={(k, v) =>
                  setDocProps((prev) => ({ ...prev, [k]: v }))
                }
              />
            </aside>
          )}
        </div>
      )}
    </AppShell>
  );
};
