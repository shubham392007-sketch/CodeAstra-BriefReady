import React from "react";
import { PageShell } from "@/components/layout/PageShell";
import {
  LegalPageLayout,
  LegalSectionItem,
  PlaceholderTag,
} from "@/components/legal/LegalPageLayout";
import {
  PadlockObj,
  ProjectFolder,
  SignedContractObj,
} from "@/components/brand/FreelancerObjects";

const SECTIONS: LegalSectionItem[] = [
  {
    id: "introduction",
    number: "1",
    title: "Introduction",
    content: (
      <p>
        This Privacy Policy explains how BriefReady (<PlaceholderTag>Registered legal entity name &amp; address</PlaceholderTag>)
        collects, uses, and protects information when you visit our public website or use our upcoming requirement intelligence services.
      </p>
    ),
  },
  {
    id: "information-collected",
    number: "2",
    title: "Information We Collect",
    content: (
      <p>
        We distinguish between information you provide directly, technical information collected when accessing the site, and project content uploaded into a workspace.
      </p>
    ),
  },
  {
    id: "user-provided",
    number: "3",
    title: "Information Users Provide",
    content: (
      <p>
        When account registration, waitlist forms, or support channels are enabled, we may collect your name, email address, and any message details you submit.
      </p>
    ),
  },
  {
    id: "auto-collected",
    number: "4",
    title: "Automatically Collected Information",
    content: (
      <p>
        Standard web server logs may record browser type, device viewport, referring URL, and IP address for operational reliability and abuse prevention.
      </p>
    ),
  },
  {
    id: "uploaded-content",
    number: "5",
    title: "Uploaded Documents and Content",
    content: (
      <p>
        When you use the application workspace, you may upload PDFs, text files, or client conversation transcripts. You are responsible for ensuring you have the right to share those materials.
      </p>
    ),
  },
  {
    id: "how-we-use",
    number: "6",
    title: "How We Use Information",
    content: (
      <p>
        Information is used to operate the website, extract and structure project requirements, identify gaps or conflicts, respond to inquiries, and maintain platform security.
      </p>
    ),
  },
  {
    id: "ai-processing",
    number: "7",
    title: "AI and Automated Processing",
    content: (
      <p>
        BriefReady uses AI models to parse source text, classify requirement states, and suggest clarification questions. Outputs are drafts intended for human review.
      </p>
    ),
  },
  {
    id: "sharing",
    number: "8",
    title: "Sharing and Third-Party Service Providers",
    content: (
      <p>
        We do not sell personal data. Hosting, storage, and AI inference sub-processors will be listed here prior to general availability:{" "}
        <PlaceholderTag>Approved third-party sub-processor list</PlaceholderTag>.
      </p>
    ),
  },
  {
    id: "storage-security",
    number: "9",
    title: "Data Storage and Security",
    content: (
      <p>
        We apply reasonable technical and organisational safeguards appropriate to our development stage. No online service can guarantee absolute security.
      </p>
    ),
  },
  {
    id: "retention",
    number: "10",
    title: "Data Retention",
    content: (
      <p>
        Retention periods for uploaded files, derived text, and account records are subject to finalisation:{" "}
        <PlaceholderTag>Final retention schedule</PlaceholderTag>.
      </p>
    ),
  },
  {
    id: "rights",
    number: "11",
    title: "User Privacy Rights",
    content: (
      <p>
        Depending on applicable law (including India&rsquo;s DPDP framework where applicable), you may request access, correction, or deletion of personal data.
      </p>
    ),
  },
  {
    id: "cookies",
    number: "12",
    title: "Cookies and Tracking",
    content: (
      <p>
        Details regarding essential and optional cookies are covered in our Cookie Policy. The current public site does not run third-party advertising trackers.
      </p>
    ),
  },
  {
    id: "children",
    number: "13",
    title: "Children's Privacy",
    content: (
      <p>
        BriefReady is intended for professional and business use and is not directed at children under 18.
      </p>
    ),
  },
  {
    id: "transfers",
    number: "14",
    title: "International Data Transfers",
    content: (
      <p>
        Cross-border transfer mechanisms, if any, depend on final hosting and AI provider regions:{" "}
        <PlaceholderTag>Hosting region &amp; transfer safeguards</PlaceholderTag>.
      </p>
    ),
  },
  {
    id: "updates",
    number: "15",
    title: "Policy Updates",
    content: (
      <p>
        We may update this Privacy Policy as the platform evolves. Material changes will be reflected by updating the date at the top of this page.
      </p>
    ),
  },
  {
    id: "contact",
    number: "16",
    title: "Contact Information",
    content: (
      <p>
        For privacy questions or requests, contact:{" "}
        <PlaceholderTag>Official privacy contact email &amp; postal address</PlaceholderTag>.
      </p>
    ),
  },
];

export const PrivacyPolicyPage: React.FC = () => (
  <PageShell>
    <LegalPageLayout
      sticker="LEGAL — PRIVACY POLICY"
      title="PRIVACY POLICY"
      lastUpdated="04 December 2026"
      summary="How BriefReady collects, processes, and protects personal and project information."
      sections={SECTIONS}
      sideGraphic={
        <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <PadlockObj className="h-14 w-12" />
          <ProjectFolder className="h-14 w-16" />
          <SignedContractObj className="h-16 w-14" />
        </div>
      }
    />
  </PageShell>
);
