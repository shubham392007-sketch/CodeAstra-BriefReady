import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  FREELANCER_GUIDE_SECTIONS,
  FREELANCER_GUIDE_STEPS,
  FREELANCER_WELCOME_MESSAGE,
  findBestGuideStepForPath,
} from "./freelancerGuideData";
import {
  isScreenshotCached,
  preloadGuideScreenshots,
} from "../shared/GuideScreenshotStage";
import {
  createDefaultGuideProgress,
  fetchRoleGuideProgress,
  loadAuthAttentionAck,
  loadGuideProgress,
  saveAuthAttentionAck,
  saveGuideProgress,
  syncRoleGuideProgress,
} from "../shared/guideStorage";
import type {
  GuideLearningLevel,
  GuideSection,
  GuideSectionId,
  GuideStep,
  GuideViewMode,
} from "../shared/guideTypes";

export interface FreelancerGuideContextValue {
  sections: GuideSection[];
  steps: GuideStep[];
  filteredStepIndices: number[];
  currentStep: GuideStep;
  activeStepIndex: number;
  activeAnnotationIndex: number;
  completedStepIds: string[];
  isCompleted: boolean;
  viewMode: GuideViewMode;
  activeLevel: GuideLearningLevel | "all";
  isOpen: boolean;
  isExpanded: boolean;
  isTocOpen: boolean;
  isPlaying: boolean;
  isCurrentImageLoaded: boolean;
  isHelpPulsing: boolean;
  showOnboardingTooltip: boolean;
  welcomeMessage: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  setCurrentImageLoaded: (ready: boolean) => void;
  openGuide: (opts?: {
    stepIndex?: number;
    matchCurrentPage?: boolean;
    startTour?: boolean;
  }) => void;
  closeGuide: () => void;
  setViewMode: (mode: GuideViewMode) => void;
  setActiveLevel: (level: GuideLearningLevel | "all") => void;
  startLevel: (level: GuideLearningLevel | "all") => void;
  setExpanded: (expanded: boolean) => void;
  setTocOpen: (open: boolean) => void;
  goToStep: (index: number) => void;
  goToSection: (sectionId: GuideSectionId) => void;
  nextStep: () => void;
  prevStep: () => void;
  setAnnotationIndex: (index: number) => void;
  togglePlay: () => void;
  replayStep: () => void;
  restartGuide: () => void;
  toggleCompleted: () => void;
  dismissTooltip: () => void;
  jumpToCurrentScreen: () => void;
}

const FreelancerGuideContext = createContext<FreelancerGuideContextValue | null>(
  null
);

interface FreelancerGuideProviderProps {
  authoritativeRole: string | null | undefined;
  userId?: string | null;
  sessionToken?: string | null;
  lastSignInNonce?: number;
  currentPath: string;
  children: React.ReactNode;
}

export const FreelancerGuideProvider: React.FC<FreelancerGuideProviderProps> = ({
  authoritativeRole,
  userId,
  sessionToken,
  lastSignInNonce = 0,
  currentPath,
  children,
}) => {
  const isAuthorizedFreelancer = authoritativeRole === "freelancer";
  const steps = FREELANCER_GUIDE_STEPS;
  const sections = FREELANCER_GUIDE_SECTIONS;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [viewMode, setViewMode] = useState<GuideViewMode>("tour");
  const [activeLevel, setActiveLevelState] = useState<GuideLearningLevel | "all">("all");
  const [activeAnnotationIndex, setActiveAnnotationIndex] = useState(0);
  const [isCurrentImageLoaded, setCurrentImageLoaded] = useState(false);
  const [isHelpPulsing, setIsHelpPulsing] = useState(false);
  const [showOnboardingTooltip, setShowOnboardingTooltip] = useState(false);

  const [progress, setProgress] = useState(() =>
    loadGuideProgress("freelancer", userId, steps.length)
  );

  // Close & wipe transient flags immediately if role is not freelancer
  useEffect(() => {
    if (!isAuthorizedFreelancer) {
      setIsOpen(false);
      setIsPlaying(false);
      setIsHelpPulsing(false);
      setShowOnboardingTooltip(false);
      return;
    }
    const local = loadGuideProgress("freelancer", userId, steps.length);
    setProgress(local);
    setActiveAnnotationIndex(0);
    setIsPlaying(false);

    if (userId && sessionToken) {
      void fetchRoleGuideProgress("freelancer", sessionToken, userId, steps.length).then(
        (remote) => {
          if (!remote) return;
          setProgress((prev) => {
            const mergedCompleted = Array.from(
              new Set([...prev.completedStepIds, ...remote.completedStepIds])
            );
            const next =
              new Date(remote.updatedAt).getTime() >=
              new Date(prev.updatedAt).getTime()
                ? {
                    ...remote,
                    completedStepIds: mergedCompleted,
                    isCompleted: prev.isCompleted || remote.isCompleted,
                  }
                : {
                    ...prev,
                    completedStepIds: mergedCompleted,
                    isCompleted: prev.isCompleted || remote.isCompleted,
                  };
            saveGuideProgress(next);
            return next;
          });
        }
      );
    }
  }, [isAuthorizedFreelancer, userId, sessionToken, steps.length]);

  const ackSessionAttention = useCallback(() => {
    setIsHelpPulsing(false);
    setShowOnboardingTooltip(false);
    if (!isAuthorizedFreelancer || !userId || !sessionToken) return;
    saveAuthAttentionAck("freelancer", userId, {
      sessionKey: sessionToken.slice(0, 24),
      signInNonce: lastSignInNonce,
      dismissed: true,
    });
  }, [isAuthorizedFreelancer, userId, sessionToken, lastSignInNonce]);

  useEffect(() => {
    if (!isAuthorizedFreelancer || !userId || !sessionToken || lastSignInNonce <= 0) {
      setIsHelpPulsing(false);
      setShowOnboardingTooltip(false);
      return;
    }
    if (isOpen) {
      setIsHelpPulsing(false);
      setShowOnboardingTooltip(false);
      return;
    }
    const sessionKey = sessionToken.slice(0, 24);
    const ack = loadAuthAttentionAck("freelancer", userId);
    const alreadyAcked =
      ack &&
      ack.sessionKey === sessionKey &&
      ack.dismissed &&
      lastSignInNonce <= ack.signInNonce;

    if (!alreadyAcked) {
      setIsHelpPulsing(true);
      setShowOnboardingTooltip(true);
    }
  }, [isAuthorizedFreelancer, userId, sessionToken, lastSignInNonce, isOpen]);

  const updateProgress = useCallback(
    (updater: (prev: typeof progress) => typeof progress) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveGuideProgress(next);
        if (isAuthorizedFreelancer) {
          void syncRoleGuideProgress("freelancer", sessionToken, next);
        }
        return next;
      });
    },
    [isAuthorizedFreelancer, sessionToken]
  );

  const markStepSeen = useCallback(
    (stepIndex: number) => {
      const target = steps[stepIndex];
      if (!target) return;
      updateProgress((prev) => {
        const completedSet = new Set(prev.completedStepIds);
        completedSet.add(target.id);
        return {
          ...prev,
          currentStepIndex: stepIndex,
          completedStepIds: Array.from(completedSet),
        };
      });
    },
    [steps, updateProgress]
  );

  const filteredStepIndices = useMemo(() => {
    if (activeLevel === "all") return steps.map((_, idx) => idx);
    return steps
      .map((s, idx) => (s.level === activeLevel ? idx : -1))
      .filter((idx) => idx >= 0);
  }, [activeLevel, steps]);

  const goToStep = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, index));
      const targetStep = steps[clamped];
      setViewMode("tour");
      setActiveAnnotationIndex(0);
      setCurrentImageLoaded(
        targetStep ? isScreenshotCached(targetStep.screenshotUrl) : false
      );
      markStepSeen(clamped);
    },
    [steps, markStepSeen]
  );

  const setActiveLevel = useCallback(
    (level: GuideLearningLevel | "all") => {
      setIsPlaying(false);
      setActiveLevelState(level);
      if (level !== "all") {
        const firstIdx = steps.findIndex((s) => s.level === level);
        if (firstIdx >= 0 && steps[progress.currentStepIndex]?.level !== level) {
          goToStep(firstIdx);
        }
      }
    },
    [goToStep, progress.currentStepIndex, steps]
  );

  const startLevel = useCallback(
    (level: GuideLearningLevel | "all") => {
      setIsPlaying(false);
      setActiveLevelState(level);
      setViewMode("tour");
      const firstIdx =
        level === "all" ? 0 : Math.max(0, steps.findIndex((s) => s.level === level));
      goToStep(firstIdx);
    },
    [goToStep, steps]
  );

  const openGuide = useCallback(
    (opts?: { stepIndex?: number; matchCurrentPage?: boolean; startTour?: boolean }) => {
      if (!isAuthorizedFreelancer) return;
      ackSessionAttention();
      setIsOpen(true);
      setActiveAnnotationIndex(0);
      if (typeof opts?.stepIndex === "number") {
        goToStep(opts.stepIndex);
        return;
      }
      if (opts?.matchCurrentPage) {
        const matched = findBestGuideStepForPath(currentPath);
        goToStep(matched);
        return;
      }
      if (!opts?.startTour && progress.completedStepIds.length === 0 && progress.currentStepIndex === 0) {
        setViewMode("welcome");
        return;
      }
      setViewMode(progress.isCompleted && !opts?.startTour ? "complete" : "tour");
      const step = steps[progress.currentStepIndex];
      if (step && !progress.completedStepIds.includes(step.id)) {
        markStepSeen(progress.currentStepIndex);
      }
    },
    [
      ackSessionAttention,
      currentPath,
      goToStep,
      isAuthorizedFreelancer,
      markStepSeen,
      progress.completedStepIds,
      progress.currentStepIndex,
      progress.isCompleted,
      steps,
    ]
  );

  const closeGuide = useCallback(() => {
    setIsOpen(false);
    setIsPlaying(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  const nextStep = useCallback(() => {
    setIsPlaying(false);
    const pos = filteredStepIndices.indexOf(progress.currentStepIndex);
    if (pos >= 0 && pos < filteredStepIndices.length - 1) {
      goToStep(filteredStepIndices[pos + 1]);
      return;
    }
    if (pos < 0 && progress.currentStepIndex < steps.length - 1) {
      goToStep(progress.currentStepIndex + 1);
    }
  }, [filteredStepIndices, goToStep, progress.currentStepIndex, steps.length]);

  const prevStep = useCallback(() => {
    setIsPlaying(false);
    const pos = filteredStepIndices.indexOf(progress.currentStepIndex);
    if (pos > 0) {
      goToStep(filteredStepIndices[pos - 1]);
      return;
    }
    if (pos < 0 && progress.currentStepIndex > 0) {
      goToStep(progress.currentStepIndex - 1);
    }
  }, [filteredStepIndices, goToStep, progress.currentStepIndex]);

  const goToSection = useCallback(
    (sectionId: GuideSectionId) => {
      setIsPlaying(false);
      setActiveLevelState("all");
      const idx = steps.findIndex((s) => s.sectionId === sectionId);
      if (idx >= 0) {
        goToStep(idx);
      }
    },
    [goToStep, steps]
  );

  const setAnnotationIndex = useCallback(
    (index: number) => {
      setIsPlaying(false);
      const step = steps[progress.currentStepIndex] ?? steps[0];
      const maxIdx = Math.max(0, (step?.annotations.length ?? 1) - 1);
      setActiveAnnotationIndex(Math.max(0, Math.min(maxIdx, index)));
    },
    [progress.currentStepIndex, steps]
  );

  const togglePlay = useCallback(() => {
    setViewMode("tour");
    setIsPlaying((prev) => !prev);
  }, []);

  const replayStep = useCallback(() => {
    setViewMode("tour");
    setActiveAnnotationIndex(0);
    setIsPlaying(true);
  }, []);

  const restartGuide = useCallback(() => {
    setIsPlaying(false);
    setActiveLevelState("all");
    setActiveAnnotationIndex(0);
    setViewMode("tour");
    const fresh = createDefaultGuideProgress("freelancer", userId || "anonymous");
    fresh.completedStepIds = steps[0] ? [steps[0].id] : [];
    setProgress(fresh);
    saveGuideProgress(fresh);
    if (isAuthorizedFreelancer) {
      void syncRoleGuideProgress("freelancer", sessionToken, fresh);
    }
  }, [isAuthorizedFreelancer, sessionToken, steps, userId]);

  const toggleCompleted = useCallback(() => {
    setIsPlaying(false);
    updateProgress((prev) => {
      const nextCompleted = !prev.isCompleted;
      setViewMode(nextCompleted ? "complete" : "tour");
      return {
        ...prev,
        isCompleted: nextCompleted,
        completedStepIds: nextCompleted ? steps.map((s) => s.id) : prev.completedStepIds,
      };
    });
  }, [steps, updateProgress]);

  const jumpToCurrentScreen = useCallback(() => {
    setIsPlaying(false);
    setActiveLevelState("all");
    const matched = findBestGuideStepForPath(currentPath);
    goToStep(matched);
  }, [currentPath, goToStep]);

  // Preload current + upcoming Freelancer screenshots immediately when opened
  useEffect(() => {
    if (!isAuthorizedFreelancer || !isOpen) return;
    const idx = progress.currentStepIndex;
    const priorityUrls = [
      steps[idx]?.screenshotUrl,
      steps[idx + 1]?.screenshotUrl,
      steps[idx + 2]?.screenshotUrl,
      steps[idx + 3]?.screenshotUrl,
      ...steps.map((s) => s.screenshotUrl),
    ].filter((u): u is string => Boolean(u));
    preloadGuideScreenshots(priorityUrls);
  }, [isAuthorizedFreelancer, isOpen, progress.currentStepIndex, steps]);

  useEffect(() => {
    if (!isOpen || !isPlaying || viewMode !== "tour" || !isCurrentImageLoaded) return;
    const step = steps[progress.currentStepIndex];
    if (!step) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (activeAnnotationIndex < step.annotations.length - 1) {
        setActiveAnnotationIndex((i) => i + 1);
      } else {
        const pos = filteredStepIndices.indexOf(progress.currentStepIndex);
        if (pos >= 0 && pos < filteredStepIndices.length - 1) {
          goToStep(filteredStepIndices[pos + 1]);
        } else {
          setIsPlaying(false);
          setViewMode("complete");
          updateProgress((prev) => ({ ...prev, isCompleted: true }));
        }
      }
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [
    activeAnnotationIndex,
    filteredStepIndices,
    goToStep,
    isCurrentImageLoaded,
    isOpen,
    isPlaying,
    progress.currentStepIndex,
    steps,
    updateProgress,
    viewMode,
  ]);

  const currentStep = steps[progress.currentStepIndex] ?? steps[0];

  const value = useMemo<FreelancerGuideContextValue>(
    () => ({
      sections,
      steps,
      filteredStepIndices,
      currentStep,
      activeStepIndex: progress.currentStepIndex,
      activeAnnotationIndex,
      completedStepIds: progress.completedStepIds,
      isCompleted: progress.isCompleted,
      viewMode,
      activeLevel,
      isOpen,
      isExpanded,
      isTocOpen,
      isPlaying,
      isCurrentImageLoaded,
      isHelpPulsing,
      showOnboardingTooltip,
      welcomeMessage: FREELANCER_WELCOME_MESSAGE,
      triggerRef,
      setCurrentImageLoaded,
      openGuide,
      closeGuide,
      setViewMode,
      setActiveLevel,
      startLevel,
      setExpanded: setIsExpanded,
      setTocOpen: setIsTocOpen,
      goToStep,
      goToSection,
      nextStep,
      prevStep,
      setAnnotationIndex,
      togglePlay,
      replayStep,
      restartGuide,
      toggleCompleted,
      dismissTooltip: ackSessionAttention,
      jumpToCurrentScreen,
    }),
    [
      ackSessionAttention,
      activeAnnotationIndex,
      activeLevel,
      closeGuide,
      currentStep,
      filteredStepIndices,
      goToSection,
      goToStep,
      isExpanded,
      isHelpPulsing,
      isOpen,
      isPlaying,
      isTocOpen,
      isCurrentImageLoaded,
      jumpToCurrentScreen,
      nextStep,
      openGuide,
      prevStep,
      progress.completedStepIds,
      progress.currentStepIndex,
      progress.isCompleted,
      replayStep,
      restartGuide,
      sections,
      setActiveLevel,
      setAnnotationIndex,
      showOnboardingTooltip,
      startLevel,
      steps,
      toggleCompleted,
      togglePlay,
      viewMode,
    ]
  );

  return (
    <FreelancerGuideContext.Provider value={value}>
      {children}
    </FreelancerGuideContext.Provider>
  );
};

export function useFreelancerGuide(): FreelancerGuideContextValue {
  const ctx = useContext(FreelancerGuideContext);
  if (!ctx) {
    throw new Error("useFreelancerGuide must be used within FreelancerGuideProvider.");
  }
  return ctx;
}
