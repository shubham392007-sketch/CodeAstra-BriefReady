import React from "react";
import {
  AlertTriangle,
  Clock,
  GitCompareArrows,
  HelpCircle,
  MessageSquareWarning,
  Phone,
  Video,
} from "lucide-react";
import { motion } from "framer-motion";
import { SampleDataBadge, Sticker } from "@/components/brand/Sticker";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  ClientSmartphone,
  DeadlineCalendar,
  PaperClipObj,
  SpiralNotebook,
  StickyNoteStack,
  StopwatchTimer,
  WaterBottle,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const SAMPLE_MESSAGES = [
  { text: "Hey, I need a website for my business.", time: "11:24 AM", side: "left" },
  { text: "Something modern.", time: "11:26 AM", side: "right", vague: true },
  { text: "Payment should be included.", time: "11:27 AM", side: "left" },
  { text: "Maybe an admin panel too?", time: "11:30 AM", side: "right" },
  { text: "Let's discuss the details later.", time: "11:32 AM", side: "left" },
];

const PROBLEMS = [
  {
    icon: MessageSquareWarning,
    bg: "bg-rani",
    text: "Important details are buried in conversations.",
  },
  {
    icon: HelpCircle,
    bg: "bg-haldi",
    text: "Vague words create different interpretations.",
  },
  {
    icon: Clock,
    bg: "bg-mor",
    text: "Requirements change across messages.",
  },
  {
    icon: AlertTriangle,
    bg: "bg-taupe",
    text: "Missing information is discovered too late.",
  },
  {
    icon: GitCompareArrows,
    bg: "bg-kesari",
    text: "Conflicting instructions lead to rework.",
  },
];

export const ProblemSection: React.FC = () => {
  return (
    <section className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left: Chaotic Freelancer Desk Scene */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.55, ease: EASE_OUT }}
            className="relative lg:col-span-5"
          >
            {/* Floating messy freelancer objects */}
            <FloatingObject
              depth="foreground"
              floatDuration={5.4}
              floatY={7}
              baseRotate={12}
              mouseStrength={10}
              className="absolute -top-10 -right-4 hidden sm:block"
            >
              <ClientSmartphone badgeCount="9+" title="Urgent!" preview="One more small change..." className="h-32 w-20" />
            </FloatingObject>

            <FloatingObject
              depth="midground"
              floatDuration={6.2}
              floatY={6}
              baseRotate={-10}
              mouseStrength={8}
              className="absolute -bottom-8 -left-4 hidden sm:block"
            >
              <StickyNoteStack label="ASAP?" color="#FA5A00" className="h-16 w-16" />
            </FloatingObject>

            <div className="relative mx-auto max-w-[440px] -rotate-1 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-card">
              <div className="mb-4 flex items-center justify-between rounded-lg border-[1.5px] border-ink bg-ink px-4 py-3 text-cream">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full border border-cream/30 bg-neem font-display text-lg text-ink">
                    C
                  </div>
                  <div>
                    <p className="font-ui text-sm font-bold leading-tight">
                      Client
                    </p>
                    <p className="font-ui text-[11px] text-neem">Online</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-cream/80">
                  <Video size={16} aria-hidden="true" />
                  <Phone size={16} aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-3">
                {SAMPLE_MESSAGES.map((msg, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 12, scale: 0.96 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={VIEWPORT_ONCE}
                    transition={{
                      duration: 0.35,
                      delay: 0.15 + idx * 0.08,
                      ease: EASE_OUT,
                    }}
                    className={`flex ${
                      msg.side === "right" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[82%] rounded-lg border-[1.5px] border-ink px-3.5 py-2.5 shadow-sticker ${
                        msg.vague
                          ? "bg-haldi"
                          : msg.side === "right"
                          ? "bg-[#D7F7E3]"
                          : "bg-[#FBF8F2]"
                      }`}
                    >
                      <p className="font-ui text-[13.5px] font-medium text-ink">
                        {msg.text}
                      </p>
                      <p className="mt-1 text-right font-mono text-[10px] text-ink/55">
                        {msg.time}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border-[1.5px] border-dashed border-ink bg-[#FBF8F2] p-3">
                <DeadlineCalendar className="h-14 w-14 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="inline-block rounded bg-kesari px-2 py-0.5 font-ui text-[10px] font-bold uppercase text-ink">
                    DEADLINE REMINDER
                  </span>
                  <p className="mt-1 font-mono text-[11px] text-ink/80">
                    “Something modern” = 5 different guesses.
                  </p>
                </div>
                <PaperClipObj className="h-9 w-6 shrink-0" />
              </div>

              <div className="mt-4 flex items-center justify-between">
                <Sticker color="rani" rotate={-2}>
                  SAMPLE CLIENT CONVERSATION
                </Sticker>
                <SampleDataBadge />
              </div>
            </div>
          </motion.div>

          {/* Right: Heading + Problems + Desk Stationery */}
          <div className="relative lg:col-span-7">
            <FloatingObject
              depth="midground"
              floatDuration={6.6}
              floatY={6}
              baseRotate={8}
              mouseStrength={8}
              tooltip="Sprint Timer"
              className="absolute -top-6 right-0 hidden md:block"
            >
              <StopwatchTimer className="h-16 w-14" />
            </FloatingObject>
            <FloatingObject
              depth="midground"
              floatDuration={7.0}
              floatY={5}
              baseRotate={-6}
              mouseStrength={7}
              tooltip="Hydration Break"
              className="absolute -top-6 right-16 hidden lg:block"
            >
              <WaterBottle className="h-16 w-9" />
            </FloatingObject>

            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Sticker color="haldi" rotate={-3}>
                SOUND FAMILIAR?
              </Sticker>
              <Sticker color="mor" rotate={2}>
                LESS CONFUSION
              </Sticker>
              <SpiralNotebook className="h-12 w-10" />
            </div>

            <h2 className="font-display-tight text-[clamp(38px,5.2vw,72px)] leading-[0.98] text-ink">
              <MaskedLineReveal>
                YOUR CLIENT KNOWS WHAT THEY WANT.
              </MaskedLineReveal>
              <MaskedLineReveal delay={0.1}>
                THEY JUST DIDN&rsquo;T TELL YOU EVERYTHING.
              </MaskedLineReveal>
            </h2>

            <div className="mt-8 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {PROBLEMS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.text}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -3 }}
                    viewport={VIEWPORT_ONCE}
                    transition={{
                      duration: 0.45,
                      delay: 0.15 + idx * 0.07,
                      ease: EASE_OUT,
                    }}
                    className="flex items-start gap-3.5 rounded-lg border-[1.5px] border-ink bg-[#FBF8F2] p-4 shadow-sticker"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink ${item.bg}`}
                    >
                      <Icon size={18} strokeWidth={2.2} aria-hidden="true" />
                    </span>
                    <p className="font-body text-[15px] font-semibold leading-snug text-ink">
                      {item.text}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
