import React from "react";
import { PageShell } from "@/components/layout/PageShell";
import {
  LegalPageLayout,
  LegalSectionItem,
  PlaceholderTag,
} from "@/components/legal/LegalPageLayout";
import {
  CalculatorObj,
  CreditCardWallet,
  InvoiceSheet,
} from "@/components/brand/FreelancerObjects";

const SECTIONS: LegalSectionItem[] = [
  { id: "intro", number: "1", title: "Introduction", content: <p>This Refund and Cancellation Policy describes how future paid subscriptions and cancellations will be handled once paid plans launch. Currently, BriefReady offers a ₹0 starter workflow with Pro plans marked Coming Soon.</p> },
  { id: "cancellation", number: "2", title: "Subscription Cancellation", content: <p>Users will be able to cancel paid subscriptions prior to renewal: <PlaceholderTag>Exact cancellation cutoff &amp; self-serve portal steps</PlaceholderTag>.</p> },
  { id: "billing", number: "3", title: "Billing Cycles", content: <p>Billing intervals (monthly / annual) and Indian GST invoicing details will be confirmed before paid checkout launches: <PlaceholderTag>Billing cycle &amp; GST terms</PlaceholderTag>.</p> },
  { id: "eligibility", number: "4", title: "Refund Eligibility", content: <p>Refund eligibility criteria and any applicable refund window are not yet finalised: <PlaceholderTag>Refund eligibility window &amp; conditions</PlaceholderTag>.</p> },
  { id: "non-refundable", number: "5", title: "Non-Refundable Circumstances", content: <p>Any non-refundable situations (such as extensive usage or custom enterprise onboarding) will be stated clearly prior to purchase: <PlaceholderTag>Non-refundable exceptions, if any</PlaceholderTag>.</p> },
  { id: "duplicate", number: "6", title: "Duplicate or Incorrect Payments", content: <p>Verified duplicate charges or billing errors will be investigated and reversed via the original payment method.</p> },
  { id: "procedure", number: "7", title: "Refund Request Procedure", content: <p>To request a billing review, contact <PlaceholderTag>Official billing support email</PlaceholderTag> with your transaction reference.</p> },
  { id: "expectations", number: "8", title: "Refund Processing Expectations", content: <p>Processing timelines depend on the payment gateway and issuing bank: <PlaceholderTag>Payment provider refund timeline</PlaceholderTag>.</p> },
  { id: "termination", number: "9", title: "Subscription Termination", content: <p>Upon cancellation at the end of a billing cycle, paid features revert to the free tier or read-only export access as specified at launch.</p> },
  { id: "contact", number: "10", title: "Contact Information", content: <p>Billing inquiries: <PlaceholderTag>Billing contact email &amp; business address</PlaceholderTag>.</p> },
];

export const RefundPolicyPage: React.FC = () => (
  <PageShell>
    <LegalPageLayout
      sticker="LEGAL — REFUND POLICY"
      title="REFUND & CANCELLATION POLICY"
      lastUpdated="04 December 2026"
      summary="Transparent commercial policy draft pending finalisation of paid Pro plans."
      sections={SECTIONS}
      sideGraphic={
        <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <InvoiceSheet className="h-16 w-14" />
          <CalculatorObj className="h-16 w-12" />
          <CreditCardWallet className="h-14 w-16" />
        </div>
      }
    />
  </PageShell>
);
