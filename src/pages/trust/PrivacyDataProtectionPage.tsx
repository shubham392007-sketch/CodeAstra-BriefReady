import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import { PlaceholderTag } from "@/components/legal/LegalPageLayout";
import {
  AccessCardObj,
  PadlockObj,
  ProjectFolder,
  SignedContractObj,
} from "@/components/brand/FreelancerObjects";

export const PrivacyDataProtectionPage: React.FC = () => {
  return (
    <PageShell>
      <PageHero
        sticker="PRIVACY & DATA PROTECTION"
        stickerColor="mor"
        titleLines={["PLAIN-LANGUAGE", "DATA PROTECTION", "FOR YOUR WORK."]}
        subtitle="We explain how BriefReady handles user information and client project files in straightforward terms—without hiding behind dense legal jargon."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-5">
              <ProjectFolder className="h-20 w-24" />
              <PadlockObj className="h-22 w-18" />
              <SignedContractObj className="h-24 w-20" />
              <AccessCardObj className="h-18 w-24" />
            </div>
          </div>
        }
      />

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {[
              {
                title: "1. Our Privacy Principles",
                body: "Collect only what is needed to deliver the service, keep user-uploaded project content isolated to its workspace, and never sell customer data.",
              },
              {
                title: "2. Types of Information Processed",
                body: "Account details (when registration is enabled), project metadata, uploaded source files, extracted requirement text, and generated project briefs.",
              },
              {
                title: "3. User-Provided Documents & Communication",
                body: "Freelancers and teams may paste WhatsApp/email transcripts or upload project PDFs and documents. You remain responsible for having permission to share client materials.",
              },
              {
                title: "4. Purpose & How Information Is Processed",
                body: "Information is processed solely to extract requirements, classify uncertainty, link source evidence, generate clarification questions, and produce editable briefs.",
              },
              {
                title: "5. Data Access & Control",
                body: "Users review, edit, approve, or reject extracted requirements. Final deletion and export controls are detailed in our Data Retention & Deletion overview.",
              },
              {
                title: "6. Third-Party Processing Considerations",
                body: "When cloud AI or hosting providers are used in production, their names and data-processing roles will be listed transparently here: ",
                extra: <PlaceholderTag>Final list of third-party sub-processors</PlaceholderTag>,
              },
            ].map((block) => (
              <div
                key={block.title}
                className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-6 shadow-sticker"
              >
                <h2 className="font-display text-2xl uppercase text-ink">
                  {block.title}
                </h2>
                <p className="mt-2 font-ui text-sm leading-relaxed text-ink/85">
                  {block.body}
                  {block.extra}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border-2 border-ink bg-cream-2 p-8 shadow-card">
            <Sticker color="haldi" rotate={-2} className="mb-3">
              USER RIGHTS &amp; PRIVACY SUPPORT
            </Sticker>
            <p className="font-ui text-sm leading-relaxed text-ink/90">
              Depending on applicable law, you may request access, correction,
              or deletion of your account data. Privacy support contact:{" "}
              <PlaceholderTag>Official privacy support email &amp; DPO contact</PlaceholderTag>.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/data-handling" className="br-btn br-btn-haldi h-11 px-5">
                <span>DATA HANDLING POLICY</span>
                <ArrowRight size={15} />
              </Link>
              <Link to="/privacy" className="br-btn br-btn-ghost h-11 px-5 bg-cream">
                <span>READ LEGAL PRIVACY POLICY</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
