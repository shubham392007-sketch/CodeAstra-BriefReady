import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  FolderKanban,
  Plus,
  Search,
  X,
} from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { ClientStatusBadge } from "@/components/client/ClientStatusBadge";
import {
  createClientProject,
  listClientProjects,
  type ClientProject,
  type ClientProjectStatus,
} from "@/lib/api";

type ProjectTab = "all" | ClientProjectStatus;

export const ClientProjectsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<ProjectTab>(
    (searchParams.get("status") as ProjectTab) || "all"
  );
  const [q, setQ] = useState("");
  const [projects, setProjects] = useState<ClientProject[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending_start: 0,
    active: 0,
    on_hold: 0,
    completed: 0,
    cancelled: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listClientProjects({ status: tab, q });
      setProjects(res.projects);
      setCounts(res.counts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load client projects."
      );
    } finally {
      setLoading(false);
    }
  }, [q, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ClientShell
      activeSection="projects"
      pageTitle="MY PROJECTS"
      pageDescription="Manage projects created from accepted freelancer collaborations or started directly by your team."
      breadcrumbLabel="My Projects"
      primaryAction={
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>New Project</span>
        </button>
      }
    >
      <div className="mb-5 flex flex-col gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Project status filter">
          {(
            [
              ["all", `All (${counts.all})`],
              ["pending_start", `Pending Start (${counts.pending_start})`],
              ["active", `Active (${counts.active})`],
              ["on_hold", `On Hold (${counts.on_hold})`],
              ["completed", `Completed (${counts.completed})`],
              ["cancelled", `Cancelled (${counts.cancelled})`],
            ] as Array<[ProjectTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                const next = new URLSearchParams(searchParams);
                if (id === "all") next.delete("status");
                else next.set("status", id);
                setSearchParams(next, { replace: true });
              }}
              className={`rounded-full border-2 border-ink px-3.5 py-1.5 font-ui text-xs font-bold uppercase transition-colors ${
                tab === id
                  ? "bg-mor text-ink shadow-sticker"
                  : "bg-cream text-ink/75 hover:bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="relative sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search projects or freelancer..."
            aria-label="Search client projects"
            className="w-full rounded-full border-2 border-ink bg-white py-2 pl-9 pr-3 font-ui text-xs text-ink"
          />
        </label>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center">
          <FolderKanban size={32} className="mx-auto text-ink/55" />
          <h2 className="mt-3 font-display text-2xl uppercase">No client projects yet</h2>
          <p className="mx-auto mt-1 max-w-md font-ui text-xs text-ink/70">
            Projects appear here when you accept a freelancer application or create a project directly.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="br-btn br-btn-haldi px-4 py-2 text-xs"
            >
              Create Project
            </button>
            <Link to="/client/applications" className="br-btn br-btn-mor px-4 py-2 text-xs">
              Review Applications
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/client/projects/${project.id}`}
              className="flex flex-col rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker hover:shadow-card transition-shadow"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-2xl uppercase leading-tight text-ink">
                  {project.title}
                </h2>
                <ClientStatusBadge status={project.status} />
              </div>

              <p className="mt-2 line-clamp-2 font-ui text-xs text-ink/75">
                {project.summary || "No project summary provided."}
              </p>

              <div className="mt-4 space-y-1.5 border-t border-ink/15 pt-3 font-mono text-[10px] text-ink/70">
                <p>
                  <strong>Freelancer:</strong>{" "}
                  {project.freelancerName || "Not assigned"}
                </p>
                {project.listingTitle && (
                  <p className="truncate">
                    <strong>Opportunity:</strong> {project.listingTitle}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays size={11} />
                    Start: {project.startDate || "Not set"}
                  </span>
                  <span>
                    Due: {project.expectedDeadline || "Not set"}
                  </span>
                </div>
                <p className="truncate text-ink/60">
                  Recent: {project.lastActivityTitle}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}

      {createOpen && (
        <CreateClientProjectModal
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            void load();
          }}
        />
      )}
    </ClientShell>
  );
};

const CreateClientProjectModal: React.FC<{
  onClose: () => void;
  onCreated: () => void;
}> = ({ onClose, onCreated }) => {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [requirements, setRequirements] = useState("");
  const [budget, setBudget] = useState("");
  const [timeline, setTimeline] = useState("");
  const [startDate, setStartDate] = useState("");
  const [expectedDeadline, setExpectedDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createClientProject({
        title: title.trim(),
        summary: summary.trim(),
        requirements: requirements.trim(),
        budget: budget.trim(),
        timeline: timeline.trim(),
        startDate: startDate || undefined,
        expectedDeadline: expectedDeadline || undefined,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-client-project-title"
    >
      <form
        onSubmit={submit}
        className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border-2 border-ink bg-cream p-6 shadow-card space-y-4"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-ink bg-cream-2"
        >
          <X size={15} />
        </button>

        <h2 id="create-client-project-title" className="font-display text-3xl uppercase">
          Create Client Project
        </h2>

        <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
          Project Title *
          <input
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Website Redesign Phase 1"
            className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
          />
        </label>

        <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
          Summary
          <input
            maxLength={400}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Short overview of the deliverables"
            className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
          />
        </label>

        <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
          Requirements &amp; Scope
          <textarea
            rows={4}
            maxLength={12000}
            value={requirements}
            onChange={(e) => setRequirements(e.target.value)}
            placeholder="Document deliverables, goals, and key constraints..."
            className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
            Budget (Optional)
            <input
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="e.g. ₹65,000"
              className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
            />
          </label>
          <label className="block font-mono text-[10px] font-bold uppercase text-ink/65">
            Timeline (Optional)
            <input
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              placeholder="e.g. 6 weeks"
              className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
            />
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
            Expected Deadline
            <input
              type="date"
              value={expectedDeadline}
              onChange={(e) => setExpectedDeadline(e.target.value)}
              className="mt-1 w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-sm text-ink"
            />
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-md border border-ink bg-[#FFD9C2] p-2.5 font-ui text-xs font-bold">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="br-btn bg-white px-4 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="br-btn br-btn-haldi px-5 py-2 text-xs"
          >
            {busy ? "Creating..." : "Create Project"}
          </button>
        </div>
      </form>
    </div>
  );
};
