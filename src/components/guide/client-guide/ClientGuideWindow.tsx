import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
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
import { GUIDE_LEARNING_LEVELS } from "../shared/guideTypes";
import { GuideExplanationPanel } from "../shared/GuideExplanationPanel";
import { GuideScreenshotStage } from "../shared/GuideScreenshotStage";
import { useClientGuide } from "./ClientGuideContext";
import { CLIENT_WORKFLOW_STAGES } from "./clientGuideData";

interface ClientGuideWindowProps {
  onNavigateGuarded: (targetPath: string) => void;
}

export const ClientGuideWindow: React.FC<ClientGuideWindowProps> = ({
  onNavigateGuarded,
}) => {
  const reducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const {
    sections,
    steps,
    filteredStepIndices,
    currentStep,
    activeStepIndex,
    activeAnnotationIndex,
    completedStepIds,
    isCompleted,
    viewMode,
    activeLevel,
    isOpen,
    isExpanded,
    isTocOpen,
    isPlaying,
    welcomeMessage,
    setCurrentImageLoaded,
    closeGuide,
    setViewMode,
    setActiveLevel,
    startLevel,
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
  } = useClientGuide();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeGuide();
        return;
      }
      if (viewMode !== "tour") return;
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
  }, [closeGuide, isOpen, nextStep, prevStep, viewMode]);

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
  const posInFiltered = filteredStepIndices.indexOf(activeStepIndex);
  const hasPrev =
    posInFiltered >= 0 ? posInFiltered > 0 : activeStepIndex > 0;
  const hasNext =
    posInFiltered >= 0
      ? posInFiltered < filteredStepIndices.length - 1
      : activeStepIndex < steps.length - 1;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="false"
          aria-labelledby="client-guide-title"
          aria-describedby="client-guide-subtitle"
          data-testid="client-guide-pip"
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
          className={cn(
            "fixed bottom-3 right-3 z-50 flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-cream text-ink shadow-card outline-none sm:bottom-4 sm:right-4",
            isExpanded
              ? "h-[88dvh] w-[calc(100vw-1.5rem)] sm:w-[min(960px,calc(100vw-2rem))]"
              : "h-[min(84dvh,700px)] w-[calc(100vw-1.5rem)] sm:w-[520px] lg:w-[580px]"
          )}
        >
          {/* Client PiP Title Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-cream-2 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                <BookOpen size={11} />
                <span>Client Guide</span>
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
                data-testid="guide-welcome-btn"
                onClick={() => setViewMode(viewMode === "welcome" ? "tour" : "welcome")}
                title="Client Welcome & Hiring Workflow Overview"
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded border border-ink/35 px-2 font-mono text-[10px] font-bold uppercase hover:border-ink",
                  viewMode === "welcome" ? "bg-mor text-ink" : "bg-white text-ink"
                )}
              >
                <Home size={11} />
                <span className="hidden sm:inline">Overview</span>
              </button>
              <button
                type="button"
                data-testid="guide-match-screen-btn"
                onClick={jumpToCurrentScreen}
                title="Jump to Client guide step for this screen"
                className="inline-flex h-7 items-center gap-1 rounded border border-ink/35 bg-white px-2 font-mono text-[10px] font-bold uppercase text-ink hover:border-ink hover:bg-mor/35"
              >
                <Compass size={11} />
                <span className="hidden sm:inline">This Screen</span>
              </button>
              <button
                type="button"
                data-testid="guide-toc-toggle-btn"
                onClick={() => setTocOpen(!isTocOpen)}
                aria-expanded={isTocOpen}
                aria-label="Toggle Client tutorial sections"
                title="Tutorial contents"
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded border border-ink/35 px-2 font-mono text-[10px] font-bold uppercase hover:border-ink",
                  isTocOpen ? "bg-mor text-ink" : "bg-white text-ink"
                )}
              >
                <List size={12} />
                <span className="hidden sm:inline">Sections</span>
              </button>
              <button
                type="button"
                data-testid="guide-expand-btn"
                onClick={() => setExpanded(!isExpanded)}
                aria-label={isExpanded ? "Compact guide window" : "Enlarge guide window"}
                title={isExpanded ? "Compact window" : "Enlarge window"}
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/35 bg-white text-ink hover:border-ink hover:bg-mor"
              >
                {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              <button
                type="button"
                data-testid="guide-close-btn"
                onClick={closeGuide}
                aria-label="Close Client Guide"
                title="Close (Esc)"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-white text-ink hover:bg-mor"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Learning Levels & Progress */}
          <div className="shrink-0 border-b border-ink/15 bg-cream px-3.5 py-2 space-y-1.5">
            <div
              data-testid="guide-level-filter"
              className="flex flex-wrap items-center gap-1"
            >
              <button
                type="button"
                onClick={() => setActiveLevel("all")}
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase",
                  activeLevel === "all"
                    ? "border-ink bg-ink text-cream"
                    : "border-ink/30 bg-white text-ink hover:border-ink"
                )}
              >
                All ({steps.length})
              </button>
              {GUIDE_LEARNING_LEVELS.map((lvl) => {
                const count = steps.filter((s) => s.level === lvl.id).length;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setActiveLevel(lvl.id)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase",
                      activeLevel === lvl.id
                        ? "border-ink bg-mor text-ink"
                        : "border-ink/30 bg-white text-ink hover:border-ink"
                    )}
                  >
                    {lvl.label} ({count})
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink/75">
              <span className="truncate font-bold uppercase">
                {activeSection?.shortTitle || "Guide"} · {currentStep.routeLabel}
              </span>
              <span>
                {completedStepIds.length}/{steps.length} explored ({progressPct}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full border border-ink/25 bg-cream-2">
              <div
                className="h-full bg-mor transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Body: TOC + Active View Mode (Welcome / Tour / Completion) */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {isTocOpen && (
              <aside
                aria-label="Client tutorial contents"
                data-testid="guide-toc-panel"
                className="w-56 shrink-0 overflow-y-auto border-r-2 border-ink bg-cream-2 p-2.5 sm:w-64"
              >
                <p className="px-1.5 pb-1.5 font-mono text-[10px] font-bold uppercase text-ink/60">
                  13 Client Hiring Sections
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
                          isSecActive ? "border-ink bg-cream" : "border-ink/20 bg-cream/60"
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
                                    ? "border border-ink bg-mor font-bold text-ink"
                                    : "text-ink/80 hover:bg-white"
                                )}
                              >
                                <span className="truncate">
                                  {idx + 1}. {step.title}
                                </span>
                                {visited && <Check size={11} className="shrink-0 text-neem" />}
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
              {viewMode === "welcome" ? (
                <div data-testid="client-guide-welcome" className="space-y-4">
                  <div className="rounded-xl border-2 border-ink bg-mor/35 p-4 shadow-sticker">
                    <span className="inline-flex items-center gap-1 rounded border border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                      <Sparkles size={11} /> Client Hiring Onboarding
                    </span>
                    <h2
                      id="client-guide-title"
                      className="mt-2 font-display text-2xl uppercase leading-tight text-ink"
                    >
                      FROM DISCOVERY TO PROJECT COLLABORATION
                    </h2>
                    <p
                      id="client-guide-subtitle"
                      className="mt-1.5 font-ui text-xs font-medium leading-relaxed text-ink/90"
                    >
                      {welcomeMessage}
                    </p>
                  </div>

                  {/* Client 5-Stage Hiring Workflow Diagram */}
                  <div className="rounded-lg border-2 border-ink bg-white p-3.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      CLIENT HIRING & COLLABORATION FLOW
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-5">
                      {CLIENT_WORKFLOW_STAGES.map((stage) => (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => goToStep(stage.targetStepIndex)}
                          className="rounded-md border-[1.5px] border-ink bg-cream p-2 text-left transition-colors hover:bg-mor/45"
                        >
                          <p className="font-mono text-[10px] font-bold uppercase text-ink">
                            {stage.label}
                          </p>
                          <p className="mt-1 font-ui text-[10px] leading-snug text-ink/75">
                            {stage.detail}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4 Learning Levels */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {GUIDE_LEARNING_LEVELS.map((lvl) => {
                      const count = steps.filter((s) => s.level === lvl.id).length;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => startLevel(lvl.id)}
                          className="flex flex-col justify-between rounded-lg border-2 border-ink bg-cream-2 p-3 text-left shadow-sticker hover:bg-mor/35"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-ui text-xs font-bold uppercase text-ink">
                                {lvl.label}
                              </span>
                              <span className="rounded border border-ink bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold text-ink">
                                {count} steps
                              </span>
                            </div>
                            <p className="mt-1 font-ui text-[11px] text-ink/80">
                              {lvl.description}
                            </p>
                          </div>
                          <span className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-ink">
                            Start Track <ArrowRight size={11} />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setViewMode("tour")}
                      className="br-btn br-btn-mor px-4 py-2 text-xs"
                    >
                      <Play size={12} />
                      <span>Begin Client Tour</span>
                    </button>
                  </div>
                </div>
              ) : viewMode === "complete" ? (
                <div data-testid="client-guide-complete" className="space-y-4">
                  <div className="rounded-xl border-2 border-ink bg-neem/25 p-4 shadow-sticker">
                    <span className="inline-flex items-center gap-1 rounded border border-ink bg-neem px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                      <Award size={11} /> Client Guide Complete
                    </span>
                    <h2
                      id="client-guide-title"
                      className="mt-2 font-display text-2xl uppercase leading-tight text-ink"
                    >
                      READY TO HIRE WITH CLARITY
                    </h2>
                    <p
                      id="client-guide-subtitle"
                      className="mt-1.5 font-ui text-xs font-medium text-ink/90"
                    >
                      You explored {completedStepIds.length} of {steps.length} Client Workspace guides—covering Freelancer Marketplace, Create Opportunity, Applications triage, Conversations, and My Projects.
                    </p>
                  </div>

                  <div className="rounded-lg border-2 border-ink bg-white p-3.5 space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      RECOMMENDED CLIENT NEXT STEPS
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => onNavigateGuarded("/client/profile")}
                        className="rounded-md border-[1.5px] border-ink bg-cream p-2.5 text-left hover:bg-mor/35"
                      >
                        <p className="font-ui text-xs font-bold text-ink">1. Complete Client Profile</p>
                        <p className="font-ui text-[11px] text-ink/75">Add company context, timezone, and preferences.</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateGuarded("/client/marketplace")}
                        className="rounded-md border-[1.5px] border-ink bg-cream p-2.5 text-left hover:bg-mor/35"
                      >
                        <p className="font-ui text-xs font-bold text-ink">2. Browse Freelancer Marketplace</p>
                        <p className="font-ui text-[11px] text-ink/75">Shortlist opt-in freelancers by skills & availability.</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateGuarded("/client/opportunities/new")}
                        className="rounded-md border-[1.5px] border-ink bg-cream p-2.5 text-left hover:bg-mor/35"
                      >
                        <p className="font-ui text-xs font-bold text-ink">3. Create & Publish Opportunity</p>
                        <p className="font-ui text-[11px] text-ink/75">Share structured scope, budget, and attachments.</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateGuarded("/client/applications")}
                        className="rounded-md border-[1.5px] border-ink bg-cream p-2.5 text-left hover:bg-mor/35"
                      >
                        <p className="font-ui text-xs font-bold text-ink">4. Review Applications Inbox</p>
                        <p className="font-ui text-[11px] text-ink/75">Clarify proposals and launch projects cleanly.</p>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setViewMode("tour")}
                      className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
                    >
                      Back to Steps
                    </button>
                    <button
                      type="button"
                      onClick={restartGuide}
                      className="br-btn br-btn-mor px-4 py-2 text-xs"
                    >
                      <RotateCcw size={12} />
                      <span>Restart Client Guide</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3">
                    <h2
                      id="client-guide-title"
                      className="font-display text-2xl uppercase leading-none text-ink"
                    >
                      {currentStep.title}
                    </h2>
                    <p
                      id="client-guide-subtitle"
                      className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/65"
                    >
                      {activeSection?.title} · Screen {activeStepIndex + 1} of {steps.length}
                    </p>
                  </div>

                  <GuideScreenshotStage
                    step={currentStep}
                    activeAnnotationIndex={activeAnnotationIndex}
                    onSelectAnnotation={setAnnotationIndex}
                    onImageReadyChange={setCurrentImageLoaded}
                    accent="mor"
                  />

                  <div className="mt-3.5">
                    <GuideExplanationPanel
                      step={currentStep}
                      fallbackListPath="/client/projects"
                      onPracticeNavigate={onNavigateGuarded}
                      accent="mor"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Footer Controls */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t-2 border-ink bg-cream-2 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="guide-play-pause-btn"
                onClick={togglePlay}
                className={cn("br-btn px-3 py-1.5 text-[10px]", isPlaying ? "br-btn-haldi" : "br-btn-mor")}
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
                title="Restart Client tutorial from Step 1"
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[10px]"
              >
                <RotateCcw size={11} />
                <span className="hidden sm:inline">Restart</span>
              </button>
              <button
                type="button"
                data-testid="guide-complete-btn"
                onClick={toggleCompleted}
                className={cn("br-btn px-2.5 py-1.5 text-[10px]", isCompleted ? "br-btn-neem" : "br-btn-ghost")}
              >
                <Check size={11} />
                <span>{isCompleted ? "Completed" : "Mark Done"}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="guide-prev-btn"
                disabled={!hasPrev}
                onClick={prevStep}
                className="br-btn br-btn-ghost px-3 py-1.5 text-[10px] disabled:opacity-40"
              >
                <ChevronLeft size={12} />
                <span>Previous</span>
              </button>
              <button
                type="button"
                data-testid="guide-next-btn"
                disabled={!hasNext}
                onClick={nextStep}
                className="br-btn br-btn-mor px-3 py-1.5 text-[10px] disabled:opacity-40"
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
