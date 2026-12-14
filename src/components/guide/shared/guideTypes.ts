export type GuideRole = "freelancer" | "client";

export type GuideLearningLevel =
  | "quick-start"
  | "complete-workflow"
  | "explore-features"
  | "advanced-usage";

export type GuideViewMode = "welcome" | "tour" | "complete";

export const GUIDE_LEARNING_LEVELS: Array<{
  id: GuideLearningLevel;
  label: string;
  description: string;
}> = [
  {
    id: "quick-start",
    label: "Quick Start",
    description: "Essential core screens to get productive fast.",
  },
  {
    id: "complete-workflow",
    label: "Complete Workflow",
    description: "Full end-to-end journey from start to finish.",
  },
  {
    id: "explore-features",
    label: "Explore Features",
    description: "Secondary tools, libraries, and collaboration views.",
  },
  {
    id: "advanced-usage",
    label: "Advanced Usage",
    description: "Power controls, versioning, permissions, and security.",
  },
];

export type GuideSectionId =
  | "getting-started"
  | "project-creation"
  | "evidence-collection"
  | "ai-analysis"
  | "clarification-centre"
  | "brief-studio"
  | "document-studio"
  | "template-gallery"
  | "advanced-pdf-editor"
  | "exports-versions"
  | "marketplace-collaboration"
  | "profile-workspace"
  | "settings-security"
  | "client-welcome"
  | "client-dashboard"
  | "client-discover"
  | "client-profiles-shortlist"
  | "client-create-opportunity"
  | "client-manage-opportunities"
  | "client-applications"
  | "client-shortlist-hire"
  | "client-conversations"
  | "client-projects"
  | "client-profile"
  | "client-settings"
  | "client-complete-workflow";

export interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  summary: string;
}

export interface GuideAnnotation {
  id: string;
  order: number;
  label: string;
  detail: string;
  /** Center X in screenshot percentage (0..100). */
  xPct: number;
  /** Center Y in screenshot percentage (0..100). */
  yPct: number;
  /** Spotlight box width in percentage (0..100). */
  wPct: number;
  /** Spotlight box height in percentage (0..100). */
  hPct: number;
}

export interface GuidePracticeAction {
  label: string;
  description: string;
  /** Target route relative to the active project when `:projectId` is present. */
  targetPath: string;
  safeNote: string;
}

export interface GuideStep {
  id: string;
  sectionId: GuideSectionId;
  level: GuideLearningLevel;
  title: string;
  routeLabel: string;
  routePrefixes: string[];
  screenshotUrl: string;
  screenshotAlt: string;
  whatThisScreenIs: string;
  whyYouNeedIt: string;
  keyControls: Array<{ name: string; purpose: string }>;
  howToUseSteps: string[];
  prerequisites: string[];
  whatHappensAfter: string;
  expectedResult: string;
  commonMistakes: Array<{ mistake: string; resolution: string }>;
  nextRecommendedAction: string;
  annotations: GuideAnnotation[];
  practiceAction?: GuidePracticeAction;
}

export interface GuideProgressState {
  role: GuideRole;
  userId: string;
  currentStepIndex: number;
  completedStepIds: string[];
  isCompleted: boolean;
  updatedAt: string;
}
