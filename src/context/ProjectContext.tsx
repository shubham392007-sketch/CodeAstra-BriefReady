import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import type { RealProject } from "@/data/appTypes";
import { listProjects } from "@/lib/api";

interface ProjectContextValue {
  projects: RealProject[];
  activeProject: RealProject | null;
  activeProjectId: string | null;
  setActiveProjectId: (projectId: string | null) => void;
  setActiveProjectDirect: (project: RealProject | null) => void;
  loadingProjects: boolean;
  refreshProjects: () => Promise<RealProject[]>;
}

const ProjectContext = createContext<ProjectContextValue>({
  projects: [],
  activeProject: null,
  activeProjectId: null,
  setActiveProjectId: () => undefined,
  setActiveProjectDirect: () => undefined,
  loadingProjects: false,
  refreshProjects: async () => [],
});

function storageKeyForUser(userId?: string | null): string {
  return `briefready.activeProjectId.${userId || "local"}`;
}

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, loading: authLoading, configured } = useAuth();
  const [projects, setProjects] = useState<RealProject[]>([]);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(
    null
  );
  const [loadingProjects, setLoadingProjects] = useState<boolean>(false);

  const userScope = user?.id ?? (configured ? null : "local");

  const setActiveProjectId = useCallback(
    (projectId: string | null) => {
      setActiveProjectIdState(projectId);
      try {
        const key = storageKeyForUser(userScope);
        if (projectId) {
          sessionStorage.setItem(key, projectId);
        } else {
          sessionStorage.removeItem(key);
        }
      } catch {
        // ignore storage restrictions
      }
    },
    [userScope]
  );

  const setActiveProjectDirect = useCallback(
    (project: RealProject | null) => {
      if (!project) {
        return;
      }
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === project.id);
        return exists
          ? prev.map((p) => (p.id === project.id ? project : p))
          : [project, ...prev];
      });
      setActiveProjectId(project.id);
    },
    [setActiveProjectId]
  );

  const refreshProjects = useCallback(async (): Promise<RealProject[]> => {
    if (configured && !user) {
      setProjects([]);
      setActiveProjectIdState(null);
      return [];
    }
    setLoadingProjects(true);
    try {
      const list = await listProjects();
      setProjects(list);
      setActiveProjectIdState((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        try {
          const saved = sessionStorage.getItem(storageKeyForUser(userScope));
          if (saved && list.some((p) => p.id === saved)) return saved;
        } catch {
          // ignore
        }
        return list[0]?.id ?? null;
      });
      return list;
    } catch {
      return [];
    } finally {
      setLoadingProjects(false);
    }
  }, [configured, user, userScope]);

  // Load projects once per authenticated user session; clear on user switch/logout
  useEffect(() => {
    if (authLoading) return;
    if (configured && !user) {
      setProjects([]);
      setActiveProjectIdState(null);
      return;
    }
    void refreshProjects();
  }, [authLoading, configured, user?.id, refreshProjects]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const value = useMemo<ProjectContextValue>(
    () => ({
      projects,
      activeProject,
      activeProjectId,
      setActiveProjectId,
      setActiveProjectDirect,
      loadingProjects,
      refreshProjects,
    }),
    [
      projects,
      activeProject,
      activeProjectId,
      setActiveProjectId,
      setActiveProjectDirect,
      loadingProjects,
      refreshProjects,
    ]
  );

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
};

export function useProjects(): ProjectContextValue {
  return useContext(ProjectContext);
}
