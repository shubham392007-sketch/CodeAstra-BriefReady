import React from "react";
import {
  CheckCircle2,
  CircleDashed,
  GitCompareArrows,
  HelpCircle,
} from "lucide-react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import { ApprovedStamp } from "@/components/brand/GeometricGraphics";
import { MagnifyingGlass } from "@/components/brand/BrandIllustrations";
import {
  BinderClipObj,
  ChecklistClipboard,
  HighlighterPen,
  RubberStampObj,
} from "@/components/brand/FreelancerObjects";
import {
  ColourWipeHighlight,
  EASE_OUT,
  MaskedLineReveal,
  StampReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

export const FourStates: React.FC = () => {
  return (
    <section className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-[820px] text-center">
          <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
            <Sticker color="rani" rotate={-3}>
              THE FOUR STATES
            </Sticker>
            <Sticker color="haldi" rotate={2}>
              ZERO BLIND ASSUMPTIONS
            </Sticker>
          </div>
          <h2 className="font-display-tight text-[clamp(38px,5.2vw,74px)] leading-[0.98] text-ink">
            <MaskedLineReveal>NOT EVERYTHING IS CONFIRMED.</MaskedLineReveal>
            <MaskedLineReveal delay={0.1}>AND THAT&rsquo;S THE POINT.</MaskedLineReveal>
          </h2>
          <p className="mx-auto mt-4 max-w-[600px] font-body text-[17px] font-semibold text-ink/85">
            BriefReady does not pretend missing information exists. Every
            extracted requirement is held accountable to its source.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. CONFIRMED: Approved doc + rubber stamp */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="flex flex-col justify-between rounded-lg border-2 border-solid border-ink bg-neem p-6 shadow-card"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-[#FBF8F2] text-ink">
                  <CheckCircle2 size={22} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <RubberStampObj className="h-11 w-11" />
              </div>
              <h3 className="font-display text-3xl uppercase text-ink">
                CONFIRMED
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold leading-snug text-ink">
                Clearly stated in the source and supported by evidence.
              </p>
            </div>
            <div className="mt-4 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-xs text-ink">
                  <mark className="ev-mark-confirmed">“Users log in with OTP”</mark>
                </p>
                <StampReveal delay={0.25}>
                  <ApprovedStamp
                    label="VERIFIED"
                    color="#22D36C"
                    className="h-6 w-16 text-[10px]"
                  />
                </StampReveal>
              </div>
              <p className="mt-1.5 font-mono text-[10px] font-semibold text-ink/70">
                Linked to WhatsApp ¶4
              </p>
            </div>
          </motion.article>

          {/* 2. UNCLEAR: Magnifying glass + highlighter pen */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, delay: 0.08, ease: EASE_OUT }}
            className="flex flex-col justify-between rounded-lg border-2 border-solid border-ink bg-haldi p-6 shadow-card"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-[#FBF8F2] text-ink">
                  <HelpCircle size={22} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <HighlighterPen className="h-8 w-16 -rotate-6" />
              </div>
              <h3 className="font-display text-3xl uppercase text-ink">
                UNCLEAR
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold leading-snug text-ink">
                Something was mentioned, but it needs more detail.
              </p>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-3">
              <MagnifyingGlass className="h-10 w-10 shrink-0" />
              <div>
                <p className="font-mono text-xs text-ink">
                  <mark className="ev-mark-unclear">“Fast &amp; modern UI”</mark>
                </p>
                <p className="mt-1 font-mono text-[10px] font-semibold text-ink/70">
                  Needs client specifics
                </p>
              </div>
            </div>
          </motion.article>

          {/* 3. MISSING: Incomplete checklist + empty field */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, delay: 0.16, ease: EASE_OUT }}
            className="flex flex-col justify-between rounded-lg border-2 border-dashed border-ink bg-mor p-6 shadow-card"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-[#FBF8F2] text-ink">
                  <CircleDashed size={22} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <ChecklistClipboard className="h-12 w-10" />
              </div>
              <h3 className="font-display text-3xl uppercase text-ink">
                MISSING
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold leading-snug text-ink">
                An important decision has not been provided yet.
              </p>
            </div>
            <div className="mt-4 rounded-md border-[1.5px] border-dashed border-ink bg-[#FBF8F2] p-3">
              <motion.div
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.45, delay: 0.3, ease: EASE_OUT }}
                style={{ transformOrigin: "0% 50%" }}
                className="mb-1.5 h-4 w-full rounded border border-dashed border-ink/50 bg-mor/25"
              />
              <p className="font-mono text-xs text-ink">
                No source mentions <span className="font-semibold">hosting</span>.
              </p>
              <p className="mt-1 font-mono text-[10px] font-semibold text-ink/70">
                Dotted placeholder — decision needed
              </p>
            </div>
          </motion.article>

          {/* 4. CONFLICTING: Opposing documents + binder clip */}
          <motion.article
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, delay: 0.24, ease: EASE_OUT }}
            className="flex flex-col justify-between rounded-lg border-2 border-solid border-ink bg-kesari p-6 shadow-card"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-[#FBF8F2] text-ink">
                  <GitCompareArrows size={22} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <BinderClipObj className="h-10 w-9" />
              </div>
              <h3 className="font-display text-3xl uppercase text-ink">
                CONFLICTING
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold leading-snug text-ink">
                Different instructions contradict each other.
              </p>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <motion.div
                initial={{ x: -14, opacity: 0 }}
                whileInView={{ x: 0, opacity: 1 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.4, delay: 0.3, ease: EASE_OUT }}
                className="-rotate-1 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2"
              >
                <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  Source A
                </p>
                <p className="font-mono text-[11px] font-semibold text-ink">
                  “Launch Friday”
                </p>
              </motion.div>
              <motion.div
                initial={{ x: 14, opacity: 0 }}
                whileInView={{ x: 0, opacity: 1 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.4, delay: 0.3, ease: EASE_OUT }}
                className="rotate-1 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2"
              >
                <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  Source B
                </p>
                <p className="font-mono text-[11px] font-semibold text-ink">
                  “6 weeks”
                </p>
              </motion.div>
            </div>
          </motion.article>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={VIEWPORT_ONCE}
          transition={{ duration: 0.55, ease: EASE_OUT }}
          className="mt-16 rounded-xl border-2 border-ink bg-ink px-6 py-10 text-center shadow-card sm:px-10 sm:py-12"
        >
          <p className="font-display-tight text-[clamp(32px,4.6vw,64px)] leading-[1.05] text-cream">
            AI CAN SUMMARISE. IT{" "}
            <ColourWipeHighlight colorClass="bg-haldi" className="text-ink">
              SHOULDN&rsquo;T GUESS.
            </ColourWipeHighlight>
          </p>
          <p className="mt-4 font-body text-sm sm:text-base font-semibold uppercase tracking-[0.08em] text-cream">
            EXTRACT WHAT&rsquo;S STATED. EXPOSE WHAT&rsquo;S UNCERTAIN. NEVER
            INVENT WHAT&rsquo;S MISSING.
          </p>
        </motion.div>
      </div>
    </section>
  );
};
