import React from "react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import {
  EASE_OUT,
  MaskedLineReveal,
} from "@/components/brand/MotionPrimitives";

interface PageHeroProps {
  sticker: string;
  stickerColor?: "mor" | "haldi" | "rani" | "neem" | "kesari" | "cream";
  titleLines: string[];
  subtitle: string;
  badge?: string;
  actions?: React.ReactNode;
  visual?: React.ReactNode;
}

export const PageHero: React.FC<PageHeroProps> = ({
  sticker,
  stickerColor = "mor",
  titleLines,
  subtitle,
  badge,
  actions,
  visual,
}) => {
  return (
    <section className="relative overflow-hidden border-b-[1.5px] border-ink/15 pt-10 pb-14 sm:pt-14 sm:pb-20">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className={visual ? "lg:col-span-7" : "lg:col-span-10"}>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Sticker color={stickerColor} rotate={-3}>
                {sticker}
              </Sticker>
              {badge && (
                <span className="rounded-md border-[1.5px] border-ink bg-cream-2 px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-ink">
                  {badge}
                </span>
              )}
            </div>

            <h1 className="font-display-tight text-[clamp(44px,6.4vw,88px)] leading-[0.95] text-ink">
              {titleLines.map((line, i) => (
                <MaskedLineReveal key={line} delay={i * 0.08}>
                  {line}
                </MaskedLineReveal>
              ))}
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.25, ease: EASE_OUT }}
              className="mt-5 max-w-[640px] font-body text-[17px] sm:text-[19px] font-semibold leading-relaxed text-ink/85"
            >
              {subtitle}
            </motion.p>

            {actions && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.35, ease: EASE_OUT }}
                className="mt-7 flex flex-wrap items-center gap-4"
              >
                {actions}
              </motion.div>
            )}
          </div>

          {visual && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.55, delay: 0.2, ease: EASE_OUT }}
              className="lg:col-span-5"
            >
              {visual}
            </motion.div>
          )}
        </div>
      </div>
    </section>
  );
};
