import type {
  AnalysisBundle,
  BriefExportRecord,
  BriefSection,
  FullBriefState,
  GlobalAnalysisHistoryRow,
  ProcessingMode,
  ProjectProcessingConfig,
  ProjectProgressCounts,
  ProviderTestResult,
  RagSearchResult,
  RealBriefDraft,
  RealClarification,
  RealProject,
  RealRequirement,
  RequirementRevision,
  SourceDetailsResponse,
  SourceDocument,
  WorkspaceUser,
} from "@/data/appTypes";

import {
  ApiError,
  createAuthenticatedExecutor,
  mapHttpError,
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
      window.location.pathname.startsWith("/app")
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

  return executeAuthenticated((accessToken) =>
    fetch(url, {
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
): Promise<{ results: RagSearchResult[]; semantic_available: boolean }> {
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
  onStatus?: (status: string, jobId: string) => void
): Promise<AnalysisBundle> {
  while (true) {
    await new Promise((r) => setTimeout(r, 2000));
    const poll = await apiJson<{
      job: { id: string; status: string; error_message?: string | null };
      result: AnalysisBundle | null;
    }>(
      `/api/projects/${encodeURIComponent(projectId)}/analysis/jobs/${encodeURIComponent(jobId)}`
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
}

export async function runProjectAnalysisApi(
  projectId: string,
  confirmReplaceApproved = false,
  onStatus?: (status: string, jobId: string) => void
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
  return pollAnalysisJobApi(projectId, jobId, onStatus);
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
  return `/api/projects/${encodeURIComponent(projectId)}/brief/exports/${encodeURIComponent(exportId)}/download`;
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
  const headers: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const response = await fetch(`/api/marketplace/attachments/${encodeURIComponent(id)}`, {
    credentials: "include",
    headers,
  });
  if (!response.ok) throw new Error("Could not download this attachment.");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
