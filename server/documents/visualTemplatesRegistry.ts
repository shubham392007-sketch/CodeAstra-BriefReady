  import type { FontSelection } from "./fontCatalogTypes.js";
export type VisualDesignCategory =
  | "Professional Collection"
  | "Legacy Designs"
  | "Executive & Luxury"
  | "Corporate & Consulting"
  | "Creative & Agency"
  | "Modern & Geometric"
  | "Technology & Innovation"
  | "Editorial & Minimalist"
  | "Basic & Classic";

export interface TemplateProvenance {
  sourceName: string;
  author: string | null;
  sourceUrl: string;
  repositoryUrl: string | null;
  upstreamRevision: string | null;
  license: string;
  licenseFilePath: string;
  attributionText?: string;
}

export interface DesignCustomizationValues {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  headingColor: string;
  bodyTextColor: string;
  backgroundColor: string;
  tableHeaderColor: string;
  tableBorderColor: string;
  headingFont: string;
  headingFontSelection?: FontSelection;
  bodyFontSelection?: FontSelection;
  bodyFont: string;
  bodySizePt: number;
  headingScale: number;
  lineHeight: number;
  paragraphSpacingPt: number;
  pageSize: "A4" | "Letter";
  orientation: "portrait" | "landscape";
  marginMm: number;
  showCover: boolean;
  showHeader: boolean;
  showFooter: boolean;
  showPageNumbers: boolean;
}

export interface TemplateCustomizationDefinition {
  key: keyof DesignCustomizationValues;
  label: string;
  group: "colors" | "typography" | "page";
  controlType: "color" | "font" | "range" | "select" | "boolean";
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ label: string; value: string }>;
}

export interface VisualDocumentTemplate {
  id: string;
  name: string;
  description: string;
  designCategory: VisualDesignCategory;
  featured: boolean;
  version: string;
  provenance: TemplateProvenance;
  defaultStyling: DesignCustomizationValues;
  customizableProperties: TemplateCustomizationDefinition[];
  supportedComponents: string[];
  previewAssets: {
    coverThumbnail: string;
    interiorThumbnails: string[];
    previewDocument: string;
  };
}

export const CURATED_LOCAL_FONTS = [
  { label: "Georgia (Editorial Serif)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Inter / System Sans", value: "Inter, 'Segoe UI', system-ui, sans-serif" },
  { label: "Palatino / Book Serif", value: "'Palatino Linotype', 'Book Antiqua', Palatino, serif" },
  { label: "Segoe UI / Clean Sans", value: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif" },
  { label: "Consolas / Mono", value: "'JetBrains Mono', Consolas, 'Courier New', monospace" },
];

const SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS: TemplateCustomizationDefinition[] = [
  {
    key: "headingFont",
    label: "Heading Font",
    group: "typography",
    controlType: "font",
    options: CURATED_LOCAL_FONTS,
  },
  {
    key: "bodyFont",
    label: "Body Font",
    group: "typography",
    controlType: "font",
    options: CURATED_LOCAL_FONTS,
  },
  {
    key: "bodySizePt",
    label: "Body Size (pt)",
    group: "typography",
    controlType: "range",
    min: 8.5,
    max: 12,
    step: 0.5,
  },
  {
    key: "headingScale",
    label: "Heading Scale",
    group: "typography",
    controlType: "range",
    min: 0.85,
    max: 1.25,
    step: 0.05,
  },
  {
    key: "lineHeight",
    label: "Line Spacing",
    group: "typography",
    controlType: "range",
    min: 1.25,
    max: 1.75,
    step: 0.05,
  },
  {
    key: "paragraphSpacingPt",
    label: "Paragraph Spacing (pt)",
    group: "typography",
    controlType: "range",
    min: 4,
    max: 14,
    step: 1,
  },
  {
    key: "pageSize",
    label: "Page Size",
    group: "page",
    controlType: "select",
    options: [
      { label: "A4 (210 × 297 mm)", value: "A4" },
      { label: "US Letter (8.5 × 11 in)", value: "Letter" },
    ],
  },
  {
    key: "orientation",
    label: "Orientation",
    group: "page",
    controlType: "select",
    options: [
      { label: "Portrait", value: "portrait" },
      { label: "Landscape", value: "landscape" },
    ],
  },
  {
    key: "marginMm",
    label: "Page Margins (mm)",
    group: "page",
    controlType: "range",
    min: 14,
    max: 28,
    step: 2,
  },
  { key: "showCover", label: "Show Cover Page", group: "page", controlType: "boolean" },
  { key: "showHeader", label: "Show Running Header", group: "page", controlType: "boolean" },
  { key: "showFooter", label: "Show Running Footer", group: "page", controlType: "boolean" },
  { key: "showPageNumbers", label: "Show Page Numbers", group: "page", controlType: "boolean" },
];

function colorControls(keys: Array<[keyof DesignCustomizationValues, string]>): TemplateCustomizationDefinition[] {
  return keys.map(([key, label]) => ({
    key,
    label,
    group: "colors",
    controlType: "color",
  }));
}

import {
  loadTemplatePacks,
  packToVisualDocumentTemplate,
} from "./templatePackLoader.js";

export const LEGACY_BASIC_TEMPLATES: VisualDocumentTemplate[] = [
  {
    id: "vdesign_01_executive_premium",
    name: "Executive Premium",
    description:
      "Layered deep-navy cover band, authoritative serif body typography, crisp sans metadata chrome, and structured executive tables adapted from Folio Report.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "1.0.0",
    provenance: {
      sourceName: "Folio — Report Theme",
      author: "Abhiraj Singh",
      sourceUrl: "https://github.com/abhirajsingh101/folio/tree/main/examples/quarterly-report",
      repositoryUrl: "https://github.com/abhirajsingh101/folio",
      upstreamRevision: "f8ad00c269a8999cb39f37bb83bfe2118a523543",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/folio-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#003F87",
      secondaryColor: "#002B6B",
      accentColor: "#eef3fa",
      headingColor: "#002B6B",
      bodyTextColor: "#14161a",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#002B6B",
      tableBorderColor: "#d6dce5",
      headingFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodyFont: "Georgia, 'Times New Roman', serif",
      bodySizePt: 10,
      headingScale: 1,
      lineHeight: 1.5,
      paragraphSpacingPt: 8,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 20,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Cover Band Primary"],
        ["secondaryColor", "Cover Deep Ground"],
        ["accentColor", "Callout Tint"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Table Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "cover_page",
      "table_of_contents",
      "executive_callout",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_01_executive_premium/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_01_executive_premium/page-2.jpg",
        "/visual-design-previews/vdesign_01_executive_premium/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_01_executive_premium/preview.pdf",
    },
  },
  {
    id: "vdesign_02_biz_report",
    name: "Executive Business Report",
    description:
      "Multi-chapter business report featuring an executive title cover, table of contents, drop-cap lead paragraphs, tinted info boxes, and themed tables adapted from Biz Report.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "0.2.0",
    provenance: {
      sourceName: "Biz Report (business-report)",
      author: "Gareth Webber",
      sourceUrl: "https://typst.app/universe/package/biz-report",
      repositoryUrl: "https://github.com/garethwebber/business-report",
      upstreamRevision: "3c31617775c2e5a98813fbbfe3096613eeb32423",
      license: "Apache-2.0",
      licenseFilePath: "server/documents/upstream-licenses/business-report-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#1B4965",
      secondaryColor: "#0D2C40",
      accentColor: "#EBF4F8",
      headingColor: "#1B4965",
      bodyTextColor: "#1F2933",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#1B4965",
      tableBorderColor: "#CBD5E1",
      headingFont: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      bodyFont: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
      bodySizePt: 10,
      headingScale: 1,
      lineHeight: 1.5,
      paragraphSpacingPt: 8,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 20,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Theme Colour"],
        ["secondaryColor", "Cover Accent Band"],
        ["accentColor", "Info Box Fill"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Table Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "cover_page",
      "table_of_contents",
      "dropcap_lead",
      "info_box",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_02_biz_report/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_02_biz_report/page-2.jpg",
        "/visual-design-previews/vdesign_02_biz_report/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_02_biz_report/preview.pdf",
    },
  },
  {
    id: "vdesign_03_creative_editorial",
    name: "Creative Editorial",
    description:
      "Magazine-grade typographic composition built on scale contrast, wide gutters, hairline rules, oxblood accents, and pull-quote treatments adapted from Folio Editorial.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "1.0.0",
    provenance: {
      sourceName: "Folio — Editorial Theme",
      author: "Abhiraj Singh",
      sourceUrl: "https://github.com/abhirajsingh101/folio/tree/main/examples/essay",
      repositoryUrl: "https://github.com/abhirajsingh101/folio",
      upstreamRevision: "f8ad00c269a8999cb39f37bb83bfe2118a523543",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/folio-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#6E1D2B",
      secondaryColor: "#4A121C",
      accentColor: "#f6eef0",
      headingColor: "#14161a",
      bodyTextColor: "#14161a",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#6E1D2B",
      tableBorderColor: "#d8d5d0",
      headingFont: "Georgia, 'Times New Roman', serif",
      bodyFont: "Georgia, 'Times New Roman', serif",
      bodySizePt: 10.5,
      headingScale: 1.1,
      lineHeight: 1.55,
      paragraphSpacingPt: 9,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 24,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Editorial Accent (Oxblood)"],
        ["headingColor", "Display Heading Ink"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Rule / Header"],
        ["tableBorderColor", "Hairline Rule"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "typographic_cover",
      "editorial_columns",
      "pull_quote",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_03_creative_editorial/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_03_creative_editorial/page-2.jpg",
        "/visual-design-previews/vdesign_03_creative_editorial/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_03_creative_editorial/preview.pdf",
    },
  },
  {
    id: "vdesign_04_corporate_proposal",
    name: "Corporate Proposal",
    description:
      "Clean client-facing proposal layout with cyan-teal highlight bars, slate typography, structured deliverable tables, and sign-off blocks adapted from DocRaptor Proposal.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "1.0.0",
    provenance: {
      sourceName: "DocRaptor — HTML-to-PDF Proposal Template",
      author: "Expected Behavior, LLC",
      sourceUrl: "https://github.com/DocRaptor/html-to-pdf-templates/tree/main/source/proposal",
      repositoryUrl: "https://github.com/DocRaptor/html-to-pdf-templates",
      upstreamRevision: "4537df82c2e7bc8ba3ae8a8340bfe0ece5f33bd9",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/docraptor-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#1FC2DE",
      secondaryColor: "#303E48",
      accentColor: "#EBF9FC",
      headingColor: "#303E48",
      bodyTextColor: "#303E48",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#303E48",
      tableBorderColor: "#CEC3BA",
      headingFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodyFont: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      bodySizePt: 10,
      headingScale: 1,
      lineHeight: 1.5,
      paragraphSpacingPt: 8,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 20,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Highlight Colour"],
        ["secondaryColor", "Slate Accent"],
        ["accentColor", "Panel Tint"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Row Separator"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "cover_page",
      "proposal_metadata_grid",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "approval_block",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_04_corporate_proposal/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_04_corporate_proposal/page-2.jpg",
        "/visual-design-previews/vdesign_04_corporate_proposal/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_04_corporate_proposal/preview.pdf",
    },
  },
  {
    id: "vdesign_05_creative_brochure",
    name: "Creative Agency Brochure",
    description:
      "Asymmetric agency brochure composition with translucent geometric overlays, two-column feature grids, and circular numbered section badges adapted from DocRaptor Brochure.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "1.0.0",
    provenance: {
      sourceName: "DocRaptor — HTML-to-PDF Brochure Template",
      author: "Expected Behavior, LLC",
      sourceUrl: "https://github.com/DocRaptor/html-to-pdf-templates/tree/main/source/brochure",
      repositoryUrl: "https://github.com/DocRaptor/html-to-pdf-templates",
      upstreamRevision: "4537df82c2e7bc8ba3ae8a8340bfe0ece5f33bd9",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/docraptor-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#1FC2DE",
      secondaryColor: "#1E293B",
      accentColor: "#F1FAFC",
      headingColor: "#1E293B",
      bodyTextColor: "#303E48",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#1FC2DE",
      tableBorderColor: "#CEC3BA",
      headingFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodyFont: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      bodySizePt: 9.5,
      headingScale: 1.05,
      lineHeight: 1.48,
      paragraphSpacingPt: 7,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 18,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Geometric Accent"],
        ["secondaryColor", "Dark Slate Ground"],
        ["accentColor", "Feature Card Tint"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Divider Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "geometric_cover",
      "two_column_features",
      "numbered_badges",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_05_creative_brochure/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_05_creative_brochure/page-2.jpg",
        "/visual-design-previews/vdesign_05_creative_brochure/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_05_creative_brochure/preview.pdf",
    },
  },
  {
    id: "vdesign_06_technical_pro",
    name: "Technical Professional",
    description:
      "Dense engineering memo with narrow gutters, deep teal signal accents, monospaced identifiers, document control table, and verification checklists adapted from Folio Technical.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "1.0.0",
    provenance: {
      sourceName: "Folio — Technical Theme",
      author: "Abhiraj Singh",
      sourceUrl: "https://github.com/abhirajsingh101/folio/tree/main/examples/architecture",
      repositoryUrl: "https://github.com/abhirajsingh101/folio",
      upstreamRevision: "f8ad00c269a8999cb39f37bb83bfe2118a523543",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/folio-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#0F5257",
      secondaryColor: "#08383B",
      accentColor: "#edf4f4",
      headingColor: "#08383B",
      bodyTextColor: "#16191c",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#08383B",
      tableBorderColor: "#d4d8db",
      headingFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodyFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodySizePt: 9,
      headingScale: 0.95,
      lineHeight: 1.45,
      paragraphSpacingPt: 6,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 16,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Signal Teal"],
        ["secondaryColor", "Deep Teal"],
        ["accentColor", "Callout Surface"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Hairline Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "spec_datasheet_cover",
      "document_control_table",
      "numbered_sections",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_06_technical_pro/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_06_technical_pro/page-2.jpg",
        "/visual-design-previews/vdesign_06_technical_pro/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_06_technical_pro/preview.pdf",
    },
  },
  {
    id: "vdesign_07_modern_whitepaper",
    name: "Modern Whitepaper",
    description:
      "Clean modern research report with bottom-anchored bold cover typography, numbered sections, crisp running title rules, and justified body copy adapted from TL Modern Report.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "0.1.0",
    provenance: {
      sourceName: "TL Modern Report (tl-modern-report)",
      author: "Iulian Rotaru / TactileLibrary",
      sourceUrl: "https://typst.app/universe/package/tl-modern-report",
      repositoryUrl: null,
      upstreamRevision: "0.1.0",
      license: "MIT",
      licenseFilePath: "server/documents/upstream-licenses/tl-modern-report-typst.toml",
    },
    defaultStyling: {
      primaryColor: "#1D4ED8",
      secondaryColor: "#0F172A",
      accentColor: "#EFF6FF",
      headingColor: "#0F172A",
      bodyTextColor: "#1E293B",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#1D4ED8",
      tableBorderColor: "#CBD5E1",
      headingFont: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      bodyFont: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      bodySizePt: 10.5,
      headingScale: 1.05,
      lineHeight: 1.5,
      paragraphSpacingPt: 8,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 22,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Whitepaper Accent"],
        ["secondaryColor", "Cover Ink"],
        ["accentColor", "Callout Fill"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Table Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "whitepaper_cover",
      "numbered_sections",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_07_modern_whitepaper/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_07_modern_whitepaper/page-2.jpg",
        "/visual-design-previews/vdesign_07_modern_whitepaper/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_07_modern_whitepaper/preview.pdf",
    },
  },
  {
    id: "vdesign_08_modern_minimalist",
    name: "Modern Minimalist",
    description:
      "Restrained long-form report layout with generous spacing, serif body paired with clean sans headings, subtle slate-blue links, and light callouts adapted from Kunskap.",
    designCategory: "Legacy Designs",
    featured: false,
    version: "0.1.0",
    provenance: {
      sourceName: "Kunskap",
      author: "Marcel Bollmann",
      sourceUrl: "https://typst.app/universe/package/kunskap",
      repositoryUrl: "https://github.com/mbollmann/typst-kunskap",
      upstreamRevision: "0.1.0",
      license: "MIT-0",
      licenseFilePath: "server/documents/upstream-licenses/kunskap-LICENSE.txt",
    },
    defaultStyling: {
      primaryColor: "#3282B8",
      secondaryColor: "#64748B",
      accentColor: "#F0F0F0",
      headingColor: "#111827",
      bodyTextColor: "#1F2937",
      backgroundColor: "#ffffff",
      tableHeaderColor: "#3282B8",
      tableBorderColor: "#E5E7EB",
      headingFont: "Inter, 'Segoe UI', system-ui, sans-serif",
      bodyFont: "Georgia, 'Times New Roman', serif",
      bodySizePt: 10,
      headingScale: 1,
      lineHeight: 1.6,
      paragraphSpacingPt: 10,
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 24,
      showCover: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
    customizableProperties: [
      ...colorControls([
        ["primaryColor", "Minimal Accent"],
        ["accentColor", "Subtle Block Surface"],
        ["headingColor", "Heading Colour"],
        ["bodyTextColor", "Body Text"],
        ["tableHeaderColor", "Table Header"],
        ["tableBorderColor", "Light Border"],
      ]),
      ...SHARED_TYPOGRAPHY_AND_PAGE_CONTROLS,
    ],
    supportedComponents: [
      "minimal_title_page",
      "airy_prose",
      "structured_table",
      "checklist",
      "evidence_quotes",
      "running_header_footer",
    ],
    previewAssets: {
      coverThumbnail: "/visual-design-previews/vdesign_08_modern_minimalist/page-1.jpg",
      interiorThumbnails: [
        "/visual-design-previews/vdesign_08_modern_minimalist/page-2.jpg",
        "/visual-design-previews/vdesign_08_modern_minimalist/page-3.jpg",
      ],
      previewDocument: "/api/visual-designs/vdesign_08_modern_minimalist/preview.pdf",
    },
  },
];

export function getAllVisualDesignTemplates(): VisualDocumentTemplate[] {
  const packs = loadTemplatePacks().map(packToVisualDocumentTemplate);
  return [...packs, ...LEGACY_BASIC_TEMPLATES];
}

export const VISUAL_DESIGN_TEMPLATES: VisualDocumentTemplate[] =
  getAllVisualDesignTemplates();

export function getVisualDesignById(id: string): VisualDocumentTemplate | undefined {
  return getAllVisualDesignTemplates().find((t) => t.id === id);
}
