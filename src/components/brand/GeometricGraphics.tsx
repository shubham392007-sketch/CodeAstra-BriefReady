import React from "react";

/* Abstract geometric & decorative graphics — flat colours, ink outlines, no gradients */

export const Starburst: React.FC<{
  color?: string;
  className?: string;
}> = ({ color = "#F2DF3F", className = "w-10 h-10" }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M32 3L38.5 21.5L57 17L44.5 31.5L59 45L39.5 43.5L32 61L24.5 43.5L5 45L19.5 31.5L7 17L25.5 21.5L32 3Z"
      fill={color}
      stroke="#231F20"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
  </svg>
);

export const HandDrawnArrow: React.FC<{
  className?: string;
  direction?: "right" | "down-right" | "curved";
}> = ({ className = "w-16 h-10", direction = "right" }) => {
  if (direction === "down-right") {
    return (
      <svg
        viewBox="0 0 80 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M6 10C28 10 46 20 66 42"
          stroke="#231F20"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray="5 5"
        />
        <path
          d="M54 44L68 44L66 30"
          stroke="#231F20"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (direction === "curved") {
    return (
      <svg
        viewBox="0 0 88 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M6 34C26 8 56 8 78 28"
          stroke="#231F20"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M68 30L80 30L78 18"
          stroke="#231F20"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 72 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 16C22 14 42 15 64 16"
        stroke="#231F20"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M54 8L66 16L54 24"
        stroke="#231F20"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const HalftoneDots: React.FC<{ className?: string }> = ({
  className = "w-28 h-28",
}) => (
  <svg
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {[10, 30, 50, 70, 90].map((x) =>
      [10, 30, 50, 70, 90].map((y) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r={3.5}
          fill="#231F20"
          opacity={0.18}
        />
      ))
    )}
  </svg>
);

export const CheckerStrip: React.FC<{ className?: string }> = ({
  className = "w-full h-4",
}) => (
  <svg
    viewBox="0 0 240 16"
    preserveAspectRatio="none"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {Array.from({ length: 15 }).map((_, i) => (
      <React.Fragment key={i}>
        <rect
          x={i * 16}
          y={0}
          width={8}
          height={8}
          fill={i % 2 === 0 ? "#231F20" : "#F2DF3F"}
        />
        <rect
          x={i * 16 + 8}
          y={0}
          width={8}
          height={8}
          fill={i % 2 === 0 ? "#F2DF3F" : "#231F20"}
        />
        <rect
          x={i * 16}
          y={8}
          width={8}
          height={8}
          fill={i % 2 === 0 ? "#F2DF3F" : "#231F20"}
        />
        <rect
          x={i * 16 + 8}
          y={8}
          width={8}
          height={8}
          fill={i % 2 === 0 ? "#231F20" : "#F2DF3F"}
        />
      </React.Fragment>
    ))}
  </svg>
);

export const ApprovedStamp: React.FC<{
  label?: string;
  color?: string;
  className?: string;
}> = ({ label = "APPROVED", color = "#22D36C", className = "w-28 h-12" }) => (
  <div
    style={{ backgroundColor: color }}
    className={`inline-flex -rotate-6 items-center justify-center rounded-md border-2 border-ink px-3 py-1 font-display text-lg uppercase tracking-wider text-ink shadow-sticker select-none ${className}`}
  >
    <span className="border border-dashed border-ink px-2 py-0.5 leading-none">
      {label}
    </span>
  </div>
);

export const MarigoldGarland: React.FC<{ className?: string }> = ({
  className = "w-48 h-8",
}) => (
  <svg
    viewBox="0 0 200 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M4 6C44 24 156 24 196 6"
      stroke="#231F20"
      strokeWidth="2"
      strokeLinecap="round"
    />
    {[24, 62, 100, 138, 176].map((cx, i) => (
      <circle
        key={cx}
        cx={cx}
        cy={i === 2 ? 19 : i === 1 || i === 3 ? 17 : 12}
        r={8}
        fill={i % 2 === 0 ? "#FA5A00" : "#F2DF3F"}
        stroke="#231F20"
        strokeWidth="2"
      />
    ))}
  </svg>
);
