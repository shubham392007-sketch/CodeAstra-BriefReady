import React from "react";
import { HelpCircle, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFreelancerGuide } from "./FreelancerGuideContext";

export const FreelancerHelpTrigger: React.FC = () => {
  const {
    isOpen,
    isHelpPulsing,
    showOnboardingTooltip,
    welcomeMessage,
    triggerRef,
    openGuide,
    dismissTooltip,
  } = useFreelancerGuide();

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
        aria-label="Open interactive Freelancer Guide"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Interactive Freelancer Guide"
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream text-ink hover:bg-haldi transition-colors",
          isHelpPulsing && !isOpen && "br-help-pulse"
        )}
      >
        <HelpCircle size={17} />
      </button>

      {showOnboardingTooltip && !isOpen && (
        <div
          role="status"
          data-testid="guide-onboarding-tooltip"
          className="absolute right-0 top-12 z-40 w-80 rounded-lg border-2 border-ink bg-cream p-3.5 shadow-card"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-ink bg-haldi px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
              <Sparkles size={10} /> Freelancer Guide
            </span>
            <button
              type="button"
              onClick={dismissTooltip}
              aria-label="Dismiss Freelancer guide welcome tip"
              className="inline-flex h-5 w-5 items-center justify-center rounded border border-ink/30 bg-cream-2 text-ink hover:bg-haldi"
            >
              <X size={11} />
            </button>
          </div>
          <p className="mt-2 font-ui text-xs font-semibold leading-snug text-ink">
            {welcomeMessage}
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
              className="br-btn br-btn-haldi px-3 py-1 text-[10px]"
            >
              Start Guide
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
