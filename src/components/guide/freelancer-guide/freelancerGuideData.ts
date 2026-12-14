import type { GuideSection, GuideStep } from "../shared/guideTypes";

export const FREELANCER_WELCOME_MESSAGE =
  "Welcome to BriefReady. Learn how to transform client conversations and documents into structured project requirements and professional briefs.";

export const FREELANCER_WORKFLOW_STAGES = [
  { id: "evidence", label: "1. Client Evidence", detail: "WhatsApp, emails, PDFs, notes & screenshots", targetStepIndex: 5 },
  { id: "analysis", label: "2. AI Analysis", detail: "Online Sarvam or Offline central Ollama", targetStepIndex: 6 },
  { id: "clarify", label: "3. Clarifications", detail: "Open questions -> client answers", targetStepIndex: 7 },
  { id: "brief", label: "4. Brief Studio", detail: "13-section cited project brief", targetStepIndex: 8 },
  { id: "deliver", label: "5. Docs & Export", detail: "Templates, PDF Editor & version history", targetStepIndex: 17 },
];

export const FREELANCER_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    shortTitle: "Start",
    summary:
      "Navigate Project Dashboard, All Projects, and Analysis History cleanly.",
  },
  {
    id: "project-creation",
    title: "Project Creation & Processing Modes",
    shortTitle: "Projects & AI",
    summary:
      "Create projects and configure Online (Sarvam) vs Offline (central Ollama) AI.",
  },
  {
    id: "evidence-collection",
    title: "Evidence Collection & Source Management",
    shortTitle: "Evidence",
    summary:
      "Ingest WhatsApp chats, emails, PDFs, DOCX, TXT, and images with strict validation.",
  },
  {
    id: "ai-analysis",
    title: "AI Requirement Analysis",
    shortTitle: "Analysis",
    summary:
      "Inspect atomic requirements, classifications, revisions, and source citations.",
  },
  {
    id: "clarification-centre",
    title: "Clarification Centre",
    shortTitle: "Clarify",
    summary:
      "Manage client questions, priorities, responses, and resolution states.",
  },
  {
    id: "brief-studio",
    title: "Brief Studio",
    shortTitle: "Briefs",
    summary:
      "Edit, verify, preview, and export the 13-section evidence-backed brief.",
  },
  {
    id: "document-studio",
    title: "Document Studio",
    shortTitle: "Docs",
    summary:
      "Create, import, duplicate, open, and manage project deliverables.",
  },
  {
    id: "template-gallery",
    title: "Template Gallery",
    shortTitle: "Templates",
    summary:
      "Preview, customize, and build reusable visual templates and presets.",
  },
  {
    id: "advanced-pdf-editor",
    title: "Advanced PDF Editor",
    shortTitle: "PDF Editor",
    summary:
      "Edit visual documents and versioned PDFs on the interactive canvas.",
  },
  {
    id: "exports-versions",
    title: "Export Centre & Version History",
    shortTitle: "Exports",
    summary:
      "Download multi-format exports, data bundles, and inspect or restore versions.",
  },
  {
    id: "marketplace-collaboration",
    title: "Marketplace & Client Collaboration",
    shortTitle: "Marketplace",
    summary:
      "Discover client opportunities, submit proposals, and chat privately.",
  },
  {
    id: "profile-workspace",
    title: "Freelancer Profile & Workspace Management",
    shortTitle: "Profile & Team",
    summary:
      "Publish your freelancer portfolio and manage workspace members and roles.",
  },
  {
    id: "settings-security",
    title: "Settings, Preferences & Security",
    shortTitle: "Settings",
    summary:
      "Control profile metadata, UI preferences, password updates, and account lifecycle.",
  },
];

export const FREELANCER_GUIDE_STEPS: GuideStep[] = [
  {
    id: "step-01-dashboard",
    sectionId: "getting-started",
    level: "quick-start",
    title: "Project Dashboard Overview",
    routeLabel: "/app/dashboard",
    routePrefixes: ["/app/dashboard"],
    screenshotUrl: "/guide-screenshots/freelancer/01-dashboard.jpg",
    screenshotAlt: "BriefReady Project Dashboard showing summary KPI cards and project cards",
    whatThisScreenIs:
      "Your freelancer home base showing live KPI counts (owned projects, stored sources, Online Sarvam vs Offline Ollama projects), search/mode filters, and quick entry cards.",
    whyYouNeedIt:
      "Gives an immediate readiness snapshot across every client projectâ€”showing confirmed, unclear, missing, and conflicting requirements before you open a workspace.",
    keyControls: [
      {
        name: "+ Create Project",
        purpose: "Opens the project creation modal to start a new Online or Offline workspace.",
      },
      {
        name: "Processing Mode Filters (All / Online / Offline)",
        purpose: "Filters visible project cards by AI provider without altering project settings.",
      },
      {
        name: "Search Box",
        purpose: "Filters cards live by project name, client name, or category.",
      },
      {
        name: "Overview & Workspace Buttons",
        purpose: "Opens the project summary/source list or jumps directly into Requirement Workspace.",
      },
    ],
    howToUseSteps: [
      "Check the top KPI strip to verify total owned projects and stored evidence sources.",
      "Use the mode pills (All Modes, Online Sarvam, Offline Ollama) or search bar to locate an engagement.",
      "Click Overview to adjust AI routing or Workspace to upload sources and inspect requirements.",
      "Click + Create Project whenever you begin a new client brief.",
    ],
    prerequisites: ["Authenticated freelancer session on BriefReady."],
    whatHappensAfter:
      "Selecting a project sets it as your active context across the sidebar links under Current Project.",
    expectedResult:
      "Your active project badge updates in the top header and breadcrumb trail.",
    commonMistakes: [
      {
        mistake: "Expecting client-owned Marketplace engagements to auto-appear here without creating a project.",
        resolution:
          "Marketplace engagements live in Marketplace/Messages; click + Create Project to run AI requirement extraction on their inputs.",
      },
    ],
    nextRecommendedAction:
      "Create a new project (+ Create Project) or open an active project's Requirement Workspace.",
    annotations: [
      {
        id: "help-icon",
        order: 1,
        label: "Interactive Guide Button (?)",
        detail: "Always stays in the top bar so you can open, resume, or jump to help for any page.",
        xPct: 85.3,
        yPct: 4.9,
        wPct: 3.5,
        hPct: 5.5,
      },
      {
        id: "create-proj",
        order: 2,
        label: "+ Create Project",
        detail: "Launch a new AI project with your chosen Online or Offline provider.",
        xPct: 91.6,
        yPct: 20.1,
        wPct: 12.5,
        hPct: 6.5,
      },
      {
        id: "search-box",
        order: 3,
        label: "Search Your Projects",
        detail: "Filter project cards quickly by project title or client organization.",
        xPct: 29.6,
        yPct: 64.1,
        wPct: 22.0,
        hPct: 5.8,
      },
      {
        id: "open-workspace",
        order: 4,
        label: "Workspace Action",
        detail: "Jump straight into source uploads and extracted requirements for that project.",
        xPct: 51.3,
        yPct: 96.5,
        wPct: 12.5,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "Go to Dashboard",
      description: "Open your Project Dashboard in the workspace.",
      targetPath: "/app/dashboard",
      safeNote: "Navigation only â€” does not create or modify any project.",
    },
  },
  {
    id: "step-02-create-project",
    sectionId: "project-creation",
    level: "quick-start",
    title: "Create Project & Select AI Mode",
    routeLabel: "/app/dashboard (Create Project Modal)",
    routePrefixes: ["/app/dashboard", "/app/projects"],
    screenshotUrl: "/guide-screenshots/freelancer/02-create-project-modal.jpg",
    screenshotAlt: "Create Project modal showing Online Sarvam and Offline Ollama selection cards",
    whatThisScreenIs:
      "The project creation dialog where you enter project metadata and bind the project to either Online (Sarvam AI) or Offline (central Local AI server) processing.",
    whyYouNeedIt:
      "BriefReady isolates each project's processing provider so cloud and local AI pipelines never mix or silently fall back to each other.",
    keyControls: [
      {
        name: "Project Name, Client & Category",
        purpose: "Identifies the engagement across Requirement Workspace, Brief Studio, and Documents.",
      },
      {
        name: "Online Mode (Sarvam AI)",
        purpose: "Uses cloud Sarvam AI (sarvam-105b) with keyword-only PostgreSQL evidence matching.",
      },
      {
        name: "Offline Mode (Central Ollama)",
        purpose: "Routes jobs to the central Windows Ollama server (qwen3:8b, glm-ocr:latest, nomic-embed-text); queues safely when offline.",
      },
      {
        name: "Create Project Button",
        purpose: "Persists the project in Supabase PostgreSQL and navigates to its Overview.",
      },
    ],
    howToUseSteps: [
      "Enter a clear Project Name (required), Client / Organization, Category, and short Description.",
      "Choose Online Mode for immediate cloud processing or Offline Mode for central Ollama + vector embeddings.",
      "Check the live server status badge on the Offline card (Online / Busy / Offline queues) before confirming.",
      "Click Create Project to initialize the workspace.",
    ],
    prerequisites: [
      "Project title and a decision on whether client data should run on Online Sarvam or Offline central Ollama.",
    ],
    whatHappensAfter:
      "BriefReady creates the project record with its strict provider configuration and opens Project Overview.",
    expectedResult:
      "Your new project appears immediately in Dashboard and All Projects with zero fabricated requirements.",
    commonMistakes: [
      {
        mistake: "Expecting Offline Mode to use your own laptop or asking for local API keys.",
        resolution:
          "Offline Mode runs on BriefReady's central Windows AI serverâ€”no local API keys are needed; if that server is offline, jobs queue safely instead of switching to Sarvam.",
      },
    ],
    nextRecommendedAction:
      "Open Project Overview or Requirement Workspace to attach client sources.",
    annotations: [
      {
        id: "online-card",
        order: 1,
        label: "Online Mode (Sarvam AI)",
        detail: "Cloud processing via Sarvam sarvam-105b without needing the local GPU worker.",
        xPct: 39.65,
        yPct: 66.39,
        wPct: 20.5,
        hPct: 19.5,
      },
      {
        id: "offline-card",
        order: 2,
        label: "Offline Mode (Central Ollama)",
        detail: "Central Windows worker running qwen3:8b, OCR, and embeddings; queues if offline.",
        xPct: 60.35,
        yPct: 66.39,
        wPct: 20.5,
        hPct: 19.5,
      },
      {
        id: "submit-create",
        order: 3,
        label: "Create Project Submit",
        detail: "Saves project metadata and provider config to PostgreSQL.",
        xPct: 65.97,
        yPct: 82.36,
        wPct: 12.5,
        hPct: 5.0,
      },
    ],
    practiceAction: {
      label: "Open All Projects",
      description: "View or launch project creation from All Projects.",
      targetPath: "/app/projects",
      safeNote: "Safe navigation only â€” opens the projects directory without submitting forms.",
    },
  },
  {
    id: "step-03-all-projects",
    sectionId: "getting-started",
    level: "explore-features",
    title: "All Projects Directory",
    routeLabel: "/app/projects",
    routePrefixes: ["/app/projects"],
    screenshotUrl: "/guide-screenshots/freelancer/03-all-projects.jpg",
    screenshotAlt: "All Projects directory with search, filters, sorting, and Grid/List switcher",
    whatThisScreenIs:
      "The complete directory of owned and shared projects with full-text search, provider filters, sorting, Grid/List layout toggle, and project deletion.",
    whyYouNeedIt:
      "Lets you organize dozens of client engagements, filter by processing mode, and open or remove projects cleanly.",
    keyControls: [
      {
        name: "Search & Mode Filter (All / Online / Offline)",
        purpose: "Narrows the project list instantaneously.",
      },
      {
        name: "Sort Dropdown & Grid/List Toggle",
        purpose: "Orders projects (e.g. Last Modified) and switches between cards and compact rows.",
      },
      {
        name: "Trash Icon (Owner Only)",
        purpose: "Permanently deletes an owned project after confirmation (disabled for shared Viewer/Editor roles).",
      },
      {
        name: "Open Project",
        purpose: "Navigates into that project's Overview page.",
      },
    ],
    howToUseSteps: [
      "Type a keyword or client name into the search field.",
      "Toggle Online or Offline pills or change the Sort order if managing many engagements.",
      "Switch between Grid and List view as preferred.",
      "Click Open Project on any card to enter that workspace.",
    ],
    prerequisites: ["At least one owned or shared project in your account."],
    whatHappensAfter:
      "Clicking Open Project opens `/app/projects/:id` and updates the sidebar's Current Project context.",
    expectedResult: "The selected project's Overview screen loads with its sources and AI config.",
    commonMistakes: [
      {
        mistake: "Clicking Delete accidentally without realizing linked sources and analyses are removed.",
        resolution:
          "Export any needed briefs or bundles from Export Centre before deleting a project.",
      },
    ],
    nextRecommendedAction: "Click Open Project to inspect configuration and uploaded sources.",
    annotations: [
      {
        id: "new-proj-btn",
        order: 1,
        label: "+ New Project",
        detail: "Start a brand-new project directly from the directory header.",
        xPct: 92.2,
        yPct: 18.2,
        wPct: 12.0,
        hPct: 6.0,
      },
      {
        id: "search-projects",
        order: 2,
        label: "Search & Filter Bar",
        detail: "Search by title/client and filter All, Online, or Offline projects.",
        xPct: 30.5,
        yPct: 34.5,
        wPct: 22.0,
        hPct: 5.5,
      },
      {
        id: "sort-select",
        order: 3,
        label: "Sort & Layout Switcher",
        detail: "Reorder projects or toggle between Grid cards and List rows.",
        xPct: 85.0,
        yPct: 34.5,
        wPct: 22.0,
        hPct: 5.5,
      },
      {
        id: "open-proj",
        order: 4,
        label: "Open Project",
        detail: "Navigate to Project Overview for the selected engagement.",
        xPct: 51.3,
        yPct: 68.8,
        wPct: 12.0,
        hPct: 5.8,
      },
    ],
    practiceAction: {
      label: "Browse All Projects",
      description: "Go to your All Projects directory.",
      targetPath: "/app/projects",
      safeNote: "Read-only navigation â€” no projects are created or deleted.",
    },
  },
  {
    id: "step-04-analysis-history",
    sectionId: "ai-analysis",
    level: "advanced-usage",
    title: "Analysis History Audit Log",
    routeLabel: "/app/history",
    routePrefixes: ["/app/history"],
    screenshotUrl: "/guide-screenshots/freelancer/04-analysis-history.jpg",
    screenshotAlt: "Analysis History table showing version, AI provider, and requirement state counts",
    whatThisScreenIs:
      "A cross-project audit table listing every AI analysis run, version number, AI model/provider used (`sarvam-105b` or `qwen3:8b`), and breakdown counts.",
    whyYouNeedIt:
      "Lets you compare runs across projects, confirm which model processed an analysis, and jump straight into any project's Requirement Workspace.",
    keyControls: [
      {
        name: "Version & Provider Columns",
        purpose: "Shows the immutable run version (v1, v2...) and exact Online or Offline model used.",
      },
      {
        name: "Confirmed / Unclear / Missing / Conflicting Counts",
        purpose: "Highlights how many unresolved items remain in each run.",
      },
      {
        name: "Open Workspace â†’",
        purpose: "Navigates directly to `/app/workspace/:projectId` to inspect requirements.",
      },
    ],
    howToUseSteps: [
      "Review rows to verify whether a project ran via Online Sarvam or Offline Ollama.",
      "Spot engagements with high Missing or Conflicting counts that need clarification.",
      "Click Open Workspace â†’ on any row to inspect its extracted evidence and requirements.",
    ],
    prerequisites: ["At least one completed AI analysis run on a project."],
    whatHappensAfter:
      "Opens that project's Requirement Workspace with all extracted requirements loaded.",
    expectedResult:
      "You see the full source citations and requirement classifications matching the history row counts.",
    commonMistakes: [
      {
        mistake: "Looking here to create a new analysis run.",
        resolution:
          "Analysis History is a read-only audit log; trigger or re-run analysis inside Requirement Workspace.",
      },
    ],
    nextRecommendedAction:
      "Click Open Workspace â†’ on a run or move to Project Overview.",
    annotations: [
      {
        id: "open-ws",
        order: 1,
        label: "Open Workspace â†’",
        detail: "Jump directly to the project's Requirement Workspace to inspect citations.",
        xPct: 90.6,
        yPct: 35.8,
        wPct: 12.5,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "View Analysis History",
      description: "Inspect past analysis runs across your projects.",
      targetPath: "/app/history",
      safeNote: "Read-only table view â€” never triggers new AI jobs.",
    },
  },
  {
    id: "step-05-project-overview",
    sectionId: "project-creation",
    level: "complete-workflow",
    title: "Project Overview & AI Mode Routing",
    routeLabel: "/app/projects/:id",
    routePrefixes: ["/app/projects/prj_"],
    screenshotUrl: "/guide-screenshots/freelancer/05-project-overview.jpg",
    screenshotAlt: "Project Overview showing Online/Offline mode cards, Check Availability, and Project Sources",
    whatThisScreenIs:
      "The project control center where you inspect or switch between Online (Sarvam AI) and Offline (central Ollama) mode, check worker availability, and preview stored sources.",
    whyYouNeedIt:
      "Confirms your project's AI provider readiness and source ingestion health before extracting requirements or editing briefs.",
    keyControls: [
      {
        name: "Processing Mode Cards (Online vs Offline)",
        purpose: "Explicitly toggles this project's provider; BriefReady never silently switches providers.",
      },
      {
        name: "Check Availability",
        purpose: "Pings the selected backend provider (Sarvam or central Windows worker status: Online / Busy / Offline).",
      },
      {
        name: "Source Viewer & Trash Buttons",
        purpose: "Opens parsed source chunks/metadata or permanently deletes a stored source.",
      },
      {
        name: "Workflow Shortcuts (Workspace / Clarifications / Brief / Generate Document)",
        purpose: "Moves seamlessly through the core BriefReady pipeline.",
      },
    ],
    howToUseSteps: [
      "Verify the active Processing Mode panel (Online Sarvam AI or Offline central Ollama).",
      "Click Check Availability if switching modesâ€”Offline jobs queue automatically when the central server is offline.",
      "Review Project Sources on the right to ensure uploaded files and pasted messages finished extraction (Completed).",
      "Click Next: Requirement Workspace â†’ to begin or inspect AI extraction.",
    ],
    prerequisites: ["An existing project created in BriefReady."],
    whatHappensAfter:
      "Switching provider updates `project_processing_config` in PostgreSQL; subsequent AI runs use only that selected provider.",
    expectedResult:
      "Provider readiness badge updates cleanly (`Ready`, `Connected`, or `Offline (Queues)`).",
    commonMistakes: [
      {
        mistake: "Expecting keyword-only retrieval notice in Online Mode to be an error.",
        resolution:
          "Online Mode intentionally uses keyword-only PostgreSQL evidence matching (`cloud_embedding_not_configured`); vector embeddings run under Offline Ollama mode.",
      },
    ],
    nextRecommendedAction: "Click Next: Requirement Workspace â†’ to add inputs or review requirements.",
    annotations: [
      {
        id: "online-panel",
        order: 1,
        label: "Online Mode Card",
        detail: "Cloud Sarvam AI processing with keyword-only PostgreSQL retrieval.",
        xPct: 28.5,
        yPct: 62.5,
        wPct: 15.0,
        hPct: 26.0,
      },
      {
        id: "offline-panel",
        order: 2,
        label: "Offline Mode Card",
        detail: "Central Windows Local AI server (Ollama qwen3:8b); shows live queue/online status.",
        xPct: 43.1,
        yPct: 62.5,
        wPct: 15.0,
        hPct: 26.0,
      },
      {
        id: "source-viewer",
        order: 3,
        label: "Source Viewer",
        detail: "Inspect extracted text chunks and original uploaded source metadata.",
        xPct: 87.6,
        yPct: 54.8,
        wPct: 11.5,
        hPct: 5.0,
      },
      {
        id: "next-workspace",
        order: 4,
        label: "Next: Requirement Workspace â†’",
        detail: "Proceed into the three-pane evidence and requirement workspace.",
        xPct: 65.5,
        yPct: 16.5,
        wPct: 21.0,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Open Project Overview",
      description: "Inspect the currently active project's overview.",
      targetPath: "/app/projects/:projectId",
      safeNote: "Read-only navigation â€” does not alter processing mode or sources.",
    },
  },
  {
    id: "step-06-evidence-ingestion",
    sectionId: "evidence-collection",
    level: "quick-start",
    title: "Add Client Evidence (Messages & Files)",
    routeLabel: "/app/workspace/:id",
    routePrefixes: ["/app/workspace/"],
    screenshotUrl: "/guide-screenshots/freelancer/06-requirement-workspace-sources.jpg",
    screenshotAlt: "Requirement Workspace showing Original Sources pane and Add Client Evidence controls",
    whatThisScreenIs:
      "The three-pane Requirement Workspace where you ingest client conversations and documents (Pane 1), browse extracted requirements (Pane 2), and inspect citations (Pane 3).",
    whyYouNeedIt:
      "Every requirement and brief claim stays grounded in immutable original client sourcesâ€”WhatsApp chats, emails, meeting notes, PDFs, DOCX, TXT, and images.",
    keyControls: [
      {
        name: "+ Add Input / + Add",
        purpose: "Toggles the Add Client Evidence form with Paste Message and Upload Documents tabs.",
      },
      {
        name: "Supported Upload Limits",
        purpose: "Accepts `.pdf`, `.docx`, `.txt`, `.png`, `.jpg`, `.jpeg` up to `25 MB` per file (max `10` files per batch).",
      },
      {
        name: "Provider Config",
        purpose: "Inspects Online Sarvam or Offline central Ollama availability right inside the workspace.",
      },
      {
        name: "Re-Run AI Analysis",
        purpose: "Starts asynchronous extraction across all completed sources (continues even if you switch pages).",
      },
    ],
    howToUseSteps: [
      "Click + Add Input to open the collection panel.",
      "Use Paste Message for copied WhatsApp threads, emails, or call notes with an optional Source Label and Sender Name.",
      "Switch to Upload Documents to drag/browse PDF, DOCX, TXT, or screenshot images (PNG/JPG/JPEG up to 25 MB).",
      "Wait for each source badge in Pane 1 to show Completed, then click Re-Run AI Analysis.",
    ],
    prerequisites: [
      "Real client inputs (messages or supported documents); Editor or higher role on shared projects.",
    ],
    whatHappensAfter:
      "Files upload to private Supabase Storage, text/OCR extraction chunks the source in Pane 1, and AI analysis maps atomic requirements to exact quotes.",
    expectedResult:
      "Pane 1 lists every source with clickable chunks/paragraphs, and Pane 2 populates atomic requirements.",
    commonMistakes: [
      {
        mistake: "Uploading `.eml`, `.mbox`, `.zip`, or files over 25 MB.",
        resolution:
          "Those future formats are rejected by validationâ€”paste email text or export PDF/DOCX/TXT/PNG/JPG under 25 MB.",
      },
    ],
    nextRecommendedAction:
      "Select requirements in Pane 2 to verify citations and mark them Reviewed/Accepted.",
    annotations: [
      {
        id: "add-input",
        order: 1,
        label: "Paste Message / Upload Documents",
        detail: "Switch between pasting client text (WhatsApp/email/notes) or uploading PDF/DOCX/TXT/images.",
        xPct: 85.9,
        yPct: 39.6,
        wPct: 21.0,
        hPct: 5.8,
      },
      {
        id: "source-chunks",
        order: 2,
        label: "Add Message to Sources",
        detail: "Submit the message into Pane 1: Original Sources with optional source label and sender name.",
        xPct: 25.4,
        yPct: 80.5,
        wPct: 12.0,
        hPct: 6.0,
      },
      {
        id: "rerun-ai",
        order: 3,
        label: "Re-Run AI Analysis",
        detail: "Runs staged extraction, classification, clarifications, and citation validation.",
        xPct: 91.0,
        yPct: 16.2,
        wPct: 14.0,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Open Requirement Workspace",
      description: "Inspect sources and requirements in the active project.",
      targetPath: "/app/workspace/:projectId",
      safeNote: "Safe navigation â€” does not upload files or trigger AI analysis.",
    },
  },
  {
    id: "step-07-requirement-inspector",
    sectionId: "ai-analysis",
    level: "quick-start",
    title: "Requirement Classification & Inspector",
    routeLabel: "/app/workspace/:id (Inspector)",
    routePrefixes: ["/app/workspace/"],
    screenshotUrl: "/guide-screenshots/freelancer/07-requirement-inspector.jpg",
    screenshotAlt: "Requirement Inspector panel displaying classification, priority, supporting evidence quotes, and Reviewed/Accept buttons",
    whatThisScreenIs:
      "The detail inspector (Pane 3) and filterable requirement queue (Pane 2) for auditing every atomic requirement against its exact source quotes.",
    whyYouNeedIt:
      "Separates verified scope (`CONFIRMED`) from `UNCLEAR`, `MISSING`, and `CONFLICTING` items so nothing ambiguous slips into your deliverable.",
    keyControls: [
      {
        name: "Classification Filters (Confirmed / Unclear / Missing / Conflicting)",
        purpose: "Isolates requirements needing human review or client clarification.",
      },
      {
        name: "Supporting Evidence Links",
        purpose: "Clicking an evidence card jumps Pane 1 directly to the exact source quote and location.",
      },
      {
        name: "Reviewed & Accept Buttons",
        purpose: "Records your audit state (`reviewed`, `user_approved`) and maintains an audit history under Revisions.",
      },
      {
        name: "Next: Clarifications â†’",
        purpose: "Opens Clarification Centre with all unresolved questions for this project.",
      },
    ],
    howToUseSteps: [
      "Filter Pane 2 by Classification (start with Conflicting, Missing, or Unclear) or Category.",
      "Click a requirement card (e.g., REQ-01) to open its full text and citations in Pane 3.",
      "Click a Supporting Evidence chip to verify the original quote inside Pane 1.",
      "Edit title/description/priority/notes if needed, then click Mark Reviewed and Accept before moving to Clarifications.",
    ],
    prerequisites: ["At least one completed AI analysis run on the project."],
    whatHappensAfter:
      "Every edit or approval updates the requirement record in PostgreSQL and logs a revision snapshot.",
    expectedResult:
      "Reviewed counts increment on the Dashboard card and Brief Studio reflects your latest verified requirements.",
    commonMistakes: [
      {
        mistake: "Marking Conflicting or Missing items as Confirmed without client confirmation.",
        resolution:
          "Leave conflicting statements flagged and collect the client's decision in Clarification Centre first.",
      },
    ],
    nextRecommendedAction: "Click Next: Clarifications â†’ to resolve open client questions.",
    annotations: [
      {
        id: "req-card",
        order: 1,
        label: "Extracted Requirement Card",
        detail: "Shows ID, category, priority, classification badge, evidence count, and review status.",
        xPct: 58.75,
        yPct: 48.0,
        wPct: 22.0,
        hPct: 13.0,
      },
      {
        id: "evidence-jump",
        order: 2,
        label: "Supporting Evidence Citation",
        detail: "Click any evidence card to scroll Pane 1 directly to the highlighted source segment.",
        xPct: 84.0,
        yPct: 68.0,
        wPct: 22.0,
        hPct: 16.0,
      },
      {
        id: "accept-req",
        order: 3,
        label: "Reviewed / Accept Controls",
        detail: "Record freelancer review verification or adjust classification/priority.",
        xPct: 84.0,
        yPct: 84.0,
        wPct: 22.0,
        hPct: 8.0,
      },
    ],
    practiceAction: {
      label: "Inspect Requirements",
      description: "Jump to your active project's Requirement Workspace.",
      targetPath: "/app/workspace/:projectId",
      safeNote: "Safe navigation â€” does not modify or approve any requirement.",
    },
  },
  {
    id: "step-08-clarification-centre",
    sectionId: "clarification-centre",
    level: "quick-start",
    title: "Clarification Centre Workflow",
    routeLabel: "/app/clarifications/:id",
    routePrefixes: ["/app/clarifications/"],
    screenshotUrl: "/guide-screenshots/freelancer/08-clarification-centre.jpg",
    screenshotAlt: "Clarification Centre showing summary counters, filters, question cards, and Record Response workflow",
    whatThisScreenIs:
      "Your client-question hub linking every missing, unclear, or conflicting requirement to an actionable clarification question.",
    whyYouNeedIt:
      "Keeps unanswered client decisions explicitly OPEN until a real client reply resolves themâ€”never letting an AI draft guess missing terms.",
    keyControls: [
      {
        name: "Copy All Questions",
        purpose: "Copies formatted open questions to your clipboard so you can paste them into email or chat with the client.",
      },
      {
        name: "Editable Client Question + Save Question",
        purpose: "Lets the freelancer refine wording into non-technical language before sending.",
      },
      {
        name: "Record Response",
        purpose: "Captures the actual reply received from the client (moving status to `response_received` / `resolved`).",
      },
      {
        name: "Reopen Question & Manual Filters",
        purpose: "Allows reopening resolved items and filtering by status, priority, or classification.",
      },
    ],
    howToUseSteps: [
      "Use the Status, Priority, and Classification dropdowns to prioritize high-impact Conflicting or Missing items.",
      "Refine question text under Client Question (Editable) and click Save Question.",
      "Click Copy All Questions to share the question list with your client externally or via Messages.",
      "When the client answers, paste their reply under Recorded Client Response and click Record Response (client input required; never mark unanswered questions resolved).",
    ],
    prerequisites: [
      "Extracted requirements with unresolved unclear/missing/conflicting items (or manual questions).",
    ],
    whatHappensAfter:
      "Saving edits or recording client replies updates the database; open vs addressed counters adjust automatically.",
    expectedResult:
      "Resolved clarifications update Brief Studio readiness so `To be confirmed` fields can be finalized.",
    commonMistakes: [
      {
        mistake: "Marking a clarification Resolved before receiving an answer from the client.",
        resolution:
          "Use Ready to Send or Sent while waiting, and only transition to Response Received / Resolved after recording a real reply.",
      },
    ],
    nextRecommendedAction: "Click Next: Brief Studio â†’ to assemble and review your project brief.",
    annotations: [
      {
        id: "copy-all",
        order: 1,
        label: "Copy All Questions",
        detail: "Copy open client-ready questions in one click to send in email or WhatsApp.",
        xPct: 63.8,
        yPct: 18.2,
        wPct: 14.5,
        hPct: 5.8,
      },
      {
        id: "search-clar",
        order: 2,
        label: "Search & Filter Bar",
        detail: "Filter by status (Open/Resolved), priority, or requirement classification.",
        xPct: 43.0,
        yPct: 47.0,
        wPct: 46.5,
        hPct: 5.2,
      },
      {
        id: "record-reply",
        order: 3,
        label: "Record Client Response",
        detail: "Enter the client's actual answer before marking any clarification addressed.",
        xPct: 45.7,
        yPct: 88.6,
        wPct: 11.5,
        hPct: 5.0,
      },
      {
        id: "next-brief",
        order: 4,
        label: "Next: Brief Studio â†’",
        detail: "Proceed to the 13-section evidence-backed brief editor.",
        xPct: 91.1,
        yPct: 18.2,
        wPct: 13.5,
        hPct: 5.8,
      },
    ],
    practiceAction: {
      label: "Open Clarification Centre",
      description: "Review open clarifications for the active project.",
      targetPath: "/app/clarifications/:projectId",
      safeNote: "Safe navigation â€” makes no edits to clarification statuses.",
    },
  },
  {
    id: "step-09-brief-studio",
    sectionId: "brief-studio",
    level: "quick-start",
    title: "Brief Studio 13-Section Editor",
    routeLabel: "/app/brief/:id",
    routePrefixes: ["/app/brief/"],
    screenshotUrl: "/guide-screenshots/freelancer/09-brief-studio.jpg",
    screenshotAlt: "Brief Studio displaying section editors, Add Section, Save Brief, Generate Document, and Evidence Inspector",
    whatThisScreenIs:
      "Your structured 13-section project brief workspace backed by requirement IDs (`REQ-01`, etc.) and an explicit Evidence Inspector.",
    whyYouNeedIt:
      "Produces a comprehensive, non-fabricated scope brief where unresolved fields stay transparently marked `To be confirmed`.",
    keyControls: [
      {
        name: "Section Controls (Up / Down / Visibility / Regen / Delete)",
        purpose: "Reorders, hides/shows, AI-regenerates, or removes individual sections.",
      },
      {
        name: "+ Add Section",
        purpose: "Inserts custom brief sections alongside the standard 13 sections.",
      },
      {
        name: "Save Brief & Refresh from Analysis",
        purpose: "Persists manual edits (`Saved`) or pulls newly confirmed requirement updates from Workspace.",
      },
      {
        name: "Evidence Inspector",
        purpose: "Lists clickable `REQ-xx` badges showing which requirements substantiate each section.",
      },
    ],
    howToUseSteps: [
      "Review each section (Project Overview, Confirmed Scope, Unclear/Missing/Conflicting items, Timeline, Commercials, Responsibilities).",
      "Edit text directly or click Regen on a single section without overwriting the rest.",
      "Click any `REQ-xx` chip in the right-hand Evidence Inspector to inspect the backing requirement.",
      "Click Save Brief to persist a snapshot before generating client-facing visual documents.",
    ],
    prerequisites: ["A completed requirement analysis in the project."],
    whatHappensAfter:
      "Brief versions increment (`V1`, `V2`...) and edits are preserved independently unless you click Refresh from Analysis.",
    expectedResult:
      "A saved, citation-linked brief ready for quick PDF/DOCX export or visual template layout.",
    commonMistakes: [
      {
        mistake: "Clicking Refresh from Analysis without realizing it syncs section content to the latest analysis.",
        resolution:
          "Save your brief version first, or edit individual sections with Regen when keeping custom phrasing.",
      },
    ],
    nextRecommendedAction: "Click Preview or Generate Document to format the brief for clients.",
    annotations: [
      {
        id: "save-brief",
        order: 1,
        label: "Save Brief",
        detail: "Saves current brief sections and bumps your persisted brief version.",
        xPct: 73.6,
        yPct: 16.2,
        wPct: 10.0,
        hPct: 5.8,
      },
      {
        id: "add-sec",
        order: 2,
        label: "+ Add Section",
        detail: "Append a custom brief section beyond the default 13 sections.",
        xPct: 25.8,
        yPct: 57.6,
        wPct: 10.5,
        hPct: 5.0,
      },
      {
        id: "ev-inspector",
        order: 3,
        label: "Evidence Inspector",
        detail: "Trace every brief section back to its canonical REQ-xx requirements.",
        xPct: 85.4,
        yPct: 37.0,
        wPct: 22.8,
        hPct: 6.5,
      },
      {
        id: "gen-doc",
        order: 4,
        label: "Generate Document",
        detail: "Launch Document Studio creation using this project's verified brief.",
        xPct: 80.9,
        yPct: 22.5,
        wPct: 14.5,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "Open Brief Studio",
      description: "Inspect your active project's 13-section Brief Studio.",
      targetPath: "/app/brief/:projectId",
      safeNote: "Safe navigation â€” does not overwrite or regenerate sections.",
    },
  },
  {
    id: "step-10-brief-preview",
    sectionId: "brief-studio",
    level: "complete-workflow",
    title: "Brief Preview, Direct Exports & Chat Share",
    routeLabel: "/app/brief/:id (Preview & Export)",
    routePrefixes: ["/app/brief/"],
    screenshotUrl: "/guide-screenshots/freelancer/10-brief-preview.jpg",
    screenshotAlt: "Brief Studio preview controls with PDF, DOCX, MD, TXT downloads and Share Brief via Chat",
    whatThisScreenIs:
      "The read-only formatted Brief Preview and direct quick-export toolbar inside Brief Studio.",
    whyYouNeedIt:
      "Lets you verify layout and download PDF, DOCX, Markdown, or TXT copies immediatelyâ€”or send the brief straight to a client thread via Chat.",
    keyControls: [
      {
        name: "Preview Toggle",
        purpose: "Switches cleanly between section textareas and formatted brief preview.",
      },
      {
        name: "PDF / DOCX / MD / TXT Buttons",
        purpose: "Downloads the current saved brief directly in your chosen format.",
      },
      {
        name: "Share Brief via Chat",
        purpose: "Sends a linked brief summary directly into an active client conversation.",
      },
      {
        name: "Next: Export Centre â†’",
        purpose: "Opens full project-wide Export Centre for multi-document and ZIP bundles.",
      },
    ],
    howToUseSteps: [
      "Click Preview in the header to read the brief as one continuous document.",
      "Use PDF, DOCX, MD, or TXT for fast single-brief downloads.",
      "Click Share Brief via Chat when collaborating with an active client on BriefReady Messages.",
      "Or click Generate Document when you want a multi-page visual template deliverable.",
    ],
    prerequisites: ["Saved brief content inside Brief Studio."],
    whatHappensAfter:
      "Downloads stream directly from the backend and brief shares post to your selected Messages thread.",
    expectedResult: "A formatted brief file downloads or appears in the client chat.",
    commonMistakes: [
      {
        mistake: "Confusing Brief Studio quick exports with Document Studio visual templates.",
        resolution:
          "Brief Studio exports the structured 13-section brief; Document Studio applies designer visual layouts and page-level canvas editing.",
      },
    ],
    nextRecommendedAction: "Move into Document Studio to build polished multi-page deliverables.",
    annotations: [
      {
        id: "quick-pdf",
        order: 1,
        label: "Quick Export (PDF / DOCX / MD / TXT)",
        detail: "Download the structured brief in four clean document formats.",
        xPct: 38.0,
        yPct: 32.36,
        wPct: 14.0,
        hPct: 4.0,
      },
      {
        id: "share-chat",
        order: 2,
        label: "Share Brief via Chat",
        detail: "Deliver this brief directly inside an existing client conversation.",
        xPct: 53.15,
        yPct: 32.36,
        wPct: 11.0,
        hPct: 4.0,
      },
      {
        id: "next-export",
        order: 3,
        label: "Next: Export Centre â†’",
        detail: "Proceed to Export Centre for data exports and ZIP packages.",
        xPct: 90.44,
        yPct: 13.25,
        wPct: 15.5,
        hPct: 5.0,
      },
    ],
  },
  {
    id: "step-11-document-studio",
    sectionId: "document-studio",
    level: "complete-workflow",
    title: "Document Studio Library",
    routeLabel: "/app/projects/:projectId/documents",
    routePrefixes: ["/app/documents", "/app/projects/"],
    screenshotUrl: "/guide-screenshots/freelancer/11-document-studio.jpg",
    screenshotAlt: "Document Studio library showing All Projects vs Current Project filter and document cards",
    whatThisScreenIs:
      "Your deliverable document library managing both visual template documents (`VISUAL_LAYOUT`) and rich Tiptap/imported documents across all projects or the current project.",
    whyYouNeedIt:
      "Centralizes every client-ready proposal, brief document, SOW, or imported file alongside Open, Versions, PDF Copy, Duplicate, and Delete actions.",
    keyControls: [
      {
        name: "+ Create Document",
        purpose: "Opens the guided 4-step wizard to generate an evidence-backed document from any visual or standard template.",
      },
      {
        name: "Browse Templates",
        purpose: "Jumps to Template Gallery to inspect visual designs first.",
      },
      {
        name: "Import (.docx/.md/.txt) & Blank Document",
        purpose: "Brings existing Word/Markdown/text files into Document Studio or starts a clean native document.",
      },
      {
        name: "All Projects / Current Project Filter + Card Actions",
        purpose: "Toggles library scope and lets you Open, inspect Versions, make a PDF Copy, Duplicate, or Delete.",
      },
    ],
    howToUseSteps: [
      "Toggle All Projects vs Current Project to locate every document you have created.",
      "Click + Create Document to launch the guided visual document generator.",
      "Or use Import (.docx/.md/.txt) or Blank Document for custom writing.",
      "On any document card, click Open to edit, Versions for snapshots, PDF Copy for PDF Editor workflows, or Duplicate.",
    ],
    prerequisites: ["At least one project (for project-linked generation or imports)."],
    whatHappensAfter:
      "Opening a document launches either the visual page canvas or Tiptap rich-text editor; PDF Copy creates an editable PDF copy.",
    expectedResult:
      "All generated and imported documents persist in Supabase and stay synced across Export Centre and Version History.",
    commonMistakes: [
      {
        mistake: "Thinking Document Studio only shows the current project's documents.",
        resolution:
          "Use the All Projects button at top right of the grid to view documents created across all 14+ projects.",
      },
    ],
    nextRecommendedAction: "Click + Create Document to open the Visual Document Workflow wizard.",
    annotations: [
      {
        id: "browse-tpl",
        order: 1,
        label: "Browse Templates",
        detail: "Inspect all 39 visual designs and custom templates before creating.",
        xPct: 57.4,
        yPct: 17.0,
        wPct: 12.5,
        hPct: 5.2,
      },
      {
        id: "import-doc",
        order: 2,
        label: "Import (.docx/.md/.txt)",
        detail: "Import existing client drafts directly into an editable document.",
        xPct: 70.6,
        yPct: 17.0,
        wPct: 16.0,
        hPct: 5.2,
      },
      {
        id: "create-doc-cta",
        order: 3,
        label: "+ Create Document",
        detail: "Launch the 4-step Visual Document Workflow wizard.",
        xPct: 58.1,
        yPct: 22.5,
        wPct: 13.5,
        hPct: 5.5,
      },
      {
        id: "open-doc",
        order: 4,
        label: "Open Document",
        detail: "Launch the interactive editor for this saved deliverable.",
        xPct: 22.2,
        yPct: 67.6,
        wPct: 5.5,
        hPct: 5.0,
      },
    ],
    practiceAction: {
      label: "Open Document Studio",
      description: "Browse your Document Studio library.",
      targetPath: "/app/projects/:projectId/documents",
      safeNote: "Safe navigation â€” does not create or delete any document.",
    },
  },
  {
    id: "step-12-create-document-wizard",
    sectionId: "document-studio",
    level: "complete-workflow",
    title: "Visual Document Creation Wizard",
    routeLabel: "/app/documents (Create Document Wizard)",
    routePrefixes: ["/app/documents"],
    screenshotUrl: "/guide-screenshots/freelancer/12-create-document-wizard.jpg",
    screenshotAlt: "4-step Visual Document Workflow modal showing Project, Information, Visual Design, and Live Preview steps",
    whatThisScreenIs:
      "The 4-step Visual Document Workflow modal (`1. Project` â†’ `2. Information` â†’ `3. Visual Design` â†’ `4. Live Preview`) that turns verified project data into formatted deliverables.",
    whyYouNeedIt:
      "Differs from Brief Studio by binding your project's confirmed requirements, clarifications, and evidence into designer visual templates with live server-rendered PDF preview.",
    keyControls: [
      {
        name: "Step 1: Project Selection",
        purpose: "Chooses which BriefReady project supplies the requirements, clarifications, and evidence.",
      },
      {
        name: "Step 2: Information Arrangement",
        purpose: "Selects which sections, clarifications, and evidence tables appear in the generated document.",
      },
      {
        name: "Step 3: Visual Design Picker",
        purpose: "Selects from BriefReady's visual template collection and applies font/color/margin customizations.",
      },
      {
        name: "Step 4: Live Preview & Create Document",
        purpose: "Renders a real Playwright PDF preview using your actual project data before saving.",
      },
    ],
    howToUseSteps: [
      "Choose your target project in Step 1 and click Next.",
      "Toggle which information blocks to include in Step 2.",
      "Pick a visual design in Step 3 and optionally customize typography or brand palette.",
      "Inspect the rendered Live Project Preview in Step 4 and click Create Document.",
    ],
    prerequisites: ["At least one project with analyzed data."],
    whatHappensAfter:
      "Persists a versioned `briefready_visual_document` (`v1`) and opens it for page-level editing.",
    expectedResult:
      "A saved multi-page visual deliverable ready for editing or PDF/DOCX export.",
    commonMistakes: [
      {
        mistake: "Skipping Step 4 preview and wondering why section density looks crowded.",
        resolution:
          "Use Live Preview in Step 4 (or Sample Preview toggle) to verify pagination before clicking Create Document.",
      },
    ],
    nextRecommendedAction: "Compare featured templates in Template Gallery next.",
    annotations: [
      {
        id: "wiz-stepper",
        order: 1,
        label: "4-Step Workflow Progress",
        detail: "Guides you from Project â†’ Information â†’ Visual Design â†’ Live Preview.",
        xPct: 26.0,
        yPct: 15.03,
        wPct: 24.0,
        hPct: 4.5,
      },
      {
        id: "wiz-next",
        order: 2,
        label: "Next Step Button",
        detail: "Advances safely without persisting a document until you confirm in Step 4.",
        xPct: 80.95,
        yPct: 92.33,
        wPct: 7.0,
        hPct: 4.5,
      },
    ],
  },
  {
    id: "step-13-template-featured",
    sectionId: "template-gallery",
    level: "explore-features",
    title: "Template Gallery & Featured Design",
    routeLabel: "/app/templates",
    routePrefixes: ["/app/templates"],
    screenshotUrl: "/guide-screenshots/freelancer/13-template-gallery-featured.jpg",
    screenshotAlt: "Template Gallery showing collection filter tabs, + Create Template button, and Featured Project Proposal Template",
    whatThisScreenIs:
      "BriefReady's template marketplace featuring curated professional collections, custom user templates, legacy designs, and saved presets.",
    whyYouNeedIt:
      "Lets you inspect multi-page Cover + Interior thumbnails, preview live PDFs, customize typography/colors/margins, and launch new documents immediately.",
    keyControls: [
      {
        name: "Collection Tabs (All / Professional / My Templates / Legacy / My Presets)",
        purpose: "Filters designs by category or surfaces templates and presets you built yourself.",
      },
      {
        name: "+ Create Template",
        purpose: "Opens the Custom Template Designer (`/app/templates/new`) to author reusable house templates.",
      },
      {
        name: "Preview & Customize",
        purpose: "Opens rendered PDF/PNG page previews or adjusts fonts, color palettes, and page layout before applying.",
      },
      {
        name: "Select Design",
        purpose: "Pre-selects the template directly into the Create Document workflow.",
      },
    ],
    howToUseSteps: [
      "Switch collection tabs or search by design name/category.",
      "Examine Cover and Interior page thumbnails on the Featured card.",
      "Click Preview to inspect full rendered PDF pages or Customize to save a brand preset.",
      "Click Select Design when ready to generate a document with that template.",
    ],
    prerequisites: ["None â€” browse templates freely at any time."],
    whatHappensAfter:
      "Customize saves reusable styling presets (`My Presets`); Select Design opens Document creation pre-bound to that template.",
    expectedResult: "You pick a verified visual layout tailored to the client's industry.",
    commonMistakes: [
      {
        mistake: "Looking for custom templates under Professional Collection.",
        resolution:
          "Switch to the My Templates tab or My Presets tab to access templates and style presets you saved.",
      },
    ],
    nextRecommendedAction: "Scroll down to explore all 39 visual designs in the gallery grid.",
    annotations: [
      {
        id: "create-tpl",
        order: 1,
        label: "+ Create Template",
        detail: "Open Template Designer to author custom reusable templates.",
        xPct: 91.4,
        yPct: 18.2,
        wPct: 13.0,
        hPct: 5.8,
      },
      {
        id: "feat-preview",
        order: 2,
        label: "Preview Template",
        detail: "Opens rendered multi-page PDF/PNG preview for this template.",
        xPct: 68.8,
        yPct: 86.2,
        wPct: 8.5,
        hPct: 5.5,
      },
      {
        id: "feat-customize",
        order: 3,
        label: "Customize Style",
        detail: "Adjust fonts, brand colors, page size, and cover visibility or save a preset.",
        xPct: 77.3,
        yPct: 86.2,
        wPct: 9.5,
        hPct: 5.5,
      },
      {
        id: "feat-select",
        order: 4,
        label: "Select Design",
        detail: "Starts document creation using this visual design.",
        xPct: 87.3,
        yPct: 86.2,
        wPct: 11.5,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "Open Template Gallery",
      description: "Browse all visual templates and presets.",
      targetPath: "/app/templates",
      safeNote: "Read-only gallery browsing â€” does not create documents unless you confirm.",
    },
  },
  {
    id: "step-14-template-collection",
    sectionId: "template-gallery",
    level: "explore-features",
    title: "Browsing All Visual Designs",
    routeLabel: "/app/templates (All Visual Designs)",
    routePrefixes: ["/app/templates"],
    screenshotUrl: "/guide-screenshots/freelancer/14-template-gallery-collection.jpg",
    screenshotAlt: "Grid of visual document templates including Project Proposal, White Paper, and Verdant Corporate Handbook",
    whatThisScreenIs:
      "The complete 39-template visual catalog showing live Cover + Interior preview cards, licensing notes, and quick Preview / Customize / Select actions.",
    whyYouNeedIt:
      "Lets you match client toneâ€”executive monographs, technical white papers, agency proposals, or clean operational handbooks.",
    keyControls: [
      {
        name: "Multi-Page Card Thumbnails",
        purpose: "Displays Cover + 2 interior page snapshots so you see hierarchy and density upfront.",
      },
      {
        name: "Preview / Customize / Select Design",
        purpose: "Same consistent controls on every template card across the grid.",
      },
    ],
    howToUseSteps: [
      "Scroll through the template grid comparing cover art and interior typography.",
      "Click Preview on candidates to inspect multi-page readability.",
      "Click Select Design on your winner to launch document generation.",
    ],
    prerequisites: ["None."],
    whatHappensAfter: "Launches preview/customization modal or hands the selected ID to Document Studio.",
    expectedResult: "Consistent template styling across every exported page.",
    commonMistakes: [
      {
        mistake: "Using dense editorial packs without checking interior page layout.",
        resolution: "Always open Preview once to see tables, typography, and accent density.",
      },
    ],
    nextRecommendedAction: "Visit + Create Template if you want to design a custom template.",
    annotations: [
      {
        id: "grid-heading",
        order: 1,
        label: "All Visual Designs (39)",
        detail: "Complete catalog of Professional Collection, Legacy, and Custom designs.",
        xPct: 26.5,
        yPct: 11.8,
        wPct: 16.5,
        hPct: 5.0,
      },
      {
        id: "card-preview",
        order: 2,
        label: "Card Preview",
        detail: "Inspect full rendered PDF and page PNG previews for any design.",
        xPct: 49.4,
        yPct: 66.8,
        wPct: 8.5,
        hPct: 5.2,
      },
      {
        id: "card-select",
        order: 3,
        label: "Card Select Design",
        detail: "Apply this visual template to a project document.",
        xPct: 64.7,
        yPct: 71.2,
        wPct: 11.0,
        hPct: 5.2,
      },
    ],
  },
  {
    id: "step-15-template-designer",
    sectionId: "template-gallery",
    level: "advanced-usage",
    title: "Custom Template Designer",
    routeLabel: "/app/templates/new",
    routePrefixes: ["/app/templates/new", "/app/templates/"],
    screenshotUrl: "/guide-screenshots/freelancer/15-template-designer.jpg",
    screenshotAlt: "Custom Template Designer page for creating and editing user-owned templates",
    whatThisScreenIs:
      "The dedicated template authoring route (`/app/templates/new` and `/app/templates/:templateId/edit`) for creating your own reusable document layouts.",
    whyYouNeedIt:
      "Lets agencies and repeat consultants define signature brand covers, sections, themes, and typography reusable across every client.",
    keyControls: [
      {
        name: "Template Metadata & Section Structure",
        purpose: "Defines template title, description, semantic sections, and layout defaults.",
      },
      {
        name: "Save Template Button",
        purpose: "Saves your custom template under the My Templates tab in Template Gallery.",
      },
    ],
    howToUseSteps: [
      "Open Template Designer via + Create Template in Template Gallery.",
      "Configure template name, category, theme palette, typography, and structured sections.",
      "Click Save to publish it into your My Templates collection.",
    ],
    prerequisites: ["Authenticated freelancer workspace."],
    whatHappensAfter:
      "Your custom template becomes selectable in Template Gallery and Create Document Wizard.",
    expectedResult: "Consistent agency branding in one reusable template.",
    commonMistakes: [
      {
        mistake: "Leaving unsaved changes and closing the tab.",
        resolution: "Click Save before navigating back to Template Gallery.",
      },
    ],
    nextRecommendedAction: "Open Advanced PDF Editor to learn document canvas & PDF tools.",
    annotations: [
      {
        id: "save-tpl",
        order: 1,
        label: "Save Custom Template",
        detail: "Persists your custom template layout to My Templates.",
        xPct: 89.83,
        yPct: 14.69,
        wPct: 17.0,
        hPct: 5.0,
      },
    ],
    practiceAction: {
      label: "Open Template Designer",
      description: "Inspect the custom Template Designer route safely.",
      targetPath: "/app/templates/new",
      safeNote: "Safe navigation â€” nothing is saved unless you explicitly click Save.",
    },
  },
  {
    id: "step-16-pdf-editor-library",
    sectionId: "advanced-pdf-editor",
    level: "explore-features",
    title: "Advanced PDF Editor Library & Uploads",
    routeLabel: "/app/pdf-editor",
    routePrefixes: ["/app/pdf-editor"],
    screenshotUrl: "/guide-screenshots/freelancer/16-pdf-editor-library.jpg",
    screenshotAlt: "Advanced PDF Editor landing page showing PDF dropzone, BriefReady Visual Documents, and Uploaded Source PDFs",
    whatThisScreenIs:
      "The Advanced PDF Editor entry hub showing three categories: a PDF upload dropzone, `BriefReady Visual Documents` (editable visual canvas docs), `Project PDF Documents` (versioned working PDFs), and read-only `Uploaded Source PDFs`.",
    whyYouNeedIt:
      "Separates read-only client evidence PDFs from working PDFs and multi-page visual documents so you never accidentally overwrite original client files.",
    keyControls: [
      {
        name: "Upload PDF / Drag-and-Drop Dropzone",
        purpose: "Imports a `.pdf` as a versioned working document copy.",
      },
      {
        name: "BriefReady Visual Documents Cards",
        purpose: "Opens interactive multi-page visual documents inside `/app/pdf-editor/:docId` while keeping Advanced PDF Editor active.",
      },
      {
        name: "Uploaded Source PDFs",
        purpose: "Shows preserved original PDFs; inspect or create working PDF copies without mutating sources.",
      },
    ],
    howToUseSteps: [
      "Ensure the project whose documents you want to edit is active in Current Project.",
      "Click a card under BriefReady Visual Documents or Project PDF Documents to open it.",
      "Or drag a `.pdf` into the dropzone / click Upload PDF to create an editable versioned PDF document.",
    ],
    prerequisites: ["An active project or an uploaded/generated document."],
    whatHappensAfter:
      "Visual documents open the canvas studio at `/app/pdf-editor/:docId`; PDF files load inside the EmbedPDF viewer with annotation & page tools.",
    expectedResult:
      "Every save creates an immutable version history entry while preserving original uploaded evidence.",
    commonMistakes: [
      {
        mistake: "Trying to directly edit read-only Uploaded Source PDFs in place.",
        resolution:
          "Upload a working copy or click PDF Copy from Document Studio to create a modifiable versioned document.",
      },
    ],
    nextRecommendedAction: "Open a Visual Document or PDF to inspect the editing canvas.",
    annotations: [
      {
        id: "pdf-dropzone",
        order: 1,
        label: "Upload / Drop PDF Zone",
        detail: "Import a standalone PDF into a versioned working document.",
        xPct: 58.96,
        yPct: 36.61,
        wPct: 72.0,
        hPct: 16.0,
      },
      {
        id: "visual-docs-list",
        order: 2,
        label: "BriefReady Visual Documents",
        detail: "Click any generated visual deliverable to edit pages, elements, text, and layout.",
        xPct: 58.96,
        yPct: 51.94,
        wPct: 78.0,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Open PDF Editor Library",
      description: "Browse visual and PDF documents ready for editing.",
      targetPath: "/app/pdf-editor/:projectId",
      safeNote: "Safe navigation â€” does not upload or alter any document.",
    },
  },
  {
    id: "step-17-advanced-pdf-editor",
    sectionId: "advanced-pdf-editor",
    level: "advanced-usage",
    title: "Visual Canvas & PDF Editing Workspace",
    routeLabel: "/app/pdf-editor/:docId",
    routePrefixes: ["/app/pdf-editor/doc_"],
    screenshotUrl: "/guide-screenshots/freelancer/17-advanced-pdf-editor.jpg",
    screenshotAlt: "Advanced PDF Editor showing Ribbon tabs, left tool rail, page thumbnails, canvas, zoom, save, and export",
    whatThisScreenIs:
      "The interactive document workspace (`/app/pdf-editor/:docId`) for both multi-page visual layouts (shown here) and native PDFs (via EmbedPDF with pages, annotations, and Python-backed object inspection where configured).",
    whyYouNeedIt:
      "Gives fine-grained page, text, typography, element, and zoom control before saving permanent versions or exporting final PDFs.",
    keyControls: [
      {
        name: "Top Ribbon (Home / + Insert / Layout / Review / View)",
        purpose: "Controls text formatting, inserting textboxes/elements, page layout, spellcheck/review, and canvas guides.",
      },
      {
        name: "Left Rail (Pages / Text / Elements / Graphics / Uploads / Layers)",
        purpose: "Navigates pages, adds text/charts/shapes/uploads, and manages layer stacking.",
      },
      {
        name: "Edit / Preview Toggle & Zoom Footer",
        purpose: "Switches between interactive object selection and clean visual preview; adjusts Fit Page / Fit Width / zoom %.",
      },
      {
        name: "Save & Export Buttons",
        purpose: "Commits draft revisions and opens Export Dialog; unsaved edits are protected by a navigation guard.",
      },
    ],
    howToUseSteps: [
      "Use the Pages rail on the left to jump between cover and interior report pages (and reorder/add pages).",
      "Click any editable text block or inserted element on the canvas to edit content, transform, or typography.",
      "Switch to + Insert to add new textboxes, visual elements, or graphics.",
      "Click Save before leaving (the navigation guard warns you if unsaved edits remain), then click Export.",
    ],
    prerequisites: [
      "An existing visual document or versioned PDF opened from Document Studio, Version History, or PDF Editor.",
    ],
    whatHappensAfter:
      "Note: arbitrary text/image replacement on external uploaded PDFs requires the optional PyMuPDF backend dependency (`pdfObjectEditorService`); visual BriefReady documents edit natively in browser + Node.",
    expectedResult:
      "Updated draft revision saves cleanly (`Saved` pill) and re-renders crisp PDFs on export.",
    commonMistakes: [
      {
        mistake: "Assuming external scanned PDFs support direct arbitrary paragraph reflow like a Word doc.",
        resolution:
          "Use BriefReady Visual Documents or Reconstruct into Native Document when heavy text reflow is needed.",
      },
    ],
    nextRecommendedAction: "Open Export Centre to download final client files or ZIP bundles.",
    annotations: [
      {
        id: "ribbon-insert",
        order: 1,
        label: "Ribbon Tabs (Home / Insert / Layout / Review / View)",
        detail: "Access text formatting, element insertion, layout controls, and review tools.",
        xPct: 28.0,
        yPct: 15.8,
        wPct: 22.0,
        hPct: 5.0,
      },
      {
        id: "preview-toggle",
        order: 2,
        label: "Edit / Preview Toggle",
        detail: "Inspect the final page render without selection handles.",
        xPct: 78.0,
        yPct: 10.2,
        wPct: 8.5,
        hPct: 5.0,
      },
      {
        id: "save-editor",
        order: 3,
        label: "Save Draft",
        detail: "Persists canvas edits to PostgreSQL with conflict revision checks.",
        xPct: 85.0,
        yPct: 10.2,
        wPct: 6.5,
        hPct: 5.0,
      },
      {
        id: "export-editor",
        order: 4,
        label: "Export Deliverable",
        detail: "Download PDF, DOCX, PNG, or Markdown directly from the editor.",
        xPct: 91.8,
        yPct: 10.2,
        wPct: 7.5,
        hPct: 5.0,
      },
    ],
  },
  {
    id: "step-18-export-centre",
    sectionId: "exports-versions",
    level: "complete-workflow",
    title: "Export Centre (Documents, Data & ZIPs)",
    routeLabel: "/app/exports",
    routePrefixes: ["/app/exports"],
    screenshotUrl: "/guide-screenshots/freelancer/18-export-centre.jpg",
    screenshotAlt: "Export Centre showing Document Export, Project Data Export, ZIP Bundle tabs, and PDF/DOCX/HTML/MD/PNG format cards",
    whatThisScreenIs:
      "The unified export hub offering three modes: **Document Export** (`PDF`, `DOCX`, `HTML`, `Markdown`, `PNG`), **Project Data Export** (structured datasets), and **ZIP Bundle**.",
    whyYouNeedIt:
      "Gives clients exact-fidelity PDFs, editable Word files, portable HTML, structured Markdown, raster page PNGs, or complete verified archive bundles.",
    keyControls: [
      {
        name: "Mode Tabs (Document Export / Project Data Export / ZIP Bundle)",
        purpose: "Switches between single-document output, structured requirement/clarification data export, and multi-format bundles.",
      },
      {
        name: "Project & Saved Document Selectors",
        purpose: "Picks the exact project and latest saved draft revision to export (with links back to Editors).",
      },
      {
        name: "Format Cards (.pdf, .docx, .html, .md, .png/.zip)",
        purpose: "Chooses visual fidelity (PDF/PNG) vs editable flow (DOCX/MD) vs standalone HTML.",
      },
    ],
    howToUseSteps: [
      "Select the target Project from the top-right dropdown and pick a Saved Document.",
      "Choose Document Export, Project Data Export, or ZIP Bundle.",
      "Click a format card (e.g. PDF Document for exact visual fidelity or Word DOCX for client redlining).",
      "Trigger download and verify the file in your browser downloads.",
    ],
    prerequisites: [
      "At least one saved project document or analyzed project dataset.",
    ],
    whatHappensAfter:
      "The backend generates the artifact from your latest saved draft revision and logs an export history entry.",
    expectedResult: "Download completes with exact pagination, fonts, and evidence fidelity.",
    commonMistakes: [
      {
        mistake: "Exporting before clicking Save inside Document Studio or Advanced Editor.",
        resolution:
          "Export Centre renders from the latest *saved* draft revisionâ€”save inside the editor first.",
      },
    ],
    nextRecommendedAction: "Open Version History to inspect snapshots, compare changes, or restore.",
    annotations: [
      {
        id: "tab-doc",
        order: 1,
        label: "Document Export Mode",
        detail: "Download saved documents as PDF, DOCX, HTML, Markdown, or PNG page images.",
        xPct: 24.6,
        yPct: 35.8,
        wPct: 11.5,
        hPct: 5.0,
      },
      {
        id: "tab-data",
        order: 2,
        label: "Project Data Export Mode",
        detail: "Export structured requirements, clarifications, and evidence datasets (CSV/XLSX/JSON).",
        xPct: 36.1,
        yPct: 35.8,
        wPct: 12.0,
        hPct: 5.0,
      },
      {
        id: "tab-zip",
        order: 3,
        label: "ZIP Bundle Mode",
        detail: "Package multiple document formats and project records into one verified archive.",
        xPct: 46.6,
        yPct: 35.8,
        wPct: 9.0,
        hPct: 5.0,
      },
      {
        id: "pdf-card",
        order: 4,
        label: "Export Format Cards",
        detail: "Select PDF for print-ready fidelity, DOCX for Word editing, HTML, MD, or PNGs.",
        xPct: 26.6,
        yPct: 83.4,
        wPct: 15.5,
        hPct: 27.0,
      },
    ],
    practiceAction: {
      label: "Open Export Centre",
      description: "Inspect export modes and formats safely.",
      targetPath: "/app/exports",
      safeNote: "Safe navigation â€” no exports or downloads are triggered automatically.",
    },
  },
  {
    id: "step-19-version-history",
    sectionId: "exports-versions",
    level: "advanced-usage",
    title: "Version History, Diff & Restoration",
    routeLabel: "/app/versions",
    routePrefixes: ["/app/versions", "/app/documents/"],
    screenshotUrl: "/guide-screenshots/freelancer/19-version-history.jpg",
    screenshotAlt: "Version History screen with document selector, v1 snapshot card, Restore, Historical Preview, Compare Versions, and Export V1",
    whatThisScreenIs:
      "An immutable snapshot timeline tracking every permanent document version (`v1`, `v2`...) with read-only preview, comparison diffing, safe restoration, and historical export.",
    whyYouNeedIt:
      "Lets you compare revisions deterministically, download any past milestone sent to a client, or safely roll back unwanted edits without losing history.",
    keyControls: [
      {
        name: "Document Selector & Editor Links",
        purpose: "Switches between documents and provides one-click shortcuts to Open in Advanced Editor or Document Studio.",
      },
      {
        name: "Version Cards (Preview / Restore / Export)",
        purpose: "Previews that exact historical snapshot, exports it directly (`Export v1`), or restores it as a new working revision.",
      },
      {
        name: "Historical Preview vs Compare Versions Tabs",
        purpose: "Toggles between the read-only PDF viewer for the selected version and side-by-side structural comparison.",
      },
    ],
    howToUseSteps: [
      "Pick a document from the top selector dropdown.",
      "Click Preview on any version card to inspect its read-only historical PDF render.",
      "Switch to Compare Versions to inspect differences between two snapshots.",
      "Click Restore to roll your working draft back safely, or Export vN to re-download a historical copy.",
    ],
    prerequisites: ["At least one saved document version."],
    whatHappensAfter:
      "Restoring creates a safe restored draft without deleting prior immutable snapshots.",
    expectedResult: "Complete version auditability for every client revision cycle.",
    commonMistakes: [
      {
        mistake: "Fearing that clicking Restore erases newer versions.",
        resolution:
          "Existing versions remain immutableâ€”restoration safely restores the older state forward.",
      },
    ],
    nextRecommendedAction: "Explore BriefReady Marketplace to find new client opportunities.",
    annotations: [
      {
        id: "open-adv-ed",
        order: 1,
        label: "Open in Advanced Editor",
        detail: "Jump back to editing this document inside Advanced PDF Editor.",
        xPct: 77.6,
        yPct: 38.8,
        wPct: 16.5,
        hPct: 5.0,
      },
      {
        id: "restore-btn",
        order: 2,
        label: "Restore Snapshot",
        detail: "Safely revert the working draft to this historical version.",
        xPct: 30.9,
        yPct: 63.0,
        wPct: 7.5,
        hPct: 4.5,
      },
      {
        id: "export-ver",
        order: 3,
        label: "Export Historical Version",
        detail: "Download this exact archived snapshot directly.",
        xPct: 37.8,
        yPct: 63.0,
        wPct: 7.0,
        hPct: 4.5,
      },
      {
        id: "compare-tab",
        order: 4,
        label: "Compare Versions Tab",
        detail: "Compare revisions deterministically side by side.",
        xPct: 67.3,
        yPct: 50.8,
        wPct: 9.5,
        hPct: 4.5,
      },
    ],
    practiceAction: {
      label: "Open Version History",
      description: "Inspect saved document snapshots safely.",
      targetPath: "/app/versions",
      safeNote: "Safe navigation â€” does not restore or overwrite any version.",
    },
  },
  {
    id: "step-20-marketplace",
    sectionId: "marketplace-collaboration",
    level: "explore-features",
    title: "Marketplace Discovery & Applications",
    routeLabel: "/app/marketplace",
    routePrefixes: ["/app/marketplace"],
    screenshotUrl: "/guide-screenshots/freelancer/20-marketplace.jpg",
    screenshotAlt: "The Marketplace showing Explore Projects, My Listings, My Applications, Search, Filters, and Live Opportunities",
    whatThisScreenIs:
      "The BriefReady Marketplace where freelancers discover open client listings, track submitted applications (`My Applications`), and optionally share/post listings (`My Listings` / `Post a Project`).",
    whyYouNeedIt:
      "Connects you directly with verified client scopes so you can propose solutions, ask early clarification questions, and chat privately.",
    keyControls: [
      {
        name: "Explore Projects / My Listings / My Applications",
        purpose: "Switches between public open opportunities, listings you posted, and proposals you submitted.",
      },
      {
        name: "Search & Project Type Filter",
        purpose: "Filters live opportunities by required skills, title keywords, or project type.",
      },
      {
        name: "Post a Project",
        purpose: "Lets authenticated members publish a listing with requirements, skills, budget, timeline, and attachments.",
      },
      {
        name: "Opportunity Cards",
        purpose: "Displays budget range, timeline, location, required skills, and opens `/app/marketplace/:id`.",
      },
    ],
    howToUseSteps: [
      "Browse Explore Projects or search by skill (e.g., React, Operations, Legal).",
      "Click an opportunity card to open its full requirements and proposal form.",
      "Switch to My Applications to track statuses (`submitted`, `changes_requested`, `accepted`, `declined`).",
    ],
    prerequisites: [
      "Authenticated freelancer account; configure your Freelancer Profile if you want clients to view your portfolio when you apply.",
    ],
    whatHappensAfter:
      "Opening a listing lets you submit one proposal with optional suggested changes and opens private messaging.",
    expectedResult:
      "Clean visibility over open opportunities and live application statuses.",
    commonMistakes: [
      {
        mistake: "Assuming applying automatically shares your private portfolio links.",
        resolution:
          "Client profile visibility is opt-in under My Freelancer Profile (`Allow client to see profile`).",
      },
    ],
    nextRecommendedAction: "Click any Marketplace card to inspect Listing Details and Proposal submission.",
    annotations: [
      {
        id: "mkt-tabs",
        order: 1,
        label: "My Listings & My Applications",
        detail: "Track proposals you submitted and check accepted/changes-requested status.",
        xPct: 43.6,
        yPct: 35.0,
        wPct: 11.5,
        hPct: 5.5,
      },
      {
        id: "mkt-search",
        order: 2,
        label: "Search Skills or Projects",
        detail: "Filter live opportunities by technical stack, domain, or keyword.",
        xPct: 73.6,
        yPct: 35.0,
        wPct: 17.5,
        hPct: 5.5,
      },
      {
        id: "post-project",
        order: 3,
        label: "Post a Project",
        detail: "Publish a collaboration listing with scope, budget, timeline, and attachments.",
        xPct: 91.7,
        yPct: 18.2,
        wPct: 12.5,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Browse Marketplace",
      description: "Explore open opportunities in the Marketplace.",
      targetPath: "/app/marketplace",
      safeNote: "Safe navigation â€” does not submit proposals or post listings.",
    },
  },
  {
    id: "step-21-marketplace-detail",
    sectionId: "marketplace-collaboration",
    level: "explore-features",
    title: "Listing Details, Proposals & Engagement Flow",
    routeLabel: "/app/marketplace/:id",
    routePrefixes: ["/app/marketplace/mkt_"],
    screenshotUrl: "/guide-screenshots/freelancer/21-marketplace-listing-detail.jpg",
    screenshotAlt: "Marketplace listing detail showing full project requirements, budget, timeline, and Chat with Client button",
    whatThisScreenIs:
      "The full opportunity brief page showing client requirements, budget, timeline, location, attachments, proposal submission, and direct client chat.",
    whyYouNeedIt:
      "Lets you inspect every requirement before applying and clarifies exactly what happens when a client accepts your proposal.",
    keyControls: [
      {
        name: "Apply / Proposal Form",
        purpose: "Submits your proposal and optional suggested scope changes (one application per listing).",
      },
      {
        name: "Chat with Client",
        purpose: "Opens your private conversation linked to this listing/application.",
      },
      {
        name: "Back to Marketplace",
        purpose: "Returns to the Marketplace discovery list.",
      },
    ],
    howToUseSteps: [
      "Read the entire Project Overview and Scope of Work on the left.",
      "Check budget, timeline, and location constraints on the right card.",
      "Submit a tailored proposal (duplicate applications to the same listing are rejected) or click Chat with Client.",
      "Note what happens on acceptance: when the client accepts your application, BriefReady creates a **client engagement record (`client_projects` / `cprj_...`)** and links your conversationâ€”if you want to analyze requirements in the Freelancer AI Workspace, create a separate `prj_...` project on your Dashboard.",
    ],
    prerequisites: ["An open Marketplace listing."],
    whatHappensAfter:
      "Submitting an application opens private messaging (`marketplace/chat/:id` or `/app/messages`); accepted applications remain locked (`accepted`).",
    expectedResult:
      "Clear written engagement record and private communication thread with the client.",
    commonMistakes: [
      {
        mistake: "Expecting an accepted client listing to auto-populate a Freelancer AI Workspace project.",
        resolution:
          "The client's acceptance creates a `client_projects` tracking record; copy/upload the approved scope into a new Freelancer Dashboard project (`+ Create Project`) to run Sarvam/Ollama extraction.",
      },
    ],
    nextRecommendedAction: "Open Messages to manage active client conversations.",
    annotations: [
      {
        id: "chat-client",
        order: 1,
        label: "Chat with Client",
        detail: "Open private messaging linked to this listing/application.",
        xPct: 85.0,
        yPct: 52.0,
        wPct: 22.0,
        hPct: 7.0,
      },
      {
        id: "back-mkt",
        order: 2,
        label: "Back to Marketplace",
        detail: "Return to live opportunity filters.",
        xPct: 90.12,
        yPct: 14.69,
        wPct: 16.0,
        hPct: 5.0,
      },
    ],
  },
  {
    id: "step-22-messages",
    sectionId: "marketplace-collaboration",
    level: "explore-features",
    title: "Real-Time Client & Brief Messaging",
    routeLabel: "/app/messages",
    routePrefixes: ["/app/messages", "/app/marketplace/chat/"],
    screenshotUrl: "/guide-screenshots/freelancer/22-messages.jpg",
    screenshotAlt: "Messages workspace showing Connected status badge, search/All/Unread/Archived filters, and conversation panel",
    whatThisScreenIs:
      "The unified real-time messaging inbox connecting you with clients across Marketplace applications, brief shares, voice notes, and attachments.",
    whyYouNeedIt:
      "Keeps client discussions, shared briefs, and clarification follow-ups organized in one connected workspace instead of scattered tools.",
    keyControls: [
      {
        name: "Thread Filters (All / Unread / Archived) & Search",
        purpose: "Filters conversations by client/thread title or unread status.",
      },
      {
        name: "Connected Status Pill",
        purpose: "Confirms active real-time / polled message synchronization.",
      },
      {
        name: "Attachments, Voice Notes & BriefReady Intelligence Links",
        purpose: "Supports file sharing and direct brief shares triggered from Brief Studio.",
      },
    ],
    howToUseSteps: [
      "Open Messages from the top bell icon or directly via `/app/messages`.",
      "Search or switch between All, Unread, and Archived tabs to pick a thread.",
      "Send text replies, attachments, or review briefs shared from Brief Studio.",
    ],
    prerequisites: ["An active client conversation initiated from a Marketplace listing/application."],
    whatHappensAfter:
      "Messages persist cleanly across both freelancer and client accounts in PostgreSQL.",
    expectedResult: "Instant threaded communication with linked project/brief context.",
    commonMistakes: [
      {
        mistake: "Looking for pre-application cold DMs.",
        resolution:
          "Private messaging opens through a submitted Marketplace application or client engagementâ€”not cold DMs before applying.",
      },
    ],
    nextRecommendedAction: "Complete your public identity under My Freelancer Profile.",
    annotations: [
      {
        id: "msg-header",
        order: 1,
        label: "Messages Inbox & Connection Status",
        detail: "Search conversations, switch All/Unread/Archived, and confirm Connected sync.",
        xPct: 30.5,
        yPct: 31.0,
        wPct: 22.0,
        hPct: 12.0,
      },
    ],
    practiceAction: {
      label: "Open Messages",
      description: "Inspect your active client conversations.",
      targetPath: "/app/messages",
      safeNote: "Safe navigation â€” does not send any messages.",
    },
  },
  {
    id: "step-23-freelancer-profile",
    sectionId: "profile-workspace",
    level: "advanced-usage",
    title: "My Freelancer Profile & Opt-In Sharing",
    routeLabel: "/app/profile",
    routePrefixes: ["/app/profile"],
    screenshotUrl: "/guide-screenshots/freelancer/23-freelancer-profile.jpg",
    screenshotAlt: "My Freelancer Profile editor on the left with live Profile Preview card on the right",
    whatThisScreenIs:
      "Your freelancer identity editor and live preview card controlling discoverability, headline, specialty, rate, skills, categories, languages, bio, portfolio URLs, and privacy toggles.",
    whyYouNeedIt:
      "Controls both what clients see when discovering freelancers and whether applicants' profiles and BriefReady portfolio projects are shared on applications.",
    keyControls: [
      {
        name: "Core Profile Fields & Bio",
        purpose: "Display Name, Optional Hourly Rate (INR), Headline, Specialty, Experience, Availability, Location, Skills, Categories, Languages, and Biography.",
      },
      {
        name: "Portfolio & Social Links (HTTP/HTTPS Only)",
        purpose: "LinkedIn, Instagram, GitHub, and up to 12 personal project links (server rejects non-HTTP/HTTPS URLs).",
      },
      {
        name: "Allow Client to See Profile & Share My BriefReady Projects",
        purpose: "Two independent opt-in switches; when profile sharing is off, API redacts enhanced details from listing owners.",
      },
      {
        name: "Live Profile Preview Pane",
        purpose: "Shows the exact public layout clients inspect on the right.",
      },
    ],
    howToUseSteps: [
      "Complete your Headline, Specialty, Skills, Categories, and concise Bio.",
      "Add verified `https://` links for GitHub, LinkedIn, or up to 12 portfolio projects.",
      "Explicitly review **Allow client to see profile** and **Also share my BriefReady projects** below the bio.",
      "Save changes and verify formatting in the Profile Preview panel.",
    ],
    prerequisites: ["Authenticated freelancer account."],
    whatHappensAfter:
      "When published/discoverable, clients can inspect your profile; profile links are verified manually by clients (no automated GitHub/LinkedIn verification).",
    expectedResult: "Clean, client-ready portfolio backed by your explicit privacy preferences.",
    commonMistakes: [
      {
        mistake: "Entering a URL without `https://` or expecting profile image file uploads.",
        resolution:
          "Use valid `http://` or `https://` URLs; Enhanced Profile stores URL links only (no profile image or file uploads).",
      },
    ],
    nextRecommendedAction: "Configure teammates and permissions in Collaboration & Members.",
    annotations: [
      {
        id: "prof-headline",
        order: 1,
        label: "Headline, Skills & Specialty Fields",
        detail: "Keep headline, specialty, and comma-separated skills concise and accurate.",
        xPct: 33.4,
        yPct: 63.5,
        wPct: 26.5,
        hPct: 18.0,
      },
      {
        id: "prof-preview",
        order: 2,
        label: "Live Profile Preview",
        detail: "Real-time preview showing exactly how your profile appears to clients.",
        xPct: 86.2,
        yPct: 44.0,
        wPct: 23.0,
        hPct: 30.0,
      },
    ],
    practiceAction: {
      label: "Open Freelancer Profile",
      description: "Inspect or refine your freelancer profile.",
      targetPath: "/app/profile",
      safeNote: "Safe navigation â€” changes are not saved until you click Save.",
    },
  },
  {
    id: "step-24-collaboration-members",
    sectionId: "profile-workspace",
    level: "advanced-usage",
    title: "Collaboration, Members & Permissions",
    routeLabel: "/app/team",
    routePrefixes: ["/app/team"],
    screenshotUrl: "/guide-screenshots/freelancer/24-collaboration-members.jpg",
    screenshotAlt: "Collaboration and Members showing workspace header, KPI stats, Team Members table with role dropdowns, and Invitations section",
    whatThisScreenIs:
      "The multi-member workspace administration console for inviting teammates by email, assigning workspace roles (`Owner`, `Admin`, `Editor`, `Viewer`), and scoping per-project access.",
    whyYouNeedIt:
      "Lets agencies collaborate safely while preventing read-only viewers or project-scoped editors from modifying restricted engagements.",
    keyControls: [
      {
        name: "+ Invite Member",
        purpose: "Sends a single-use cryptographic invitation bound to the recipient's email address.",
      },
      {
        name: "Team Members Role & Project Access Controls",
        purpose: "Workspace role establishes the maximum project-level permission a member can hold; Projects button scopes access per project.",
      },
      {
        name: "Invitations History (Pending Only / All History)",
        purpose: "Tracks active, accepted, or revoked invitations.",
      },
    ],
    howToUseSteps: [
      "Click + Invite Member and enter a teammate's email and initial workspace role.",
      "Use the Role dropdown in Team Members to adjust Admin, Editor, or Viewer ceilings.",
      "Click Projects on any non-owner member row to grant or restrict access to specific BriefReady projects.",
      "Note that shared projects opened with `viewer` permission display a Read-Only banner in Workspace.",
    ],
    prerequisites: ["Workspace Owner or Admin role to invite or edit member permissions."],
    whatHappensAfter:
      "Invitees accept via `/invite/:token` and immediately see authorized shared projects in their Dashboard and All Projects views.",
    expectedResult: "Controlled multi-user collaboration with strict per-project isolation.",
    commonMistakes: [
      {
        mistake: "Expecting a Viewer-role teammate to run AI analysis or edit requirements.",
        resolution:
          "Raise their workspace/project permission to `Editor` or `Admin` if they need write/upload/AI execution rights.",
      },
    ],
    nextRecommendedAction: "Finish by reviewing Settings, Preferences, and Security.",
    annotations: [
      {
        id: "invite-btn",
        order: 1,
        label: "+ Invite Member",
        detail: "Issue a single-use email-bound workspace invitation.",
        xPct: 92.0,
        yPct: 18.2,
        wPct: 11.5,
        hPct: 5.8,
      },
      {
        id: "members-tbl",
        order: 2,
        label: "Team Members & Per-Project Scope",
        detail: "Manage roles (Owner/Admin/Editor/Viewer) and click Projects to scope access.",
        xPct: 58.0,
        yPct: 85.5,
        wPct: 76.0,
        hPct: 12.0,
      },
    ],
    practiceAction: {
      label: "Open Collaboration",
      description: "Inspect workspace members and permissions safely.",
      targetPath: "/app/team",
      safeNote: "Safe navigation â€” sends no invitations and changes no roles.",
    },
  },
  {
    id: "step-25-settings-security",
    sectionId: "settings-security",
    level: "advanced-usage",
    title: "Settings, Preferences & Account Security",
    routeLabel: "/app/settings",
    routePrefixes: ["/app/settings"],
    screenshotUrl: "/guide-screenshots/freelancer/25-settings-preferences.jpg",
    screenshotAlt: "Settings and Preferences showing Profile, Appearance, AI Preferences, Privacy, Notifications tabs and Password & Security card",
    whatThisScreenIs:
      "The account preferences and security hub organized across five tabs: **Profile**, **Appearance**, **AI Preferences**, **Privacy**, and **Notifications**, plus **Password & Security** and account deletion.",
    whyYouNeedIt:
      "Clarifies which settings are account-wide vs per-project (`Online Sarvam` vs `Offline Ollama` is always configured per project!) and secures your Supabase credentials.",
    keyControls: [
      {
        name: "Profile & Password & Security",
        purpose: "Updates your display name, avatar URL, active sign-out, or minimum 8-character Supabase password.",
      },
      {
        name: "Appearance & Notifications Tabs",
        purpose: "Adjusts local UI density (`comfortable` / `compact`) and notification toggles; Save Changes / Reset apply locally.",
      },
      {
        name: "AI Preferences Tab",
        purpose: "Explains global Online/Offline runtime status without requiring freelancers to paste API keys.",
      },
      {
        name: "Privacy Tab & Account Deletion",
        purpose: "Controls account privacy details and provides guarded permanent account cleanup.",
      },
    ],
    howToUseSteps: [
      "Switch across Profile, Appearance, AI Preferences, Privacy, and Notifications tabs on the left.",
      "In Profile, update Display Name or Avatar URL and click Save (or update password under Password & Security).",
      "Use Save Changes / Reset in the top bar for UI density and notification preferences.",
      "Review Account Settings anytime from the top-right profile menu as well.",
    ],
    prerequisites: ["Authenticated freelancer session."],
    whatHappensAfter:
      "Profile updates persist to Supabase `profiles`; password updates take effect on your Supabase session cleanly.",
    expectedResult:
      "Your BriefReady workspace is tailored, secure, and ready for full client delivery.",
    commonMistakes: [
      {
        mistake: "Searching AI Preferences to switch a project between Sarvam and Ollama.",
        resolution:
          "AI mode is configured independently **per project** inside Project Overview or Requirement Workspace â†’ Provider Config.",
      },
    ],
    nextRecommendedAction:
      "Mark this guide Complete, or jump back to any section anytime via the top-bar `?` icon.",
    annotations: [
      {
        id: "set-tabs",
        order: 1,
        label: "5 Settings Tabs",
        detail: "Switch between Profile, Appearance, AI Preferences, Privacy, and Notifications.",
        xPct: 28.2,
        yPct: 49.0,
        wPct: 19.0,
        hPct: 32.0,
      },
      {
        id: "set-save",
        order: 2,
        label: "Save Changes & Reset",
        detail: "Persist or reset workspace UI preferences cleanly.",
        xPct: 92.1,
        yPct: 19.2,
        wPct: 11.5,
        hPct: 5.8,
      },
    ],
    practiceAction: {
      label: "Open Settings",
      description: "Inspect your workspace settings and preferences.",
      targetPath: "/app/settings",
      safeNote: "Safe navigation â€” does not update profile or password fields.",
    },
  },
];

export function findBestGuideStepForPath(pathname: string): number {
  const clean = (pathname || "").toLowerCase();
  if (clean.startsWith("/app/dashboard")) return 0;
  if (clean.startsWith("/app/projects/") && clean.includes("/documents")) return 10;
  if (clean.startsWith("/app/projects/")) return 4;
  if (clean === "/app/projects") return 2;
  if (clean.startsWith("/app/history")) return 3;
  if (clean.startsWith("/app/workspace/")) return 5;
  if (clean.startsWith("/app/clarifications/")) return 7;
  if (clean.startsWith("/app/brief/")) return 8;
  if (clean.startsWith("/app/documents/") && clean.includes("/versions")) return 18;
  if (clean.startsWith("/app/documents")) return 10;
  if (clean.startsWith("/app/versions")) return 18;
  if (clean.startsWith("/app/templates/new") || clean.includes("/edit")) return 14;
  if (clean.startsWith("/app/templates")) return 12;
  if (clean.startsWith("/app/pdf-editor/doc_")) return 16;
  if (clean.startsWith("/app/pdf-editor")) return 15;
  if (clean.startsWith("/app/exports")) return 17;
  if (clean.startsWith("/app/marketplace/chat/")) return 21;
  if (clean === "/app/marketplace") return 19;
  if (clean.startsWith("/app/marketplace/")) return 20;
  if (clean.startsWith("/app/messages")) return 21;
  if (clean.startsWith("/app/profile")) return 22;
  if (clean.startsWith("/app/team")) return 23;
  if (clean.startsWith("/app/settings")) return 24;
  return 0;
}

