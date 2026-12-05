import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  Code2,
  GitCompareArrows,
  Link2,
  Palette,
  Rocket,
  Sparkles,
  Users,
} from "lucide-react";
import { motion } from "framer-motion";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  CeramicCoffeeMug,
  ChecklistClipboard,
  ClientSmartphone,
  DeskLamp,
  MechanicalKeyboard,
  SpiralNotebook,
  StickyNoteStack,
  StudioHeadphones,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const WHO_WE_SERVE = [
  { icon: Briefcase, title: "Freelancers", desc: "Turn casual WhatsApp & email requests into clear scope before quoting.", bg: "bg-haldi" },
  { icon: Code2, title: "Independent Developers", desc: "Spot missing technical decisions and conflicting specs before coding.", bg: "bg-mor" },
  { icon: Palette, title: "Designers", desc: "Translate vague words like 'modern' into concrete questions.", bg: "bg-rani/75" },
  { icon: Users, title: "Software Agencies", desc: "Standardise client discovery across project managers and engineers.", bg: "bg-neem/80" },
  { icon: Sparkles, title: "Consultants", desc: "Keep every requirement tied back to what the client actually stated.", bg: "bg-cream-2" },
  { icon: Rocket, title: "Small Teams & Startups", desc: "Align founders, product, and engineering on one evidence-backed brief.", bg: "bg-taupe" },
];

export const AboutPage: React.FC = () => {
  return (
    <PageShell>
      <PageHero
        sticker="ABOUT BRIEFREADY"
        stickerColor="haldi"
        titleLines={["CLARITY BEFORE", "THE FIRST LINE", "OF CODE."]}
        subtitle="BriefReady is an AI-powered requirement intelligence platform built to help freelancers, developers, designers, and agencies turn messy client conversations into structured, evidence-backed project briefs."
        actions={
          <>
            <Link to="/#ask-demo" className="group br-btn br-btn-haldi h-12 px-6">
              <span>TRY SAMPLE DEMO</span>
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <Link to="/mission" className="br-btn br-btn-ghost h-12 px-6 bg-cream">
              <span>OUR MISSION</span>
            </Link>
          </>
        }
        visual={
          <div className="relative rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-5">
              <FloatingObject depth="foreground" floatDuration={5.5} floatY={6} baseRotate={-5} tooltip="Freelancer Desk">
                <DeskLamp className="h-24 w-20" />
              </FloatingObject>
              <FloatingObject depth="foreground" floatDuration={6.2} floatY={7} baseRotate={4} tooltip="Client Ping" interactiveTitle="Client Message" interactiveBody="“Need an app like Swiggy + admin panel + payment.”">
                <ClientSmartphone badgeCount="5" className="h-32 w-22" />
              </FloatingObject>
              <FloatingObject depth="midground" floatDuration={5.9} floatY={6} baseRotate={-4} tooltip="Project Notes" interactiveTitle="Discovery Notes" interactiveBody="Always confirm payment methods & delivery radius first.">
                <SpiralNotebook className="h-24 w-20" />
              </FloatingObject>
              <CeramicCoffeeMug className="h-20 w-20" />
              <StudioHeadphones className="h-20 w-20" />
            </div>
          </div>
        }
      />

      {/* Section 2: The Problem We Are Solving */}
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <Sticker color="kesari" rotate={-2} className="mb-4">
                THE PROBLEM WE ARE SOLVING
              </Sticker>
              <h2 className="font-display-tight text-[clamp(36px,4.8vw,64px)] leading-[0.98] text-ink">
                <MaskedLineReveal>SCATTERED REQUESTS</MaskedLineReveal>
                <MaskedLineReveal delay={0.08}>CREATE EXPENSIVE REWORK.</MaskedLineReveal>
              </h2>
              <p className="mt-4 font-body text-base font-semibold leading-relaxed text-ink/85">
                Most projects don&rsquo;t fail during coding—they drift before
                development even begins. Client requirements arrive fragmented
                across WhatsApp chats, email threads, PDFs, and screenshots.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
              {[
                "Important details get buried inside long chat threads.",
                "Vague expectations leave teams guessing what 'modern' or 'fast' means.",
                "Conflicting instructions across documents go unnoticed until late.",
                "Scope creep and repeated clarification slow down delivery.",
              ].map((item, idx) => (
                <motion.div
                  key={item}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={VIEWPORT_ONCE}
                  transition={{ duration: 0.4, delay: idx * 0.07, ease: EASE_OUT }}
                  className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-5 shadow-sticker"
                >
                  <span className="font-mono text-xs font-bold text-kesari">0{idx + 1}</span>
                  <p className="mt-2 font-body text-sm font-semibold text-ink">{item}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3 & 4: What Is BriefReady + Our Approach */}
      <section className="px-3 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-[1440px] rounded-[40px] sm:rounded-section border-2 border-ink bg-cream-2 px-6 py-14 sm:px-12 sm:py-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7">
              <Sticker color="neem" rotate={-2} className="mb-4">
                WHAT IS BRIEFREADY?
              </Sticker>
              <h2 className="font-display-tight text-[clamp(36px,4.8vw,64px)] leading-[0.98] text-ink">
                REQUIREMENT INTELLIGENCE THAT NEVER INVENTS SCOPE.
              </h2>
              <p className="mt-4 font-body text-base sm:text-lg font-semibold leading-relaxed text-ink/85">
                BriefReady converts unstructured client communication into
                structured, evidence-backed project briefs. Instead of silently
                filling in gaps with plausible guesses, it classifies every
                requirement into Confirmed, Unclear, Missing, or Conflicting.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  { title: "EXTRACT WHAT IS STATED", bg: "bg-neem" },
                  { title: "EXPOSE WHAT IS UNCERTAIN", bg: "bg-haldi" },
                  { title: "NEVER INVENT WHAT IS MISSING", bg: "bg-mor" },
                ].map((pillar) => (
                  <div
                    key={pillar.title}
                    className={`rounded-lg border-2 border-ink ${pillar.bg} p-4 shadow-sticker`}
                  >
                    <p className="font-display text-xl uppercase leading-tight text-ink">
                      {pillar.title}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-5 lg:col-span-5">
              <MechanicalKeyboard className="h-20 w-36" />
              <ChecklistClipboard className="h-28 w-24" />
              <StickyNoteStack label="Evidence" color="#F2DF3F" className="h-20 w-20" />
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Who We Serve */}
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="mb-10 text-center">
            <Sticker color="mor" rotate={-2} className="mb-4">
              WHO WE SERVE
            </Sticker>
            <h2 className="font-display-tight text-[clamp(38px,5vw,68px)] leading-[0.98] text-ink">
              BUILT FOR PEOPLE WHO BUILD FOR CLIENTS.
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WHO_WE_SERVE.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.article
                  key={item.title}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -4 }}
                  viewport={VIEWPORT_ONCE}
                  transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT }}
                  className={`rounded-lg border-2 border-ink ${item.bg} p-6 shadow-card`}
                >
                  <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg border-[1.5px] border-ink bg-[#FBF8F2]">
                    <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
                  </span>
                  <h3 className="font-display text-3xl uppercase text-ink">{item.title}</h3>
                  <p className="mt-2 font-body text-sm font-semibold text-ink/90">{item.desc}</p>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 6: What Makes Us Different */}
      <section className="py-10 pb-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="rounded-xl border-2 border-ink bg-jaali-dark p-8 sm:p-12 text-cream shadow-card">
            <Sticker color="haldi" rotate={-2} className="mb-4">
              WHAT MAKES US DIFFERENT
            </Sticker>
            <h2 className="font-display-tight text-[clamp(34px,4.5vw,58px)] leading-[0.98] text-cream">
              CLARITY OVER GUESSWORK.
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: Link2, title: "Evidence-Backed Requirements", desc: "Every extracted requirement links back to its source snippet." },
                { icon: Sparkles, title: "Transparent Uncertainty", desc: "Unclear and missing items are surfaced explicitly." },
                { icon: GitCompareArrows, title: "Conflict Detection", desc: "Contradictory statements across sources are flagged side by side." },
                { icon: Briefcase, title: "Structured Briefs", desc: "Review, edit, and organize requirements into actionable briefs." },
              ].map((diff) => {
                const Icon = diff.icon;
                return (
                  <div key={diff.title} className="rounded-lg border border-cream/20 bg-ink-2 p-5">
                    <Icon size={20} className="text-haldi mb-3" aria-hidden="true" />
                    <h3 className="font-display text-2xl uppercase text-cream">{diff.title}</h3>
                    <p className="mt-2 font-ui text-sm text-cream/80">{diff.desc}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-cream/15 pt-8">
              <p className="font-body text-lg font-semibold text-cream">
                Want to see how BriefReady handles a real-world request?
              </p>
              <Link to="/ai-transparency" className="group br-btn br-btn-haldi h-12 px-6">
                <span>EXPLORE AI TRANSPARENCY</span>
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
