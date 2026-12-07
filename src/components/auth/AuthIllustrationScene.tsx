import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { AuthMode } from "@/pages/auth/AuthPage";
import {
  ClientSmartphoneSvg,
  FreelancerHeadphonesSvg,
  FreelancerLaptopSvg,
} from "@/components/auth/illustrations/FreelancerDevices";
import {
  DeadlineCalendarSvg,
  FreelancerInvoiceSvg,
  ProjectFolderSvg,
} from "@/components/auth/illustrations/FreelancerPaperwork";
import {
  CoffeeMugSvg,
  MechanicalPencilSvg,
  PortfolioBoardSvg,
} from "@/components/auth/illustrations/FreelancerStudioGear";
import { cn } from "@/lib/utils";

export type AuthFocusedField =
  | "name"
  | "email"
  | "password"
  | "confirm"
  | null;

interface AuthIllustrationSceneProps {
  mode: AuthMode;
  focusedField: AuthFocusedField;
  isSubmitting: boolean;
}

/** Custom hand-drawn editorial paperclip SVG */
const PaperClipSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 36 64"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M12 16V44C12 50.6274 17.3726 56 24 56C30.6274 56 32 50.6274 32 44V14C32 7.37258 26.6274 2 20 2C13.3726 2 8 7.37258 8 14V40C8 44.4183 11.5817 48 16 48C20.4183 48 24 44.4183 24 40V18"
      stroke="var(--ink)"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Custom editorial highlighter pen SVG */
const HighlighterSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 120 34"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M18 8H96L108 17L96 26H18V8Z"
      fill="var(--haldi)"
      stroke="var(--ink)"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <rect
      x="6"
      y="11"
      width="12"
      height="12"
      rx="2"
      fill="var(--ink)"
    />
    <path
      d="M108 17L117 14V20L108 17Z"
      fill="var(--kesari)"
      stroke="var(--ink)"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <line x1="34" y1="8" x2="34" y2="26" stroke="var(--ink)" strokeWidth="2" />
    <line x1="46" y1="14" x2="82" y2="14" stroke="var(--ink)" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

/** Custom editorial approval stamp SVG */
const ApprovalStampSvg: React.FC<{ label?: string; className?: string }> = ({
  label = "READY",
  className,
}) => (
  <svg
    viewBox="0 0 108 42"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="2"
      y="2"
      width="104"
      height="38"
      rx="6"
      fill="var(--tint-confirmed)"
      stroke="var(--ink)"
      strokeWidth="2.2"
      strokeDasharray="5 3"
    />
    <rect
      x="6"
      y="6"
      width="96"
      height="30"
      rx="4"
      stroke="var(--ink)"
      strokeWidth="1.5"
    />
    <text
      x="54"
      y="26"
      textAnchor="middle"
      fill="var(--ink)"
      style={{
        fontFamily: "Anton, Teko, Impact, sans-serif",
        fontSize: "16px",
        letterSpacing: "0.08em",
      }}
    >
      {label}
    </text>
  </svg>
);

export const AuthIllustrationScene: React.FC<AuthIllustrationSceneProps> = ({
  mode,
  focusedField,
  isSubmitting,
}) => {
  const shouldReduce = useReducedMotion();
  const isPasswordFocused =
    focusedField === "password" || focusedField === "confirm";
  const isEmailOrNameFocused =
    focusedField === "email" || focusedField === "name";

  const modeBadge =
    mode === "signup"
      ? "NEW WORKSPACE SETUP"
      : mode === "forgot" || mode === "reset"
        ? "ACCOUNT RECOVERY"
        : mode === "verify"
          ? "EMAIL CONFIRMATION"
          : "PRIVATE STUDIO DESK";

  return (
    <section
      aria-label="BriefReady Workspace Illustration"
      className="flex flex-col justify-between gap-6"
    >
      {/* Editorial Copy Block */}
      <div>
        <div className="inline-flex items-center gap-2 rounded-[6px] border-[1.5px] border-ink bg-haldi px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink shadow-sticker">
          <span>{modeBadge}</span>
        </div>

        <h2 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[54px] uppercase leading-[0.95] text-ink">
          Turn client chaos into project clarity.
        </h2>

        <p className="mt-3 max-w-xl font-ui text-sm sm:text-base font-medium leading-relaxed text-ink/80">
          Your workspace for understanding requirements, resolving uncertainty,
          and creating briefs you can trust.
        </p>
      </div>

      {/* Interactive Paper & Stationery Composition (Desktop & Tablet) */}
      <div className="hidden md:block relative rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card overflow-hidden">
        {/* Ruled editorial desk grid background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(35,31,32,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(35,31,32,0.12) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10 grid grid-cols-12 gap-4 items-center">
          {/* LEFT: Messy Client Message Sheet + Sticky Note */}
          <div className="col-span-6 space-y-4">
            <motion.div
              initial={shouldReduce ? false : { opacity: 0, y: 12, rotate: -2 }}
              animate={{
                opacity: 1,
                y: 0,
                rotate: isEmailOrNameFocused ? -0.5 : -2,
              }}
              whileHover={shouldReduce ? undefined : { y: -3, rotate: -1 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="relative rounded-lg border-2 border-ink bg-white p-4 shadow-sticker"
            >
              <PaperClipSvg className="absolute -top-5 right-4 h-10 w-6 transition-transform duration-200 hover:rotate-6" />

              <div className="flex items-center justify-between border-b border-ink/15 pb-2">
                <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                  CLIENT_MESSAGE.TXT
                </span>
                <span className="rounded border border-ink bg-cream px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                  SOURCE
                </span>
              </div>

              <div className="mt-3 space-y-2 font-ui text-xs text-ink/85 leading-relaxed">
                <p>
                  &ldquo;Hey! Need a clean site for our bakery —{" "}
                  <mark className="ev-mark-confirmed font-semibold text-ink">
                    menu page &amp; WhatsApp order button
                  </mark>
                  .&rdquo;
                </p>
                <p>
                  &ldquo;Also maybe{" "}
                  <mark className="ev-mark-unclear font-semibold text-ink">
                    custom hosting later
                  </mark>
                  , let&apos;s figure it out!&rdquo;
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between pt-2 border-t border-dashed border-ink/20">
                <HighlighterSvg className="h-5 w-20" />
                <span className="font-mono text-[9px] font-bold uppercase text-ink/60">
                  2 EVIDENCE QUOTES
                </span>
              </div>
            </motion.div>

            {/* Sticky Note */}
            <motion.div
              initial={shouldReduce ? false : { opacity: 0, y: 14, rotate: 2.5 }}
              animate={{
                opacity: 1,
                y: 0,
                rotate: isEmailOrNameFocused ? 0.5 : 2.5,
                scale: isEmailOrNameFocused ? 1.02 : 1,
              }}
              whileHover={shouldReduce ? undefined : { rotate: 1, y: -2 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="relative ml-4 rounded-md border-2 border-ink bg-[#FBF3B5] p-3.5 shadow-sticker"
            >
              {/* Masking tape detail */}
              <div
                aria-hidden="true"
                className="absolute -top-2.5 left-1/2 -translate-x-1/2 h-4 w-12 border border-ink/50 bg-cream/90 -rotate-1"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="rounded border border-ink bg-tint-missing px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                  NEEDS CLARIFICATION
                </span>
                <span className="font-mono text-[9px] font-bold text-ink/60">
                  CLR-01
                </span>
              </div>
              <p className="mt-1.5 font-ui text-xs font-bold text-ink">
                &ldquo;Do you already have a domain &amp; hosting provider?&rdquo;
              </p>
            </motion.div>
          </div>

          {/* RIGHT: Structured Final Project Brief Sheet */}
          <div className="col-span-6">
            <motion.div
              initial={shouldReduce ? false : { opacity: 0, y: 16, rotate: 1.5 }}
              animate={{
                opacity: 1,
                y: 0,
                rotate: isPasswordFocused ? 0 : 1.5,
                scale: isPasswordFocused ? 1.02 : 1,
              }}
              whileHover={shouldReduce ? undefined : { y: -4, rotate: 0.5 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="relative rounded-lg border-2 border-ink bg-white p-4 shadow-card"
            >
              {/* Document Folder Tab */}
              <div className="absolute -top-3.5 left-4 rounded-t-md border-2 border-b-0 border-ink bg-haldi px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                FINAL BRIEF · V1
              </div>

              <div className="flex items-start justify-between gap-2 border-b-2 border-ink/15 pb-2.5 pt-1">
                <div>
                  <p className="font-display text-lg uppercase leading-none text-ink">
                    SWEET CRUMBS BRIEF
                  </p>
                  <p className="mt-0.5 font-mono text-[9px] font-bold uppercase text-ink/65">
                    {isPasswordFocused
                      ? "PRIVATE RLS WORKSPACE LOCKED"
                      : "EVIDENCE-BACKED SCOPE"}
                  </p>
                </div>
                <ApprovalStampSvg
                  label={isPasswordFocused ? "PRIVATE" : "READY"}
                  className={cn(
                    "h-7 w-[72px] shrink-0 transition-transform duration-200",
                    isPasswordFocused ? "-rotate-3 scale-105" : "rotate-3"
                  )}
                />
              </div>

              {/* Checklist rows */}
              <ul className="mt-3 space-y-2">
                {[
                  {
                    code: "REQ-01",
                    label: "Bakery Menu Showcase",
                    badge: "CONFIRMED",
                    badgeClass: "bg-tint-confirmed",
                  },
                  {
                    code: "REQ-02",
                    label: "WhatsApp Direct Order CTA",
                    badge: "CONFIRMED",
                    badgeClass: "bg-tint-confirmed",
                  },
                  {
                    code: "REQ-03",
                    label: "Hosting & Domain Setup",
                    badge: "OPEN Q",
                    badgeClass: "bg-tint-missing",
                  },
                ].map((row) => (
                  <li
                    key={row.code}
                    className="flex items-center justify-between gap-2 rounded border border-ink/25 bg-cream/60 px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="block font-mono text-[9px] font-bold text-ink/60">
                        {row.code}
                      </span>
                      <span className="block truncate font-ui text-[11px] font-bold text-ink">
                        {row.label}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded border border-ink px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-ink",
                        row.badgeClass
                      )}
                    >
                      {row.badge}
                    </span>
                  </li>
                ))}
              </ul>

              {isSubmitting && (
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-ink bg-cream">
                  <div className="br-scan-bar h-full w-1/3 rounded-full bg-haldi" />
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </div>

      {/* Compact Mobile Paper Strip + Curated Studio Objects */}
      <div className="md:hidden space-y-3">
        <div className="rounded-lg border-2 border-ink bg-cream-2 p-3 shadow-sticker">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-ink bg-tint-confirmed px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                CONFIRMED
              </span>
              <span className="rounded border border-ink bg-tint-missing px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                NEEDS CLARIFICATION
              </span>
            </div>
            <ApprovalStampSvg label="READY" className="h-6 w-16 shrink-0" />
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2.5 items-center">
          <div className="col-span-6">
            <PortfolioBoardSvg />
          </div>
          <div className="col-span-3">
            <DeadlineCalendarSvg className="w-full" />
          </div>
          <div className="col-span-3">
            <FreelancerInvoiceSvg className="w-full" />
          </div>
        </div>
      </div>

      {/* Freelancer Studio Ecosystem Row (Laptop, Phone, Folder, Headphones, Mug) */}
      <div className="hidden md:grid grid-cols-12 items-end gap-3 pt-1">
        <div className="col-span-4">
          <FreelancerLaptopSvg className="w-full max-w-[175px]" />
        </div>
        <div className="col-span-2">
          <ClientSmartphoneSvg className="w-full max-w-[78px] mx-auto" />
        </div>
        <div className="col-span-3">
          <ProjectFolderSvg className="w-full max-w-[125px] mx-auto" />
        </div>
        <div className="col-span-3 flex items-end justify-end gap-2">
          <FreelancerHeadphonesSvg className="w-[74px]" />
          <CoffeeMugSvg className="w-[58px]" />
        </div>
      </div>

      {/* Brand Statement + Pencil */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2.5 rounded-lg border-[1.5px] border-ink bg-white px-3.5 py-2 shadow-sticker">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-ink bg-haldi" />
          <p className="font-mono text-[11px] font-bold text-ink">
            Extract what is stated. Expose what is uncertain. Never invent what is missing.
          </p>
        </div>
        <MechanicalPencilSvg className="hidden sm:block w-24 -rotate-3" />
      </div>
    </section>
  );
};
