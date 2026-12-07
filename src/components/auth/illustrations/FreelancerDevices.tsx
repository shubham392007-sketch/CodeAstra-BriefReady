import React, { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** A. Freelancer Laptop showing active project workspace */
export const FreelancerLaptopSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      aria-hidden="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={shouldReduce ? undefined : { y: -4, rotate: -1.5 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("select-none cursor-default", className)}
    >
      <svg viewBox="0 0 200 132" fill="none" className="w-full h-auto drop-shadow-[3px_3px_0px_#231F20]">
        {/* Screen lid */}
        <rect
          x="20"
          y="8"
          width="160"
          height="96"
          rx="8"
          fill="var(--ink)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        {/* Illuminated workspace screen */}
        <rect
          x="27"
          y="15"
          width="146"
          height="82"
          rx="4"
          fill={hovered ? "#FFFDF2" : "var(--cream)"}
        />
        {/* Top bar */}
        <rect x="27" y="15" width="146" height="16" rx="4" fill="var(--haldi)" />
        <line x1="27" y1="31" x2="173" y2="31" stroke="var(--ink)" strokeWidth="1.5" />
        <text
          x="35"
          y="26"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "7px", fontWeight: 700 }}
        >
          WORKSPACE · ACTIVE
        </text>
        {/* Project card inside screen */}
        <rect
          x="34"
          y="37"
          width="66"
          height="52"
          rx="4"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="1.5"
        />
        <text
          x="39"
          y="47"
          fill="var(--ink)"
          style={{ fontFamily: "sans-serif", fontSize: "6.5px", fontWeight: 700 }}
        >
          STUDIO REBRAND
        </text>
        {/* Task lines + milestone check */}
        <rect x="39" y="53" width="42" height="4" rx="2" fill="var(--taupe)" />
        <rect x="39" y="61" width="52" height="4" rx="2" fill="var(--taupe)" />
        <rect
          x="39"
          y="71"
          width="48"
          height="11"
          rx="3"
          fill="var(--tint-confirmed)"
          stroke="var(--ink)"
          strokeWidth="1.2"
        />
        <path
          d="M44 76.5L47 79.5L52 74"
          stroke="var(--ink)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="56"
          y="79"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "6px", fontWeight: 700 }}
        >
          SCOPE OK
        </text>
        {/* Right progress column */}
        <rect
          x="106"
          y="37"
          width="60"
          height="52"
          rx="4"
          fill="var(--cream-2)"
          stroke="var(--ink)"
          strokeWidth="1.5"
        />
        <text
          x="112"
          y="48"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "6px", fontWeight: 700 }}
        >
          PROGRESS
        </text>
        <rect
          x="112"
          y="54"
          width="48"
          height="8"
          rx="4"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="1.2"
        />
        <rect
          x="113"
          y="55"
          width={hovered ? "42" : "31"}
          height="6"
          rx="3"
          fill="var(--neem)"
          style={{ transition: "width 300ms ease-out" }}
        />
        <rect x="112" y="69" width="38" height="4" rx="2" fill="var(--ink)" opacity="0.25" />
        <rect x="112" y="77" width="28" height="4" rx="2" fill="var(--ink)" opacity="0.25" />

        {/* Laptop base */}
        <path
          d="M6 106H194L184 122H16L6 106Z"
          fill="var(--cream-2)"
          stroke="var(--ink)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="82" y="109" width="36" height="4" rx="2" fill="var(--ink)" />
      </svg>
    </motion.div>
  );
};

/** B. Client Communication Smartphone */
export const ClientSmartphoneSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      aria-hidden="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={shouldReduce ? undefined : { y: -4, rotate: 2.5 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("select-none cursor-default", className)}
    >
      <svg viewBox="0 0 118 176" fill="none" className="w-full h-auto drop-shadow-[3px_3px_0px_#231F20]">
        {/* Phone body */}
        <rect
          x="10"
          y="10"
          width="92"
          height="156"
          rx="14"
          fill="var(--ink)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        <rect
          x="16"
          y="18"
          width="80"
          height="140"
          rx="9"
          fill="var(--cream)"
        />
        {/* Header bar */}
        <rect x="16" y="18" width="80" height="22" rx="8" fill="var(--mor)" />
        <line x1="16" y1="40" x2="96" y2="40" stroke="var(--ink)" strokeWidth="1.5" />
        <text
          x="24"
          y="32"
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "7.5px", fontWeight: 700 }}
        >
          CLIENT CHAT
        </text>
        {/* Incoming message bubble */}
        <rect
          x="22"
          y="48"
          width="60"
          height="28"
          rx="6"
          fill="#FFFFFF"
          stroke="var(--ink)"
          strokeWidth="1.5"
        />
        <rect x="28" y="55" width="44" height="4" rx="2" fill="var(--ink)" opacity="0.7" />
        <rect x="28" y="63" width="32" height="4" rx="2" fill="var(--ink)" opacity="0.4" />
        {/* Sent reply bubble */}
        <rect
          x="32"
          y="83"
          width="58"
          height="26"
          rx="6"
          fill="var(--haldi)"
          stroke="var(--ink)"
          strokeWidth="1.5"
        />
        <rect x="38" y="90" width="40" height="4" rx="2" fill="var(--ink)" opacity="0.8" />
        {/* Sent double check */}
        <path
          d="M72 101L75 104L80 98"
          stroke="var(--ink)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Animated reply bubble on hover */}
        <rect
          x="22"
          y={hovered ? "116" : "119"}
          width="56"
          height="22"
          rx="6"
          fill="var(--tint-confirmed)"
          stroke="var(--ink)"
          strokeWidth="1.5"
          style={{
            opacity: hovered ? 1 : 0.72,
            transition: "all 220ms ease-out",
          }}
        />
        <text
          x="29"
          y={hovered ? "130" : "133"}
          fill="var(--ink)"
          style={{ fontFamily: "monospace", fontSize: "6.5px", fontWeight: 700 }}
        >
          APPROVED!
        </text>
        {/* Notification badge */}
        <rect
          x="84"
          y="4"
          width="24"
          height="20"
          rx="6"
          fill="var(--kesari)"
          stroke="var(--ink)"
          strokeWidth="2"
          style={{
            transform: hovered && !shouldReduce ? "scale(1.1)" : "scale(1)",
            transformOrigin: "96px 14px",
            transition: "transform 200ms ease-out",
          }}
        />
        <text
          x="96"
          y="17"
          textAnchor="middle"
          fill="#FFFFFF"
          style={{ fontFamily: "monospace", fontSize: "9px", fontWeight: 700 }}
        >
          +1
        </text>
      </svg>
    </motion.div>
  );
};

/** C. Freelancer Studio Headphones */
export const FreelancerHeadphonesSvg: React.FC<{ className?: string }> = ({
  className,
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  return (
    <motion.div
      aria-hidden="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      whileHover={shouldReduce ? undefined : { rotate: -6, y: -2 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn("select-none cursor-default", className)}
    >
      <svg viewBox="0 0 116 106" fill="none" className="w-full h-auto drop-shadow-[2px_2px_0px_#231F20]">
        {/* Headband */}
        <path
          d="M22 62V48C22 25.9086 38.1177 10 58 10C77.8823 10 94 25.9086 94 48V62"
          stroke="var(--ink)"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M22 62V48C22 25.9086 38.1177 10 58 10C77.8823 10 94 25.9086 94 48V62"
          stroke="var(--cream-2)"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* Left ear cup */}
        <rect
          x="12"
          y="54"
          width="18"
          height="36"
          rx="7"
          fill="var(--haldi)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        <rect
          x="26"
          y="58"
          width="7"
          height="28"
          rx="3"
          fill="var(--ink)"
        />
        {/* Right ear cup */}
        <rect
          x="86"
          y="54"
          width="18"
          height="36"
          rx="7"
          fill="var(--haldi)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
        <rect
          x="83"
          y="58"
          width="7"
          height="28"
          rx="3"
          fill="var(--ink)"
        />
        {/* Subtle sound-wave arcs on hover (visual only) */}
        <path
          d="M46 46C51 40 65 40 70 46"
          stroke="var(--kesari)"
          strokeWidth="2"
          strokeLinecap="round"
          style={{
            opacity: hovered ? 1 : 0.25,
            transition: "opacity 200ms ease-out",
          }}
        />
        <path
          d="M51 54C54.5 50 61.5 50 65 54"
          stroke="var(--ink)"
          strokeWidth="2"
          strokeLinecap="round"
          style={{
            opacity: hovered ? 1 : 0.35,
            transition: "opacity 200ms ease-out",
          }}
        />
      </svg>
    </motion.div>
  );
};
