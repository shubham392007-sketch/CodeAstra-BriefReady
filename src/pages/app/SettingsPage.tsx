import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Check, RotateCcw, Save, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { AIProviderCard } from "@/components/app/phase2/AIProviderCard";
import { PreferenceToggle } from "@/components/app/phase2/PreferenceToggle";
import { SettingsSection } from "@/components/app/phase2/SettingsSection";
import {
  SettingsSidebar,
  type SettingsTabId,
} from "@/components/app/phase2/SettingsSidebar";
import { BAKERY_PROJECT } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

interface SettingsState {
  displayName: string;
  email: string;
  workspaceName: string;
  role: string;
  themeMode: "light" | "dark" | "system";
  density: "comfortable" | "compact";
  sidebarDefault: "expanded" | "collapsed";
  motionPref: "standard" | "reduced";
  aiMode: "local" | "cloud";
  cloudProvider: "openrouter" | "google-ai-studio";
  cloudModel: string;
  preferLocalFirst: boolean;
  notifProjectActivity: boolean;
  notifRequirements: boolean;
  notifClarifications: boolean;
  notifDocuments: boolean;
  notifAnnouncements: boolean;
}

const DEFAULT_SETTINGS: SettingsState = {
  displayName: "Aarav Mehta",
  email: "aarav@studio.example",
  workspaceName: "Independent Product Studio",
  role: "Lead Freelance Developer",
  themeMode: "light",
  density: "comfortable",
  sidebarDefault: "expanded",
  motionPref: "standard",
  aiMode: "local",
  cloudProvider: "openrouter",
  cloudModel: "Configured later (placeholder)",
  preferLocalFirst: true,
  notifProjectActivity: true,
  notifRequirements: true,
  notifClarifications: true,
  notifDocuments: false,
  notifAnnouncements: false,
};

export const SettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("ai");
  const [form, setForm] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [savedSnapshot, setSavedSnapshot] =
    useState<SettingsState>(DEFAULT_SETTINGS);
  const [editingProfile, setEditingProfile] = useState(false);
  const [prototypeNotice, setPrototypeNotice] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const hasUnsavedChanges =
    JSON.stringify(form) !== JSON.stringify(savedSnapshot);

  const updateField = <K extends keyof SettingsState>(
    key: K,
    value: SettingsState[K]
  ) => {
    setPrototypeNotice(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    setSavedSnapshot(form);
    setEditingProfile(false);
    setPrototypeNotice(
      "Prototype feedback: changes applied to local UI state only (not persisted)."
    );
  };

  const handleReset = () => {
    setForm(DEFAULT_SETTINGS);
    setSavedSnapshot(DEFAULT_SETTINGS);
    setEditingProfile(false);
    setPrototypeNotice(
      "Prototype feedback: preferences reset to default mock values."
    );
  };

  return (
    <AppShell
      activeSection="settings"
      project={BAKERY_PROJECT}
      pageTitle="SETTINGS & PREFERENCES"
      pageDescription="Configure profile, appearance, AI processing mode, privacy links, and local notification toggles."
      breadcrumbLabel="Settings"
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-[#FBF3B5] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-ink">
              <AlertCircle size={12} />
              Unsaved Changes
            </span>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="br-btn br-btn-ghost px-3.5 py-2"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="br-btn br-btn-haldi px-4 py-2"
          >
            <Save size={14} />
            <span>Save Changes</span>
          </button>
        </div>
      }
    >
      {prototypeNotice && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#D7F7E3] px-4 py-2.5 font-ui text-xs font-bold text-ink shadow-sticker"
        >
          <span className="inline-flex items-center gap-2">
            <Check size={14} />
            {prototypeNotice}
          </span>
          <button
            type="button"
            onClick={() => setPrototypeNotice(null)}
            aria-label="Dismiss notice"
            className="rounded p-1 hover:bg-white/60"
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
              description="Fictional sample profile details for this frontend prototype."
              badge="SAMPLE PROFILE"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border-[1.5px] border-ink bg-cream p-4">
                <div className="flex items-center gap-3.5">
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-ink bg-mor font-display text-2xl text-ink shadow-sticker">
                    AM
                  </span>
                  <div>
                    <p className="font-display text-2xl uppercase text-ink">
                      {form.displayName}
                    </p>
                    <p className="font-ui text-xs font-semibold text-ink/75">
                      {form.role} · {form.workspaceName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProfile((v) => !v)}
                  className="br-btn br-btn-ghost px-3.5 py-2 text-[11px]"
                >
                  {editingProfile ? "Done Editing (Local)" : "Edit Profile (Prototype)"}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    DISPLAY NAME
                  </label>
                  <input
                    type="text"
                    disabled={!editingProfile}
                    value={form.displayName}
                    onChange={(e) => updateField("displayName", e.target.value)}
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink disabled:opacity-75"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    EMAIL ADDRESS
                  </label>
                  <input
                    type="email"
                    disabled={!editingProfile}
                    value={form.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink disabled:opacity-75"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    WORKSPACE NAME
                  </label>
                  <input
                    type="text"
                    disabled={!editingProfile}
                    value={form.workspaceName}
                    onChange={(e) => updateField("workspaceName", e.target.value)}
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink disabled:opacity-75"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                    ROLE
                  </label>
                  <input
                    type="text"
                    disabled={!editingProfile}
                    value={form.role}
                    onChange={(e) => updateField("role", e.target.value)}
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-semibold text-ink disabled:opacity-75"
                  />
                </div>
              </div>
            </SettingsSection>
          )}

          {activeTab === "appearance" && (
            <SettingsSection
              title="APPEARANCE"
              description="Visual prototype preferences. Public website theme remains unchanged."
              badge="VISUAL PROTOTYPE"
            >
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-2">
                  THEME MODE (PROTOTYPE CONTROL)
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {(["light", "dark", "system"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateField("themeMode", mode)}
                      className={cn(
                        "rounded-md border-2 border-ink px-3 py-2.5 font-ui text-xs font-bold uppercase transition-colors",
                        form.themeMode === mode
                          ? "bg-haldi text-ink shadow-btn"
                          : "bg-cream text-ink/75 hover:bg-cream-2"
                      )}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                    INTERFACE DENSITY
                  </label>
                  <select
                    value={form.density}
                    onChange={(e) =>
                      updateField(
                        "density",
                        e.target.value as SettingsState["density"]
                      )
                    }
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-bold text-ink"
                  >
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                    SIDEBAR PREFERENCE
                  </label>
                  <select
                    value={form.sidebarDefault}
                    onChange={(e) =>
                      updateField(
                        "sidebarDefault",
                        e.target.value as SettingsState["sidebarDefault"]
                      )
                    }
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-bold text-ink"
                  >
                    <option value="expanded">Expanded</option>
                    <option value="collapsed">Collapsed</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                    ANIMATION PREFERENCE
                  </label>
                  <select
                    value={form.motionPref}
                    onChange={(e) =>
                      updateField(
                        "motionPref",
                        e.target.value as SettingsState["motionPref"]
                      )
                    }
                    className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs font-bold text-ink"
                  >
                    <option value="standard">Standard</option>
                    <option value="reduced">Reduced Motion</option>
                  </select>
                </div>
              </div>
            </SettingsSection>
          )}

          {activeTab === "ai" && (
            <SettingsSection
              title="AI PREFERENCES"
              description="Select between planned Local Mode and Cloud Mode configurations. No models or APIs are connected in this prototype."
              badge="PLANNED ARCHITECTURE"
            >
              {/* Mode Selector */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => updateField("aiMode", "local")}
                  className={cn(
                    "rounded-lg border-2 border-ink p-4 text-left transition-all",
                    form.aiMode === "local"
                      ? "bg-[#D7F7E3] shadow-btn"
                      : "bg-cream hover:bg-cream-2"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xl uppercase text-ink">
                      LOCAL MODE
                    </span>
                    <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                      {form.aiMode === "local" ? "Selected (UI)" : "Select"}
                    </span>
                  </div>
                  <p className="mt-1 font-ui text-xs font-medium text-ink/80">
                    Use locally hosted models for processing.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => updateField("aiMode", "cloud")}
                  className={cn(
                    "rounded-lg border-2 border-ink p-4 text-left transition-all",
                    form.aiMode === "cloud"
                      ? "bg-[#DDF0FA] shadow-btn"
                      : "bg-cream hover:bg-cream-2"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xl uppercase text-ink">
                      CLOUD MODE
                    </span>
                    <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                      {form.aiMode === "cloud" ? "Selected (UI)" : "Select"}
                    </span>
                  </div>
                  <p className="mt-1 font-ui text-xs font-medium text-ink/80">
                    Use an externally hosted AI provider through a configured API connection.
                  </p>
                </button>
              </div>

              {/* Local Mode Planned Configuration */}
              <div className="rounded-lg border-2 border-ink bg-cream p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-display text-lg uppercase text-ink">
                    LOCAL MODE — PLANNED STACK
                  </h3>
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink/75">
                    PLANNED · NOT CONNECTED
                  </span>
                </div>
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 font-ui text-xs">
                  <div className="rounded border border-ink/25 bg-white p-2.5">
                    <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      LOCAL MODEL
                    </dt>
                    <dd className="mt-0.5 font-bold text-ink">Qwen 3 8B</dd>
                  </div>
                  <div className="rounded border border-ink/25 bg-white p-2.5">
                    <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      OCR
                    </dt>
                    <dd className="mt-0.5 font-bold text-ink">GLM OCR</dd>
                  </div>
                  <div className="rounded border border-ink/25 bg-white p-2.5">
                    <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      EMBEDDINGS
                    </dt>
                    <dd className="mt-0.5 font-bold text-ink">
                      nomic-embed-text
                    </dd>
                  </div>
                  <div className="rounded border border-ink/25 bg-white p-2.5">
                    <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      VECTOR STORAGE
                    </dt>
                    <dd className="mt-0.5 font-bold text-ink">ChromaDB</dd>
                  </div>
                </dl>
              </div>

              {/* Cloud Mode Providers */}
              <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg uppercase text-ink">
                    CLOUD MODE — PROVIDER OPTIONS
                  </h3>
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink/75">
                    STATUS: NOT CONNECTED
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <AIProviderCard
                    name="OpenRouter"
                    subtitle="Externally hosted multi-model API gateway (prototype placeholder)."
                    selected={form.cloudProvider === "openrouter"}
                    onSelect={() => updateField("cloudProvider", "openrouter")}
                    statusLabel="Not Connected"
                  />
                  <AIProviderCard
                    name="Google AI Studio"
                    subtitle="Hosted Gemini API provider configuration (prototype placeholder)."
                    selected={form.cloudProvider === "google-ai-studio"}
                    onSelect={() =>
                      updateField("cloudProvider", "google-ai-studio")
                    }
                    statusLabel="Not Connected"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                  <div>
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      API CONFIGURATION (PLACEHOLDER ONLY)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value="Disabled in frontend prototype — no keys collected"
                      className="w-full rounded-md border-[1.5px] border-dashed border-ink/50 bg-white px-3 py-2 font-mono text-[11px] text-ink/70"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      MODEL SELECTION (PLACEHOLDER)
                    </label>
                    <select
                      value={form.cloudModel}
                      onChange={(e) =>
                        updateField("cloudModel", e.target.value)
                      }
                      className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
                    >
                      <option value="Configured later (placeholder)">
                        Configured later (placeholder)
                      </option>
                      <option value="Standard Reasoning Tier (planned)">
                        Standard Reasoning Tier (planned)
                      </option>
                    </select>
                  </div>
                </div>
              </div>
            </SettingsSection>
          )}

          {activeTab === "privacy" && (
            <SettingsSection
              title="PRIVACY"
              description="Review policy links and visual privacy controls. No real user data is stored or deleted in this prototype."
              badge="PROTOTYPE CONTROLS"
            >
              <PreferenceToggle
                id="prefer-local-first"
                label="Prefer local-first requirement review"
                description="Visual preference toggle indicating local-first processing preference."
                checked={form.preferLocalFirst}
                onChange={(v) => updateField("preferLocalFirst", v)}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-md border-[1.5px] border-ink/25 bg-cream p-3.5">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                    DOCUMENT HANDLING
                  </p>
                  <p className="mt-1 font-ui text-xs text-ink/80">
                    Read how uploaded client documents are planned to be handled in the public documentation.
                  </p>
                  <Link
                    to="/data-handling"
                    className="mt-2 inline-block font-ui text-xs font-bold underline decoration-kesari decoration-2 underline-offset-2"
                  >
                    Read Data Handling Policy →
                  </Link>
                </div>

                <div className="rounded-md border-[1.5px] border-ink/25 bg-cream p-3.5">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                    DATA RETENTION
                  </p>
                  <p className="mt-1 font-ui text-xs text-ink/80">
                    Review retention schedules and AI transparency disclosures.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 font-ui text-xs font-bold">
                    <Link
                      to="/data-retention"
                      className="underline decoration-kesari decoration-2 underline-offset-2"
                    >
                      Retention Policy →
                    </Link>
                    <Link
                      to="/privacy"
                      className="underline decoration-kesari decoration-2 underline-offset-2"
                    >
                      Privacy Policy →
                    </Link>
                    <Link
                      to="/ai-transparency"
                      className="underline decoration-kesari decoration-2 underline-offset-2"
                    >
                      AI Transparency →
                    </Link>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-ink bg-[#FFD9C2]/55 p-4">
                <div>
                  <p className="font-ui text-xs font-bold text-ink">
                    Delete Account (Prototype Control)
                  </p>
                  <p className="font-ui text-xs text-ink/75">
                    Visual prototype only — no account or backend data exists to delete.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="br-btn bg-kesari text-cream px-3.5 py-2 text-[11px]"
                >
                  Delete Account (Prototype)
                </button>
              </div>
            </SettingsSection>
          )}

          {activeTab === "notifications" && (
            <SettingsSection
              title="NOTIFICATIONS"
              description="Local UI notification toggles. No emails or push notifications are sent."
              badge="LOCAL TOGGLES ONLY"
            >
              <PreferenceToggle
                id="notif-activity"
                label="Project activity"
                description="Show activity updates when mock project items change."
                checked={form.notifProjectActivity}
                onChange={(v) => updateField("notifProjectActivity", v)}
              />
              <PreferenceToggle
                id="notif-reqs"
                label="Requirement updates"
                description="Highlight changes to Confirmed, Unclear, Missing, or Conflicting items."
                checked={form.notifRequirements}
                onChange={(v) => updateField("notifRequirements", v)}
              />
              <PreferenceToggle
                id="notif-clarifications"
                label="Clarification updates"
                description="Track draft client clarification responses."
                checked={form.notifClarifications}
                onChange={(v) => updateField("notifClarifications", v)}
              />
              <PreferenceToggle
                id="notif-docs"
                label="Document updates"
                description="Notify when a Brief Studio document is updated."
                checked={form.notifDocuments}
                onChange={(v) => updateField("notifDocuments", v)}
              />
              <PreferenceToggle
                id="notif-announcements"
                label="Product announcements"
                description="Receive BriefReady release notes and updates."
                checked={form.notifAnnouncements}
                onChange={(v) => updateField("notifAnnouncements", v)}
              />
            </SettingsSection>
          )}
        </div>
      </div>

      {/* Delete Account Prototype Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-acc-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h2
              id="del-acc-title"
              className="font-display text-2xl uppercase text-ink"
            >
              PROTOTYPE NOTICE
            </h2>
            <p className="mt-2 font-ui text-xs leading-relaxed text-ink/85">
              This is a frontend UI prototype with no authenticated account or stored user data. No real deletion occurs.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
