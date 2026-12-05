import React from "react";
import { MotionValue, motion, useReducedMotion } from "framer-motion";
import { CURSOR_SIZES, CursorAssetConfig } from "./cursorConfig";
import { CursorTransition } from "./CursorTransition";

interface CustomCursorProps {
  x: MotionValue<number>;
  y: MotionValue<number>;
  velocityRotate: MotionValue<number>;
  asset: CursorAssetConfig;
  size: number;
  visible: boolean;
  isHovering: boolean;
  isPressed: boolean;
}

export const CustomCursor: React.FC<CustomCursorProps> = ({
  x,
  y,
  velocityRotate,
  asset,
  size,
  visible,
  isHovering,
  isPressed,
}) => {
  const shouldReduce = useReducedMotion();

  const targetScale = isPressed
    ? CURSOR_SIZES.clickScale
    : isHovering
    ? CURSOR_SIZES.hoverScale
    : 1;

  return (
    <motion.div
      aria-hidden="true"
      style={{
        x,
        y,
        rotate: shouldReduce ? 0 : velocityRotate,
      }}
      animate={{
        opacity: visible ? 1 : 0,
        scale: targetScale,
      }}
      transition={{
        opacity: { duration: 0.15 },
        scale: { type: "spring", stiffness: 420, damping: 26 },
      }}
      className="fixed top-0 left-0 z-[9999] pointer-events-none will-change-transform"
    >
      {/* Subtle restrained bobbing */}
      <motion.div
        animate={
          shouldReduce
            ? undefined
            : {
                y: [0, -2.5, 0],
              }
        }
        transition={
          shouldReduce
            ? undefined
            : {
                duration: 2.8,
                repeat: Infinity,
                ease: "easeInOut",
              }
        }
        style={{
          filter: isHovering
            ? "drop-shadow(0 8px 12px rgba(35,31,32,0.22))"
            : "drop-shadow(0 4px 8px rgba(35,31,32,0.16))",
        }}
        className="relative"
      >
        <CursorTransition asset={asset} size={size} />
      </motion.div>
    </motion.div>
  );
};
