import React, { useState } from "react";
import { Plus } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import {
  RequirementState,
  SampleDataBadge,
  StatusBadge,
  Sticker,
} from "@/components/brand/Sticker";
import { MagnifyingGlass } from "@/components/brand/BrandIllustrations";
import {
  ChecklistClipboard,
  ClientSmartphone,
  HighlighterPen,
  SpiralNotebook,
} from "@/components/brand/FreelancerObjects";

const INTERACTIVE_STATES: Record<
  RequirementState,
  {
    definition: string;
    sampleSource: string;
    extractedReq: string;
    evidenceNote: string;
    humanAction: string;
  }
> = {
  confirmed: {
    definition: "Information explicitly supported by available evidence.",
    sampleSource: "WhatsApp ¶2: “Customers should log in with their mobile number OTP.”",
    extractedReq: "Mobile OTP authentication for customer accounts.",
    evidenceNote: "Direct quote matched to source paragraph ¶2.",
    humanAction: "Verify wording and approve for final brief.",
  },
  unclear: {
    definition: "Information that exists in the source but needs clarification.",
    sampleSource: "Email ¶4: “We want a modern checkout experience.”",
    extractedReq: "Checkout UI & payment flow.",
    evidenceNote: "‘Modern’ is subjective; payment methods (UPI, cards, COD) are unspecified.",
    humanAction: "Send generated clarification question to client.",
  },
  missing: {
    definition: "Information that has not been provided or found in any source.",
    sampleSource: "No source mentions hosting, domain ownership, or refund rules.",
    extractedReq: "Hosting environment & refund policy.",
    evidenceNote: "Zero source evidence found — flagged as [TBD] instead of guessed.",
    humanAction: "Ask client before estimating cost or timeline.",
  },
  conflicting: {
    definition: "Information that differs across available sources.",
    sampleSource: "WhatsApp ¶6: “Launch next Friday” vs PDF p.3: “6-week build phase”.",
    extractedReq: "Target launch timeline.",
    evidenceNote: "Two incompatible dates detected across separate sources.",
    humanAction: "Resolve which source takes priority with client.",
  },
};

const AI_FAQS = [
  {
    q: "Is BriefReady completely hallucination-free?",
    a: "No AI system is 100% hallucination-free. BriefReady reduces hallucination risk by tying every confirmed claim to source evidence and requiring human review before approval.",
  },
  {
    q: "Does BriefReady automatically resolve conflicting instructions?",
    a: "No. When sources contradict each other, BriefReady surfaces both passages side by side so the human professional and client make the final decision.",
  },
  {
    q: "Can I edit or reject AI-extracted requirements?",
    a: "Yes. Every extracted requirement is designed to be reviewed, edited, reclassified, or rejected by the user.",
  },
];

export const AiTransparencyPage: React.FC = () => {
  const [selectedState, setSelectedState] = useState<RequirementState>("confirmed");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const current = INTERACTIVE_STATES[selectedState];

  return (
    <PageShell>
      <PageHero
        sticker="AI TRANSPARENCY"
        stickerColor="rani"
        titleLines={["AI SHOULD CLARIFY", "REQUIREMENTS,", "NOT INVENT THEM."]}
        subtitle="How BriefReady uses AI to extract and structure project requirements—and where human judgment always stays in control."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <ClientSmartphone badgeCount="4" className="h-28 w-18" />
              <MagnifyingGlass className="h-18 w-18" />
              <HighlighterPen className="h-10 w-20" />
              <SpiralNotebook className="h-22 w-18" />
              <ChecklistClipboard className="h-22 w-18" />
            </div>
          </div>
        }
      />

      {/* Interactive Four-State Explorer */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Sticker color="haldi" rotate={-2} className="mb-3">
                INTERACTIVE EXAMPLE
              </Sticker>
              <h2 className="font-display-tight text-[clamp(34px,4.5vw,60px)] leading-[0.98] text-ink">
                EXPLORE THE FOUR REQUIREMENT STATES.
              </h2>
            </div>
            <SampleDataBadge />
          </div>

          <div className="flex flex-wrap gap-2.5 mb-6">
            {(["confirmed", "unclear", "missing", "conflicting"] as RequirementState[]).map(
              (state) => (
                <button
                  key={state}
                  type="button"
                  onClick={() => setSelectedState(state)}
                  className={`rounded-full border-2 border-ink px-4 py-2 font-ui text-xs font-bold uppercase transition-all ${
                    selectedState === state
                      ? "bg-ink text-cream shadow-btn -translate-y-0.5"
                      : "bg-[#FBF8F2] text-ink hover:bg-haldi"
                  }`}
                >
                  {state}
                </button>
              )
            )}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={selectedState}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="rounded-xl border-2 border-ink bg-[#FBF8F2] p-6 sm:p-8 shadow-card"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-ink/20 pb-4">
                <StatusBadge state={selectedState} />
                <p className="font-body text-sm font-semibold text-ink/85">
                  {current.definition}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-ink bg-cream p-4">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    1. SAMPLE SOURCE
                  </p>
                  <p className="mt-1.5 font-mono text-xs text-ink">{current.sampleSource}</p>
                </div>
                <div className="rounded-lg border border-ink bg-cream p-4">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    2. EXTRACTED ITEM
                  </p>
                  <p className="mt-1.5 font-ui text-sm font-semibold text-ink">{current.extractedReq}</p>
                </div>
                <div className="rounded-lg border border-ink bg-cream p-4">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60">
                    3. EVIDENCE &amp; UNCERTAINTY
                  </p>
                  <p className="mt-1.5 font-ui text-xs text-ink/85">{current.evidenceNote}</p>
                </div>
                <div className="rounded-lg border border-ink bg-haldi/40 p-4">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                    4. HUMAN REVIEW
                  </p>
                  <p className="mt-1.5 font-ui text-xs font-semibold text-ink">{current.humanAction}</p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* AI Limitations & Human Control */}
      <section className="py-8 pb-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                title: "Evidence Traceability",
                body: "Extracted requirements link back to source passages so you can inspect the exact client phrasing before accepting anything into scope.",
              },
              {
                title: "AI Limitations",
                body: "AI can misread sarcasm, implied context, or domain-specific jargon. BriefReady treats AI output as a structured draft—never guaranteed truth.",
              },
              {
                title: "Human Review & Control",
                body: "You decide what becomes an approved requirement, how conflicts are resolved, and which clarification questions are sent to your client.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-lg border-2 border-ink bg-cream-2 p-6 shadow-sticker"
              >
                <h3 className="font-display text-2xl uppercase text-ink">{item.title}</h3>
                <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">{item.body}</p>
              </div>
            ))}
          </div>

          <div className="max-w-[880px]">
            <h2 className="mb-4 font-display text-3xl uppercase text-ink">
              AI TRANSPARENCY FAQS
            </h2>
            <div className="space-y-3">
              {AI_FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="rounded-lg border-[1.5px] border-ink bg-ink text-cream overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-body text-sm sm:text-base font-semibold"
                    >
                      <span>{faq.q}</span>
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-haldi text-ink transition-transform ${isOpen ? "rotate-45" : ""}`}>
                        <Plus size={15} strokeWidth={2.6} />
                      </span>
                    </button>
                    {isOpen && <p className="px-5 pb-4 font-ui text-sm text-cream/85">{faq.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
