import React from "react";
import { motion } from "framer-motion";
import { Sticker } from "@/components/brand/Sticker";
import {
  ChecklistClipboard,
  DeadlineCalendar,
  PodcastMicrophone,
  ProjectFolder,
  SunglassesObj,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

const BENEFITS = [
  {
    title: "FEWER REVISIONS",
    desc: "Catch misunderstandings before they become expensive changes.",
    rot: -1,
    visual: <ChecklistClipboard className="h-16 w-14" />,
  },
  {
    title: "CLEARER SCOPE",
    desc: "Know what's included, what's uncertain and what's still undecided.",
    rot: 1,
    visual: <ProjectFolder className="h-14 w-20" />,
  },
  {
    title: "BETTER CONVERSATIONS",
    desc: "Ask clients specific questions instead of guessing what they meant.",
    rot: -1,
    visual: <DeadlineCalendar className="h-14 w-14" />,
  },
];

export const Benefits: React.FC = () => {
  return (
    <section className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="relative mb-12 text-center">
          <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
            <Sticker color="haldi" rotate={-3}>
              WHY BRIEFS MATTER
            </Sticker>
            <Sticker color="neem" rotate={2}>
              GOOD BRIEFS. BETTER BUILDS.
            </Sticker>
          </div>
          <h2 className="font-display-tight text-[clamp(40px,5.2vw,72px)] leading-[0.98] text-ink">
            <MaskedLineReveal>BETTER BRIEFS. FEWER SURPRISES.</MaskedLineReveal>
          </h2>
          <div className="mt-4 flex items-center justify-center gap-6">
            <PodcastMicrophone className="hidden h-14 w-12 sm:block" />
            <SunglassesObj className="hidden h-8 w-16 sm:block" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {BENEFITS.map((item, idx) => (
            <motion.article
              key={item.title}
              initial={{ opacity: 0, y: 24, rotate: item.rot }}
              whileInView={{ opacity: 1, y: 0, rotate: item.rot }}
              whileHover={{ rotate: 0, y: -4 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, delay: idx * 0.1, ease: EASE_OUT }}
              className="flex flex-col justify-between rounded-lg border-2 border-ink bg-taupe p-7 shadow-card"
            >
              <div>
                <div className="mb-5">{item.visual}</div>
                <h3 className="font-display text-4xl uppercase leading-none text-ink">
                  {item.title}
                </h3>
                <p className="mt-3 font-body text-base font-semibold leading-relaxed text-ink/90">
                  {item.desc}
                </p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
};
