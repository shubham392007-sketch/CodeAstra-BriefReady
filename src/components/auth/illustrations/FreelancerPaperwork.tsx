import React, { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** D. Deadline Calendar with highlighted project milestone */
export const DeadlineCalendarSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      aria-hidden="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={shouldReduce ? undefined : { y: -3, rotate: 2 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("select-none cursor-default", className)}
    >
      <svg viewBox="0 0 132 122" fill="none" className="w-full h-auto drop-shadow-[3px_3px_0px_#231F20]">
        {/* Calendar page */}
        <rect
          x="8"
          y="16"
          width="116"
          height="98"
          rx="8"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Header strip */}
        <path
          d="M8 24C8 19.5817 11.5817 16 16 16H116C120.418 16 124 19.5817 124 24V40H8V24Z"
          fill="var(--haldi)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Binding rings */}
        <rect x="30" y="7" width="8" height="16" rx="4" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="2" />
        <rect x="62" y="7" width="8" height="16" rx="4" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="2" />
        <rect x="94" y="7" width="8" height="16" rx="4" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="2" />

        <text
          x="66"
          y="32"
          textAnchor="middle"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "8.5px", fontWeight: 700 }}
        >
          DEADLINE · SPRINT
        </text>

        {/* Calendar grid cells */}
        {[0, 1, 2, 3].map((col) =>
          [0, 1, 2].map((row) => {
            const x = 18 + col * 25;
            const y = 49 + row * 19;
            const isTarget = col === 2 && row === 1;
            return (
              <g key={`${col}-${row}`}>
                <rect
                  x={x}
                  y={y}
                  width="19"
                  height="14"
                  rx="3"
                  fill={isTarget ? (hovered ? "var(--neem)" : "var(--tint-unclear)") : "var(--cream)"}
                  stroke="var(--ink)"
                  strokeWidth={isTarget ? "1.8" : "1"}
                />
                {isTarget && hovered && (
                  <path
                    d={`M${x + 5} ${y + 7}L${x + 8.5} ${y + 10.5}L${x + 14.5} ${y + 4}`}
                    stroke="var(--ink)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })
        )}

        {/* Handwritten marker annotation */}
        <text
          x="18"
          y="107"
          fill="var(--kesari)"
          style={{ fontFamily: "monospace", fontSize: "7px", fontWeight: 700 }}
        >
          HANDOFF READY
        </text>
      </svg>
    </motion.div>
  );
};

/** E. Freelancer Invoice & Payment Illustration (fictional decorative values only) */
export const FreelancerInvoiceSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [stamped, setStamped] = useState(false);

  return (
    <motion.button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onMouseEnter={() => setStamped(true)}
      onMouseLeave={() => setStamped(false)}
      onClick={() => setStamped((s) => !s)}
      whileHover={shouldReduce ? undefined : { y: -3, rotate: -1 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("block text-left select-none cursor-default", className)}
    >
      <svg viewBox="0 0 138 148" fill="none" className="w-full h-auto drop-shadow-[3px_3px_0px_#231F20]">
        <rect
          x="6"
          y="6"
          width="126"
          height="136"
          rx="8"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Header */}
        <rect x="14" y="14" width="52" height="14" rx="4" fill="var(--cream-2)" stroke="var(--ink)" strokeWidth="1.5" />
        <text
          x="20"
          y="24"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "7.5px", fontWeight: 700 }}
        >
          INV-042
        </text>
        <text
          x="122"
          y="24"
          textAnchor="end"
          fill="var(--ink)"
          opacity="0.6"
          style={{ fontFamily: "monospace", fontSize: "7px", fontWeight: 700 }}
        >
          SAMPLE
        </text>

        {/* Itemized rows */}
        <line x1="14" y1="38" x2="124" y2="38" stroke="var(--ink)" strokeWidth="1.5" />
        <rect x="14" y="46" width="66" height="5" rx="2.5" fill="var(--ink)" opacity="0.7" />
        <rect x="96" y="46" width="26" height="5" rx="2.5" fill="var(--taupe)" />
        <rect x="14" y="59" width="54" height="5" rx="2.5" fill="var(--ink)" opacity="0.5" />
        <rect x="96" y="59" width="26" height="5" rx="2.5" fill="var(--taupe)" />
        <rect x="14" y="72" width="60" height="5" rx="2.5" fill="var(--ink)" opacity="0.5" />
        <rect x="96" y="72" width="26" height="5" rx="2.5" fill="var(--taupe)" />

        {/* Total highlight */}
        <rect
          x="14"
          y="88"
          width="110"
          height="22"
          rx="5"
          fill={stamped ? "var(--haldi)" : "var(--cream)"}
          stroke="var(--ink)"
          strokeWidth="1.5"
          style={{ transition: "fill 220ms ease-out" }}
        />
        <text
          x="22"
          y="102"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "7.5px", fontWeight: 700 }}
        >
          TOTAL
        </text>
        <text
          x="116"
          y="102"
          textAnchor="end"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "8.5px", fontWeight: 700 }}
        >
          $2,400
        </text>

        {/* Animated PAID Stamp */}
        <g
          style={{
            transform: stamped && !shouldReduce ? "rotate(-8deg) scale(1.06)" : "rotate(-4deg) scale(0.96)",
            transformOrigin: "69px 124px",
            transition: "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}
        >
          <rect
            x="40"
            y="114"
            width="58"
            height="20"
            rx="4"
            fill="var(--tint-confirmed)"
            stroke="var(--ink)"
            strokeWidth="2"
            strokeDasharray="4 2"
          />
          <text
            x="69"
            y="128"
            textAnchor="middle"
            fill="var(--ink)"
            style={{ fontFamily: "Anton, Impact, sans-serif", fontSize: "12px", letterSpacing: "0.08em" }}
          >
            PAID
          </text>
        </g>
      </svg>
    </motion.button>
  );
};

/** I. Project Folder with labelled project tabs */
export const ProjectFolderSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [open, setOpen] = useState(false);

  return (
    <motion.button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={() => setOpen((v) => !v)}
      whileHover={shouldReduce ? undefined : { y: -3 }}
      transition={{ duration: 0.22 }}
      className={cn("block text-left select-none cursor-default", className)}
    >
      <svg viewBox="0 0 144 106" fill="none" className="w-full h-auto drop-shadow-[3px_3px_0px_#231F20]">
        {/* Back folder body */}
        <path
          d="M10 24C10 19.5817 13.5817 16 18 16H48L56 24H126C130.418 24 134 27.5817 134 32V92C134 96.4183 130.418 100 126 100H18C13.5817 100 10 96.4183 10 92V24Z"
          fill="var(--cream-2)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Inner labelled project tabs */}
        <g
          style={{
            transform: open && !shouldReduce ? "translateY(-5px)" : "translateY(0px)",
            transition: "transform 220ms ease-out",
          }}
        >
          <rect x="20" y="28" width="38" height="18" rx="4" fill="var(--mor)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x="39" y="39" textAnchor="middle" fill="var(--ink)" style={{ fontFamily: "monospace", fontSize: "6px", fontWeight: 700 }}>
            WEBSITE
          </text>
          <rect x="61" y="26" width="38" height="18" rx="4" fill="var(--haldi)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x="80" y="37" textAnchor="middle" fill="var(--ink)" style={{ fontFamily: "monospace", fontSize: "6px", fontWeight: 700 }}>
            CLIENT A
          </text>
          <rect x="96" y="30" width="32" height="18" rx="4" fill="var(--tint-confirmed)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x="112" y="41" textAnchor="middle" fill="var(--ink)" style={{ fontFamily: "monospace", fontSize: "5.5px", fontWeight: 700 }}>
            PROPOSAL
          </text>
        </g>
        {/* Front folder flap */}
        <rect
          x="10"
          y={open ? "44" : "40"}
          width="124"
          height="60"
          rx="7"
          fill="var(--haldi)"
          stroke="var(--ink)"
          strokeWidth="2"
          style={{ transition: "y 220ms ease-out" }}
        />
        <text
          x="22"
          y={open ? "76" : "72"}
          fill="var(--ink)"
          style={{ fontFamily: "Anton, Impact, sans-serif", fontSize: "13px", letterSpacing: "0.04em" }}
        >
          PROJECT FILES
        </text>
      </svg>
    </motion.button>
  );
};

/** J. Task Completion Stamp (READY FOR REVIEW) */
export const ReviewStampSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [stamped, setStamped] = useState(false);

  const triggerStamp = () => {
    setStamped(true);
    window.setTimeout(() => setStamped(false), 380);
  };

  return (
    <motion.button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onMouseEnter={triggerStamp}
      onClick={triggerStamp}
      animate={
        stamped && !shouldReduce
          ? { y: [0, 4, 0], scale: [1, 0.94, 1.03, 1] }
          : { y: 0, scale: 1 }
      }
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className={cn("block select-none cursor-default", className)}
    >
      <svg viewBox="0 0 132 72" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        {/* Wooden handle */}
        <path
          d="M54 10C54 6.68629 56.6863 4 60 4H72C75.3137 4 78 6.68629 78 10V20C78 22.5 74 25 74 29H58C58 25 54 22.5 54 20V10Z"
          fill="var(--kesari)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Stamp base */}
        <rect
          x="12"
          y="29"
          width="108"
          height="36"
          rx="6"
          fill="var(--tint-confirmed)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        <rect
          x="17"
          y="34"
          width="98"
          height="26"
          rx="3"
          stroke="var(--ink)"
          strokeWidth="1.4"
          strokeDasharray="4 2"
        />
        <text
          x="66"
          y="51"
          textAnchor="middle"
          fill="var(--ink)"
          style={{ fontFamily: "Anton, Impact, sans-serif", fontSize: "11px", letterSpacing: "0.06em" }}
        >
          READY FOR REVIEW
        </text>
      </svg>
    </motion.button>
  );
};
