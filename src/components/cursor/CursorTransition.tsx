import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CursorAssetConfig } from "./cursorConfig";
import { CursorAsset } from "./CursorAsset";

interface CursorTransitionProps {
  asset: CursorAssetConfig;
  size: number;
}

export const CursorTransition: React.FC<CursorTransitionProps> = ({
  asset,
  size,
}) => {
  const shouldReduce = useReducedMotion();

  return (
    <AnimatePresence mode="sync" initial={false}>
      <motion.div
        key={asset.key}
        initial={
          shouldReduce
            ? { opacity: 0 }
            : { opacity: 0, scale: 0.75, rotate: -10 }
        }
        animate={
          shouldReduce
            ? { opacity: 1 }
            : {
                opacity: 1,
                scale: 1,
                rotate: 0,
                transition: {
                  duration: 0.28,
                  ease: [0.22, 1, 0.36, 1],
                },
              }
        }
        exit={
          shouldReduce
            ? { opacity: 0 }
            : {
                opacity: 0,
                scale: 0.72,
                rotate: 8,
                transition: {
                  duration: 0.18,
                  ease: [0.4, 0, 1, 1],
                },
              }
        }
        className="absolute top-0 left-0 pointer-events-none"
      >
        <CursorAsset asset={asset} size={size} />
      </motion.div>
    </AnimatePresence>
  );
};
