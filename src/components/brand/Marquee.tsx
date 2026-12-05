import React, { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  AutoRickshaw,
  DiyaLamp,
  LotusMark,
  PatangKite,
} from "./BrandIllustrations";

const BAND_1_ITEMS = [
  "NO REQUIREMENT WITHOUT EVIDENCE",
  "EVERY CLAIM TRACED TO ITS SOURCE",
  "FOUR STATES. ZERO GUESSWORK",
];

const BAND_2_ITEMS = [
  "WHATSAPP CHATS → CLEAR BRIEFS",
  "FIND WHAT'S MISSING",
  "SPOT CONFLICTING INSTRUCTIONS",
  "ASK BETTER QUESTIONS",
];

export const MarqueeRibbons: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  const shouldReduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const band1Y = useTransform(scrollYProgress, [0, 1], [shouldReduce ? 0 : 10, shouldReduce ? 0 : -10]);
  const band2Y = useTransform(scrollYProgress, [0, 1], [shouldReduce ? 0 : -8, shouldReduce ? 0 : 8]);

  return (
    <section
      ref={ref}
      aria-label="BriefReady principles marquee"
      className="relative z-20 -my-2 overflow-hidden py-10 sm:py-14"
    >
      {/* Band 1: Neem Green tilted -2.4deg */}
      <motion.div
        style={{ y: band1Y, rotate: -2.4 }}
        className="marquee-group relative -ml-[5vw] w-[110vw] border-y-2 border-ink bg-neem py-3 shadow-btn"
      >
        <div className="marquee-track flex w-max items-center whitespace-nowrap animate-marq">
          {[...Array(4)].map((_, repeatIdx) => (
            <div
              key={repeatIdx}
              aria-hidden={repeatIdx > 0}
              className="flex items-center"
            >
              {BAND_1_ITEMS.map((item, idx) => (
                <React.Fragment key={`${repeatIdx}-${idx}`}>
                  <span className="px-6 font-display text-lg sm:text-xl md:text-2xl uppercase tracking-[0.02em] text-ink">
                    {item}
                  </span>
                  {idx % 2 === 0 ? (
                    <LotusMark className="h-7 w-7 shrink-0" />
                  ) : (
                    <DiyaLamp className="h-7 w-7 shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          ))}
        </div>
      </motion.div>

      {/* Band 2: Mor Blue tilted +1.5deg, opposite scroll */}
      <motion.div
        style={{ y: band2Y, rotate: 1.5 }}
        className="marquee-group relative -ml-[5vw] mt-1 w-[110vw] border-y-2 border-ink bg-mor py-3 shadow-btn"
      >
        <div
          className="marquee-track flex w-max items-center whitespace-nowrap animate-marq"
          style={{ animationDirection: "reverse", animationDuration: "46s" }}
        >
          {[...Array(4)].map((_, repeatIdx) => (
            <div
              key={repeatIdx}
              aria-hidden={repeatIdx > 0}
              className="flex items-center"
            >
              {BAND_2_ITEMS.map((item, idx) => (
                <React.Fragment key={`${repeatIdx}-${idx}`}>
                  <span className="px-6 font-display text-lg sm:text-xl md:text-2xl uppercase tracking-[0.02em] text-ink">
                    {item}
                  </span>
                  {idx % 2 === 0 ? (
                    <AutoRickshaw className="h-8 w-12 shrink-0" />
                  ) : (
                    <PatangKite className="h-7 w-7 shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          ))}
        </div>
      </motion.div>
    </section>
  );
};
