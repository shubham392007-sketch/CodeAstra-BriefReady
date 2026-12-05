import React, { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import { PlaceholderTag } from "@/components/legal/LegalPageLayout";
import {
  AccessCardObj,
  ExternalSSD,
  PadlockObj,
  ProjectFolder,
} from "@/components/brand/FreelancerObjects";

const SECURITY_FAQS = [
  {
    q: "Does BriefReady currently hold SOC 2 or ISO 27001 certification?",
    a: "No. BriefReady is not claiming SOC 2, ISO 27001, or third-party security audit certifications at this stage.",
  },
  {
    q: "Are uploaded project files encrypted end-to-end?",
    a: "Standard transport encryption (HTTPS/TLS) and infrastructure storage controls are part of the planned application architecture. We do not claim zero-knowledge end-to-end encryption.",
  },
  {
    q: "How are AI processing security considerations handled?",
    a: "The planned architecture separates source storage from model inference and avoids silently switching between local and cloud inference modes without explicit user visibility.",
  },
];

export const SecurityPage: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <PageShell>
      <PageHero
        sticker="SECURITY OVERVIEW"
        stickerColor="haldi"
        badge="ARCHITECTURE & PLANNED CONTROLS"
        titleLines={["SECURITY BUILT AROUND", "EXPLICIT CONTROL", "AND HONESTY."]}
        subtitle="How BriefReady approaches account access, document handling, infrastructure boundaries, and AI processing—stated plainly without exaggerated certification claims."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-5">
              <PadlockObj className="h-24 w-20" />
              <AccessCardObj className="h-20 w-28" />
              <ProjectFolder className="h-20 w-24" />
              <ExternalSSD className="h-14 w-22" />
            </div>
          </div>
        }
      />

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-12">
          {/* Principles & Control Cards */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                title: "Security Principles",
                status: "CORE DESIGN",
                body: "Least-privilege data access, clear separation between public marketing and authenticated workspaces, and transparent provenance.",
              },
              {
                title: "Account & Access Security",
                status: "PLANNED APP CONTROL",
                body: "Authenticated workspace sessions, role-scoped project access, and explicit user-initiated actions.",
              },
              {
                title: "Application Security",
                status: "PLANNED APP CONTROL",
                body: "Input validation, strict file-type and size checks on uploads, and safe rendering of extracted client text.",
              },
              {
                title: "Infrastructure & Hosting",
                status: "REQUIRES CONFIRMATION",
                body: "Production hosting regions, cloud sub-processors, and backup schedules will be published prior to general availability.",
              },
              {
                title: "File & Document Protection",
                status: "PLANNED APP CONTROL",
                body: "Uploaded PDFs, text, and exports are scoped to the user's project workspace rather than shared across accounts.",
              },
              {
                title: "AI Processing Considerations",
                status: "PLANNED APP CONTROL",
                body: "Designed to keep model mode (local vs cloud) explicit so documents are never silently routed to an unannounced provider.",
              },
            ].map((card) => (
              <article
                key={card.title}
                className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-6 shadow-card"
              >
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-mor px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                  <ShieldCheck size={12} /> {card.status}
                </span>
                <h2 className="mt-3 font-display text-2xl uppercase text-ink">
                  {card.title}
                </h2>
                <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
                  {card.body}
                </p>
              </article>
            ))}
          </div>

          {/* Vulnerability Reporting */}
          <div className="rounded-xl border-2 border-ink bg-ink p-8 text-cream shadow-card">
            <Sticker color="kesari" rotate={-2} className="mb-4">
              RESPONSIBLE DISCLOSURE
            </Sticker>
            <h2 className="font-display text-3xl sm:text-4xl uppercase text-cream">
              VULNERABILITY REPORTING &amp; SECURITY CONTACT
            </h2>
            <p className="mt-3 max-w-[720px] font-ui text-sm leading-relaxed text-cream/85">
              If you discover a security issue in the BriefReady website or
              upcoming application, please report it responsibly to{" "}
              <PlaceholderTag>Dedicated security contact email</PlaceholderTag>.
              Do not access or modify data that does not belong to you.
            </p>
          </div>

          {/* Security FAQs */}
          <div className="max-w-[880px]">
            <h2 className="mb-5 font-display text-3xl uppercase text-ink">
              SECURITY FAQS
            </h2>
            <div className="space-y-3">
              {SECURITY_FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={faq.q}
                    className="rounded-lg border-[1.5px] border-ink bg-ink text-cream overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-body text-sm sm:text-base font-semibold"
                    >
                      <span>{faq.q}</span>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-haldi text-ink transition-transform ${
                          isOpen ? "rotate-45" : ""
                        }`}
                      >
                        <Plus size={15} strokeWidth={2.6} />
                      </span>
                    </button>
                    {isOpen && (
                      <p className="px-5 pb-4 font-ui text-sm text-cream/85">
                        {faq.a}
                      </p>
                    )}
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
