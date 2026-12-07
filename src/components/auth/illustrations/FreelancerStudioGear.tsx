import React, { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** F. Freelancer Portfolio Showcase Board (3 distinct creative thumbnails) */
export const PortfolioBoardSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [activeTile, setActiveTile] = useState<number | null>(null);

  const labels = ["WEB DESIGN", "BRANDING", "MOBILE APP"];

  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-lg border-2 border-ink bg-cream-2 p-2.5 shadow-sticker select-none",
        className
      )}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[8.5px] font-bold uppercase text-ink/75">
          PORTFOLIO BOARD
        </span>
        <span className="rounded border border-ink bg-haldi px-1.5 py-0.2 font-mono text-[8px] font-bold uppercase text-ink">
          {activeTile !== null ? labels[activeTile] : "3 WORKS"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {/* Thumbnail 1: Website Design */}
        <motion.button
          type="button"
          tabIndex={-1}
          onMouseEnter={() => setActiveTile(0)}
          onMouseLeave={() => setActiveTile(null)}
          onClick={() => setActiveTile((v) => (v === 0 ? null : 0))}
          whileHover={shouldReduce ? undefined : { y: -3 }}
          className="rounded border-[1.5px] border-ink bg-white p-1 shadow-[2px_2px_0px_#231F20] transition-shadow hover:shadow-[3px_3px_0px_#231F20]"
        >
          <svg viewBox="0 0 42 32" fill="none" className="w-full h-auto">
            <rect width="42" height="32" rx="2" fill="var(--cream)" />
            <rect width="42" height="7" rx="2" fill="var(--mor)" />
            <rect x="4" y="10" width="20" height="8" rx="1.5" fill="var(--haldi)" stroke="var(--ink)" strokeWidth="1" />
            <rect x="27" y="10" width="11" height="18" rx="1.5" fill="#FFFFFF" stroke="var(--ink)" strokeWidth="1" />
            <rect x="4" y="21" width="20" height="7" rx="1.5" fill="var(--cream-2)" />
          </svg>
        </motion.button>

        {/* Thumbnail 2: Branding */}
        <motion.button
          type="button"
          tabIndex={-1}
          onMouseEnter={() => setActiveTile(1)}
          onMouseLeave={() => setActiveTile(null)}
          onClick={() => setActiveTile((v) => (v === 1 ? null : 1))}
          whileHover={shouldReduce ? undefined : { y: -3 }}
          className="rounded border-[1.5px] border-ink bg-white p-1 shadow-[2px_2px_0px_#231F20] transition-shadow hover:shadow-[3px_3px_0px_#231F20]"
        >
          <svg viewBox="0 0 42 32" fill="none" className="w-full h-auto">
            <rect width="42" height="32" rx="2" fill="var(--ink)" />
            <rect x="5" y="5" width="16" height="22" rx="2" fill="var(--haldi)" />
            <text x="13" y="20" textAnchor="middle" fill="var(--ink)" style={{ fontFamily: "Anton, sans-serif", fontSize: "12px" }}>
              Aa
            </text>
            <rect x="25" y="6" width="12" height="5" rx="1" fill="var(--kesari)" />
            <rect x="25" y="14" width="12" height="5" rx="1" fill="var(--mor)" />
            <rect x="25" y="22" width="12" height="5" rx="1" fill="var(--neem)" />
          </svg>
        </motion.button>

        {/* Thumbnail 3: Mobile App UI */}
        <motion.button
          type="button"
          tabIndex={-1}
          onMouseEnter={() => setActiveTile(2)}
          onMouseLeave={() => setActiveTile(null)}
          onClick={() => setActiveTile((v) => (v === 2 ? null : 2))}
          whileHover={shouldReduce ? undefined : { y: -3 }}
          className="rounded border-[1.5px] border-ink bg-white p-1 shadow-[2px_2px_0px_#231F20] transition-shadow hover:shadow-[3px_3px_0px_#231F20]"
        >
          <svg viewBox="0 0 42 32" fill="none" className="w-full h-auto">
            <rect width="42" height="32" rx="2" fill="var(--tint-confirmed)" />
            <rect x="12" y="3" width="18" height="26" rx="3" fill="#FFFFFF" stroke="var(--ink)" strokeWidth="1.4" />
            <rect x="15" y="7" width="12" height="6" rx="1" fill="var(--neem)" />
            <rect x="15" y="16" width="12" height="3" rx="1" fill="var(--ink)" opacity="0.4" />
            <rect x="15" y="21" width="8" height="3" rx="1" fill="var(--ink)" opacity="0.25" />
          </svg>
        </motion.button>
      </div>
    </div>
  );
};

/** G. BriefReady Coffee Mug with subtle steam on hover */
export const CoffeeMugSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      aria-hidden="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={shouldReduce ? undefined : { rotate: 5 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("select-none cursor-default", className)}
    >
      <svg viewBox="0 0 92 92" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        {/* Steam curls */}
        <path
          d="M32 24C29 19 35 14 32 9"
          stroke="var(--ink)"
          strokeWidth="2"
          strokeLinecap="round"
          style={{
            opacity: hovered ? 0.85 : 0.35,
            transform: hovered && !shouldReduce ? "translateY(-3px)" : "translateY(0px)",
            transition: "all 280ms ease-out",
          }}
        />
        <path
          d="M46 22C43 17 49 12 46 7"
          stroke="var(--kesari)"
          strokeWidth="2"
          strokeLinecap="round"
          style={{
            opacity: hovered ? 0.95 : 0.45,
            transform: hovered && !shouldReduce ? "translateY(-4px)" : "translateY(0px)",
            transition: "all 320ms ease-out",
          }}
        />
        {/* Mug handle */}
        <path
          d="M64 42H74C78.4183 42 82 45.5817 82 50V58C82 62.4183 78.4183 66 74 66H64"
          stroke="var(--ink)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M64 42H74C78.4183 42 82 45.5817 82 50V58C82 62.4183 78.4183 66 74 66H64"
          stroke="var(--cream)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Mug body */}
        <rect
          x="16"
          y="30"
          width="48"
          height="50"
          rx="8"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Haldi band */}
        <rect x="16" y="44" width="48" height="22" fill="var(--haldi)" stroke="var(--ink)" strokeWidth="2" />
        <text
          x="40"
          y="59"
          textAnchor="middle"
          fill="var(--ink)"
          style={{ fontFamily: "Anton, Impact, sans-serif", fontSize: "12px", letterSpacing: "0.06em" }}
        >
          BR
        </text>
      </svg>
    </motion.div>
  );
};

/** H1. Mechanical Pencil */
export const MechanicalPencilSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      whileHover={shouldReduce ? undefined : { rotate: 8, y: -2 }}
      transition={{ duration: 0.2 }}
      className={cn("select-none", className)}
    >
      <svg viewBox="0 0 132 28" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        <rect x="18" y="8" width="88" height="12" rx="2" fill="var(--haldi)" stroke="var(--ink)" strokeWidth="2" />
        <rect x="6" y="8" width="12" height="12" rx="2" fill="var(--kesari)" stroke="var(--ink)" strokeWidth="2" />
        <path d="M106 8L124 14L106 20V8Z" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M118 12L126 14L118 16V12Z" fill="var(--ink)" />
        <line x1="88" y1="8" x2="88" y2="20" stroke="var(--ink)" strokeWidth="2" />
      </svg>
    </motion.div>
  );
};

/** H2. Studio Scale Ruler */
export const SmallRulerSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      whileHover={shouldReduce ? undefined : { rotate: -4, y: -2 }}
      transition={{ duration: 0.2 }}
      className={cn("select-none", className)}
    >
      <svg viewBox="0 0 136 30" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        <rect x="4" y="4" width="128" height="22" rx="3" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="2" />
        {[16, 28, 40, 52, 64, 76, 88, 100, 112, 124].map((x, idx) => (
          <line
            key={x}
            x1={x}
            y1="4"
            x2={x}
            y2={idx % 2 === 0 ? "14" : "10"}
            stroke="var(--ink)"
            strokeWidth="1.6"
          />
        ))}
      </svg>
    </motion.div>
  );
};

/** H3. Chisel Marker */
export const StudioMarkerSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      whileHover={shouldReduce ? undefined : { rotate: 7, y: -2 }}
      transition={{ duration: 0.2 }}
      className={cn("select-none", className)}
    >
      <svg viewBox="0 0 118 32" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        <rect x="8" y="7" width="76" height="18" rx="4" fill="#FFFFFF" stroke="var(--ink)" strokeWidth="2" />
        <rect x="20" y="7" width="44" height="18" fill="var(--mor)" stroke="var(--ink)" strokeWidth="2" />
        <path d="M84 9H100L110 14V18L100 23H84V9Z" fill="var(--ink)" />
      </svg>
    </motion.div>
  );
};
