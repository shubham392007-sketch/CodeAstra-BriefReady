import type { GuideSection, GuideStep } from "../shared/guideTypes";

export const CLIENT_WELCOME_MESSAGE =
  "Welcome to BriefReady. Learn how to discover talented freelancers, publish opportunities and manage your collaborations.";

export const CLIENT_WORKFLOW_STAGES = [
  { id: "discover", label: "1. Discover Talent", detail: "Filter opt-in freelancers & portfolios", targetStepIndex: 2 },
  { id: "publish", label: "2. Publish Opportunity", detail: "Scope, skills, budget & attachments", targetStepIndex: 4 },
  { id: "review", label: "3. Review Applications", detail: "Clarify questions, shortlist or accept", targetStepIndex: 7 },
  { id: "chat", label: "4. Conversations", detail: "Synced Realtime threads & files", targetStepIndex: 9 },
  { id: "projects", label: "5. My Projects", detail: "Track active collaborations to delivery", targetStepIndex: 11 },
];

export const CLIENT_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "client-welcome",
    title: "Welcome to BriefReady Client Workspace",
    shortTitle: "Welcome",
    summary:
      "Understand your Client Workspace layout, navigation, and hiring lifecycle.",
  },
  {
    id: "client-dashboard",
    title: "Client Hiring Dashboard",
    shortTitle: "Dashboard",
    summary:
      "Track live KPIs, recommended next actions, recent applicants, and open listings.",
  },
  {
    id: "client-discover",
    title: "Discover Freelancers",
    shortTitle: "Marketplace",
    summary:
      "Search and filter opt-in freelancers by skills, specialization, availability, and BriefReady work.",
  },
  {
    id: "client-profiles-shortlist",
    title: "Freelancer Profiles & Shortlisting",
    shortTitle: "Profiles",
    summary:
      "Compare candidate portfolios, bookmark shortlist picks, view profiles, or message talent directly.",
  },
  {
    id: "client-create-opportunity",
    title: "Create & Publish Opportunities",
    shortTitle: "New Brief",
    summary:
      "Author structured scope briefs, budgets, timelines, and attachments cleanly.",
  },
  {
    id: "client-manage-opportunities",
    title: "Manage My Opportunities",
    shortTitle: "Opportunities",
    summary:
      "Organize Open, Draft, Paused, and Closed opportunities and track applicant counts.",
  },
  {
    id: "client-applications",
    title: "Review Applications",
    shortTitle: "Applications",
    summary:
      "Evaluate proposals, inspect suggested scope clarifications, and request changes or decide.",
  },
  {
    id: "client-shortlist-hire",
    title: "Shortlist & Hire Freelancers",
    shortTitle: "Shortlist",
    summary:
      "Compare shortlisted candidates cleanly before moving to a formal project acceptance.",
  },
  {
    id: "client-conversations",
    title: "Conversations & Collaboration",
    shortTitle: "Conversations",
    summary:
      "Communicate across pre-hire inquiries and accepted engagements using synced Realtime threads.",
  },
  {
    id: "client-projects",
    title: "My Projects",
    shortTitle: "My Projects",
    summary:
      "Manage accepted engagements and client-initiated projects across lifecycle statuses.",
  },
  {
    id: "client-profile",
    title: "Client Profile",
    shortTitle: "Profile",
    summary:
      "Build trust with complete organization identity, background, timezone, and visibility controls.",
  },
  {
    id: "client-settings",
    title: "Settings & Account Security",
    shortTitle: "Settings",
    summary:
      "Update your Supabase display identity, password, policy links, sign-out, and account lifecycle.",
  },
  {
    id: "client-complete-workflow",
    title: "Complete Hiring Workflow",
    shortTitle: "Full Flow",
    summary:
      "Connect every step from freelancer discovery and publishing to hiring and delivery tracking.",
  },
];

export const CLIENT_GUIDE_STEPS: GuideStep[] = [
  {
    id: "client-step-01-welcome-dashboard",
    sectionId: "client-welcome",
    level: "quick-start",
    title: "Welcome & Client Workspace Overview",
    routeLabel: "/client/dashboard",
    routePrefixes: ["/client/dashboard"],
    screenshotUrl: "/guide-screenshots/client/01-client-dashboard-overview.jpg",
    screenshotAlt:
      "BriefReady Client Hiring Dashboard showing sidebar navigation, KPI summary cards, and Recommended Next Actions",
    whatThisScreenIs:
      "Your Client Hiring Dashboard (`/client/dashboard`)â€”the command center of your Client Account connecting Freelancer Marketplace, Opportunities, Applications, Conversations, and My Projects.",
    whyYouNeedIt:
      "Shows live hiring numbers, recommended next steps, and one-click shortcuts before you publish a new brief or review proposals.",
    keyControls: [
      {
        name: "Sidebar Navigation & + New Opportunity CTA",
        purpose: "Moves smoothly between Overview, Hiring & Talent, Collaboration, and Account routes from any screen.",
      },
      {
        name: "6 KPI Summary Cards",
        purpose: "Tracks Total Opportunities (plus drafts), Active Opportunities (plus paused), Applications Received, Pending Review, Shortlisted count, and Active Projects (plus unread chats).",
      },
      {
        name: "Discover Freelancers & Create Opportunity Buttons",
        purpose: "Jumps directly into talent discovery or drafting a new structured project brief.",
      },
      {
        name: "Top Bar Notification Bell, Help (?) & Account Menu",
        purpose: "Opens unread message alerts, toggles this interactive Client Guide, or navigates to Profile/Settings.",
      },
    ],
    howToUseSteps: [
      "Check the six KPI cards along the top to see pending application decisions and unread messages.",
      "Review the Recommended Next Actions box for guided operational priorities (e.g., pending evaluations or projects ready to start).",
      "Use + New Opportunity in the sidebar anytime you want to start drafting a brief.",
      "Click the (?) icon in the top bar whenever you want contextual help for the exact screen you are viewing.",
    ],
    prerequisites: ["Authenticated BriefReady Client Account session."],
    whatHappensAfter:
      "Clicking any KPI action or top CTA opens the matching Client Workspace route while preserving your guide progress.",
    expectedResult:
      "Clear visibility over every active opportunity, pending proposal, and active collaboration.",
    commonMistakes: [
      {
        mistake: "Looking for Freelancer AI Requirement Workspace tools inside a Client Account.",
        resolution:
          "Client Accounts focus on hiring, opportunities, applications, messaging, and client-project trackingâ€”freelancers run separate AI requirement analysis inside their own `/app` workspace.",
      },
    ],
    nextRecommendedAction:
      "Scroll into Recent Applications and Active Opportunities on your Dashboard.",
    annotations: [
      {
        id: "cli-help",
        order: 1,
        label: "Client Guide (?)",
        detail: "Stays anchored in the top barâ€”open anytime for contextual walkthroughs without losing form data.",
        xPct: 86.2,
        yPct: 4.9,
        wPct: 3.2,
        hPct: 5.5,
      },
      {
        id: "cli-kpis",
        order: 2,
        label: "Hiring KPI Cards",
        detail: "Live counts for Total/Active Opportunities, Applications, Pending Review, Shortlisted, and Projects.",
        xPct: 58.0,
        yPct: 41.5,
        wPct: 76.0,
        hPct: 19.0,
      },
      {
        id: "cli-rec-actions",
        order: 3,
        label: "Recommended Next Actions",
        detail: "Highlights pending proposals and projects ready to move to active status.",
        xPct: 58.0,
        yPct: 61.5,
        wPct: 76.0,
        hPct: 16.0,
      },
      {
        id: "cli-top-ctas",
        order: 4,
        label: "Discover & Create Shortcuts",
        detail: "Jump immediately to Freelancer Marketplace or Create Opportunity.",
        xPct: 82.8,
        yPct: 24.8,
        wPct: 29.0,
        hPct: 6.5,
      },
    ],
    practiceAction: {
      label: "Open Client Dashboard",
      description: "Inspect live KPI cards and recommended actions.",
      targetPath: "/client/dashboard",
      safeNote: "Read-only navigation â€” does not create or alter any opportunity or application.",
    },
  },
  {
    id: "client-step-02-dashboard-activity",
    sectionId: "client-dashboard",
    level: "quick-start",
    title: "Dashboard Recent Applications & Active Listings",
    routeLabel: "/client/dashboard (Activity Feeds)",
    routePrefixes: ["/client/dashboard"],
    screenshotUrl: "/guide-screenshots/client/02-client-dashboard-activity.jpg",
    screenshotAlt:
      "Client Hiring Dashboard activity split view displaying Recent Applications on the left and Active Opportunities on the right",
    whatThisScreenIs:
      "The lower half of your Client Hiring Dashboard showing two side-by-side action feeds: **Recent Applications** (left) and **Active Opportunities** (right).",
    whyYouNeedIt:
      "Lets you triage brand-new freelancer proposals, inspect candidate skills, or edit/close open listings straight from the dashboard.",
    keyControls: [
      {
        name: "Recent Applications Card Actions",
        purpose: "Open View Application, inspect Profile, Shortlist, Request Changes, Accept, or Decline.",
      },
      {
        name: "View All â†’ / Manage â†’ Links",
        purpose: "Opens the complete Applications Inbox (`/client/applications`) or My Opportunities (`/client/opportunities`).",
      },
      {
        name: "Active Opportunities Quick Controls",
        purpose: "Click View, Edit, Applications (filtered to that opportunity), or Close directly on any listing.",
      },
    ],
    howToUseSteps: [
      "Review applicant headline, skill tags, and proposal preview in Recent Applications.",
      "Click View Application to inspect full proposal text and suggested scope questions before deciding.",
      "In Active Opportunities, check the application counter (`1 APPLICATION Â· DUE 18 AUG`) and click Applications to compare candidates.",
    ],
    prerequisites: ["At least one published opportunity or incoming proposal."],
    whatHappensAfter:
      "Decision buttons immediately update application states in Supabase; clicking Accept opens/creates the collaboration project.",
    expectedResult:
      "Fast hiring triage without hunting across multiple pages.",
    commonMistakes: [
      {
        mistake: "Clicking Accept on the summary card before reading suggested changes/clarifications.",
        resolution:
          "Click View Application first so you inspect all clarifying questions and delivery terms.",
      },
    ],
    nextRecommendedAction:
      "Explore Freelancer Marketplace to proactively discover vetted freelancers.",
    annotations: [
      {
        id: "cli-recent-apps",
        order: 1,
        label: "Recent Applications Feed",
        detail: "Inspect incoming proposals, View Application, inspect Profile, Shortlist, Request Changes, Accept, or Decline.",
        xPct: 41.2,
        yPct: 48.0,
        wPct: 43.0,
        hPct: 74.0,
      },
      {
        id: "cli-app-decisions",
        order: 2,
        label: "Inline Decision Bar",
        detail: "Shortlist for comparison, Request Changes, Accept to hire, or Decline.",
        xPct: 35.8,
        yPct: 47.8,
        wPct: 28.0,
        hPct: 5.5,
      },
      {
        id: "cli-active-opps",
        order: 3,
        label: "Active Opportunities Feed",
        detail: "Track live listings with View, Edit, Applications, and Close shortcuts.",
        xPct: 81.2,
        yPct: 52.0,
        wPct: 32.0,
        hPct: 76.0,
      },
    ],
    practiceAction: {
      label: "Go to Dashboard",
      description: "Scroll your dashboard activity feeds safely.",
      targetPath: "/client/dashboard",
      safeNote: "Safe navigation â€” triggers no application or opportunity mutations.",
    },
  },
  {
    id: "client-step-03-discover-filters",
    sectionId: "client-discover",
    level: "explore-features",
    title: "Search & Filter Freelancers",
    routeLabel: "/client/marketplace",
    routePrefixes: ["/client/marketplace"],
    screenshotUrl: "/guide-screenshots/client/03-freelancer-marketplace-filters.jpg",
    screenshotAlt:
      "Freelancer Marketplace displaying keyword search, skill filter, specialization, sort order, experience, availability, location, and Has BriefReady work filters",
    whatThisScreenIs:
      "The **Freelancer Marketplace** (`/client/marketplace`) search and filter console surfacing only freelancers who have explicitly opted in to client discoverability.",
    whyYouNeedIt:
      "Lets you evaluate talent proactively by exact domain, skill stack, experience level, availability, location, and BriefReady portfolio activity before you post or invite.",
    keyControls: [
      {
        name: "Search Name / Headline / Bio & Filter by Skill",
        purpose: "Matches freelancer titles, specialties, biographies, and comma-separated skills.",
      },
      {
        name: "Specialization & Sort Dropdowns",
        purpose: "Filters by discipline category and sorts by Recently Updated or relevance.",
      },
      {
        name: "Experience, Availability, Location & Has BriefReady Work",
        purpose: "Narrows candidates by experience keywords, availability status, location preferences, or active BriefReady work history.",
      },
      {
        name: "Shortlisted & Post Opportunity Header Buttons",
        purpose: "Opens `/client/shortlisted` or starts `/client/opportunities/new` cleanly.",
      },
    ],
    howToUseSteps: [
      "Enter a role keyword or technology (e.g., React, Operations, Legal) in Search or Filter by skill.",
      "Narrow results using Specialization, Experience, Availability, and Location dropdowns.",
      "Check Has BriefReady work to prioritize freelancers actively structuring client briefs inside BriefReady.",
      "Click Reset Filters anytime to return to the full opt-in directory.",
    ],
    prerequisites: ["Authenticated Client Account."],
    whatHappensAfter:
      "Cards update dynamically below the filter panel showing exact matching freelancer counts (`AVAILABLE FREELANCERS`).",
    expectedResult:
      "A focused list of relevant freelancers tailored to your project requirements.",
    commonMistakes: [
      {
        mistake: "Assuming every BriefReady freelancer appears automatically.",
        resolution:
          "Discovery respects freelancer opt-in privacy settings (`Allow client to see profile` inside My Freelancer Profile).",
      },
    ],
    nextRecommendedAction:
      "Inspect individual Freelancer Cards to open profiles, shortlist, or message talent.",
    annotations: [
      {
        id: "mkt-search-row",
        order: 1,
        label: "Name, Bio & Skill Filters",
        detail: "Search freelancer names, headlines, and bio keywords or filter by exact skills.",
        xPct: 58.0,
        yPct: 35.5,
        wPct: 76.0,
        hPct: 7.0,
      },
      {
        id: "mkt-secondary-filters",
        order: 2,
        label: "Experience, Availability, Location & BriefReady Work",
        detail: "Combine availability, location, and Has BriefReady work criteria or click Reset Filters.",
        xPct: 58.0,
        yPct: 42.0,
        wPct: 76.0,
        hPct: 7.0,
      },
      {
        id: "mkt-header-btns",
        order: 3,
        label: "Shortlisted & Post Opportunity",
        detail: "Jump to saved candidates or publish a new project opportunity.",
        xPct: 85.8,
        yPct: 22.0,
        wPct: 24.0,
        hPct: 7.0,
      },
    ],
    practiceAction: {
      label: "Browse Freelancers",
      description: "Explore the live Freelancer Marketplace filters.",
      targetPath: "/client/marketplace",
      safeNote: "Safe navigation â€” browsing does not invite or message anyone.",
    },
  },
  {
    id: "client-step-04-freelancer-cards-profiles",
    sectionId: "client-profiles-shortlist",
    level: "explore-features",
    title: "Evaluate Freelancer Cards, Profiles & Bookmarking",
    routeLabel: "/client/marketplace & /client/freelancers/:id",
    routePrefixes: ["/client/marketplace", "/client/freelancers/"],
    screenshotUrl: "/guide-screenshots/client/04-freelancer-marketplace-cards.jpg",
    screenshotAlt:
      "Freelancer profile cards showing experience, availability, location, skill tags, GitHub/LinkedIn portfolio links, BriefReady projects count, Bookmark button, View Profile, and Message",
    whatThisScreenIs:
      "Detailed Freelancer Marketplace cards connecting straight into each candidate's full profile view (`/client/freelancers/:id`), private Shortlist bookmarking, and direct messaging.",
    whyYouNeedIt:
      "Lets you inspect skills, bio, portfolio URLs (`GitHub`, `LinkedIn`), and BriefReady work counts side by side before inviting or hiring.",
    keyControls: [
      {
        name: "Bookmark Icon (Top-Right of Card)",
        purpose: "Adds or removes the freelancer from Shortlisted Freelancers (`/client/shortlisted`) privately.",
      },
      {
        name: "GitHub / LinkedIn / Portfolio Links",
        purpose: "Opens external portfolio links provided by the freelancer in a new tab.",
      },
      {
        name: "View Profile (`/client/freelancers/:id`)",
        purpose: "Opens full biography, experience, hourly rate (when provided), opt-in BriefReady portfolio projects, and Invite to Opportunity button.",
      },
      {
        name: "Message",
        purpose: "Starts or opens a private conversation thread (`/client/conversations/:id`) directly with that freelancer.",
      },
    ],
    howToUseSteps: [
      "Compare headline, experience, availability, location, and skill badges across cards.",
      "Click the Bookmark icon on top contenders to save them into Shortlisted Freelancers.",
      "Click View Profile (`/client/freelancers/:id`) to inspect full background and opt-in BriefReady work.",
      "Click Message to ask availability questions or discuss scope before creating/publishing an opportunity.",
    ],
    prerequisites: ["At least one visible opt-in freelancer card."],
    whatHappensAfter:
      "Bookmarking updates your Shortlisted counter immediately; View Profile also lets you trigger Invite to Opportunity (`/client/opportunities/new?invite=...`).",
    expectedResult:
      "Strong shortlist of vetted freelancers ready for direct invite or application comparison.",
    commonMistakes: [
      {
        mistake: "Assuming external portfolio links are automatically verified by BriefReady.",
        resolution:
          "Review GitHub/LinkedIn links manuallyâ€”BriefReady validates HTTP/HTTPS format, not third-party ownership.",
      },
    ],
    nextRecommendedAction:
      "Move on to Create Opportunity to publish a structured project brief.",
    annotations: [
      {
        id: "card-bookmark",
        order: 1,
        label: "Bookmark / Shortlist Toggle",
        detail: "Save promising freelancers to Shortlisted Freelancers privately.",
        xPct: 42.0,
        yPct: 37.8,
        wPct: 4.5,
        hPct: 7.0,
      },
      {
        id: "card-portfolio",
        order: 2,
        label: "Portfolio Links & BriefReady Work",
        detail: "Inspect GitHub, LinkedIn, external portfolio links, and BriefReady project count.",
        xPct: 31.0,
        yPct: 83.8,
        wPct: 22.0,
        hPct: 7.5,
      },
      {
        id: "card-view-prof",
        order: 3,
        label: "View Profile (/client/freelancers/:id)",
        detail: "Open full freelancer background, skills, portfolio, and Invite CTA.",
        xPct: 28.2,
        yPct: 91.2,
        wPct: 16.0,
        hPct: 6.5,
      },
      {
        id: "card-message",
        order: 4,
        label: "Message Freelancer",
        detail: "Open a direct private conversation inside Conversations.",
        xPct: 39.8,
        yPct: 91.2,
        wPct: 8.5,
        hPct: 6.5,
      },
    ],
    practiceAction: {
      label: "Compare Freelancer Cards",
      description: "Inspect discoverable talent on Freelancer Marketplace.",
      targetPath: "/client/marketplace",
      safeNote: "Safe navigation â€” does not bookmark or message anyone automatically.",
    },
  },
  {
    id: "client-step-05-create-opp-scope",
    sectionId: "client-create-opportunity",
    level: "quick-start",
    title: "Create Opportunity: Core Details & Scope",
    routeLabel: "/client/opportunities/new",
    routePrefixes: ["/client/opportunities/new", "/client/opportunities/"],
    screenshotUrl: "/guide-screenshots/client/06-create-opportunity-details.jpg",
    screenshotAlt:
      "Create Opportunity form displaying Opportunity Title, Project Type, Project Category, Short Description, and Detailed Project Requirements",
    whatThisScreenIs:
      "Top section of **Create Opportunity** (`/client/opportunities/new`, or `/client/opportunities/:id/edit` when editing) where you define clear project identity and deliverables.",
    whyYouNeedIt:
      "Clear requirements attract accurate freelancer proposals, reduce back-and-forth guessing, and surface realistic estimates from day one.",
    keyControls: [
      {
        name: "Opportunity Title (Required to Publish)",
        purpose: "Concise headline shown in the Marketplace and Applications Inbox.",
      },
      {
        name: "Project Type & Project Category",
        purpose: "Categorizes your project (e.g., Software development, Business & Operations, Legal, Design) for Marketplace filtering.",
      },
      {
        name: "Short Description *",
        purpose: "A crisp 1â€“2 sentence overview displayed directly on Marketplace cards.",
      },
      {
        name: "Detailed Project Requirements *",
        purpose: "Full breakdown of deliverables, constraints, integrations, and acceptance criteria.",
      },
    ],
    howToUseSteps: [
      "Enter a clear Opportunity Title specifying the core deliverable.",
      "Choose Project Type and refine Project Category so specialist freelancers find your listing.",
      "Write a concise Short Description summarizing the goal for card previews.",
      "List concrete deliverables, constraints, and acceptance expectations in Detailed Project Requirements (new drafts autosave automatically as you type).",
    ],
    prerequisites: ["Authenticated Client Account."],
    whatHappensAfter:
      "Draft autosaves protect your work in progress; scroll down next to configure Skills, Budget, Timeline, Location, and Attachments.",
    expectedResult:
      "A clear, actionable scope ready for freelancer estimation.",
    commonMistakes: [
      {
        mistake: "Leaving Detailed Project Requirements vague (`Need an app soon`).",
        resolution:
          "Include target deliverables, tech/domain constraints, and expected acceptance criteria so proposals stay relevant.",
      },
    ],
    nextRecommendedAction:
      "Complete Skills, Budget, Timeline, and Publish controls below.",
    annotations: [
      {
        id: "opp-title",
        order: 1,
        label: "Opportunity Title",
        detail: "Required before publishing; keep concise and outcome-focused.",
        xPct: 58.0,
        yPct: 40.2,
        wPct: 74.0,
        hPct: 7.0,
      },
      {
        id: "opp-type-cat",
        order: 2,
        label: "Project Type & Category",
        detail: "Powers Marketplace discovery filters for freelancers.",
        xPct: 58.0,
        yPct: 50.5,
        wPct: 74.0,
        hPct: 8.5,
      },
      {
        id: "opp-short-desc",
        order: 3,
        label: "Short Description *",
        detail: "Appears as the 1â€“2 sentence preview on Marketplace opportunity cards.",
        xPct: 58.0,
        yPct: 61.5,
        wPct: 74.0,
        hPct: 7.5,
      },
      {
        id: "opp-detailed-reqs",
        order: 4,
        label: "Detailed Project Requirements *",
        detail: "Explain deliverables, technical or creative constraints, integrations, and expectations.",
        xPct: 58.0,
        yPct: 78.5,
        wPct: 74.0,
        hPct: 20.0,
      },
    ],
    practiceAction: {
      label: "Open Create Opportunity",
      description: "Inspect the opportunity form cleanly.",
      targetPath: "/client/opportunities/new",
      safeNote: "Safe navigation â€” does not publish an opportunity unless you click Publish.",
    },
  },
  {
    id: "client-step-06-create-opp-publish",
    sectionId: "client-create-opportunity",
    level: "complete-workflow",
    title: "Create Opportunity: Skills, Budget, Attachments & Publish",
    routeLabel: "/client/opportunities/new (Budget & Actions)",
    routePrefixes: ["/client/opportunities/new", "/client/opportunities/"],
    screenshotUrl: "/guide-screenshots/client/07-create-opportunity-budget-publish.jpg",
    screenshotAlt:
      "Bottom of Create Opportunity showing Skill tags, Experience, Budget Type, Currency, Summary, Timeline, Work Preference, Location, Attachments, Save as Draft, and Publish Opportunity",
    whatThisScreenIs:
      "The second half of **Create Opportunity** governing required skills, experience expectations, budget parameters, timeline, work preference, location, attachments, and Draft vs Publish actions.",
    whyYouNeedIt:
      "Transparent budget, timeline, and supporting files let qualified freelancers confirm feasibility before applying.",
    keyControls: [
      {
        name: "Required Skills Tags & Experience Expectations",
        purpose: "Add comma-separated or custom tags (`+ Add`) and pick Junior / Mid-level / Senior expectations.",
      },
      {
        name: "Budget Type, Currency, Summary & Min/Max",
        purpose: "Sets Fixed Budget or Hourly/Milestone style, currency (`INR` / `USD` / etc.), display summary (`*`), and optional min/max numbers.",
      },
      {
        name: "Expected Timeline *, Target Deadline & Work Preference / Location",
        purpose: "Specifies estimated duration (`4-6 weeks`), optional target date, Remote / Hybrid / Onsite preference, and location context.",
      },
      {
        name: "Attachments (Up to 5 files Â· Max 10 MB each)",
        purpose: "Accepts `.pdf`, `.docx`, `.txt`, `.png`, `.jpg` scope briefs or wireframes.",
      },
      {
        name: "Save as Draft vs Publish Opportunity",
        purpose: "Save as Draft keeps the listing private in My Opportunities -> Drafts (freelancers cannot see it); Publish Opportunity sets status to `OPEN` on the public Freelancer Marketplace.",
      },
    ],
    howToUseSteps: [
      "Add Required Skills tags and set Experience Expectations.",
      "Choose Budget Type and Currency, then complete Budget Summary and Expected Timeline.",
      "Attach up to 5 reference documents (PDF, DOCX, TXT, PNG, or JPG up to 10 MB each) if helpful.",
      "Click Save as Draft if still iterating internally, or click Publish Opportunity to make it live (`OPEN`) for freelancers immediately.",
    ],
    prerequisites: [
      "Required starred fields (`Opportunity Title`, `Project Type`, `Short Description`, `Detailed Project Requirements`, `Budget Summary`, `Expected Timeline`) completed before publishing.",
    ],
    whatHappensAfter:
      "**Save as Draft** stores a private `draft` record invisible to freelancers; **Publish Opportunity** makes the listing `OPEN` in Marketplace so freelancers can inspect it and submit applications.",
    expectedResult:
      "Navigates cleanly to your opportunity detail page or My Opportunities list reflecting the saved `DRAFT` or `OPEN` status.",
    commonMistakes: [
      {
        mistake: "Assuming a saved Draft is visible to freelancers if you share the link.",
        resolution:
          "Drafts remain private (`draft`) inside My Opportunities until you explicitly click Publish Opportunity.",
      },
    ],
    nextRecommendedAction:
      "Manage Open, Draft, Paused, and Closed opportunities in My Opportunities.",
    annotations: [
      {
        id: "opp-skills",
        order: 1,
        label: "Skills & Experience",
        detail: "Add skill tags (+ Add) and select expected freelancer seniority.",
        xPct: 58.0,
        yPct: 12.5,
        wPct: 74.0,
        hPct: 14.0,
      },
      {
        id: "opp-budget-time",
        order: 2,
        label: "Budget, Timeline & Location",
        detail: "Set budget type, currency, summary, min/max range, timeline, work preference, and location.",
        xPct: 58.0,
        yPct: 44.5,
        wPct: 74.0,
        hPct: 30.0,
      },
      {
        id: "opp-attach",
        order: 3,
        label: "Attachments Dropzone",
        detail: "Attach up to 5 scope briefs, wireframes, or specs (PDF/DOCX/TXT/PNG/JPG, max 10 MB/file).",
        xPct: 58.0,
        yPct: 74.5,
        wPct: 74.0,
        hPct: 16.0,
      },
      {
        id: "opp-publish",
        order: 4,
        label: "Save as Draft vs Publish Opportunity",
        detail: "Draft stays private to you; Publish Opportunity makes the listing live (OPEN) in Freelancer Marketplace.",
        xPct: 81.0,
        yPct: 90.0,
        wPct: 30.0,
        hPct: 7.5,
      },
    ],
  },
  {
    id: "client-step-07-my-opportunities",
    sectionId: "client-manage-opportunities",
    level: "complete-workflow",
    title: "Manage My Opportunities (Open, Drafts, Paused, Closed)",
    routeLabel: "/client/opportunities",
    routePrefixes: ["/client/opportunities"],
    screenshotUrl: "/guide-screenshots/client/05-my-opportunities.jpg",
    screenshotAlt:
      "My Opportunities management page with All/Open/Drafts/Paused/Closed filter tabs, search, sort, and View/Edit/Pause/Close controls",
    whatThisScreenIs:
      "Your opportunity lifecycle manager (`/client/opportunities`) displaying every listing you have drafted, published, paused, or closed along with live application counts.",
    whyYouNeedIt:
      "Gives you control over marketplace visibilityâ€”temporarily pause listings when reviewing a large batch of applicants, edit scope anytime, or close filled roles.",
    keyControls: [
      {
        name: "Lifecycle Tabs (All / Open / Drafts / Paused / Closed)",
        purpose: "Filters listings instantly across every lifecycle status.",
      },
      {
        name: "Search & Sort Dropdown",
        purpose: "Finds opportunities by title, skill tags, or category.",
      },
      {
        name: "View & Edit (`/client/opportunities/:id` & `/edit`)",
        purpose: "Inspects full listing details, attachments, and applicants, or modifies scope.",
      },
      {
        name: "Pause / Resume & Close Buttons",
        purpose: "`Pause` hides the listing from new applications while preserving existing applicants (`Resume` re-opens it); `Close` marks recruitment finished.",
      },
    ],
    howToUseSteps: [
      "Filter by Open, Drafts, Paused, or Closed along the top pill bar.",
      "Monitor live application and pending-review counts on each opportunity card.",
      "Click View to inspect attachments and applicants (`/client/opportunities/:id`) or Edit to refine scope.",
      "Click Pause to temporarily stop incoming proposals or Close once a freelancer is hired.",
    ],
    prerequisites: ["At least one created opportunity (draft or published)."],
    whatHappensAfter:
      "Paused listings stop appearing as open for new applicants (`Reopen` restores `OPEN` visibility); Closed opportunities remain archived for reference without deleting existing applications or projects.",
    expectedResult:
      "Clean lifecycle hygiene across active, paused, draft, and completed hiring searches.",
    commonMistakes: [
      {
        mistake: "Looking for unfinished drafts inside Open or Closed tabs.",
        resolution:
          "Switch to the Drafts tabâ€”unsaved/unpublished drafts are stored privately there.",
      },
    ],
    nextRecommendedAction:
      "Open Applications Inbox to evaluate submitted freelancer proposals.",
    annotations: [
      {
        id: "myopp-tabs",
        order: 1,
        label: "Lifecycle Filter Tabs",
        detail: "Switch cleanly between All, Open, Drafts, Paused, and Closed opportunities.",
        xPct: 36.2,
        yPct: 35.8,
        wPct: 34.0,
        hPct: 6.0,
      },
      {
        id: "myopp-search",
        order: 2,
        label: "Search & Sort Bar",
        detail: "Filter owned listings by title, skill tags, or category.",
        xPct: 82.8,
        yPct: 35.8,
        wPct: 27.0,
        hPct: 6.0,
      },
      {
        id: "myopp-actions",
        order: 3,
        label: "View / Edit / Pause / Close Controls",
        detail: "Inspect full details, edit scope, pause incoming proposals, or close recruitment.",
        xPct: 32.2,
        yPct: 88.2,
        wPct: 24.5,
        hPct: 6.5,
      },
    ],
    practiceAction: {
      label: "Open My Opportunities",
      description: "Inspect your Open, Drafts, Paused, and Closed listings.",
      targetPath: "/client/opportunities",
      safeNote: "Safe navigation â€” does not pause, close, or publish any listing.",
    },
  },
  {
    id: "client-step-08-applications-inbox",
    sectionId: "client-applications",
    level: "quick-start",
    title: "Review Applications & Acceptance Workflow",
    routeLabel: "/client/applications",
    routePrefixes: ["/client/applications"],
    screenshotUrl: "/guide-screenshots/client/08-applications-inbox.jpg",
    screenshotAlt:
      "Applications Inbox with status filters, applicant summary, proposal preview, Suggested Changes/Questions, Chat, Evaluate, Shortlist, Request Changes, Accept, and Decline",
    whatThisScreenIs:
      "Your central **Applications Inbox** (`/client/applications` and detail view `/client/applications/:id`) for evaluating every incoming proposal, suggested clarification, and shared freelancer profile.",
    whyYouNeedIt:
      "Keeps proposals, freelancer clarifying questions (`Suggested changes`), shared portfolio access, and structured hiring decisions organized in one auditable inbox.",
    keyControls: [
      {
        name: "Status Filters & Opportunity Selector",
        purpose: "Filters applicants across All, Pending Review, Shortlisted, Changes Requested, Accepted, and Declinedâ€”and scopes to a single opportunity.",
      },
      {
        name: "Evaluate (`/client/applications/:id`) & Chat",
        purpose: "Opens full candidate evaluation alongside skills and portfolio, or opens their linked application thread in Conversations.",
      },
      {
        name: "Shortlist & Request Changes",
        purpose: "Shortlist saves candidate under Shortlisted (`shortlisted` status); Request Changes sends feedback back to the freelancer before hiring.",
      },
      {
        name: "Accept & Decline Decisions",
        purpose: "Decline notifies cleanly and locks rejection; **Accept** finalizes hiring and automatically creates a linked **client engagement record (`client_projects`)** in My Projects.",
      },
    ],
    howToUseSteps: [
      "Filter by Pending Review or pick a specific opportunity from the dropdown.",
      "Read both the freelancer's proposal approach and their Suggested Changes / clarifying questions.",
      "Click Chat to clarify details first, or Evaluate for full profile/skill review.",
      "Important: When you click **Accept**, BriefReady creates a linked collaboration record inside your **My Projects** (`/client/projects`) and updates the conversationâ€”the freelancer accesses this engagement there, and must separately create their own Freelancer AI Workspace project (`/app/projects`) if they want to run Sarvam/Ollama requirement extraction.",
    ],
    prerequisites: ["At least one published opportunity receiving applications."],
    whatHappensAfter:
      "Status updates immediately (`shortlisted`, `changes_requested`, `accepted`, or `declined`); `accepted` provisions a tracked `client_projects` engagement.",
    expectedResult:
      "Auditable hiring decisions with automatic project handoff inside My Projects.",
    commonMistakes: [
      {
        mistake: "Assuming accepting an application automatically creates an AI BriefReady project in the freelancer's `/app/projects` dashboard.",
        resolution:
          "Accepting creates the `client_projects` collaboration record shared via My Projects & Conversations; freelancers create a separate `/app/projects` AI workspace when running extraction.",
      },
    ],
    nextRecommendedAction:
      "Compare saved candidates cleanly inside Shortlisted Freelancers.",
    annotations: [
      {
        id: "app-filters",
        order: 1,
        label: "Status & Opportunity Filters",
        detail: "Switch across Pending Review, Shortlisted, Changes Requested, Accepted, Declined, or per opportunity.",
        xPct: 58.0,
        yPct: 39.2,
        wPct: 76.0,
        hPct: 12.5,
      },
      {
        id: "app-chat-eval",
        order: 2,
        label: "Chat & Evaluate Buttons",
        detail: "Jump into the applicant conversation or open full evaluation details (/client/applications/:id).",
        xPct: 89.2,
        yPct: 56.2,
        wPct: 14.5,
        hPct: 6.5,
      },
      {
        id: "app-suggested",
        order: 3,
        label: "Proposal & Suggested Changes",
        detail: "Review the freelancer's execution plan and clarifying scope questions carefully.",
        xPct: 58.0,
        yPct: 73.5,
        wPct: 74.0,
        hPct: 24.0,
      },
      {
        id: "app-decision-bar",
        order: 4,
        label: "Shortlist / Request Changes / Accept / Decline",
        detail: "Accepting locks the decision and creates a linked engagement record in My Projects.",
        xPct: 34.4,
        yPct: 92.2,
        wPct: 27.5,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "Open Applications Inbox",
      description: "Inspect incoming freelancer proposals and statuses.",
      targetPath: "/client/applications",
      safeNote: "Safe navigation â€” does not accept, decline, or shortlist any applicant.",
    },
  },
  {
    id: "client-step-09-shortlisted",
    sectionId: "client-shortlist-hire",
    level: "explore-features",
    title: "Shortlisted Freelancers & Final Selection",
    routeLabel: "/client/shortlisted",
    routePrefixes: ["/client/shortlisted"],
    screenshotUrl: "/guide-screenshots/client/09-shortlisted-freelancers.jpg",
    screenshotAlt:
      "Shortlisted Freelancers workspace showing Browse Freelancers, Explore Talent, and Review Applications navigation controls",
    whatThisScreenIs:
      "Your focused **Shortlisted Freelancers** hub (`/client/shortlisted`) uniting candidates bookmarked from Freelancer Marketplace or shortlisted from incoming Applications.",
    whyYouNeedIt:
      "Gives you a quiet comparison staging area before clicking final Acceptâ€”keeping exploration separate from commitment.",
    keyControls: [
      {
        name: "Browse Freelancers / Explore Talent",
        purpose: "Returns to Freelancer Marketplace when you want to add more shortlisted candidates.",
      },
      {
        name: "Review Applications",
        purpose: "Returns directly to Applications Inbox to inspect proposals or finalize an Accept decision.",
      },
      {
        name: "Candidate Card Actions (When Populated)",
        purpose: "Inspect full profile, return to linked application details, message candidate, or remove from shortlist.",
      },
    ],
    howToUseSteps: [
      "Bookmark standout freelancers in Marketplace or click Shortlist inside Applications Inbox.",
      "Open Shortlisted Freelancers to review and compare finalists in one list.",
      "Remove candidates who no longer fit, or open their profile/application to confirm scope and click Accept.",
      "Remember the key distinction: **Shortlisting** is a private, reversible evaluation step; **Accepting** an application formally initiates the collaboration in My Projects.",
    ],
    prerequisites: ["Authenticated Client Account."],
    whatHappensAfter:
      "When candidates are present, removing a shortlist item only removes it from this list without declining any application; moving to Applications lets you finalize hiring.",
    expectedResult:
      "Confident final hiring decision backed by clear candidate comparison.",
    commonMistakes: [
      {
        mistake: "Thinking Shortlisting automatically notifies the freelancer or starts the project.",
        resolution:
          "Shortlisting is purely for your private candidate comparisonâ€”to hire someone, message them and click Accept on their application.",
      },
    ],
    nextRecommendedAction:
      "Communicate directly with shortlisted or hired talent inside Conversations.",
    annotations: [
      {
        id: "short-browse",
        order: 1,
        label: "Browse Freelancers Shortcut",
        detail: "Jump back into Freelancer Marketplace to bookmark more candidates.",
        xPct: 90.8,
        yPct: 22.0,
        wPct: 14.5,
        hPct: 6.5,
      },
      {
        id: "short-ctas",
        order: 2,
        label: "Explore Talent & Review Applications",
        detail: "Navigate between Marketplace discovery and Applications evaluation (shown when shortlist is empty).",
        xPct: 58.6,
        yPct: 55.8,
        wPct: 24.5,
        hPct: 8.5,
      },
    ],
    practiceAction: {
      label: "Open Shortlisted Freelancers",
      description: "Inspect your shortlisted candidate stage.",
      targetPath: "/client/shortlisted",
      safeNote: "Safe navigation â€” makes no modifications to shortlist entries.",
    },
  },
  {
    id: "client-step-10-conversations-inbox",
    sectionId: "client-conversations",
    level: "complete-workflow",
    title: "Conversations: Thread Inbox, Search & Sync Status",
    routeLabel: "/client/conversations",
    routePrefixes: ["/client/conversations"],
    screenshotUrl: "/guide-screenshots/client/10-conversations-inbox.jpg",
    screenshotAlt:
      "Conversations workspace displaying Connected badge, thread search, All/Unread/Archived filters, Application and Project thread badges, and message history",
    whatThisScreenIs:
      "Your unified **Conversations** inbox (`/client/conversations` & `/client/conversations/:id`) linking direct Marketplace inquiries, pre-hire Application chats, and active Project collaborations.",
    whyYouNeedIt:
      "Keeps scope discussions, timeline confirmations, and milestone check-ins searchable and attached to the exact opportunity or project.",
    keyControls: [
      {
        name: "Connected Badge & Thread Context Tags",
        purpose: "Confirms active Supabase Realtime channel synchronization (`postgres_changes`, presence tracking, and typing indicators) paired with REST hydration; tags threads clearly as `Application` or `Project`.",
      },
      {
        name: "Search & All / Unread / Archived Tabs",
        purpose: "Filters conversations quickly by freelancer name, thread title, unread status, or archived threads.",
      },
      {
        name: "Thread Toolbar (Search Messages / Mute / Archive / Details)",
        purpose: "Searches within a thread, toggles notifications, archives completed threads, or opens the Context Details panel.",
      },
    ],
    howToUseSteps: [
      "Switch between All, Unread, and Archived tabs or search by freelancer/project name on the left.",
      "Notice the `Application` vs `Project` badge under each thread to spot active engagements instantly.",
      "Click any conversation to read full message history with delivery/read timestamps.",
      "Use the top-right Details button (`i Details`) to inspect linked opportunity/project metadata.",
    ],
    prerequisites: ["At least one direct inquiry, application chat, or accepted project conversation."],
    whatHappensAfter:
      "Messages sync via Supabase Realtime channels with REST persistence in PostgreSQL; unread counts clear automatically as you read a thread.",
    expectedResult:
      "Organized, persistent client-freelancer communication before and after hiring.",
    commonMistakes: [
      {
        mistake: "Assuming deleted/old conversations are gone forever when clicking Archive.",
        resolution:
          "Archived threads stay preserved safely under the `Archived` filter tab.",
      },
    ],
    nextRecommendedAction:
      "Inspect the message composer, keyboard shortcuts, and attachments next.",
    annotations: [
      {
        id: "conv-connected",
        order: 1,
        label: "Connected Realtime Status",
        detail: "Powered by Supabase Realtime channels (postgres_changes & presence) with REST fallback.",
        xPct: 36.2,
        yPct: 34.4,
        wPct: 6.8,
        hPct: 4.5,
      },
      {
        id: "conv-filters",
        order: 2,
        label: "Thread Search & All / Unread / Archived",
        detail: "Filter inbox threads by person, keyword, unread status, or archive.",
        xPct: 29.8,
        yPct: 42.0,
        wPct: 19.5,
        hPct: 10.5,
      },
      {
        id: "conv-badges",
        order: 3,
        label: "Application vs Project Context Tags",
        detail: "Clearly distinguishes pre-hire Application chats from active Project collaborations.",
        xPct: 29.8,
        yPct: 56.5,
        wPct: 19.5,
        hPct: 16.5,
      },
      {
        id: "conv-details",
        order: 4,
        label: "Thread Search, Mute, Archive & Details",
        detail: "Search inside messages, mute alerts, archive thread, or open linked Details.",
        xPct: 89.6,
        yPct: 34.8,
        wPct: 14.0,
        hPct: 5.5,
      },
    ],
    practiceAction: {
      label: "Open Conversations",
      description: "Browse your client-freelancer conversation inbox.",
      targetPath: "/client/conversations",
      safeNote: "Safe navigation â€” does not send, delete, or archive any message.",
    },
  },
  {
    id: "client-step-11-conversations-composer",
    sectionId: "client-conversations",
    level: "explore-features",
    title: "Conversations: Messaging, Attachments & Shortcuts",
    routeLabel: "/client/conversations/:id (Composer)",
    routePrefixes: ["/client/conversations/"],
    screenshotUrl: "/guide-screenshots/client/11-conversations-composer.jpg",
    screenshotAlt:
      "Conversations bottom composer bar showing file attachment paperclip, microphone voice note, emoji picker, message box with Enter/Shift+Enter hint, and Send button",
    whatThisScreenIs:
      "The interactive message composer at the bottom of **Conversations** (`/client/conversations/:id`) supporting text, multi-line formatting, file attachments, voice notes, and emoji reactions.",
    whyYouNeedIt:
      "Makes it effortless to share follow-up scope briefs, respond to freelancer clarification questions, and maintain clear written agreements.",
    keyControls: [
      {
        name: "Paperclip Attachment Button",
        purpose: "Uploads supported documents or reference images directly into the thread.",
      },
      {
        name: "Microphone Voice Note & Emoji Picker",
        purpose: "Records quick audio notes or inserts clean emojis alongside message reactions.",
      },
      {
        name: "Message Composer (`Enter` to Send / `Shift+Enter` for Newline)",
        purpose: "Lets you compose structured multi-paragraph scope replies comfortably before clicking Send.",
      },
    ],
    howToUseSteps: [
      "Click the message composer and type your reply (`Shift+Enter` inserts clean line breaks for multi-point scope confirmations).",
      "Click the Paperclip icon if you want to send updated brief PDFs, DOCX files, or reference images.",
      "Press `Enter` (or click Send) to deliver the message into the thread with read-receipt tracking.",
    ],
    prerequisites: ["An active selected conversation thread."],
    whatHappensAfter:
      "Your message saves to PostgreSQL and displays delivered/read checkmark indicators once received by the freelancer.",
    expectedResult:
      "Clear written scope decisions and attachments synced in one conversation timeline.",
    commonMistakes: [
      {
        mistake: "Pressing Enter accidentally when trying to add a second paragraph.",
        resolution:
          "Use `Shift+Enter` for a new line and press plain `Enter` only when ready to send.",
      },
    ],
    nextRecommendedAction:
      "Track accepted collaborations and client-initiated projects inside My Projects.",
    annotations: [
      {
        id: "comp-attach",
        order: 1,
        label: "Attach Files & Voice / Emoji Tools",
        detail: "Attach reference documents, record voice notes, or insert emojis.",
        xPct: 45.4,
        yPct: 92.8,
        wPct: 9.0,
        hPct: 6.0,
      },
      {
        id: "comp-input",
        order: 2,
        label: "Message Box (Enter / Shift+Enter)",
        detail: "Use Shift+Enter for clean multi-line scope notes; press Enter to send.",
        xPct: 70.5,
        yPct: 92.8,
        wPct: 40.5,
        hPct: 6.0,
      },
      {
        id: "comp-send",
        order: 3,
        label: "Send Message",
        detail: "Delivers message cleanly into PostgreSQL and Realtime subscribers.",
        xPct: 93.7,
        yPct: 92.8,
        wPct: 6.2,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Open Active Conversation",
      description: "Inspect your active conversation composer.",
      targetPath: "/client/conversations",
      safeNote: "Safe navigation â€” does not send any message automatically.",
    },
  },
  {
    id: "client-step-12-my-projects",
    sectionId: "client-projects",
    level: "complete-workflow",
    title: "My Projects: Accepted Collaborations & Statuses",
    routeLabel: "/client/projects & /client/projects/:id",
    routePrefixes: ["/client/projects"],
    screenshotUrl: "/guide-screenshots/client/12-my-projects.jpg",
    screenshotAlt:
      "My Projects page displaying + New Project button, All/Pending Start/Active/On Hold/Completed/Cancelled filters, search, and project card created from an accepted application",
    whatThisScreenIs:
      "Your collaboration tracker (`/client/projects`) uniting engagements automatically created when you accept a marketplace application alongside direct projects started via **+ New Project**.",
    whyYouNeedIt:
      "Tracks each project's status (`Pending Start`, `Active`, `On Hold`, `Completed`, `Cancelled`), assigned freelancer, start/due dates, requirements, and budget in one organized view.",
    keyControls: [
      {
        name: "Lifecycle Status Tabs",
        purpose: "Filters projects across All, Pending Start, Active, On Hold, Completed, and Cancelled.",
      },
      {
        name: "+ New Project Button",
        purpose: "Creates a direct client project even outside a prior Marketplace listing.",
      },
      {
        name: "Search Bar & Project Cards (`/client/projects/:id`)",
        purpose: "Finds projects by title or freelancer name and opens full details (assigned freelancer info, requirements, budget, timeline, and status/management controls).",
      },
    ],
    howToUseSteps: [
      "Newly accepted applications appear here as `Pending Start` (highlighted on your Dashboard Recommended Next Actions too).",
      "Click a project card to open `/client/projects/:id`, review requirements/budget/timeline and assigned freelancer details, and update status (e.g., move to `Active` or `Completed`).",
      "Use + New Project if you want to create a direct project engagement.",
      "Note the boundary clearly: My Projects tracks your **client-freelancer collaboration (`client_projects`)**. Your hired freelancer continues using their own separate BriefReady AI Workspace (`/app/projects`) for source upload and requirement analysis.",
    ],
    prerequisites: ["At least one accepted application or direct client project."],
    whatHappensAfter:
      "Updating project status or details inside `/client/projects/:id` persists cleanly to Supabase and updates dashboard `Active Projects` KPIs.",
    expectedResult:
      "Full lifecycle oversight from kickoff (`Pending Start` â†’ `Active`) through `Completed`.",
    commonMistakes: [
      {
        mistake: "Expecting an uploaded WhatsApp/PDF AI requirement analysis inside `/client/projects/:id`.",
        resolution:
          "AI extraction lives inside the Freelancer Workspace (`/app`). `/client/projects/:id` tracks engagement status, scope summary, assigned freelancer, budget, timeline, and linked chat.",
      },
    ],
    nextRecommendedAction:
      "Keep your organization identity credible inside Client Profile.",
    annotations: [
      {
        id: "proj-new",
        order: 1,
        label: "+ New Project CTA",
        detail: "Start a direct client-managed project record.",
        xPct: 92.8,
        yPct: 21.5,
        wPct: 11.0,
        hPct: 6.5,
      },
      {
        id: "proj-status-tabs",
        order: 2,
        label: "Project Lifecycle Tabs",
        detail: "Filter across All, Pending Start, Active, On Hold, Completed, and Cancelled.",
        xPct: 43.5,
        yPct: 35.0,
        wPct: 46.5,
        hPct: 6.0,
      },
      {
        id: "proj-card",
        order: 3,
        label: "Collaboration Project Card",
        detail: "Click to open /client/projects/:id with assigned freelancer info, budget, timeline, and status actions.",
        xPct: 32.2,
        yPct: 58.2,
        wPct: 25.5,
        hPct: 30.0,
      },
    ],
    practiceAction: {
      label: "Open My Projects",
      description: "Inspect your active and pending project collaborations.",
      targetPath: "/client/projects",
      safeNote: "Safe navigation â€” creates or changes no project status.",
    },
  },
  {
    id: "client-step-13-client-profile",
    sectionId: "client-profile",
    level: "advanced-usage",
    title: "Client Profile & Organization Credibility",
    routeLabel: "/client/profile",
    routePrefixes: ["/client/profile"],
    screenshotUrl: "/guide-screenshots/client/13-client-profile.jpg",
    screenshotAlt:
      "Client Profile form displaying Full Name, Organization Name, Client Type, Industry, Location, Website, Organization Background, and live Account & Preview card",
    whatThisScreenIs:
      "Your organization identity manager (`/client/profile`) paired with a live **Account & Preview** card showing exactly how freelancers see your company profile.",
    whyYouNeedIt:
      "Freelancers evaluate client seriousness before applyingâ€”an accurate organization name, client type, industry, background, timezone, and contact preference raise proposal quality significantly.",
    keyControls: [
      {
        name: "Full Name, Organization Name, Client Type & Industry",
        purpose: "Establishes whether you are a Startup, Agency, Enterprise, or Individual and defines your domain.",
      },
      {
        name: "Location, Website (`https://...`) & Organization Background",
        purpose: "Shares company context, work culture, and typical collaboration expectations.",
      },
      {
        name: "Contact Preferences, Timezone & Location Visibility Toggle",
        purpose: "Scroll below Organization Background to configure preferred contact channels, timezone (e.g., IST/UTC), and whether location context shows on posted opportunitiesâ€”plus Save Profile.",
      },
      {
        name: "Live Account & Preview Card",
        purpose: "Renders your real-time public organization summary on the right.",
      },
    ],
    howToUseSteps: [
      "Fill Full Name (*), Organization / Company Name, Client Type, and Industry.",
      "Add your Location, valid `https://` Website, and a clear Organization & Project Background.",
      "Scroll slightly down to set Contact Preferences, Timezone, and `Display location context on posted opportunities`, then click Save.",
      "Check the right-hand Account & Preview panel to confirm accuracy.",
    ],
    prerequisites: ["Authenticated Client Account."],
    whatHappensAfter:
      "Saving updates your client profile in PostgreSQL and keeps all published opportunity author cards up to date.",
    expectedResult:
      "Higher freelancer trust and better-aligned proposals on published briefs.",
    commonMistakes: [
      {
        mistake: "Leaving Organization Background empty or entering a website without `https://`.",
        resolution:
          "Include full `https://` URLs and summarize your typical collaboration scope so top freelancers know what to expect.",
      },
    ],
    nextRecommendedAction:
      "Review authentication, password, and account controls in Client Settings.",
    annotations: [
      {
        id: "cp-fields",
        order: 1,
        label: "Identity, Type, Industry & Location",
        detail: "Complete Full Name, Company Name, Client Type, Industry, Location, and https:// Website.",
        xPct: 46.2,
        yPct: 55.8,
        wPct: 52.0,
        hPct: 24.0,
      },
      {
        id: "cp-background",
        order: 2,
        label: "Organization & Project Background (plus Contact/Timezone below)",
        detail: "Scroll down below background for Contact Preferences, Timezone, location sharing, and Save.",
        xPct: 46.2,
        yPct: 80.5,
        wPct: 52.0,
        hPct: 24.0,
      },
      {
        id: "cp-preview",
        order: 3,
        label: "Live Account & Preview Card",
        detail: "Shows the exact organization card displayed to freelancers.",
        xPct: 86.2,
        yPct: 62.0,
        wPct: 22.5,
        hPct: 68.0,
      },
    ],
    practiceAction: {
      label: "Open Client Profile",
      description: "Inspect or edit your organization profile safely.",
      targetPath: "/client/profile",
      safeNote: "Safe navigation â€” changes only persist when you explicitly click Save.",
    },
  },
  {
    id: "client-step-14-client-settings",
    sectionId: "client-settings",
    level: "advanced-usage",
    title: "Client Settings, Security & Account Lifecycle",
    routeLabel: "/client/settings",
    routePrefixes: ["/client/settings"],
    screenshotUrl: "/guide-screenshots/client/14-client-settings.jpg",
    screenshotAlt:
      "Client Settings displaying Account Identity card, Account Display Name, Avatar URL, Save, Edit Organization Profile, Sign Out, and Password & Security update form",
    whatThisScreenIs:
      "Your account authentication and security settings page (`/client/settings`) governing Supabase session details, display identity, password updates, policy documentation, sign-out, and account deletion.",
    whyYouNeedIt:
      "Gives you one place to verify your authenticated Client role, jump back to Organization Profile, rotate your password, or review privacy & data handling policies.",
    keyControls: [
      {
        name: "Account Identity Card (Full Name, Email, Account Role)",
        purpose: "Displays your verified Supabase email and `CLIENT (EMAIL)` role clearly.",
      },
      {
        name: "Account Display Name, Avatar URL & Save",
        purpose: "Updates your display name and optional avatar URL.",
      },
      {
        name: "Edit Organization Profile & Sign Out",
        purpose: "Navigates directly to `/client/profile` or securely signs out your session.",
      },
      {
        name: "Password & Security + Privacy Links + Delete Account",
        purpose: "Updates your Supabase password (minimum 8 characters); scroll further down for Privacy Policy, Data Handling, Security links, and guarded Delete Account (requires typing `DELETE`).",
      },
    ],
    howToUseSteps: [
      "Confirm your Email and `CLIENT` role inside Account Identity.",
      "Update Account Display Name or Avatar URL and click Save, or click Edit Organization Profile for company details.",
      "Use Password & Security to set a new password (min 8 chars) and click Update Password.",
      "Scroll further down if you need Privacy / Data Handling / Security policy links or permanent account deletion (`DELETE` confirmation).",
    ],
    prerequisites: ["Authenticated Client Account."],
    whatHappensAfter:
      "Display updates persist to Supabase `profiles`; password updates immediately apply in Supabase Auth; account deletion permanently removes client opportunities, client projects, and private attachments.",
    expectedResult:
      "Secure, up-to-date Client Account credentials and verified identity.",
    commonMistakes: [
      {
        mistake: "Looking in Client Settings for Company Industry or Background fields.",
        resolution:
          "Click the blue Edit Organization Profile button to jump to Client Profile (`/client/profile`) for company metadata.",
      },
    ],
    nextRecommendedAction:
      "Review the Complete Hiring Workflow summary in the final step.",
    annotations: [
      {
        id: "cs-identity",
        order: 1,
        label: "Account Identity & Save",
        detail: "Inspect Full Name, Email, Role, and update Account Display Name or Avatar URL.",
        xPct: 58.0,
        yPct: 50.5,
        wPct: 74.0,
        hPct: 24.0,
      },
      {
        id: "cs-org-signout",
        order: 2,
        label: "Edit Organization Profile & Sign Out",
        detail: "Jump to /client/profile for company details or sign out safely.",
        xPct: 32.6,
        yPct: 68.0,
        wPct: 24.0,
        hPct: 5.5,
      },
      {
        id: "cs-password",
        order: 3,
        label: "Password & Security (plus Policy & Delete below)",
        detail: "Set a min 8-character password; scroll down for policy links and guarded DELETE action.",
        xPct: 58.0,
        yPct: 86.0,
        wPct: 74.0,
        hPct: 22.0,
      },
    ],
    practiceAction: {
      label: "Open Client Settings",
      description: "Inspect account identity and security settings safely.",
      targetPath: "/client/settings",
      safeNote: "Safe navigation â€” does not update password or trigger sign-out.",
    },
  },
  {
    id: "client-step-15-complete-workflow",
    sectionId: "client-complete-workflow",
    level: "advanced-usage",
    title: "Complete Client Hiring Workflow Recap",
    routeLabel: "/client/dashboard (End-to-End Flow)",
    routePrefixes: ["/client/dashboard"],
    screenshotUrl: "/guide-screenshots/client/01-client-dashboard-overview.jpg",
    screenshotAlt:
      "BriefReady Client Hiring Dashboard summarizing the full workflow from discovery and opportunity publishing through hiring and project tracking",
    whatThisScreenIs:
      "The full end-to-end BriefReady Client hiring loopâ€”connecting organization setup, freelancer discovery, structured opportunity publishing, proposal triage, synced messaging, and project delivery tracking.",
    whyYouNeedIt:
      "Ensures every engagement starts with transparent scope, clear budget expectations, auditable decisions, and clean separation between client hiring (`client_projects`) and freelancer AI brief analysis (`/app`).",
    keyControls: [
      {
        name: "1. Setup & Discover",
        purpose: "Complete Client Profile (`/client/profile`), then filter and shortlist opt-in talent in Freelancer Marketplace (`/client/marketplace`).",
      },
      {
        name: "2. Draft & Publish",
        purpose: "Author clear scope, skills, budget, timeline, and attachments in Create Opportunity (`/client/opportunities/new`), keeping drafts private until Publish.",
      },
      {
        name: "3. Triage & Clarify",
        purpose: "Review proposals & suggested changes in Applications (`/client/applications`), compare in Shortlisted, and clarify via Conversations (`/client/conversations`).",
      },
      {
        name: "4. Accept & Collaborate",
        purpose: "Click Accept to provision a tracked project in My Projects (`/client/projects`), then manage milestones from Pending Start â†’ Active â†’ Completed.",
      },
    ],
    howToUseSteps: [
      "Complete your Client Profile so top freelancers trust your briefs.",
      "Browse Freelancer Marketplace to shortlist contenders or invite specific talent.",
      "Publish a detailed Opportunity with clear deliverables, budget, and timeline.",
      "Evaluate Applications carefullyâ€”message or Request Changes first, Shortlist finalists, and click Accept when ready to start collaboration inside My Projects.",
    ],
    prerequisites: ["Authenticated BriefReady Client Account."],
    whatHappensAfter:
      "You can reopen this guide anytime from any `/client/*` route, mark it Completed, or click This Screen to jump straight to help for the page you are currently using.",
    expectedResult:
      "Predictable, well-scoped freelancer hiring with zero scattered spreadsheets or lost messages.",
    commonMistakes: [
      {
        mistake: "Skipping Candidate Questions (`Suggested changes`) inside Applications before clicking Accept.",
        resolution:
          "Answering freelancer clarifications up front in Conversations prevents scope surprises mid-project.",
      },
    ],
    nextRecommendedAction:
      "Click Mark Done below to finish onboarding, or jump directly to Freelancer Marketplace or Create Opportunity.",
    annotations: [
      {
        id: "flow-start",
        order: 1,
        label: "Recommended Next Actions",
        detail: "Always check Dashboard actions first when returning to your Client Workspace.",
        xPct: 58.0,
        yPct: 61.5,
        wPct: 76.0,
        hPct: 16.0,
      },
      {
        id: "flow-create",
        order: 2,
        label: "+ New Opportunity",
        detail: "Ready to hire? Launch a structured project brief from the sidebar anytime.",
        xPct: 8.8,
        yPct: 13.0,
        wPct: 15.5,
        hPct: 6.0,
      },
    ],
    practiceAction: {
      label: "Return to Hiring Dashboard",
      description: "Go to your Client Hiring Dashboard ready to work.",
      targetPath: "/client/dashboard",
      safeNote: "Safe navigation â€” ready for your real hiring workflow.",
    },
  },
];

export function findBestClientGuideStepForPath(pathname: string): number {
  const clean = (pathname || "").toLowerCase().replace(/\/+$/, "");
  if (clean === "/client" || clean.startsWith("/client/dashboard")) return 0;
  if (clean.startsWith("/client/freelancers/")) return 3;
  if (clean.startsWith("/client/marketplace")) return 2;
  if (clean.startsWith("/client/opportunities/new")) return 4;
  if (clean.startsWith("/client/opportunities/") && clean.endsWith("/edit")) return 4;
  if (clean.startsWith("/client/opportunities")) return 6;
  if (clean.startsWith("/client/applications")) return 7;
  if (clean.startsWith("/client/shortlisted")) return 8;
  if (clean.startsWith("/client/conversations/")) return 10;
  if (clean.startsWith("/client/conversations")) return 9;
  if (clean.startsWith("/client/projects")) return 11;
  if (clean.startsWith("/client/profile")) return 12;
  if (clean.startsWith("/client/settings")) return 13;
  return 0;
}

