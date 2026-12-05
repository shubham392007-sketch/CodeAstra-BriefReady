import React from "react";
import {
  ArrowUpRight,
  CheckSquare,
  CircleDashed,
  FileEdit,
  GitCompareArrows,
  Link2,
  MessageSquarePlus,
} from "lucide-react";
import { motion } from "framer-motion";
import { SampleDataBadge, Sticker } from "@/components/brand/Sticker";
import { MagnifyingGlass } from "@/components/brand/BrandIllustrations";
import {
  BinderClipObj,
  ChecklistClipboard,
  ClientSmartphone,
  HighlighterPen,
  RubberStampObj,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";
import {
  ApprovedStamp,
  HandDrawnArrow,
} from "@/components/brand/GeometricGraphics";
import {
  EASE_OUT,
  MaskedLineReveal,
  StampReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

export const FeatureShowcase: React.FC = () => {
  return (
    <section id="features" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-12 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Sticker color="neem" rotate={-3}>
                BUILT FOR REAL PROJECT WORK
              </Sticker>
              <Sticker color="haldi" rotate={2}>
                SHOW ME THE SOURCE
              </Sticker>
            </div>
            <h2 className="font-display-tight max-w-[780px] text-[clamp(38px,5.2vw,72px)] leading-[0.98] text-ink">
              <MaskedLineReveal>EVERY DETAIL HAS A PLACE.</MaskedLineReveal>
              <MaskedLineReveal delay={0.1}>EVERY REQUIREMENT HAS A REASON.</MaskedLineReveal>
            </h2>
          </div>
          <SampleDataBadge />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Card 1: Evidence Traceability (Magnifying glass + Highlighter) */}
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4, rotate: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="lg:col-span-7 flex flex-col justify-between rounded-lg border-2 border-ink bg-haldi p-6 sm:p-8 shadow-card lg:-rotate-[0.75deg]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-[#FBF8F2] px-3 py-1 font-ui text-[11px] font-bold uppercase">
                  <Link2 size={13} aria-hidden="true" />
                  EVIDENCE TRACEABILITY
                </span>
                <HighlighterPen className="h-8 w-16" />
              </div>
              <h3 className="font-display text-[34px] sm:text-[42px] leading-[1] uppercase text-ink">
                EVIDENCE TRACEABILITY
              </h3>
              <p className="mt-2.5 max-w-[480px] font-body text-base font-semibold text-ink/90">
                See exactly where each requirement came from.
              </p>
            </div>

            <div className="relative mt-6 grid grid-cols-1 items-center gap-3 sm:grid-cols-11">
              <div className="sm:col-span-5 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-3.5">
                <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  REQUIREMENT R-01
                </span>
                <p className="mt-1 font-ui text-sm font-semibold text-ink">
                  OTP-based login for customers
                </p>
                <span className="mt-2 inline-block rounded-full border border-ink bg-neem px-2 py-0.5 font-ui text-[10px] font-bold uppercase">
                  FROM SOURCE
                </span>
              </div>
              <div className="hidden sm:flex sm:col-span-1 justify-center">
                <HandDrawnArrow className="h-6 w-10" />
              </div>
              <div className="relative sm:col-span-5 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-3.5">
                <MagnifyingGlass className="pointer-events-none absolute -top-6 -right-4 hidden h-12 w-12 sm:block" />
                <span className="font-mono text-[10px] font-bold uppercase text-jamun">
                  SOURCE: WHATSAPP ¶4
                </span>
                <p className="mt-1 font-mono text-xs text-ink">
                  “<mark className="ev-mark-confirmed">Customers log in via phone OTP</mark>, no password.”
                </p>
              </div>
            </div>
          </motion.article>

          {/* Card 2: Missing Information Detection (Sticky notes + Incomplete brief) */}
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4, rotate: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.08, ease: EASE_OUT }}
            className="lg:col-span-5 flex flex-col justify-between rounded-lg border-2 border-ink bg-mor p-6 sm:p-8 shadow-card lg:rotate-[0.75deg]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-ink bg-[#FBF8F2] px-3 py-1 font-ui text-[11px] font-bold uppercase">
                  <CircleDashed size={13} aria-hidden="true" />
                  MISSING INFO
                </span>
                <StickyNoteStack label="Missing?" color="#F2DF3F" className="h-12 w-12" />
              </div>
              <h3 className="font-display text-[32px] sm:text-[38px] leading-[1] uppercase text-ink">
                MISSING INFORMATION DETECTION
              </h3>
              <p className="mt-2.5 font-body text-base font-semibold text-ink/90">
                Find the questions that should have been asked earlier.
              </p>
            </div>

            <div className="mt-6 space-y-2 rounded-md border-[1.5px] border-dashed border-ink bg-[#FBF8F2] p-3.5">
              <div className="flex items-center justify-between rounded border border-dashed border-ink/50 bg-mor/20 px-2.5 py-1.5">
                <span className="font-mono text-xs font-semibold text-ink">
                  Payment gateway fees?
                </span>
                <span className="font-mono text-[10px] font-bold uppercase text-kesari">
                  EMPTY
                </span>
              </div>
              <div className="flex items-center justify-between rounded border border-dashed border-ink/50 bg-mor/20 px-2.5 py-1.5">
                <span className="font-mono text-xs font-semibold text-ink">
                  Hosting &amp; domain owner?
                </span>
                <span className="font-mono text-[10px] font-bold uppercase text-kesari">
                  EMPTY
                </span>
              </div>
            </div>
          </motion.article>

          {/* Card 3: Conflict Detection (Two contradictory docs + Binder clip) */}
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4, rotate: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.12, ease: EASE_OUT }}
            className="lg:col-span-4 flex flex-col justify-between rounded-lg border-2 border-ink bg-kesari p-6 shadow-card lg:rotate-[0.75deg]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-[#FBF8F2] px-3 py-1 font-ui text-[11px] font-bold uppercase">
                  <GitCompareArrows size={13} aria-hidden="true" />
                  CONFLICTS
                </span>
                <BinderClipObj className="h-9 w-8" />
              </div>
              <h3 className="font-display text-[32px] leading-[1] uppercase text-ink">
                CONFLICT DETECTION
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold text-ink">
                Spot contradictory instructions across your sources.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <div className="-rotate-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  Chat
                </p>
                <p className="font-mono text-[11px] font-semibold text-ink">
                  “COD only”
                </p>
              </div>
              <div className="rotate-2 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  PDF p.2
                </p>
                <p className="font-mono text-[11px] font-semibold text-ink">
                  “Prepaid UPI”
                </p>
              </div>
            </div>
          </motion.article>

          {/* Card 4: Clarification Centre (Smartphone + Conversation bubbles) */}
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4, rotate: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.16, ease: EASE_OUT }}
            className="lg:col-span-4 flex flex-col justify-between rounded-lg border-2 border-ink bg-rani/80 p-6 shadow-card lg:-rotate-[0.75deg]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-[#FBF8F2] px-3 py-1 font-ui text-[11px] font-bold uppercase">
                  <MessageSquarePlus size={13} aria-hidden="true" />
                  CLARIFICATIONS
                </span>
                <ClientSmartphone badgeCount="1" title="Reply" preview="5 km radius!" className="h-14 w-10" />
              </div>
              <h3 className="font-display text-[32px] leading-[1] uppercase text-ink">
                CLARIFICATION CENTRE
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold text-ink">
                Turn uncertainty into clear questions for your client.
              </p>
            </div>

            <div className="mt-5 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-3 space-y-2">
              <p className="font-ui text-xs font-semibold text-ink">
                “Confirm delivery radius before Sprint 1?”
              </p>
              <div className="flex flex-wrap gap-1.5">
                {["5 km", "10 km", "City-wide"].map((opt, i) => (
                  <span
                    key={opt}
                    className={`rounded-full border border-ink px-2.5 py-0.5 font-ui text-[10px] font-bold ${
                      i === 0 ? "bg-haldi" : "bg-cream-2"
                    }`}
                  >
                    {opt}
                  </span>
                ))}
              </div>
            </div>
          </motion.article>

          {/* Card 5: Editable Brief Studio (Clipboard + Rubber Stamp) */}
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            whileHover={{ y: -4, rotate: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.2, ease: EASE_OUT }}
            className="lg:col-span-4 flex flex-col justify-between rounded-lg border-2 border-ink bg-neem/85 p-6 shadow-card lg:rotate-[0.5deg]"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-[#FBF8F2] px-3 py-1 font-ui text-[11px] font-bold uppercase">
                  <FileEdit size={13} aria-hidden="true" />
                  BRIEF STUDIO
                </span>
                <div className="flex items-center gap-1">
                  <ChecklistClipboard className="h-10 w-8" />
                  <RubberStampObj className="h-9 w-9" />
                  <ArrowUpRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </div>
              </div>
              <h3 className="font-display text-[32px] leading-[1] uppercase text-ink">
                EDITABLE BRIEF STUDIO
              </h3>
              <p className="mt-2 font-body text-[15px] font-semibold text-ink">
                Turn reviewed requirements into a structured project brief.
              </p>
            </div>

            <div className="relative mt-5 rounded-md border-[1.5px] border-ink bg-[#FFFFFF] p-3">
              <div className="flex items-center justify-between border-b border-haldi pb-1.5">
                <span className="font-display text-sm uppercase text-ink">
                  1. Project Overview
                </span>
                <StampReveal delay={0.3}>
                  <ApprovedStamp
                    label="APPROVED"
                    color="#F2DF3F"
                    className="h-6 w-20 text-[10px]"
                  />
                </StampReveal>
              </div>
              <div className="mt-2 space-y-1 font-ui text-[11px] font-semibold text-ink/80">
                <p className="flex items-center gap-1.5">
                  <CheckSquare size={12} className="text-neem" /> Scope &amp; Deliverables
                </p>
                <p className="flex items-center gap-1.5">
                  <CheckSquare size={12} className="text-neem" /> Provenance markers
                </p>
              </div>
            </div>
          </motion.article>
        </div>
      </div>
    </section>
  );
};
