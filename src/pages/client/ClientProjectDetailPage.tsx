import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Download,
  FileText,
  MessageCircle,
  Save,
  Send,
  UserRound,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import { ConfirmActionModal } from "@/components/client/ConfirmActionModal";
import {
  addClientProjectActivity,
  downloadMarketplaceAttachment,
  getClientProjectDetail,
  resolveConversationApi,
  updateClientProject,
  type ClientApplicationItem,
  type ClientOpportunity,
  type ClientProject,
  type ClientProjectActivityItem,
  type ClientProjectStatus,
  type MarketplaceProfile,
} from "@/lib/api";

const PROJECT_STATUSES: Array<{ value: ClientProjectStatus; label: string }> = [
  { value: "pending_start", label: "Pending Start" },
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On Hold" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const ClientProjectDetailPage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<ClientProject | null>(null);
  const [freelancerProfile, setFreelancerProfile] =
    useState<MarketplaceProfile | null>(null);
  const [listing, setListing] = useState<ClientOpportunity | null>(null);
  const [application, setApplication] = useState<ClientApplicationItem | null>(null);
  const [attachments, setAttachments] = useState<
    Array<{ id: string; name: string; mimeType: string; size: number }>
  >([]);
  const [activity, setActivity] = useState<ClientProjectActivityItem[]>([]);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [requirements, setRequirements] = useState("");
  const [status, setStatus] = useState<ClientProjectStatus>("pending_start");
  const [startDate, setStartDate] = useState("");
  const [expectedDeadline, setExpectedDeadline] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");

  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getClientProjectDetail(id);
      setProject(res.project);
      setFreelancerProfile(res.freelancerProfile);
      setListing(res.listing);
      setApplication(res.application);
      setAttachments(res.attachments);
      setActivity(res.activity);
      setTitle(res.project.title);
      setSummary(res.project.summary);
      setRequirements(res.project.requirements);
      setStatus(res.project.status);
      setStartDate(res.project.startDate ?? "");
      setExpectedDeadline(res.project.expectedDeadline ?? "");
      setBudget(res.project.budget);
      setTimeline(res.project.timeline);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load project.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveChanges = async (overrideStatus?: ClientProjectStatus) => {
    if (!project) return;
    const nextStatus = overrideStatus ?? status;
    if (nextStatus === "cancelled" && project.status !== "cancelled" && !overrideStatus) {
      setConfirmCancel(true);
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateClientProject(project.id, {
        title: title.trim(),
        summary: summary.trim(),
        requirements: requirements.trim(),
        status: nextStatus,
        startDate: startDate || null,
        expectedDeadline: expectedDeadline || null,
        budget: budget.trim(),
        timeline: timeline.trim(),
      });
      setProject(updated);
      setStatus(updated.status);
      setConfirmCancel(false);
      setNotice("Project details saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setBusy(false);
    }
  };

  const submitActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !noteBody.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await addClientProjectActivity(project.id, {
        title: noteTitle.trim() || "Status update",
        body: noteBody.trim(),
      });
      setActivity((prev) => [created, ...prev]);
      setNoteTitle("");
      setNoteBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post activity update.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClientShell
      activeSection="projects"
      pageTitle="PROJECT MANAGEMENT"
      pageDescription="Track project lifecycle, scope, dates, assigned freelancer, and chronological activity."
      breadcrumbLabel={project?.title || "Project"}
      primaryAction={
        <Link to="/client/projects" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> My Projects
        </Link>
      }
    >
      {loading ? (
        <div className="h-80 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : error && !project ? (
        <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-5 font-ui text-sm font-bold">
          {error}
        </div>
      ) : project ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            {error && (
              <div role="alert" className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-bold">
                {notice}
              </div>
            )}

            {/* Overview & Editable Scope */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveChanges();
              }}
              className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-3xl uppercase text-ink">
                  {project.title}
                </h2>
                <ClientStatusBadge status={project.status} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Project Title
                  <input
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Project Status
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClientProjectStatus)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  >
                    {PROJECT_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Start Date
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Expected Completion Date
                  <input
                    type="date"
                    value={expectedDeadline}
                    onChange={(e) => setExpectedDeadline(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Budget
                  <input
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Timeline
                  <input
                    value={timeline}
                    onChange={(e) => setTimeline(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="sm:col-span-2 block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Summary
                  <input
                    maxLength={400}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>

                <label className="sm:col-span-2 block font-mono text-[10px] font-bold uppercase text-ink/65">
                  Requirements &amp; Scope
                  <textarea
                    rows={6}
                    maxLength={12000}
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
                  />
                </label>
              </div>

              {attachments.length > 0 && (
                <div className="border-t border-ink/15 pt-4">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    Opportunity Attachments
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() =>
                          void downloadMarketplaceAttachment(att.id, att.name).catch((err) =>
                            setError(err instanceof Error ? err.message : "Download failed.")
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-white px-3 py-1.5 font-ui text-xs font-semibold hover:bg-haldi"
                      >
                        <FileText size={13} />
                        <span>{att.name}</span>
                        <Download size={12} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end border-t border-ink/15 pt-4">
                <button
                  type="submit"
                  disabled={busy}
                  className="br-btn br-btn-haldi px-5 py-2.5 text-xs"
                >
                  <Save size={14} /> {busy ? "Saving..." : "Save Project Changes"}
                </button>
              </div>
            </form>

            {/* Project Activity & Status Updates */}
            <section className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card space-y-4">
              <h3 className="font-display text-2xl uppercase text-ink">
                Project Activity &amp; Updates
              </h3>

              <form onSubmit={submitActivity} className="rounded-lg border-2 border-ink bg-white p-4 space-y-3">
                <input
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Update title (e.g. Kickoff notes, Scope confirmation)"
                  aria-label="Activity update title"
                  className="w-full rounded-md border border-ink/40 bg-cream/30 px-3 py-2 font-ui text-xs text-ink"
                />
                <textarea
                  required
                  rows={3}
                  maxLength={2000}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Log a status note, decision, or check-in..."
                  aria-label="Activity update body"
                  className="w-full rounded-md border border-ink/40 bg-cream/30 px-3 py-2 font-ui text-xs text-ink"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy || !noteBody.trim()}
                    className="br-btn br-btn-mor px-4 py-2 text-xs disabled:opacity-50"
                  >
                    <Send size={13} /> Post Update
                  </button>
                </div>
              </form>

              {activity.length === 0 ? (
                <p className="font-ui text-xs text-ink/70">No activity recorded yet.</p>
              ) : (
                <ol className="space-y-2.5">
                  {activity.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-ink/25 bg-white p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-ui text-xs font-bold text-ink">
                          {item.title}
                        </span>
                        <span className="font-mono text-[9px] uppercase text-ink/55">
                          {item.actorName} ({item.actorRole}) ·{" "}
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {item.body && (
                        <p className="mt-1.5 whitespace-pre-wrap font-ui text-xs text-ink/80">
                          {item.body}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {/* Right Sidebar: Freelancer & Related Opportunity */}
          <aside className="space-y-5">
            <section className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                Assigned Freelancer
              </p>
              {freelancerProfile ? (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-mor">
                      <UserRound size={18} />
                    </span>
                    <div>
                      <Link
                        to={`/client/freelancers/${freelancerProfile.userId}`}
                        className="font-display text-xl uppercase text-ink hover:underline"
                      >
                        {freelancerProfile.displayName}
                      </Link>
                      {freelancerProfile.allowClientViewProfile && freelancerProfile.role && (
                        <p className="font-mono text-[10px] uppercase text-ink/60">
                          {freelancerProfile.role}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await resolveConversationApi(
                            application
                              ? { contextType: "application", applicationId: application.id }
                              : { contextType: "client_project", clientProjectId: project.id }
                          );
                          navigate(`/client/conversations/${encodeURIComponent(res.conversationId)}`);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not open chat.");
                        }
                      }}
                      className="br-btn br-btn-haldi flex-1 justify-center px-3 py-2 text-xs"
                    >
                      <MessageCircle size={13} /> Open Chat
                    </button>
                    {application && (
                      <Link
                        to={`/client/applications/${application.id}`}
                        className="br-btn bg-white px-3 py-2 text-xs"
                      >
                        Application
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-2 font-ui text-xs text-ink/70">
                  No freelancer assigned to this project.
                </p>
              )}
            </section>

            {listing && (
              <section className="rounded-xl border-2 border-ink bg-cream p-5 shadow-sticker space-y-2">
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60">
                  Related Opportunity
                </p>
                <Link
                  to={`/client/opportunities/${listing.id}`}
                  className="block font-display text-xl uppercase text-ink hover:underline"
                >
                  {listing.title}
                </Link>
                <p className="font-ui text-xs text-ink/75">{listing.summary}</p>
              </section>
            )}
          </aside>
        </div>
      ) : null}

      <ConfirmActionModal
        open={confirmCancel}
        title="Cancel Client Project"
        description="Mark this project as cancelled? You can still view its history afterward."
        confirmLabel="Confirm Cancellation"
        confirmTone="danger"
        busy={busy}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => void saveChanges("cancelled")}
      />
    </ClientShell>
  );
};
