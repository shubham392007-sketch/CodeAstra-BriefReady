import React from "react";
import { PageShell } from "@/components/layout/PageShell";
import {
  LegalPageLayout,
  LegalSectionItem,
  PlaceholderTag,
} from "@/components/legal/LegalPageLayout";
import {
  ChecklistClipboard,
  PadlockObj,
} from "@/components/brand/FreelancerObjects";

const SECTIONS: LegalSectionItem[] = [
  { id: "intro", number: "1", title: "Introduction", content: <p>This Acceptable Use Policy outlines responsible behaviour when using BriefReady.</p> },
  { id: "responsible", number: "2", title: "Responsible Platform Usage", content: <p>Use BriefReady to analyse legitimate project requirements, client conversations, and briefs you are authorised to handle.</p> },
  { id: "prohibited", number: "3", title: "Prohibited Activities", content: <p>You may not misuse BriefReady to harm systems, infringe rights, or bypass usage safeguards.</p> },
  { id: "illegal", number: "4", title: "Illegal Content and Activities", content: <p>Do not upload, process, or generate content that violates applicable laws or facilitates unlawful activity.</p> },
  { id: "unauthorized", number: "5", title: "Unauthorized Access", content: <p>Do not probe, scan, or attempt to access workspaces, accounts, or APIs without authorisation.</p> },
  { id: "abuse", number: "6", title: "Abuse and Exploitation", content: <p>Do not use BriefReady to harass individuals, impersonate clients, or generate deceptive materials.</p> },
  { id: "malicious", number: "7", title: "Malicious Files and Harmful Content", content: <p>Do not upload files containing malware, scripts designed to exploit parsers, or corrupted payloads intended to disrupt processing.</p> },
  { id: "ip", number: "8", title: "Intellectual Property Violations", content: <p>Do not upload confidential third-party materials or copyrighted documents without permission.</p> },
  { id: "spam", number: "9", title: "Spam and Abusive Automation", content: <p>Automated scraping, credential stuffing, or excessive API flooding is prohibited.</p> },
  { id: "interference", number: "10", title: "Interference with Platform Services", content: <p>Do not intentionally degrade performance or circumvent rate limits and plan quotas.</p> },
  { id: "enforcement", number: "11", title: "Enforcement Actions", content: <p>Violations may result in warnings, content removal, or account suspension depending on severity.</p> },
  { id: "reporting", number: "12", title: "Reporting Violations", content: <p>Report suspected abuse to <PlaceholderTag>Abuse reporting email</PlaceholderTag>.</p> },
  { id: "updates", number: "13", title: "Policy Updates", content: <p>We may update this policy as platform features evolve.</p> },
];

export const AcceptableUsePage: React.FC = () => (
  <PageShell>
    <LegalPageLayout
      sticker="LEGAL — ACCEPTABLE USE"
      title="ACCEPTABLE USE POLICY"
      lastUpdated="04 December 2026"
      summary="Clear guidelines for responsible, lawful, and respectful use of BriefReady."
      sections={SECTIONS}
      sideGraphic={
        <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <ChecklistClipboard className="h-16 w-14" />
          <PadlockObj className="h-14 w-12" />
        </div>
      }
    />
  </PageShell>
);
