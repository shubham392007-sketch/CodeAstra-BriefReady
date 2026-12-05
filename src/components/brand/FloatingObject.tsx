import React, { useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { EASE_OUT, EASE_SPRING } from "./MotionPrimitives";

export type ObjectDepth = "foreground" | "midground" | "background";

interface FloatingObjectProps {
  children: React.ReactNode;
  depth?: ObjectDepth;
  floatDuration?: number;
  floatY?: number;
  floatX?: number;
  baseRotate?: number;
  mouseStrength?: number;
  tooltip?: string;
  interactiveTitle?: string;
  interactiveBody?: string;
  className?: string;
}

const DEPTH_CLASSES: Record<ObjectDepth, string> = {
  foreground: "z-20 drop-shadow-[4px_6px_0_rgba(35,31,32,0.95)]",
  midground: "z-10 drop-shadow-[3px_4px_0_rgba(35,31,32,0.75)]",
  background: "z-0 opacity-75 drop-shadow-[2px_2px_0_rgba(35,31,32,0.45)]",
};

export const FloatingObject: React.FC<FloatingObjectProps> = ({
  children,
  depth = "midground",
  floatDuration = 5.6,
  floatY = 7,
  floatX = 0,
  baseRotate = 0,
  mouseStrength = 8,
  tooltip,
  interactiveTitle,
  interactiveBody,
  className = "",
}) => {
  const shouldReduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [clickedOpen, setClickedOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const smoothX = useSpring(rawX, { stiffness: 180, damping: 20 });
  const smoothY = useSpring(rawY, { stiffness: 180, damping: 20 });

  const isClickable = Boolean(interactiveTitle && interactiveBody);

  // Only respond to mouse movement while hovering directly over this element
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (shouldReduce || mouseStrength === 0 || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    rawX.set(nx * mouseStrength);
    rawY.set(ny * mouseStrength);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
  };

  return (
    <motion.div
      ref={containerRef}
      style={{
        x: shouldReduce ? 0 : smoothX,
        y: shouldReduce ? 0 : smoothY,
        rotate: baseRotate,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`select-none pointer-events-auto ${DEPTH_CLASSES[depth]} ${className}`}
    >
      <motion.div
        animate={
          shouldReduce
            ? undefined
            : {
                y: [0, -floatY, 0],
                x: floatX ? [0, floatX, 0] : 0,
              }
        }
        transition={
          shouldReduce
            ? undefined
            : {
                duration: floatDuration,
                repeat: Infinity,
                ease: "easeInOut",
              }
        }
        whileHover={
          shouldReduce
            ? undefined
            : { scale: 1.07, rotate: baseRotate > 0 ? -3 : 3, y: -4 }
        }
        onClick={isClickable ? () => setClickedOpen((v) => !v) : undefined}
        className={`relative ${isClickable ? "cursor-pointer" : ""}`}
        role={isClickable ? "button" : undefined}
        tabIndex={isClickable ? 0 : undefined}
        aria-label={isClickable ? interactiveTitle : undefined}
        onKeyDown={
          isClickable
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setClickedOpen((v) => !v);
                }
              }
            : undefined
        }
      >
        {children}

        {/* Lightweight Hover Tooltip */}
        <AnimatePresence>
          {tooltip && hovered && !clickedOpen && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-md border border-ink bg-ink px-2.5 py-1 font-mono text-[10px] font-semibold text-cream shadow-sticker"
            >
              {tooltip}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Lightweight Click Popover */}
        <AnimatePresence>
          {isClickable && clickedOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_SPRING }}
              className="absolute left-1/2 top-full z-40 mt-2 w-56 -translate-x-1/2 rounded-lg border-2 border-ink bg-[#FBF8F2] p-3 text-left shadow-card"
            >
              <div className="mb-1 flex items-center justify-between gap-2 border-b border-ink/15 pb-1">
                <span className="font-ui text-[10px] font-bold uppercase tracking-wider text-kesari">
                  {interactiveTitle}
                </span>
                <span className="font-mono text-[9px] text-ink/50">SAMPLE</span>
              </div>
              <p className="font-mono text-[11px] leading-snug text-ink">
                {interactiveBody}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};
