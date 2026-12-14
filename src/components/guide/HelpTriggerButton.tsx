import React from "react";
import { HelpCircle, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useGuide } from "./GuideContext";

export const HelpTriggerButton: React.FC = () => {
  const {
    role,
    guideTitle,
    onboardingTooltipText,
    isOpen,
    isHelpPulsing,
    showOnboardingTooltip,
    triggerRef,
    openGuide,
    dismissTooltip,
  } = useGuide();

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        data-testid="guide-help-trigger"
        onClick={() => {
          if (isOpen) return;
          openGuide();
        }}
        aria-label={`Open interactive ${guideTitle}`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title={`Interactive ${guideTitle}`}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream text-ink transition-colors",
          role === "client" ? "hover:bg-mor" : "hover:bg-haldi",
          isHelpPulsing && !isOpen && "br-help-pulse"
        )}
      >
        <HelpCircle size={17} />
      </button>

      {showOnboardingTooltip && !isOpen && (
        <div
          role="status"
          data-testid="guide-onboarding-tooltip"
          className="absolute right-0 top-12 z-40 w-72 rounded-lg border-2 border-ink bg-cream p-3 shadow-card"
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded border border-ink px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink",
                role === "client" ? "bg-mor" : "bg-haldi"
              )}
            >
              <Sparkles size={10} /> Interactive {guideTitle}
            </span>
            <button
              type="button"
              onClick={dismissTooltip}
              aria-label="Dismiss guide tip"
              className="inline-flex h-5 w-5 items-center justify-center rounded border border-ink/30 bg-cream-2 text-ink hover:bg-haldi"
            >
              <X size={11} />
            </button>
          </div>
          <p className="mt-2 font-ui text-xs font-semibold leading-snug text-ink">
            {onboardingTooltipText}
          </p>
          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissTooltip}
              className="font-mono text-[10px] font-bold uppercase text-ink/65 hover:text-ink"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => openGuide()}
              className={cn(
                "br-btn px-3 py-1 text-[10px]",
                role === "client" ? "br-btn-mor" : "br-btn-haldi"
              )}
            >
              Open Guide
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
