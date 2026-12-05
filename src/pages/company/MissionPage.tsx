import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, MessageSquare } from "lucide-react";
import { motion } from "framer-motion";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import {
  ChecklistClipboard,
  ClientSmartphone,
  ProjectFolder,
  RubberStampObj,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";
import {
  ColourWipeHighlight,
  EASE_OUT,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const PRINCIPLES = [
  { num: "01", title: "CLARITY OVER ASSUMPTIONS", desc: "Never treat an implied guess as an agreed requirement.", bg: "bg-haldi" },
  { num: "02", title: "EVIDENCE OVER GUESSWORK", desc: "Every confirmed requirement must point to real source text.", bg: "bg-neem" },
  { num: "03", title: "TRANSPARENCY OVER FALSE CONFIDENCE", desc: "Surface what is unclear, missing, or conflicting right away.", bg: "bg-mor" },
  { num: "04", title: "HUMAN CONTROL OVER BLIND AUTOMATION", desc: "Professionals review, edit, and approve every interpretation.", bg: "bg-rani/75" },
  { num: "05", title: "BETTER DOCUMENTATION FOR BETTER COLLABORATION", desc: "Clear briefs protect both the client and the builder.", bg: "bg-cream-2" },
];

export const MissionPage: React.FC = () => {
  return (
    <PageShell>
      <PageHero
        sticker="OUR MISSION"
        stickerColor="neem"
        titleLines={["END THE GUESSWORK", "BEFORE THE BUILD", "EVEN BEGINS."]}
        subtitle="We believe project communication should never rely on reading between the lines. BriefReady exists to make requirement clarity the standard first step of every project."
        actions={
          <Link to="/about" className="group br-btn br-btn-haldi h-12 px-6">
            <span>ABOUT BRIEFREADY</span>
            <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
          </Link>
        }
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2 rounded-lg border-[1.5px] border-ink bg-[#FBF8F2] p-3.5 flex-1">
                <span className="font-mono text-[10px] font-bold text-kesari uppercase">MESSY INPUT</span>
                <div className="flex items-center gap-2">
                  <ClientSmartphone badgeCount="8" className="h-16 w-11 shrink-0" />
                  <StickyNoteStack label="ASAP?" color="#F2DF3F" className="h-14 w-14 shrink-0" />
                </div>
              </div>
              <ArrowRight size={24} strokeWidth={2.5} className="shrink-0" />
              <div className="space-y-2 rounded-lg border-[1.5px] border-ink bg-[#FFFFFF] p-3.5 flex-1">
                <span className="font-mono text-[10px] font-bold text-neem uppercase">CLEAR BRIEF</span>
                <div className="flex items-center gap-2">
                  <ChecklistClipboard className="h-16 w-14 shrink-0" />
                  <ProjectFolder className="h-14 w-16 shrink-0" />
                </div>
              </div>
            </div>
          </div>
        }
      />

      {/* Core Philosophy Banner */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="rounded-xl border-2 border-ink bg-ink px-6 py-12 text-center text-cream shadow-card sm:px-12 sm:py-16">
            <Sticker color="haldi" rotate={-2} className="mb-5">
              OUR CORE PHILOSOPHY
            </Sticker>
            <h2 className="font-display-tight text-[clamp(34px,4.8vw,64px)] leading-[1.04]">
              EXTRACT WHAT IS STATED. EXPOSE WHAT IS UNCERTAIN.{" "}
              <ColourWipeHighlight colorClass="bg-haldi" className="text-ink">
                NEVER INVENT WHAT IS MISSING.
              </ColourWipeHighlight>
            </h2>
          </div>
        </div>
      </section>

      {/* Five Principles */}
      <section className="py-8 sm:py-16">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="mb-10">
            <Sticker color="mor" rotate={-2} className="mb-4">
              OUR PRINCIPLES
            </Sticker>
            <h2 className="font-display-tight text-[clamp(36px,4.8vw,64px)] leading-[0.98] text-ink">
              FIVE BELIEFS THAT GUIDE OUR PRODUCT.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {PRINCIPLES.map((p, idx) => (
              <motion.div
                key={p.num}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT }}
                className={`rounded-lg border-2 border-ink ${p.bg} p-6 shadow-card`}
              >
                <span className="font-mono text-xs font-bold text-ink/70">{p.num}</span>
                <h3 className="mt-2 font-display text-2xl sm:text-3xl uppercase text-ink">
                  {p.title}
                </h3>
                <p className="mt-2 font-body text-sm font-semibold text-ink/90">{p.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Future Vision & Collaboration */}
      <section className="py-12 pb-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border-2 border-ink bg-cream-2 p-8 shadow-card">
              <Sticker color="haldi" rotate={-2} className="mb-4">
                THE FUTURE OF REQUIREMENTS
              </Sticker>
              <h3 className="font-display text-3xl sm:text-4xl uppercase text-ink">
                FROM CHAT CHAOS TO SHARED UNDERSTANDING.
              </h3>
              <p className="mt-3 font-body text-base font-semibold leading-relaxed text-ink/85">
                Clients shouldn&rsquo;t need to write formal PRDs to get great
                software built. They should be able to share thoughts naturally
                while professionals have the tools to structure, verify, and
                clarify every detail before work begins.
              </p>
            </div>

            <div className="rounded-xl border-2 border-ink bg-[#FBF8F2] p-8 shadow-card flex flex-col justify-between">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <Sticker color="neem" rotate={2}>
                    BETTER COLLABORATION
                  </Sticker>
                  <RubberStampObj className="h-12 w-12" />
                </div>
                <ul className="space-y-3 font-ui text-sm font-semibold text-ink">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 size={18} className="text-neem shrink-0 mt-0.5" />
                    <span>Specific clarification questions instead of vague back-and-forth</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <MessageSquare size={18} className="text-kesari shrink-0 mt-0.5" />
                    <span>Shared visibility into what is confirmed vs still undecided</span>
                  </li>
                </ul>
              </div>
              <Link to="/#ask-demo" className="group br-btn br-btn-haldi mt-6 h-12 w-full sm:w-max px-6">
                <span>SEE BRIEFREADY IN ACTION</span>
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
