import type { PageConfig } from "./types.js";

export const FIXTURE_VERSION = "2.0";

function h(level: 1 | 2 | 3, text: string) {
  return {
    type: "heading",
    attrs: { level },
    content: [{ type: "text", text }],
  };
}

function p(text: string, boldPrefix?: string) {
  const content: Record<string, unknown>[] = [];
  if (boldPrefix) {
    content.push({ type: "text", marks: [{ type: "bold" }], text: boldPrefix });
  }
  content.push({ type: "text", text });
  return { type: "paragraph", content };
}

function bullets(items: string[]) {
  return {
    type: "bulletList",
    content: items.map((t) => ({
      type: "listItem",
      content: [p(t)],
    })),
  };
}

function checklist(items: Array<{ text: string; checked?: boolean }>) {
  return {
    type: "taskList",
    content: items.map((it) => ({
      type: "taskItem",
      attrs: { checked: Boolean(it.checked) },
      content: [p(it.text)],
    })),
  };
}

function table(headers: string[], rows: string[][]) {
  return {
    type: "table",
    content: [
      {
        type: "tableRow",
        content: headers.map((hdr) => ({
          type: "tableHeader",
          content: [p(hdr)],
        })),
      },
      ...rows.map((r) => ({
        type: "tableRow",
        content: r.map((cell) => ({
          type: "tableCell",
          content: [p(cell)],
        })),
      })),
    ],
  };
}

export interface SampleFixtureResult {
  title: string;
  projectName: string;
  clientName: string;
  tiptapJson: Record<string, unknown>;
  pageOverrides?: Partial<PageConfig>;
}

export function buildRealisticTemplateFixture(
  templateId: string,
  templateName: string
): SampleFixtureResult {
  // 1. Acceptance & Sign-off Checklist
  if (templateId === "std_24_acceptance_signoff_checklist") {
    return {
      title: "Website Acceptance & Sign-off",
      projectName: "The Daily Crumb Bakery",
      clientName: "Ananya Rao · The Daily Crumb",
      pageOverrides: { includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Website Acceptance & Sign-off"),
          table(
            ["Field", "Value"],
            [
              ["Project", "The Daily Crumb Bakery"],
              ["Client", "Ananya Rao (The Daily Crumb)"],
              ["Document Version", "Sample v1"],
              ["Review Status", "Pending client review (not yet approved)"],
            ]
          ),
          h(2, "Deliverables Submitted for Review"),
          table(
            ["Deliverable", "Status", "Verification"],
            [
              ["Customer Login & Account Access", "Submitted for review", "Pending verification"],
              ["Online Ordering Page", "Submitted for review", "Pending verification"],
              ["Responsive Mobile Layout", "Submitted for review", "Pending verification"],
            ]
          ),
          h(2, "Acceptance Checklist"),
          checklist([
            { text: "Customer account login and password reset flows have been reviewed.", checked: false },
            { text: "Online order submission and confirmation screen have been reviewed.", checked: false },
            { text: "Final acceptance criteria and launch sign-off have been agreed.", checked: false },
          ]),
          h(2, "Outstanding Decisions (To Be Confirmed)"),
          bullets([
            "Website page count (3 pages vs 5 pages remains conflicting).",
            "Final festival launch date (To be confirmed).",
            "Content ownership for product photography and menu copy (To be confirmed).",
          ]),
          h(2, "Reviewer & Approval Fields"),
          table(
            ["Approval Field", "Entry"],
            [
              ["Reviewer Name", "To be confirmed"],
              ["Reviewer Comments", "Pending review"],
              ["Acceptance Decision", "Pending (Never auto-approved)"],
              ["Signature & Date", "_________________________   Date: ____________"],
            ]
          ),
        ],
      },
    };
  }

  // 2. Requirements Traceability Matrix (Landscape)
  if (templateId === "std_15_rtm") {
    return {
      title: "Requirements Traceability Matrix — Campus Connect",
      projectName: "Campus Connect Mobile App",
      clientName: "Student Affairs Office",
      pageOverrides: { orientation: "landscape", includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Requirements Traceability Matrix"),
          p("Campus Connect Mobile App · Illustrative trace across extracted sources, clarifications, and verification states."),
          table(
            ["Req ID", "Requirement", "Category", "Status", "Source", "Evidence", "Clarification", "Verification"],
            [
              ["REQ-001", "Student registration with university email", "Auth", "Confirmed", "Kickoff Notes", "EV-101", "Resolved", "Pending QA"],
              ["REQ-002", "Campus event discovery feed & filters", "Discovery", "Confirmed", "Kickoff Notes", "EV-102", "None", "Pending QA"],
              ["REQ-003", "Push notifications for event reminders", "Messaging", "Confirmed", "Client Email", "EV-104", "None", "Pending QA"],
              ["REQ-004", "Supported mobile platforms (iOS/Android)", "Platform", "Unclear", "Kickoff Notes", "EV-105", "Open (CLR-02)", "Blocked"],
              ["REQ-005", "Offline schedule caching", "Performance", "Missing", "—", "—", "Open (CLR-03)", "To be confirmed"],
            ]
          ),
        ],
      },
    };
  }

  // 3. Project Change Request
  if (templateId === "std_19_change_request") {
    return {
      title: "Change Request CR-004 — Online Catering Inquiry Form",
      projectName: "The Daily Crumb Bakery",
      clientName: "Ananya Rao · The Daily Crumb",
      pageOverrides: { includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Project Change Request (CR-004)"),
          table(
            ["Attribute", "Details"],
            [
              ["Change Identifier", "CR-004"],
              ["Project", "The Daily Crumb Bakery"],
              ["Requested By", "Ananya Rao (Client)"],
              ["Approval State", "Pending client & delivery review"],
            ]
          ),
          h(2, "Requested Change & Reason"),
          p("Add a bulk catering inquiry form on the Online Ordering page to capture event date, headcount, and pastry selection ahead of the upcoming festival."),
          h(2, "Scope, Timeline & Cost Impact"),
          table(
            ["Impact Area", "Assessment"],
            [
              ["Affected Requirements", "REQ-002 (Online Ordering Page)"],
              ["Scope Impact", "Adds 1 new form workflow and email notification."],
              ["Timeline Impact", "To be confirmed (depends on final page count decision)."],
              ["Cost Impact", "To be confirmed."],
            ]
          ),
          h(2, "Approval Sign-off"),
          checklist([
            { text: "Scope and schedule impact reviewed by freelancer.", checked: false },
            { text: "Commercial adjustment approved by client.", checked: false },
          ]),
        ],
      },
    };
  }

  // 4. Client Progress Report (No invented percentages)
  if (templateId === "std_21_project_progress_report") {
    return {
      title: "Client Progress Report — StudioDesk UX Redesign",
      projectName: "StudioDesk",
      clientName: "StudioDesk Product Team",
      pageOverrides: { includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Client Progress Report"),
          p("Reporting Period: Week of Nov 30 – Dec 6 · Project: StudioDesk", "Metadata: "),
          h(2, "Completed Work"),
          bullets([
            "Audited existing dashboard navigation and documented 12 friction points.",
            "Delivered low-fidelity wireframes for the redesigned user onboarding flow.",
          ]),
          h(2, "Current Work & Upcoming Milestones"),
          table(
            ["Workstream", "State", "Target Milestone"],
            [
              ["Dashboard Redesign UI", "In Progress", "Design review (To be confirmed)"],
              ["Onboarding Interactive Prototype", "In Progress", "Next sprint"],
            ]
          ),
          h(2, "Blockers & Decisions Required"),
          bullets([
            "Usability research responsibilities between client team and designer remain unresolved.",
            "Final sign-off on component token palette: To be confirmed.",
          ]),
        ],
      },
    };
  }

  // 5. Project Delivery & Handover (No secrets)
  if (templateId === "std_23_project_handover_document") {
    return {
      title: "Project Delivery & Handover — Mitti Studio",
      projectName: "Mitti Studio Brand Identity",
      clientName: "Mitti Studio Founders",
      pageOverrides: { includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Project Delivery & Handover"),
          p("This document summarizes all delivered brand assets, usage guidelines, and outstanding handover items. Credentials and secrets are intentionally excluded."),
          h(2, "Delivered Assets"),
          table(
            ["Asset", "Format", "Location / Reference"],
            [
              ["Primary & Secondary Logo Suite", "SVG, PNG, PDF", "Shared Brand Drive /01-Logos"],
              ["Brand Colour & Typography Tokens", "PDF, JSON", "Shared Brand Drive /02-Tokens"],
              ["Packaging Mockup Templates", "FIG", "Figma Workspace (Client Owner)"],
            ]
          ),
          h(2, "Handover Checklist"),
          checklist([
            { text: "All source vector files verified and accessible to client.", checked: false },
            { text: "Social media asset dimensions confirmed with marketing team.", checked: false },
            { text: "Post-handover support window confirmed.", checked: false },
          ]),
        ],
      },
    };
  }

  // 6. Client Clarification Report / Onboarding Pack
  if (templateId === "std_22_client_clarification_report") {
    return {
      title: "Client Onboarding & Clarification Pack",
      projectName: "The Daily Crumb Bakery",
      clientName: "Ananya Rao · The Daily Crumb",
      pageOverrides: { includeCoverPage: false },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "Client Onboarding & Clarification Pack"),
          p("Prepared from verified client messages to resolve open scope and schedule questions before production."),
          h(2, "Confirmed Facts"),
          bullets([
            "Customer login page is required for repeat bakery customers (Source: WhatsApp Note).",
            "Online ordering page is required for pre-orders (Source: WhatsApp Note).",
          ]),
          h(2, "Prioritized Clarification Questions"),
          table(
            ["Priority", "Topic", "Question for Client", "Status"],
            [
              ["High", "Page Count", "Should the initial launch include 3 pages or 5 pages?", "Awaiting reply"],
              ["High", "Launch Date", "Which exact date is targeted before the festival?", "Awaiting reply"],
              ["Medium", "Content Ownership", "Who will supply final menu descriptions and photos?", "Awaiting reply"],
            ]
          ),
        ],
      },
    };
  }

  // 7. Branding & Creative Brief (Mitti Studio)
  if (templateId === "std_09_branding_creative_brief" || templateId === "std_04_design_services_proposal") {
    return {
      title: `${templateName} — Mitti Studio`,
      projectName: "Mitti Studio",
      clientName: "Mitti Studio Founders",
      pageOverrides: { includeCoverPage: true },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, `${templateName}: Mitti Studio`),
          p("Earth-toned artisanal ceramics and homeware studio seeking a cohesive visual identity."),
          h(2, "Confirmed Brand Direction"),
          bullets([
            "Primary logo system and wordmark approved in kickoff notes.",
            "Warm terracotta, clay, and charcoal colour palette confirmed.",
          ]),
          h(2, "Deliverables"),
          table(
            ["Deliverable", "Format", "Review Status"],
            [
              ["Logo Suite & Usage Rules", "SVG / PDF", "Confirmed in scope"],
              ["Brand Colour & Typography Guide", "PDF", "Confirmed in scope"],
              ["Social Media Launch Templates", "Figma", "Under discussion (To be confirmed)"],
            ]
          ),
          h(2, "Open Decisions"),
          bullets(["Final stakeholder approval workflow: To be confirmed."]),
        ],
      },
    };
  }

  // 8. UI/UX Design Brief (StudioDesk)
  if (templateId === "std_08_ui_ux_design_brief") {
    return {
      title: "UI/UX Design Brief — StudioDesk",
      projectName: "StudioDesk",
      clientName: "StudioDesk Product Team",
      pageOverrides: { includeCoverPage: true },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, "UI/UX Design Brief: StudioDesk"),
          p("Redesign of the StudioDesk workspace dashboard and first-run user onboarding experience."),
          h(2, "Confirmed Design Scope"),
          bullets([
            "Dashboard overview redesign for faster project status scanning.",
            "Guided 3-step user onboarding flow reducing initial setup drop-off.",
          ]),
          h(2, "Screen Inventory & Deliverables"),
          table(
            ["Surface", "Scope", "Status"],
            [
              ["Workspace Dashboard", "Desktop + Tablet responsive", "Confirmed"],
              ["Onboarding Checklist Modal", "Desktop + Mobile", "Confirmed"],
              ["Moderated User Testing", "5 participant sessions", "Responsibility To be confirmed"],
            ]
          ),
        ],
      },
    };
  }

  // 9. Mobile App / Software / SRS / PRD / BRD / FRD (Campus Connect)
  if (
    templateId === "std_07_mobile_app_project_brief" ||
    templateId === "std_02_software_development_proposal" ||
    templateId === "std_11_srs" ||
    templateId === "std_12_prd" ||
    templateId === "std_13_brd" ||
    templateId === "std_14_frd"
  ) {
    return {
      title: `${templateName} — Campus Connect`,
      projectName: "Campus Connect",
      clientName: "Student Affairs Office",
      pageOverrides: { includeCoverPage: true },
      tiptapJson: {
        type: "doc",
        content: [
          h(1, `${templateName}: Campus Connect`),
          p("Mobile-first campus engagement platform connecting students with university events and club announcements."),
          h(2, "Confirmed Functional Requirements"),
          table(
            ["Req ID", "Capability", "Status", "Evidence"],
            [
              ["REQ-001", "Student registration with verified university email", "Confirmed", "EV-101"],
              ["REQ-002", "Campus event discovery feed with category filters", "Confirmed", "EV-102"],
              ["REQ-003", "Push notifications for saved event reminders", "Confirmed", "EV-104"],
            ]
          ),
          h(2, "Unresolved Technical Decisions"),
          bullets([
            "Supported platforms (iOS + Android vs Android-first): To be confirmed.",
            "Single Sign-On (SAML/OAuth) integration timeline: To be confirmed.",
          ]),
        ],
      },
    };
  }

  // 10. Default Website / Proposal / SOW / Brief (The Daily Crumb Bakery)
  return {
    title: `${templateName} — The Daily Crumb Bakery`,
    projectName: "The Daily Crumb Bakery",
    clientName: "Ananya Rao · The Daily Crumb",
    pageOverrides: {
      includeCoverPage:
        templateId.includes("proposal") ||
        templateId === "std_16_sow" ||
        templateId === "std_06_website_project_brief",
    },
    tiptapJson: {
      type: "doc",
      content: [
        h(1, `${templateName}: The Daily Crumb Bakery`),
        p("Evidence-backed project document prepared for The Daily Crumb Bakery website launch."),
        h(2, "Confirmed Scope & Requirements"),
        bullets([
          "Customer login page for returning bakery patrons (Confirmed · EV-001).",
          "Online ordering page for daily menu and festival pre-orders (Confirmed · EV-001).",
        ]),
        h(2, "Deliverables & Responsibilities"),
        table(
          ["Deliverable", "Owner", "Status"],
          [
            ["Customer Login Flow", "Delivery Team", "Confirmed"],
            ["Online Ordering Page", "Delivery Team", "Confirmed"],
            ["Menu Copy & Photography", "Client", "To be confirmed (content sorted later)"],
          ]
        ),
        h(2, "Open Decisions & Unconfirmed Terms"),
        bullets([
          "Total page count: Conflicting (client mentioned both 5 pages and 3 pages).",
          "Exact launch date before the festival: To be confirmed.",
          "Commercial budget and hosting ownership: To be confirmed.",
        ]),
      ],
    },
  };
}
