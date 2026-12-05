import React from "react";
import { ArrowRight } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import { PlaceholderTag } from "@/components/legal/LegalPageLayout";
import {
  ChecklistClipboard,
  ExternalSSD,
  InvoiceSheet,
  ProjectFolder,
  USBFlashDrive,
} from "@/components/brand/FreelancerObjects";

const LIFECYCLE_STAGES = [
  {
    step: "01",
    title: "Original Uploaded Files",
    desc: "Raw PDFs, text transcripts, emails, or documents provided by the user.",
    note: "Stored separately from derived outputs in the planned architecture.",
    bg: "bg-cream-2",
  },
  {
    step: "02",
    title: "Extracted Text & OCR",
    desc: "Plain-text passages parsed from documents or OCR-scanned images.",
    note: "Paragraph references (e.g., ¶1, p.3) are preserved for evidence linking.",
    bg: "bg-mor/60",
  },
  {
    step: "03",
    title: "AI / LLM Processing",
    desc: "Passages are analysed to identify requirements and classify Confirmed, Unclear, Missing, or Conflicting states.",
    note: "Model mode (local vs cloud) is designed to remain explicit.",
    bg: "bg-haldi",
  },
  {
    step: "04",
    title: "Embeddings & Retrieval",
    desc: "Vector representations used to match requirements back to supporting source passages.",
    note: "Derived numerical vectors are distinct from raw original files.",
    bg: "bg-rani/60",
  },
  {
    step: "05",
    title: "Generated Briefs & Outputs",
    desc: "Structured project briefs, clarification question lists, and exported documents.",
    note: "Editable and controlled by the user.",
    bg: "bg-neem/70",
  },
];

export const DataHandlingPage: React.FC = () => {
  return (
    <PageShell>
      <PageHero
        sticker="DATA HANDLING POLICY"
        stickerColor="neem"
        titleLines={["HOW DATA MOVES", "FROM UPLOAD", "TO PROJECT BRIEF."]}
        subtitle="Original files, extracted text, embeddings, generated briefs, and account metadata are distinct data types—not one undifferentiated bucket."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <ProjectFolder className="h-18 w-20" />
              <ArrowRight size={20} />
              <ExternalSSD className="h-14 w-20" />
              <ArrowRight size={20} />
              <ChecklistClipboard className="h-20 w-16" />
              <USBFlashDrive className="h-9 w-16" />
              <InvoiceSheet className="h-20 w-16" />
            </div>
          </div>
        }
      />

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-12">
          <div>
            <Sticker color="haldi" rotate={-2} className="mb-4">
              DOCUMENT LIFECYCLE
            </Sticker>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5">
              {LIFECYCLE_STAGES.map((s) => (
                <div
                  key={s.step}
                  className={`rounded-lg border-2 border-ink ${s.bg} p-5 shadow-card flex flex-col justify-between`}
                >
                  <div>
                    <span className="font-mono text-xs font-bold text-ink/70">{s.step}</span>
                    <h2 className="mt-2 font-display text-2xl uppercase text-ink">{s.title}</h2>
                    <p className="mt-2 font-ui text-xs leading-relaxed text-ink/90">{s.desc}</p>
                  </div>
                  <p className="mt-4 border-t border-ink/20 pt-2 font-mono text-[11px] text-ink/75">
                    {s.note}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-6 shadow-sticker">
              <h2 className="font-display text-2xl uppercase text-ink">
                Account &amp; Usage Information
              </h2>
              <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
                Account profile fields and operational usage logs are handled
                separately from client project documents and are not mixed into
                AI brief generation prompts.
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-6 shadow-sticker">
              <h2 className="font-display text-2xl uppercase text-ink">
                Storage, Third-Party Services &amp; Deletion
              </h2>
              <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
                Specific cloud storage providers, LLM APIs, and automated
                deletion SLAs are subject to final production deployment:{" "}
                <PlaceholderTag>Hosting, storage &amp; AI sub-processor details</PlaceholderTag>.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
