import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, RotateCcw, Save, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PreferenceToggle } from "@/components/app/phase2/PreferenceToggle";
import { SettingsSection } from "@/components/app/phase2/SettingsSection";
import {
  SettingsSidebar,
  type SettingsTabId,
} from "@/components/app/phase2/SettingsSidebar";
import { fetchSessionUser } from "@/lib/api";
import type { WorkspaceUser } from "@/data/appTypes";

export const SettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("profile");
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [notifActivity, setNotifActivity] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchSessionUser()
      .then(setUser)
      .catch(() => {});
  }, []);

  return (
    <AppShell
      activeSection="settings"
      project={null}
      pageTitle="SETTINGS & PREFERENCES"
      pageDescription="Workspace preferences. AI processing mode (Online Sarvam / Offline Ollama) is configured independently per project."
      breadcrumbLabel="Settings"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDensity("comfortable");
              setNotifActivity(true);
              setNotice("Preferences reset.");
            }}
            className="br-btn br-btn-ghost px-3.5 py-2"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => setNotice("Local UI preferences updated.")}
            className="br-btn br-btn-haldi px-4 py-2"
          >
            <Save size={14} />
            <span>Save Changes</span>
          </button>
        </div>
      }
    >
      {notice && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#D7F7E3] px-4 py-2.5 font-ui text-xs font-bold text-ink shadow-sticker"
        >
          <span className="inline-flex items-center gap-2">
            <Check size={14} />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <aside className="lg:col-span-3">
          <SettingsSidebar activeTab={activeTab} onSelectTab={setActiveTab} />
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {activeTab === "profile" && (
            <SettingsSection
              title="PROFILE"
              description="Current authenticated or local workspace session."
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 font-ui text-xs">
                <div className="rounded-md border border-ink/25 bg-cream p-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    DISPLAY NAME
                  </p>
                  <p className="mt-1 font-bold text-ink">
                    {user?.displayName || "Loading..."}
                  </p>
                </div>
                <div className="rounded-md border border-ink/25 bg-cream p-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    WORKSPACE EMAIL
                  </p>
                  <p className="mt-1 font-mono font-bold text-ink">
                    {user?.email || "Loading..."}
                  </p>
                </div>
              </div>
            </SettingsSection>
          )}

          {activeTab === "appearance" && (
            <SettingsSection
              title="APPEARANCE"
              description="Visual workspace density preference."
            >
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                  INTERFACE DENSITY
                </label>
                <select
                  value={density}
                  onChange={(e) =>
                    setDensity(e.target.value as "comfortable" | "compact")
                  }
                  className="rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-bold text-ink"
                >
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </div>
            </SettingsSection>
          )}

          {activeTab === "ai" && (
            <SettingsSection
              title="AI PREFERENCES"
              description="AI provider configuration is stored independently per project."
            >
              <p className="font-ui text-xs text-ink/85">
                Online Mode (Sarvam AI) and Offline Mode (Local Ollama{" "}
                <code>qwen3:8b</code>) are configured separately on each project
                inside Project Overview or Requirement Workspace.
              </p>
              <Link
                to="/app/projects"
                className="br-btn br-btn-haldi inline-flex px-4 py-2 text-xs"
              >
                Open Projects to Configure Providers
              </Link>
            </SettingsSection>
          )}

          {activeTab === "privacy" && (
            <SettingsSection
              title="PRIVACY"
              description="Review BriefReady data handling and AI transparency documentation."
            >
              <div className="flex flex-wrap gap-4 font-ui text-xs font-bold">
                <Link
                  to="/privacy"
                  className="underline decoration-kesari decoration-2 underline-offset-2"
                >
                  Privacy Policy →
                </Link>
                <Link
                  to="/data-handling"
                  className="underline decoration-kesari decoration-2 underline-offset-2"
                >
                  Data Handling →
                </Link>
                <Link
                  to="/ai-transparency"
                  className="underline decoration-kesari decoration-2 underline-offset-2"
                >
                  AI Transparency →
                </Link>
              </div>
            </SettingsSection>
          )}

          {activeTab === "notifications" && (
            <SettingsSection
              title="NOTIFICATIONS"
              description="Local workspace notification preferences."
            >
              <PreferenceToggle
                id="notif-activity"
                label="Project activity"
                description="Show workspace status updates for your projects."
                checked={notifActivity}
                onChange={setNotifActivity}
              />
            </SettingsSection>
          )}
        </div>
      </div>
    </AppShell>
  );
};
