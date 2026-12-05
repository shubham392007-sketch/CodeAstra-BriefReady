import React from "react";
import { Bell, Cpu, Palette, Shield, User } from "lucide-react";
import { cn } from "@/lib/utils";

export type SettingsTabId =
  | "profile"
  | "appearance"
  | "ai"
  | "privacy"
  | "notifications";

export const SETTINGS_TABS: {
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "profile", label: "Profile", icon: User },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "ai", label: "AI Preferences", icon: Cpu },
  { id: "privacy", label: "Privacy", icon: Shield },
  { id: "notifications", label: "Notifications", icon: Bell },
];

interface SettingsSidebarProps {
  activeTab: SettingsTabId;
  onSelectTab: (tab: SettingsTabId) => void;
}

export const SettingsSidebar: React.FC<SettingsSidebarProps> = ({
  activeTab,
  onSelectTab,
}) => (
  <nav
    aria-label="Settings categories"
    className="flex flex-row gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
  >
    {SETTINGS_TABS.map((tab) => {
      const Icon = tab.icon;
      const isActive = activeTab === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectTab(tab.id)}
          className={cn(
            "flex shrink-0 items-center gap-2.5 rounded-md px-3.5 py-2.5 font-ui text-xs font-bold uppercase tracking-wide transition-all text-left",
            isActive
              ? "border-2 border-ink bg-haldi text-ink shadow-btn"
              : "border-[1.5px] border-ink/20 bg-cream text-ink/80 hover:border-ink hover:bg-white"
          )}
        >
          <Icon size={15} className="shrink-0" aria-hidden="true" />
          <span>{tab.label}</span>
        </button>
      );
    })}
  </nav>
);
