import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  List,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useGuide } from "./GuideContext";
import { GuideExplanationPanel } from "./GuideExplanationPanel";
import { GuideScreenshotStage } from "./GuideScreenshotStage";

interface FreelancerGuidePiPProps {
  activeProjectId?: string | null;
  onNavigateGuarded: (targetPath: string) => void;
}

export const FreelancerGuidePiP: React.FC<FreelancerGuidePiPProps> = ({
  activeProjectId,
  onNavigateGuarded,
}) => {
  const reducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const {
    role,
    guideTitle,
    sections,
    steps,
    currentStep,
    activeStepIndex,
    activeAnnotationIndex,
    completedStepIds,
    isCompleted,
    isOpen,
    isExpanded,
    isTocOpen,
    isPlaying,
    openGuide: _openGuide,
    closeGuide,
    setExpanded,
    setTocOpen,
    goToStep,
    goToSection,
    nextStep,
    prevStep,
    setAnnotationIndex,
    togglePlay,
    replayStep,
    restartGuide,
    toggleCompleted,
    jumpToCurrentScreen,
  } = useGuide();

  // Keyboard shortcuts while PiP dialog is open
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeGuide();
        return;
      }
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (inEditable) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        nextStep();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevStep();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeGuide, isOpen, nextStep, prevStep]);

  // Focus the dialog when opened for screen-reader and keyboard accessibility
  useEffect(() => {
    if (!isOpen) return;
    const id = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [isOpen]);

  const progressPct = Math.round(
    (completedStepIds.length / Math.max(1, steps.length)) * 100
  );
  const activeSection = sections.find((s) => s.id === currentStep.sectionId);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="false"
          aria-labelledby="freelancer-guide-title"
          aria-describedby="freelancer-guide-subtitle"
          data-testid={role === "client" ? "client-guide-pip" : "freelancer-guide-pip"}
          initial={
            reducedMotion
              ? { opacity: 1 }
              : { opacity: 0, y: 16, scale: 0.98 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 12, scale: 0.98 }
          }
          transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
          className={cn(
            "fixed bottom-3 right-3 z-50 flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-cream text-ink shadow-card outline-none sm:bottom-4 sm:right-4",
            isExpanded
              ? "h-[88dvh] w-[calc(100vw-1.5rem)] sm:w-[min(960px,calc(100vw-2rem))]"
              : "h-[min(82dvh,680px)] w-[calc(100vw-1.5rem)] sm:w-[500px] lg:w-[560px]"
          )}
        >
          {/* PiP Title Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-cream-2 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink",
                  role === "client" ? "bg-mor" : "bg-haldi"
                )}
              >
                <BookOpen size={11} />
                <span>{guideTitle}</span>
              </span>
              <span
                data-testid="guide-step-counter"
                className="rounded border border-ink/30 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-ink"
              >
                {activeStepIndex + 1} of {steps.length}
              </span>
              {isCompleted && (
                <span className="inline-flex items-center gap-1 rounded border border-ink bg-neem px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                  <Check size={10} /> Completed
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="guide-match-screen-btn"
                onClick={jumpToCurrentScreen}
                title="Jump to tutorial step for this screen"
                className="inline-flex h-7 items-center gap-1 rounded border border-ink/35 bg-white px-2 font-mono text-[10px] font-bold uppercase text-ink hover:border-ink hover:bg-mor/30"
              >
                <Compass size={11} />
                <span className="hidden sm:inline">This Screen</span>
              </button>
              <button
                type="button"
                data-testid="guide-toc-toggle-btn"
                onClick={() => setTocOpen(!isTocOpen)}
                aria-expanded={isTocOpen}
                aria-label="Toggle tutorial sections"
                title="Tutorial contents"
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded border border-ink/35 px-2 font-mono text-[10px] font-bold uppercase hover:border-ink",
                  isTocOpen ? "bg-haldi text-ink" : "bg-white text-ink"
                )}
              >
                <List size={12} />
                <span className="hidden sm:inline">Sections</span>
              </button>
              <button
                type="button"
                data-testid="guide-expand-btn"
                onClick={() => setExpanded(!isExpanded)}
                aria-label={
                  isExpanded ? "Compact guide window" : "Enlarge guide window"
                }
                title={isExpanded ? "Compact window" : "Enlarge window"}
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/35 bg-white text-ink hover:border-ink hover:bg-haldi"
              >
                {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              <button
                type="button"
                data-testid="guide-close-btn"
                onClick={closeGuide}
                aria-label={`Close ${guideTitle}`}
                title="Close (Esc)"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-white text-ink hover:bg-haldi"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="shrink-0 border-b border-ink/15 bg-cream px-3.5 py-1.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink/75">
              <span className="truncate font-bold uppercase">
                {activeSection?.shortTitle || "Guide"} · {currentStep.routeLabel}
              </span>
              <span>
                {completedStepIds.length}/{steps.length} explored ({progressPct}
                %)
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full border border-ink/25 bg-cream-2">
              <div
                className="h-full bg-neem transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Body: Optional TOC Drawer + Scrollable Step Content */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {isTocOpen && (
              <aside
                aria-label="Tutorial contents"
                data-testid="guide-toc-panel"
                className="w-56 shrink-0 overflow-y-auto border-r-2 border-ink bg-cream-2 p-2.5 sm:w-64"
              >
                <p className="px-1.5 pb-1.5 font-mono text-[10px] font-bold uppercase text-ink/60">
                  13 Learning Sections
                </p>
                <div className="space-y-2">
                  {sections.map((section) => {
                    const secSteps = steps
                      .map((s, idx) => ({ step: s, idx }))
                      .filter((item) => item.step.sectionId === section.id);
                    const isSecActive = currentStep.sectionId === section.id;
                    return (
                      <div
                        key={section.id}
                        className={cn(
                          "rounded-md border p-1.5",
                          isSecActive
                            ? "border-ink bg-cream"
                            : "border-ink/20 bg-cream/60"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => goToSection(section.id)}
                          className="w-full text-left font-ui text-[11px] font-bold uppercase tracking-tight text-ink hover:underline"
                        >
                          {section.title}
                        </button>
                        <div className="mt-1 space-y-0.5">
                          {secSteps.map(({ step, idx }) => {
                            const visited = completedStepIds.includes(step.id);
                            const current = idx === activeStepIndex;
                            return (
                              <button
                                key={step.id}
                                type="button"
                                onClick={() => {
                                  goToStep(idx);
                                  if (!isExpanded) setTocOpen(false);
                                }}
                                className={cn(
                                  "flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-1 text-left font-ui text-[11px]",
                                  current
                                    ? "border border-ink bg-haldi font-bold text-ink"
                                    : "text-ink/80 hover:bg-white"
                                )}
                              >
                                <span className="truncate">
                                  {idx + 1}. {step.title}
                                </span>
                                {visited && (
                                  <Check
                                    size={11}
                                    className="shrink-0 text-neem"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4">
              <div className="mb-3">
                <h2
                  id="freelancer-guide-title"
                  className="font-display text-2xl uppercase leading-none text-ink"
                >
                  {currentStep.title}
                </h2>
                <p
                  id="freelancer-guide-subtitle"
                  className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/65"
                >
                  {activeSection?.title} · Screen {activeStepIndex + 1} of{" "}
                  {steps.length}
                </p>
              </div>

              <GuideScreenshotStage
                step={currentStep}
                activeAnnotationIndex={activeAnnotationIndex}
                onSelectAnnotation={setAnnotationIndex}
              />

              <div className="mt-3.5">
                <GuideExplanationPanel
                  step={currentStep}
                  activeProjectId={activeProjectId}
                  onPracticeNavigate={(targetPath) => {
                    onNavigateGuarded(targetPath);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Footer Controls */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-ink bg-cream-2 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="guide-play-pause-btn"
                onClick={togglePlay}
                className={cn(
                  "br-btn px-3 py-1.5 text-[10px]",
                  isPlaying ? "br-btn-mor" : "br-btn-haldi"
                )}
              >
                {isPlaying ? <Pause size={11} /> : <Play size={11} />}
                <span>{isPlaying ? "Pause" : "Walkthrough"}</span>
              </button>
              <button
                type="button"
                data-testid="guide-replay-btn"
                onClick={replayStep}
                title="Replay this step's highlights"
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[10px]"
              >
                <Sparkles size={11} />
                <span className="hidden sm:inline">Replay</span>
              </button>
              <button
                type="button"
                data-testid="guide-restart-btn"
                onClick={restartGuide}
                title="Restart tutorial from Step 1"
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[10px]"
              >
                <RotateCcw size={11} />
                <span className="hidden sm:inline">Restart</span>
              </button>
              <button
                type="button"
                data-testid="guide-complete-btn"
                onClick={toggleCompleted}
                className={cn(
                  "br-btn px-2.5 py-1.5 text-[10px]",
                  isCompleted ? "br-btn-neem" : "br-btn-ghost"
                )}
              >
                <Check size={11} />
                <span>{isCompleted ? "Completed" : "Mark Done"}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="guide-prev-btn"
                disabled={activeStepIndex <= 0}
                onClick={prevStep}
                className="br-btn br-btn-ghost px-3 py-1.5 text-[10px] disabled:opacity-40"
              >
                <ChevronLeft size={12} />
                <span>Previous</span>
              </button>
              <button
                type="button"
                data-testid="guide-next-btn"
                disabled={activeStepIndex >= steps.length - 1}
                onClick={nextStep}
                className="br-btn br-btn-haldi px-3 py-1.5 text-[10px] disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight size={12} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const ClientGuideWindow = FreelancerGuidePiP;
