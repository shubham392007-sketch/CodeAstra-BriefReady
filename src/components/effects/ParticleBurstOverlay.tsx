import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ParticleBurst } from "./particleBurstUtils";

interface ParticleBurstOverlayProps {
  bursts: ParticleBurst[];
  scrollOffsetY: number;
}

export const ParticleBurstOverlay: React.FC<ParticleBurstOverlayProps> = ({
  bursts,
  scrollOffsetY,
}) => {
  const shouldReduce = useReducedMotion();

  if (shouldReduce || bursts.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[9990] pointer-events-none overflow-hidden"
    >
      {bursts.map((burst) => {
        const totalSec = Math.max(0.75, burst.durationMs / 1000);
        return (
          <div
            key={burst.id}
            style={{
              left: burst.originX,
              top: burst.originY - scrollOffsetY,
              width: 0,
              height: 0,
            }}
            className="pointer-events-none absolute"
          >
            {burst.particles.map((p) => {
              const duration = totalSec * (1 - p.delayFrac);
              return (
                <motion.div
                  key={p.id}
                  initial={{
                    x: p.startX - p.size / 2,
                    y: p.startY - p.size / 2,
                    scale: 0.45,
                    opacity: 0.85,
                    rotate: p.initialRotate,
                  }}
                  animate={{
                    x: [
                      p.startX - p.size / 2,
                      p.startX + (p.midX - p.startX) * 0.38 - p.size / 2,
                      p.midX - p.size / 2,
                      p.endX - p.size / 2,
                    ],
                    y: [
                      p.startY - p.size / 2,
                      p.startY + (p.midY - p.startY) * 0.38 - p.size / 2,
                      p.midY - p.size / 2,
                      p.endY - p.size / 2,
                    ],
                    scale: [0.45, 1.12, 1, 0.7],
                    opacity: [0.85, 1, 0.95, 0],
                    rotate: [
                      p.initialRotate,
                      p.initialRotate + (p.endRotate - p.initialRotate) * 0.25,
                      p.initialRotate + (p.endRotate - p.initialRotate) * 0.75,
                      p.endRotate,
                    ],
                  }}
                  transition={{
                    duration,
                    delay: totalSec * p.delayFrac,
                    times: [0, 0.14, 0.72, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  style={{
                    width: p.size,
                    height: p.size,
                    maxWidth: "none",
                  }}
                  className="pointer-events-none absolute top-0 left-0 select-none will-change-transform"
                >
                  <img
                    src={p.asset.src}
                    alt=""
                    draggable={false}
                    style={{
                      width: "100%",
                      height: "100%",
                      maxWidth: "none",
                      objectFit: "contain",
                      filter: "drop-shadow(0 4px 8px rgba(35,31,32,0.24))",
                    }}
                    className="pointer-events-none block select-none"
                  />
                </motion.div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
