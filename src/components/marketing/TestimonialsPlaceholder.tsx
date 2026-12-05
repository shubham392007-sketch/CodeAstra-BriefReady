import React from "react";
import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  BriefMascot,
  MagnifyingGlass,
} from "@/components/brand/BrandIllustrations";
import {
  SpiralNotebook,
  WoodenPencil,
} from "@/components/brand/FreelancerObjects";
import {
  ColourWipeHighlight,
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

export const TestimonialsPlaceholder: React.FC = () => {
  return (
    <section className="px-3 sm:px-6 lg:px-10 py-6">
      <div className="relative mx-auto max-w-[1440px] overflow-hidden rounded-[40px] sm:rounded-section border-2 border-ink bg-cream-2 px-6 py-14 text-center sm:px-12 sm:py-20">
        <FloatingObject
          depth="midground"
          floatDuration={6.2}
          floatY={6}
          baseRotate={-10}
          mouseStrength={8}
          className="pointer-events-none absolute top-10 left-10 hidden md:block"
        >
          <SpiralNotebook className="h-20 w-18" />
        </FloatingObject>
        <FloatingObject
          depth="midground"
          floatDuration={5.6}
          floatY={6}
          baseRotate={16}
          mouseStrength={8}
          className="pointer-events-none absolute bottom-10 right-10 hidden md:block"
        >
          <WoodenPencil className="h-7 w-24" />
        </FloatingObject>

        <div className="relative mx-auto max-w-[780px]">
          <div className="mb-5 flex flex-wrap items-center justify-center gap-3">
            <Sticker color="rani" rotate={-3}>
              HUMAN APPROVED
            </Sticker>
            <Sticker color="mor" rotate={2}>
              BE OUR FIRST SUCCESS STORY.
            </Sticker>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="my-5 flex items-center justify-center gap-4"
          >
            <BriefMascot className="h-28 w-28" />
            <MagnifyingGlass className="hidden h-20 w-20 sm:block" />
          </motion.div>

          <h2 className="font-display-tight text-[clamp(36px,5vw,68px)] leading-[1.02] text-ink">
            <MaskedLineReveal>AI CAN SUMMARISE.</MaskedLineReveal>
            <MaskedLineReveal delay={0.12}>
              IT{" "}
              <ColourWipeHighlight colorClass="bg-haldi" delay={0.3}>
                SHOULDN&rsquo;T GUESS.
              </ColourWipeHighlight>
            </MaskedLineReveal>
          </h2>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.25, ease: EASE_OUT }}
            className="mx-auto mt-4 max-w-[580px] font-body text-[17px] font-semibold leading-relaxed text-ink/85"
          >
            BriefReady is being built for freelancers, independent developers,
            and agencies who want honest, evidence-backed project conversations
            before a single line of code is written.
          </motion.p>

          <div className="mt-7 flex justify-center">
            <a href="#pricing" className="group br-btn br-btn-haldi h-12 px-6">
              <span>JOIN EARLY ACCESS</span>
              <ArrowRight
                size={16}
                className="transition-transform duration-150 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
