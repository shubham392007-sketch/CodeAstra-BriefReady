import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";

export const DynamicFieldNode = Node.create({
  name: "dynamicField",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      id: { default: "" },
      label: { default: "Field" },
      bindingKey: { default: "project.name" },
      fieldType: { default: "short_text" },
      resolvedValue: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-dynamic-field]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const label = HTMLAttributes.resolvedValue
      ? String(HTMLAttributes.resolvedValue)
      : `{{${String(HTMLAttributes.label || HTMLAttributes.bindingKey || "Field")}}}`;
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-dynamic-field": HTMLAttributes.bindingKey || "field",
        class: HTMLAttributes.resolvedValue
          ? "inline rounded px-1 py-0.5 bg-slate-100 text-slate-900 font-medium"
          : "inline-flex items-center rounded border border-indigo-400 bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-900",
      }),
      label,
    ];
  },
});

export const EvidenceRefMark = Mark.create({
  name: "evidenceRef",

  addAttributes() {
    return {
      evidenceIds: { default: [] },
      decisionIds: { default: [] },
      status: { default: "verified" },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-evidence-ref]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const ids = Array.isArray(HTMLAttributes.evidenceIds)
      ? HTMLAttributes.evidenceIds.join(",")
      : "";
    const status = String(HTMLAttributes.status || "verified");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-evidence-ref": ids || "evidence",
        "data-evidence-status": status,
        class:
          status === "needs_review"
            ? "border-b-2 border-dashed border-amber-500 bg-amber-50/70 cursor-pointer"
            : "border-b border-emerald-500/70 bg-emerald-50/40 cursor-pointer",
      }),
      0,
    ];
  },
});

export const PageBreakNode = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML() {
    return [
      "div",
      {
        "data-page-break": "true",
        class:
          "my-6 flex items-center justify-center border-t-2 border-dashed border-slate-300 pt-1 text-[10px] font-mono uppercase tracking-widest text-slate-400 select-none",
      },
      "Page Break",
    ];
  },
});

export const BlockIdExtension = Extension.create({
  name: "blockId",

  addGlobalAttributes() {
    return [
      {
        types: [
          "heading",
          "paragraph",
          "bulletList",
          "orderedList",
          "taskList",
          "table",
          "blockquote",
        ],
        attributes: {
          blockId: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-block-id"),
            renderHTML: (attrs) =>
              attrs.blockId ? { "data-block-id": attrs.blockId } : {},
          },
          sectionId: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-section-id"),
            renderHTML: (attrs) =>
              attrs.sectionId ? { "data-section-id": attrs.sectionId } : {},
          },
        },
      },
    ];
  },
});

export const FontSizeExtension = Extension.create({
  name: "fontSize",

  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el) => el.style.fontSize || null,
            renderHTML: (attrs) =>
              attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
          },
        },
      },
    ];
  },
});

export const ParagraphFormatExtension = Extension.create({
  name: "paragraphFormat",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (attrs) =>
              attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {},
          },
          indent: {
            default: 0,
            parseHTML: (el) => {
              const raw = el.getAttribute("data-indent");
              const n = raw ? Number(raw) : 0;
              return Number.isFinite(n) && n > 0 ? Math.min(n, 6) : 0;
            },
            renderHTML: (attrs) => {
              const n = Number(attrs.indent || 0);
              if (!n || n <= 0) return {};
              const clamped = Math.min(Math.max(Math.round(n), 1), 6);
              return {
                "data-indent": String(clamped),
                style: `margin-left: ${clamped * 24}px`,
              };
            },
          },
        },
      },
    ];
  },
});
