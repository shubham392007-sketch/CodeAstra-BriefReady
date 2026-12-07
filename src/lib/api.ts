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

import { supabase } from "@/lib/supabaseClient";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const buildHeaders = (accessToken?: string) => ({
    ...(init?.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(init?.headers ?? {}),
  });

  let accessToken: string | undefined;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    accessToken = data.session?.access_token;
  }

  let res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: buildHeaders(accessToken),
  });

  if (res.status === 401 && supabase) {
    const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({
      data: { session: null },
    }));
    if (refreshed.session?.access_token) {
      res = await fetch(url, {
        credentials: "include",
        ...init,
        headers: buildHeaders(refreshed.session.access_token),
      });
    }
    if (res.status === 401) {
      await supabase.auth.signOut().catch(() => undefined);
      if (
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/app")
      ) {
        window.location.replace("/login");
      }
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Request failed (${res.status})`
    );
  }
  return data as T;
}

export async function fetchSessionUser(): Promise<WorkspaceUser> {
  const data = await apiJson<{ user: WorkspaceUser }>("/api/auth/me");
  return data.user;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  display_name?: string;
}): Promise<WorkspaceUser> {
  const data = await apiJson<{ user: WorkspaceUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<WorkspaceUser> {
  const data = await apiJson<{ user: WorkspaceUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await apiJson<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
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
  onProgress?: (percent: number) => void
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));

    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/projects/${encodeURIComponent(projectId)}/sources/upload`
    );
    xhr.withCredentials = true;
    if (accessToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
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

    xhr.onerror = () => reject(new Error("Network error during file upload."));
    xhr.send(formData);
  });
}

export async function uploadProjectFiles(
  projectId: string,
  files: File[],
  onProgress?: (percent: number) => void
): Promise<SourceDocument[]> {
  let accessToken: string | undefined;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    accessToken = data.session?.access_token;
  }

  let res = await sendUploadXhr(projectId, files, accessToken, onProgress);

  if (res.status === 401 && supabase) {
    const { data: refreshed } = await supabase.auth
      .refreshSession()
      .catch(() => ({ data: { session: null } }));
    if (refreshed.session?.access_token) {
      res = await sendUploadXhr(
        projectId,
        files,
        refreshed.session.access_token,
        onProgress
      );
    }
    if (res.status === 401) {
      await supabase.auth.signOut().catch(() => undefined);
      if (
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/app")
      ) {
        window.location.replace("/login");
      }
    }
  }

  if (res.status >= 200 && res.status < 300) {
    return (res.body as { sources: SourceDocument[] }).sources;
  }

  throw new Error(
    (res.body as { error?: string }).error || `Upload failed (${res.status})`
  );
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

export async function getSourceSignedUrlApi(
  projectId: string,
  sourceId: string
): Promise<{ signed_url: string; expires_in: number }> {
  return apiJson(
    `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}/signed-url`
  );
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
