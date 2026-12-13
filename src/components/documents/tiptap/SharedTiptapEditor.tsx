import React, { useEffect, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Typography from "@tiptap/extension-typography";
import Underline from "@tiptap/extension-underline";
import StarterKit from "@tiptap/starter-kit";
import type { PageConfigDto, ThemeConfigDto } from "@/lib/documentsApi";
import {
  BlockIdExtension,
  DynamicFieldNode,
  EvidenceRefMark,
  FontSizeExtension,
  PageBreakNode,
  ParagraphFormatExtension,
} from "./extensions";

interface SharedTiptapEditorProps {
  initialContent: Record<string, unknown> | null;
  editable?: boolean;
  theme?: ThemeConfigDto | null;
  pageConfig?: PageConfigDto | null;
  zoomPercent?: number;
  onEditorReady?: (editor: Editor | null) => void;
  onUpdateJson?: (json: Record<string, unknown>) => void;
  onEvidenceClick?: (evidenceIds: string[]) => void;
}

export const SharedTiptapEditor: React.FC<SharedTiptapEditorProps> = ({
  initialContent,
  editable = true,
  theme,
  pageConfig,
  zoomPercent = 100,
  onEditorReady,
  onUpdateJson,
  onEvidenceClick,
}) => {
  const onUpdateRef = useRef(onUpdateJson);
  onUpdateRef.current = onUpdateJson;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      Underline,
      TextStyle,
      FontFamily,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
      }),
      Image.configure({ inline: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Superscript,
      Subscript,
      Typography,
      Placeholder.configure({
        placeholder: "Start typing or insert structured BriefReady blocks...",
      }),
      DynamicFieldNode,
      EvidenceRefMark,
      PageBreakNode,
      BlockIdExtension,
      FontSizeExtension,
      ParagraphFormatExtension,
    ],
    content: initialContent ?? { type: "doc", content: [{ type: "paragraph" }] },
    editable,
    onUpdate: ({ editor: ed }) => {
      onUpdateRef.current?.(ed.getJSON() as Record<string, unknown>);
    },
    editorProps: {
      attributes: {
        class:
          "prose prose-slate max-w-none focus:outline-none min-h-[760px] text-slate-900",
      },
      handleClick(_view, _pos, event) {
        const target = event.target as HTMLElement | null;
        const evEl = target?.closest("[data-evidence-ref]");
        if (evEl && onEvidenceClick) {
          const raw = evEl.getAttribute("data-evidence-ref") || "";
          const ids = raw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (ids.length > 0) onEvidenceClick(ids);
        }
        return false;
      },
    },
  });

  useEffect(() => {
    onEditorReady?.(editor);
    return () => {
      onEditorReady?.(null);
    };
  }, [editor, onEditorReady]);

  useEffect(() => {
    if (editor && editable !== editor.isEditable) {
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  const widthPx =
    pageConfig?.orientation === "landscape"
      ? 1050
      : pageConfig?.pageSize === "Letter"
      ? 816
      : 794;

  return (
    <div
      data-precision-surface="true"
      className="flex flex-col items-center overflow-auto bg-[#E5E2DC] p-3 sm:p-6 min-h-[720px] cursor-auto"
    >
      <div className="mb-2 flex items-center gap-2 rounded-full border border-slate-300 bg-white/90 px-3 py-1 font-mono text-[10px] font-semibold text-slate-600 shadow-sm">
        <span>
          Continuous Layout ({pageConfig?.pageSize ?? "A4"} ·{" "}
          {pageConfig?.orientation ?? "portrait"})
        </span>
        <span>·</span>
        <span>Use Preview for exact print pagination</span>
      </div>

      <div
        style={{
          width: "100%",
          maxWidth: `${widthPx}px`,
          transform: zoomPercent === 100 ? undefined : `scale(${zoomPercent / 100})`,
          transformOrigin: "top center",
          fontFamily: theme?.bodyFont || "Inter, sans-serif",
          color: theme?.textColor || "#1E293B",
          lineHeight: theme?.lineHeight || 1.55,
          paddingTop: `${Math.min(48, (pageConfig?.marginTopMm ?? 20) * 1.8)}px`,
          paddingRight: `${Math.min(48, (pageConfig?.marginRightMm ?? 20) * 1.8)}px`,
          paddingBottom: `${Math.min(48, (pageConfig?.marginBottomMm ?? 20) * 1.8)}px`,
          paddingLeft: `${Math.min(48, (pageConfig?.marginLeftMm ?? 20) * 1.8)}px`,
        }}
        className="bg-white shadow-[0_4px_24px_rgba(15,23,42,0.12)] border border-slate-300 rounded-sm transition-transform"
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
};
