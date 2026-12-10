import type {
  AnalysisBundle,
  BriefExportRecord,
  BriefSection,
  FullBriefState,
  GlobalAnalysisHistoryRow,
  InvitationInspectionResult,
  ProcessingCapabilities,
  ProcessingMode,
  ProjectPermission,
  ProjectProcessingConfig,
  ProjectProgressCounts,
  ProjectScope,
  ProviderTestResult,
  RagSearchResult,
  RealBriefDraft,
  RealClarification,
  RealProject,
  RealRequirement,
  RequirementRevision,
  SourceDetailsResponse,
  SourceDocument,
  WorkspaceDashboardData,
  WorkspaceInvitationRecord,
  WorkspaceMemberRecord,
  WorkspaceSummary,
  WorkspaceUser,
} from "@/data/appTypes";

import {
  ApiError,
  createAuthenticatedExecutor,
  mapHttpError,
  resolveApiUrl,
} from "@/lib/apiClientCore";
import { supabase } from "@/lib/supabaseClient";

export { ApiError };

export interface MarketplaceListing {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  summary: string;
  description: string;
  skills: string[];
  projectType: string;
  budget: string;
  timeline: string;
  location: string | null;
  status: "open" | "closed";
  createdAt: string;
  updatedAt: string;
  applicationCount: number;
  attachments: Array<{ id: string; name: string; mimeType: string; size: number }>;
  hasApplied?: boolean;
}

export interface MarketplaceApplication {
  id: string;
  listingId: string;
  applicantId: string;
  applicantName?: string;
  proposal: string;
  proposedChanges: string;
  status: "submitted" | "changes_requested" | "accepted" | "declined";
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceProfile {
  userId: string;
  displayName: string;
  headline: string;
  role: string;
  experience: string;
  availability: string;
  location: string;
  bio: string;
  skills: string[];
  githubUrl: string;
  linkedinUrl: string;
  instagramUrl: string;
  portfolioLinks: Array<{ label: string; url: string }>;
  allowClientViewProfile: boolean;
  showBriefReadyProjects: boolean;
  briefReadyProjects: Array<{ id: string; name: string; category: string | null; description: string | null }>;
}

export interface MarketplaceMessage {
  id: string;
  applicationId: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

const executeAuthenticated = createAuthenticatedExecutor({
  getAccessToken: async () => {
    if (!supabase) return undefined;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token;
  },
  refreshAccessToken: async () => {
    if (!supabase) return undefined;
    const { data } = await supabase.auth.refreshSession().catch(() => ({
      data: { session: null },
    }));
    return data.session?.access_token;
  },
  onAuthFailure: async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    if (
      typeof window !== "undefined" &&
      (window.location.pathname.startsWith("/app") ||
        window.location.pathname.startsWith("/client"))
    ) {
      window.location.replace("/login");
    }
  },
});

async function authenticatedFetch(
  url: string,
  init?: RequestInit
): Promise<Response> {
  const buildHeaders = (accessToken?: string) => ({
    ...(init?.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(init?.headers ?? {}),
  });

  const resolvedUrl = resolveApiUrl(url);
  return executeAuthenticated((accessToken) =>
    fetch(resolvedUrl, {
      ...init,
      headers: buildHeaders(accessToken),
    })
  );
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authenticatedFetch(url, init);
  const data = (await res.json().catch(() => ({}))) as { error?: unknown };
  if (!res.ok) {
    throw mapHttpError(res.status, data);
  }
  return data as T;
}

export async function fetchSessionUser(): Promise<WorkspaceUser> {
  const data = await apiJson<{ user: WorkspaceUser }>("/api/auth/me");
  return data.user;
}

export async function listProjects(): Promise<RealProject[]> {
  const data = await apiJson<{ projects: RealProject[] }>("/api/projects");
  return data.projects;
}

export async function getProcessingCapabilitiesApi(): Promise<ProcessingCapabilities> {
  return apiJson<ProcessingCapabilities>("/api/projects/capabilities");
}

export async function getProject(projectId: string): Promise<RealProject> {
  const data = await apiJson<{ project: RealProject }>(
    `/api/projects/${encodeURIComponent(projectId)}`
  );
  return data.project;
}

export async function createProject(payload: {
  name: string;
  client_name?: string;
  category?: string;
  description?: string;
  processing_mode: ProcessingMode;
  sarvam_api_key?: string;
  ollama_base_url?: string;
}): Promise<RealProject> {
  const data = await apiJson<{ project: RealProject }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.project;
}

export async function deleteProject(projectId: string): Promise<void> {
  await apiJson(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
  });
}

export async function updateProjectConfig(
  projectId: string,
  payload: {
    processing_mode: ProcessingMode;
    sarvam_api_key?: string;
    clear_api_key?: boolean;
    ollama_base_url?: string;
    model_identifier?: string;
  }
): Promise<ProjectProcessingConfig> {
  const data = await apiJson<{ config: ProjectProcessingConfig }>(
    `/api/projects/${encodeURIComponent(projectId)}/config`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return data.config;
}

export async function testProjectConfig(
  projectId: string
): Promise<{
  test_result: ProviderTestResult;
  config: ProjectProcessingConfig;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/config/test`,
    { method: "POST" }
  );
}

export async function listProjectSources(
  projectId: string
): Promise<SourceDocument[]> {
  const data = await apiJson<{ sources: SourceDocument[] }>(
    `/api/projects/${encodeURIComponent(projectId)}/sources`
  );
  return data.sources;
}

export async function addPastedMessageSource(
  projectId: string,
  payload: {
    content: string;
    source_label?: string;
    sender_name?: string;
  }
): Promise<SourceDocument> {
  const data = await apiJson<{ source: SourceDocument }>(
    `/api/projects/${encodeURIComponent(projectId)}/sources/message`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.source;
}

function sendUploadXhr(
  projectId: string,
  files: File[],
  accessToken: string | undefined,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));

    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/projects/${encodeURIComponent(projectId)}/sources/upload`
    );
    if (accessToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    }

    if (signal) {
      if (signal.aborted) {
        reject(new ApiError(0, "Upload cancelled.", false));
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}") as Record<
          string,
          unknown
        >;
        resolve({ status: xhr.status, body: parsed });
      } catch {
        resolve({ status: xhr.status, body: {} });
      }
    };

    xhr.onabort = () => reject(new ApiError(0, "Upload cancelled.", false));
    xhr.onerror = () =>
      reject(new ApiError(0, "Network error during file upload.", true));
    xhr.send(formData);
  });
}

export async function uploadProjectFiles(
  projectId: string,
  files: File[],
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<SourceDocument[]> {
  const res = await executeAuthenticated((accessToken) =>
    sendUploadXhr(projectId, files, accessToken, onProgress, signal)
  );

  if (res.status >= 200 && res.status < 300) {
    return (res.body as { sources: SourceDocument[] }).sources;
  }

  throw mapHttpError(res.status, res.body);
}

export async function retryProjectSource(
  projectId: string,
  sourceId: string
): Promise<SourceDocument> {
  const data = await apiJson<{ source: SourceDocument }>(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(
      sourceId
    )}/retry`,
    { method: "POST" }
  );
  return data.source;
}

export async function deleteProjectSource(
  projectId: string,
  sourceId: string
): Promise<void> {
  await apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(
      sourceId
    )}`,
    { method: "DELETE" }
  );
}

export async function getSourceDetails(
  projectId: string,
  sourceId: string
): Promise<SourceDetailsResponse> {
  return apiJson<SourceDetailsResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(
      sourceId
    )}/details`
  );
}

export async function searchProjectEvidenceApi(
  projectId: string,
  payload: {
    query: string;
    source_id?: string;
    content_type?: string;
    top_k?: number;
  }
): Promise<{
  results: RagSearchResult[];
  semantic_available: boolean;
  retrieval_mode?: "hybrid" | "keyword_only";
  embedding_provider?: string | null;
  capability_status?: string;
  capability_detail?: string;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/rag/search`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function getLatestAnalysis(
  projectId: string
): Promise<AnalysisBundle | null> {
  const data = await apiJson<{ result: AnalysisBundle | null }>(
    `/api/projects/${encodeURIComponent(projectId)}/analysis/latest`
  );
  return data.result;
}

export async function getActiveAnalysisJobApi(
  projectId: string
): Promise<{ id: string; status: string; error_message?: string | null } | null> {
  const data = await apiJson<{
    job: { id: string; status: string; error_message?: string | null } | null;
  }>(
    `/api/projects/${encodeURIComponent(projectId)}/analysis/jobs/active`
  );
  return data.job;
}

export async function pollAnalysisJobApi(
  projectId: string,
  jobId: string,
  onStatus?: (status: string, jobId: string) => void,
  signal?: AbortSignal
): Promise<AnalysisBundle> {
  while (!signal?.aborted) {
    await new Promise((r) => setTimeout(r, 2000));
    if (signal?.aborted) break;
    const poll = await apiJson<{
      job: { id: string; status: string; error_message?: string | null };
      result: AnalysisBundle | null;
    }>(
      `/api/projects/${encodeURIComponent(projectId)}/analysis/jobs/${encodeURIComponent(jobId)}`,
      { signal }
    );
    onStatus?.(poll.job.status, jobId);
    if (poll.job.status === "completed") {
      return poll.result ?? (await getLatestAnalysis(projectId))!;
    }
    if (poll.job.status === "failed" || poll.job.status === "cancelled") {
      throw new Error(
        poll.job.error_message || `Analysis ${poll.job.status}.`
      );
    }
  }
  throw new DOMException("Polling stopped on unmount.", "AbortError");
}

export async function runProjectAnalysisApi(
  projectId: string,
  confirmReplaceApproved = false,
  onStatus?: (status: string, jobId: string) => void,
  signal?: AbortSignal
): Promise<AnalysisBundle> {
  const start = await apiJson<{
    job: { id: string; status: string; error_message?: string | null };
  }>(`/api/projects/${encodeURIComponent(projectId)}/analysis/run`, {
    method: "POST",
    body: JSON.stringify({
      confirm_replace_approved: confirmReplaceApproved,
      async: true,
    }),
  });

  const jobId = start.job.id;
  onStatus?.(start.job.status, jobId);
  if (start.job.status === "completed") {
    return (await getLatestAnalysis(projectId))!;
  }
  if (start.job.status === "failed" || start.job.status === "cancelled") {
    throw new Error(
      start.job.error_message || `Analysis ${start.job.status}.`
    );
  }
  return pollAnalysisJobApi(projectId, jobId, onStatus, signal);
}

export async function cancelAnalysisJobApi(
  projectId: string,
  jobId: string
): Promise<void> {
  await apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/analysis/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: "POST" }
  );
}

export async function updateRequirementApi(
  projectId: string,
  reqId: string,
  payload: {
    title?: string;
    description?: string;
    status?: "confirmed" | "unclear" | "missing" | "conflicting";
    priority?: "high" | "medium" | "low";
    freelancer_note?: string;
    user_approved?: boolean;
    reviewed?: boolean;
    rejected?: boolean;
  }
): Promise<{
  requirement: RealRequirement;
  clarifications: RealClarification[];
  progress_counts: ProjectProgressCounts;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/requirements/${encodeURIComponent(reqId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function getRequirementRevisionsApi(
  projectId: string,
  reqId: string
): Promise<{
  original_llm: RealRequirement["original_llm"];
  revisions: RequirementRevision[];
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/requirements/${encodeURIComponent(reqId)}/revisions`
  );
}

export async function updateClarificationApi(
  projectId: string,
  clarId: string,
  payload: {
    status?: "open" | "addressed" | "resolved";
    workflow_status?:
      | "open"
      | "ready_to_send"
      | "sent"
      | "response_received"
      | "resolved"
      | "closed_without_answer";
    freelancer_review_status?:
      | "not_reviewed"
      | "reviewed"
      | "addressed"
      | "deferred";
    priority?: "high" | "medium" | "low";
    question?: string;
    user_edited_question?: string;
    client_reply?: string;
    record_response?: boolean;
  }
): Promise<{
  clarification: RealClarification;
  progress_counts: ProjectProgressCounts;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/clarifications/${encodeURIComponent(clarId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function getClarificationRevisionsApi(
  projectId: string,
  clarId: string
): Promise<{
  original_question: string;
  sent_question_snapshot: string | null;
  revisions: import("@/data/appTypes").ClarificationRevision[];
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/clarifications/${encodeURIComponent(clarId)}/revisions`
  );
}

export async function analyzeClarificationResponseApi(
  projectId: string,
  clarId: string
): Promise<{
  proposal: import("@/data/appTypes").ClientResponseProposal;
  clarification: RealClarification;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/clarifications/${encodeURIComponent(clarId)}/analyze-response`,
    { method: "POST" }
  );
}

export async function applyClarificationProposalApi(
  projectId: string,
  clarId: string,
  payload: {
    title?: string;
    description?: string;
    status?: "confirmed" | "unclear" | "missing" | "conflicting";
    resolve_clarification?: boolean;
  }
): Promise<{
  clarification: RealClarification;
  requirement: RealRequirement | null;
  progress_counts: ProjectProgressCounts;
}> {
  return apiJson(
    `/api/projects/${encodeURIComponent(
      projectId
    )}/analysis/clarifications/${encodeURIComponent(clarId)}/apply-proposal`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateBriefApi(
  projectId: string,
  payload: {
    executive_summary?: string;
    sections?: RealBriefDraft["sections"];
  }
): Promise<RealBriefDraft> {
  const data = await apiJson<{ brief: RealBriefDraft }>(
    `/api/projects/${encodeURIComponent(projectId)}/analysis/brief`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
  return data.brief;
}

export async function listGlobalAnalysisHistory(): Promise<
  GlobalAnalysisHistoryRow[]
> {
  const data = await apiJson<{ history: GlobalAnalysisHistoryRow[] }>(
    "/api/analysis/history"
  );
  return data.history;
}

export async function getFullBriefApi(
  projectId: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief`
  );
}

export async function generateFullBriefApi(
  projectId: string,
  preserveManualEdits = true,
  changeSummary?: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/generate`,
    {
      method: "POST",
      body: JSON.stringify({
        preserve_manual_edits: preserveManualEdits,
        change_summary: changeSummary,
      }),
    }
  );
}

export async function regenerateBriefSectionApi(
  projectId: string,
  sectionId: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/sections/${encodeURIComponent(sectionId)}/regenerate`,
    { method: "POST" }
  );
}

export async function saveBriefStateApi(
  projectId: string,
  payload: {
    executive_summary?: string;
    sections?: BriefSection[];
    autosave?: boolean;
    create_version?: boolean;
    change_summary?: string;
  }
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function saveBriefVersionApi(
  projectId: string,
  changeSummary: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/versions`,
    {
      method: "POST",
      body: JSON.stringify({ change_summary: changeSummary }),
    }
  );
}

export async function restoreBriefVersionApi(
  projectId: string,
  versionId: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/versions/${encodeURIComponent(versionId)}/restore`,
    { method: "POST" }
  );
}

export async function addChecklistItemApi(
  projectId: string,
  payload: {
    description: string;
    category?: string;
    priority?: "high" | "medium" | "low";
  }
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/checklist`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateChecklistItemApi(
  projectId: string,
  itemId: string,
  payload: {
    completed?: boolean;
    description?: string;
    priority?: "high" | "medium" | "low";
    category?: string;
  }
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/checklist/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteChecklistItemApi(
  projectId: string,
  itemId: string
): Promise<FullBriefState> {
  return apiJson<FullBriefState>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/checklist/${encodeURIComponent(itemId)}`,
    { method: "DELETE" }
  );
}

export async function createBriefExportApi(
  projectId: string,
  format: "pdf" | "docx" | "md" | "txt"
): Promise<BriefExportRecord> {
  const data = await apiJson<{ exportRecord: BriefExportRecord }>(
    `/api/projects/${encodeURIComponent(projectId)}/brief/exports`,
    {
      method: "POST",
      body: JSON.stringify({ format }),
    }
  );
  return data.exportRecord;
}

export function getBriefExportDownloadUrl(
  projectId: string,
  exportId: string
): string {
  return resolveApiUrl(
    `/api/projects/${encodeURIComponent(projectId)}/brief/exports/${encodeURIComponent(exportId)}/download`
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
}

function extractFilenameFromHeader(
  headerValue: string | null,
  fallback: string
): string {
  if (!headerValue) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(headerValue);
  if (!match?.[1]) return fallback;
  try {
    return decodeURIComponent(match[1].replace(/"/g, "").trim());
  } catch {
    return match[1].replace(/"/g, "").trim();
  }
}

export async function downloadBriefExportApi(
  projectId: string,
  exportId: string,
  fallbackFilename = "briefready-export"
): Promise<void> {
  const res = await authenticatedFetch(
    getBriefExportDownloadUrl(projectId, exportId),
    { method: "GET" }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw mapHttpError(res.status, body);
  }
  const blob = await res.blob();
  const filename = extractFilenameFromHeader(
    res.headers.get("content-disposition"),
    fallbackFilename
  );
  triggerBlobDownload(blob, filename);
}

export async function getSourceSignedUrlApi(
  projectId: string,
  sourceId: string
): Promise<{ signed_url: string; expires_in: number }> {
  return apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/signed-url`
  );
}

export async function openSourceFileApi(
  projectId: string,
  sourceId: string,
  fallbackFilename = "source-document"
): Promise<void> {
  try {
    const { signed_url } = await getSourceSignedUrlApi(projectId, sourceId);
    const opened = window.open(signed_url, "_blank", "noopener,noreferrer");
    if (!opened) {
      window.location.assign(signed_url);
    }
    return;
  } catch (err) {
    if (err instanceof ApiError && err.status !== 400 && err.status !== 404) {
      throw err;
    }
  }

  const res = await authenticatedFetch(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/file`,
    { method: "GET" }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw mapHttpError(res.status, body);
  }
  const blob = await res.blob();
  const filename = extractFilenameFromHeader(
    res.headers.get("content-disposition"),
    fallbackFilename
  );
  const objectUrl = URL.createObjectURL(blob);
  const opened = window.open(objectUrl, "_blank", "noopener,noreferrer");
  if (!opened) {
    triggerBlobDownload(blob, filename);
  } else {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
  }
}

export async function deleteFreelancerAccountApi(): Promise<void> {
  await apiJson("/api/auth/account", {
    method: "DELETE",
    body: JSON.stringify({ confirmation: "DELETE" }),
  });
  if (supabase) {
    await supabase.auth.signOut();
  }
}

export const deleteAccountApi = deleteFreelancerAccountApi;

export async function completeOAuthRoleApi(
  intendedRole: "client"
): Promise<{ applied: boolean; role: "freelancer" | "client" }> {
  return apiJson("/api/auth/complete-oauth-role", {
    method: "POST",
    body: JSON.stringify({ intendedRole }),
  });
}

export async function listMarketplaceListings(query = "", type = ""): Promise<MarketplaceListing[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (type) params.set("type", type);
  const queryString = params.toString();
  const suffix = queryString ? `?${queryString}` : "";
  const data = await apiJson<{ listings: MarketplaceListing[] }>(`/api/marketplace/listings${suffix}`);
  return data.listings;
}

export async function getMyMarketplaceActivity(): Promise<{
  listings: MarketplaceListing[];
  applications: Array<MarketplaceApplication & { listing: MarketplaceListing }>;
}> {
  return apiJson("/api/marketplace/mine");
}

export async function getMarketplaceListing(id: string): Promise<{
  listing: MarketplaceListing;
  isOwner: boolean;
  application: MarketplaceApplication | null;
  applications: Array<MarketplaceApplication & { profile: MarketplaceProfile }>;
}> {
  return apiJson(`/api/marketplace/listings/${encodeURIComponent(id)}`);
}

export async function createMarketplaceListing(payload: {
  title: string;
  summary: string;
  description: string;
  skills: string[];
  projectType: string;
  budget: string;
  timeline: string;
  location: string;
  attachments: File[];
}): Promise<MarketplaceListing> {
  const form = new FormData();
  form.set("title", payload.title);
  form.set("summary", payload.summary);
  form.set("description", payload.description);
  form.set("skills", JSON.stringify(payload.skills));
  form.set("project_type", payload.projectType);
  form.set("budget", payload.budget);
  form.set("timeline", payload.timeline);
  form.set("location", payload.location);
  payload.attachments.forEach((file) => form.append("attachments", file));
  const data = await apiJson<{ listing: MarketplaceListing }>("/api/marketplace/listings", { method: "POST", body: form });
  return data.listing;
}

export async function setMarketplaceListingStatus(id: string, status: "open" | "closed"): Promise<MarketplaceListing> {
  const data = await apiJson<{ listing: MarketplaceListing }>(`/api/marketplace/listings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  return data.listing;
}

export async function updateMarketplaceListing(id: string, payload: {
  title: string;
  summary: string;
  description: string;
  skills: string[];
  projectType: string;
  budget: string;
  timeline: string;
  location: string;
}): Promise<MarketplaceListing> {
  const data = await apiJson<{ listing: MarketplaceListing }>(`/api/marketplace/listings/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.listing;
}

export async function getMarketplaceProfile(): Promise<MarketplaceProfile> {
  const data = await apiJson<{ profile: MarketplaceProfile }>("/api/marketplace/profile");
  return data.profile;
}

export async function saveMarketplaceProfile(profile: Partial<MarketplaceProfile>): Promise<MarketplaceProfile> {
  const data = await apiJson<{ profile: MarketplaceProfile }>("/api/marketplace/profile", {
    method: "PUT",
    body: JSON.stringify(profile),
  });
  return data.profile;
}

export async function applyToMarketplaceListing(id: string, payload: { proposal: string; proposedChanges: string }): Promise<MarketplaceApplication> {
  const data = await apiJson<{ application: MarketplaceApplication }>(`/api/marketplace/listings/${encodeURIComponent(id)}/applications`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.application;
}

export async function updateMarketplaceApplication(id: string, payload: { status?: MarketplaceApplication["status"]; proposal?: string; proposedChanges?: string }): Promise<MarketplaceApplication> {
  const data = await apiJson<{ application: MarketplaceApplication }>(`/api/marketplace/applications/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return data.application;
}

export async function getMarketplaceApplication(id: string): Promise<{
  application: MarketplaceApplication;
  listing: MarketplaceListing;
  profile: MarketplaceProfile;
  viewerIsApplicant: boolean;
}> {
  return apiJson(`/api/marketplace/applications/${encodeURIComponent(id)}`);
}

export async function getMarketplaceMessages(id: string): Promise<MarketplaceMessage[]> {
  const data = await apiJson<{ messages: MarketplaceMessage[] }>(`/api/marketplace/applications/${encodeURIComponent(id)}/messages`);
  return data.messages;
}

export async function sendMarketplaceMessage(id: string, body: string): Promise<MarketplaceMessage> {
  const data = await apiJson<{ message: MarketplaceMessage }>(`/api/marketplace/applications/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return data.message;
}

export async function downloadMarketplaceAttachment(id: string, name: string): Promise<void> {
  const response = await authenticatedFetch(
    `/api/marketplace/attachments/${encodeURIComponent(id)}`,
    { method: "GET" }
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: unknown };
    throw mapHttpError(response.status, body);
  }
  const blob = await response.blob();
  const filename = extractFilenameFromHeader(
    response.headers.get("content-disposition"),
    name
  );
  triggerBlobDownload(blob, filename);
}

// ============================================================================
// CLIENT WORKSPACE TYPES & API
// ============================================================================

export type OpportunityLifecycleStatus = "draft" | "open" | "paused" | "closed";
export type ClientProjectStatus =
  | "pending_start"
  | "active"
  | "on_hold"
  | "completed"
  | "cancelled";

export interface ClientOpportunity extends MarketplaceListing {
  category: string;
  budgetType: "fixed" | "hourly" | "range" | string;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  deadline: string | null;
  experienceLevel: string;
  workMode: "remote" | "onsite" | "hybrid" | string;
  lifecycleStatus: OpportunityLifecycleStatus;
  pendingCount: number;
}

export interface ApplicationStatusHistoryEntry {
  status: string;
  changedBy: string;
  changedAt: string;
  note?: string;
}

export interface ClientApplicationItem extends MarketplaceApplication {
  isShortlisted: boolean;
  shortlistedAt: string | null;
  clientFeedback: string;
  statusHistory: ApplicationStatusHistoryEntry[];
  listingTitle?: string;
  profile: MarketplaceProfile;
  matchedSkills: string[];
  linkedProjectId?: string | null;
  unreadCount?: number;
}

export interface ClientProject {
  id: string;
  clientId: string;
  freelancerId: string | null;
  freelancerName: string | null;
  listingId: string | null;
  listingTitle: string | null;
  applicationId: string | null;
  title: string;
  summary: string;
  requirements: string;
  status: ClientProjectStatus;
  startDate: string | null;
  expectedDeadline: string | null;
  budget: string;
  timeline: string;
  lastActivityAt: string;
  lastActivityTitle: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientProjectActivityItem {
  id: string;
  clientProjectId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  eventType: string;
  title: string;
  body: string;
  createdAt: string;
}

export interface ClientConversationSummary {
  applicationId: string;
  listingId: string;
  listingTitle: string;
  freelancerId: string;
  freelancerName: string;
  applicationStatus: MarketplaceApplication["status"];
  isShortlisted: boolean;
  lastMessage: string | null;
  lastMessageAt: string;
  lastSenderId: string | null;
  messageCount: number;
  unreadCount: number;
}

export interface ClientDashboardData {
  metrics: {
    totalOpportunities: number;
    activeOpportunities: number;
    draftOpportunities: number;
    pausedOpportunities: number;
    closedOpportunities: number;
    totalApplicationsReceived: number;
    pendingReviewApplications: number;
    shortlistedFreelancers: number;
    activeProjects: number;
    unreadConversations: number;
  };
  recentApplications: ClientApplicationItem[];
  activeOpportunities: ClientOpportunity[];
  activeProjects: ClientProject[];
  recentConversations: Array<{
    applicationId: string;
    listingId: string;
    listingTitle: string;
    freelancerId: string;
    freelancerName: string;
    applicationStatus: string;
    lastMessage: string | null;
    lastMessageAt: string;
    unreadCount: number;
  }>;
  nextActions: Array<{
    id: string;
    label: string;
    description: string;
    count: number;
    to: string;
  }>;
}

export interface DiscoverableFreelancer extends MarketplaceProfile {
  isShortlisted: boolean;
  existingApplicationId: string | null;
  updatedAt?: string;
}

export interface ClientProfileData {
  userId: string;
  email: string;
  role: string;
  authProvider: string;
  accountStatus: string;
  fullName: string;
  organizationName: string;
  clientType: "individual" | "startup" | "agency" | "enterprise" | "nonprofit" | string;
  industry: string;
  location: string;
  description: string;
  website: string;
  contactPreferences: {
    preferredChannel: "in_app" | "email" | string;
    showLocation: boolean;
    timezone: string;
    contactEmail: string;
  };
  createdAt: string;
  updatedAt: string;
}

export async function getClientDashboard(): Promise<ClientDashboardData> {
  return apiJson("/api/client/dashboard");
}

export async function listClientOpportunities(params?: {
  q?: string;
  status?: string;
  category?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{
  opportunities: ClientOpportunity[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  countsByStatus: {
    all: number;
    draft: number;
    open: number;
    paused: number;
    closed: number;
  };
}> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.status) qs.set("status", params.status);
  if (params?.category) qs.set("category", params.category);
  if (params?.sort) qs.set("sort", params.sort);
  if (params?.page) qs.set("page", String(params.page));
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiJson(`/api/client/opportunities${suffix}`);
}

export async function createClientOpportunity(payload: {
  title: string;
  summary: string;
  description: string;
  skills: string[];
  projectType: string;
  category?: string;
  budgetType?: "fixed" | "hourly" | "range";
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: string;
  budget?: string;
  timeline: string;
  deadline?: string;
  experienceLevel?: string;
  workMode?: "remote" | "onsite" | "hybrid";
  location?: string;
  lifecycleStatus?: "draft" | "open";
  attachments?: File[];
}): Promise<ClientOpportunity> {
  const form = new FormData();
  form.set("title", payload.title);
  form.set("summary", payload.summary);
  form.set("description", payload.description);
  form.set("skills", JSON.stringify(payload.skills));
  form.set("project_type", payload.projectType);
  if (payload.category) form.set("category", payload.category);
  if (payload.budgetType) form.set("budget_type", payload.budgetType);
  if (payload.budgetMin !== undefined && payload.budgetMin !== null) {
    form.set("budget_min", String(payload.budgetMin));
  }
  if (payload.budgetMax !== undefined && payload.budgetMax !== null) {
    form.set("budget_max", String(payload.budgetMax));
  }
  if (payload.currency) form.set("currency", payload.currency);
  if (payload.budget) form.set("budget", payload.budget);
  form.set("timeline", payload.timeline);
  if (payload.deadline) form.set("deadline", payload.deadline);
  if (payload.experienceLevel) form.set("experience_level", payload.experienceLevel);
  if (payload.workMode) form.set("work_mode", payload.workMode);
  if (payload.location !== undefined) form.set("location", payload.location);
  form.set("lifecycle_status", payload.lifecycleStatus ?? "open");
  (payload.attachments ?? []).forEach((file) => form.append("attachments", file));
  const data = await apiJson<{ opportunity: ClientOpportunity }>("/api/client/opportunities", {
    method: "POST",
    body: form,
  });
  return data.opportunity;
}

export async function getClientOpportunity(id: string): Promise<{
  opportunity: ClientOpportunity;
  applications: ClientApplicationItem[];
  stats: {
    totalApplications: number;
    pendingCount: number;
    shortlistedCount: number;
    changesRequestedCount: number;
    acceptedCount: number;
    declinedCount: number;
    conversationCount: number;
  };
}> {
  return apiJson(`/api/client/opportunities/${encodeURIComponent(id)}`);
}

export async function updateClientOpportunity(
  id: string,
  payload: Partial<{
    title: string;
    summary: string;
    description: string;
    skills: string[];
    projectType: string;
    category: string;
    budgetType: string;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string;
    budget: string;
    timeline: string;
    deadline: string | null;
    experienceLevel: string;
    workMode: string;
    location: string | null;
    lifecycleStatus: OpportunityLifecycleStatus;
  }>
): Promise<ClientOpportunity> {
  const data = await apiJson<{ opportunity: ClientOpportunity }>(
    `/api/client/opportunities/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.opportunity;
}

export async function uploadClientOpportunityAttachments(
  id: string,
  files: File[]
): Promise<ClientOpportunity> {
  const form = new FormData();
  files.forEach((f) => form.append("attachments", f));
  const data = await apiJson<{ opportunity: ClientOpportunity }>(
    `/api/client/opportunities/${encodeURIComponent(id)}/attachments`,
    { method: "POST", body: form }
  );
  return data.opportunity;
}

export async function deleteClientOpportunityAttachment(
  id: string,
  attachmentId: string
): Promise<ClientOpportunity> {
  const data = await apiJson<{ opportunity: ClientOpportunity }>(
    `/api/client/opportunities/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE" }
  );
  return data.opportunity;
}

export async function deleteClientOpportunity(id: string): Promise<void> {
  await apiJson(`/api/client/opportunities/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function listClientFreelancers(params?: {
  q?: string;
  skill?: string;
  specialization?: string;
  experience?: string;
  availability?: string;
  location?: string;
  hasSharedProjects?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{
  freelancers: DiscoverableFreelancer[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  filterOptions: {
    specializations: string[];
    skills: string[];
    availabilities: string[];
    locations: string[];
  };
}> {
  const qs = new URLSearchParams();
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.skill?.trim()) qs.set("skill", params.skill.trim());
  if (params?.specialization?.trim()) qs.set("specialization", params.specialization.trim());
  if (params?.experience?.trim()) qs.set("experience", params.experience.trim());
  if (params?.availability?.trim()) qs.set("availability", params.availability.trim());
  if (params?.location?.trim()) qs.set("location", params.location.trim());
  if (params?.hasSharedProjects) qs.set("hasSharedProjects", "true");
  if (params?.sort) qs.set("sort", params.sort);
  if (params?.page) qs.set("page", String(params.page));
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiJson(`/api/client/freelancers${suffix}`);
}

export async function getClientFreelancerDetail(id: string): Promise<{
  profile: MarketplaceProfile;
  isShortlisted: boolean;
  shortlistNote: string;
  existingApplications: Array<{
    id: string;
    listingId: string;
    listingTitle: string;
    status: string;
    createdAt: string;
  }>;
  invitations: Array<{
    id: string;
    listingId: string;
    listingTitle: string;
    message: string;
    status: string;
    createdAt: string;
  }>;
}> {
  return apiJson(`/api/client/freelancers/${encodeURIComponent(id)}`);
}

export async function inviteFreelancerToOpportunity(
  freelancerId: string,
  payload: { listingId: string; message?: string }
): Promise<{
  invitation: {
    id: string;
    listingId: string;
    listingTitle: string;
    status: string;
    createdAt: string;
  };
}> {
  return apiJson(`/api/client/freelancers/${encodeURIComponent(freelancerId)}/invite`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listClientShortlisted(): Promise<{
  shortlisted: Array<{
    id: string;
    freelancerId: string;
    listingId: string | null;
    listingTitle: string | null;
    applicationId: string | null;
    applicationStatus: string | null;
    note: string;
    createdAt: string;
    profile: MarketplaceProfile;
  }>;
}> {
  return apiJson("/api/client/shortlisted");
}

export async function shortlistFreelancerApi(payload: {
  freelancerId: string;
  listingId?: string | null;
  applicationId?: string | null;
  note?: string;
}): Promise<void> {
  await apiJson("/api/client/shortlisted", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeShortlistedFreelancerApi(freelancerId: string): Promise<void> {
  await apiJson(`/api/client/shortlisted/${encodeURIComponent(freelancerId)}`, {
    method: "DELETE",
  });
}

export async function listClientApplications(params?: {
  status?: string;
  listingId?: string;
  q?: string;
  sort?: string;
}): Promise<{
  applications: ClientApplicationItem[];
  counts: {
    all: number;
    pending: number;
    shortlisted: number;
    changes_requested: number;
    accepted: number;
    declined: number;
  };
}> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.listingId) qs.set("listingId", params.listingId);
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  if (params?.sort) qs.set("sort", params.sort);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiJson(`/api/client/applications${suffix}`);
}

export async function getClientApplicationDetail(id: string): Promise<{
  application: ClientApplicationItem;
  listing: ClientOpportunity;
  profile: MarketplaceProfile;
  matchedSkills: string[];
  messages: MarketplaceMessage[];
  linkedProject: ClientProject | null;
}> {
  return apiJson(`/api/client/applications/${encodeURIComponent(id)}`);
}

export async function reviewClientApplication(
  id: string,
  payload: {
    status?: "changes_requested" | "accepted" | "declined";
    isShortlisted?: boolean;
    feedback?: string;
    createProject?: boolean;
  }
): Promise<{
  application: ClientApplicationItem;
  project: ClientProject | null;
}> {
  return apiJson(`/api/client/applications/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function listClientProjects(params?: {
  status?: string;
  q?: string;
}): Promise<{
  projects: ClientProject[];
  counts: {
    all: number;
    pending_start: number;
    active: number;
    on_hold: number;
    completed: number;
    cancelled: number;
  };
}> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.q?.trim()) qs.set("q", params.q.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiJson(`/api/client/projects${suffix}`);
}

export async function createClientProject(payload: {
  title: string;
  summary?: string;
  requirements?: string;
  status?: ClientProjectStatus;
  startDate?: string;
  expectedDeadline?: string;
  budget?: string;
  timeline?: string;
  listingId?: string;
  applicationId?: string;
  freelancerId?: string;
}): Promise<ClientProject> {
  const data = await apiJson<{ project: ClientProject }>("/api/client/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.project;
}

export async function getClientProjectDetail(id: string): Promise<{
  project: ClientProject;
  freelancerProfile: MarketplaceProfile | null;
  listing: ClientOpportunity | null;
  application: ClientApplicationItem | null;
  attachments: Array<{ id: string; name: string; mimeType: string; size: number }>;
  activity: ClientProjectActivityItem[];
}> {
  return apiJson(`/api/client/projects/${encodeURIComponent(id)}`);
}

export async function updateClientProject(
  id: string,
  payload: Partial<{
    title: string;
    summary: string;
    requirements: string;
    status: ClientProjectStatus;
    statusNote: string;
    startDate: string | null;
    expectedDeadline: string | null;
    budget: string;
    timeline: string;
  }>
): Promise<ClientProject> {
  const data = await apiJson<{ project: ClientProject }>(
    `/api/client/projects/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.project;
}

export async function addClientProjectActivity(
  id: string,
  payload: { title?: string; body: string }
): Promise<ClientProjectActivityItem> {
  const data = await apiJson<{ activityItem: ClientProjectActivityItem }>(
    `/api/client/projects/${encodeURIComponent(id)}/activity`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return data.activityItem;
}

export async function listClientConversations(): Promise<ClientConversationSummary[]> {
  const data = await apiJson<{ conversations: ClientConversationSummary[] }>(
    "/api/client/conversations"
  );
  return data.conversations;
}

export async function getClientConversationMessages(applicationId: string): Promise<{
  application: ClientApplicationItem;
  listing: ClientOpportunity;
  profile: MarketplaceProfile;
  linkedProjectId: string | null;
  messages: MarketplaceMessage[];
}> {
  return apiJson(
    `/api/client/conversations/${encodeURIComponent(applicationId)}/messages`
  );
}

export async function sendClientConversationMessage(
  applicationId: string,
  body: string
): Promise<MarketplaceMessage> {
  const data = await apiJson<{ message: MarketplaceMessage }>(
    `/api/client/conversations/${encodeURIComponent(applicationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ body }),
    }
  );
  return data.message;
}

export async function getClientProfileApi(): Promise<ClientProfileData> {
  const data = await apiJson<{ profile: ClientProfileData }>("/api/client/profile");
  return data.profile;
}

export async function saveClientProfileApi(
  payload: Partial<ClientProfileData>
): Promise<ClientProfileData> {
  const data = await apiJson<{ profile: ClientProfileData }>("/api/client/profile", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  return data.profile;
}

export async function listAssignedClientProjects(): Promise<
  Array<ClientProject & { clientName: string }>
> {
  const data = await apiJson<{
    projects: Array<ClientProject & { clientName: string }>;
  }>("/api/marketplace/assigned-projects");
  return data.projects;
}

// ============================================================================
// Team Members, Email Invitations & Project-Level Collaboration API
// ============================================================================

export async function listWorkspacesApi(): Promise<{
  workspaces: WorkspaceSummary[];
  owned_workspace_id: string;
}> {
  return apiJson("/api/workspaces");
}

export async function getWorkspaceDashboardApi(
  workspaceId: string
): Promise<WorkspaceDashboardData> {
  return apiJson(`/api/workspaces/${encodeURIComponent(workspaceId)}`);
}

export async function updateWorkspaceSettingsApi(
  workspaceId: string,
  payload: { name?: string; max_members?: number }
): Promise<WorkspaceSummary> {
  const data = await apiJson<{ workspace: WorkspaceSummary }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.workspace;
}

export async function getWorkspaceMemberDetailApi(
  workspaceId: string,
  memberId: string
): Promise<{
  member: WorkspaceMemberRecord;
  activity: Array<{
    id: string;
    actor_name: string;
    action: string;
    project_id: string | null;
    project_name: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
}> {
  return apiJson(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`
  );
}

export async function updateWorkspaceMemberRoleApi(
  workspaceId: string,
  memberId: string,
  role: "admin" | "editor" | "viewer"
): Promise<WorkspaceMemberRecord> {
  const data = await apiJson<{ member: WorkspaceMemberRecord }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}/role`,
    {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }
  );
  return data.member;
}

export async function updateMemberProjectAccessApi(
  workspaceId: string,
  memberId: string,
  payload: {
    project_scope: ProjectScope;
    assignments: Array<{ project_id: string; permission: ProjectPermission }>;
  }
): Promise<{
  member_id: string;
  project_scope: ProjectScope;
  assignments: Array<{ project_id: string; permission: ProjectPermission }>;
}> {
  return apiJson(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}/project-access`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function removeWorkspaceMemberApi(
  workspaceId: string,
  memberId: string
): Promise<{ removed: boolean; member_id: string }> {
  return apiJson(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
    { method: "DELETE" }
  );
}

export async function sendWorkspaceInvitationApi(
  workspaceId: string,
  payload: {
    email: string;
    role: "admin" | "editor" | "viewer";
    project_scope: ProjectScope;
    project_assignments: Array<{ project_id: string; permission: ProjectPermission }>;
    message?: string;
  }
): Promise<{ invitation: WorkspaceInvitationRecord; email_delivered: boolean }> {
  const res = await authenticatedFetch(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    error?: unknown;
    invitation?: WorkspaceInvitationRecord;
    email_delivered?: boolean;
  };
  if (!res.ok) {
    throw mapHttpError(res.status, data);
  }
  return {
    invitation: data.invitation!,
    email_delivered: Boolean(data.email_delivered),
  };
}

export async function resendWorkspaceInvitationApi(
  workspaceId: string,
  invitationId: string
): Promise<{ invitation: WorkspaceInvitationRecord; email_delivered: boolean }> {
  return apiJson(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
    { method: "POST" }
  );
}

export async function revokeWorkspaceInvitationApi(
  workspaceId: string,
  invitationId: string
): Promise<WorkspaceInvitationRecord> {
  const data = await apiJson<{ invitation: WorkspaceInvitationRecord }>(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/invitations/${encodeURIComponent(invitationId)}/revoke`,
    { method: "POST" }
  );
  return data.invitation;
}

export async function inspectInvitationTokenApi(
  token: string
): Promise<InvitationInspectionResult> {
  let accessToken: string | undefined;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    accessToken = data.session?.access_token;
  }
  const res = await fetch(resolveApiUrl("/api/invitations/inspect"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ token }),
  });
  const data = (await res.json().catch(() => ({}))) as InvitationInspectionResult;
  if (!res.ok && !data.status) {
    throw mapHttpError(res.status, data as { error?: unknown });
  }
  return data;
}

export async function acceptInvitationTokenApi(token: string): Promise<{
  accepted: boolean;
  workspace_id: string;
  workspace_name: string;
  role: string;
  project_scope: ProjectScope;
}> {
  return apiJson("/api/invitations/accept", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}
