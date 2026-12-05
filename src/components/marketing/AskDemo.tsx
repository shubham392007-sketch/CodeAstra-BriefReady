import React, { useEffect, useState } from "react";
import { ArrowRight, CheckSquare, FileUp, RotateCcw, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { StatusBadge, Sticker } from "@/components/brand/Sticker";
import {
  ChecklistClipboard,
  ClientSmartphone,
  RubberStampObj,
} from "@/components/brand/FreelancerObjects";
import { ApprovedStamp } from "@/components/brand/GeometricGraphics";
import {
  EASE_OUT,
  MaskedLineReveal,
  StampReveal,
} from "@/components/brand/MotionPrimitives";

const DETERMINISTIC_OUTPUT = {
  confirmed: [
    "Online storefront for a clothing brand",
    "Product browsing for customers",
    "Online payment support",
    "Admin panel requested",
  ],
  unclear: [
    "Which payment methods are needed (UPI, cards, netbanking, COD)?",
    "What actions should the admin panel support (orders, inventory, refunds)?",
  ],
  missing: [
    "Size variants, return/exchange policy, and shipping rules",
    "Target launch timeline and hosting preference",
  ],
  questions: [
    "Which payment gateway and methods (UPI, cards, COD) should be supported at launch?",
    "Do products need size/colour variants and inventory tracking in the admin panel?",
    "What is your target launch date and shipping region?",
  ],
};

const DEMO_STAGES = [
  "1. Reading Input",
  "2. Extracting",
  "3. Classifying",
  "4. Brief Ready",
];

export const AskDemo: React.FC = () => {
  const [stage, setStage] = useState<number>(0);

  useEffect(() => {
    if (stage === 0 || stage >= 4) return;
    const timer = window.setTimeout(() => {
      setStage((s) => Math.min(4, s + 1));
    }, 380);
    return () => window.clearTimeout(timer);
  }, [stage]);

  const startDemo = () => setStage(1);
  const resetDemo = () => setStage(0);

  return (
    <section id="ask-demo" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="relative rounded-xl border-2 border-ink bg-jaali-dark px-5 py-12 text-cream shadow-card sm:px-10 sm:py-16 lg:px-14">
          <div className="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
            <div>
              <Sticker color="haldi" rotate={-3} className="mb-4">
                TRY THE IDEA
              </Sticker>
              <h2 className="font-display-tight max-w-[780px] text-[clamp(36px,5vw,68px)] leading-[0.98] text-cream">
                <MaskedLineReveal>WHAT IF YOUR CLIENT&rsquo;S</MaskedLineReveal>
                <MaskedLineReveal delay={0.1}>MESSAGE COULD ANSWER BACK?</MaskedLineReveal>
              </h2>
            </div>
            <span className="rounded-md border border-haldi bg-ink-2 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-haldi">
              ILLUSTRATIVE SAMPLE INPUT
            </span>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DEMO_STAGES.map((label, idx) => {
              const stepNum = idx + 1;
              const isDone = stage >= stepNum;
              return (
                <div
                  key={label}
                  className={`rounded-md border px-3 py-2 font-mono text-[11px] font-semibold transition-colors duration-200 ${
                    isDone
                      ? "border-haldi bg-haldi text-ink"
                      : "border-cream/20 bg-ink-2 text-cream/60"
                  }`}
                >
                  {label}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Sample Request Input + Smartphone & Clipboard */}
            <div className="flex flex-col justify-between rounded-lg border border-cream/25 bg-ink-2 p-5 sm:p-6 lg:col-span-5">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-ui text-xs font-bold uppercase tracking-wider text-haldi">
                    <FileUp size={14} aria-hidden="true" />
                    CLIENT MESSAGE (SAMPLE)
                  </span>
                  <span className="font-mono text-[11px] text-cream/60">
                    WhatsApp / Email
                  </span>
                </div>

                <blockquote className="rounded-md border border-cream/20 bg-ink p-4 font-mono text-sm leading-relaxed text-cream">
                  “I need an{" "}
                  <span className="bg-neem/25 border-b-2 border-neem px-1 text-cream">
                    online store for my clothing brand
                  </span>
                  . Customers should be able to{" "}
                  <span className="bg-neem/25 border-b-2 border-neem px-1 text-cream">
                    browse products
                  </span>{" "}
                  and{" "}
                  <span className="bg-haldi/25 border-b border-dashed border-haldi px-1 text-cream">
                    pay online
                  </span>
                  . I also want an{" "}
                  <span className="bg-haldi/25 border-b border-dashed border-haldi px-1 text-cream">
                    admin panel
                  </span>
                  .”
                </blockquote>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                {stage === 0 ? (
                  <button
                    type="button"
                    onClick={startDemo}
                    className="group br-btn br-btn-haldi h-12 px-6 text-[13px]"
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>ANALYSE SAMPLE REQUEST</span>
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-150 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetDemo}
                    className="br-btn br-btn-mor h-11 px-5 text-xs"
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>RESET SAMPLE DEMO</span>
                  </button>
                )}

                <div className="hidden items-center gap-2 sm:flex">
                  <ClientSmartphone badgeCount="1" title="Client" preview="Clothing store" className="h-14 w-10" />
                  <ChecklistClipboard className="h-14 w-12" />
                </div>
              </div>
            </div>

            {/* Right: Multi-Stage Output */}
            <div className="rounded-lg border border-cream/25 bg-ink-2 p-5 sm:p-6 lg:col-span-7">
              <AnimatePresence mode="wait">
                {stage === 0 ? (
                  <motion.div
                    key="waiting"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex min-h-[280px] flex-col items-center justify-center text-center p-4"
                  >
                    <RubberStampObj className="mb-3 h-14 w-14" />
                    <p className="font-display text-2xl sm:text-3xl uppercase text-haldi">
                      READY TO INSPECT THE SAMPLE
                    </p>
                    <p className="mt-2 max-w-[420px] font-body text-sm font-medium text-cream/80">
                      Click “ANALYSE SAMPLE REQUEST” to watch the four-stage
                      classification and brief generation sequence.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="result"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: EASE_OUT }}
                    className="space-y-4"
                  >
                    {stage >= 2 && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <motion.div
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3 }}
                          className="rounded-md border border-cream/20 bg-ink p-3.5"
                        >
                          <StatusBadge state="confirmed" size="sm" className="mb-2" />
                          <ul className="space-y-1.5 font-ui text-xs text-cream/90">
                            {DETERMINISTIC_OUTPUT.confirmed.map((item) => (
                              <li key={item}>• {item}</li>
                            ))}
                          </ul>
                        </motion.div>
                        {stage >= 3 && (
                          <>
                            <motion.div
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.3, delay: 0.08 }}
                              className="rounded-md border border-cream/20 bg-ink p-3.5"
                            >
                              <StatusBadge state="unclear" size="sm" className="mb-2" />
                              <ul className="space-y-1.5 font-ui text-xs text-cream/90">
                                {DETERMINISTIC_OUTPUT.unclear.map((item) => (
                                  <li key={item}>• {item}</li>
                                ))}
                              </ul>
                            </motion.div>
                            <motion.div
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.3, delay: 0.16 }}
                              className="rounded-md border border-cream/20 bg-ink p-3.5"
                            >
                              <StatusBadge state="missing" size="sm" className="mb-2" />
                              <ul className="space-y-1.5 font-ui text-xs text-cream/90">
                                {DETERMINISTIC_OUTPUT.missing.map((item) => (
                                  <li key={item}>• {item}</li>
                                ))}
                              </ul>
                            </motion.div>
                          </>
                        )}
                      </div>
                    )}

                    {stage >= 4 && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35 }}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-12"
                      >
                        <div className="rounded-md border border-haldi/60 bg-ink p-4 sm:col-span-7">
                          <p className="font-ui text-xs font-bold uppercase tracking-wider text-haldi">
                            SUGGESTED CLARIFICATION QUESTIONS
                          </p>
                          <ol className="mt-2 list-decimal space-y-1.5 pl-4 font-ui text-xs text-cream/90">
                            {DETERMINISTIC_OUTPUT.questions.map((q) => (
                              <li key={q}>{q}</li>
                            ))}
                          </ol>
                        </div>
                        <div className="flex flex-col justify-between rounded-md border border-neem/60 bg-ink p-4 sm:col-span-5">
                          <div>
                            <p className="font-ui text-xs font-bold uppercase tracking-wider text-neem">
                              MINI BRIEF PREVIEW
                            </p>
                            <p className="mt-1.5 flex items-center gap-1.5 font-ui text-xs text-cream/90">
                              <CheckSquare size={13} className="text-neem" /> 4 Confirmed
                            </p>
                            <p className="mt-1 flex items-center gap-1.5 font-ui text-xs text-cream/90">
                              <CheckSquare size={13} className="text-haldi" /> 3 Open Qs
                            </p>
                          </div>
                          <StampReveal delay={0.1}>
                            <ApprovedStamp
                              label="DRAFT READY"
                              color="#F2DF3F"
                              className="mt-3 h-7 w-24 text-[10px]"
                            />
                          </StampReveal>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <p className="mt-6 font-mono text-xs text-cream/70">
            Demo runs on sample text and illustrates the BriefReady workflow.
          </p>
        </div>
      </div>
    </section>
  );
};
