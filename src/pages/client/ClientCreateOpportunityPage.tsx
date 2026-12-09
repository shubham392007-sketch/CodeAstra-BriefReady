import React, { useEffect, useState } from "react";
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
  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getClientOpportunity(id)
      .then((res) => setExisting(res.opportunity))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load opportunity.")
      )
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (
    values: OpportunityFormValues,
    files: File[],
    mode: "draft" | "open"
  ) => {
    setBusy(true);
    setError(null);
    const skills = values.skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const budgetMin = values.budgetMin.trim() ? Number(values.budgetMin) : null;
    const budgetMax = values.budgetMax.trim() ? Number(values.budgetMax) : null;

    try {
      if (isEdit && id) {
        await updateClientOpportunity(id, {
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
        });
        if (files.length > 0) {
          await uploadClientOpportunityAttachments(id, files);
        }
        navigate(`/client/opportunities/${id}`);
      } else {
        const created = await createClientOpportunity({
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
          attachments: files,
        });
        if (inviteFreelancerId && mode === "open") {
          await inviteFreelancerToOpportunity(inviteFreelancerId, {
            listingId: created.id,
            message: "We published this opportunity and would welcome your proposal.",
          }).catch(() => undefined);
        }
        navigate(`/client/opportunities/${created.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save opportunity.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ClientShell
      activeSection={isEdit ? "opportunities" : "create-opportunity"}
      pageTitle={isEdit ? "EDIT OPPORTUNITY" : "CREATE OPPORTUNITY"}
      pageDescription={
        isEdit
          ? "Update project requirements, budget, timeline, skills, and publication state."
          : "Define your project scope, skills, budget, and timeline to publish or save as a draft."
      }
      breadcrumbLabel={isEdit ? "Edit Opportunity" : "Create Opportunity"}
      primaryAction={
        <Link to="/client/opportunities" className="br-btn br-btn-mor px-4 py-2.5">
          <ArrowLeft size={14} /> Back to Opportunities
        </Link>
      }
    >
      {inviteFreelancerId && !isEdit && (
        <div className="mb-4 rounded-lg border-2 border-ink bg-mor/30 p-3 font-ui text-xs font-semibold text-ink">
          Publishing this opportunity will automatically send an invitation to the selected freelancer.
        </div>
      )}

      {loading ? (
        <div className="h-96 animate-pulse rounded-xl border-2 border-ink/15 bg-cream-2" />
      ) : (
        <OpportunityForm
          initialValues={
            existing
              ? {
                  title: existing.title,
                  summary: existing.summary,
                  description: existing.description,
                  skillsText: existing.skills.join(", "),
                  projectType: existing.projectType,
                  category: existing.category,
                  budgetType: (existing.budgetType as "fixed" | "hourly" | "range") || "fixed",
                  budgetMin: existing.budgetMin !== null ? String(existing.budgetMin) : "",
                  budgetMax: existing.budgetMax !== null ? String(existing.budgetMax) : "",
                  currency: existing.currency || "INR",
                  budget: existing.budget,
                  timeline: existing.timeline,
                  deadline: existing.deadline ?? "",
                  experienceLevel: existing.experienceLevel || "Mid-level (2–5 years)",
                  workMode: (existing.workMode as "remote" | "onsite" | "hybrid") || "remote",
                  location: existing.location ?? "",
                }
              : undefined
          }
          existingAttachments={existing?.attachments ?? []}
          onDeleteExistingAttachment={
            existing
              ? async (attachmentId) => {
                  const updated = await deleteClientOpportunityAttachment(
                    existing.id,
                    attachmentId
                  );
                  setExisting(updated);
                }
              : undefined
          }
          submitLabelPublish={isEdit ? "Save & Publish" : "Publish Opportunity"}
          submitLabelDraft={isEdit ? "Save as Draft" : "Save Draft"}
          busy={busy}
          error={error}
          onSubmit={handleSubmit}
          onCancel={() => navigate("/client/opportunities")}
        />
      )}
    </ClientShell>
  );
};
