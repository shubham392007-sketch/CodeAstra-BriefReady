export type ReqState = "confirmed" | "unclear" | "missing" | "conflicting";

export interface SourceSpan {
  id: string;
  text: string;
  reqId?: string;
  state?: ReqState;
}

export interface ProjectSource {
  id: string;
  label: string;
  channel: "WhatsApp" | "Email" | "PDF" | "Voice Note";
  receivedAt: string;
  sender: string;
  rawText: string;
  spans: SourceSpan[];
}

export interface ProjectRequirement {
  id: string;
  title: string;
  summary: string;
  state: ReqState;
  category: string;
  sourceId: string | null;
  sourceQuote: string | null;
  uncertaintyReason?: string;
  clarificationQuestion?: string;
  priority: "High" | "Medium" | "Low";
  freelancerNote: string;
}

export type ProjectStatusLabel =
  | "Needs Clarification"
  | "In Progress"
  | "Brief Draft"
  | "Brief Ready";

export interface OpenDecisionItem {
  id: string;
  topic: string;
  summary: string;
  state: ReqState;
  reqId: string;
  target: "clarifications" | "workspace";
}

export interface ActivityRecord {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  tag: string;
}

export interface BriefProject {
  id: string;
  name: string;
  shortDescription: string;
  clientName: string;
  industry: string;
  category: string;
  createdAt: string;
  updatedAt: string;
  modifiedOrder: number;
  statusLabel: ProjectStatusLabel;
  briefStatus: string;
  source: ProjectSource;
  requirements: ProjectRequirement[];
  executiveSummary: string;
  recommendedNextSteps: string[];
  openDecisions: OpenDecisionItem[];
  activityTimeline: ActivityRecord[];
}

export const BAKERY_RAW_MESSAGE =
  "Hi! I need a modern website for my bakery quickly. It should have a login page for customers and an online ordering page. Maybe 5 pages, no wait, probably just 3 pages. Content will be sorted later. Launch before the festival.";

export const BAKERY_PROJECT: BriefProject = {
  id: "bakery-website",
  name: "Bakery Website",
  shortDescription:
    "Customer login and online ordering website for an artisan bakery ahead of a festival launch.",
  clientName: "Riya's Artisan Bakehouse",
  industry: "Food & Retail",
  category: "Website Development",
  createdAt: "04 Dec 2026",
  updatedAt: "Today, 10:42 AM",
  modifiedOrder: 1,
  statusLabel: "Needs Clarification",
  briefStatus: "Draft v1 · Pending 6 Clarifications",
  source: {
    id: "SRC-001",
    label: "Initial Client WhatsApp Message",
    channel: "WhatsApp",
    receivedAt: "Today, 10:15 AM",
    sender: "Riya Sharma (Client)",
    rawText: BAKERY_RAW_MESSAGE,
    spans: [
      { id: "sp-1", text: "Hi! I need a " },
      {
        id: "sp-2",
        text: "modern website for my bakery",
        reqId: "REQ-03",
        state: "unclear",
      },
      { id: "sp-3", text: " " },
      {
        id: "sp-4",
        text: "quickly",
        reqId: "REQ-04",
        state: "unclear",
      },
      { id: "sp-5", text: ". It should have a " },
      {
        id: "sp-6",
        text: "login page for customers",
        reqId: "REQ-01",
        state: "confirmed",
      },
      { id: "sp-7", text: " and an " },
      {
        id: "sp-8",
        text: "online ordering page",
        reqId: "REQ-02",
        state: "confirmed",
      },
      { id: "sp-9", text: ". " },
      {
        id: "sp-10",
        text: "Maybe 5 pages, no wait, probably just 3 pages",
        reqId: "REQ-08",
        state: "conflicting",
      },
      { id: "sp-11", text: ". " },
      {
        id: "sp-12",
        text: "Content will be sorted later",
        reqId: "REQ-05",
        state: "unclear",
      },
      { id: "sp-13", text: ". " },
      {
        id: "sp-14",
        text: "Launch before the festival",
        reqId: "REQ-04",
        state: "unclear",
      },
      { id: "sp-15", text: "." },
    ],
  },
  requirements: [
    {
      id: "REQ-01",
      title: "Customer Login Page",
      summary:
        "Website must include a dedicated customer login page for returning bakery buyers.",
      state: "confirmed",
      category: "Authentication",
      sourceId: "SRC-001",
      sourceQuote: "It should have a login page for customers",
      priority: "High",
      freelancerNote:
        "Confirmed in SRC-001. Confirm whether social/OTP login or email-password is preferred during kickoff.",
    },
    {
      id: "REQ-02",
      title: "Online Ordering Page",
      summary:
        "Website must include an online ordering page where customers can browse and place bakery orders.",
      state: "confirmed",
      category: "Commerce",
      sourceId: "SRC-001",
      sourceQuote: "and an online ordering page",
      priority: "High",
      freelancerNote:
        "Confirmed core feature. Linked payment and catalog details remain missing (REQ-06, REQ-07).",
    },
    {
      id: "REQ-03",
      title: '"Modern Website" Visual & UX Scope',
      summary:
        'Client requested a "modern website" without specifying aesthetic references, brand colours, or mobile/desktop priorities.',
      state: "unclear",
      category: "Design Direction",
      sourceId: "SRC-001",
      sourceQuote: "I need a modern website for my bakery",
      uncertaintyReason:
        '"Modern" is subjective and gives no concrete layout, photography, or brand system criteria.',
      clarificationQuestion:
        "Could you share 2–3 bakery or food websites whose look and feel you like, along with any existing logo or brand colours?",
      priority: "Medium",
      freelancerNote:
        "Ask for 2 reference links before quoting custom visual design hours.",
    },
    {
      id: "REQ-04",
      title: "Target Launch Date & Festival Deadline",
      summary:
        'Client wants delivery "quickly" and "before the festival" without naming the specific festival or exact go-live date.',
      state: "unclear",
      category: "Timeline",
      sourceId: "SRC-001",
      sourceQuote: "quickly ... Launch before the festival.",
      uncertaintyReason:
        'Neither "quickly" nor "the festival" maps to a calendar date, making sprint planning impossible.',
      clarificationQuestion:
        "Which festival are you targeting for launch, and what is the exact date you need the website live?",
      priority: "High",
      freelancerNote:
        "Critical schedule dependency. Lock exact date before committing to turnaround.",
    },
    {
      id: "REQ-05",
      title: "Content Ownership & Delivery Timeline",
      summary:
        'Client noted "Content will be sorted later", leaving copy, product photos, and menu descriptions unassigned.',
      state: "unclear",
      category: "Content & Assets",
      sourceId: "SRC-001",
      sourceQuote: "Content will be sorted later.",
      uncertaintyReason:
        "Deferring content blocks final layout, product cards, and launch readiness.",
      clarificationQuestion:
        "Who will write the bakery copy and provide product photos, and by what date can those assets be shared?",
      priority: "Medium",
      freelancerNote:
        "Add a content-freeze milestone to the project brief so launch isn't delayed silently.",
    },
    {
      id: "REQ-06",
      title: "Payment Gateway & Checkout Method",
      summary:
        "Online ordering is requested, but no payment method (UPI, cards, cash on pickup, Razorpay/Stripe) is stated.",
      state: "missing",
      category: "Payments",
      sourceId: null,
      sourceQuote: null,
      uncertaintyReason:
        "Online ordering requires a clear payment or order-confirmation flow; none is mentioned in SRC-001.",
      clarificationQuestion:
        "Should customers pay online at checkout (UPI / cards) or pay on pickup/delivery? Do you already have a payment gateway account?",
      priority: "High",
      freelancerNote:
        "Do not assume full payment gateway integration without client confirmation.",
    },
    {
      id: "REQ-07",
      title: "Product Catalogue, Delivery & Pickup Rules",
      summary:
        "No information provided on SKU count, custom cake options, pricing, delivery zones, or store pickup.",
      state: "missing",
      category: "Operations",
      sourceId: null,
      sourceQuote: null,
      uncertaintyReason:
        "Order page complexity depends heavily on product variants, delivery radius, and lead times.",
      clarificationQuestion:
        "Roughly how many bakery items will be listed initially, and will you offer local delivery, store pickup, or both?",
      priority: "High",
      freelancerNote:
        "Impacts catalog structure and order form fields directly.",
    },
    {
      id: "REQ-08",
      title: "Total Page Count Conflict (5 Pages vs. 3 Pages)",
      summary:
        "Client contradicted themselves in the same message regarding total site page count.",
      state: "conflicting",
      category: "Information Architecture",
      sourceId: "SRC-001",
      sourceQuote: "Maybe 5 pages, no wait, probably just 3 pages.",
      uncertaintyReason:
        "Two incompatible page counts appear in SRC-001; login + ordering alone may already require 3+ views.",
      clarificationQuestion:
        "To confirm scope: beyond Customer Login and Online Ordering, which exact pages do you want (e.g. Home, Menu/About, Contact) — 3 pages total or 5?",
      priority: "High",
      freelancerNote:
        "Resolve before finalizing fixed-price estimate.",
    },
  ],
  executiveSummary:
    "Riya's Artisan Bakehouse requested a modern bakery website with a customer login page and an online ordering page ahead of an upcoming festival. Only 2 core features are confirmed in SRC-001; 6 critical scope, timeline, payment, and page-count items remain unclear, missing, or conflicting and must be clarified before locking a quote.",
  recommendedNextSteps: [
    "Send the 6 prioritized clarification questions to Riya Sharma via WhatsApp or email.",
    "Confirm the exact festival name and hard launch date before committing to delivery.",
    "Resolve the 3-page vs. 5-page conflict alongside payment and pickup/delivery rules.",
    "Set a content handoff deadline so deferred copy/photos do not block launch.",
  ],
  openDecisions: [
    {
      id: "dec-1",
      topic: "Page count",
      summary: "Resolve 5 pages vs. 3 pages conflict in SRC-001.",
      state: "conflicting",
      reqId: "REQ-08",
      target: "clarifications",
    },
    {
      id: "dec-2",
      topic: "Launch date",
      summary: "Clarify which festival and exact go-live deadline.",
      state: "unclear",
      reqId: "REQ-04",
      target: "clarifications",
    },
    {
      id: "dec-3",
      topic: "Content owner",
      summary: "Assign copywriting and bakery photography delivery.",
      state: "unclear",
      reqId: "REQ-05",
      target: "clarifications",
    },
    {
      id: "dec-4",
      topic: "Visual style",
      summary: "Define what 'modern website' means with 2–3 references.",
      state: "unclear",
      reqId: "REQ-03",
      target: "clarifications",
    },
    {
      id: "dec-5",
      topic: "Acceptance criteria",
      summary: "Confirm checkout payment & delivery/pickup rules.",
      state: "missing",
      reqId: "REQ-06",
      target: "workspace",
    },
    {
      id: "dec-6",
      topic: "Domain and hosting",
      summary: "Confirm domain ownership and hosting setup before launch.",
      state: "missing",
      reqId: "REQ-07",
      target: "workspace",
    },
  ],
  activityTimeline: [
    {
      id: "act-1",
      title: "Original request added",
      detail: "WhatsApp message SRC-001 logged for Bakery Website.",
      timestamp: "Today, 10:15 AM",
      tag: "Sample Activity",
    },
    {
      id: "act-2",
      title: "Requirements reviewed",
      detail: "8 requirement items structured (2 Confirmed, 3 Unclear, 2 Missing, 1 Conflicting).",
      timestamp: "Today, 10:22 AM",
      tag: "Sample Activity",
    },
    {
      id: "act-3",
      title: "Conflicting page count identified",
      detail: "Flagged REQ-08 ('Maybe 5 pages, no wait, probably just 3 pages').",
      timestamp: "Today, 10:28 AM",
      tag: "Sample Activity",
    },
    {
      id: "act-4",
      title: "Clarification questions prepared",
      detail: "6 client questions drafted in Clarification Centre.",
      timestamp: "Today, 10:35 AM",
      tag: "Sample Activity",
    },
    {
      id: "act-5",
      title: "Brief draft created",
      detail: "Initial evidence-backed brief assembled in Brief Studio.",
      timestamp: "Today, 10:42 AM",
      tag: "Sample Activity",
    },
  ],
};

export const SECONDARY_PROJECTS: BriefProject[] = [
  {
    ...BAKERY_PROJECT,
    id: "portfolio-website",
    name: "Portfolio Website",
    shortDescription:
      "Personal showcase website for an independent photographer with case studies and booking inquiry.",
    clientName: "Kabir Verma",
    industry: "Creative Portfolio",
    category: "Personal Website",
    createdAt: "02 Dec 2026",
    updatedAt: "Yesterday, 5:10 PM",
    modifiedOrder: 2,
    statusLabel: "In Progress",
    briefStatus: "In Review · 2 Open Questions",
    source: {
      ...BAKERY_PROJECT.source,
      id: "SRC-002",
      label: "Client Discovery Email",
      channel: "Email",
      receivedAt: "02 Dec 2026, 2:40 PM",
      sender: "Kabir Verma",
    },
  },
  {
    ...BAKERY_PROJECT,
    id: "mobile-application",
    name: "Mobile Application",
    shortDescription:
      "Habit-tracking iOS and Android companion app with weekly summaries and reminder schedules.",
    clientName: "Neha Kulkarni",
    industry: "Consumer Productivity",
    category: "App Development",
    createdAt: "29 Nov 2026",
    updatedAt: "2 days ago",
    modifiedOrder: 3,
    statusLabel: "Brief Draft",
    briefStatus: "Draft Ready · Pending Sign-off",
    source: {
      ...BAKERY_PROJECT.source,
      id: "SRC-003",
      label: "Product Scope PDF",
      channel: "PDF",
      receivedAt: "29 Nov 2026, 11:20 AM",
      sender: "Neha Kulkarni",
    },
  },
  {
    ...BAKERY_PROJECT,
    id: "brand-identity-project",
    name: "Brand Identity Project",
    shortDescription:
      "Logo system, packaging typography, and colour guidelines for an organic tea label.",
    clientName: "Vana Botanicals",
    industry: "Consumer Goods",
    category: "Design",
    createdAt: "26 Nov 2026",
    updatedAt: "4 days ago",
    modifiedOrder: 4,
    statusLabel: "In Progress",
    briefStatus: "In Progress · 3 Open Questions",
    source: {
      ...BAKERY_PROJECT.source,
      id: "SRC-004",
      label: "Kickoff Voice Note",
      channel: "Voice Note",
      receivedAt: "26 Nov 2026, 4:05 PM",
      sender: "Ananya Rao",
    },
  },
];

export const ALL_PROJECTS: BriefProject[] = [
  BAKERY_PROJECT,
  ...SECONDARY_PROJECTS,
];

export interface AnalysisHistoryRecord {
  id: string;
  projectId: string;
  projectName: string;
  sourceLabel: string;
  sourceId: string;
  analysisDate: string;
  dateSortValue: number;
  dateBucket: "today" | "7days" | "30days";
  confirmed: number;
  unclear: number;
  missing: number;
  conflicting: number;
  status: ProjectStatusLabel;
}

export const ANALYSIS_HISTORY_RECORDS: AnalysisHistoryRecord[] = [
  {
    id: "ANL-104",
    projectId: "bakery-website",
    projectName: "Bakery Website",
    sourceLabel: "Original Request",
    sourceId: "SRC-001",
    analysisDate: "04 Dec 2026 · 10:22 AM",
    dateSortValue: 202612041022,
    dateBucket: "today",
    confirmed: 2,
    unclear: 3,
    missing: 2,
    conflicting: 1,
    status: "Needs Clarification",
  },
  {
    id: "ANL-103",
    projectId: "portfolio-website",
    projectName: "Portfolio Website",
    sourceLabel: "Client Discovery Email",
    sourceId: "SRC-002",
    analysisDate: "03 Dec 2026 · 05:10 PM",
    dateSortValue: 202612031710,
    dateBucket: "7days",
    confirmed: 4,
    unclear: 2,
    missing: 1,
    conflicting: 0,
    status: "In Progress",
  },
  {
    id: "ANL-102",
    projectId: "mobile-application",
    projectName: "Mobile Application",
    sourceLabel: "Product Scope PDF",
    sourceId: "SRC-003",
    analysisDate: "01 Dec 2026 · 11:20 AM",
    dateSortValue: 202612011120,
    dateBucket: "7days",
    confirmed: 5,
    unclear: 1,
    missing: 2,
    conflicting: 0,
    status: "Brief Draft",
  },
  {
    id: "ANL-101",
    projectId: "brand-identity-project",
    projectName: "Brand Identity Project",
    sourceLabel: "Kickoff Voice Note",
    sourceId: "SRC-004",
    analysisDate: "26 Nov 2026 · 04:05 PM",
    dateSortValue: 202611261605,
    dateBucket: "30days",
    confirmed: 3,
    unclear: 2,
    missing: 1,
    conflicting: 1,
    status: "In Progress",
  },
];

export type ExportFormatId = "pdf" | "docx" | "md" | "txt";

export interface ExportFormatOption {
  id: ExportFormatId;
  name: string;
  extension: string;
  description: string;
  available: boolean;
}

export const EXPORT_FORMATS: ExportFormatOption[] = [
  {
    id: "pdf",
    name: "PDF",
    extension: ".pdf",
    description: "Share a polished, fixed-layout document.",
    available: true,
  },
  {
    id: "docx",
    name: "DOCX",
    extension: ".docx",
    description: "Continue editing your document in a word processor.",
    available: true,
  },
  {
    id: "md",
    name: "Markdown",
    extension: ".md",
    description: "Export structured text and headings.",
    available: true,
  },
  {
    id: "txt",
    name: "Plain Text",
    extension: ".txt",
    description: "Export a simple text version.",
    available: true,
  },
];

export interface ProjectDocumentRecord {
  id: string;
  documentName: string;
  projectId: string;
  projectName: string;
  documentType: "Project Brief" | "Requirement Summary";
  lastModified: string;
  defaultFormat: ExportFormatId;
  status: string;
  outline: string[];
}

export const PROJECT_DOCUMENTS: ProjectDocumentRecord[] = [
  {
    id: "DOC-01",
    documentName: "Bakery Website — Project Brief",
    projectId: "bakery-website",
    projectName: "Bakery Website",
    documentType: "Project Brief",
    lastModified: "Today, 10:42 AM",
    defaultFormat: "pdf",
    status: "Draft (6 Open Questions)",
    outline: [
      "1. Executive Summary",
      "2. Confirmed Scope (2)",
      "3. Open Uncertainties & Conflicts (4)",
      "4. Missing Information — Not Invented (2)",
      "5. Recommended Next Steps",
      "6. Source Appendix (SRC-001)",
    ],
  },
  {
    id: "DOC-02",
    documentName: "Portfolio Website — Project Brief",
    projectId: "portfolio-website",
    projectName: "Portfolio Website",
    documentType: "Project Brief",
    lastModified: "Yesterday, 5:10 PM",
    defaultFormat: "docx",
    status: "In Review",
    outline: [
      "1. Executive Summary",
      "2. Gallery & Case Study Scope",
      "3. Open Clarifications",
      "4. Source Appendix (SRC-002)",
    ],
  },
  {
    id: "DOC-03",
    documentName: "Mobile Application — Requirement Summary",
    projectId: "mobile-application",
    projectName: "Mobile Application",
    documentType: "Requirement Summary",
    lastModified: "2 days ago",
    defaultFormat: "md",
    status: "Ready for Prototype Export",
    outline: [
      "1. Core Mobile Flows",
      "2. Notification & Reminder Rules",
      "3. Missing Platform Constraints",
      "4. Source Appendix (SRC-003)",
    ],
  },
  {
    id: "DOC-04",
    documentName: "Brand Identity Project — Project Brief",
    projectId: "brand-identity-project",
    projectName: "Brand Identity Project",
    documentType: "Project Brief",
    lastModified: "4 days ago",
    defaultFormat: "txt",
    status: "In Progress",
    outline: [
      "1. Brand Positioning Summary",
      "2. Deliverable Checklist",
      "3. Open Visual Questions",
      "4. Source Appendix (SRC-004)",
    ],
  },
];

export interface RecentExportRecord {
  id: string;
  documentName: string;
  format: string;
  date: string;
  status: string;
}

export const RECENT_EXPORTS: RecentExportRecord[] = [
  {
    id: "EXP-201",
    documentName: "Bakery Website — Project Brief",
    format: ".pdf",
    date: "Today, 10:44 AM",
    status: "Prototype Previewed",
  },
  {
    id: "EXP-200",
    documentName: "Mobile Application — Requirement Summary",
    format: ".md",
    date: "2 days ago",
    status: "Prototype Previewed",
  },
];

export function getProjectById(id?: string): BriefProject {
  return ALL_PROJECTS.find((p) => p.id === id) ?? BAKERY_PROJECT;
}

export function getStateCounts(requirements: ProjectRequirement[]) {
  return {
    total: requirements.length,
    confirmed: requirements.filter((r) => r.state === "confirmed").length,
    unclear: requirements.filter((r) => r.state === "unclear").length,
    missing: requirements.filter((r) => r.state === "missing").length,
    conflicting: requirements.filter((r) => r.state === "conflicting").length,
  };
}
