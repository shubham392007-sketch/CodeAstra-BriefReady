import React, { useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  ArrowRight,
  ChevronDown,
  Circle,
  Columns,
  Heading,
  Image as ImageIcon,
  Link2,
  Minus,
  Plus,
  RectangleHorizontal,
  Rows,
  Square,
  Table as TableIcon,
  Trash2,
  Type,
  Unlink,
} from "lucide-react";
import type {
  VisualElementGeometryDto,
  VisualShapePropsDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";
import {
  VisualRibbonBar,
  VisualRibbonButton,
  VisualRibbonGroup,
  VisualRibbonPopover,
  VisualRibbonSelect,
} from "./VisualRibbonPrimitives";

export interface SelectedUserElementState {
  instanceId: string;
  pageIndex: number;
  elementKind: "textbox" | "heading" | "table" | "image" | "shape" | "line";
  geometry: VisualElementGeometryDto;
  alt?: string;
  shapeProps?: VisualShapePropsDto;
  aspectRatio?: number;
  origin?: "template" | "user";
  locked?: boolean;
  flowBehavior?: "flowing" | "fixed";
}

interface VisualInsertRibbonProps {
  pageCount: number;
  targetPageIndex: number;
  onChangeTargetPage: (pageIndex: number) => void;
  activeEditor: Editor | null;
  selectedElement: SelectedUserElementState | null;
  uploadingImage: boolean;
  onInsertTextBox: () => void;
  onInsertHeadingBlock: (
    variant: "heading" | "subheading" | "paragraph" | "quotation"
  ) => void;
  onInsertTable: (rows: number, cols: number) => void;
  onInsertImageFile: (file: File) => void;
  onReplaceImageFile: (instanceId: string, file: File) => void;
  onInsertShape: (kind: VisualShapePropsDto["kind"]) => void;
  onUpdateSelectedElement: (patch: {
    geometry?: Partial<VisualElementGeometryDto>;
    alt?: string;
    shapeProps?: Partial<VisualShapePropsDto>;
  }) => void;
  onDeleteSelectedElement: () => void;
  onNotify?: (msg: string) => void;
}

const HEADING_VARIANTS: Array<{
  id: "heading" | "subheading" | "paragraph" | "quotation";
  label: string;
}> = [
  { id: "heading", label: "Heading" },
  { id: "subheading", label: "Subheading" },
  { id: "paragraph", label: "Paragraph" },
  { id: "quotation", label: "Quotation" },
];

const SHAPE_OPTIONS: Array<{
  kind: VisualShapePropsDto["kind"];
  label: string;
  icon: React.ReactNode;
}> = [
  { kind: "rect", label: "Rectangle", icon: <Square size={16} /> },
  {
    kind: "rounded-rect",
    label: "Rounded Rectangle",
    icon: <RectangleHorizontal size={16} />,
  },
  { kind: "circle", label: "Circle", icon: <Circle size={16} /> },
  { kind: "ellipse", label: "Ellipse", icon: <Circle size={16} /> },
  { kind: "h-line", label: "Horizontal Line", icon: <Minus size={16} /> },
  {
    kind: "v-line",
    label: "Vertical Line",
    icon: <Minus size={16} className="rotate-90" />,
  },
  { kind: "arrow", label: "Arrow", icon: <ArrowRight size={16} /> },
];

export const VisualInsertRibbon: React.FC<VisualInsertRibbonProps> = ({
  pageCount,
  targetPageIndex,
  onChangeTargetPage,
  activeEditor,
  selectedElement,
  uploadingImage,
  onInsertTextBox,
  onInsertHeadingBlock,
  onInsertTable,
  onInsertImageFile,
  onInsertShape,
  onDeleteSelectedElement,
  onNotify,
}) => {
  const [headingOpen, setHeadingOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableHover, setTableHover] = useState<{ r: number; c: number }>({
    r: 3,
    c: 3,
  });
  const [shapesOpen, setShapesOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [tableToolsOpen, setTableToolsOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const headingRef = useRef<HTMLButtonElement | null>(null);
  const tableRef = useRef<HTMLButtonElement | null>(null);
  const tableToolsRef = useRef<HTMLButtonElement | null>(null);
  const shapesRef = useRef<HTMLButtonElement | null>(null);
  const linkRef = useRef<HTMLButtonElement | null>(null);
  const inTable = Boolean(activeEditor?.isActive("table"));

  const closeAllMenus = () => {
    setHeadingOpen(false);
    setTableOpen(false);
    setShapesOpen(false);
    setLinkOpen(false);
    setTableToolsOpen(false);
  };

  const openLinkPopover = () => {
    if (!activeEditor) {
      onNotify?.(
        "Click inside a text region and select text first to insert a hyperlink."
      );
      return;
    }
    const existingHref = activeEditor.getAttributes("link")?.href;
    setLinkUrl(
      typeof existingHref === "string" && existingHref ? existingHref : "https://"
    );
    const next = !linkOpen;
    closeAllMenus();
    setLinkOpen(next);
  };

  const applyHyperlink = () => {
    if (!activeEditor) return;
    const trimmed = linkUrl.trim();
    if (!/^(https?:\/\/|mailto:|#)/i.test(trimmed)) {
      onNotify?.("Only http://, https://, mailto:, or # anchor links are allowed.");
      return;
    }
    activeEditor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: trimmed })
      .run();
    setLinkOpen(false);
  };

  const removeHyperlink = () => {
    if (!activeEditor) return;
    activeEditor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };

  return (
    <VisualRibbonBar
      data-testid="visual-insert-ribbon"
      aria-label="Insert Ribbon"
    >
      {/* Target Page Selector */}
      <VisualRibbonGroup label="Page">
        <VisualRibbonSelect
          aria-label="Target Insert Page"
          data-testid="insert-target-page"
          value={targetPageIndex}
          onChange={(e) => onChangeTargetPage(Number(e.target.value))}
          className="font-mono"
        >
          {Array.from({ length: Math.max(1, pageCount) }, (_, idx) => (
            <option key={idx} value={idx}>
              Page {idx + 1}
            </option>
          ))}
        </VisualRibbonSelect>
      </VisualRibbonGroup>

      {/* Text Group */}
      <VisualRibbonGroup label="Text">
        <VisualRibbonButton
          data-testid="insert-textbox-btn"
          onClick={() => {
            closeAllMenus();
            onInsertTextBox();
          }}
        >
          <Type size={16} />
          <span>Text Box</span>
        </VisualRibbonButton>

        <div className="relative">
          <VisualRibbonButton
            ref={headingRef}
            data-testid="insert-heading-dropdown"
            variant={headingOpen ? "active" : "default"}
            onClick={() => {
              const next = !headingOpen;
              closeAllMenus();
              setHeadingOpen(next);
            }}
          >
            <Heading size={16} />
            <span>Heading</span>
            <ChevronDown size={14} />
          </VisualRibbonButton>
          {headingOpen && (
            <VisualRibbonPopover anchorRef={headingRef} onClose={() => setHeadingOpen(false)} className="w-40 p-1">
              {HEADING_VARIANTS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`insert-heading-opt-${v.id}`}
                  onClick={() => {
                    onInsertHeadingBlock(v.id);
                    setHeadingOpen(false);
                  }}
                  className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left font-ui text-xs font-medium text-ink hover:bg-haldi/35"
                >
                  {v.label}
                </button>
              ))}
            </VisualRibbonPopover>
          )}
        </div>
      </VisualRibbonGroup>

      {/* Tables Group */}
      <VisualRibbonGroup label="Tables">
        <div className="relative">
          <VisualRibbonButton
            ref={tableRef}
            data-testid="insert-table-dropdown"
            variant={tableOpen ? "active" : "default"}
            onClick={() => {
              const next = !tableOpen;
              closeAllMenus();
              setTableOpen(next);
            }}
          >
            <TableIcon size={16} />
            <span>Table</span>
            <ChevronDown size={14} />
          </VisualRibbonButton>
          {tableOpen && (
            <VisualRibbonPopover anchorRef={tableRef} onClose={() => setTableOpen(false)} className="w-52 p-2.5">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] font-bold text-ink">
                <span>Insert Table</span>
                <span>
                  {tableHover.r} × {tableHover.c}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 6 }, (_, rIdx) =>
                  Array.from({ length: 6 }, (_, cIdx) => {
                    const r = rIdx + 1;
                    const c = cIdx + 1;
                    const active = r <= tableHover.r && c <= tableHover.c;
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        aria-label={`Insert ${r} by ${c} table`}
                        data-testid={`insert-table-cell-${r}x${c}`}
                        onMouseEnter={() => setTableHover({ r, c })}
                        onClick={() => {
                          onInsertTable(r, c);
                          setTableOpen(false);
                        }}
                        className={cn(
                          "h-5 w-5 rounded-sm border transition-colors",
                          active
                            ? "border-ink bg-haldi"
                            : "border-ink/25 bg-cream-2 hover:border-ink"
                        )}
                      />
                    );
                  })
                )}
              </div>
            </VisualRibbonPopover>
          )}
        </div>

        {inTable && activeEditor && (
          <div className="relative">
            <VisualRibbonButton
              ref={tableToolsRef}
              data-testid="contextual-table-controls"
              variant={tableToolsOpen ? "active" : "primary"}
              onClick={() => {
                const next = !tableToolsOpen;
                closeAllMenus();
                setTableToolsOpen(next);
              }}
            >
              <span>Table Tools</span>
              <ChevronDown size={14} />
            </VisualRibbonButton>
            {tableToolsOpen && (
              <VisualRibbonPopover anchorRef={tableToolsRef} onClose={() => setTableToolsOpen(false)} className="w-56 space-y-1.5 p-2">
                <div className="grid grid-cols-2 gap-1">
                  <VisualRibbonButton
                    data-testid="table-add-row-btn"
                    onClick={() => activeEditor.chain().focus().addRowAfter().run()}
                    className="w-full justify-start"
                  >
                    <Plus size={14} /> Row
                  </VisualRibbonButton>
                  <VisualRibbonButton
                    data-testid="table-del-row-btn"
                    onClick={() => activeEditor.chain().focus().deleteRow().run()}
                    className="w-full justify-start"
                  >
                    <Rows size={14} /> Del Row
                  </VisualRibbonButton>
                  <VisualRibbonButton
                    data-testid="table-add-col-btn"
                    onClick={() =>
                      activeEditor.chain().focus().addColumnAfter().run()
                    }
                    className="w-full justify-start"
                  >
                    <Plus size={14} /> Col
                  </VisualRibbonButton>
                  <VisualRibbonButton
                    data-testid="table-del-col-btn"
                    onClick={() =>
                      activeEditor.chain().focus().deleteColumn().run()
                    }
                    className="w-full justify-start"
                  >
                    <Columns size={14} /> Del Col
                  </VisualRibbonButton>
                </div>
                <div className="flex items-center gap-1 pt-1 border-t border-ink/15">
                  <VisualRibbonButton
                    onClick={() =>
                      activeEditor.chain().focus().toggleHeaderRow().run()
                    }
                    className="flex-1"
                  >
                    Header Row
                  </VisualRibbonButton>
                  <label className="inline-flex h-8 items-center gap-1 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs font-medium cursor-pointer">
                    <span>Fill</span>
                    <input
                      type="color"
                      defaultValue="#FFF0E1"
                      onChange={(e) =>
                        activeEditor
                          .chain()
                          .focus()
                          .setCellAttribute("backgroundColor", e.target.value)
                          .run()
                      }
                      className="h-4 w-4 border-0 bg-transparent p-0"
                    />
                  </label>
                </div>
                <VisualRibbonButton
                  data-testid="table-delete-btn"
                  variant="danger"
                  onClick={() => {
                    if (selectedElement?.elementKind === "table") {
                      onDeleteSelectedElement();
                    } else {
                      activeEditor.chain().focus().deleteTable().run();
                    }
                    setTableToolsOpen(false);
                  }}
                  className="w-full"
                >
                  <Trash2 size={14} /> Delete Table
                </VisualRibbonButton>
              </VisualRibbonPopover>
            )}
          </div>
        )}
      </VisualRibbonGroup>

      {/* Media Group */}
      <VisualRibbonGroup label="Media">
        <input
          ref={imageInputRef}
          type="file"
          data-testid="insert-picture-input"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onInsertImageFile(file);
          }}
        />
        <VisualRibbonButton
          data-testid="insert-picture-btn"
          disabled={uploadingImage}
          onClick={() => {
            closeAllMenus();
            imageInputRef.current?.click();
          }}
        >
          <ImageIcon size={16} />
          <span>{uploadingImage ? "Uploading..." : "Pictures"}</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>

      {/* Shapes & Lines Group */}
      <VisualRibbonGroup label="Shapes">
        <div className="relative">
          <VisualRibbonButton
            ref={shapesRef}
            data-testid="insert-shapes-dropdown"
            variant={shapesOpen ? "active" : "default"}
            onClick={() => {
              const next = !shapesOpen;
              closeAllMenus();
              setShapesOpen(next);
            }}
          >
            <Square size={16} />
            <span>Shapes &amp; Lines</span>
            <ChevronDown size={14} />
          </VisualRibbonButton>
          {shapesOpen && (
            <VisualRibbonPopover anchorRef={shapesRef} onClose={() => setShapesOpen(false)} className="w-48 p-1">
              {SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  data-testid={`insert-shape-${opt.kind}`}
                  onClick={() => {
                    onInsertShape(opt.kind);
                    setShapesOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-ui text-xs font-medium text-ink hover:bg-haldi/35"
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </VisualRibbonPopover>
          )}
        </div>
      </VisualRibbonGroup>

      {/* Hyperlink Group */}
      <VisualRibbonGroup>
        <div className="relative">
          <VisualRibbonButton
            ref={linkRef}
            data-testid="insert-hyperlink-btn"
            variant={
              activeEditor?.isActive("link") || linkOpen ? "active" : "default"
            }
            onClick={openLinkPopover}
          >
            <Link2 size={16} />
            <span>Hyperlink</span>
          </VisualRibbonButton>

          {linkOpen && (
            <VisualRibbonPopover anchorRef={linkRef} align="right" onClose={() => setLinkOpen(false)} className="flex w-72 flex-col gap-2 p-2.5">
              <label className="font-mono text-[10px] font-bold uppercase text-ink">
                Link URL (https://, mailto:, #)
              </label>
              <input
                type="url"
                data-testid="hyperlink-url-input"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyHyperlink();
                  }
                }}
                placeholder="https://example.com"
                className="h-8 rounded-md border border-ink/30 bg-cream-2/60 px-2 font-mono text-xs text-ink focus:border-ink focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <VisualRibbonButton
                  data-testid="hyperlink-remove-btn"
                  onClick={removeHyperlink}
                >
                  <Unlink size={14} /> Remove
                </VisualRibbonButton>
                <VisualRibbonButton
                  data-testid="hyperlink-apply-btn"
                  variant="primary"
                  onClick={applyHyperlink}
                >
                  Apply Link
                </VisualRibbonButton>
              </div>
            </VisualRibbonPopover>
          )}
        </div>
      </VisualRibbonGroup>
    </VisualRibbonBar>
  );
};
