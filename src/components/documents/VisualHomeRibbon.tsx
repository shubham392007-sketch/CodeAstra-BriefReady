import { FontPicker } from "./FontPicker";
import { fontVariation } from "@/lib/fontCatalogTypes";
import React, { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import DOMPurify from "dompurify";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ClipboardPaste,
  Copy,
  Eraser,
  Highlighter,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Quote,
  Scissors,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Underline,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  VisualRibbonBar,
  VisualRibbonButton,
  VisualRibbonGroup,
  VisualRibbonSelect,
} from "./VisualRibbonPrimitives";

interface VisualHomeRibbonProps {
  editor: Editor | null;
  onNotify?: (msg: string) => void;
}

const FONT_FAMILIES = [
  { label: "Template Default", value: "" },
  { label: "Roboto", value: "'Roboto', sans-serif" },
  { label: "Source Serif Pro", value: "'Source Serif Pro', Georgia, serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Inter", value: "Inter, 'Segoe UI', sans-serif" },
  { label: "Segoe UI", value: "'Segoe UI', Roboto, Arial, sans-serif" },
  { label: "Consolas", value: "'JetBrains Mono', Consolas, monospace" },
];

const FONT_SIZES = [
  "8pt",
  "9pt",
  "10pt",
  "11pt",
  "12pt",
  "14pt",
  "16pt",
  "18pt",
  "24pt",
  "32pt",
  "48pt",
  "72pt",
];

const SOURCE_STYLES = [
  { id: "title", label: "Title" },
  { id: "subtitle", label: "Subtitle" },
  { id: "heading", label: "Heading" },
  { id: "subheading", label: "Subheading" },
  { id: "body", label: "Body" },
  { id: "caption", label: "Caption" },
  { id: "quotation", label: "Quotation" },
] as const;

type SourceStyleId = (typeof SOURCE_STYLES)[number]["id"];

function sanitizePastedHtml(raw: string): string {
  const clean = DOMPurify.sanitize(raw, {
    FORBID_TAGS: ["script", "iframe", "object", "embed", "style", "link", "meta"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
  });
  return clean
    .replace(/https?:\/\/[^\s"'<>)]+/gi, "#blocked-external")
    .replace(/javascript:/gi, "blocked:");
}

export const VisualHomeRibbon: React.FC<VisualHomeRibbonProps> = ({
  editor,
  onNotify,
}) => {
  const [, setTick] = useState(0);
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);
  const [textColor, setTextColor] = useState("#111827");
  const [highlightColor, setHighlightColor] = useState("#FEF08A");

  useEffect(() => {
    if (!editor) return;
    const refresh = () => setTick((t) => t + 1);
    editor.on("selectionUpdate", refresh);
    editor.on("transaction", refresh);
    return () => {
      editor.off("selectionUpdate", refresh);
      editor.off("transaction", refresh);
    };
  }, [editor]);

  const captureSelection = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    savedSelectionRef.current = { from, to };
  };

  const withRestoredSelection = (
    fn: (chain: ReturnType<Editor["chain"]>) => void
  ) => {
    if (!editor) return;
    const sel = savedSelectionRef.current;
    const chain = editor.chain().focus();
    if (sel) {
      chain.setTextSelection(sel);
    }
    fn(chain);
  };

  // Detect current / mixed font family & size across selection
  const selectionInfo = (() => {
    if (!editor) {
      return {
        fontFamily: "",
        fontSize: "",
        mixedFont: false,
        mixedSize: false,
      };
    }
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      const attrs = editor.getAttributes("textStyle");
      return {
        fontFamily: String(attrs.fontFamily || ""),
        fontSize: String(attrs.fontSize || ""),
        mixedFont: false,
        mixedSize: false,
      };
    }
    const fonts = new Set<string>();
    const sizes = new Set<string>();
    editor.state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return;
      const mark = node.marks.find((m) => m.type.name === "textStyle");
      fonts.add(String(mark?.attrs.fontFamily || ""));
      sizes.add(String(mark?.attrs.fontSize || ""));
    });
    return {
      fontFamily: fonts.size === 1 ? Array.from(fonts)[0] : "",
      fontSize: sizes.size === 1 ? Array.from(sizes)[0] : "",
      mixedFont: fonts.size > 1,
      mixedSize: sizes.size > 1,
    };
  })();

  const stepFontSize = (delta: 1 | -1) => {
    if (!editor) return;
    const current = selectionInfo.fontSize || "12pt";
    const num = Number.parseFloat(current) || 12;
    const unit = current.includes("px") ? "px" : "pt";
    const next = Math.max(6, Math.min(96, Math.round(num + delta * 2)));
    editor.chain().focus().setFontSize(`${next}${unit}`).run();
  };

  const handleClipboardCut = async () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, "\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      editor.chain().focus().deleteSelection().run();
    } catch {
      onNotify?.("Clipboard permission denied; use Ctrl+X.");
    }
  };

  const handleClipboardCopy = async () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, "\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onNotify?.("Clipboard permission denied; use Ctrl+C.");
    }
  };

  const handleClipboardPaste = async () => {
    if (!editor) return;
    try {
      if (navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.includes("text/html")) {
            const blob = await item.getType("text/html");
            const rawHtml = await blob.text();
            const safeHtml = sanitizePastedHtml(rawHtml);
            editor.chain().focus().insertContent(safeHtml).run();
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.chain().focus().insertContent(text).run();
      }
    } catch {
      onNotify?.("Clipboard read blocked by browser; use Ctrl+V.");
    }
  };

  const applySourceStyle = (styleId: SourceStyleId) => {
    if (!editor) return;
    const sel = savedSelectionRef.current;
    const chain = editor.chain().focus();
    if (sel) chain.setTextSelection(sel);

    switch (styleId) {
      case "title":
        chain
          .setHeading({ level: 1 })
          .setFontFamily("'Roboto', sans-serif")
          .setFontSize("32pt")
          .setColor("#404040")
          .run();
        break;
      case "subtitle":
        chain
          .setHeading({ level: 2 })
          .setFontFamily("'Source Serif Pro', Georgia, serif")
          .setFontSize("20pt")
          .setColor("#6A6A6A")
          .run();
        break;
      case "heading":
        chain
          .setHeading({ level: 2 })
          .setFontFamily("'Roboto', sans-serif")
          .setFontSize("18pt")
          .setColor("#1F2937")
          .run();
        break;
      case "subheading":
        chain
          .setHeading({ level: 3 })
          .setFontFamily("'Source Serif Pro', Georgia, serif")
          .setFontSize("14pt")
          .setColor("#FE695A")
          .run();
        break;
      case "body":
        chain
          .setParagraph()
          .setFontFamily("'Roboto', sans-serif")
          .setFontSize("11pt")
          .setColor("#2C2C2C")
          .run();
        break;
      case "caption":
        chain
          .setParagraph()
          .setFontFamily("'Roboto', sans-serif")
          .setFontSize("9pt")
          .setColor("#6A6A6A")
          .run();
        break;
      case "quotation":
        chain
          .toggleBlockquote()
          .setFontFamily("'Source Serif Pro', Georgia, serif")
          .setFontSize("14pt")
          .setColor("#404040")
          .run();
        break;
    }
  };

  const iconBtn = (
    active: boolean,
    onClick: () => void,
    label: string,
    icon: React.ReactNode
  ) => (
    <VisualRibbonButton
      iconOnly
      disabled={!editor}
      variant={active ? "active" : "default"}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
    >
      {icon}
    </VisualRibbonButton>
  );

  const activeBlockAttrs = editor
    ? editor.getAttributes("paragraph").lineHeight ||
      editor.getAttributes("heading").lineHeight
      ? editor.getAttributes(editor.isActive("heading") ? "heading" : "paragraph")
      : editor.getAttributes(editor.isActive("heading") ? "heading" : "paragraph")
    : {};

  return (
    <VisualRibbonBar aria-label="Home Formatting Ribbon">
        {/* Group 1: Clipboard */}
        <VisualRibbonGroup>
          {iconBtn(false, () => void handleClipboardCut(), "Cut (Ctrl+X)", <Scissors size={16} />)}
          {iconBtn(false, () => void handleClipboardCopy(), "Copy (Ctrl+C)", <Copy size={16} />)}
          {iconBtn(false, () => void handleClipboardPaste(), "Paste (Ctrl+V)", <ClipboardPaste size={16} />)}
        </VisualRibbonGroup>

        {/* Group 2: Font */}
        <VisualRibbonGroup>
          <FontPicker label="Font Family" disabled={!editor}
            family={selectionInfo.mixedFont ? "Mixed font" : selectionInfo.fontFamily}
            local={FONT_FAMILIES} onOpen={captureSelection}
            onChange={(family, face) => withRestoredSelection((chain) => {
              chain.setMark("textStyle", {
                fontFamily: family || null,
                fontWeight: face ? String(face.weight) : null,
                fontStyle: face?.style ?? null,
                fontVariation: face ? fontVariation(face.axes) || null : null,
              }).removeEmptyTextStyle().run();
            })} />

          <VisualRibbonSelect
            aria-label="Font Size"
            title="Font Size"
            disabled={!editor}
            value={selectionInfo.mixedSize ? "__mixed__" : selectionInfo.fontSize}
            onMouseDown={captureSelection}
            onFocus={captureSelection}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__mixed__") return;
              withRestoredSelection((chain) => {
                if (!val) chain.unsetFontSize().run();
                else chain.setFontSize(val).run();
              });
            }}
            className="w-20"
          >
            <option value="">Size</option>
            {selectionInfo.mixedSize && (
              <option value="__mixed__">Mixed</option>
            )}
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </VisualRibbonSelect>

          {iconBtn(false, () => stepFontSize(1), "Increase Font Size", <span className="text-xs font-bold">A+</span>)}
          {iconBtn(false, () => stepFontSize(-1), "Decrease Font Size", <span className="text-xs font-bold">A-</span>)}

          {iconBtn(Boolean(editor?.isActive("bold")), () => editor?.chain().focus().toggleBold().run(), "Bold (Ctrl+B)", <Bold size={16} />)}
          {iconBtn(Boolean(editor?.isActive("italic")), () => editor?.chain().focus().toggleItalic().run(), "Italic (Ctrl+I)", <Italic size={16} />)}
          {iconBtn(Boolean(editor?.isActive("underline")), () => editor?.chain().focus().toggleUnderline().run(), "Underline (Ctrl+U)", <Underline size={16} />)}
          {iconBtn(Boolean(editor?.isActive("strike")), () => editor?.chain().focus().toggleStrike().run(), "Strikethrough", <Strikethrough size={16} />)}
          {iconBtn(Boolean(editor?.isActive("superscript")), () => editor?.chain().focus().toggleSuperscript().run(), "Superscript", <SuperscriptIcon size={16} />)}
          {iconBtn(Boolean(editor?.isActive("subscript")), () => editor?.chain().focus().toggleSubscript().run(), "Subscript", <SubscriptIcon size={16} />)}

          <label
            title="Text Colour"
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-ink/20 bg-cream-2/60 px-2 cursor-pointer transition-colors hover:border-ink/45 hover:bg-haldi/35",
              !editor && "opacity-40 pointer-events-none"
            )}
            onMouseDown={captureSelection}
          >
            <span className="font-mono text-xs font-bold">A</span>
            <input
              type="color"
              aria-label="Text Colour"
              disabled={!editor}
              value={textColor}
              onChange={(e) => {
                setTextColor(e.target.value);
                withRestoredSelection((chain) =>
                  chain.setColor(e.target.value).run()
                );
              }}
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>

          <label
            title="Text Highlight"
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-ink/20 bg-cream-2/60 px-2 cursor-pointer transition-colors hover:border-ink/45 hover:bg-haldi/35",
              !editor && "opacity-40 pointer-events-none"
            )}
            onMouseDown={captureSelection}
          >
            <Highlighter size={16} />
            <input
              type="color"
              aria-label="Text Highlight"
              disabled={!editor}
              value={highlightColor}
              onChange={(e) => {
                setHighlightColor(e.target.value);
                withRestoredSelection((chain) =>
                  chain.setHighlight({ color: e.target.value }).run()
                );
              }}
              className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
            />
          </label>

          {iconBtn(
            false,
            () => editor?.chain().focus().unsetAllMarks().clearNodes().run(),
            "Clear Formatting",
            <Eraser size={16} />
          )}
        </VisualRibbonGroup>

        {/* Group 3: Paragraph */}
        <VisualRibbonGroup>
          {iconBtn(Boolean(editor?.isActive({ textAlign: "left" })), () => editor?.chain().focus().setTextAlign("left").run(), "Align Left", <AlignLeft size={16} />)}
          {iconBtn(Boolean(editor?.isActive({ textAlign: "center" })), () => editor?.chain().focus().setTextAlign("center").run(), "Align Center", <AlignCenter size={16} />)}
          {iconBtn(Boolean(editor?.isActive({ textAlign: "right" })), () => editor?.chain().focus().setTextAlign("right").run(), "Align Right", <AlignRight size={16} />)}
          {iconBtn(Boolean(editor?.isActive({ textAlign: "justify" })), () => editor?.chain().focus().setTextAlign("justify").run(), "Justify", <AlignJustify size={16} />)}

          {iconBtn(Boolean(editor?.isActive("bulletList")), () => editor?.chain().focus().toggleBulletList().run(), "Bulleted List", <List size={16} />)}
          {iconBtn(Boolean(editor?.isActive("orderedList")), () => editor?.chain().focus().toggleOrderedList().run(), "Numbered List", <ListOrdered size={16} />)}

          {iconBtn(false, () => editor?.chain().focus().decreaseIndent().run(), "Decrease Indent", <Outdent size={16} />)}
          {iconBtn(false, () => editor?.chain().focus().increaseIndent().run(), "Increase Indent", <Indent size={16} />)}

          <VisualRibbonSelect
            aria-label="Line Spacing"
            title="Line Spacing"
            disabled={!editor}
            value={String(activeBlockAttrs.lineHeight || "")}
            onMouseDown={captureSelection}
            onFocus={captureSelection}
            onChange={(e) => {
              const val = e.target.value;
              withRestoredSelection((chain) => chain.setLineHeight(val).run());
            }}
          >
            <option value="">Line</option>
            <option value="1.0">1.0</option>
            <option value="1.15">1.15</option>
            <option value="1.4">1.4</option>
            <option value="1.6">1.6</option>
            <option value="2.0">2.0</option>
          </VisualRibbonSelect>

          <VisualRibbonSelect
            aria-label="Paragraph Spacing"
            title="Paragraph Spacing"
            disabled={!editor}
            value={String(activeBlockAttrs.spaceAfter || "")}
            onMouseDown={captureSelection}
            onFocus={captureSelection}
            onChange={(e) => {
              const val = e.target.value;
              withRestoredSelection((chain) =>
                chain
                  .setSpaceBefore(val === "0px" ? "" : val)
                  .setSpaceAfter(val === "0px" ? "" : val)
                  .run()
              );
            }}
          >
            <option value="">Spacing</option>
            <option value="0px">0pt</option>
            <option value="4px">4pt</option>
            <option value="8px">8pt</option>
            <option value="12px">12pt</option>
          </VisualRibbonSelect>
        </VisualRibbonGroup>

        {/* Group 4: Source-Derived Styles */}
        <VisualRibbonGroup>
          <VisualRibbonSelect
            aria-label="Paragraph Style"
            title="Apply Template Style"
            disabled={!editor}
            defaultValue=""
            onMouseDown={captureSelection}
            onFocus={captureSelection}
            onChange={(e) => {
              const val = e.target.value as SourceStyleId | "";
              if (!val) return;
              applySourceStyle(val);
              e.target.value = "";
            }}
          >
            <option value="">Apply Style...</option>
            {SOURCE_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </VisualRibbonSelect>
          {iconBtn(
            Boolean(editor?.isActive("blockquote")),
            () => applySourceStyle("quotation"),
            "Quotation Style",
            <Quote size={16} />
          )}
        </VisualRibbonGroup>
    </VisualRibbonBar>
  );
};
