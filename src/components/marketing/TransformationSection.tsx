import React, { useRef } from "react";
import { CheckSquare, FileText, MessageSquare } from "lucide-react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { Logo } from "@/components/brand/Logo";
import { SampleDataBadge, Sticker } from "@/components/brand/Sticker";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  ChecklistClipboard,
  PaperClipObj,
  ProjectFolder,
  RubberStampObj,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";
import {
  ApprovedStamp,
  HandDrawnArrow,
} from "@/components/brand/GeometricGraphics";
import {
  MaskedLineReveal,
  StampReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const BRIEF_SECTIONS = [
  "Project objective",
  "Features",
  "Deliverables",
  "Constraints",
  "Timeline",
  "Acceptance criteria",
  "Open questions",
];

export const TransformationSection: React.FC = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const shouldReduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  const beforeX = useTransform(scrollYProgress, [0.15, 0.55], [shouldReduce ? 0 : -16, 0]);
  const afterX = useTransform(scrollYProgress, [0.15, 0.55], [shouldReduce ? 0 : 16, 0]);

  return (
    <section ref={sectionRef} className="px-3 sm:px-6 lg:px-10 py-6">
      <div className="mx-auto max-w-[1440px] rounded-[40px] sm:rounded-section border-2 border-ink bg-cream-2 px-5 py-14 sm:px-10 sm:py-20 lg:px-14">
        <div className="mb-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Sticker color="haldi" rotate={-2}>
                THE BRIEFREADY SHIFT
              </Sticker>
              <Sticker color="neem" rotate={2}>
                REQUIREMENTS FIRST
              </Sticker>
            </div>
            <h2 className="font-display-tight max-w-[780px] text-[clamp(36px,4.8vw,68px)] leading-[0.98] text-ink">
              <MaskedLineReveal>FROM MESSY CONVERSATIONS</MaskedLineReveal>
              <MaskedLineReveal delay={0.1}>TO CLEAR PROJECT BRIEFS.</MaskedLineReveal>
            </h2>
          </div>
          <SampleDataBadge />
        </div>

        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-11">
          {/* BEFORE: Messy docs, sticky notes, paper clips */}
          <motion.div
            style={{ x: beforeX }}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.55 }}
            className="relative lg:col-span-4"
          >
            <FloatingObject
              depth="foreground"
              floatDuration={5.5}
              floatY={6}
              baseRotate={-10}
              mouseStrength={9}
              className="absolute -top-9 -left-4 hidden sm:block"
            >
              <StickyNoteStack label="Revise?" color="#F37EE5" className="h-16 w-16" />
            </FloatingObject>

            <div className="-rotate-1 rounded-lg border-2 border-ink bg-kesari/20 p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-md border-[1.5px] border-ink bg-kesari px-2.5 py-1 font-ui text-[11px] font-bold uppercase text-ink">
                  BEFORE — THE INPUT
                </span>
                <PaperClipObj className="h-7 w-5" />
              </div>

              <div className="space-y-2.5 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-4">
                <div className="flex items-center gap-2 font-ui text-xs font-semibold text-ink">
                  <MessageSquare size={15} className="text-neem" />
                  <span>47 WhatsApp messages</span>
                </div>
                <div className="flex items-center gap-2 font-ui text-xs font-semibold text-ink">
                  <FileText size={15} className="text-kesari" />
                  <span>2 PDF attachments &amp; email thread</span>
                </div>
                <hr className="border-ink/15" />
                <p className="font-mono text-xs leading-relaxed text-ink/80">
                  “Need modern site + payments + admin panel… launch ASAP… wait
                  let’s check budget later.”
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="rounded border border-dashed border-ink bg-mor/40 px-2 py-0.5 font-mono text-[10px]">
                    Missing hosting
                  </span>
                  <span className="rounded border border-ink bg-kesari/40 px-2 py-0.5 font-mono text-[10px]">
                    Timeline conflict
                  </span>
                </div>
              </div>
            </div>
          </motion.div>

          {/* TRANSFORMATION CONNECTOR */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, delay: 0.15 }}
            className="flex flex-col items-center justify-center gap-3 py-2 lg:col-span-3"
          >
            <HandDrawnArrow className="hidden h-7 w-14 lg:block" />
            <div className="rounded-lg border-2 border-ink bg-haldi px-5 py-4 text-center shadow-btn">
              <Logo className="justify-center" />
              <p className="mt-1.5 font-ui text-[11px] font-bold uppercase tracking-wider text-ink">
                EXTRACT • CLASSIFY • VERIFY
              </p>
            </div>
            <HandDrawnArrow className="hidden h-7 w-14 lg:block" />
          </motion.div>

          {/* AFTER: Clipboard, Project Folder, Rubber Stamp, Structured Brief */}
          <motion.div
            style={{ x: afterX }}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.55 }}
            className="relative lg:col-span-4"
          >
            <StampReveal delay={0.3} className="absolute -top-5 right-3 z-20">
              <ApprovedStamp label="BRIEF READY" color="#22D36C" />
            </StampReveal>

            <FloatingObject
              depth="foreground"
              floatDuration={6.1}
              floatY={6}
              baseRotate={8}
              mouseStrength={9}
              className="absolute -bottom-8 -right-3 hidden sm:block"
            >
              <ChecklistClipboard className="h-20 w-16" />
            </FloatingObject>

            <div className="rotate-1 rounded-lg border-2 border-ink bg-neem/25 p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-md border-[1.5px] border-ink bg-neem px-2.5 py-1 font-ui text-[11px] font-bold uppercase text-ink">
                  AFTER — THE OUTPUT
                </span>
                <div className="flex items-center gap-2">
                  <ProjectFolder className="h-7 w-9" />
                  <RubberStampObj className="h-7 w-7" />
                </div>
              </div>

              <div className="rounded-md border-[1.5px] border-ink bg-[#FFFFFF] p-4">
                <p className="mb-3 font-display text-xl uppercase text-ink border-b-[1.5px] border-haldi pb-1">
                  Project Brief
                </p>
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {BRIEF_SECTIONS.map((sec, idx) => (
                    <motion.li
                      key={sec}
                      initial={{ opacity: 0, x: -6 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={VIEWPORT_ONCE}
                      transition={{ duration: 0.3, delay: 0.25 + idx * 0.04 }}
                      className="flex items-center gap-2 font-ui text-[12.5px] font-semibold text-ink"
                    >
                      <CheckSquare
                        size={14}
                        strokeWidth={2.3}
                        className="shrink-0 text-neem"
                        aria-hidden="true"
                      />
                      <span>{sec}</span>
                    </motion.li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
