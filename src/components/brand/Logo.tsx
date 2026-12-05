import React from "react";

interface LogoProps {
  variant?: "dark" | "light";
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({ variant = "dark", className = "" }) => {
  const isLight = variant === "light";
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Hard offset shadow */}
        <rect x="6" y="6" width="26" height="28" rx="6" fill="#231F20" />
        {/* Brief card */}
        <rect
          x="3"
          y="3"
          width="26"
          height="28"
          rx="6"
          fill="#F2DF3F"
          stroke="#231F20"
          strokeWidth="2"
        />
        {/* Folded corner / lotus petal accent */}
        <path
          d="M21 3V10C21 10.5523 21.4477 11 22 11H29"
          fill="#FA5A00"
          stroke="#231F20"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Check / requirement lines */}
        <path
          d="M9 15H19"
          stroke="#231F20"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M9 20H21"
          stroke="#231F20"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle
          cx="11.5"
          cy="25.5"
          r="2.5"
          fill="#22D36C"
          stroke="#231F20"
          strokeWidth="1.75"
        />
        <path
          d="M16.5 25.5H22"
          stroke="#231F20"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`font-display text-[26px] leading-none tracking-tight uppercase ${
          isLight ? "text-cream" : "text-ink"
        }`}
      >
        BRIEFREADY
      </span>
    </span>
  );
};
