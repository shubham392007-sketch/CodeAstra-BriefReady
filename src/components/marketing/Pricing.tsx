import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import { RotatingBadge } from "@/components/brand/RotatingBadge";
import {
  BriefcaseObj,
  CreditCardWallet,
  InvoiceSheet,
} from "@/components/brand/FreelancerObjects";
import { RupeeCoin } from "@/components/brand/BrandIllustrations";
import {
  EASE_OUT,
  EASE_SPRING,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

export const Pricing: React.FC = () => {
  const [waitlistJoined, setWaitlistJoined] = useState(false);

  return (
    <section id="pricing" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
          {/* Left Column */}
          <div className="lg:col-span-5">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Sticker color="mor" rotate={-3}>
                SIMPLE &amp; TRANSPARENT
              </Sticker>
              <Sticker color="haldi" rotate={2}>
                BUILT WITH CLARITY
              </Sticker>
            </div>
            <div className="flex items-start gap-4">
              <h2 className="font-display-tight text-[clamp(40px,5vw,68px)] leading-[0.98] text-ink">
                <MaskedLineReveal>GOOD PROJECTS START</MaskedLineReveal>
                <MaskedLineReveal delay={0.1}>WITH GOOD BRIEFS.</MaskedLineReveal>
              </h2>
              <div className="hidden sm:block shrink-0 pt-2">
                <RotatingBadge size={88} color="haldi" />
              </div>
            </div>
            <p className="mt-4 max-w-[440px] font-body text-base font-semibold leading-relaxed text-ink/85">
              Start with the core workflow at ₹0. Pro plans and team features
              are currently in development.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                "Four-state classification (Confirmed, Unclear, Missing, Conflicting)",
                "Evidence-backed traceability to your source text",
                "Structured project briefs you can review and edit",
              ].map((pt) => (
                <li
                  key={pt}
                  className="flex items-center gap-3 font-ui text-sm font-semibold text-ink"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-neem">
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex items-center gap-4">
              <motion.div
                initial={{ opacity: 0, x: -18 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.5, ease: EASE_OUT }}
              >
                <InvoiceSheet className="h-20 w-16 -rotate-3" />
              </motion.div>
              <motion.div
                initial={{ opacity: 0, scale: 0.7 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.45, delay: 0.15, ease: EASE_SPRING }}
              >
                <RupeeCoin className="h-12 w-12" />
              </motion.div>
              <BriefcaseObj className="h-14 w-16 rotate-3" />
              <CreditCardWallet className="hidden h-14 w-16 -rotate-3 sm:block" />
            </div>
          </div>

          {/* Right Column: Two Dark Kajal Cards */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="flex flex-col justify-between rounded-lg border-2 border-ink bg-jaali-dark p-7 text-cream shadow-card"
            >
              <div>
                <span className="font-ui text-xs font-bold uppercase tracking-wider text-haldi">
                  STARTER WORKFLOW
                </span>
                <h3 className="mt-2 font-display text-5xl uppercase text-cream">
                  FREE
                </h3>
                <p className="mt-2 font-display text-4xl text-haldi">₹0</p>
                <p className="mt-1 font-ui text-xs text-cream/70">
                  No card required
                </p>

                <hr className="my-5 border-cream/20" />

                <ul className="space-y-3 font-ui text-sm text-cream/90">
                  {[
                    "Access to the basic BriefReady workflow",
                    "Limited project usage",
                    "Core requirement clarity features",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neem text-ink">
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to="/app/dashboard"
                className="group br-btn br-btn-neem mt-8 h-12 w-full shadow-btn-soft"
              >
                <span>START A BRIEF</span>
                <ArrowRight
                  size={16}
                  className="transition-transform duration-150 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
            </motion.article>

            <motion.article
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.5, delay: 0.1, ease: EASE_OUT }}
              className="truck-art-border flex flex-col justify-between rounded-lg bg-jaali-dark p-7 text-cream shadow-card"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-ui text-xs font-bold uppercase tracking-wider text-rani">
                    FOR TEAMS &amp; AGENCIES
                  </span>
                  <span className="rounded-md border border-ink bg-haldi px-2.5 py-0.5 font-ui text-[10px] font-bold uppercase text-ink">
                    COMING SOON
                  </span>
                </div>

                <h3 className="mt-2 font-display text-5xl uppercase text-cream">
                  PRO
                </h3>
                <p className="mt-2 font-display text-3xl text-mor">
                  PRICING TBA
                </p>
                <p className="mt-1 font-ui text-xs text-cream/70">
                  Indian ₹ pricing &amp; GST invoices planned
                </p>

                <hr className="my-5 border-cream/20" />

                <ul className="space-y-3 font-ui text-sm text-cream/90">
                  {[
                    "Expanded project & source capacity",
                    "Team review & shared clarification workflows",
                    "Priority early-access onboarding",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mor text-ink">
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setWaitlistJoined(true)}
                className="group br-btn br-btn-mor mt-8 h-12 w-full shadow-btn-soft"
              >
                <span>
                  {waitlistJoined
                    ? "INTEREST NOTED (PREVIEW)"
                    : "REQUEST EARLY ACCESS"}
                </span>
                {!waitlistJoined && (
                  <ArrowRight
                    size={16}
                    className="transition-transform duration-150 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                )}
              </button>
            </motion.article>
          </div>
        </div>
      </div>
    </section>
  );
};
