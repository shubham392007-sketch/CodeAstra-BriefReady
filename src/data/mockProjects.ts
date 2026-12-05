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

export interface BriefProject {
  id: string;
  name: string;
  clientName: string;
  industry: string;
  updatedAt: string;
  statusLabel: string;
  source: ProjectSource;
  requirements: ProjectRequirement[];
  executiveSummary: string;
  recommendedNextSteps: string[];
}

export const BAKERY_RAW_MESSAGE =
  "Hi! I need a modern website for my bakery quickly. It should have a login page for customers and an online ordering page. Maybe 5 pages, no wait, probably just 3 pages. Content will be sorted later. Launch before the festival.";

export const BAKERY_PROJECT: BriefProject = {
  id: "bakery-website",
  name: "Bakery Website",
  clientName: "Riya's Artisan Bakehouse",
  industry: "Food & Retail",
  updatedAt: "Today, 10:42 AM",
  statusLabel: "Needs Clarification",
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
};

export const SECONDARY_PROJECTS: BriefProject[] = [
  {
    ...BAKERY_PROJECT,
    id: "spice-d2c-store",
    name: "Malabar Spice D2C Store",
    clientName: "Kaveri Organics",
    industry: "D2C Food",
    updatedAt: "Yesterday, 4:18 PM",
    statusLabel: "Ready for Review",
  },
  {
    ...BAKERY_PROJECT,
    id: "studio-booking-app",
    name: "Pilates Studio Booking",
    clientName: "Flow & Form Studio",
    industry: "Health & Wellness",
    updatedAt: "3 days ago",
    statusLabel: "Draft Brief",
  },
];

export const ALL_PROJECTS: BriefProject[] = [
  BAKERY_PROJECT,
  ...SECONDARY_PROJECTS,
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
