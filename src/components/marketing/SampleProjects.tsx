import React, { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  SampleDataBadge,
  StatusBadge,
  Sticker,
} from "@/components/brand/Sticker";
import { SampleProjectScene } from "@/components/brand/BrandIllustrations";
import {
  ChecklistClipboard,
  ClientSmartphone,
  DSLRCamera,
  DeadlineCalendar,
  SpiralNotebook,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
  VIEWPORT_ONCE,
} from "@/components/brand/MotionPrimitives";

interface SampleProject {
  id: "kirana" | "wedding" | "clinic" | "jewellery" | "school";
  title: string;
  shortDesc: string;
  bg: string;
  objectBadge: React.ReactNode;
  counts: { confirmed: number; unclear: number; missing: number; conflicting: number };
  sources: string[];
  objective: string;
  highlights: { title: string; state: "confirmed" | "unclear" | "missing" | "conflicting"; note: string }[];
  openQuestions: string[];
}

const SAMPLE_PROJECTS: SampleProject[] = [
  {
    id: "kirana",
    title: "Kirana Delivery App",
    shortDesc: "Hyperlocal grocery ordering with OTP login, UPI checkout, and slot delivery.",
    bg: "bg-haldi",
    objectBadge: <ClientSmartphone badgeCount="2" title="Order" preview="OTP + slot" className="h-12 w-8" />,
    counts: { confirmed: 12, unclear: 4, missing: 3, conflicting: 2 },
    sources: ["WhatsApp chat export (38 msgs)", "store_requirements.pdf"],
    objective: "Allow neighbourhood shoppers to browse daily essentials and schedule doorstep delivery.",
    highlights: [
      { title: "Phone OTP customer login", state: "confirmed", note: "Stated in WhatsApp ¶4" },
      { title: "Fast checkout & modern UI", state: "unclear", note: "Needs reference & step count" },
      { title: "Delivery radius & minimum order", state: "missing", note: "Not mentioned in any source" },
      { title: "COD vs Prepaid UPI at launch", state: "conflicting", note: "Chat allows COD; PDF says prepaid only" },
    ],
    openQuestions: [
      "Should Cash on Delivery be enabled at launch or prepaid UPI only?",
      "What is the delivery radius (in km) from your store?",
    ],
  },
  {
    id: "wedding",
    title: "Wedding Planner Website",
    shortDesc: "Portfolio showcase, enquiry flow, and vendor coordination brief.",
    bg: "bg-rani/75",
    objectBadge: <DSLRCamera className="h-10 w-12" />,
    counts: { confirmed: 9, unclear: 5, missing: 4, conflicting: 1 },
    sources: ["Client email thread", "reference_notes.txt"],
    objective: "Showcase past wedding galleries and capture qualified leads with date & city.",
    highlights: [
      { title: "Photo & video gallery by event type", state: "confirmed", note: "Email #1 ¶2" },
      { title: "Interactive budget calculator", state: "unclear", note: "Unclear if rough range or itemized" },
      { title: "CRM / WhatsApp lead routing", state: "missing", note: "No destination specified" },
      { title: "Bilingual Hindi + English copy", state: "conflicting", note: "Email #1 says English only; #3 asks for Hindi" },
    ],
    openQuestions: [
      "Do you need Hindi copy for launch or English only in phase 1?",
      "Where should enquiry form submissions be delivered?",
    ],
  },
  {
    id: "clinic",
    title: "Clinic Booking Portal",
    shortDesc: "Doctor slot booking, appointment reminders, and patient intake details.",
    bg: "bg-mor",
    objectBadge: <DeadlineCalendar className="h-11 w-11" />,
    counts: { confirmed: 14, unclear: 3, missing: 3, conflicting: 1 },
    sources: ["Clinic brief PDF", "WhatsApp voice summary"],
    objective: "Let patients book 15-minute consultation slots and receive WhatsApp confirmations.",
    highlights: [
      { title: "Doctor-wise slot calendar", state: "confirmed", note: "PDF p.1" },
      { title: "Rescheduling & cancellation window", state: "missing", note: "Cutoff hours not decided" },
      { title: "Online consultation fee payment", state: "unclear", note: "Partial vs full advance unclear" },
      { title: "Walk-in queue sync", state: "conflicting", note: "PDF says manual; chat asks for live sync" },
    ],
    openQuestions: [
      "What is the cancellation cutoff window before an appointment?",
      "Do patients pay the full consultation fee online or at the desk?",
    ],
  },
  {
    id: "jewellery",
    title: "D2C Jewellery Store",
    shortDesc: "Product catalogue with metal/size variants, custom engraving, and checkout.",
    bg: "bg-neem/80",
    objectBadge: <SpiralNotebook className="h-11 w-10" />,
    counts: { confirmed: 11, unclear: 6, missing: 2, conflicting: 2 },
    sources: ["Founder deck PDF", "WhatsApp group chat"],
    objective: "Launch a direct-to-consumer storefront for silver & gold-plated jewellery.",
    highlights: [
      { title: "Ring size & finish variant selector", state: "confirmed", note: "Deck slide 4" },
      { title: "Custom engraving preview", state: "unclear", note: "Character limit & font not defined" },
      { title: "Return & exchange policy page", state: "missing", note: "Policy rules not provided" },
      { title: "Launch date target", state: "conflicting", note: "Deck says 8 weeks; chat says Diwali" },
    ],
    openQuestions: [
      "What is the maximum character limit for custom engraving?",
      "What is the return window for custom-engraved items?",
    ],
  },
  {
    id: "school",
    title: "School ERP",
    shortDesc: "Attendance, fee receipts, parent notices, and role-based staff access.",
    bg: "bg-taupe",
    objectBadge: <ChecklistClipboard className="h-11 w-9" />,
    counts: { confirmed: 16, unclear: 4, missing: 5, conflicting: 2 },
    sources: ["RFP document.docx", "Principal meeting notes"],
    objective: "Digitise daily student attendance, fee reminders, and parent circulars.",
    highlights: [
      { title: "Class-wise daily attendance", state: "confirmed", note: "RFP section 2.1" },
      { title: "GST-compliant fee receipt format", state: "unclear", note: "Template fields not attached" },
      { title: "Data migration from Excel", state: "missing", note: "Student record format not shared" },
      { title: "Parent login method", state: "conflicting", note: "RFP says email; notes say mobile OTP" },
    ],
    openQuestions: [
      "Will parents log in with mobile OTP or school-issued email?",
      "Can you share a sample of your current Excel student roster?",
    ],
  },
];

export const SampleProjects: React.FC = () => {
  const [selected, setSelected] = useState<SampleProject | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    if (selected) {
      window.addEventListener("keydown", onKeyDown);
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [selected]);

  return (
    <section id="sample-projects" className="py-16 sm:py-24 lg:py-28">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-12 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Sticker color="kesari" rotate={-3} className="mb-4">
              SEE IT IN ACTION
            </Sticker>
            <h2 className="font-display-tight max-w-[780px] text-[clamp(38px,5.2vw,72px)] leading-[0.98] text-ink">
              <MaskedLineReveal>DIFFERENT PROJECTS.</MaskedLineReveal>
              <MaskedLineReveal delay={0.1}>SAME NEED FOR CLARITY.</MaskedLineReveal>
            </h2>
          </div>
          <SampleDataBadge />
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {SAMPLE_PROJECTS.map((project, idx) => (
            <motion.article
              key={project.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{ y: -5 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, delay: idx * 0.08, ease: EASE_OUT }}
              className={`group flex flex-col justify-between rounded-lg border-2 border-ink ${project.bg} p-6 shadow-card`}
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {project.objectBadge}
                    <span className="font-mono text-xs font-bold uppercase text-ink/70">
                      SAMPLE 0{idx + 1}
                    </span>
                  </div>
                  <SampleDataBadge />
                </div>

                <div className="mb-4 overflow-hidden rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5">
                  <div className="transition-transform duration-200 group-hover:scale-[1.04]">
                    <SampleProjectScene kind={project.id} className="h-20 w-full" />
                  </div>
                </div>

                <h3 className="font-display text-3xl uppercase leading-[1.02] text-ink">
                  {project.title}
                </h3>
                <p className="mt-2 font-body text-[15px] font-semibold leading-snug text-ink/90">
                  {project.shortDesc}
                </p>
              </div>

              <div className="mt-6">
                <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-md border-[1.5px] border-ink bg-[#FBF8F2] p-2.5 font-mono text-[11px] font-semibold">
                  <span>✓ {project.counts.confirmed} Confirmed</span>
                  <span>? {project.counts.unclear} Unclear</span>
                  <span>◌ {project.counts.missing} Missing</span>
                  <span>⚡ {project.counts.conflicting} Conflicting</span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(project)}
                  className="group/btn br-btn br-btn-dark h-10 w-full"
                >
                  <span>VIEW SAMPLE</span>
                  <ArrowRight
                    size={15}
                    strokeWidth={2.2}
                    className="transition-transform duration-150 group-hover/btn:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </motion.article>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-cream/80 p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sample-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.98 }}
              transition={{ duration: 0.25, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90vh] w-full max-w-[680px] overflow-y-auto rounded-xl border-2 border-ink bg-[#FBF8F2] p-6 sm:p-8 shadow-card"
            >
              <div className="flex items-start justify-between gap-4 border-b-[1.5px] border-ink pb-4">
                <div>
                  <SampleDataBadge className="mb-2" />
                  <h3
                    id="sample-modal-title"
                    className="font-display text-3xl sm:text-4xl uppercase text-ink"
                  >
                    {selected.title}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-ink/70">
                    Illustrative sources: {selected.sources.join(" • ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close sample project modal"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-haldi text-ink shadow-sticker"
                >
                  <X size={18} strokeWidth={2.5} />
                </button>
              </div>

              <div className="mt-5 space-y-5">
                <div>
                  <p className="font-ui text-xs font-bold uppercase tracking-wider text-ink/60">
                    PROJECT OBJECTIVE (SAMPLE)
                  </p>
                  <p className="mt-1 font-body text-base font-semibold text-ink">
                    {selected.objective}
                  </p>
                </div>

                <div>
                  <p className="mb-2.5 font-ui text-xs font-bold uppercase tracking-wider text-ink/60">
                    REQUIREMENT BREAKDOWN
                  </p>
                  <div className="space-y-2">
                    {selected.highlights.map((h) => (
                      <div
                        key={h.title}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border-[1.5px] border-ink bg-cream p-3"
                      >
                        <div>
                          <p className="font-ui text-sm font-semibold text-ink">
                            {h.title}
                          </p>
                          <p className="font-mono text-[11px] text-ink/70">
                            {h.note}
                          </p>
                        </div>
                        <StatusBadge state={h.state} size="sm" />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border-[1.5px] border-ink bg-haldi/35 p-4">
                  <p className="font-ui text-xs font-bold uppercase tracking-wider text-ink">
                    SUGGESTED CLARIFICATION QUESTIONS
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 font-ui text-sm font-medium text-ink">
                    {selected.openQuestions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
