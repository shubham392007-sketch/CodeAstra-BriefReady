import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { Editor } from "@tiptap/react";
import {
  ArrowLeft,
  Eye,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { EditorRibbon } from "@/components/documents/EditorRibbon";
import { SharedTiptapEditor } from "@/components/documents/tiptap/SharedTiptapEditor";
import { useProjects } from "@/context/ProjectContext";
import {
  createTemplateApi,
  getTemplateApi,
  getTemplatePreviewApi,
  listThemesApi,
  publishTemplateVersionApi,
  type FixedPdfFieldMappingDto,
  type PageConfigDto,
  type TemplateDto,
  type ThemeConfigDto,
} from "@/lib/documentsApi";

const DYNAMIC_FIELDS = [
  { label: "Project Name", bindingKey: "project.name", fieldType: "short_text" },
  { label: "Client Name", bindingKey: "client.name", fieldType: "short_text" },
  { label: "Project Description", bindingKey: "project.description", fieldType: "long_text" },
  { label: "Confirmed Scope", bindingKey: "project.confirmed_scope", fieldType: "requirement_collection" },
  { label: "Deliverables", bindingKey: "project.deliverables", fieldType: "table" },
  { label: "Requirements", bindingKey: "project.requirements", fieldType: "requirement_collection" },
  { label: "Constraints", bindingKey: "project.constraints", fieldType: "list" },
  { label: "Timeline", bindingKey: "project.timeline", fieldType: "short_text" },
  { label: "Acceptance Criteria", bindingKey: "project.acceptance_criteria", fieldType: "list" },
  { label: "Open Questions", bindingKey: "project.open_questions", fieldType: "list" },
  { label: "Evidence References", bindingKey: "project.evidence", fieldType: "evidence_reference" },
  { label: "Creation Date", bindingKey: "document.creation_date", fieldType: "date" },
];

const DEFAULT_PAGE: PageConfigDto = {
  pageSize: "A4",
  orientation: "portrait",
  marginTopMm: 20,
  marginRightMm: 20,
  marginBottomMm: 20,
  marginLeftMm: 20,
  includeCoverPage: false,
  includeHeader: true,
  includeFooter: true,
  includePageNumbers: true,
};

export const TemplateDesignerPage: React.FC = () => {
  const { templateId } = useParams<{ templateId?: string }>();
  const navigate = useNavigate();
  const { activeProject } = useProjects();

  const [template, setTemplate] = useState<TemplateDto | null>(null);
  const [name, setName] = useState("Untitled Custom Template");
  const [category, setCategory] = useState("Custom Templates");
  const [themes, setThemes] = useState<ThemeConfigDto[]>([]);
  const [themeId, setThemeId] = useState("corporate");
  const [pageConfig, setPageConfig] = useState<PageConfigDto>(DEFAULT_PAGE);
  const [tiptapJson, setTiptapJson] = useState<Record<string, unknown>>({
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1, blockId: "blk_1", sectionId: "overview" },
        content: [{ type: "text", text: "Custom Project Template" }],
      },
      {
        type: "paragraph",
        attrs: { blockId: "blk_2", sectionId: "overview" },
        content: [
          {
            type: "text",
            text: "Insert dynamic project fields from the left panel.",
          },
        ],
      },
    ],
  });
  const [fixedMappings, setFixedMappings] = useState<FixedPdfFieldMappingDto[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [zoom, setZoom] = useState(95);
  const [fieldSearch, setFieldSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  const load = useCallback(async () => {
    const thms = await listThemesApi().catch(() => []);
    setThemes(thms);
    if (!templateId) return;
    const data = await getTemplateApi(templateId);
    setTemplate(data.template);
    setName(data.template.name);
    setCategory(data.template.category);
    if (data.template.currentVersion) {
      setThemeId(data.template.currentVersion.themeConfiguration.id);
      setPageConfig(data.template.currentVersion.pageConfiguration);
      if (data.template.currentVersion.nativeTemplateJson) {
        setTiptapJson(data.template.currentVersion.nativeTemplateJson);
      }
      setFixedMappings(data.template.currentVersion.fixedPdfFieldMappings || []);
    }
  }, [templateId]);

  useEffect(() => {
    void load();
  }, [load]);

  const insertDynamicField = (f: (typeof DYNAMIC_FIELDS)[number]) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "dynamicField",
        attrs: {
          id: `fld_${Date.now()}`,
          label: f.label,
          bindingKey: f.bindingKey,
          fieldType: f.fieldType,
        },
      })
      .run();
  };

  const insertBlock = (kind: string) => {
    if (!editor) return;
    if (kind === "section") {
      editor
        .chain()
        .focus()
        .insertContent([
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "New Section" }] },
          { type: "paragraph", content: [{ type: "text", text: "To be confirmed." }] },
        ])
        .run();
    } else if (kind === "checklist") {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Acceptance item (To be confirmed)" }] }],
            },
          ],
        })
        .run();
    } else if (kind === "two_col") {
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
        .run();
    } else if (kind === "signature") {
      editor
        .chain()
        .focus()
        .insertContent([
          { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Approval & Sign-off (To be confirmed)" }] },
          { type: "paragraph", content: [{ type: "text", text: "Client Reviewer: ______________________   Date: ____________" }] },
        ])
        .run();
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const latestJson = editor
        ? (editor.getJSON() as Record<string, unknown>)
        : tiptapJson;
      if (!templateId) {
        const created = await createTemplateApi({
          name,
          category,
          themeId,
          nativeTemplateJson: latestJson,
        });
        setStatusMsg("Template created (v1).");
        navigate(`/app/templates/${created.id}/edit`, { replace: true });
      } else {
        const updated = await publishTemplateVersionApi(templateId, {
          nativeTemplateJson:
            template?.representation === "fixed_pdf" ? null : latestJson,
          themeId,
          pageConfiguration: pageConfig,
          fixedPdfFieldMappings: fixedMappings,
        });
        setTemplate(updated);
        setStatusMsg(
          `Saved immutable v${updated.currentVersion?.versionNumber ?? 1}.`
        );
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save template.");
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    if (!template?.currentVersionId) return;
    const res = await getTemplatePreviewApi(template.currentVersionId, themeId);
    setPreviewHtml(res.html);
  };

  const activeTheme = themes.find((t) => t.id === themeId) ?? null;
  const filteredFields = DYNAMIC_FIELDS.filter(
    (f) =>
      !fieldSearch.trim() ||
      f.label.toLowerCase().includes(fieldSearch.toLowerCase()) ||
      f.bindingKey.toLowerCase().includes(fieldSearch.toLowerCase())
  );

  return (
    <AppShell
      activeSection="templates"
      project={activeProject}
      pageTitle="TEMPLATE DESIGNER"
      pageDescription="Design reusable custom templates with typed dynamic fields, blocks, and theme settings."
      breadcrumbLabel="Template Designer"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/app/templates")}
            className="br-btn br-btn-ghost px-3 py-2 text-xs"
          >
            <ArrowLeft size={14} />
            <span>Gallery</span>
          </button>
          {template?.currentVersionId && (
            <button
              type="button"
              onClick={handlePreview}
              className="br-btn br-btn-ghost px-3 py-2 text-xs"
            >
              <Eye size={14} />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || template?.kind === "standard"}
            onClick={handleSave}
            className="br-btn br-btn-haldi px-4 py-2 text-xs disabled:opacity-50"
          >
            <Save size={14} />
            <span>{saving ? "Saving..." : "Save Template Version"}</span>
          </button>
        </div>
      }
    >
      {statusMsg && (
        <div className="mb-3 rounded-lg border-2 border-ink bg-haldi/50 px-3 py-2 font-ui text-xs font-bold text-ink">
          {statusMsg}
        </div>
      )}

      {template?.representation === "fixed_pdf" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-lg border-2 border-ink bg-white p-4">
            <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-2">
              FIXED-LAYOUT PDF BACKGROUND
            </p>
            {template.currentVersion?.originalFileAssetId ? (
              <iframe
                title="Fixed PDF Background"
                src={`/api/assets/${template.currentVersion.originalFileAssetId}`}
                className="h-[620px] w-full rounded border border-ink/30"
              />
            ) : (
              <p className="font-ui text-xs text-ink/70">No PDF asset attached.</p>
            )}
          </div>
          <div className="lg:col-span-5 space-y-3 rounded-lg border-2 border-ink bg-cream-2 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl uppercase text-ink">
                PDF COORDINATE FIELD MAPPINGS
              </h2>
              <button
                type="button"
                onClick={() =>
                  setFixedMappings((prev) => [
                    ...prev,
                    {
                      id: `fpdf_${Date.now()}`,
                      pageIndex: 0,
                      x: 72,
                      y: 700,
                      width: 240,
                      height: 24,
                      fieldId: `field_${prev.length + 1}`,
                      bindingKey: "project.name",
                      font: "Helvetica",
                      fontSize: 11,
                      color: "#111827",
                      alignment: "left",
                      overflowPolicy: "shrink",
                    },
                  ])
                }
                className="br-btn br-btn-haldi px-2.5 py-1 text-[11px]"
              >
                <Plus size={12} /> Add Field Region
              </button>
            </div>
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {fixedMappings.map((m, idx) => (
                <div
                  key={m.id}
                  className="rounded border border-ink bg-white p-2.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[10px]">
                      {m.fieldId} (Page {m.pageIndex + 1})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFixedMappings((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-kesari"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={m.bindingKey}
                      onChange={(e) =>
                        setFixedMappings((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, bindingKey: e.target.value } : x
                          )
                        )
                      }
                      className="rounded border border-ink/30 px-2 py-1 text-[11px]"
                    >
                      {DYNAMIC_FIELDS.map((df) => (
                        <option key={df.bindingKey} value={df.bindingKey}>
                          {df.label} ({df.bindingKey})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={m.fontSize}
                      onChange={(e) =>
                        setFixedMappings((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, fontSize: Number(e.target.value) } : x
                          )
                        )
                      }
                      placeholder="Font pt"
                      className="rounded border border-ink/30 px-2 py-1 text-[11px]"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px]">
                    <label>
                      X
                      <input
                        type="number"
                        value={m.x}
                        onChange={(e) =>
                          setFixedMappings((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, x: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full rounded border border-ink/30 px-1 py-0.5"
                      />
                    </label>
                    <label>
                      Y
                      <input
                        type="number"
                        value={m.y}
                        onChange={(e) =>
                          setFixedMappings((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, y: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full rounded border border-ink/30 px-1 py-0.5"
                      />
                    </label>
                    <label>
                      W
                      <input
                        type="number"
                        value={m.width}
                        onChange={(e) =>
                          setFixedMappings((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, width: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full rounded border border-ink/30 px-1 py-0.5"
                      />
                    </label>
                    <label>
                      H
                      <input
                        type="number"
                        value={m.height}
                        onChange={(e) =>
                          setFixedMappings((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, height: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full rounded border border-ink/30 px-1 py-0.5"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <EditorRibbon
            editor={editor}
            themes={themes}
            currentThemeId={themeId}
            pageConfig={pageConfig}
            zoomPercent={zoom}
            onChangeTheme={setThemeId}
            onChangePageConfig={(patch) =>
              setPageConfig((prev) => ({ ...prev, ...patch }))
            }
            onChangeZoom={setZoom}
            onOpenPreview={handlePreview}
            onOpenAiRevision={() => {}}
            onOpenEvidence={() => {}}
            onOpenUnresolved={() => {}}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Panel: Blocks & Dynamic Fields */}
            <aside className="lg:col-span-3 space-y-3 rounded-lg border-2 border-ink bg-cream-2 p-3">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-1.5">
                  CONTENT BLOCKS
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    ["section", "Section"],
                    ["checklist", "Checklist"],
                    ["two_col", "2-Col Table"],
                    ["signature", "Sign-off"],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => insertBlock(k)}
                      className="rounded border border-ink bg-white px-2 py-1.5 font-ui text-[11px] font-semibold hover:bg-haldi"
                    >
                      + {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-ink/15 pt-3">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-1.5">
                  DYNAMIC PROJECT FIELDS
                </p>
                <input
                  type="search"
                  value={fieldSearch}
                  onChange={(e) => setFieldSearch(e.target.value)}
                  placeholder="Filter fields..."
                  className="mb-2 w-full rounded border border-ink/30 bg-white px-2 py-1 font-ui text-xs"
                />
                <div className="max-h-[360px] space-y-1 overflow-y-auto">
                  {filteredFields.map((f) => (
                    <button
                      key={f.bindingKey}
                      type="button"
                      onClick={() => insertDynamicField(f)}
                      className="flex w-full items-center justify-between rounded border border-ink/25 bg-white px-2 py-1.5 text-left hover:bg-haldi"
                    >
                      <span className="font-ui text-[11px] font-semibold text-ink">
                        {f.label}
                      </span>
                      <span className="font-mono text-[9px] text-ink/60">
                        {f.bindingKey}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* Centre: Shared Tiptap Canvas */}
            <div className="lg:col-span-6 overflow-hidden rounded-lg border-2 border-ink">
              <SharedTiptapEditor
                key={template?.currentVersionId || "new-tpl"}
                initialContent={tiptapJson}
                theme={activeTheme}
                pageConfig={pageConfig}
                zoomPercent={zoom}
                onEditorReady={setEditor}
              />
            </div>

            {/* Right Panel: Template Properties */}
            <aside className="lg:col-span-3 space-y-3 rounded-lg border-2 border-ink bg-cream-2 p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                TEMPLATE PROPERTIES
              </p>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  NAME
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  CATEGORY
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                />
              </div>
              <div className="rounded border border-ink/25 bg-white p-2.5 font-ui text-[11px] text-ink/80">
                <Sparkles size={13} className="inline mr-1" />
                Dynamic fields resolve deterministically from authorized project
                data during document generation.
              </div>
            </aside>
          </div>
        </div>
      )}

      {previewHtml && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl overflow-hidden rounded-xl border-2 border-ink bg-white shadow-card">
            <div className="flex items-center justify-between border-b-2 border-ink bg-cream-2 px-4 py-2.5">
              <span className="font-display text-xl uppercase text-ink">
                TEMPLATE PRINT PREVIEW
              </span>
              <button
                type="button"
                onClick={() => setPreviewHtml(null)}
                className="br-btn br-btn-haldi px-3 py-1 text-xs"
              >
                Close
              </button>
            </div>
            <iframe
              title="Template Designer Preview"
              sandbox=""
              srcDoc={previewHtml}
              className="h-[580px] w-full"
            />
          </div>
        </div>
      )}
    </AppShell>
  );
};
