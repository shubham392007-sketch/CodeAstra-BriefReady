import React, { useEffect, useState } from "react";
import { Building2, ExternalLink, Save } from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import {
  getClientProfileApi,
  saveClientProfileApi,
  type ClientProfileData,
} from "@/lib/api";

const CLIENT_TYPES = [
  { value: "individual", label: "Individual / Solo Founder" },
  { value: "startup", label: "Startup" },
  { value: "agency", label: "Agency / Studio" },
  { value: "enterprise", label: "Enterprise / Company" },
  { value: "nonprofit", label: "Nonprofit / Institution" },
];

const blankClientProfile: ClientProfileData = {
  userId: "",
  email: "",
  role: "client",
  authProvider: "email",
  accountStatus: "active",
  fullName: "",
  organizationName: "",
  clientType: "individual",
  industry: "",
  location: "",
  description: "",
  website: "",
  contactPreferences: {
    preferredChannel: "in_app",
    showLocation: true,
    timezone: "",
    contactEmail: "",
  },
  createdAt: "",
  updatedAt: "",
};

const inputCls =
  "w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2.5 font-ui text-sm text-ink placeholder:text-ink/45";
const labelCls =
  "block font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65 mb-1.5";

export const ClientProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<ClientProfileData>(blankClientProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true);
    getClientProfileApi()
      .then((data) => setProfile(data))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load client profile.")
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.fullName.trim()) {
      setError("Full name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await saveClientProfileApi({
        fullName: profile.fullName,
        organizationName: profile.organizationName,
        clientType: profile.clientType,
        industry: profile.industry,
        location: profile.location,
        description: profile.description,
        website: profile.website,
        contactPreferences: profile.contactPreferences,
      });
      setProfile(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save client profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ClientShell
      activeSection="profile"
      pageTitle="CLIENT PROFILE"
      pageDescription="Manage your organization identity, hiring context, and communication preferences."
      breadcrumbLabel="Client Profile"
    >
      {loading ? (
        <div className="h-80 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <form
            onSubmit={handleSave}
            className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card space-y-5"
          >
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-mor">
                <Building2 size={20} />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                  Client Identity
                </p>
                <h2 className="font-display text-2xl uppercase text-ink">
                  {profile.organizationName || profile.fullName || "Client Profile"}
                </h2>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="client-full-name" className={labelCls}>
                  Full Name *
                </label>
                <input
                  id="client-full-name"
                  required
                  maxLength={120}
                  value={profile.fullName}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, fullName: e.target.value }))
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="client-org-name" className={labelCls}>
                  Organization / Company Name
                </label>
                <input
                  id="client-org-name"
                  maxLength={120}
                  value={profile.organizationName}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, organizationName: e.target.value }))
                  }
                  placeholder="e.g. Northstar Labs"
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="client-type" className={labelCls}>
                  Client Type
                </label>
                <select
                  id="client-type"
                  value={profile.clientType}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, clientType: e.target.value }))
                  }
                  className={inputCls}
                >
                  {CLIENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="client-industry" className={labelCls}>
                  Industry
                </label>
                <input
                  id="client-industry"
                  maxLength={100}
                  value={profile.industry}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, industry: e.target.value }))
                  }
                  placeholder="e.g. Fintech, E-commerce, Healthcare"
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="client-location" className={labelCls}>
                  Location
                </label>
                <input
                  id="client-location"
                  maxLength={120}
                  value={profile.location}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, location: e.target.value }))
                  }
                  placeholder="e.g. Mumbai, India"
                  className={inputCls}
                />
              </div>

              <div>
                <label htmlFor="client-website" className={labelCls}>
                  Website (https://)
                </label>
                <input
                  id="client-website"
                  type="url"
                  value={profile.website}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, website: e.target.value }))
                  }
                  placeholder="https://company.example.com"
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="client-description" className={labelCls}>
                  Organization &amp; Project Background
                </label>
                <textarea
                  id="client-description"
                  rows={5}
                  maxLength={2000}
                  value={profile.description}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Describe what your team builds and what kinds of collaborations you typically hire for."
                  className={`${inputCls} resize-y`}
                />
              </div>
            </div>

            <div className="border-t border-ink/15 pt-4 space-y-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                Contact Preferences (Private unless shared)
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="client-channel" className={labelCls}>
                    Preferred Communication Channel
                  </label>
                  <select
                    id="client-channel"
                    value={profile.contactPreferences.preferredChannel}
                    onChange={(e) =>
                      setProfile((p) => ({
                        ...p,
                        contactPreferences: {
                          ...p.contactPreferences,
                          preferredChannel: e.target.value,
                        },
                      }))
                    }
                    className={inputCls}
                  >
                    <option value="in_app">BriefReady Private Chat</option>
                    <option value="email">Email Follow-up</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="client-timezone" className={labelCls}>
                    Timezone
                  </label>
                  <input
                    id="client-timezone"
                    maxLength={80}
                    value={profile.contactPreferences.timezone}
                    onChange={(e) =>
                      setProfile((p) => ({
                        ...p,
                        contactPreferences: {
                          ...p.contactPreferences,
                          timezone: e.target.value,
                        },
                      }))
                    }
                    placeholder="e.g. IST (UTC+5:30)"
                    className={inputCls}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 rounded-lg border-[1.5px] border-ink bg-white p-3 font-ui text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.contactPreferences.showLocation}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      contactPreferences: {
                        ...p.contactPreferences,
                        showLocation: e.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 accent-[#8FCDEE]"
                />
                <span>Display location context on posted opportunities</span>
              </label>
            </div>

            {error && (
              <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
                {error}
              </div>
            )}
            {saved && (
              <div role="status" className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-bold">
                Client profile saved successfully.
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="br-btn br-btn-haldi px-5 py-2.5 text-xs"
              >
                <Save size={14} /> {saving ? "Saving..." : "Save Client Profile"}
              </button>
            </div>
          </form>

          <aside className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker space-y-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
              Account &amp; Preview
            </p>
            <div>
              <h3 className="font-display text-2xl uppercase text-ink">
                {profile.organizationName || profile.fullName}
              </h3>
              <p className="font-mono text-[10px] uppercase text-ink/60">
                {profile.clientType} {profile.industry ? `· ${profile.industry}` : ""}
              </p>
            </div>
            {profile.description && (
              <p className="whitespace-pre-wrap font-ui text-xs leading-relaxed text-ink/80">
                {profile.description}
              </p>
            )}
            {profile.website && (
              <a
                href={profile.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-ui text-xs font-bold underline"
              >
                <ExternalLink size={12} /> {profile.website}
              </a>
            )}
            <div className="border-t border-ink/15 pt-3 font-mono text-[10px] text-ink/65 space-y-1">
              <p>Role: {profile.role.toUpperCase()} (database-enforced)</p>
              <p>Auth: {profile.authProvider.toUpperCase()}</p>
              <p>Email: {profile.email}</p>
            </div>
          </aside>
        </div>
      )}
    </ClientShell>
  );
};
