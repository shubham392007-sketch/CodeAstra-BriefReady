import React, { useState } from "react";
import {
  CheckCircle2,
  Copy,
  FileText,
  LayoutDashboard,
  MessageSquareQuote,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  SampleDataBadge,
  StatusBadge,
  Sticker,
} from "@/components/brand/Sticker";
import { FloatingObject } from "@/components/brand/FloatingObject";
import {
  PaperClipObj,
  SpiralNotebook,
  StickyNoteStack,
  WoodenPencil,
} from "@/components/brand/FreelancerObjects";
import {
  EASE_OUT,
  MaskedLineReveal,
} from "@/components/brand/MotionPrimitives";

type PreviewTabId = "dashboard" | "workspace" | "clarifications" | "studio";

const TABS: {
  id: PreviewTabId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "dashboard", label: "Dashboard — Project Overview", icon: LayoutDashboard },
  { id: "workspace", label: "Requirement Intelligence Workspace", icon: Sparkles },
  { id: "clarifications", label: "Clarification Centre", icon: MessageSquareQuote },
  { id: "studio", label: "Brief Studio", icon: FileText },
];

export const ProductPreview: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTabId>("workspace");

  return (
    <section
      id="product-preview"
      className="px-3 sm:px-6 lg:px-10 py-8"
    >
      <div className="relative mx-auto max-w-[1440px] overflow-hidden rounded-[40px] sm:rounded-section border-2 border-ink bg-cream-2 px-5 py-14 sm:px-10 sm:py-20 lg:px-14">
        {/* Desk stationery framing the product UI without obscuring it */}
        <FloatingObject
          depth="midground"
          floatDuration={6.4}
          floatY={6}
          baseRotate={-8}
          mouseStrength={8}
          className="pointer-events-none absolute top-10 left-8 hidden lg:block"
        >
          <SpiralNotebook className="h-20 w-18" />
        </FloatingObject>

        <FloatingObject
          depth="midground"
          floatDuration={5.9}
          floatY={6}
          baseRotate={12}
          mouseStrength={8}
          className="pointer-events-none absolute top-12 right-10 hidden lg:block"
        >
          <StickyNoteStack label="v2 Brief" color="#8FCDEE" className="h-16 w-16" />
        </FloatingObject>

        <div className="relative mx-auto max-w-[820px] text-center">
          <Sticker color="haldi" rotate={-3} className="mb-4">
            TAKE A LOOK INSIDE
          </Sticker>
          <h2 className="font-display-tight text-[clamp(38px,5.2vw,72px)] leading-[0.98] text-ink">
            <MaskedLineReveal>A CLEARER WAY TO THINK</MaskedLineReveal>
            <MaskedLineReveal delay={0.1}>ABOUT EVERY PROJECT.</MaskedLineReveal>
          </h2>
          <p className="mt-3 font-body text-base font-semibold text-ink/80">
            Illustrative interface previews designed for calm, focused requirement review.
          </p>
        </div>

        {/* Interactive Tab Strip */}
        <div
          role="tablist"
          aria-label="Product interface previews"
          className="relative mt-10 flex flex-wrap items-center justify-center gap-2.5"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-2 rounded-full border-[1.5px] border-ink px-4 py-2.5 font-ui text-xs sm:text-[13px] font-semibold uppercase tracking-wide transition-colors ${
                  isActive
                    ? "text-ink shadow-btn"
                    : "bg-[#FBF8F2] text-ink hover:bg-cream"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="preview-active-tab"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute inset-0 -z-0 rounded-full bg-haldi"
                  />
                )}
                <Icon size={15} className="relative z-10" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Preview Frame */}
        <div className="relative mt-8">
          <FloatingObject
            depth="foreground"
            floatDuration={5.4}
            floatY={5}
            baseRotate={-14}
            mouseStrength={7}
            className="pointer-events-none absolute -bottom-5 left-6 z-20 hidden lg:block"
          >
            <WoodenPencil className="h-6 w-20" />
          </FloatingObject>
          <FloatingObject
            depth="foreground"
            floatDuration={6.1}
            floatY={5}
            baseRotate={14}
            mouseStrength={7}
            className="pointer-events-none absolute -top-5 right-8 z-20 hidden lg:block"
          >
            <PaperClipObj className="h-10 w-7" />
          </FloatingObject>

          <div className="rounded-xl border-2 border-ink bg-[#FBF8F2] p-4 sm:p-6 shadow-card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink pb-3">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full border border-ink bg-kesari" />
                <span className="h-3 w-3 rounded-full border border-ink bg-haldi" />
                <span className="h-3 w-3 rounded-full border border-ink bg-neem" />
                <span className="ml-2 font-mono text-xs font-semibold text-ink/70">
                  Illustrative UI Preview —{" "}
                  {TABS.find((t) => t.id === activeTab)?.label}
                </span>
              </div>
              <SampleDataBadge />
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="min-h-[340px]"
              >
                {activeTab === "dashboard" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-3xl uppercase text-ink">
                          PROJECT OVERVIEW
                        </h3>
                        <p className="font-ui text-xs text-ink/70">
                          Sample workspace snapshot across active client briefs
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                      {[
                        { label: "Active Projects", val: "4", bg: "bg-cream" },
                        { label: "Confirmed Reqs", val: "48", bg: "bg-neem/30" },
                        { label: "Open Questions", val: "14", bg: "bg-mor/35" },
                        { label: "Conflicts Flagged", val: "3", bg: "bg-kesari/25" },
                      ].map((kpi) => (
                        <div
                          key={kpi.label}
                          className={`rounded-lg border-[1.5px] border-ink ${kpi.bg} p-4`}
                        >
                          <p className="font-display text-4xl text-ink">{kpi.val}</p>
                          <p className="mt-1 font-ui text-xs font-semibold uppercase text-ink/75">
                            {kpi.label}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-lg border-[1.5px] border-ink bg-cream p-4">
                      <div className="grid grid-cols-12 gap-2 border-b border-ink/20 pb-2 font-ui text-[11px] font-bold uppercase text-ink/60">
                        <span className="col-span-5">Sample Project</span>
                        <span className="col-span-3">Sources</span>
                        <span className="col-span-4">Readiness</span>
                      </div>
                      {[
                        { name: "Kirana Delivery App", src: "WhatsApp + PDF", pct: "68%" },
                        { name: "Clinic Booking Portal", src: "Email + Notes", pct: "80%" },
                      ].map((row) => (
                        <div
                          key={row.name}
                          className="grid grid-cols-12 items-center gap-2 py-3 border-b border-ink/10 last:border-none font-ui text-sm"
                        >
                          <span className="col-span-5 font-semibold text-ink">
                            {row.name}
                          </span>
                          <span className="col-span-3 text-xs text-ink/70">
                            {row.src}
                          </span>
                          <span className="col-span-4 flex items-center gap-2">
                            <span className="h-3 w-full max-w-[140px] overflow-hidden rounded-full border border-ink bg-cream-2">
                              <span
                                style={{ width: row.pct }}
                                className="block h-full bg-neem"
                              />
                            </span>
                            <span className="font-mono text-xs font-bold">
                              {row.pct}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "workspace" && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3.5 lg:col-span-4">
                      <p className="mb-2.5 font-ui text-xs font-bold uppercase text-ink/70">
                        A. Sources
                      </p>
                      <div className="space-y-2 font-ui text-xs">
                        <div className="rounded-md border border-ink bg-[#FBF8F2] p-2.5">
                          <p className="font-mono font-bold text-ink">
                            whatsapp_export.txt
                          </p>
                          <p className="mt-1 text-ink/80">
                            “Need{" "}
                            <mark className="ev-mark-confirmed">
                              COD and UPI checkout
                            </mark>{" "}
                            for local orders.”
                          </p>
                        </div>
                        <div className="rounded-md border border-ink bg-[#FBF8F2] p-2.5">
                          <p className="font-mono font-bold text-ink">
                            scope_v1.pdf (p.2)
                          </p>
                          <p className="mt-1 text-ink/80">
                            “<mark className="ev-mark-conflicting">Prepaid only</mark> for
                            first 3 months.”
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3.5 lg:col-span-4">
                      <p className="mb-2.5 font-ui text-xs font-bold uppercase text-ink/70">
                        B. Extracted Requirements
                      </p>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between rounded-md border border-ink bg-[#FBF8F2] p-2.5">
                          <span className="font-ui text-xs font-semibold">
                            UPI checkout support
                          </span>
                          <StatusBadge state="confirmed" size="sm" />
                        </div>
                        <div className="flex items-center justify-between rounded-md border border-ink bg-[#FBF8F2] p-2.5">
                          <span className="font-ui text-xs font-semibold">
                            Cash on Delivery rule
                          </span>
                          <StatusBadge state="conflicting" size="sm" />
                        </div>
                        <div className="flex items-center justify-between rounded-md border border-dashed border-ink bg-[#FBF8F2] p-2.5">
                          <span className="font-ui text-xs font-semibold">
                            Delivery radius (km)
                          </span>
                          <StatusBadge state="missing" size="sm" />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3.5 lg:col-span-4">
                      <p className="mb-2.5 font-ui text-xs font-bold uppercase text-ink/70">
                        C. Evidence &amp; Provenance
                      </p>
                      <div className="rounded-md border border-ink bg-[#FBF8F2] p-3">
                        <span className="rounded-full border border-ink bg-kesari px-2 py-0.5 font-ui text-[10px] font-bold uppercase">
                          CONFLICTING
                        </span>
                        <p className="mt-2 font-ui text-xs font-semibold text-ink">
                          Cash on Delivery rule
                        </p>
                        <p className="mt-1.5 font-mono text-[11px] text-ink/75">
                          WhatsApp ¶12 allows COD, while scope_v1.pdf p.2 specifies
                          prepaid only.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "clarifications" && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-7">
                      {[
                        {
                          p: "HIGH",
                          q: "Should Cash on Delivery be enabled at launch or prepaid UPI only?",
                          tag: "Resolves Conflict R-02",
                        },
                        {
                          p: "HIGH",
                          q: "What is the maximum delivery radius in kilometres from the store?",
                          tag: "Fills Missing R-05",
                        },
                        {
                          p: "MED",
                          q: "What does 'modern look' mean — any reference apps you like?",
                          tag: "Clarifies R-08",
                        },
                      ].map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border-[1.5px] border-ink bg-cream p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`rounded-full border border-ink px-2 py-0.5 font-ui text-[10px] font-bold ${
                                item.p === "HIGH" ? "bg-kesari" : "bg-haldi"
                              }`}
                            >
                              {item.p} PRIORITY
                            </span>
                            <span className="font-mono text-[11px] text-ink/70">
                              {item.tag}
                            </span>
                          </div>
                          <p className="mt-2 font-ui text-sm font-semibold text-ink">
                            {item.q}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-lg border-[1.5px] border-ink bg-cream-2 p-4 lg:col-span-5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-ui text-xs font-bold uppercase text-ink">
                          Draft Client Message
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-haldi px-2.5 py-0.5 font-ui text-[10px] font-bold">
                          <Copy size={11} /> COPY LIST
                        </span>
                      </div>
                      <div className="rounded-md border border-ink bg-[#FBF8F2] p-3 font-mono text-xs leading-relaxed text-ink">
                        Hi! Before we start building, could you please confirm:
                        <br />
                        1. COD vs Prepaid UPI at launch?
                        <br />
                        2. Delivery radius in km?
                        <br />
                        3. 1–2 reference apps for UI direction?
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "studio" && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3.5 lg:col-span-4">
                      <p className="mb-2 font-ui text-xs font-bold uppercase text-ink/70">
                        Brief Outline
                      </p>
                      <ul className="space-y-1.5 font-ui text-xs font-semibold">
                        {[
                          { t: "1. Project Overview", ok: true },
                          { t: "2. Core Features", ok: true },
                          { t: "3. Payment & Checkout", ok: false },
                          { t: "4. Deliverables & Timeline", ok: true },
                          { t: "5. Open Questions", ok: false },
                        ].map((sec) => (
                          <li
                            key={sec.t}
                            className="flex items-center justify-between rounded-md border border-ink/20 bg-[#FBF8F2] px-2.5 py-1.5"
                          >
                            <span>{sec.t}</span>
                            <CheckCircle2
                              size={13}
                              className={sec.ok ? "text-neem" : "text-kesari"}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-lg border-[1.5px] border-ink bg-[#FFFFFF] p-5 lg:col-span-8">
                      <div className="border-b-4 border-haldi pb-2">
                        <h3 className="font-display text-2xl uppercase text-ink">
                          KIRANA DELIVERY APP — PROJECT BRIEF
                        </h3>
                      </div>
                      <div className="mt-4 space-y-3 font-ui text-sm text-ink">
                        <div className="border-l-4 border-neem pl-3">
                          <p className="font-bold">Objective (Confirmed)</p>
                          <p className="text-xs text-ink/80">
                            Enable neighbourhood customers to order groceries online
                            with OTP login and local delivery tracking.
                          </p>
                        </div>
                        <div className="border-l-4 border-mor pl-3">
                          <p className="font-bold">Open Decisions [TBD]</p>
                          <p className="text-xs text-ink/80">
                            COD vs Prepaid UPI launch rule; delivery radius limit.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};
