import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Check, LogOut, RotateCcw, Save, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PreferenceToggle } from "@/components/app/phase2/PreferenceToggle";
import { SettingsSection } from "@/components/app/phase2/SettingsSection";
import {
  SettingsSidebar,
  type SettingsTabId,
} from "@/components/app/phase2/SettingsSidebar";
import { useAuth } from "@/context/AuthContext";
import { deleteFreelancerAccountApi, fetchSessionUser } from "@/lib/api";
import { POST_AUTH_NEXT_STORAGE_KEY } from "@/lib/routeGuardHelpers";
import { supabase } from "@/lib/supabaseClient";
import type { WorkspaceUser } from "@/data/appTypes";

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user: supaUser, profile, refreshProfile, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTabId>("profile");
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [profileFullName, setProfileFullName] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [notifActivity, setNotifActivity] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const showNotice = (msg: string) => {
    setErrorMessage(null);
    setNotice(msg);
  };

  const showError = (msg: string) => {
    setNotice(null);
    setErrorMessage(msg);
  };

  useEffect(() => {
    fetchSessionUser()
      .then(setUser)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setProfileFullName(
      profile?.full_name ||
        (typeof supaUser?.user_metadata?.full_name === "string"
          ? supaUser.user_metadata.full_name
          : "") ||
        user?.displayName ||
        ""
    );
    setProfileAvatarUrl(profile?.avatar_url || "");
  }, [profile?.avatar_url, profile?.full_name, supaUser, user?.displayName]);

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
              showNotice("Preferences reset.");
            }}
            className="br-btn br-btn-ghost px-3.5 py-2"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => showNotice("Local UI preferences updated.")}
            className="br-btn br-btn-haldi px-4 py-2"
          >
            <Save size={14} />
            <span>Save Changes</span>
          </button>
        </div>
      }
    >
      {errorMessage && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] px-4 py-2.5 font-ui text-xs font-bold text-ink shadow-sticker"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={14} />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
          >
            <X size={14} />
          </button>
        </div>
      )}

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
            <div className="space-y-6">
              <SettingsSection
                title="FREELANCER PROFILE"
                description="Authenticated Supabase freelancer session."
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 font-ui text-xs">
                  <div className="rounded-md border border-ink/25 bg-cream p-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      FULL NAME
                    </p>
                    <p className="mt-1 font-bold text-ink">
                      {profile?.full_name ||
                        (supaUser?.user_metadata?.full_name as string | undefined) ||
                        user?.displayName ||
                        "Loading..."}
                    </p>
                  </div>
                  <div className="rounded-md border border-ink/25 bg-cream p-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      EMAIL
                    </p>
                    <p className="mt-1 font-mono font-bold text-ink">
                      {profile?.email || supaUser?.email || user?.email || "Loading..."}
                    </p>
                  </div>
                  <div className="rounded-md border border-ink/25 bg-cream p-3">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                      ACCOUNT TYPE
                    </p>
                    <p className="mt-1 font-mono font-bold uppercase text-ink">
                      {profile?.role || "Freelancer"} ({profile?.auth_provider || "email"})
                    </p>
                  </div>
                </div>

                {supabase && supaUser && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const cleanName = profileFullName.trim();
                      const cleanAvatar = profileAvatarUrl.trim();
                      if (!cleanName) {
                        showError("Full name cannot be empty.");
                        return;
                      }
                      if (cleanAvatar) {
                        try {
                          const parsed = new URL(cleanAvatar);
                          if (
                            parsed.protocol !== "https:" &&
                            parsed.protocol !== "http:"
                          ) {
                            showError("Avatar URL must use http or https.");
                            return;
                          }
                        } catch {
                          showError("Please enter a valid avatar URL.");
                          return;
                        }
                      }
                      setBusy(true);
                      try {
                        const { error: updErr } = await supabase!
                          .from("profiles")
                          .update({
                            full_name: cleanName,
                            avatar_url: cleanAvatar || null,
                          })
                          .eq("id", supaUser.id);
                        if (updErr) throw updErr;
                        await refreshProfile();
                        showNotice("Freelancer profile updated.");
                      } catch (err) {
                        showError(
                          err instanceof Error
                            ? err.message
                            : "Profile update failed."
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="settings-full-name"
                        className="block font-mono text-[10px] font-bold uppercase text-ink/60 mb-1"
                      >
                        Display Name
                      </label>
                      <input
                        id="settings-full-name"
                        type="text"
                        required
                        value={profileFullName}
                        onChange={(e) => setProfileFullName(e.target.value)}
                        disabled={busy}
                        className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-xs text-ink"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="settings-avatar-url"
                        className="block font-mono text-[10px] font-bold uppercase text-ink/60 mb-1"
                      >
                        Avatar URL (Optional)
                      </label>
                      <input
                        id="settings-avatar-url"
                        type="url"
                        value={profileAvatarUrl}
                        onChange={(e) => setProfileAvatarUrl(e.target.value)}
                        placeholder="https://..."
                        disabled={busy}
                        className="w-full rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-xs text-ink"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="br-btn br-btn-haldi w-full justify-center px-3 py-2 text-xs disabled:opacity-50"
                      >
                        <Save size={13} />
                        <span>Save</span>
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await signOut();
                        try {
                          window.sessionStorage.removeItem(
                            "briefready_active_project_id"
                          );
                          window.sessionStorage.removeItem(
                            POST_AUTH_NEXT_STORAGE_KEY
                          );
                        } catch {
                          // ignore storage errors
                        }
                        navigate("/login", { replace: true });
                      } catch (err) {
                        showError(
                          err instanceof Error
                            ? err.message
                            : "Sign out failed. Please try again."
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
                  >
                    <LogOut size={13} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </SettingsSection>

              {supabase && (
                <SettingsSection
                  title="PASSWORD & SECURITY"
                  description="Update your Supabase freelancer password."
                >
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (newPassword.length < 8) {
                        showError("Password must be at least 8 characters.");
                        return;
                      }
                      setBusy(true);
                      try {
                        const { error } = await supabase!.auth.updateUser({
                          password: newPassword,
                        });
                        if (error) throw error;
                        setNewPassword("");
                        showNotice("Password updated successfully.");
                      } catch (err) {
                        showError(
                          err instanceof Error
                            ? err.message
                            : "Password update failed."
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="password"
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      className="rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-ui text-xs text-ink"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
                    >
                      Update Password
                    </button>
                  </form>
                </SettingsSection>
              )}

              <SettingsSection
                title="DELETE ACCOUNT & DATA"
                description="Permanently delete your freelancer account, projects, evidence, and private Storage files."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder='Type "DELETE" to confirm'
                    className="rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2 font-mono text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={busy || deleteConfirm !== "DELETE"}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await deleteFreelancerAccountApi();
                        try {
                          window.sessionStorage.removeItem(
                            "briefready_active_project_id"
                          );
                          window.sessionStorage.removeItem(
                            POST_AUTH_NEXT_STORAGE_KEY
                          );
                        } catch {
                          // ignore storage errors
                        }
                        navigate("/signup", { replace: true });
                      } catch (err) {
                        showError(
                          err instanceof Error
                            ? err.message
                            : "Account deletion failed."
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="br-btn bg-kesari text-white border-2 border-ink px-3.5 py-2 text-xs disabled:opacity-45"
                  >
                    <Trash2 size={13} />
                    <span>Delete Account</span>
                  </button>
                </div>
              </SettingsSection>
            </div>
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
