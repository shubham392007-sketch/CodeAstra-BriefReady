import React from "react";
import { PageShell } from "@/components/layout/PageShell";
import {
  LegalPageLayout,
  LegalSectionItem,
  PlaceholderTag,
} from "@/components/legal/LegalPageLayout";
import {
  RubberStampObj,
  SignedContractObj,
  WoodenPencil,
} from "@/components/brand/FreelancerObjects";

const SECTIONS: LegalSectionItem[] = [
  { id: "intro", number: "1", title: "Introduction", content: <p>These Terms of Service govern your access to the BriefReady website and upcoming services operated by <PlaceholderTag>Registered legal entity name</PlaceholderTag>.</p> },
  { id: "acceptance", number: "2", title: "Acceptance of Terms", content: <p>By accessing or using BriefReady, you agree to be bound by these Terms. If you do not agree, please discontinue use.</p> },
  { id: "eligibility", number: "3", title: "Eligibility", content: <p>You must be at least 18 years old and legally capable of entering into a binding agreement to use BriefReady for commercial or professional work.</p> },
  { id: "registration", number: "4", title: "Account Registration", content: <p>When accounts are enabled, you agree to provide accurate registration details and keep your credentials confidential.</p> },
  { id: "responsibilities", number: "5", title: "User Responsibilities", content: <p>You are responsible for verifying project briefs, confirming requirements directly with clients, and maintaining backups of critical files.</p> },
  { id: "acceptable-use", number: "6", title: "Acceptable Platform Usage", content: <p>You agree to use BriefReady lawfully and in accordance with our Acceptable Use Policy.</p> },
  { id: "uploaded-content", number: "7", title: "User-Uploaded Content", content: <p>You warrant that you have all necessary rights and client permissions to upload conversations, PDFs, and project files.</p> },
  { id: "ownership", number: "8", title: "Ownership of User Content", content: <p>You retain ownership of the source documents you upload and the final project briefs you edit and export.</p> },
  { id: "ai-outputs", number: "9", title: "AI-Generated Outputs", content: <p>AI-extracted requirements and clarification suggestions are provided as assistive drafts and require human review before reliance.</p> },
  { id: "ip", number: "10", title: "Intellectual Property", content: <p>The BriefReady brand, interface design, illustrations, and software remain the intellectual property of BriefReady.</p> },
  { id: "third-party", number: "11", title: "Third-Party Services", content: <p>Any integrations or external providers used in production will be subject to their respective terms: <PlaceholderTag>Third-party service disclosures</PlaceholderTag>.</p> },
  { id: "availability", number: "12", title: "Service Availability", content: <p>We aim for reliable access but do not guarantee uninterrupted or error-free availability, especially during pre-release phases.</p> },
  { id: "payments", number: "13", title: "Subscription and Payments", content: <p>Paid plan terms, billing cycles, and GST invoicing rules will be published prior to paid launch: <PlaceholderTag>Commercial billing terms</PlaceholderTag>.</p> },
  { id: "termination", number: "14", title: "Suspension and Termination", content: <p>We may suspend or terminate access if these Terms or our Acceptable Use Policy are violated.</p> },
  { id: "disclaimers", number: "15", title: "Disclaimers", content: <p>BriefReady is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of fitness for a particular contractual outcome.</p> },
  { id: "liability", number: "16", title: "Limitation of Liability", content: <p>To the maximum extent permitted by law, liability caps and exclusions are subject to legal review: <PlaceholderTag>Jurisdiction-specific liability cap</PlaceholderTag>.</p> },
  { id: "indemnification", number: "17", title: "Indemnification", content: <p>You agree to indemnify BriefReady against claims arising from unlawful content you upload or breach of these Terms.</p> },
  { id: "governing-law", number: "18", title: "Governing Law and Jurisdiction", content: <p>These Terms are governed by the laws of <PlaceholderTag>Governing jurisdiction &amp; courts (e.g., India / specific city)</PlaceholderTag>.</p> },
  { id: "changes", number: "19", title: "Changes to Terms", content: <p>We may revise these Terms periodically. Continued use after updates constitutes acceptance.</p> },
  { id: "contact", number: "20", title: "Contact Information", content: <p>Legal notices may be sent to <PlaceholderTag>Official legal contact email &amp; address</PlaceholderTag>.</p> },
];

export const TermsPage: React.FC = () => (
  <PageShell>
    <LegalPageLayout
      sticker="LEGAL — TERMS OF SERVICE"
      title="TERMS OF SERVICE"
      lastUpdated="04 December 2026"
      summary="The rules and responsibilities governing access to the BriefReady website and platform."
      sections={SECTIONS}
      sideGraphic={
        <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <SignedContractObj className="h-16 w-14" />
          <RubberStampObj className="h-14 w-14" />
          <WoodenPencil className="h-5 w-16" />
        </div>
      }
    />
  </PageShell>
);
