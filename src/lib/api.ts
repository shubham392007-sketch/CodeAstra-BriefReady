import type {
  ProcessingMode,
  ProjectProcessingConfig,
  ProviderTestResult,
  RagSearchResult,
  RealProject,
  SourceDetailsResponse,
  SourceDocument,
  WorkspaceUser,
} from "@/data/appTypes";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });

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
  await fetchSessionUser();
  const data = await apiJson<{ projects: RealProject[] }>("/api/projects");
  return data.projects;
}

export async function getProject(projectId: string): Promise<RealProject> {
  await fetchSessionUser();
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
  await fetchSessionUser();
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

export function uploadProjectFiles(
  projectId: string,
  files: File[],
  onProgress?: (percent: number) => void
): Promise<SourceDocument[]> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));

    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/projects/${encodeURIComponent(projectId)}/sources/upload`
    );
    xhr.withCredentials = true;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve((parsed as { sources: SourceDocument[] }).sources);
        } else {
          reject(
            new Error(
              (parsed as { error?: string }).error ||
                `Upload failed (${xhr.status})`
            )
          );
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during file upload."));
    xhr.send(formData);
  });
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
