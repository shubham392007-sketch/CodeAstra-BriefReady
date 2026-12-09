import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Check, LogOut, Save, Trash2, X } from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { SettingsSection } from "@/components/app/phase2/SettingsSection";
import { useAuth } from "@/context/AuthContext";
import { deleteAccountApi } from "@/lib/api";
import { POST_AUTH_NEXT_STORAGE_KEY } from "@/lib/routeGuardHelpers";
import { supabase } from "@/lib/supabaseClient";

export const ClientSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user: supaUser, profile, refreshProfile, signOut } = useAuth();
  const [profileFullName, setProfileFullName] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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
    setProfileFullName(profile?.full_name || "");
    setProfileAvatarUrl(profile?.avatar_url || "");
  }, [profile?.avatar_url, profile?.full_name]);

  return (
    <ClientShell
      activeSection="settings"
      pageTitle="CLIENT SETTINGS"
      pageDescription="Manage your Supabase authentication settings, password, privacy documentation, and account lifecycle."
      breadcrumbLabel="Settings"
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

      <div className="space-y-6 max-w-4xl">
        <SettingsSection
          title="ACCOUNT IDENTITY"
          description="Authenticated Supabase client session."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 font-ui text-xs">
            <div className="rounded-md border border-ink/25 bg-cream p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                FULL NAME
              </p>
              <p className="mt-1 font-bold text-ink">
                {profile?.full_name || supaUser?.email || "Client"}
              </p>
            </div>
            <div className="rounded-md border border-ink/25 bg-cream p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                EMAIL
              </p>
              <p className="mt-1 font-mono font-bold text-ink">
                {profile?.email || supaUser?.email || "—"}
              </p>
            </div>
            <div className="rounded-md border border-ink/25 bg-cream p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                ACCOUNT ROLE
              </p>
              <p className="mt-1 font-mono font-bold uppercase text-ink">
                {profile?.role || "client"} ({profile?.auth_provider || "email"})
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
                  showError("Display name cannot be empty.");
                  return;
                }
                if (cleanAvatar) {
                  try {
                    const parsed = new URL(cleanAvatar);
                    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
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
                  showNotice("Account display settings updated.");
                } catch (err) {
                  showError(
                    err instanceof Error ? err.message : "Update failed."
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-5">
                <label
                  htmlFor="client-settings-name"
                  className="block font-mono text-[10px] font-bold uppercase text-ink/60 mb-1"
                >
                  Account Display Name
                </label>
                <input
                  id="client-settings-name"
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
                  htmlFor="client-settings-avatar"
                  className="block font-mono text-[10px] font-bold uppercase text-ink/60 mb-1"
                >
                  Avatar URL (Optional)
                </label>
                <input
                  id="client-settings-avatar"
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

          <div className="mt-4 flex flex-wrap gap-3">
            <Link to="/client/profile" className="br-btn br-btn-mor px-3.5 py-2 text-xs">
              Edit Organization Profile
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await signOut();
                  try {
                    window.sessionStorage.removeItem(POST_AUTH_NEXT_STORAGE_KEY);
                  } catch {
                    // ignore
                  }
                  navigate("/login", { replace: true });
                } catch (err) {
                  showError(
                    err instanceof Error ? err.message : "Sign out failed."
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
            description="Update your Supabase client account password."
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
                    err instanceof Error ? err.message : "Password update failed."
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
          title="PRIVACY & DATA"
          description="Review BriefReady privacy and data handling policies."
        >
          <div className="flex flex-wrap gap-4 font-ui text-xs font-bold">
            <Link to="/privacy" className="underline decoration-kesari decoration-2 underline-offset-2">
              Privacy Policy →
            </Link>
            <Link to="/data-handling" className="underline decoration-kesari decoration-2 underline-offset-2">
              Data Handling →
            </Link>
            <Link to="/security" className="underline decoration-kesari decoration-2 underline-offset-2">
              Security →
            </Link>
          </div>
        </SettingsSection>

        <SettingsSection
          title="DELETE ACCOUNT & DATA"
          description="Permanently delete your client account, opportunities, client projects, and private attachments."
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
                  await deleteAccountApi();
                  try {
                    window.sessionStorage.removeItem(POST_AUTH_NEXT_STORAGE_KEY);
                  } catch {
                    // ignore
                  }
                  navigate("/signup?type=client", { replace: true });
                } catch (err) {
                  showError(
                    err instanceof Error ? err.message : "Account deletion failed."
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
    </ClientShell>
  );
};
