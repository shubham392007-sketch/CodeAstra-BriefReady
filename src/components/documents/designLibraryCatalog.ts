import type { VisualElementStylePropsDto, VisualShapePropsDto } from "@/lib/documentsApi";
import { NATIVE_ELEMENTS } from "./nativeElements";

export type ElementCategoryId =
  | "shapes"
  | "lines"
  | "accents"
  | "components"
  | "frames"
  | "borders"
  | "connectors"
  | "backgrounds"
  | "illustrations"
  | "diagrams"
  | "charts"
  | "infographics"
  | "typography";

export interface DesignElementTemplate {
  id: string;
  category: ElementCategoryId;
  label: string;
  keywords: string[];
  elementKind: "shape" | "line" | "textbox" | "heading" | "component" | "frame" | "vector" | "image";
  width: number;
  height: number;
  shapeProps?: VisualShapePropsDto;
  styleProps?: VisualElementStylePropsDto;
  html?: string;
  thumbnail?: string;
  parts?: Array<{ x: number; y: number; width: number; height: number; kind: "textbox" | "vector" | "image"; html: string; styleProps?: VisualElementStylePropsDto }>;
}

export interface TextPresetItem {
  id: string;
  label: string;
  previewText: string;
  elementKind: "heading" | "textbox";
  width: number;
  height: number;
  html: string;
  styleProps?: VisualElementStylePropsDto;
}

export interface GraphicVectorItem {
  id: string;
  category: "business" | "arrows" | "communication" | "technology" | "decorative";
  label: string;
  keywords: string[];
  svgInner: string;
  defaultColor: string;
  viewBox?: string;
  provenance?: { sourceId: string; author: string; license: string; licenseUrl: string };
}

export const TEXT_PRESETS: TextPresetItem[] = [
  {
    id: "txt_title",
    label: "Document Title",
    previewText: "Add a bold title",
    elementKind: "heading",
    width: 420,
    height: 54,
    html: '<h1 style="margin:0;font-size:28px;line-height:1.15;font-weight:700;">Document Title</h1>',
  },
  {
    id: "txt_subtitle",
    label: "Subtitle",
    previewText: "Add a concise subtitle",
    elementKind: "heading",
    width: 380,
    height: 36,
    html: '<h2 style="margin:0;font-size:18px;line-height:1.25;font-weight:600;color:#475569;">Project Subtitle or Summary</h2>',
  },
  {
    id: "txt_heading",
    label: "Section Heading",
    previewText: "Section Heading",
    elementKind: "heading",
    width: 340,
    height: 32,
    html: '<h3 style="margin:0;font-size:15px;line-height:1.3;font-weight:700;">Section Heading</h3>',
  },
  {
    id: "txt_body",
    label: "Body Paragraph",
    previewText: "Add a clean body paragraph",
    elementKind: "textbox",
    width: 360,
    height: 76,
    html: '<p style="margin:0;font-size:11.5px;line-height:1.55;">Write structured, client-ready body copy here. Double-click to edit text directly on the page.</p>',
  },
  {
    id: "txt_caption",
    label: "Caption / Eyebrow",
    previewText: "LABEL · CAPTION",
    elementKind: "textbox",
    width: 240,
    height: 24,
    html: '<p style="margin:0;font-size:9.5px;letter-spacing:0.08em;text-transform:uppercase;color:#64748B;font-weight:600;">Section Eyebrow · Context</p>',
  },
  {
    id: "txt_quote",
    label: "Pull Quote",
    previewText: "“Client quotation or key insight”",
    elementKind: "textbox",
    width: 380,
    height: 68,
    html: '<blockquote style="margin:0;padding-left:12px;border-left:3px solid #FE695A;font-style:italic;font-size:13px;line-height:1.45;">“Key client insight or verified requirement quotation.”</blockquote>',
  },
];

export const DESIGN_ELEMENTS: DesignElementTemplate[] = [
  ...NATIVE_ELEMENTS,
  // Shapes
  {
    id: "shp_rect",
    category: "shapes",
    label: "Rectangle",
    keywords: ["box", "square", "rectangle", "panel"],
    elementKind: "shape",
    width: 140,
    height: 90,
    shapeProps: { kind: "rect", fillColor: "#E2E8F0", strokeColor: "#1E293B", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_rounded",
    category: "shapes",
    label: "Rounded Box",
    keywords: ["rounded", "card", "pill", "rectangle"],
    elementKind: "shape",
    width: 150,
    height: 90,
    shapeProps: { kind: "rounded-rect", fillColor: "#FFF1EE", strokeColor: "#FE695A", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_circle",
    category: "shapes",
    label: "Circle",
    keywords: ["circle", "dot", "badge", "round"],
    elementKind: "shape",
    width: 90,
    height: 90,
    shapeProps: { kind: "circle", fillColor: "#FE695A", strokeColor: "#FE695A", strokeWidth: 0, opacity: 1 },
  },
  {
    id: "shp_ellipse",
    category: "shapes",
    label: "Ellipse",
    keywords: ["oval", "ellipse"],
    elementKind: "shape",
    width: 140,
    height: 80,
    shapeProps: { kind: "ellipse", fillColor: "#EFF6FF", strokeColor: "#2563EB", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_triangle",
    category: "shapes",
    label: "Triangle",
    keywords: ["triangle", "pyramid", "delta"],
    elementKind: "shape",
    width: 100,
    height: 90,
    shapeProps: { kind: "triangle", fillColor: "#FEF3C7", strokeColor: "#D97706", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_diamond",
    category: "shapes",
    label: "Diamond",
    keywords: ["diamond", "rhombus", "decision"],
    elementKind: "shape",
    width: 100,
    height: 100,
    shapeProps: { kind: "diamond", fillColor: "#ECFDF5", strokeColor: "#059669", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_hexagon",
    category: "shapes",
    label: "Hexagon",
    keywords: ["hexagon", "polygon"],
    elementKind: "shape",
    width: 110,
    height: 96,
    shapeProps: { kind: "hexagon", fillColor: "#F1F5F9", strokeColor: "#334155", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "shp_semi",
    category: "shapes",
    label: "Semicircle",
    keywords: ["semicircle", "arc", "half"],
    elementKind: "shape",
    width: 120,
    height: 64,
    shapeProps: { kind: "semicircle", fillColor: "#161E24", strokeColor: "#161E24", strokeWidth: 0, opacity: 1 },
  },

  // Lines & Dividers
  {
    id: "ln_solid",
    category: "lines",
    label: "Solid Line",
    keywords: ["line", "divider", "rule"],
    elementKind: "line",
    width: 280,
    height: 12,
    shapeProps: { kind: "h-line", strokeColor: "#1E293B", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "ln_dashed",
    category: "lines",
    label: "Dashed Line",
    keywords: ["dashed", "separator", "line"],
    elementKind: "line",
    width: 280,
    height: 12,
    shapeProps: { kind: "dashed-line", strokeColor: "#64748B", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "ln_dotted",
    category: "lines",
    label: "Dotted Line",
    keywords: ["dotted", "separator", "line"],
    elementKind: "line",
    width: 280,
    height: 12,
    shapeProps: { kind: "dotted-line", strokeColor: "#64748B", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "ln_double",
    category: "lines",
    label: "Double Rule",
    keywords: ["double", "editorial", "divider"],
    elementKind: "line",
    width: 280,
    height: 14,
    shapeProps: { kind: "double-line", strokeColor: "#1E293B", strokeWidth: 1.5, opacity: 1 },
  },
  {
    id: "ln_arrow",
    category: "lines",
    label: "Arrow",
    keywords: ["arrow", "direction", "flow"],
    elementKind: "line",
    width: 180,
    height: 18,
    shapeProps: { kind: "arrow", strokeColor: "#FE695A", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "ln_vert",
    category: "lines",
    label: "Vertical Rule",
    keywords: ["vertical", "column", "divider"],
    elementKind: "line",
    width: 12,
    height: 180,
    shapeProps: { kind: "v-line", strokeColor: "#CBD5E1", strokeWidth: 2, opacity: 1 },
  },

  // Design Accents
  {
    id: "acc_band",
    category: "accents",
    label: "Header Color Band",
    keywords: ["band", "banner", "header", "strip"],
    elementKind: "shape",
    width: 495,
    height: 28,
    shapeProps: { kind: "rect", fillColor: "#161E24", strokeColor: "transparent", strokeWidth: 0, opacity: 1 },
  },
  {
    id: "acc_sidebar",
    category: "accents",
    label: "Vertical Accent Strip",
    keywords: ["sidebar", "strip", "accent"],
    elementKind: "shape",
    width: 12,
    height: 240,
    shapeProps: { kind: "rect", fillColor: "#FE695A", strokeColor: "transparent", strokeWidth: 0, opacity: 1 },
  },
  {
    id: "acc_panel",
    category: "accents",
    label: "Soft Background Panel",
    keywords: ["panel", "backdrop", "container"],
    elementKind: "textbox",
    width: 320,
    height: 110,
    styleProps: {
      backgroundColor: "#F8FAFC",
      borderColor: "#E2E8F0",
      borderWidth: 1,
      borderRadius: 6,
      padding: 14,
    },
    html: '<p style="margin:0;font-size:11px;color:#334155;">Panel content — double-click to edit.</p>',
  },

  // Professional Components
  {
    id: "cmp_sec_header",
    category: "components",
    label: "Section Header",
    keywords: ["section", "header", "title"],
    elementKind: "component",
    width: 440,
    height: 54,
    html: '<div style="border-bottom:2px solid #161E24;padding-bottom:6px;"><div style="font-size:9px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FE695A;">Section Overview</div><div style="font-size:18px;font-weight:700;color:#161E24;">Key Deliverable Scope</div></div>',
  },
  {
    id: "cmp_callout",
    category: "components",
    label: "Editorial Callout",
    keywords: ["callout", "note", "highlight", "info"],
    elementKind: "component",
    width: 420,
    height: 78,
    styleProps: {
      backgroundColor: "#FFFDF7",
      borderColor: "#E5E7EB",
      borderWidth: 1,
      padding: 12,
    },
    html: '<div style="border-left:3px solid #FE695A;padding-left:10px;"><div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#161E24;">Executive Note</div><div style="font-size:11px;line-height:1.45;color:#334155;margin-top:3px;">Highlight critical client assumptions, milestones, or scope boundaries cleanly.</div></div>',
  },
  {
    id: "cmp_stat",
    category: "components",
    label: "Metric Block",
    keywords: ["stat", "kpi", "metric", "number"],
    elementKind: "component",
    width: 210,
    height: 72,
    styleProps: {
      backgroundColor: "#FFFFFF",
      borderColor: "#E2E8F0",
      borderWidth: 1,
      borderRadius: 4,
      padding: 10,
    },
    html: '<div><div style="font-size:22px;font-weight:700;color:#FE695A;line-height:1.1;">99.5%</div><div style="font-size:10px;font-weight:600;color:#475569;margin-top:4px;">Target Checkout SLA</div></div>',
  },
  {
    id: "cmp_steps",
    category: "components",
    label: "Numbered Steps",
    keywords: ["steps", "process", "timeline", "phases"],
    elementKind: "component",
    width: 440,
    height: 96,
    html: '<div style="display:flex;gap:14px;"><div style="flex:1;border-top:2px solid #161E24;padding-top:6px;"><div style="font-size:10px;font-weight:700;color:#FE695A;">01</div><div style="font-size:11.5px;font-weight:700;color:#161E24;">Discovery</div><div style="font-size:10px;color:#475569;">Audit & scope lock</div></div><div style="flex:1;border-top:2px solid #161E24;padding-top:6px;"><div style="font-size:10px;font-weight:700;color:#FE695A;">02</div><div style="font-size:11.5px;font-weight:700;color:#161E24;">Build</div><div style="font-size:10px;color:#475569;">Core implementation</div></div><div style="flex:1;border-top:2px solid #161E24;padding-top:6px;"><div style="font-size:10px;font-weight:700;color:#FE695A;">03</div><div style="font-size:11.5px;font-weight:700;color:#161E24;">Launch</div><div style="font-size:10px;color:#475569;">QA & rollout</div></div></div>',
  },
  {
    id: "cmp_compare",
    category: "components",
    label: "Comparison Columns",
    keywords: ["comparison", "columns", "table", "two-column"],
    elementKind: "component",
    width: 440,
    height: 96,
    html: '<div style="display:flex;gap:16px;"><div style="flex:1;padding:8px;border:1px solid #E2E8F0;"><div style="font-size:11px;font-weight:700;color:#161E24;margin-bottom:4px;">In Scope</div><div style="font-size:10.5px;color:#334155;">Storefront UI, inventory sync, and analytics events.</div></div><div style="flex:1;padding:8px;border:1px solid #E2E8F0;"><div style="font-size:11px;font-weight:700;color:#161E24;margin-bottom:4px;">Out of Scope</div><div style="font-size:10.5px;color:#334155;">Legacy ERP hardware replacement.</div></div></div>',
  },

  // Frames
  {
    id: "frm_rect",
    category: "frames",
    label: "Rectangular Frame",
    keywords: ["frame", "border", "box"],
    elementKind: "frame",
    width: 220,
    height: 150,
    shapeProps: { kind: "rect", fillColor: "transparent", strokeColor: "#161E24", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "frm_round",
    category: "frames",
    label: "Rounded Frame",
    keywords: ["frame", "rounded", "card"],
    elementKind: "frame",
    width: 220,
    height: 150,
    shapeProps: { kind: "rounded-rect", fillColor: "transparent", strokeColor: "#FE695A", strokeWidth: 2, opacity: 1 },
  },
  {
    id: "frm_circle",
    category: "frames",
    label: "Circular Frame",
    keywords: ["frame", "circle", "avatar"],
    elementKind: "frame",
    width: 120,
    height: 120,
    shapeProps: { kind: "circle", fillColor: "transparent", strokeColor: "#161E24", strokeWidth: 2, opacity: 1 },
  },
];

// Clean geometric & business vector icons (MIT/ISC-inspired minimal primitives, zero external network URLs)
export const GRAPHIC_VECTORS: GraphicVectorItem[] = [
  {
    id: "gfx_calendar",
    category: "business",
    label: "Planning calendar",
    keywords: ["calendar", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M4 6h16v14H4zM4 10h16M8 3v5m8-5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_flag",
    category: "business",
    label: "Milestone flag",
    keywords: ["flag", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M5 21V3m0 1h14l-3 4 3 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_shield",
    category: "business",
    label: "Risk shield",
    keywords: ["shield", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M12 22c5-2 8-6 8-11V5l-8-3-8 3v6c0 5 3 9 8 11z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_handoff",
    category: "business",
    label: "Handoff",
    keywords: ["handoff", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M3 8h17m-5-5 5 5-5 5M21 16H4m5-5-5 5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_document",
    category: "business",
    label: "Evidence document",
    keywords: ["document", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M5 3h10l4 4v14H5zM8 12h8m-8 4h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_chart",
    category: "business",
    label: "Progress chart",
    keywords: ["chart", "proposal"],
    defaultColor: "#161E24",
    svgInner: '<path d="M4 4v16h16M7 15l4-4 4 2 5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_check_badge",
    category: "business",
    label: "Verified Check",
    keywords: ["check", "verified", "approved", "done"],
    defaultColor: "#15803D",
    svgInner: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12l3 3 5-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_briefcase",
    category: "business",
    label: "Project Briefcase",
    keywords: ["business", "project", "work"],
    defaultColor: "#161E24",
    svgInner: '<rect x="3" y="7" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" fill="none" stroke="currentColor" stroke-width="2"/>',
  },
  {
    id: "gfx_target",
    category: "business",
    label: "Milestone Target",
    keywords: ["target", "goal", "milestone"],
    defaultColor: "#FE695A",
    svgInner: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  },
  {
    id: "gfx_arrow_right",
    category: "arrows",
    label: "Forward Arrow",
    keywords: ["arrow", "next", "flow"],
    defaultColor: "#161E24",
    svgInner: '<path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_trend_up",
    category: "arrows",
    label: "Growth Trend",
    keywords: ["trend", "growth", "chart", "up"],
    defaultColor: "#0B66FF",
    svgInner: '<path d="M3 17l6-6 4 4 8-8M16 7h5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_chat",
    category: "communication",
    label: "Client Feedback",
    keywords: ["message", "comment", "feedback", "clarification"],
    defaultColor: "#0B66FF",
    svgInner: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_layers",
    category: "technology",
    label: "System Architecture",
    keywords: ["architecture", "stack", "layers", "tech"],
    defaultColor: "#161E24",
    svgInner: '<polygon points="12 2 2 7 12 12 22 7 12 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><polyline points="2 12 12 17 22 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><polyline points="2 17 12 22 22 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_shield",
    category: "technology",
    label: "Security & Compliance",
    keywords: ["security", "shield", "compliance"],
    defaultColor: "#161E24",
    svgInner: '<path d="M12 2l8 4v6c0 5-3.5 9.5-8 10-4.5-.5-8-5-8-10V6l8-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  },
  {
    id: "gfx_spark_grid",
    category: "decorative",
    label: "Geometric Accent",
    keywords: ["accent", "decorative", "dots", "grid"],
    defaultColor: "#FE695A",
    svgInner: '<circle cx="5" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="19" cy="5" r="2" fill="currentColor"/><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/>',
  },
];
