import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import {
  OpportunityForm,
  type OpportunityFormValues,
} from "@/components/client/OpportunityForm";
import {
  createClientOpportunity,
  deleteClientOpportunityAttachment,
  getClientOpportunity,
  inviteFreelancerToOpportunity,
  updateClientOpportunity,
  uploadClientOpportunityAttachments,
  type ClientOpportunity,
} from "@/lib/api";

export const ClientCreateOpportunityPage: React.FC = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const inviteFreelancerId = searchParams.get("inviteFreelancerId");
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [existing, setExisting] = useState<ClientOpportunity | null>(null);
  const [draftId, setDraftId] = useState<string | null>(id ?? null);
  const [revision, setRevision] = useState<number>(1);
  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<
    "idle" | "unsaved" | "saving" | "saved" | "error"
  >("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `draft_${crypto.randomUUID()}`
      : `draft_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );
  const savingLockRef = useRef<boolean>(false);

  useEffect(() => {
    if (!id) return;
    setDraftId(id);
    setLoading(true);
    getClientOpportunity(id)
      .then((res) => {
        setExisting(res.opportunity);
        setRevision(res.opportunity.revision ?? 1);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load opportunity.")
      )
      .finally(() => setLoading(false));
  }, [id]);

  const persistDraftOrPublish = useCallback(
    async (
      values: OpportunityFormValues,
      files: File[],
      mode: "draft" | "open",
      isAutosave = false
    ) => {
      if (savingLockRef.current) return;
      savingLockRef.current = true;
      if (!isAutosave) setBusy(true);
      setAutosaveStatus("saving");
      setError(null);

      const skills = values.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const budgetMin = values.budgetMin.trim() ? Number(values.budgetMin) : null;
      const budgetMax = values.budgetMax.trim() ? Number(values.budgetMax) : null;

      try {
        let savedOpp: ClientOpportunity;
        if (draftId) {
          savedOpp = await updateClientOpportunity(draftId, {
            title: values.title.trim(),
            summary: values.summary.trim(),
            description: values.description.trim(),
            skills,
            projectType: values.projectType,
            category: values.category.trim() || values.projectType,
            budgetType: values.budgetType,
            budgetMin,
            budgetMax,
            currency: values.currency,
            budget: values.budget.trim(),
            timeline: values.timeline.trim(),
            deadline: values.deadline.trim() || null,
            experienceLevel: values.experienceLevel,
            workMode: values.workMode,
            location: values.location.trim() || null,
            lifecycleStatus: mode,
            expectedRevision: revision,
          });
          if (files.length > 0) {
            await uploadClientOpportunityAttachments(draftId, files);
          }
        } else {
          savedOpp = await createClientOpportunity({
            title: values.title.trim(),
            summary: values.summary.trim(),
            description: values.description.trim(),
            skills,
            projectType: values.projectType,
            category: values.category.trim() || values.projectType,
            budgetType: values.budgetType,
            budgetMin,
            budgetMax,
            currency: values.currency,
            budget: values.budget.trim(),
            timeline: values.timeline.trim(),
            deadline: values.deadline.trim() || undefined,
            experienceLevel: values.experienceLevel,
            workMode: values.workMode,
            location: values.location.trim(),
            lifecycleStatus: mode,
            idempotencyKey: idempotencyKeyRef.current,
            attachments: files,
          });
          setDraftId(savedOpp.id);
          if (mode === "draft") {
            navigate(`/client/opportunities/${savedOpp.id}/edit`, { replace: true });
          }
        }

        setExisting(savedOpp);
        setRevision(savedOpp.revision ?? revision + 1);
        setAutosaveStatus("saved");
        setLastSavedAt(savedOpp.updatedAt || new Date().toISOString());

        if (mode === "open") {
          if (inviteFreelancerId) {
            await inviteFreelancerToOpportunity(inviteFreelancerId, {
              listingId: savedOpp.id,
              message: "We published this opportunity and would welcome your proposal.",
            }).catch(() => undefined);
          }
          navigate(`/client/opportunities/${savedOpp.id}`);
        }
      } catch (err) {
        setAutosaveStatus("error");
        if (!isAutosave) {
          setError(err instanceof Error ? err.message : "Could not save opportunity.");
        }
      } finally {
        savingLockRef.current = false;
        if (!isAutosave) setBusy(false);
      }
    },
    [draftId, inviteFreelancerId, navigate, revision]
  );

  const handleSubmit = async (
    values: OpportunityFormValues,
    files: File[],
    mode: "draft" | "open"
  ) => {
    await persistDraftOrPublish(values, files, mode, false);
  };

  const handleAutosave = useCallback(
    async (values: OpportunityFormValues) => {
      if (existing && existing.lifecycleStatus !== "draft") return;
      await persistDraftOrPublish(values, [], "draft", true);
    },
    [existing, persistDraftOrPublish]
  );

  return (
    <ClientShell
      activeSection={isEdit ? "opportunities" : "create-opportunity"}
      pageTitle={isEdit ? "EDIT OPPORTUNITY" : "CREATE OPPORTUNITY"}
      pageDescription={
        isEdit
          ? "Update scope, budget, attachments, or publish your saved draft."
          : "Define your project scope, skills, budget, and timeline. Drafts autosave automatically."
      }
      breadcrumbLabel={isEdit ? "Edit Opportunity" : "Create Opportunity"}
      primaryAction={
        <Link to="/client/opportunities" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> My Opportunities
        </Link>
      }
    >
      {loading ? (
        <div className="h-96 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : isEdit && !existing ? (
        <div className="rounded-xl border-2 border-ink bg-[#FFD9C2] p-6 font-ui text-sm font-semibold">
          {error || "Opportunity not found."}
        </div>
      ) : (
        <OpportunityForm
          key={existing?.id ?? "new"}
          initialValues={
            existing
              ? {
                  title: existing.title,
                  summary: existing.summary,
                  description: existing.description,
                  skillsText: existing.skills.join(", "),
                  projectType: existing.projectType,
                  category: existing.category,
                  budgetType:
                    existing.budgetType === "hourly" || existing.budgetType === "range"
                      ? existing.budgetType
                      : "fixed",
                  budgetMin: existing.budgetMin != null ? String(existing.budgetMin) : "",
                  budgetMax: existing.budgetMax != null ? String(existing.budgetMax) : "",
                  currency: existing.currency,
                  budget: existing.budget,
                  timeline: existing.timeline,
                  deadline: existing.deadline ?? "",
                  experienceLevel: existing.experienceLevel,
                  workMode:
                    existing.workMode === "onsite" || existing.workMode === "hybrid"
                      ? existing.workMode
                      : "remote",
                  location: existing.location ?? "",
                }
              : undefined
          }
          existingAttachments={existing?.attachments ?? []}
          onDeleteExistingAttachment={
            existing
              ? async (attachmentId) => {
                  await deleteClientOpportunityAttachment(existing.id, attachmentId);
                  setExisting((prev) =>
                    prev
                      ? {
                          ...prev,
                          attachments: prev.attachments.filter((a) => a.id !== attachmentId),
                        }
                      : prev
                  );
                }
              : undefined
          }
          submitLabelPublish={
            existing && existing.lifecycleStatus !== "draft"
              ? "Save Changes"
              : "Publish Opportunity"
          }
          allowDraftButton={!existing || existing.lifecycleStatus === "draft"}
          busy={busy}
          error={error}
          autosaveStatus={autosaveStatus}
          lastSavedAt={lastSavedAt}
          onAutosave={!existing || existing.lifecycleStatus === "draft" ? handleAutosave : undefined}
          onSubmit={handleSubmit}
          onCancel={() => navigate("/client/opportunities")}
        />
      )}
    </ClientShell>
  );
};
