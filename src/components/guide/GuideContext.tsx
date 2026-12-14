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
  findBestGuideStepForPath,
} from "./freelancerGuideData";
import {
  CLIENT_GUIDE_SECTIONS,
  CLIENT_GUIDE_STEPS,
  findBestClientGuideStepForPath,
} from "./clientGuideData";
import {
  createDefaultGuideProgress,
  loadAuthAttentionAck,
  loadGuideProgress,
  saveAuthAttentionAck,
  saveGuideProgress,
} from "./guideStorage";
import type { GuideRole, GuideSection, GuideSectionId, GuideStep } from "./guideTypes";

export interface GuideContextValue {
  role: GuideRole;
  guideTitle: string;
  onboardingTooltipText: string;
  sections: GuideSection[];
  steps: GuideStep[];
  currentStep: GuideStep;
  activeStepIndex: number;
  activeAnnotationIndex: number;
  completedStepIds: string[];
  isCompleted: boolean;
  isOpen: boolean;
  isExpanded: boolean;
  isTocOpen: boolean;
  isPlaying: boolean;
  isHelpPulsing: boolean;
  showOnboardingTooltip: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  openGuide: (opts?: { stepIndex?: number; matchCurrentPage?: boolean }) => void;
  closeGuide: () => void;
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

const GuideContext = createContext<GuideContextValue | null>(null);

interface GuideProviderProps {
  role: GuideRole;
  userId?: string | null;
  sessionToken?: string | null;
  lastSignInNonce?: number;
  currentPath: string;
  children: React.ReactNode;
}

export const GuideProvider: React.FC<GuideProviderProps> = ({
  role,
  userId,
  sessionToken,
  lastSignInNonce = 0,
  currentPath,
  children,
}) => {
  const steps =
    role === "client" ? CLIENT_GUIDE_STEPS : FREELANCER_GUIDE_STEPS;
  const sections =
    role === "client" ? CLIENT_GUIDE_SECTIONS : FREELANCER_GUIDE_SECTIONS;
  const matchBestStep =
    role === "client" ? findBestClientGuideStepForPath : findBestGuideStepForPath;
  const guideTitle = role === "client" ? "Client Guide" : "Freelancer Guide";
  const onboardingTooltipText =
    role === "client"
      ? "New to BriefReady? Open your interactive guide to learn how to discover freelancers, publish opportunities and manage collaborations."
      : "New to BriefReady? Open your interactive guide to learn every feature.";

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeAnnotationIndex, setActiveAnnotationIndex] = useState(0);
  const [isHelpPulsing, setIsHelpPulsing] = useState(false);
  const [showOnboardingTooltip, setShowOnboardingTooltip] = useState(false);

  const [progress, setProgress] = useState(() =>
    loadGuideProgress(role, userId, steps.length)
  );

  // Reload per-user / per-role progress cleanly when identity changes
  useEffect(() => {
    setProgress(loadGuideProgress(role, userId, steps.length));
    setActiveAnnotationIndex(0);
    setIsPlaying(false);
  }, [role, userId, steps.length]);

  const ackSessionAttention = useCallback(() => {
    setIsHelpPulsing(false);
    setShowOnboardingTooltip(false);
    if (!userId || !sessionToken) return;
    saveAuthAttentionAck(role, userId, {
      sessionKey: sessionToken.slice(0, 24),
      signInNonce: lastSignInNonce,
      dismissed: true,
    });
  }, [role, userId, sessionToken, lastSignInNonce]);

  // Trigger ? pulse & tooltip only after confirmed authentication, deduped per session/login
  useEffect(() => {
    if (!userId || !sessionToken || lastSignInNonce <= 0) {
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
    const ack = loadAuthAttentionAck(role, userId);
    const alreadyAcked =
      ack &&
      ack.sessionKey === sessionKey &&
      ack.dismissed &&
      lastSignInNonce <= ack.signInNonce;

    if (!alreadyAcked) {
      setIsHelpPulsing(true);
      setShowOnboardingTooltip(true);
    }
  }, [role, userId, sessionToken, lastSignInNonce, isOpen]);

  const updateProgress = useCallback(
    (updater: (prev: typeof progress) => typeof progress) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveGuideProgress(next);
        return next;
      });
    },
    []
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

  const goToStep = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, index));
      setActiveAnnotationIndex(0);
      markStepSeen(clamped);
    },
    [steps.length, markStepSeen]
  );

  const openGuide = useCallback(
    (opts?: { stepIndex?: number; matchCurrentPage?: boolean }) => {
      ackSessionAttention();
      setIsOpen(true);
      setActiveAnnotationIndex(0);
      if (typeof opts?.stepIndex === "number") {
        goToStep(opts.stepIndex);
        return;
      }
      if (opts?.matchCurrentPage) {
        const matched = matchBestStep(currentPath);
        goToStep(matched);
        return;
      }
      const step = steps[progress.currentStepIndex];
      if (step && !progress.completedStepIds.includes(step.id)) {
        markStepSeen(progress.currentStepIndex);
      }
    },
    [
      ackSessionAttention,
      currentPath,
      goToStep,
      markStepSeen,
      matchBestStep,
      progress.completedStepIds,
      progress.currentStepIndex,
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
    if (progress.currentStepIndex < steps.length - 1) {
      goToStep(progress.currentStepIndex + 1);
    }
  }, [goToStep, progress.currentStepIndex, steps.length]);

  const prevStep = useCallback(() => {
    setIsPlaying(false);
    if (progress.currentStepIndex > 0) {
      goToStep(progress.currentStepIndex - 1);
    }
  }, [goToStep, progress.currentStepIndex]);

  const goToSection = useCallback(
    (sectionId: GuideSectionId) => {
      setIsPlaying(false);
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
    setIsPlaying((prev) => !prev);
  }, []);

  const replayStep = useCallback(() => {
    setActiveAnnotationIndex(0);
    setIsPlaying(true);
  }, []);

  const restartGuide = useCallback(() => {
    setIsPlaying(false);
    setActiveAnnotationIndex(0);
    const fresh = createDefaultGuideProgress(role, userId || "anonymous");
    fresh.completedStepIds = steps[0] ? [steps[0].id] : [];
    setProgress(fresh);
    saveGuideProgress(fresh);
  }, [role, steps, userId]);

  const toggleCompleted = useCallback(() => {
    setIsPlaying(false);
    updateProgress((prev) => {
      const nextCompleted = !prev.isCompleted;
      return {
        ...prev,
        isCompleted: nextCompleted,
        completedStepIds: nextCompleted
          ? steps.map((s) => s.id)
          : prev.completedStepIds,
      };
    });
  }, [steps, updateProgress]);

  const jumpToCurrentScreen = useCallback(() => {
    setIsPlaying(false);
    const matched = matchBestStep(currentPath);
    goToStep(matched);
  }, [currentPath, goToStep, matchBestStep]);

  // Automatic walkthrough progression
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const step = steps[progress.currentStepIndex];
    if (!step) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (activeAnnotationIndex < step.annotations.length - 1) {
        setActiveAnnotationIndex((i) => i + 1);
      } else if (progress.currentStepIndex < steps.length - 1) {
        goToStep(progress.currentStepIndex + 1);
      } else {
        setIsPlaying(false);
        updateProgress((prev) => ({ ...prev, isCompleted: true }));
      }
    }, 3200);

    return () => window.clearTimeout(timer);
  }, [
    activeAnnotationIndex,
    goToStep,
    isOpen,
    isPlaying,
    progress.currentStepIndex,
    steps,
    updateProgress,
  ]);

  const currentStep = steps[progress.currentStepIndex] ?? steps[0];

  const value = useMemo<GuideContextValue>(
    () => ({
      role,
      guideTitle,
      onboardingTooltipText,
      sections,
      steps,
      currentStep,
      activeStepIndex: progress.currentStepIndex,
      activeAnnotationIndex,
      completedStepIds: progress.completedStepIds,
      isCompleted: progress.isCompleted,
      isOpen,
      isExpanded,
      isTocOpen,
      isPlaying,
      isHelpPulsing,
      showOnboardingTooltip,
      triggerRef,
      openGuide,
      closeGuide,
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
      closeGuide,
      currentStep,
      goToSection,
      goToStep,
      isExpanded,
      isHelpPulsing,
      isOpen,
      isPlaying,
      isTocOpen,
      jumpToCurrentScreen,
      nextStep,
      openGuide,
      prevStep,
      progress.completedStepIds,
      progress.currentStepIndex,
      progress.isCompleted,
      guideTitle,
      onboardingTooltipText,
      replayStep,
      restartGuide,
      role,
      sections,
      setAnnotationIndex,
      showOnboardingTooltip,
      steps,
      toggleCompleted,
      togglePlay,
    ]
  );

  return (
    <GuideContext.Provider value={value}>{children}</GuideContext.Provider>
  );
};

export function useGuide(): GuideContextValue {
  const ctx = useContext(GuideContext);
  if (!ctx) {
    throw new Error("useGuide must be used within a GuideProvider.");
  }
  return ctx;
}
