import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface RotatingBadgeProps {
  text?: string;
  color?: "kesari" | "haldi" | "neem";
  size?: number;
  className?: string;
}

export const RotatingBadge: React.FC<RotatingBadgeProps> = ({
  text = "FROM VAGUE TO VERIFIED • FROM VAGUE TO VERIFIED • ",
  color = "kesari",
  size = 112,
  className = "",
}) => {
  const bgMap = {
    kesari: "bg-kesari",
    haldi: "bg-haldi",
    neem: "bg-neem",
  };

  const uniqueId = React.useId();

  return (
    <div
      style={{ width: size, height: size }}
      className={cn(
        "rotating-badge-wrap relative flex items-center justify-center rounded-full border-2 border-ink shadow-btn select-none",
        bgMap[color],
        className
      )}
      aria-label="From vague to verified"
    >
      <svg
        viewBox="0 0 120 120"
        className="rotating-badge-svg h-full w-full animate-spin14"
        aria-hidden="true"
      >
        <defs>
          <path
            id={uniqueId}
            d="M60,60 m-42,0 a42,42 0 1,1 84,0 a42,42 0 1,1 -84,0"
          />
        </defs>
        <text
          fill="#231F20"
          fontSize="10.2"
          fontFamily="Anton, Impact, sans-serif"
          letterSpacing="1.6"
        >
          <textPath href={`#${uniqueId}`} startOffset="0%">
            {text}
          </textPath>
        </text>
      </svg>
      <span
        aria-hidden="true"
        className="absolute flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-neem text-ink"
      >
        <Check size={18} strokeWidth={3} />
      </span>
    </div>
  );
};
