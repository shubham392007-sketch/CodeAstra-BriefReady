import React, { useState } from "react";
import { Paperclip, Plus, Trash2, Upload } from "lucide-react";

export const OPPORTUNITY_PROJECT_TYPES = [
  "Software development",
  "Design & creative",
  "Writing & content",
  "Marketing",
  "Data & AI",
  "Business & operations",
  "Other",
];

export const OPPORTUNITY_EXPERIENCE_LEVELS = [
  "Any experience",
  "Entry (0–2 years)",
  "Mid-level (2–5 years)",
  "Senior (5+ years)",
  "Principal / Lead",
];

export const OPPORTUNITY_CURRENCIES = ["INR", "USD", "EUR", "GBP"];

export interface OpportunityFormValues {
  title: string;
  summary: string;
  description: string;
  skillsText: string;
  projectType: string;
  category: string;
  budgetType: "fixed" | "hourly" | "range";
  budgetMin: string;
  budgetMax: string;
  currency: string;
  budget: string;
  timeline: string;
  deadline: string;
  experienceLevel: string;
  workMode: "remote" | "onsite" | "hybrid";
  location: string;
}

interface OpportunityFormProps {
  initialValues?: Partial<OpportunityFormValues>;
  existingAttachments?: Array<{ id: string; name: string; size: number }>;
  onDeleteExistingAttachment?: (attachmentId: string) => Promise<void>;
  submitLabelPublish?: string;
  submitLabelDraft?: string;
  allowDraftButton?: boolean;
  busy?: boolean;
  error?: string | null;
  autosaveStatus?: "idle" | "unsaved" | "saving" | "saved" | "error";
  lastSavedAt?: string | null;
  onAutosave?: (values: OpportunityFormValues) => Promise<void>;
  onSubmit: (
    values: OpportunityFormValues,
    files: File[],
    mode: "draft" | "open"
  ) => Promise<void>;
  onCancel?: () => void;
}

const inputCls =
  "w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2.5 font-ui text-sm text-ink placeholder:text-ink/45";
const labelCls =
  "block font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65 mb-1.5";

export const OpportunityForm: React.FC<OpportunityFormProps> = ({
  initialValues,
  existingAttachments = [],
  onDeleteExistingAttachment,
  submitLabelPublish = "Publish Opportunity",
  submitLabelDraft = "Save as Draft",
  allowDraftButton = true,
  busy = false,
  error = null,
  autosaveStatus = "idle",
  lastSavedAt = null,
  onAutosave,
  onSubmit,
  onCancel,
}) => {
  const [values, setValues] = useState<OpportunityFormValues>({
    title: initialValues?.title ?? "",
    summary: initialValues?.summary ?? "",
    description: initialValues?.description ?? "",
    skillsText: initialValues?.skillsText ?? "",
    projectType: initialValues?.projectType ?? OPPORTUNITY_PROJECT_TYPES[0],
    category: initialValues?.category ?? OPPORTUNITY_PROJECT_TYPES[0],
    budgetType: initialValues?.budgetType ?? "fixed",
    budgetMin: initialValues?.budgetMin ?? "",
    budgetMax: initialValues?.budgetMax ?? "",
    currency: initialValues?.currency ?? "INR",
    budget: initialValues?.budget ?? "",
    timeline: initialValues?.timeline ?? "",
    deadline: initialValues?.deadline ?? "",
    experienceLevel: initialValues?.experienceLevel ?? "Mid-level (2–5 years)",
    workMode: initialValues?.workMode ?? "remote",
    location: initialValues?.location ?? "",
  });

  const [files, setFiles] = useState<File[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [skillInput, setSkillInput] = useState("");
  const dirtyRef = React.useRef(false);

  const setField = <K extends keyof OpportunityFormValues>(
    key: K,
    value: OpportunityFormValues[K]
  ) => {
    dirtyRef.current = true;
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  React.useEffect(() => {
    if (!onAutosave || !dirtyRef.current) return;
    const hasMeaningfulInput = Boolean(
      values.title.trim() ||
        values.summary.trim() ||
        values.description.trim() ||
        values.skillsText.trim() ||
        values.timeline.trim() ||
        values.budget.trim() ||
        values.budgetMin.trim()
    );
    if (!hasMeaningfulInput) return;
    const timer = window.setTimeout(() => {
      dirtyRef.current = false;
      void onAutosave(values);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [values, onAutosave]);

  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (autosaveStatus === "unsaved" || autosaveStatus === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [autosaveStatus]);

  const parsedSkills = values.skillsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const addSkillTag = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!parsedSkills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setField("skillsText", [...parsedSkills, clean].join(", "));
    }
    setSkillInput("");
  };

  const removeSkillTag = (target: string) => {
    setField(
      "skillsText",
      parsedSkills.filter((s) => s !== target).join(", ")
    );
  };

  const triggerSubmit = async (mode: "draft" | "open") => {
    setLocalError(null);
    if (mode === "open") {
      if (!values.title.trim()) {
        setLocalError("Opportunity title is required to publish.");
        return;
      }
      if (!values.summary.trim() || !values.description.trim() || !values.timeline.trim()) {
        setLocalError(
          "Summary, detailed requirements, and expected timeline are required to publish."
        );
        return;
      }
      if (!values.budget.trim() && !values.budgetMin.trim() && !values.budgetMax.trim()) {
        setLocalError("Specify a budget or budget range before publishing.");
        return;
      }
    }
    dirtyRef.current = false;
    await onSubmit(values, files, mode);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void triggerSubmit("open");
      }}
      className="space-y-6 rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-card sm:p-7"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="opp-title" className={labelCls}>
            Opportunity Title {allowDraftButton ? "(required to publish)" : "*"}
          </label>
          <input
            id="opp-title"
            maxLength={120}
            value={values.title}
            onChange={(e) => setField("title", e.target.value)}
            placeholder="e.g. Build multi-tenant customer onboarding portal"
            className={inputCls}
          />
        </div>

        <div>
          <label htmlFor="opp-type" className={labelCls}>
            Project Type *
          </label>
          <select
            id="opp-type"
            value={values.projectType}
            onChange={(e) => {
              setField("projectType", e.target.value);
              if (!values.category || values.category === values.projectType) {
                setField("category", e.target.value);
              }
            }}
            className={inputCls}
          >
            {OPPORTUNITY_PROJECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="opp-category" className={labelCls}>
            Project Category
          </label>
          <input
            id="opp-category"
            maxLength={80}
            value={values.category}
            onChange={(e) => setField("category", e.target.value)}
            placeholder="e.g. SaaS Web App, Brand Identity"
            className={inputCls}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="opp-summary" className={labelCls}>
            Short Description *
          </label>
          <input
            id="opp-summary"
            maxLength={260}
            value={values.summary}
            onChange={(e) => setField("summary", e.target.value)}
            placeholder="A crisp 1–2 sentence overview shown on opportunity cards"
            className={inputCls}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="opp-description" className={labelCls}>
            Detailed Project Requirements *
          </label>
          <textarea
            id="opp-description"
            rows={6}
            maxLength={12000}
            value={values.description}
            onChange={(e) => setField("description", e.target.value)}
            placeholder="Outline deliverables, technical or creative constraints, integration needs, and acceptance expectations."
            className={`${inputCls} resize-y`}
          />
        </div>
      </div>

      <div className="border-t border-ink/15 pt-5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60 mb-3">
          Skills &amp; Experience
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="opp-skills-comma" className={labelCls}>
              Required Skills (comma separated or quick add)
            </label>
            <input
              id="opp-skills-comma"
              value={values.skillsText}
              onChange={(e) => setField("skillsText", e.target.value)}
              placeholder="React, TypeScript, Supabase, Figma"
              className={inputCls}
            />
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSkillTag();
                  }
                }}
                placeholder="Add a skill tag"
                aria-label="Add a skill tag"
                className="flex-1 rounded-md border border-ink/50 bg-white px-2.5 py-1.5 font-ui text-xs"
              />
              <button
                type="button"
                onClick={addSkillTag}
                className="br-btn bg-white px-3 py-1.5 text-[11px]"
              >
                <Plus size={12} /> Add
              </button>
            </div>
            {parsedSkills.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {parsedSkills.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => removeSkillTag(skill)}
                    className="inline-flex items-center gap-1 rounded-full border border-ink bg-cream px-2.5 py-1 font-mono text-[10px] font-bold uppercase hover:bg-[#FFD9C2]"
                    title={`Remove ${skill}`}
                  >
                    <span>{skill}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="opp-experience" className={labelCls}>
              Experience Expectations
            </label>
            <select
              id="opp-experience"
              value={values.experienceLevel}
              onChange={(e) => setField("experienceLevel", e.target.value)}
              className={inputCls}
            >
              {OPPORTUNITY_EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="border-t border-ink/15 pt-5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60 mb-3">
          Budget, Timeline &amp; Location
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="opp-budget-type" className={labelCls}>
              Budget Type
            </label>
            <select
              id="opp-budget-type"
              value={values.budgetType}
              onChange={(e) =>
                setField("budgetType", e.target.value as OpportunityFormValues["budgetType"])
              }
              className={inputCls}
            >
              <option value="fixed">Fixed Budget</option>
              <option value="range">Budget Range</option>
              <option value="hourly">Hourly Rate</option>
            </select>
          </div>

          <div>
            <label htmlFor="opp-currency" className={labelCls}>
              Currency
            </label>
            <select
              id="opp-currency"
              value={values.currency}
              onChange={(e) => setField("currency", e.target.value)}
              className={inputCls}
            >
              {OPPORTUNITY_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="opp-budget-label" className={labelCls}>
              Budget Summary *
            </label>
            <input
              id="opp-budget-label"
              value={values.budget}
              onChange={(e) => setField("budget", e.target.value)}
              placeholder="e.g. ₹60,000 or $1,500–$2,500"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="opp-budget-min" className={labelCls}>
              Min Amount (Optional)
            </label>
            <input
              id="opp-budget-min"
              type="number"
              min={0}
              value={values.budgetMin}
              onChange={(e) => setField("budgetMin", e.target.value)}
              placeholder="e.g. 40000"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="opp-budget-max" className={labelCls}>
              Max Amount (Optional)
            </label>
            <input
              id="opp-budget-max"
              type="number"
              min={0}
              value={values.budgetMax}
              onChange={(e) => setField("budgetMax", e.target.value)}
              placeholder="e.g. 80000"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="opp-timeline" className={labelCls}>
              Expected Timeline *
            </label>
            <input
              id="opp-timeline"
              value={values.timeline}
              onChange={(e) => setField("timeline", e.target.value)}
              placeholder="e.g. 4–6 weeks"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="opp-deadline" className={labelCls}>
              Target Deadline (Optional)
            </label>
            <input
              id="opp-deadline"
              type="date"
              value={values.deadline}
              onChange={(e) => setField("deadline", e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="opp-work-mode" className={labelCls}>
              Work Preference
            </label>
            <select
              id="opp-work-mode"
              value={values.workMode}
              onChange={(e) =>
                setField("workMode", e.target.value as OpportunityFormValues["workMode"])
              }
              className={inputCls}
            >
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </div>

          <div>
            <label htmlFor="opp-location" className={labelCls}>
              Location (Optional)
            </label>
            <input
              id="opp-location"
              maxLength={120}
              value={values.location}
              onChange={(e) => setField("location", e.target.value)}
              placeholder="e.g. Bengaluru, India · Remote"
              className={inputCls}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-ink/15 pt-5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink/60 mb-2">
          Attachments (Optional · up to 5 files)
        </p>

        {existingAttachments.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {existingAttachments.map((att) => (
              <div
                key={att.id}
                className="inline-flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-white px-3 py-1.5 font-ui text-xs"
              >
                <Paperclip size={13} />
                <span>{att.name}</span>
                {onDeleteExistingAttachment && (
                  <button
                    type="button"
                    onClick={() => void onDeleteExistingAttachment(att.id)}
                    aria-label={`Remove attachment ${att.name}`}
                    className="text-kesari hover:text-ink"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-ink/45 bg-cream p-5 text-center hover:border-ink hover:bg-white transition-colors">
          <Upload size={20} className="text-ink/70" />
          <span className="mt-2 font-ui text-xs font-bold text-ink">
            Select scope briefs, wireframes, or specs
          </span>
          <span className="mt-1 font-mono text-[10px] uppercase text-ink/55">
            PDF, DOCX, TXT, PNG, JPG · Max 10 MB per file
          </span>
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
            onChange={(e) =>
              setFiles(Array.from(e.target.files ?? []).slice(0, Math.max(0, 5 - existingAttachments.length)))
            }
            className="sr-only"
          />
        </label>

        {files.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {files.map((file, idx) => (
              <li
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between rounded-md border border-ink/25 bg-white px-3 py-1.5 font-ui text-xs"
              >
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setFiles((old) => old.filter((_, i) => i !== idx))}
                  className="ml-2 font-mono text-[10px] font-bold uppercase text-kesari hover:underline"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(localError || error) && (
        <div
          role="alert"
          className="rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          {localError || error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-ink/15 pt-4">
        <div className="font-mono text-[10px] font-bold uppercase text-ink/60">
          {autosaveStatus === "saving" && "Saving draft..."}
          {autosaveStatus === "saved" && (
            <span className="text-emerald-800">
              Saved{lastSavedAt ? ` at ${new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
          )}
          {autosaveStatus === "unsaved" && "Unsaved changes"}
          {autosaveStatus === "error" && (
            <span className="text-red-700">Autosave failed — use Save as Draft to retry</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
        {onCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="br-btn bg-white px-4 py-2.5 text-xs"
          >
            Cancel
          </button>
        )}
        {allowDraftButton && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerSubmit("draft")}
            className="br-btn br-btn-ghost px-4 py-2.5 text-xs disabled:opacity-50"
          >
            {busy ? "Saving..." : submitLabelDraft}
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="br-btn br-btn-haldi px-5 py-2.5 text-xs disabled:opacity-50"
        >
          {busy ? "Publishing..." : submitLabelPublish}
        </button>
        </div>
      </div>
    </form>
  );
};
