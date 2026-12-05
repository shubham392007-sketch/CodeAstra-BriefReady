import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import { RotatingBadge } from "@/components/brand/RotatingBadge";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  CeramicCoffeeMug,
  ChecklistClipboard,
  Clapperboard,
  ClientSmartphone,
  PaintBrushPalette,
  RubberStampObj,
  StudioHeadphones,
} from "@/components/brand/FreelancerObjects";
import {
  ApprovedStamp,
  MarigoldGarland,
} from "@/components/brand/GeometricGraphics";
import {
  EASE_OUT,
  MaskedLineReveal,
  StampReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

export const ClosingCTA: React.FC = () => {
  return (
    <section className="relative overflow-hidden py-16 sm:py-24 lg:py-28">
      <div className="relative mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="relative rounded-xl border-2 border-ink bg-cream-2 px-6 py-14 sm:px-12 sm:py-20 shadow-card">
          <MarigoldGarland className="pointer-events-none absolute -top-3 left-8 hidden h-8 w-48 sm:block" />

          <div className="absolute -top-10 right-6 hidden sm:block">
            <RotatingBadge size={116} color="kesari" />
          </div>

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="mb-4 flex items-center gap-3">
                <Sticker color="neem" rotate={-3}>
                  READY FOR CLARITY
                </Sticker>
              </div>

              <h2 className="font-display-tight text-[clamp(44px,6.4vw,92px)] leading-[0.95] text-ink">
                <MaskedLineReveal>BEFORE YOU BUILD,</MaskedLineReveal>
                <MaskedLineReveal delay={0.1}>GET THE BRIEF RIGHT.</MaskedLineReveal>
              </h2>

              <motion.p
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.5, delay: 0.2, ease: EASE_OUT }}
                className="mt-4 max-w-[520px] font-body text-lg sm:text-xl font-semibold text-ink/85"
              >
                Start with the conversation. Finish with clarity.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.5, delay: 0.3, ease: EASE_OUT }}
                className="mt-8"
              >
                <Link
                  to="/app/dashboard"
                  className="group br-btn br-btn-haldi h-14 px-8 text-sm shadow-btn-lg"
                >
                  <span>START A BRIEF</span>
                  <ArrowRight
                    size={18}
                    strokeWidth={2.4}
                    className="transition-transform duration-150 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              </motion.div>
            </div>

            {/* Right Freelancer Workspace Finale Composition */}
            <div className="relative flex items-center justify-center lg:col-span-5">
              <FloatingObject
                depth="foreground"
                floatDuration={6.2}
                floatY={7}
                baseRotate={-8}
                mouseStrength={10}
                className="absolute -top-8 -left-2 hidden sm:block"
              >
                <StudioHeadphones className="h-20 w-20" />
              </FloatingObject>

              <StampReveal delay={0.35} className="absolute -top-6 right-4 z-30">
                <ApprovedStamp label="BRIEF READY" color="#22D36C" />
              </StampReveal>

              <div className="relative flex flex-wrap items-center justify-center gap-4 rounded-xl border-2 border-ink bg-haldi p-6 shadow-card rotate-1">
                <ChecklistClipboard className="h-24 w-20" />
                <CeramicCoffeeMug className="h-20 w-20" />
                <ClientSmartphone badgeCount="✓" title="Approved" preview="Let's build!" className="h-24 w-16" />
                <PaintBrushPalette className="hidden h-20 w-24 sm:block" />
                <Clapperboard className="hidden h-18 w-20 sm:block" />
                <RubberStampObj className="h-14 w-14" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
