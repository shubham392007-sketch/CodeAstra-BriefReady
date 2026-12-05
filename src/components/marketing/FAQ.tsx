import React, { useState } from "react";
import {
  ArrowRight,
  CircleHelp,
  Cpu,
  FileEdit,
  FileText,
  GitCompareArrows,
  HelpCircle,
  Link2,
  Plus,
  Shield,
  Sparkles,
  Users,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import {
  PaperClipObj,
  SpiralNotebook,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const FAQS = [
  {
    icon: Sparkles,
    q: "What is BriefReady?",
    a: "BriefReady is an AI-powered requirement intelligence platform that turns messy client messages, emails, and documents into structured, evidence-backed project briefs.",
  },
  {
    icon: Users,
    q: "Who should use BriefReady?",
    a: "Freelancers, independent developers, software development agencies, startup founders, and small project teams who receive incomplete or vague client requirements.",
  },
  {
    icon: FileText,
    q: "What kind of project requests can I analyse?",
    a: "You can work with unstructured client conversations, pasted chat transcripts, email threads, and supported project documents to extract scope and open questions.",
  },
  {
    icon: CircleHelp,
    q: "How does BriefReady identify missing requirements?",
    a: "BriefReady checks extracted details against essential project brief areas—such as deliverables, constraints, timelines, and operational rules—and surfaces decisions that were never provided.",
  },
  {
    icon: HelpCircle,
    q: "What is the difference between Unclear and Missing?",
    a: "Unclear means something was mentioned in the source but needs more detail (for example, 'modern design'). Missing means an important decision was never mentioned at all.",
  },
  {
    icon: Link2,
    q: "How does evidence traceability work?",
    a: "Each extracted requirement links back to the specific passage or source snippet it came from so you can verify what the client actually said before agreeing on scope.",
  },
  {
    icon: GitCompareArrows,
    q: "Does BriefReady automatically decide conflicting requirements?",
    a: "No. BriefReady flags contradictory instructions across sources side by side and prepares clarification questions so you and your client make the final call.",
  },
  {
    icon: FileEdit,
    q: "Can I edit the generated project brief?",
    a: "Yes. You can review, edit, approve, and organise requirements and sections inside the Brief Studio before sharing the final brief.",
  },
  {
    icon: Cpu,
    q: "Does BriefReady support local AI processing?",
    a: "Local model support is part of the planned architecture for teams that need on-device processing. Check the product release notes for current deployment availability.",
  },
  {
    icon: Shield,
    q: "Is my uploaded project information secure?",
    a: "BriefReady is designed with clear provenance and explicit user control over what is analysed. Specific security certifications and retention controls depend on the active deployment.",
  },
];

export const FAQ: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Left Sticky Column */}
          <div className="lg:sticky lg:top-24 lg:col-span-4">
            <div className="mb-4 flex items-center gap-3">
              <Sticker color="mor" rotate={-3}>
                FAQS
              </Sticker>
              <StickyNoteStack label="Q&A" color="#F2DF3F" className="h-11 w-11" />
              <PaperClipObj className="h-9 w-6" />
            </div>
            <h2 className="font-display-tight text-[clamp(42px,5.5vw,76px)] leading-[0.96] text-ink">
              <MaskedLineReveal>GOT QUESTIONS?</MaskedLineReveal>
              <MaskedLineReveal delay={0.1}>GOOD.</MaskedLineReveal>
            </h2>
            <p className="mt-4 font-body text-base font-semibold text-ink/80">
              Clear answers about how BriefReady works and what it does—and
              doesn&rsquo;t—claim to do.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <a
                href="#ask-demo"
                className="group br-btn br-btn-haldi h-12 px-6"
              >
                <span>TRY THE SAMPLE DEMO</span>
                <ArrowRight
                  size={16}
                  className="transition-transform duration-150 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </a>
              <SpiralNotebook className="hidden h-14 w-12 sm:block" />
            </div>
          </div>

          {/* Right Accordion Rows */}
          <div className="space-y-3 lg:col-span-8">
            {FAQS.map((item, idx) => {
              const isOpen = openIndex === idx;
              const panelId = `faq-panel-${idx}`;
              const btnId = `faq-btn-${idx}`;
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.q}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={VIEWPORT_ONCE}
                  transition={{ duration: 0.35, delay: idx * 0.03, ease: EASE_OUT }}
                  className="rounded-lg border-[1.5px] border-ink bg-ink text-cream overflow-hidden"
                >
                  <button
                    id={btnId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 text-left"
                  >
                    <span className="flex items-center gap-3 font-body text-[15px] sm:text-base font-semibold text-cream">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ink-2 text-haldi">
                        <Icon size={15} aria-hidden="true" />
                      </span>
                      <span>{item.q}</span>
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-haldi text-ink transition-transform duration-200 ${
                        isOpen ? "rotate-45" : "rotate-0"
                      }`}
                      aria-hidden="true"
                    >
                      <Plus size={16} strokeWidth={2.8} />
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={panelId}
                        role="region"
                        aria-labelledby={btnId}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <p className="px-5 pb-5 pl-14 sm:px-6 sm:pl-16 font-ui text-sm leading-relaxed text-cream/85">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
