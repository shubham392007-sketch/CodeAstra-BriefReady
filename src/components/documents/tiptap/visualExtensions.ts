import { Extension, Node as TiptapNode, mergeAttributes, type CommandProps } from "@tiptap/react";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import StarterKit from "@tiptap/starter-kit";

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (fontSize: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    textShadow: {
      setTextShadow: (textShadow: string | null) => ReturnType;
      unsetTextShadow: () => ReturnType;
    };
    paragraphLayout: {
      setLineHeight: (lineHeight: string) => ReturnType;
      setSpaceBefore: (spaceBefore: string) => ReturnType;
      setSpaceAfter: (spaceAfter: string) => ReturnType;
      increaseIndent: () => ReturnType;
      decreaseIndent: () => ReturnType;
    };
  }
}

export const FontSizeExtension = Extension.create({
  name: "fontSize",

  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain()
            .setMark("textStyle", { fontSize: null })
            .removeEmptyTextStyle()
            .run(),
    };
  },
});

export const TextShadowExtension = Extension.create({
  name: "textShadow",

  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          textShadow: {
            default: null,
            parseHTML: (element) => element.style.textShadow || null,
            renderHTML: (attributes) => {
              if (!attributes.textShadow) return {};
              return { style: `text-shadow: ${attributes.textShadow}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setTextShadow:
        (textShadow: string | null) =>
        ({ chain }) =>
          textShadow
            ? chain().setMark("textStyle", { textShadow }).run()
            : chain().setMark("textStyle", { textShadow: null }).removeEmptyTextStyle().run(),
      unsetTextShadow:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { textShadow: null }).removeEmptyTextStyle().run(),
    };
  },
});

export const StyledLeafDiv = TiptapNode.create({
  name: "styledLeafDiv",
  group: "block",
  content: "inline*",
  priority: 45,
  parseHTML() {
    return [
      {
        tag: "div",
        getAttrs: (node) => {
          if (typeof node === "string") return false;
          const el = node as HTMLElement;
          return el.querySelector("p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table")
            ? false
            : {};
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0];
  },
});

export const StyledContainerDiv = TiptapNode.create({
  name: "styledContainerDiv",
  group: "block",
  content: "block+",
  priority: 40,
  parseHTML() {
    return [
      {
        tag: "div",
        getAttrs: (node) => {
          if (typeof node === "string") return false;
          const el = node as HTMLElement;
          return el.querySelector("p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table")
            ? {}
            : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0];
  },
});

const PRESERVED_BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "table",
  "tableRow",
  "tableCell",
  "tableHeader",
  "styledLeafDiv",
  "styledContainerDiv",
];

export const PreservedStyleExtension = Extension.create({
  name: "preservedStyle",
  priority: 20,

  addGlobalAttributes() {
    return [
      {
        types: PRESERVED_BLOCK_TYPES,
        attributes: {
          className: {
            default: null,
            parseHTML: (el) => el.getAttribute("class") || null,
            renderHTML: (attrs) => (attrs.className ? { class: attrs.className } : {}),
          },
          preservedStyle: {
            default: null,
            parseHTML: (el) => el.getAttribute("style") || null,
            renderHTML: (attrs) =>
              attrs.preservedStyle ? { style: attrs.preservedStyle } : {},
          },
        },
      },
      {
        types: ["textStyle"],
        attributes: Object.fromEntries(
          [
            ["letterSpacing", "letter-spacing"],
            ["textTransform", "text-transform"],
            ["fontVariant", "font-variant"],
          ].map(([name, prop]) => [
            name,
            {
              default: null,
              parseHTML: (node: HTMLElement) => node.style.getPropertyValue(prop) || null,
              renderHTML: (attrs: Record<string, unknown>) =>
                attrs[name] ? { style: `${prop}: ${attrs[name]}` } : {},
            },
          ])
        ),
      },
    ];
  },
});

export const TypefaceAttributes = Extension.create({
  name: "typefaceAttributes",
  addGlobalAttributes() {
    return [{ types: ["textStyle"], attributes: Object.fromEntries(
      [["fontWeight", "font-weight"], ["fontStyle", "font-style"], ["fontVariation", "font-variation-settings"]].map(([name, prop]) => [
        name, { default: null,
          parseHTML: (node: HTMLElement) => node.style.getPropertyValue(prop) || null,
          renderHTML: (attrs: Record<string, unknown>) => attrs[name] ? { style: prop + ":" + attrs[name] } : {},
        },
      ])
    ) }];
  },
});

const LAYOUT_NODE_TYPES = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
];

export const ParagraphLayoutExtension = Extension.create({
  name: "paragraphLayout",

  addGlobalAttributes() {
    return [
      {
        types: LAYOUT_NODE_TYPES,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (attrs) =>
              attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {},
          },
          spaceBefore: {
            default: null,
            parseHTML: (el) => el.style.marginTop || null,
            renderHTML: (attrs) =>
              attrs.spaceBefore ? { style: `margin-top: ${attrs.spaceBefore}` } : {},
          },
          spaceAfter: {
            default: null,
            parseHTML: (el) => el.style.marginBottom || null,
            renderHTML: (attrs) =>
              attrs.spaceAfter ? { style: `margin-bottom: ${attrs.spaceAfter}` } : {},
          },
          indent: {
            default: 0,
            parseHTML: (el) => {
              const ml = Number.parseFloat(el.style.marginLeft || "0") || 0;
              return ml > 0 ? Math.min(6, Math.round(ml / 18)) : 0;
            },
            renderHTML: (attrs) => {
              const lvl = Number(attrs.indent || 0);
              return lvl > 0 ? { style: `margin-left: ${lvl * 18}px` } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const updateActiveBlockAttr =
      (attr: string, value: string | number | null) =>
      ({ state, tr, dispatch }: CommandProps) => {
        const { from, to } = state.selection;
        let updated = false;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (LAYOUT_NODE_TYPES.includes(node.type.name)) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              [attr]: value,
            });
            updated = true;
          }
        });
        if (updated && dispatch) dispatch(tr);
        return updated;
      };

    return {
      setLineHeight: (lineHeight: string) =>
        updateActiveBlockAttr("lineHeight", lineHeight || null),
      setSpaceBefore: (spaceBefore: string) =>
        updateActiveBlockAttr("spaceBefore", spaceBefore || null),
      setSpaceAfter: (spaceAfter: string) =>
        updateActiveBlockAttr("spaceAfter", spaceAfter || null),
      increaseIndent:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let updated = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (LAYOUT_NODE_TYPES.includes(node.type.name)) {
              const curr = Number(node.attrs.indent || 0);
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: Math.min(6, curr + 1),
              });
              updated = true;
            }
          });
          if (updated && dispatch) dispatch(tr);
          return updated;
        },
      decreaseIndent:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let updated = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (LAYOUT_NODE_TYPES.includes(node.type.name)) {
              const curr = Number(node.attrs.indent || 0);
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: Math.max(0, curr - 1),
              });
              updated = true;
            }
          });
          if (updated && dispatch) dispatch(tr);
          return updated;
        },
    };
  },
});

export function createVisualRegionExtensions(extraExtensions: any[] = []) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      history: false,
    }),
    StyledLeafDiv,
    StyledContainerDiv,
    PreservedStyleExtension,
    Underline,
    TextStyle,
    FontFamily,
    TypefaceAttributes,
    FontSizeExtension,
    TextShadowExtension,
    Color,
    Highlight.configure({ multicolor: true }),
    Superscript,
    Subscript,
    TextAlign.configure({
      types: ["heading", "paragraph", "blockquote", "styledLeafDiv"],
    }),
    ParagraphLayoutExtension,
    Link.configure({
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      validate: (href) => /^(https?:\/\/|mailto:|#)/i.test(href.trim()),
      HTMLAttributes: {
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      },
    }),
    Table.configure({
      resizable: false,
    }),
    TableRow,
    TableHeader.extend({
      addAttributes() {
        return {
          ...this.parent?.(),
          backgroundColor: {
            default: null,
            parseHTML: (el) => el.style.backgroundColor || null,
            renderHTML: (attrs) =>
              attrs.backgroundColor
                ? { style: `background-color: ${attrs.backgroundColor}` }
                : {},
          },
        };
      },
    }),
    TableCell.extend({
      addAttributes() {
        return {
          ...this.parent?.(),
          backgroundColor: {
            default: null,
            parseHTML: (el) => el.style.backgroundColor || null,
            renderHTML: (attrs) =>
              attrs.backgroundColor
                ? { style: `background-color: ${attrs.backgroundColor}` }
                : {},
          },
        };
      },
    }),
    ...extraExtensions,
  ];
}
