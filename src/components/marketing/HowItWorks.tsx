import React from "react";
import { ArrowRight, Layers } from "lucide-react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import { MagnifyingGlass } from "@/components/brand/BrandIllustrations";
import {
  ChecklistClipboard,
  ClientSmartphone,
  RubberStampObj,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";
import { ApprovedStamp } from "@/components/brand/GeometricGraphics";
import {
  EASE_OUT,
  MaskedLineReveal,
  StampReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const STEPS = [
  {
    num: "01",
    title: "ADD YOUR SOURCES",
    desc: "Paste a client conversation or provide supported project documents.",
    bg: "bg-rani/70",
    rot: -1.5,
    visual: (
      <div className="flex items-center justify-between gap-2">
        <ClientSmartphone badgeCount="4" title="WhatsApp" preview="PDF + chat export" className="h-20 w-14 shrink-0" />
        <div className="flex flex-col gap-1">
          <span className="rounded border border-ink bg-[#FBF8F2] px-2 py-0.5 font-mono text-[10px] font-semibold">
            WhatsApp
          </span>
          <span className="rounded border border-ink bg-kesari px-2 py-0.5 font-mono text-[10px] font-semibold">
            PDF / Email
          </span>
        </div>
      </div>
    ),
  },
  {
    num: "02",
    title: "EXTRACT REQUIREMENTS",
    desc: "AI identifies project objectives, features, deliverables, constraints and other important details.",
    bg: "bg-mor/80",
    rot: 1.5,
    visual: (
      <div className="flex items-center justify-between gap-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5">
        <div className="space-y-1.5 flex-1">
          <div className="h-2.5 w-full rounded-sm bg-haldi border border-ink/40" />
          <div className="h-2 w-4/5 rounded-sm bg-taupe" />
          <div className="h-2 w-3/4 rounded-sm bg-neem/70" />
        </div>
        <MagnifyingGlass className="h-12 w-12 shrink-0" />
      </div>
    ),
  },
  {
    num: "03",
    title: "CLASSIFY WHAT'S KNOWN",
    desc: "Each requirement is classified into one of four states: Confirmed, Unclear, Missing, Conflicting.",
    bg: "bg-haldi",
    rot: -1.5,
    visual: (
      <div className="flex items-center justify-between gap-2">
        <ChecklistClipboard className="h-16 w-14 shrink-0" />
        <div className="grid grid-cols-1 gap-1 flex-1 font-ui text-[9.5px] font-bold uppercase">
          <span className="rounded-full border border-ink bg-neem px-2 py-0.5">Confirmed</span>
          <span className="rounded-full border border-ink bg-[#FBF8F2] px-2 py-0.5">Unclear</span>
          <span className="rounded-full border border-dashed border-ink bg-mor px-2 py-0.5">Missing</span>
        </div>
      </div>
    ),
  },
  {
    num: "04",
    title: "ASK THE RIGHT QUESTIONS",
    desc: "BriefReady identifies uncertainty and prepares relevant clarification questions.",
    bg: "bg-cream-2",
    rot: 1.5,
    visual: (
      <div className="flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2">
        <StickyNoteStack label="UPI?" color="#F2DF3F" className="h-14 w-14 shrink-0" />
        <p className="font-mono text-[10.5px] leading-tight text-ink">
          “Which payment methods are required?”
        </p>
      </div>
    ),
  },
  {
    num: "05",
    title: "BUILD YOUR BRIEF",
    desc: "Review, edit and organise the information into a structured project brief.",
    bg: "bg-neem/80",
    rot: -1.5,
    visual: (
      <div className="flex items-center justify-between gap-2 rounded-md border-[1.5px] border-ink bg-[#FFFFFF] p-2.5">
        <RubberStampObj className="h-12 w-12 shrink-0" />
        <StampReveal delay={0.45}>
          <ApprovedStamp label="READY" color="#F2DF3F" className="h-7 w-16 text-[11px]" />
        </StampReveal>
      </div>
    ),
  },
];

export const HowItWorks: React.FC = () => {
  return (
    <section id="how-it-works" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-12 text-center">
          <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
            <Sticker color="mor" rotate={-3}>
              SIMPLE PROCESS. BETTER CLARITY.
            </Sticker>
            <Sticker color="haldi" rotate={2}>
              EVERY DETAIL MATTERS
            </Sticker>
          </div>
          <h2 className="font-display-tight text-[clamp(40px,5.2vw,76px)] leading-[0.98] text-ink">
            <MaskedLineReveal>FIVE STEPS. ONE CLEARER START.</MaskedLineReveal>
          </h2>
        </div>

        <div className="relative">
          <svg
            viewBox="0 0 1200 60"
            fill="none"
            className="pointer-events-none absolute top-1/2 left-0 hidden w-full -translate-y-1/2 lg:block"
            aria-hidden="true"
          >
            <motion.path
              d="M40 30C220 10 380 50 580 30C780 10 980 50 1160 30"
              stroke="#231F20"
              strokeWidth="3"
              strokeDasharray="8 8"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0.3 }}
              whileInView={{ pathLength: 1, opacity: 1 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 1.1, ease: EASE_OUT }}
            />
          </svg>

          <div className="relative z-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5 lg:gap-4">
            {STEPS.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 26, rotate: step.rot }}
                whileInView={{ opacity: 1, y: 0, rotate: step.rot }}
                whileHover={{ rotate: 0, y: -6 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.5, delay: idx * 0.1, ease: EASE_OUT }}
                className={`relative flex flex-col justify-between rounded-lg border-2 border-ink p-5 shadow-card ${step.bg}`}
              >
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-ink bg-haldi font-display text-lg text-ink shadow-sticker">
                      {step.num}
                    </span>
                    {idx < STEPS.length - 1 ? (
                      <ArrowRight
                        size={18}
                        strokeWidth={2.4}
                        className="hidden lg:block text-ink/70"
                        aria-hidden="true"
                      />
                    ) : (
                      <Layers
                        size={18}
                        strokeWidth={2.2}
                        className="text-ink/70"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <h3 className="font-display text-2xl leading-[1.05] uppercase text-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 font-body text-[14px] font-semibold leading-relaxed text-ink/90">
                    {step.desc}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-ink/20">
                  {step.visual}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
