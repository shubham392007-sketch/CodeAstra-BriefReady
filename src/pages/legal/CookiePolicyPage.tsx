import React from "react";
import { PageShell } from "@/components/layout/PageShell";
import {
  LegalPageLayout,
  LegalSectionItem,
  PlaceholderTag,
} from "@/components/legal/LegalPageLayout";
import {
  ClientSmartphone,
  StickyNoteStack,
} from "@/components/brand/FreelancerObjects";

const SECTIONS: LegalSectionItem[] = [
  { id: "what", number: "1", title: "What Cookies Are", content: <p>Cookies are small text files stored in your browser when you visit a website. Similar technologies include local storage and session storage.</p> },
  { id: "why", number: "2", title: "Why Cookies May Be Used", content: <p>Cookies help websites remember session state, security tokens, and user preferences.</p> },
  { id: "essential", number: "3", title: "Essential Cookies", content: <p>Essential cookies or local storage entries are strictly necessary for core navigation, security, and interface functionality when authenticated features are active.</p> },
  { id: "analytics", number: "4", title: "Analytics Cookies", content: <p>The current public website does not deploy third-party advertising or behavioural analytics cookies. If analytics are introduced later, providers will be listed here: <PlaceholderTag>Analytics provider disclosure, if adopted</PlaceholderTag>.</p> },
  { id: "functional", number: "5", title: "Functional Cookies", content: <p>Functional storage may be used to remember interface preferences such as selected preview tabs or language settings.</p> },
  { id: "marketing", number: "6", title: "Marketing Cookies", content: <p>BriefReady does not currently use marketing or retargeting cookies.</p> },
  { id: "preferences", number: "7", title: "Cookie Preferences", content: <p>A dedicated cookie preference manager will be provided if non-essential cookies are introduced in the future.</p> },
  { id: "browser", number: "8", title: "Managing Cookies Through Browser Settings", content: <p>You can block or delete cookies at any time through your browser&rsquo;s privacy and site-data settings.</p> },
  { id: "updates", number: "9", title: "Policy Updates", content: <p>This Cookie Policy will be updated whenever our cookie usage changes.</p> },
  { id: "contact", number: "10", title: "Contact Information", content: <p>Questions about cookies may be sent to <PlaceholderTag>Privacy / cookie contact email</PlaceholderTag>.</p> },
];

export const CookiePolicyPage: React.FC = () => (
  <PageShell>
    <LegalPageLayout
      sticker="LEGAL — COOKIE POLICY"
      title="COOKIE POLICY"
      lastUpdated="04 December 2026"
      summary="Transparent details on cookies and browser storage on the BriefReady website."
      sections={SECTIONS}
      sideGraphic={
        <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <ClientSmartphone badgeCount="0" title="Cookies" preview="No ad trackers" className="h-18 w-12" />
          <StickyNoteStack label="Prefs" color="#8FCDEE" className="h-14 w-14" />
        </div>
      }
    />
  </PageShell>
);
