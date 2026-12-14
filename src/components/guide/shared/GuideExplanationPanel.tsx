import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Info,
  ListChecks,
  Play,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { GuideStep } from "./guideTypes";

interface GuideExplanationPanelProps {
  step: GuideStep;
  fallbackListPath?: string;
  activeProjectId?: string | null;
  onPracticeNavigate?: (targetPath: string) => void;
  accent?: "haldi" | "mor";
}

export const GuideExplanationPanel: React.FC<GuideExplanationPanelProps> = ({
  step,
  fallbackListPath = "/app/projects",
  activeProjectId,
  onPracticeNavigate,
  accent = "haldi",
}) => {
  const resolvedPracticePath = step.practiceAction
    ? step.practiceAction.targetPath.includes(":projectId")
      ? activeProjectId
        ? step.practiceAction.targetPath.replace(
            ":projectId",
            encodeURIComponent(activeProjectId)
          )
        : fallbackListPath
      : step.practiceAction.targetPath
    : null;

  return (
    <div className="space-y-3 font-ui text-xs text-ink">
      {/* What + Why */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-md border-[1.5px] border-ink bg-white p-3">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
            <Info size={12} /> What This Screen Is
          </p>
          <p className="mt-1 leading-relaxed text-ink/90">{step.whatThisScreenIs}</p>
        </div>
        <div
          className={cn(
            "rounded-md border-[1.5px] border-ink p-3",
            accent === "mor" ? "bg-mor/25" : "bg-haldi/25"
          )}
        >
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
            <Sparkles size={12} /> Why You Need It
          </p>
          <p className="mt-1 leading-relaxed text-ink/90">{step.whyYouNeedIt}</p>
        </div>
      </div>

      {/* Important Controls */}
      <div className="rounded-md border-[1.5px] border-ink bg-white p-3">
        <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
          <Compass size={12} /> What Each Control Does
        </p>
        <ul className="mt-1.5 space-y-1.5">
          {step.keyControls.map((ctrl) => (
            <li key={ctrl.name} className="leading-snug text-ink/90">
              <span className="font-bold text-ink">{ctrl.name}:</span> {ctrl.purpose}
            </li>
          ))}
        </ul>
      </div>

      {/* Prerequisites & Step-by-Step */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-md border-[1.5px] border-ink bg-cream-2 p-3">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
            <ClipboardCheck size={12} /> Needed Before Proceeding
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink/85">
            {step.prerequisites.map((pre, i) => (
              <li key={i} className="leading-snug">
                {pre}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-md border-[1.5px] border-ink bg-white p-3">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
            <ListChecks size={12} /> Step-by-Step Workflow
          </p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-ink/90">
            {step.howToUseSteps.map((s, i) => (
              <li key={i} className="leading-snug">
                {s}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* What Happens After & Expected Output */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-md border-[1.5px] border-ink bg-white p-3">
          <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
            What Happens After
          </p>
          <p className="mt-1 leading-relaxed text-ink/90">{step.whatHappensAfter}</p>
        </div>
        <div className="rounded-md border-[1.5px] border-ink bg-neem/15 p-3">
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/70">
            <CheckCircle2 size={12} /> Expected Output
          </p>
          <p className="mt-1 leading-relaxed text-ink/90">{step.expectedResult}</p>
        </div>
      </div>

      {/* Common Mistakes */}
      <div className="rounded-md border-[1.5px] border-ink bg-[#FFF4DC] p-3">
        <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-ink/75">
          <AlertTriangle size={12} className="text-kesari" /> Common Mistakes & Fixes
        </p>
        <ul className="mt-1.5 space-y-1.5">
          {step.commonMistakes.map((item, i) => (
            <li key={i} className="leading-snug text-ink/90">
              <span className="font-bold text-ink">Mistake:</span> {item.mistake}{" "}
              <span className="font-bold text-ink">Fix:</span> {item.resolution}
            </li>
          ))}
        </ul>
      </div>

      {/* Next Action + Safe Try Action */}
      <div className="flex flex-col gap-2 rounded-md border-[1.5px] border-ink bg-cream-2 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-ink/70">
            <ArrowRight size={11} /> Next Recommended Action
          </p>
          <p className="mt-0.5 font-semibold text-ink">
            {step.nextRecommendedAction}
          </p>
          {step.practiceAction && (
            <p className="mt-1 font-mono text-[10px] text-ink/65">
              Demo vs Live: {step.practiceAction.safeNote}
            </p>
          )}
        </div>
        {step.practiceAction && resolvedPracticePath && onPracticeNavigate && (
          <button
            type="button"
            data-testid="guide-practice-open-btn"
            onClick={() => onPracticeNavigate(resolvedPracticePath)}
            className={cn(
              "br-btn shrink-0 px-3 py-1.5 text-[10px]",
              accent === "mor" ? "br-btn-mor" : "br-btn-haldi"
            )}
          >
            <Play size={11} />
            <span>{step.practiceAction.label}</span>
          </button>
        )}
      </div>
    </div>
  );
};
