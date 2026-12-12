import type React from "react";
import {
  Download,
  BriefcaseBusiness,
  FileEdit,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderOpen,
  GitBranch,
  History,
  LayoutDashboard,
  LayoutTemplate,
  MessageSquare,
  MessageSquareQuote,
  Settings,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";

export type AppSectionId =
  | "dashboard"
  | "projects"
  | "overview"
  | "history"
  | "workspace"
  | "clarifications"
  | "brief"
  | "documents"
  | "templates"
  | "pdf-editor"
  | "exports"
  | "versions"
  | "team"
  | "messages"
  | "marketplace"
  | "freelancer-profile"
  | "settings";

export interface NavItemConfig {
  id: AppSectionId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  requiresProject?: boolean;
  buildPath: (projectId?: string | null) => string;
}

export interface NavGroupConfig {
  heading: string;
  items: NavItemConfig[];
}

export const APP_NAVIGATION_CONFIG: NavGroupConfig[] = [
  {
    heading: "MAIN WORKSPACE",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        buildPath: () => "/app/dashboard",
      },
      {
        id: "projects",
        label: "All Projects",
        icon: FolderKanban,
        buildPath: () => "/app/projects",
      },
      {
        id: "history",
        label: "Analysis History",
        icon: History,
        buildPath: () => "/app/history",
      },
    ],
  },
  {
    heading: "CURRENT PROJECT",
    items: [
      {
        id: "overview",
        label: "Project Overview",
        icon: FolderOpen,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/projects/${projectId}` : "/app/projects",
      },
      {
        id: "workspace",
        label: "Requirement Workspace",
        icon: Sparkles,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/workspace/${projectId}` : "/app/projects",
      },
      {
        id: "clarifications",
        label: "Clarification Centre",
        icon: MessageSquareQuote,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/clarifications/${projectId}` : "/app/projects",
      },
      {
        id: "brief",
        label: "Brief Studio",
        icon: FileText,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/brief/${projectId}` : "/app/projects",
      },
    ],
  },
  {
    heading: "DOCUMENTS",
    items: [
      {
        id: "documents",
        label: "Document Studio",
        icon: FileEdit,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/documents/${projectId}` : "/app/projects",
      },
      {
        id: "templates",
        label: "Template Gallery",
        icon: LayoutTemplate,
        buildPath: () => "/app/templates",
      },
      {
        id: "pdf-editor",
        label: "Advanced PDF Editor",
        icon: FileSpreadsheet,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/pdf-editor/${projectId}` : "/app/projects",
      },
      {
        id: "exports",
        label: "Export Centre",
        icon: Download,
        buildPath: () => "/app/exports",
      },
      {
        id: "versions",
        label: "Version History",
        icon: GitBranch,
        requiresProject: true,
        buildPath: (projectId) =>
          projectId ? `/app/documents/${projectId}/versions` : "/app/projects",
      },
    ],
  },
  {
    heading: "WORKSPACE",
    items: [
      {
        id: "messages",
        label: "Messages",
        icon: MessageSquare,
        buildPath: () => "/app/messages",
      },
      {
        id: "marketplace",
        label: "Marketplace",
        icon: BriefcaseBusiness,
        buildPath: () => "/app/marketplace",
      },
      {
        id: "freelancer-profile",
        label: "My Freelancer Profile",
        icon: UserRound,
        buildPath: () => "/app/profile",
      },
      {
        id: "team",
        label: "Collaboration & Members",
        icon: Users,
        buildPath: () => "/app/team",
      },
    ],
  },
  {
    heading: "PREFERENCES",
    items: [
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
        buildPath: () => "/app/settings",
      },
    ],
  },
];
