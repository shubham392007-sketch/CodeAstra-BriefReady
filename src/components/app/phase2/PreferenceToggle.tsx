import React from "react";
import { cn } from "@/lib/utils";

interface PreferenceToggleProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export const PreferenceToggle: React.FC<PreferenceToggleProps> = ({
  id,
  label,
  description,
  checked,
  onChange,
}) => (
  <div className="flex items-start justify-between gap-4 rounded-md border-[1.5px] border-ink/25 bg-cream p-3.5">
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block font-ui text-xs font-bold text-ink cursor-pointer"
      >
        {label}
      </label>
      <p className="mt-0.5 font-ui text-xs text-ink/75">{description}</p>
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-ink transition-colors",
        checked ? "bg-neem" : "bg-taupe"
      )}
    >
      <span
        className={cn(
          "inline-block h-4 w-4 rounded-full border border-ink bg-white transition-transform",
          checked ? "translate-x-5" : "translate-x-0.5"
        )}
      />
    </button>
  </div>
);
