import type React from "react";
import {
  BookmarkCheck,
  BriefcaseBusiness,
  Building2,
  FilePlus2,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Users,
} from "lucide-react";

export type ClientSectionId =
  | "dashboard"
  | "marketplace"
  | "opportunities"
  | "create-opportunity"
  | "applications"
  | "shortlisted"
  | "conversations"
  | "projects"
  | "profile"
  | "settings";

export interface ClientNavItemConfig {
  id: ClientSectionId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  to: string;
}

export interface ClientNavGroupConfig {
  heading: string;
  items: ClientNavItemConfig[];
}

export const CLIENT_NAVIGATION_CONFIG: ClientNavGroupConfig[] = [
  {
    heading: "OVERVIEW",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        to: "/client/dashboard",
      },
    ],
  },
  {
    heading: "HIRING & TALENT",
    items: [
      {
        id: "marketplace",
        label: "Freelancer Marketplace",
        icon: Users,
        to: "/client/marketplace",
      },
      {
        id: "opportunities",
        label: "My Opportunities",
        icon: BriefcaseBusiness,
        to: "/client/opportunities",
      },
      {
        id: "create-opportunity",
        label: "Create Opportunity",
        icon: FilePlus2,
        to: "/client/opportunities/new",
      },
      {
        id: "applications",
        label: "Applications",
        icon: Inbox,
        to: "/client/applications",
      },
      {
        id: "shortlisted",
        label: "Shortlisted",
        icon: BookmarkCheck,
        to: "/client/shortlisted",
      },
    ],
  },
  {
    heading: "COLLABORATION",
    items: [
      {
        id: "conversations",
        label: "Conversations",
        icon: MessageSquare,
        to: "/client/conversations",
      },
      {
        id: "projects",
        label: "My Projects",
        icon: FolderKanban,
        to: "/client/projects",
      },
    ],
  },
  {
    heading: "ACCOUNT",
    items: [
      {
        id: "profile",
        label: "Client Profile",
        icon: Building2,
        to: "/client/profile",
      },
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
        to: "/client/settings",
      },
    ],
  },
];
