import React from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  ImagePlus,
  Italic,
  Layout,
  List,
  ListOrdered,
  Minus,
  Palette,
  Redo2,
  Table2,
  Underline,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface DocFormatState {
  textStyle: "Body" | "Heading 1" | "Heading 2" | "Heading 3";
  fontSize: "13px" | "14px" | "16px" | "18px";
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: "left" | "center" | "right";
  bulletList: boolean;
  numberedList: boolean;
  textColor: "#231F20" | "#5B4EF0" | "#FA5A00";
  highlight: boolean;
  pageLayout: "Portrait" | "Wide";
}

interface DocumentToolbarProps {
  format: DocFormatState;
  onChangeFormat: <K extends keyof DocFormatState>(
    key: K,
    value: DocFormatState[K]
  ) => void;
  onInsertPlaceholder: (kind: "Image" | "Table" | "Divider") => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export const DocumentToolbar: React.FC<DocumentToolbarProps> = ({
  format,
  onChangeFormat,
  onInsertPlaceholder,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}) => {
  const toggleBtn = (
    active: boolean,
    label: string,
    onClick: () => void,
    icon: React.ReactNode
  ) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "inline-flex h-8 w-8 items-center justify-center rounded border text-ink transition-colors",
        active
          ? "border-ink bg-haldi shadow-sticker"
          : "border-ink/20 bg-cream hover:border-ink hover:bg-white"
      )}
    >
      {icon}
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Document formatting toolbar"
      className="mb-4 flex flex-wrap items-center gap-1.5 rounded-lg border-2 border-ink bg-cream-2 p-2.5 shadow-sticker"
    >
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Toolbar Undo"
        className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink/25 bg-cream hover:bg-haldi disabled:opacity-40"
      >
        <Undo2 size={14} />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Toolbar Redo"
        className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink/25 bg-cream hover:bg-haldi disabled:opacity-40"
      >
        <Redo2 size={14} />
      </button>

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      <select
        aria-label="Text style"
        value={format.textStyle}
        onChange={(e) =>
          onChangeFormat(
            "textStyle",
            e.target.value as DocFormatState["textStyle"]
          )
        }
        className="h-8 rounded border border-ink/35 bg-white px-2 font-ui text-xs font-semibold text-ink"
      >
        <option value="Body">Body Text</option>
        <option value="Heading 1">Heading 1</option>
        <option value="Heading 2">Heading 2</option>
        <option value="Heading 3">Heading 3</option>
      </select>

      <select
        aria-label="Font size"
        value={format.fontSize}
        onChange={(e) =>
          onChangeFormat("fontSize", e.target.value as DocFormatState["fontSize"])
        }
        className="h-8 rounded border border-ink/35 bg-white px-2 font-mono text-xs font-semibold text-ink"
      >
        <option value="13px">13px</option>
        <option value="14px">14px</option>
        <option value="16px">16px</option>
        <option value="18px">18px</option>
      </select>

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      {toggleBtn(
        format.bold,
        "Bold",
        () => onChangeFormat("bold", !format.bold),
        <Bold size={14} />
      )}
      {toggleBtn(
        format.italic,
        "Italic",
        () => onChangeFormat("italic", !format.italic),
        <Italic size={14} />
      )}
      {toggleBtn(
        format.underline,
        "Underline",
        () => onChangeFormat("underline", !format.underline),
        <Underline size={14} />
      )}

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      {toggleBtn(
        format.align === "left",
        "Align left",
        () => onChangeFormat("align", "left"),
        <AlignLeft size={14} />
      )}
      {toggleBtn(
        format.align === "center",
        "Align center",
        () => onChangeFormat("align", "center"),
        <AlignCenter size={14} />
      )}
      {toggleBtn(
        format.align === "right",
        "Align right",
        () => onChangeFormat("align", "right"),
        <AlignRight size={14} />
      )}

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      {toggleBtn(
        format.bulletList,
        "Bulleted list",
        () => onChangeFormat("bulletList", !format.bulletList),
        <List size={14} />
      )}
      {toggleBtn(
        format.numberedList,
        "Numbered list",
        () => onChangeFormat("numberedList", !format.numberedList),
        <ListOrdered size={14} />
      )}

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      <button
        type="button"
        onClick={() =>
          onChangeFormat(
            "textColor",
            format.textColor === "#231F20" ? "#5B4EF0" : "#231F20"
          )
        }
        aria-label="Text colour"
        title="Cycle text colour"
        className="inline-flex h-8 items-center gap-1 rounded border border-ink/25 bg-cream px-2 font-ui text-[11px] font-bold hover:bg-white"
      >
        <Palette size={13} />
        <span
          className="h-2.5 w-2.5 rounded-full border border-ink"
          style={{ backgroundColor: format.textColor }}
        />
      </button>

      {toggleBtn(
        format.highlight,
        "Highlight",
        () => onChangeFormat("highlight", !format.highlight),
        <Highlighter size={14} />
      )}

      <span className="mx-1 h-5 w-[1px] bg-ink/20" />

      <button
        type="button"
        onClick={() => onInsertPlaceholder("Image")}
        className="inline-flex h-8 items-center gap-1 rounded border border-ink/25 bg-cream px-2 font-ui text-[11px] font-semibold hover:bg-haldi"
      >
        <ImagePlus size={13} />
        <span className="hidden sm:inline">Image</span>
      </button>
      <button
        type="button"
        onClick={() => onInsertPlaceholder("Table")}
        className="inline-flex h-8 items-center gap-1 rounded border border-ink/25 bg-cream px-2 font-ui text-[11px] font-semibold hover:bg-haldi"
      >
        <Table2 size={13} />
        <span className="hidden sm:inline">Table</span>
      </button>
      <button
        type="button"
        onClick={() => onInsertPlaceholder("Divider")}
        className="inline-flex h-8 items-center gap-1 rounded border border-ink/25 bg-cream px-2 font-ui text-[11px] font-semibold hover:bg-haldi"
      >
        <Minus size={13} />
        <span className="hidden sm:inline">Divider</span>
      </button>

      <button
        type="button"
        onClick={() =>
          onChangeFormat(
            "pageLayout",
            format.pageLayout === "Portrait" ? "Wide" : "Portrait"
          )
        }
        className="ml-auto inline-flex h-8 items-center gap-1 rounded border border-ink/30 bg-white px-2.5 font-mono text-[10px] font-bold uppercase text-ink hover:bg-haldi"
      >
        <Layout size={12} />
        <span>{format.pageLayout}</span>
      </button>
    </div>
  );
};
