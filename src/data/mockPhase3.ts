import type { ReqState } from "./mockProjects";

export type DocumentKind = "Native BriefReady Document" | "Imported PDF";
export type EditorKind = "Native Document Studio" | "Advanced PDF Editor";

export interface SharedDocumentMeta {
  documentId: string;
  projectId: string;
  projectName: string;
  title: string;
  documentType: DocumentKind;
  editorType: EditorKind;
  currentVersion: string;
  lastModified: string;
  status: string;
}

export const NATIVE_PROPOSAL_DOC: SharedDocumentMeta = {
  documentId: "DOC-PROP-01",
  projectId: "bakery-website",
  projectName: "Bakery Website",
  title: "Bakery Website — Project Proposal",
  documentType: "Native BriefReady Document",
  editorType: "Native Document Studio",
  currentVersion: "v1.3",
  lastModified: "13 Nov 2026 (Prototype)",
  status: "Draft · Evidence-Aware",
};

export const IMPORTED_PDF_DOC: SharedDocumentMeta = {
  documentId: "PDF-REQ-01",
  projectId: "bakery-website",
  projectName: "Bakery Website",
  title: "Client Requirements.pdf",
  documentType: "Imported PDF",
  editorType: "Advanced PDF Editor",
  currentVersion: "v1.3",
  lastModified: "13 Nov 2026 (Prototype)",
  status: "Imported Sample PDF",
};

export interface NativeDocSection {
  id: string;
  label: string;
  heading: string;
  body: string;
  bullets?: string[];
  evidenceRef?: {
    reqId: string;
    label: string;
    state: ReqState;
    sourceId: string;
  };
}

export const INITIAL_PROPOSAL_SECTIONS: NativeDocSection[] = [
  {
    id: "cover",
    label: "Cover Page",
    heading: "Bakery Website — Project Proposal",
    body: "Prepared for Riya's Artisan Bakehouse from verified client source SRC-001. Unresolved items are explicitly marked \"To be confirmed\" rather than assumed.",
  },
  {
    id: "overview",
    label: "Project Overview",
    heading: "1. Project Overview",
    body: "This proposal outlines the initial web scope for Riya's Artisan Bakehouse based on the client's original WhatsApp request (SRC-001). Two core functional pages are confirmed, while six scope, timeline, and operational items remain to be confirmed.",
  },
  {
    id: "confirmed-scope",
    label: "Confirmed Scope",
    heading: "2. Confirmed Scope",
    body: "Only requirements directly backed by SRC-001 are included as confirmed scope below:",
    bullets: [
      "Customer Login Page — Confirmed (REQ-01, SRC-001: \"a login page for customers\").",
      "Online Ordering Page — Confirmed (REQ-02, SRC-001: \"an online ordering page\").",
    ],
    evidenceRef: {
      reqId: "REQ-01 / REQ-02",
      label: "Customer login page & Online ordering page — Confirmed",
      state: "confirmed",
      sourceId: "SRC-001",
    },
  },
  {
    id: "deliverables",
    label: "Deliverables",
    heading: "3. Deliverables",
    body: "Initial deliverables cover the confirmed customer login view and online ordering flow. Total page count (3 vs. 5 pages, REQ-08) is To be confirmed prior to final sign-off.",
    bullets: [
      "Responsive Customer Login interface (Confirmed — REQ-01).",
      "Online Ordering flow & UI (Confirmed — REQ-02).",
      "Remaining marketing/menu pages (3 vs. 5 total) — To be confirmed (REQ-08).",
    ],
  },
  {
    id: "timeline",
    label: "Timeline",
    heading: "4. Timeline",
    body: "Target launch is noted as \"quickly\" and \"before the festival\" in SRC-001 (REQ-04). Exact festival name, milestone dates, and content handoff schedule are To be confirmed.",
    evidenceRef: {
      reqId: "REQ-04",
      label: "Festival launch date — To be confirmed",
      state: "unclear",
      sourceId: "SRC-001",
    },
  },
  {
    id: "constraints",
    label: "Constraints",
    heading: "5. Constraints",
    body: "Brand visual direction (\"modern website\", REQ-03) and content ownership (\"Content will be sorted later\", REQ-05) are To be confirmed before visual lock.",
  },
  {
    id: "acceptance",
    label: "Acceptance Criteria",
    heading: "6. Acceptance Criteria",
    body: "Checkout payment gateway selection (REQ-06) and product catalogue / delivery & pickup rules (REQ-07) are Missing from SRC-001 and marked To be confirmed.",
    evidenceRef: {
      reqId: "REQ-06 / REQ-07",
      label: "Payment & delivery rules — To be confirmed",
      state: "missing",
      sourceId: "No Source",
    },
  },
  {
    id: "assumptions",
    label: "Assumptions",
    heading: "7. Assumptions",
    body: "BriefReady does not invent missing requirements. Domain, hosting, SKU count, and final copy ownership remain To be confirmed with the client in Clarification Centre.",
  },
];

export type TemplateCategory =
  | "All Templates"
  | "Project Proposals"
  | "Project Briefs"
  | "Requirement Documents"
  | "Scope of Work"
  | "Design Documents"
  | "Business Documents"
  | "Reports";

export interface DocumentTemplate {
  id: string;
  name: string;
  category: Exclude<TemplateCategory, "All Templates">;
  description: string;
  pagesLabel: string;
  recentRank: number;
  accentBg: string;
  outline: string[];
}

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: "tpl-project-proposal",
    name: "Project Proposal",
    category: "Project Proposals",
    description:
      "Evidence-backed client proposal separating confirmed scope from open uncertainties.",
    pagesLabel: "4 Pages · Structured",
    recentRank: 1,
    accentBg: "bg-haldi/35",
    outline: [
      "Cover Page",
      "Project Overview",
      "Confirmed Scope",
      "Deliverables",
      "Timeline & Constraints",
      "Acceptance Criteria",
    ],
  },
  {
    id: "tpl-software-brief",
    name: "Software Development Brief",
    category: "Project Briefs",
    description:
      "Technical brief covering user flows, integrations, non-functional needs, and open gaps.",
    pagesLabel: "5 Pages · Technical",
    recentRank: 2,
    accentBg: "bg-[#DDF0FA]",
    outline: [
      "System Summary",
      "Confirmed Functional Scope",
      "API & Auth Constraints",
      "Missing Technical Specs",
      "Milestone Plan",
    ],
  },
  {
    id: "tpl-website-brief",
    name: "Website Project Brief",
    category: "Project Briefs",
    description:
      "Built for marketing sites, bakeries, portfolios, and D2C storefronts with content checklists.",
    pagesLabel: "3 Pages · Web Scope",
    recentRank: 3,
    accentBg: "bg-[#D7F7E3]",
    outline: [
      "Site Goals",
      "Confirmed Pages",
      "Page Count Reconciliation",
      "Content & Asset Ownership",
      "Launch Checklist",
    ],
  },
  {
    id: "tpl-scope-of-work",
    name: "Scope of Work",
    category: "Scope of Work",
    description:
      "Clear deliverable boundaries, out-of-scope guardrails, and client sign-off criteria.",
    pagesLabel: "4 Pages · Contract-Ready",
    recentRank: 4,
    accentBg: "bg-[#FFD9C2]",
    outline: [
      "Included Deliverables",
      "Explicit Exclusions",
      "Client Responsibilities",
      "Revision & Sign-off Rules",
    ],
  },
  {
    id: "tpl-client-req-doc",
    name: "Client Requirements Document",
    category: "Requirement Documents",
    description:
      "Traceable matrix mapping every extracted requirement to raw client source quotes.",
    pagesLabel: "6 Pages · Traceable",
    recentRank: 5,
    accentBg: "bg-cream-2",
    outline: [
      "Source Inventory",
      "Confirmed Requirements",
      "Unclear & Conflicting Log",
      "Missing Information Register",
    ],
  },
  {
    id: "tpl-design-proposal",
    name: "Design Project Proposal",
    category: "Design Documents",
    description:
      "Visual direction, brand system deliverables, and creative review milestones.",
    pagesLabel: "4 Pages · Creative",
    recentRank: 6,
    accentBg: "bg-rani/25",
    outline: [
      "Creative Objectives",
      "Visual References",
      "Deliverable Formats",
      "Feedback Rounds",
    ],
  },
  {
    id: "tpl-business-proposal",
    name: "Business Proposal",
    category: "Business Documents",
    description:
      "Executive-ready commercial overview with scope options, timeline, and next steps.",
    pagesLabel: "5 Pages · Commercial",
    recentRank: 7,
    accentBg: "bg-haldi/25",
    outline: [
      "Executive Summary",
      "Problem & Opportunity",
      "Proposed Solution",
      "Next Steps",
    ],
  },
  {
    id: "tpl-handover-doc",
    name: "Project Handover Document",
    category: "Reports",
    description:
      "Post-launch summary documenting final assets, credentials checklist, and support notes.",
    pagesLabel: "3 Pages · Handover",
    recentRank: 8,
    accentBg: "bg-[#D7F7E3]/70",
    outline: [
      "Delivered Scope Summary",
      "Asset & Domain Checklist",
      "Maintenance Notes",
      "Sign-off Record",
    ],
  },
];

export interface PdfPageMock {
  pageNumber: number;
  title: string;
  bodyLines: string[];
  highlightNote: string;
}

export const SAMPLE_PDF_PAGES: PdfPageMock[] = [
  {
    pageNumber: 1,
    title: "Client Requirements.pdf — Page 1 of 3",
    bodyLines: [
      "Client: Riya's Artisan Bakehouse (Sample Imported PDF)",
      "Request Summary: Modern bakery website with customer login and online ordering ahead of the upcoming festival.",
      "Note: Page count mentions both 5 pages and 3 pages in the initial message.",
      "Content status: Copy and product photography to be provided later.",
    ],
    highlightNote: "Highlighted phrase: \"login page for customers\" & \"online ordering page\"",
  },
  {
    pageNumber: 2,
    title: "Client Requirements.pdf — Page 2 of 3",
    bodyLines: [
      "Functional Expectations (Illustrative PDF Extract):",
      "• Customer account login for repeat bakery orders.",
      "• Online ordering interface for seasonal festival boxes.",
      "• Payment gateway & local delivery radius: Not specified in client PDF.",
    ],
    highlightNote: "Sticky Note: Confirm UPI / Card gateway before Sprint 1",
  },
  {
    pageNumber: 3,
    title: "Client Requirements.pdf — Page 3 of 3",
    bodyLines: [
      "Launch & Asset Dependencies:",
      "• Target launch: Before the festival (exact date pending).",
      "• Domain & hosting ownership: To be confirmed.",
      "• Visual references: 2–3 sample bakery websites requested.",
    ],
    highlightNote: "Comment (Alex Morgan): Awaiting client festival date confirmation",
  },
];

export interface PdfAnnotationItem {
  id: string;
  type: "Highlight" | "Sticky Note" | "Comment";
  page: number;
  excerpt: string;
  author: string;
}

export const SAMPLE_PDF_ANNOTATIONS: PdfAnnotationItem[] = [
  {
    id: "ANN-1",
    type: "Highlight",
    page: 1,
    excerpt: "Customer login page and online ordering page confirmed in request.",
    author: "Alex Morgan (Illustrative)",
  },
  {
    id: "ANN-2",
    type: "Sticky Note",
    page: 2,
    excerpt: "Ask Riya whether UPI / Razorpay or Pay-on-Pickup is needed.",
    author: "Jamie Lee (Illustrative)",
  },
  {
    id: "ANN-3",
    type: "Comment",
    page: 3,
    excerpt: "Need exact festival date before locking delivery schedule.",
    author: "Taylor Reed (Illustrative)",
  },
];

export interface DocumentVersionRecord {
  version: string;
  actionType: "Created" | "Edited" | "Restored";
  summary: string;
  author: string;
  date: string;
  isCurrent?: boolean;
  changedSections: string[];
  previewExcerpt: string;
}

export const SAMPLE_VERSION_HISTORY: DocumentVersionRecord[] = [
  {
    version: "1.3",
    actionType: "Edited",
    summary: "Document formatting revised.",
    author: "Alex Morgan",
    date: "13 November 2026",
    isCurrent: true,
    changedSections: ["Cover Page", "Confirmed Scope", "Acceptance Criteria"],
    previewExcerpt:
      "Refined section spacing and clearly tagged REQ-06 / REQ-07 as \"To be confirmed\".",
  },
  {
    version: "1.2",
    actionType: "Edited",
    summary: "Clarification notes updated.",
    author: "Jamie Lee",
    date: "12 November 2026",
    changedSections: ["Timeline", "Deliverables"],
    previewExcerpt:
      "Added explicit note flagging the 3-page vs. 5-page conflict (REQ-08) and festival launch uncertainty.",
  },
  {
    version: "1.1",
    actionType: "Edited",
    summary: "Confirmed scope updated.",
    author: "Alex Morgan",
    date: "11 November 2026",
    changedSections: ["Confirmed Scope"],
    previewExcerpt:
      "Linked REQ-01 (Customer Login Page) and REQ-02 (Online Ordering Page) directly to SRC-001.",
  },
  {
    version: "1.0",
    actionType: "Created",
    summary: "Initial draft.",
    author: "Alex Morgan",
    date: "10 November 2026",
    changedSections: ["Cover Page", "Project Overview"],
    previewExcerpt:
      "Initial proposal structure created from the Bakery Website project workspace.",
  },
];

export type WorkspaceRole = "OWNER" | "EDITOR" | "REVIEWER" | "VIEWER";

export const ROLE_DESCRIPTIONS: Record<WorkspaceRole, string> = {
  OWNER: "Full workspace control.",
  EDITOR: "Can edit assigned project documents.",
  REVIEWER: "Can review documents and provide feedback.",
  VIEWER: "Can view shared project content.",
};

export interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  projectAccess: string[];
  joinedDate: string;
  status: "Active" | "Inactive";
}

export const SAMPLE_MEMBERS: WorkspaceMember[] = [
  {
    id: "MEM-1",
    name: "Alex Morgan",
    email: "alex.morgan@studio.example",
    role: "OWNER",
    projectAccess: [
      "Bakery Website",
      "Portfolio Website",
      "Mobile Application",
      "Brand Identity Project",
    ],
    joinedDate: "10 Nov 2026",
    status: "Active",
  },
  {
    id: "MEM-2",
    name: "Jamie Lee",
    email: "jamie.lee@studio.example",
    role: "EDITOR",
    projectAccess: ["Bakery Website", "Portfolio Website", "Mobile Application"],
    joinedDate: "11 Nov 2026",
    status: "Active",
  },
  {
    id: "MEM-3",
    name: "Taylor Reed",
    email: "taylor.reed@client.example",
    role: "REVIEWER",
    projectAccess: ["Bakery Website", "Brand Identity Project"],
    joinedDate: "12 Nov 2026",
    status: "Active",
  },
  {
    id: "MEM-4",
    name: "Casey Brown",
    email: "casey.brown@partner.example",
    role: "VIEWER",
    projectAccess: ["Bakery Website"],
    joinedDate: "13 Nov 2026",
    status: "Active",
  },
];

export interface PendingInvitation {
  id: string;
  email: string;
  role: WorkspaceRole;
  projectAccess: string;
  invitedDate: string;
  status: "Pending";
}

export const INITIAL_PENDING_INVITATIONS: PendingInvitation[] = [
  {
    id: "INV-1",
    email: "riya.sharma@bakehouse.example",
    role: "REVIEWER",
    projectAccess: "Bakery Website",
    invitedDate: "13 Nov 2026",
    status: "Pending",
  },
  {
    id: "INV-2",
    email: "dev.kapoor@freelance.example",
    role: "EDITOR",
    projectAccess: "Mobile Application",
    invitedDate: "14 Nov 2026",
    status: "Pending",
  },
];
