import React, { useState } from "react";
import { Plus } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { PlaceholderTag } from "@/components/legal/LegalPageLayout";
import {
  DeadlineCalendar,
  ExternalSSD,
  ProjectFolder,
  USBFlashDrive,
} from "@/components/brand/FreelancerObjects";

const RETENTION_FAQS = [
  {
    q: "Are files deleted immediately when I remove a project?",
    a: "Exact immediate-purge vs backup-window timelines are being finalised before general availability and will be published in the final Retention Schedule.",
  },
  {
    q: "Do third-party AI providers retain my documents?",
    a: "Third-party API retention policies depend on the selected provider and plan configuration and will be documented once production sub-processors are finalised.",
  },
];

export const DataRetentionPage: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <PageShell>
      <PageHero
        sticker="DATA RETENTION & DELETION"
        stickerColor="haldi"
        badge="RETENTION SCHEDULE DRAFT"
        titleLines={["KEEP WHAT YOU NEED.", "DELETE WHAT", "YOU DON'T."]}
        subtitle="A clear overview of how original files, processed content, generated briefs, and account records are retained and removed."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-5">
              <DeadlineCalendar className="h-20 w-20" />
              <ProjectFolder className="h-20 w-24" />
              <ExternalSSD className="h-14 w-22" />
              <USBFlashDrive className="h-10 w-18" />
            </div>
          </div>
        }
      />

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {[
              {
                title: "Original File Retention",
                body: "Uploaded source files (PDFs, transcripts, images) are retained only for active workspace access and deletion requests. Final retention period: ",
                placeholder: "Original file retention duration",
              },
              {
                title: "Processed Content & Embeddings",
                body: "Extracted paragraphs and vector representations are tied to their parent project and removed when the project is purged. Final purge SLA: ",
                placeholder: "Derived data purge window",
              },
              {
                title: "Generated Document Retention",
                body: "Project briefs and exported documents remain available in your workspace until deleted or account closure. Final export retention: ",
                placeholder: "Generated brief retention rules",
              },
              {
                title: "Account Information & Closure",
                body: "Basic account records are kept while an account is active. Upon account closure, deletion follows: ",
                placeholder: "Account deletion & backup expiry timeline",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-6 shadow-sticker"
              >
                <h2 className="font-display text-2xl uppercase text-ink">{item.title}</h2>
                <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
                  {item.body}
                  <PlaceholderTag>{item.placeholder}</PlaceholderTag>
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border-2 border-ink bg-cream-2 p-7 shadow-card">
            <h2 className="font-display text-2xl sm:text-3xl uppercase text-ink">
              Deletion Request &amp; Backup Considerations
            </h2>
            <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
              Users will be able to delete individual projects or request full
              account deletion via{" "}
              <PlaceholderTag>Self-serve deletion workflow / privacy email</PlaceholderTag>.
              Encrypted infrastructure backups, if used, expire on a rolling
              schedule rather than instantaneously.
            </p>
          </div>

          <div className="max-w-[880px]">
            <h2 className="mb-4 font-display text-3xl uppercase text-ink">
              RETENTION FAQS
            </h2>
            <div className="space-y-3">
              {RETENTION_FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="rounded-lg border-[1.5px] border-ink bg-ink text-cream overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-body text-sm sm:text-base font-semibold"
                    >
                      <span>{faq.q}</span>
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-haldi text-ink transition-transform ${isOpen ? "rotate-45" : ""}`}>
                        <Plus size={15} strokeWidth={2.6} />
                      </span>
                    </button>
                    {isOpen && <p className="px-5 pb-4 font-ui text-sm text-cream/85">{faq.a}</p>}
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
