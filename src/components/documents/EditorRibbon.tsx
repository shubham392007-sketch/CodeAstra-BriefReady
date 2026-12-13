import React, { useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Code,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Search,
  SeparatorHorizontal,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Underline,
} from "lucide-react";
import type { PageConfigDto, ThemeConfigDto } from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

type RibbonTab = "home" | "insert" | "table" | "layout" | "review";

interface EditorRibbonProps {
  editor: Editor | null;
  themes: ThemeConfigDto[];
  currentThemeId: string;
  pageConfig: PageConfigDto;
  zoomPercent: number;
  onChangeTheme: (themeId: string) => void;
  onChangePageConfig: (patch: Partial<PageConfigDto>) => void;
  onChangeZoom: (zoom: number) => void;
  onOpenPreview: () => void;
  onOpenAiRevision: () => void;
  onOpenEvidence: () => void;
  onOpenUnresolved: () => void;
}

export const EditorRibbon: React.FC<EditorRibbonProps> = ({
  editor,
  themes,
  currentThemeId,
  pageConfig,
  zoomPercent,
  onChangeTheme,
  onChangePageConfig,
  onChangeZoom,
  onOpenPreview,
  onOpenAiRevision,
  onOpenEvidence,
  onOpenUnresolved,
}) => {
  const [tab, setTab] = useState<RibbonTab>("home");
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");

  const btn = (
    active: boolean,
    onClick: () => void,
    title: string,
    children: React.ReactNode
  ) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={!editor}
      className={cn(
        "inline-flex h-7 min-w-[28px] items-center justify-center rounded border px-1.5 font-ui text-[11px] font-semibold transition-colors disabled:opacity-40",
        active
          ? "border-ink bg-haldi text-ink"
          : "border-ink/20 bg-white text-ink hover:border-ink hover:bg-cream"
      )}
    >
      {children}
    </button>
  );

  const handleFindReplace = () => {
    if (!editor || !findQuery) return;
    const html = editor.getHTML();
    if (!html.includes(findQuery)) return;
    editor.commands.setContent(html.split(findQuery).join(replaceQuery), true);
  };

  return (
    <div className="rounded-lg border-2 border-ink bg-cream-2 shadow-sticker">
      <div className="flex flex-wrap items-center gap-1 border-b border-ink/20 px-3 pt-2">
        {(["home", "insert", "table", "layout", "review"] as RibbonTab[]).map(
          (t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "rounded-t-md border-x border-t px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider",
                tab === t
                  ? "border-ink bg-white text-ink -mb-[1px] pb-1.5"
                  : "border-transparent text-ink/65 hover:text-ink"
              )}
            >
              {t}
            </button>
          )
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 bg-white px-3 py-2 rounded-b-lg">
        {tab === "home" && (
          <>
            <select
              aria-label="Heading level"
              value={
                editor?.isActive("heading", { level: 1 })
                  ? "h1"
                  : editor?.isActive("heading", { level: 2 })
                  ? "h2"
                  : editor?.isActive("heading", { level: 3 })
                  ? "h3"
                  : "p"
              }
              onChange={(e) => {
                if (!editor) return;
                const v = e.target.value;
                if (v === "p") editor.chain().focus().setParagraph().run();
                else
                  editor
                    .chain()
                    .focus()
                    .toggleHeading({
                      level: Number(v.replace("h", "")) as 1 | 2 | 3,
                    })
                    .run();
              }}
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px] font-semibold"
            >
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
            </select>

            <select
              aria-label="Font family"
              onChange={(e) =>
                editor?.chain().focus().setFontFamily(e.target.value).run()
              }
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px]"
              defaultValue="Inter"
            >
              <option value="Inter">Inter</option>
              <option value="Georgia">Georgia</option>
              <option value="JetBrains Mono">JetBrains Mono</option>
            </select>

            <select
              aria-label="Font size"
              value={String(editor?.getAttributes("textStyle")?.fontSize || "")}
              onChange={(e) => {
                if (!editor) return;
                const val = e.target.value;
                if (!val) {
                  editor.chain().focus().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run();
                } else {
                  editor.chain().focus().setMark("textStyle", { fontSize: val }).run();
                }
              }}
              className="h-7 rounded border border-ink/30 bg-cream px-1.5 font-ui text-[11px]"
            >
              <option value="">Size</option>
              <option value="10px">10px</option>
              <option value="12px">12px</option>
              <option value="14px">14px</option>
              <option value="16px">16px</option>
              <option value="18px">18px</option>
              <option value="20px">20px</option>
              <option value="24px">24px</option>
              <option value="28px">28px</option>
              <option value="32px">32px</option>
            </select>

            <label
              title="Text Color"
              className="inline-flex h-7 items-center gap-1 rounded border border-ink/20 bg-white px-1.5 font-ui text-[11px] font-semibold cursor-pointer hover:border-ink"
            >
              <span className="font-mono text-[10px]">A</span>
              <input
                type="color"
                aria-label="Text Color"
                disabled={!editor}
                value={String(editor?.getAttributes("textStyle")?.color || "#111827")}
                onChange={(e) => editor?.chain().focus().setColor(e.target.value).run()}
                className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>

            <span className="mx-1 h-5 w-[1px] bg-ink/15" />

            {btn(
              Boolean(editor?.isActive("bold")),
              () => editor?.chain().focus().toggleBold().run(),
              "Bold",
              <Bold size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("italic")),
              () => editor?.chain().focus().toggleItalic().run(),
              "Italic",
              <Italic size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("underline")),
              () => editor?.chain().focus().toggleUnderline().run(),
              "Underline",
              <Underline size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("strike")),
              () => editor?.chain().focus().toggleStrike().run(),
              "Strikethrough",
              <Strikethrough size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("superscript")),
              () => editor?.chain().focus().toggleSuperscript().run(),
              "Superscript",
              <Superscript size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("subscript")),
              () => editor?.chain().focus().toggleSubscript().run(),
              "Subscript",
              <Subscript size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("highlight")),
              () =>
                editor
                  ?.chain()
                  .focus()
                  .toggleHighlight({ color: "#FEF08A" })
                  .run(),
              "Highlight",
              <Highlighter size={13} />
            )}
            {btn(
              false,
              () =>
                editor?.chain().focus().unsetAllMarks().clearNodes().run(),
              "Clear Formatting",
              <Eraser size={13} />
            )}

            <span className="mx-1 h-5 w-[1px] bg-ink/15" />

            {btn(
              Boolean(editor?.isActive({ textAlign: "left" })),
              () => editor?.chain().focus().setTextAlign("left").run(),
              "Align Left",
              <AlignLeft size={13} />
            )}
            {btn(
              Boolean(editor?.isActive({ textAlign: "center" })),
              () => editor?.chain().focus().setTextAlign("center").run(),
              "Align Center",
              <AlignCenter size={13} />
            )}
            {btn(
              Boolean(editor?.isActive({ textAlign: "right" })),
              () => editor?.chain().focus().setTextAlign("right").run(),
              "Align Right",
              <AlignRight size={13} />
            )}
            {btn(
              Boolean(editor?.isActive({ textAlign: "justify" })),
              () => editor?.chain().focus().setTextAlign("justify").run(),
              "Justify",
              <AlignJustify size={13} />
            )}

            <select
              aria-label="Line spacing"
              value={String(
                editor?.getAttributes("paragraph")?.lineHeight ||
                  editor?.getAttributes("heading")?.lineHeight ||
                  ""
              )}
              onChange={(e) => {
                if (!editor) return;
                const val = e.target.value || null;
                const targetType = editor.isActive("heading") ? "heading" : "paragraph";
                editor.chain().focus().updateAttributes(targetType, { lineHeight: val }).run();
              }}
              className="h-7 rounded border border-ink/30 bg-cream px-1.5 font-ui text-[11px]"
              title="Line Spacing"
            >
              <option value="">Spacing</option>
              <option value="1.0">1.0</option>
              <option value="1.15">1.15</option>
              <option value="1.5">1.5</option>
              <option value="2.0">2.0</option>
            </select>

            {btn(
              false,
              () => {
                if (!editor) return;
                const targetType = editor.isActive("heading") ? "heading" : "paragraph";
                const cur = Number(editor.getAttributes(targetType)?.indent || 0);
                editor.chain().focus().updateAttributes(targetType, { indent: Math.max(0, cur - 1) }).run();
              },
              "Decrease Indent",
              <IndentDecrease size={13} />
            )}
            {btn(
              false,
              () => {
                if (!editor) return;
                const targetType = editor.isActive("heading") ? "heading" : "paragraph";
                const cur = Number(editor.getAttributes(targetType)?.indent || 0);
                editor.chain().focus().updateAttributes(targetType, { indent: Math.min(6, cur + 1) }).run();
              },
              "Increase Indent",
              <IndentIncrease size={13} />
            )}

            <span className="mx-1 h-5 w-[1px] bg-ink/15" />

            {btn(
              Boolean(editor?.isActive("bulletList")),
              () => editor?.chain().focus().toggleBulletList().run(),
              "Bulleted List",
              <List size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("orderedList")),
              () => editor?.chain().focus().toggleOrderedList().run(),
              "Numbered List",
              <ListOrdered size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("taskList")),
              () => editor?.chain().focus().toggleTaskList().run(),
              "Checklist",
              <CheckSquare size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("blockquote")),
              () => editor?.chain().focus().toggleBlockquote().run(),
              "Blockquote",
              <Quote size={13} />
            )}
            {btn(
              Boolean(editor?.isActive("codeBlock")),
              () => editor?.chain().focus().toggleCodeBlock().run(),
              "Code Block",
              <Code size={13} />
            )}
          </>
        )}

        {tab === "insert" && (
          <>
            {btn(
              false,
              () =>
                editor
                  ?.chain()
                  .focus()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run(),
              "Insert Table",
              <>
                <TableIcon size={13} className="mr-1" /> Table
              </>
            )}
            {btn(
              false,
              () => {
                const url = window.prompt("Enter link URL (https://...)");
                if (url && /^https?:\/\//i.test(url)) {
                  editor?.chain().focus().setLink({ href: url }).run();
                }
              },
              "Insert Link",
              <>
                <Link2 size={13} className="mr-1" /> Link
              </>
            )}
            {btn(
              false,
              () => {
                const src = window.prompt("Enter image URL (https:// or data:image/)");
                if (src && (/^https?:\/\//i.test(src) || src.startsWith("data:image/"))) {
                  editor?.chain().focus().setImage({ src }).run();
                }
              },
              "Insert Image",
              <>
                <ImageIcon size={13} className="mr-1" /> Image
              </>
            )}
            {btn(
              false,
              () => editor?.chain().focus().setHorizontalRule().run(),
              "Insert Divider",
              <>
                <Minus size={13} className="mr-1" /> Divider
              </>
            )}
            {btn(
              false,
              () =>
                editor?.chain().focus().insertContent({ type: "pageBreak" }).run(),
              "Insert Page Break",
              <>
                <SeparatorHorizontal size={13} className="mr-1" /> Page Break
              </>
            )}
          </>
        )}

        {tab === "table" && (
          <>
            {btn(
              false,
              () => editor?.chain().focus().addRowAfter().run(),
              "Add Row Below",
              "+ Row"
            )}
            {btn(
              false,
              () => editor?.chain().focus().deleteRow().run(),
              "Delete Row",
              "- Row"
            )}
            {btn(
              false,
              () => editor?.chain().focus().addColumnAfter().run(),
              "Add Column Right",
              "+ Col"
            )}
            {btn(
              false,
              () => editor?.chain().focus().deleteColumn().run(),
              "Delete Column",
              "- Col"
            )}
            {btn(
              false,
              () => editor?.chain().focus().toggleHeaderRow().run(),
              "Toggle Header Row",
              "Header Row"
            )}
            {btn(
              false,
              () => editor?.chain().focus().mergeCells().run(),
              "Merge Cells",
              "Merge"
            )}
            {btn(
              false,
              () => editor?.chain().focus().splitCell().run(),
              "Split Cell",
              "Split"
            )}
            {btn(
              false,
              () => editor?.chain().focus().deleteTable().run(),
              "Delete Table",
              "Delete Table"
            )}
          </>
        )}

        {tab === "layout" && (
          <>
            <select
              aria-label="Document Theme"
              value={currentThemeId}
              onChange={(e) => onChangeTheme(e.target.value)}
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px] font-semibold"
            >
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  Theme: {t.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Page Size"
              value={pageConfig.pageSize}
              onChange={(e) =>
                onChangePageConfig({
                  pageSize: e.target.value as "A4" | "Letter" | "Legal",
                })
              }
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px]"
            >
              <option value="A4">A4</option>
              <option value="Letter">US Letter</option>
              <option value="Legal">Legal</option>
            </select>
            <select
              aria-label="Orientation"
              value={pageConfig.orientation}
              onChange={(e) =>
                onChangePageConfig({
                  orientation: e.target.value as "portrait" | "landscape",
                })
              }
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px]"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
            <select
              aria-label="Zoom"
              value={zoomPercent}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="h-7 rounded border border-ink/30 bg-cream px-2 font-ui text-[11px]"
            >
              <option value={75}>75%</option>
              <option value={90}>90%</option>
              <option value={100}>100%</option>
              <option value={115}>115%</option>
            </select>
            <label className="flex items-center gap-1 font-ui text-[11px] font-semibold px-2">
              <input
                type="checkbox"
                checked={pageConfig.includeCoverPage}
                onChange={(e) =>
                  onChangePageConfig({ includeCoverPage: e.target.checked })
                }
              />
              Cover
            </label>
            <label className="flex items-center gap-1 font-ui text-[11px] font-semibold px-2">
              <input
                type="checkbox"
                checked={pageConfig.includePageNumbers}
                onChange={(e) =>
                  onChangePageConfig({ includePageNumbers: e.target.checked })
                }
              />
              Page #
            </label>
            <button
              type="button"
              onClick={onOpenPreview}
              className="br-btn br-btn-haldi h-7 px-3 text-[10px]"
            >
              Print Preview
            </button>
          </>
        )}

        {tab === "review" && (
          <>
            <div className="flex items-center gap-1">
              <Search size={13} className="text-ink/55" />
              <input
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find..."
                className="h-7 w-28 rounded border border-ink/30 px-2 font-ui text-[11px]"
              />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="Replace..."
                className="h-7 w-28 rounded border border-ink/30 px-2 font-ui text-[11px]"
              />
              <button
                type="button"
                onClick={handleFindReplace}
                className="h-7 rounded border border-ink bg-cream px-2 font-ui text-[11px] font-bold hover:bg-haldi"
              >
                Replace All
              </button>
            </div>
            <span className="mx-1 h-5 w-[1px] bg-ink/15" />
            <button
              type="button"
              onClick={onOpenEvidence}
              className="h-7 rounded border border-ink bg-cream px-2.5 font-ui text-[11px] font-bold hover:bg-haldi"
            >
              Evidence Review
            </button>
            <button
              type="button"
              onClick={onOpenUnresolved}
              className="h-7 rounded border border-ink bg-cream px-2.5 font-ui text-[11px] font-bold hover:bg-haldi"
            >
              Unresolved Items
            </button>
            <button
              type="button"
              onClick={onOpenAiRevision}
              className="h-7 rounded border border-ink bg-haldi px-2.5 font-ui text-[11px] font-bold"
            >
              Revise with AI
            </button>
          </>
        )}
      </div>
    </div>
  );
};
