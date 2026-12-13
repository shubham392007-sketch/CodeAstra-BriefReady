import { checkRenderingFonts, fulfillRenderingFont, renderingFontCss } from "./runtimeFontCatalog.js";
import { themeFontProperties } from "./fontCatalogTypes.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Browser } from "playwright";
import { launchChromiumBrowser } from "./playwrightBrowser.js";
import { JSDOM } from "jsdom";
import { PDFDocument } from "pdf-lib";
import { enqueuePreviewRender } from "./previewRenderQueue.js";
import { getDb, STORAGE_DIR } from "../db.js";
import { ProjectDocumentDataService } from "../services/projectDocumentDataService.js";
import { renderFigPackWithProjectData } from "./figTemplateMapper.js";
import { createEditorialComposition } from "./editorialComposition.js";
import { measureEditorialBlocks } from "./measureEditorialBlocks.js";
import { legacyLayoutColumns, sourceLayoutProfiles } from "./sourceLayoutProfiles.js";
import {
  adaptProjectDocumentData,
  formatEvidenceLocationLabel,
  type AdaptedDocumentContent,
  type DocumentArrangement,
} from "./visualTemplateDataAdapter.js";
import {
  getTemplatePackById,
  getTemplateCompositionAdapter,
  type LoadedTemplatePack,
} from "./templatePackLoader.js";
import {
  getVisualDesignById,
  type DesignCustomizationValues,
  type VisualDocumentTemplate,
} from "./visualTemplatesRegistry.js";

export const VISUAL_PREVIEW_FIXTURE_VERSION = "1.0.0";
export const VISUAL_RENDERER_VERSION = "2.5.0";

const PREVIEW_CACHE_DIR = path.resolve(
  path.dirname(STORAGE_DIR),
  "visual-previews"
);

export interface VisualPreviewFixture {
  bannerLabel: string;
  documentTitle: string;
  subtitle: string;
  projectName: string;
  clientName: string;
  category: string;
  preparedBy: string;
  dateLabel: string;
  executiveSummary: string;
  leadQuote: string;
  highlights: Array<{ title: string; detail: string }>;
  requirements: Array<{
    code: string;
    title: string;
    description: string;
    classification: "confirmed" | "unclear" | "missing" | "conflicting";
    priority: "high" | "medium" | "low";
    evidenceId: string;
  }>;
  clarifications: Array<{
    id: string;
    question: string;
    reason: string;
    status: "open" | "resolved";
    clientResponse: string | null;
  }>;
  checklist: Array<{
    label: string;
    priority: "high" | "medium" | "low";
    completed: boolean;
  }>;
  evidence: Array<{
    id: string;
    sourceTitle: string;
    sourceType: string;
    location: string;
    quote: string;
  }>;
}

export const SHARED_VISUAL_PREVIEW_FIXTURE: VisualPreviewFixture = {
  bannerLabel: "Sample content — design preview only.",
  documentTitle: "Northstar Commerce Platform",
  subtitle: "Client Delivery & Technical Scope Specification",
  projectName: "Northstar Commerce Portal",
  clientName: "Sample Client Group",
  category: "Digital Product & Web Platform",
  preparedBy: "BriefReady Studio",
  dateLabel: "December 2026",
  executiveSummary:
    "This illustrative specification outlines the confirmed platform capabilities, unresolved scope items, open client clarifications, and evidence-backed delivery checklist for the Northstar Commerce Portal. All commitments remain strictly grounded in verified client inputs, while ambiguous or missing operational parameters are explicitly marked To be confirmed.",
  leadQuote:
    "Customers need a fast mobile storefront with saved order history, real-time inventory visibility, and clear delivery windows before the seasonal launch.",
  highlights: [
    {
      title: "Confirmed Core Flows",
      detail: "Customer authentication, catalog filtering, and single-page checkout are verified across two client sources.",
    },
    {
      title: "Unresolved Scope Items",
      detail: "Multi-warehouse fulfillment rules and final launch date remain To be confirmed pending client sign-off.",
    },
    {
      title: "Evidence Traceability",
      detail: "Every requirement row maps directly to quoted source excerpts with page and line coordinates.",
    },
    {
      title: "Acceptance Readiness",
      detail: "Sign-off criteria and QA verification steps are tracked in the actionable delivery checklist.",
    },
  ],
  requirements: [
    {
      code: "REQ-001",
      title: "Customer Account & Order History",
      description: "Returning buyers sign in with email to view past orders and saved addresses.",
      classification: "confirmed",
      priority: "high",
      evidenceId: "EV-101",
    },
    {
      code: "REQ-002",
      title: "Responsive Product Catalog",
      description: "Filterable category grid with variant selection and live stock badges.",
      classification: "confirmed",
      priority: "high",
      evidenceId: "EV-101",
    },
    {
      code: "REQ-003",
      title: "Automated Inventory Webhook",
      description: "Sync SKU availability every 5 minutes from the warehouse ERP endpoint.",
      classification: "confirmed",
      priority: "medium",
      evidenceId: "EV-102",
    },
    {
      code: "REQ-004",
      title: "Regional Shipping Tiers",
      description: "Express vs standard courier rules are partially specified — To be confirmed.",
      classification: "unclear",
      priority: "medium",
      evidenceId: "EV-102",
    },
    {
      code: "REQ-005",
      title: "Checkout Currency Scope",
      description: "Conflicting notes reference single-currency checkout vs dual-currency display.",
      classification: "conflicting",
      priority: "high",
      evidenceId: "EV-103",
    },
    {
      code: "REQ-006",
      title: "Target Go-Live & Budget Cap",
      description: "Final launch milestone date and commercial budget ceiling — To be confirmed.",
      classification: "missing",
      priority: "high",
      evidenceId: "—",
    },
  ],
  clarifications: [
    {
      id: "CLR-01",
      question: "Should launch support single-currency checkout first, or dual-currency display?",
      reason: "Client email and call notes contain conflicting currency expectations.",
      status: "open",
      clientResponse: null,
    },
    {
      id: "CLR-02",
      question: "Which courier SLA applies to express regional orders?",
      reason: "Delivery window was left unspecified in the initial scope brief.",
      status: "resolved",
      clientResponse: "Standard 3–5 business days; express tier deferred to Phase 2.",
    },
  ],
  checklist: [
    { label: "Verify REQ-001 customer sign-in and session persistence", priority: "high", completed: true },
    { label: "Validate REQ-002 catalog filtering on mobile viewports", priority: "high", completed: true },
    { label: "Test REQ-003 ERP inventory webhook retry handling", priority: "medium", completed: false },
    { label: "Confirm final launch date and currency decision with client", priority: "high", completed: false },
  ],
  evidence: [
    {
      id: "EV-101",
      sourceTitle: "Client Discovery Notes",
      sourceType: "Message",
      location: "Line 4",
      quote: "Buyers must sign in easily, browse variants on mobile, and track previous orders.",
    },
    {
      id: "EV-102",
      sourceTitle: "Operations Architecture Brief",
      sourceType: "PDF",
      location: "Page 2, Para 3",
      quote: "Stock counts should refresh from our warehouse ERP every five minutes.",
    },
    {
      id: "EV-103",
      sourceTitle: "Stakeholder Follow-Up",
      sourceType: "DOCX",
      location: "Page 1, Line 12",
      quote: "Let us launch locally first, though international currency display may be needed.",
    },
  ],
};

function esc(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mergeCustomization(
  design: VisualDocumentTemplate,
  overrides?: Partial<DesignCustomizationValues> | null
): DesignCustomizationValues {
  const base = design.defaultStyling;
  if (!overrides) return { ...base };
  return {
    ...base,
    ...Object.fromEntries(
      Object.entries(overrides).filter(([, v]) => v !== undefined && v !== null)
    ),
  } as DesignCustomizationValues;
}

function computeStyleHash(cfg: DesignCustomizationValues): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(cfg))
    .digest("hex")
    .slice(0, 14);
}

function badgeClass(c: string): string {
  if (c === "confirmed" || c === "resolved") return "badge-confirmed";
  if (c === "conflicting") return "badge-conflicting";
  if (c === "missing") return "badge-missing";
  return "badge-unclear";
}

function renderSharedSectionsHtml(
  designId: string,
  f: VisualPreviewFixture
): string {
  const isEditorial = designId === "vdesign_03_creative_editorial";
  const isBiz = designId === "vdesign_02_biz_report";
  const isBrochure = designId === "vdesign_05_creative_brochure";
  const isTech = designId === "vdesign_06_technical_pro";
  const isWhitepaper = designId === "vdesign_07_modern_whitepaper";

  const secTitle = (num: string, title: string) => {
    if (isBrochure) {
      return `<div class="sec-head-badge"><span class="num-badge">${num}</span><h2>${esc(title)}</h2></div>`;
    }
    if (isWhitepaper || isTech) {
      return `<h2><span class="sec-num">${num}.</span> ${esc(title)}</h2>`;
    }
    return `<h2>${esc(title)}</h2>`;
  };

  const tocHtml =
    designId === "vdesign_01_executive_premium" || isBiz || isTech
      ? `<section class="toc-block">
          <div class="toc-label">Contents</div>
          <div class="toc-grid">
            <div><span>01</span> Executive Overview &amp; Scope</div>
            <div><span>02</span> Verified &amp; Unresolved Requirements</div>
            <div><span>03</span> Client Clarifications &amp; Decisions</div>
            <div><span>04</span> Delivery Checklist &amp; Evidence</div>
          </div>
        </section>`
      : "";

  const summaryHtml = isBiz
    ? `<p class="dropcap">${esc(f.executiveSummary)}</p>
       <div class="info-box"><span class="info-icon">i</span><div><strong>Key Scope Guardrail:</strong> Confirmed capabilities are separated from unconfirmed items marked <em>To be confirmed</em>.</div></div>`
    : `<p>${esc(f.executiveSummary)}</p>`;

  const quoteHtml = isEditorial
    ? `<blockquote class="editorial-quote">&ldquo;${esc(f.leadQuote)}&rdquo;<cite>— ${esc(f.evidence[0].sourceTitle)} (${esc(f.evidence[0].location)})</cite></blockquote>`
    : `<blockquote class="std-quote">&ldquo;${esc(f.leadQuote)}&rdquo;</blockquote>`;

  const highlightsHtml = isBrochure
    ? `<div class="two-col-grid">${f.highlights
        .map(
          (h, i) =>
            `<div class="feature-card"><span class="card-step">0${i + 1}</span><h3>${esc(h.title)}</h3><p>${esc(h.detail)}</p></div>`
        )
        .join("")}</div>`
    : `<div class="highlights-strip">${f.highlights
        .slice(0, 3)
        .map(
          (h) =>
            `<div class="hl-item"><strong>${esc(h.title)}</strong><span>${esc(h.detail)}</span></div>`
        )
        .join("")}</div>`;

  const reqTableHtml = `<table>
    <thead>
      <tr>
        <th style="width:13%">ID</th>
        <th style="width:27%">Requirement</th>
        <th style="width:36%">Specification</th>
        <th style="width:14%">Status</th>
        <th style="width:10%">Ref</th>
      </tr>
    </thead>
    <tbody>
      ${f.requirements
        .map(
          (r) => `<tr>
            <td class="mono">${esc(r.code)}</td>
            <td><strong>${esc(r.title)}</strong></td>
            <td>${esc(r.description)}</td>
            <td><span class="badge ${badgeClass(r.classification)}">${esc(r.classification)}</span></td>
            <td class="mono">${esc(r.evidenceId)}</td>
          </tr>`
        )
        .join("")}
    </tbody>
  </table>`;

  const clarHtml = `<div class="clar-list">${f.clarifications
    .map(
      (c) => `<div class="clar-card">
        <div class="clar-head">
          <span class="mono">${esc(c.id)}</span>
          <span class="badge ${badgeClass(c.status)}">${esc(c.status)}</span>
        </div>
        <p class="clar-q">${esc(c.question)}</p>
        <p class="clar-meta"><strong>Reason:</strong> ${esc(c.reason)}</p>
        <p class="clar-meta"><strong>Client Response:</strong> ${esc(c.clientResponse || "Awaiting client confirmation — To be confirmed.")}</p>
      </div>`
    )
    .join("")}</div>`;

  const checklistHtml = `<ul class="checklist">${f.checklist
    .map(
      (item) => `<li class="${item.completed ? "done" : ""}">
        <span class="chk-box">${item.completed ? "&#10003;" : ""}</span>
        <span class="chk-text">${esc(item.label)}</span>
        <span class="chk-pri">${esc(item.priority)}</span>
      </li>`
    )
    .join("")}</ul>`;

  const evidenceHtml = `<div class="evidence-grid">${f.evidence
    .map(
      (ev) => `<div class="ev-card">
        <div class="ev-top"><span class="mono">${esc(ev.id)}</span><span>${esc(ev.sourceTitle)} · ${esc(ev.location)}</span></div>
        <p class="ev-quote">&ldquo;${esc(ev.quote)}&rdquo;</p>
      </div>`
    )
    .join("")}</div>`;

  const signOffHtml =
    designId === "vdesign_04_corporate_proposal"
      ? `<div class="signoff-grid">
          <div><div class="sig-line"></div><span>Client Representative · To be confirmed</span></div>
          <div><div class="sig-line"></div><span>Delivery Lead · ${esc(f.preparedBy)}</span></div>
        </div>`
      : "";

  return `
    ${tocHtml}
    <section class="doc-section">
      ${secTitle("1", "Executive Overview & Scope")}
      ${summaryHtml}
      ${quoteHtml}
      ${highlightsHtml}
    </section>

    <section class="doc-section page-break-before">
      ${secTitle("2", "Requirements & Classification Matrix")}
      <p class="sec-intro">Confirmed capabilities, unclear dependencies, conflicting inputs, and missing commercial or schedule items.</p>
      ${reqTableHtml}
    </section>

    <section class="doc-section">
      ${secTitle("3", "Open Clarifications & Client Decisions")}
      ${clarHtml}
    </section>

    <section class="doc-section page-break-before">
      ${secTitle("4", "Actionable Delivery Checklist")}
      ${checklistHtml}
    </section>

    <section class="doc-section">
      ${secTitle("5", "Source Evidence Appendix")}
      ${evidenceHtml}
      ${signOffHtml}
    </section>
  `;
}

function buildCoverHtml(
  design: VisualDocumentTemplate,
  f: VisualPreviewFixture
): string {
  switch (design.id) {
    case "vdesign_01_executive_premium":
      return `<div class="cover cover-folio-report">
        <div class="cover-plate">
          <div class="cover-kicker">${esc(f.bannerLabel)}</div>
          <div class="cover-brand">${esc(f.preparedBy)}</div>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="cover-sub">${esc(f.subtitle)}</p>
        </div>
        <div class="cover-meta-bar">
          <div><span>Client</span><strong>${esc(f.clientName)}</strong></div>
          <div><span>Category</span><strong>${esc(f.category)}</strong></div>
          <div><span>Prepared</span><strong>${esc(f.dateLabel)}</strong></div>
        </div>
      </div>`;

    case "vdesign_02_biz_report":
      return `<div class="cover cover-biz-report">
        <div class="biz-accent-strip"></div>
        <div class="biz-cover-inner">
          <span class="cover-kicker">${esc(f.bannerLabel)}</span>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="cover-sub">${esc(f.subtitle)}</p>
          <div class="biz-meta-card">
            <div><span>Client</span><strong>${esc(f.clientName)}</strong></div>
            <div><span>Project</span><strong>${esc(f.projectName)}</strong></div>
            <div><span>Date</span><strong>${esc(f.dateLabel)}</strong></div>
          </div>
        </div>
      </div>`;

    case "vdesign_03_creative_editorial":
      return `<div class="cover cover-editorial">
        <div class="ed-masthead">
          <span>${esc(f.preparedBy)}</span>
          <span>${esc(f.dateLabel)}</span>
        </div>
        <div class="ed-center">
          <p class="ed-kicker">${esc(f.bannerLabel)}</p>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="ed-sub">${esc(f.subtitle)}</p>
        </div>
        <div class="ed-footer-rule">
          <span>Prepared for ${esc(f.clientName)}</span>
          <span>${esc(f.category)}</span>
        </div>
      </div>`;

    case "vdesign_04_corporate_proposal":
      return `<div class="cover cover-docraptor-proposal">
        <div class="prop-top-bar"></div>
        <div class="prop-cover-body">
          <span class="prop-tag">${esc(f.bannerLabel)}</span>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="prop-sub">${esc(f.subtitle)}</p>
          <div class="prop-meta-grid">
            <div><label>Prepared For</label><strong>${esc(f.clientName)}</strong></div>
            <div><label>Project</label><strong>${esc(f.projectName)}</strong></div>
            <div><label>Category</label><strong>${esc(f.category)}</strong></div>
            <div><label>Date</label><strong>${esc(f.dateLabel)}</strong></div>
          </div>
        </div>
      </div>`;

    case "vdesign_05_creative_brochure":
      return `<div class="cover cover-docraptor-brochure">
        <div class="bro-circle-lg"></div>
        <div class="bro-circle-sm"></div>
        <div class="bro-inner">
          <span class="bro-pill">${esc(f.bannerLabel)}</span>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="bro-sub">${esc(f.subtitle)}</p>
          <div class="bro-meta">${esc(f.clientName)} &middot; ${esc(f.dateLabel)}</div>
        </div>
      </div>`;

    case "vdesign_06_technical_pro":
      return `<div class="cover cover-technical">
        <div class="tech-banner">${esc(f.bannerLabel)}</div>
        <h1>${esc(f.documentTitle)}</h1>
        <p class="tech-sub">${esc(f.subtitle)}</p>
        <table class="tech-ctrl-table">
          <tr><th>Document ID</th><td class="mono">SPEC-SAMPLE-01</td><th>Status</th><td>Draft / Design Preview</td></tr>
          <tr><th>Client</th><td>${esc(f.clientName)}</td><th>Date</th><td>${esc(f.dateLabel)}</td></tr>
          <tr><th>Category</th><td>${esc(f.category)}</td><th>Author</th><td>${esc(f.preparedBy)}</td></tr>
        </table>
      </div>`;

    case "vdesign_07_modern_whitepaper":
      return `<div class="cover cover-whitepaper">
        <div class="wp-top-note">${esc(f.bannerLabel)}</div>
        <div class="wp-bottom">
          <div class="wp-date">${esc(f.dateLabel)}</div>
          <h1>${esc(f.documentTitle)}</h1>
          <p class="wp-sub">${esc(f.subtitle)}</p>
          <div class="wp-author">${esc(f.preparedBy)} &mdash; Prepared for ${esc(f.clientName)}</div>
        </div>
      </div>`;

    case "vdesign_08_modern_minimalist":
    default:
      return `<div class="cover cover-minimalist">
        <p class="min-kicker">${esc(f.bannerLabel)}</p>
        <h1>${esc(f.documentTitle)}</h1>
        <p class="min-sub">${esc(f.subtitle)}</p>
        <div class="min-meta">
          <span>${esc(f.clientName)}</span>
          <span>&bull;</span>
          <span>${esc(f.dateLabel)}</span>
        </div>
      </div>`;
  }
}

function buildPackSlotValues(
  pack: LoadedTemplatePack,
  f: VisualPreviewFixture
): Record<string, string> {
  const reqRows = f.requirements
    .map(
      (r) => `<tr>
        <td class="col-code">${esc(r.code)}</td>
        <td class="col-title"><strong>${esc(r.title)}</strong><div class="row-desc">${esc(r.description)}</div></td>
        <td class="col-cls"><span class="status-pill status-${esc(r.classification)}">${esc(r.classification)}</span></td>
        <td class="col-pri">${esc(r.priority)}</td>
        <td class="col-ev">${esc(r.evidenceId)}</td>
      </tr>`
    )
    .join("");

  const clarRows = f.clarifications
    .map(
      (c) => `<tr>
        <td class="col-code">${esc(c.id)}</td>
        <td><strong>${esc(c.question)}</strong><div class="row-desc">${esc(c.reason)}</div></td>
        <td><span class="status-pill status-${esc(c.status)}">${esc(c.status)}</span></td>
        <td>${esc(c.clientResponse ?? "To be confirmed")}</td>
      </tr>`
    )
    .join("");

  const clarCards = f.clarifications
    .map(
      (c) => `<div class="clar-item">
        <div class="clar-item-head">
          <span class="mono-id">${esc(c.id)}</span>
          <span class="status-pill status-${esc(c.status)}">${esc(c.status)}</span>
        </div>
        <div class="clar-item-q">${esc(c.question)}</div>
        <div class="clar-item-reason">${esc(c.reason)}</div>
        <div class="clar-item-ans">Client response: ${esc(c.clientResponse ?? "To be confirmed")}</div>
      </div>`
    )
    .join("");

  const evRows = f.evidence
    .map(
      (e) => `<tr>
        <td class="col-code">${esc(e.id)}</td>
        <td><strong>${esc(e.sourceTitle)}</strong><div class="row-desc">${esc(e.sourceType)} &middot; ${esc(e.location)}</div></td>
        <td class="quote-cell">&ldquo;${esc(e.quote)}&rdquo;</td>
      </tr>`
    )
    .join("");

  const evCards = f.evidence
    .map(
      (e) => `<div class="ev-item">
        <div class="ev-item-head">
          <span class="mono-id">${esc(e.id)}</span>
          <span class="ev-src">${esc(e.sourceTitle)} &middot; ${esc(e.location)}</span>
        </div>
        <blockquote class="ev-item-quote">&ldquo;${esc(e.quote)}&rdquo;</blockquote>
      </div>`
    )
    .join("");

  const chkRows = f.checklist
    .map(
      (item, idx) => `<tr>
        <td class="col-code">${String(idx + 1).padStart(2, "0")}</td>
        <td>${esc(item.label)}</td>
        <td class="col-pri">${esc(item.priority)}</td>
        <td><span class="status-pill ${item.completed ? "status-confirmed" : "status-unclear"}">${item.completed ? "Done" : "Pending"}</span></td>
      </tr>`
    )
    .join("");

  const chkItems = f.checklist
    .map(
      (item) => `<li class="chk-row">
        <span class="chk-mark">${item.completed ? "&#10003;" : ""}</span>
        <span class="chk-label">${esc(item.label)}</span>
        <span class="chk-meta">${esc(item.priority)}</span>
      </li>`
    )
    .join("");

  return {
    DESIGN_NAME: esc(pack.manifest.name),
    SOURCE_NAME: esc(pack.manifest.provenance.sourceName),
    BANNER_LABEL: esc(f.bannerLabel),
    DOC_TITLE: esc(f.documentTitle),
    DOC_SUBTITLE: esc(f.subtitle),
    PROJECT_NAME: esc(f.projectName),
    CLIENT_NAME: esc(f.clientName),
    CATEGORY: esc(f.category),
    PREPARED_BY: esc(f.preparedBy),
    DATE_LABEL: esc(f.dateLabel),
    EXECUTIVE_SUMMARY: esc(f.executiveSummary),
    LEAD_QUOTE: esc(f.leadQuote),
    HIGHLIGHT_1_TITLE: esc(f.highlights[0]?.title ?? ""),
    HIGHLIGHT_1_DETAIL: esc(f.highlights[0]?.detail ?? ""),
    HIGHLIGHT_2_TITLE: esc(f.highlights[1]?.title ?? ""),
    HIGHLIGHT_2_DETAIL: esc(f.highlights[1]?.detail ?? ""),
    HIGHLIGHT_3_TITLE: esc(f.highlights[2]?.title ?? ""),
    HIGHLIGHT_3_DETAIL: esc(f.highlights[2]?.detail ?? ""),
    REQUIREMENTS_ROWS: reqRows,
    CLARIFICATIONS_ROWS: clarRows,
    CLARIFICATIONS_CARDS: clarCards,
    EVIDENCE_ROWS: evRows,
    EVIDENCE_CARDS: evCards,
    CHECKLIST_ROWS: chkRows,
    CHECKLIST_ITEMS: chkItems,
    REQUIREMENTS_COUNT: String(f.requirements.length),
    CONFIRMED_COUNT: String(f.requirements.filter((r) => r.classification === "confirmed").length),
    OPEN_CLAR_COUNT: String(f.clarifications.filter((c) => c.status === "open").length),
    CHECKLIST_COUNT: String(f.checklist.length),
    EVIDENCE_COUNT: String(f.evidence.length),
  };
}

function cssStr(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ");
}

function renderTemplatePackHtml(
  pack: LoadedTemplatePack,
  cfg: DesignCustomizationValues,
  f: VisualPreviewFixture
): string {
  const pageDims =
    cfg.pageSize === "Letter"
      ? cfg.orientation === "landscape"
        ? "11in 8.5in"
        : "8.5in 11in"
      : cfg.orientation === "landscape"
      ? "297mm 210mm"
      : "210mm 297mm";

  const baseVarsCss = `
    :root {
      --document-primary: ${cfg.primaryColor};
      --document-secondary: ${cfg.secondaryColor};
      --document-accent: ${cfg.accentColor};
      --document-text: ${cfg.bodyTextColor};
      --document-heading: ${cfg.headingColor};
      --document-background: ${cfg.backgroundColor};
      --document-table-header: ${cfg.tableHeaderColor};
      --document-table-border: ${cfg.tableBorderColor};
      --font-heading: ${cfg.headingFont};
      --font-body: ${cfg.bodyFont};
      --font-mono: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      --body-size-pt: ${cfg.bodySizePt}pt;
      --heading-scale: ${cfg.headingScale};
      --line-height: ${cfg.lineHeight};
      --para-spacing-pt: ${cfg.paragraphSpacingPt}pt;
      --page-margin-mm: ${cfg.marginMm}mm;
    }

    @page {
      size: ${pageDims};
      margin: ${cfg.marginMm}mm;
      ${
        cfg.showHeader
          ? `@top-left { content: "${cssStr(f.documentTitle)}"; font-family: var(--font-heading); font-size: 7.5pt; color: #64748b; }
             @top-right { content: "${cssStr(f.bannerLabel)}"; font-family: var(--font-mono); font-size: 7pt; color: #64748b; }`
          : "@top-left { content: none; } @top-right { content: none; }"
      }
      ${
        cfg.showFooter
          ? `@bottom-left { content: "${cssStr(pack.manifest.name)} · ${cssStr(f.preparedBy)}"; font-family: var(--font-heading); font-size: 7.5pt; color: #64748b; }`
          : "@bottom-left { content: none; }"
      }
      ${
        cfg.showPageNumbers
          ? `@bottom-right { content: counter(page) " / " counter(pages); font-family: var(--font-mono); font-size: 7.5pt; color: #64748b; }`
          : "@bottom-right { content: none; }"
      }
    }

    @page cover {
      margin: 0;
      @top-left { content: none; }
      @top-right { content: none; }
      @bottom-left { content: none; }
      @bottom-right { content: none; }
    }

    @page :first {
      ${cfg.showCover ? "margin: 0; @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; }" : ""}
    }
  `;

  let bodyHtml = pack.layoutHtml;
  if (!cfg.showCover) {
    bodyHtml = bodyHtml.replace(
      /<section[^>]*class="[^"]*cover-page[^"]*"[\s\S]*?<\/section>/i,
      ""
    );
  }

  const slots = buildPackSlotValues(pack, f);
  for (const [k, v] of Object.entries(slots)) {
    bodyHtml = bodyHtml.split(`{{${k}}}`).join(v);
  }
  for (const [assetName, dataUri] of Object.entries(pack.assetDataUris)) {
    bodyHtml = bodyHtml.split(`{{ASSET:${assetName}}}`).join(dataUri);
  }

  let themeCss = pack.themeCss.split("{{DESIGN_NAME}}").join(cssStr(pack.manifest.name));
  for (const [assetName, dataUri] of Object.entries(pack.assetDataUris)) {
    themeCss = themeCss.split(`{{ASSET:${assetName}}}`).join(dataUri);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(pack.manifest.name)} — ${esc(f.documentTitle)}</title>
  <style>${baseVarsCss}\n${themeCss}</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

let sharedChromiumBrowserPromise: Promise<Browser> | null = null;
let chromiumCleanupHookRegistered = false;

export async function closeSharedChromiumBrowser(): Promise<void> {
  const p = sharedChromiumBrowserPromise;
  sharedChromiumBrowserPromise = null;
  if (p) {
    try {
      const b = await p;
      await b.close();
    } catch {
      // ignore
    }
  }
}

export async function getSharedChromiumBrowser(): Promise<Browser> {
  if (!chromiumCleanupHookRegistered) {
    chromiumCleanupHookRegistered = true;
    const closeShared = () => {
      void closeSharedChromiumBrowser();
    };
    process.once("beforeExit", closeShared);
    process.once("SIGINT", closeShared);
    process.once("SIGTERM", closeShared);
  }
  if (sharedChromiumBrowserPromise) {
    try {
      const existing = await sharedChromiumBrowserPromise;
      if (existing.isConnected()) return existing;
    } catch {
      sharedChromiumBrowserPromise = null;
    }
  }
  sharedChromiumBrowserPromise = launchChromiumBrowser();
  try {
    const browser = await sharedChromiumBrowserPromise;
    browser.once("disconnected", () => {
      sharedChromiumBrowserPromise = null;
    });
    return browser;
  } catch (err) {
    sharedChromiumBrowserPromise = null;
    throw err;
  }
}

export async function renderVisualDesignPdfBuffer(
  html: string,
  cfg: DesignCustomizationValues
): Promise<Buffer> {
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext();
  try {
    const page = await context.newPage();

    const fontErrors: string[] = [];
    await page.route("**/*", async (route) => {
      if (await fulfillRenderingFont(route, fontErrors)) return;
      const url = route.request().url();
      if (
        url === "about:blank" ||
        /^data:image\/(?:png|jpeg|webp);base64,/i.test(url) ||
        /^data:font\//i.test(url)
      ) {
        void route.continue();
      } else {
        void route.abort();
      }
    });

    const fonts = renderingFontCss(html, cfg.headingFont, cfg.bodyFont);
    const style = `<style>${fonts}\n${themeFontProperties(cfg.headingFontSelection, cfg.bodyFontSelection)}</style>`;
    await page.setContent(html.replace("</head>", style + "</head>"), { waitUntil: "load" });
    await checkRenderingFonts(page, fontErrors);
    const pdfBytes = await page.pdf({
      format: cfg.pageSize,
      landscape: cfg.orientation === "landscape",
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    return Buffer.from(pdfBytes);
  } finally {
    await context.close();
  }
}

export function renderVisualDesignHtml(
  design: VisualDocumentTemplate,
  overrides?: Partial<DesignCustomizationValues> | null
): { html: string; resolvedCustomization: DesignCustomizationValues } {
  const cfg = mergeCustomization(design, overrides);
  const f = SHARED_VISUAL_PREVIEW_FIXTURE;

  const pack = getTemplatePackById(design.id);
  if (pack) {
    return {
      html: renderTemplatePackHtml(pack, cfg, f),
      resolvedCustomization: cfg,
    };
  }

  const h1SizePt = Math.round(cfg.bodySizePt * 2.5 * cfg.headingScale * 10) / 10;
  const h2SizePt = Math.round(cfg.bodySizePt * 1.45 * cfg.headingScale * 10) / 10;
  const h3SizePt = Math.round(cfg.bodySizePt * 1.12 * cfg.headingScale * 10) / 10;

  const pageDims =
    cfg.pageSize === "Letter"
      ? cfg.orientation === "landscape"
        ? "11in 8.5in"
        : "8.5in 11in"
      : cfg.orientation === "landscape"
      ? "297mm 210mm"
      : "210mm 297mm";

  const css = `
    :root {
      --document-primary: ${cfg.primaryColor};
      --document-secondary: ${cfg.secondaryColor};
      --document-accent: ${cfg.accentColor};
      --document-text: ${cfg.bodyTextColor};
      --document-heading: ${cfg.headingColor};
      --document-background: ${cfg.backgroundColor};
      --document-table-header: ${cfg.tableHeaderColor};
      --document-table-border: ${cfg.tableBorderColor};
      --font-heading: ${cfg.headingFont};
      --font-body: ${cfg.bodyFont};
      --font-mono: 'JetBrains Mono', Consolas, 'Courier New', monospace;
    }

    @page {
      size: ${pageDims};
      margin: ${cfg.marginMm}mm;
      ${
        cfg.showHeader
          ? `@top-left { content: "${esc(f.documentTitle)}"; font-family: var(--font-heading); font-size: 7.5pt; color: #6b7280; }
             @top-right { content: "${esc(f.bannerLabel)}"; font-family: var(--font-mono); font-size: 7pt; color: #6b7280; }`
          : ""
      }
      ${
        cfg.showFooter
          ? `@bottom-left { content: "${esc(design.name)} · ${esc(f.preparedBy)}"; font-family: var(--font-heading); font-size: 7.5pt; color: #6b7280; }`
          : ""
      }
      ${
        cfg.showPageNumbers
          ? `@bottom-right { content: "Page " counter(page) " of " counter(pages); font-family: var(--font-mono); font-size: 7.5pt; color: #6b7280; }`
          : ""
      }
    }
    @page :first {
      ${cfg.showCover ? "@top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; }" : ""}
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--document-background);
      color: var(--document-text);
      font-family: var(--font-body);
      font-size: ${cfg.bodySizePt}pt;
      line-height: ${cfg.lineHeight};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .sample-ribbon {
      font-family: var(--font-mono);
      font-size: 7.5pt;
      color: #4b5563;
      border-bottom: 1px solid var(--document-table-border);
      padding-bottom: 4pt;
      margin-bottom: 12pt;
    }

    h1, h2, h3 {
      font-family: var(--font-heading);
      color: var(--document-heading);
      margin: 0 0 6pt 0;
      line-height: 1.2;
      break-after: avoid;
    }
    h1 { font-size: ${h1SizePt}pt; }
    h2 {
      font-size: ${h2SizePt}pt;
      margin-top: 14pt;
      margin-bottom: 8pt;
      padding-bottom: 4pt;
      border-bottom: 1.5px solid var(--document-primary);
    }
    h3 { font-size: ${h3SizePt}pt; }
    p { margin: 0 0 ${cfg.paragraphSpacingPt}pt 0; }
    .mono { font-family: var(--font-mono); font-size: 8.2pt; }
    .page-break-before { break-before: page; }

    /* Cover variations */
    .cover { min-height: 235mm; display: flex; flex-direction: column; break-after: page; }
    .cover-folio-report { background: var(--document-secondary); color: #fff; margin: -${cfg.marginMm}mm; padding: ${cfg.marginMm}mm; min-height: 296mm; justify-content: space-between; }
    .cover-folio-report .cover-plate { background: var(--document-primary); padding: 18mm 14mm; border-radius: 3px; }
    .cover-folio-report h1 { color: #fff; font-size: ${Math.round(h1SizePt * 1.15)}pt; margin: 10pt 0 6pt; }
    .cover-folio-report .cover-kicker { font-family: var(--font-mono); font-size: 8pt; text-transform: uppercase; letter-spacing: 0.12em; opacity: 0.8; }
    .cover-folio-report .cover-brand { font-family: var(--font-heading); font-weight: 700; font-size: 12pt; margin-top: 10pt; opacity: 0.9; }
    .cover-folio-report .cover-sub { font-size: 12pt; opacity: 0.9; margin: 0; }
    .cover-meta-bar { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12pt; border-top: 1px solid rgba(255,255,255,0.28); padding-top: 12pt; }
    .cover-meta-bar span { display: block; font-family: var(--font-mono); font-size: 7.5pt; text-transform: uppercase; opacity: 0.72; }
    .cover-meta-bar strong { font-size: 9.5pt; }

    .cover-biz-report { border: 2px solid var(--document-primary); padding: 14mm; justify-content: space-between; }
    .biz-accent-strip { height: 12mm; background: var(--document-primary); margin: -14mm -14mm 12mm; }
    .cover-biz-report h1 { font-size: ${Math.round(h1SizePt * 1.2)}pt; color: var(--document-primary); }
    .biz-meta-card { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10pt; background: var(--document-accent); padding: 10pt; border-radius: 6px; margin-top: 24mm; }
    .biz-meta-card span { display: block; font-size: 7.5pt; text-transform: uppercase; color: #64748b; }

    .cover-editorial { justify-content: space-between; border-top: 2px solid var(--document-primary); border-bottom: 1px solid var(--document-table-border); padding: 10mm 0; }
    .ed-masthead, .ed-footer-rule { display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 8pt; text-transform: uppercase; letter-spacing: 0.1em; color: var(--document-primary); border-bottom: 1px solid var(--document-table-border); padding-bottom: 6pt; }
    .ed-footer-rule { border-bottom: none; border-top: 1px solid var(--document-table-border); padding-top: 6pt; }
    .ed-center { padding: 30mm 0; }
    .ed-center h1 { font-size: ${Math.round(h1SizePt * 1.3)}pt; font-weight: 400; }
    .ed-kicker { font-family: var(--font-mono); font-size: 8pt; color: var(--document-primary); text-transform: uppercase; letter-spacing: 0.14em; }

    .cover-docraptor-proposal { justify-content: flex-start; }
    .prop-top-bar { height: 6mm; background: var(--document-primary); margin-bottom: 24mm; }
    .prop-tag { display: inline-block; background: var(--document-accent); color: var(--document-secondary); font-family: var(--font-mono); font-size: 8pt; padding: 3pt 8pt; border-left: 3px solid var(--document-primary); margin-bottom: 12pt; }
    .prop-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; margin-top: 24mm; padding-top: 12pt; border-top: 1px solid var(--document-table-border); }
    .prop-meta-grid label { display: block; font-family: var(--font-mono); font-size: 7.5pt; text-transform: uppercase; color: #64748b; }

    .cover-docraptor-brochure { position: relative; background: var(--document-secondary); color: #fff; margin: -${cfg.marginMm}mm; padding: 24mm; min-height: 296mm; justify-content: center; overflow: hidden; }
    .bro-circle-lg { position: absolute; right: -45mm; top: -35mm; width: 140mm; height: 140mm; border-radius: 999px; background: var(--document-primary); opacity: 0.35; }
    .bro-circle-sm { position: absolute; left: -25mm; bottom: -25mm; width: 90mm; height: 90mm; border-radius: 999px; background: var(--document-primary); opacity: 0.25; }
    .bro-inner { position: relative; z-index: 2; }
    .bro-inner h1 { color: #fff; font-size: ${Math.round(h1SizePt * 1.25)}pt; }
    .bro-pill { display: inline-block; border: 1px solid var(--document-primary); padding: 3pt 10pt; border-radius: 999px; font-family: var(--font-mono); font-size: 8pt; margin-bottom: 12pt; }

    .cover-technical { min-height: auto; break-after: auto; border-bottom: 2px solid var(--document-primary); padding-bottom: 12pt; margin-bottom: 14pt; }
    .tech-banner { font-family: var(--font-mono); font-size: 7.5pt; color: var(--document-primary); text-transform: uppercase; margin-bottom: 4pt; }
    .tech-ctrl-table { margin-top: 8pt; }

    .cover-whitepaper { justify-content: space-between; }
    .wp-top-note { font-family: var(--font-mono); font-size: 8pt; color: #64748b; }
    .wp-bottom { border-left: 4px solid var(--document-primary); padding-left: 14pt; margin-bottom: 18mm; }
    .wp-date { font-family: var(--font-mono); font-size: 8.5pt; color: var(--document-primary); margin-bottom: 6pt; }
    .wp-sub { font-style: italic; font-size: 12pt; color: #475569; }

    .cover-minimalist { justify-content: center; min-height: 200mm; }
    .min-kicker { font-family: var(--font-mono); font-size: 8pt; color: var(--document-primary); margin-bottom: 10pt; }
    .min-meta { display: flex; gap: 8pt; font-size: 9pt; color: #64748b; margin-top: 16pt; }

    /* Interior elements */
    .toc-block { background: var(--document-accent); border-left: 3px solid var(--document-primary); padding: 10pt 12pt; margin: 0 0 14pt; }
    .toc-label { font-family: var(--font-mono); font-size: 8pt; text-transform: uppercase; color: var(--document-primary); margin-bottom: 6pt; font-weight: 700; }
    .toc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4pt 14pt; font-size: 9pt; }
    .toc-grid span { font-family: var(--font-mono); color: var(--document-primary); font-weight: 700; margin-right: 4pt; }

    .dropcap::first-letter { float: left; font-size: 32pt; line-height: 0.85; padding-right: 6pt; font-weight: 700; color: var(--document-primary); font-family: var(--font-heading); }
    .info-box { display: flex; gap: 10pt; align-items: flex-start; background: var(--document-accent); border: 1px solid var(--document-primary); border-radius: 6px; padding: 8pt 10pt; margin: 10pt 0; }
    .info-icon { display: inline-flex; width: 18pt; height: 18pt; border-radius: 999px; background: var(--document-primary); color: #fff; align-items: center; justify-content: center; font-family: var(--font-mono); font-weight: 700; font-size: 9pt; flex-shrink: 0; }

    .editorial-quote { border-left: 2px solid var(--document-primary); padding: 6pt 0 6pt 12pt; margin: 10pt 0; font-style: italic; font-size: ${cfg.bodySizePt + 1}pt; }
    .editorial-quote cite { display: block; font-style: normal; font-family: var(--font-mono); font-size: 7.5pt; color: #64748b; margin-top: 4pt; }
    .std-quote { background: var(--document-accent); border-left: 3px solid var(--document-primary); padding: 8pt 12pt; margin: 10pt 0; font-style: italic; }

    .two-col-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10pt; margin: 10pt 0; }
    .feature-card { background: var(--document-accent); border-top: 2px solid var(--document-primary); padding: 8pt 10pt; }
    .card-step { font-family: var(--font-mono); font-size: 8pt; font-weight: 700; color: var(--document-primary); }
    .sec-head-badge { display: flex; align-items: center; gap: 8pt; margin-top: 14pt; margin-bottom: 8pt; border-bottom: 1.5px solid var(--document-primary); padding-bottom: 4pt; }
    .sec-head-badge h2 { border: none; margin: 0; padding: 0; }
    .num-badge { display: inline-flex; width: 20pt; height: 20pt; border-radius: 999px; background: var(--document-primary); color: #fff; align-items: center; justify-content: center; font-family: var(--font-mono); font-size: 8.5pt; font-weight: 700; }

    .highlights-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8pt; margin: 10pt 0; }
    .hl-item { border: 1px solid var(--document-table-border); padding: 7pt 9pt; background: var(--document-accent); }
    .hl-item strong { display: block; font-family: var(--font-heading); font-size: 8.8pt; color: var(--document-heading); margin-bottom: 2pt; }
    .hl-item span { font-size: 8pt; }

    table { width: 100%; border-collapse: collapse; margin: 8pt 0 12pt; font-size: ${Math.max(8, cfg.bodySizePt - 1)}pt; }
    th { background: var(--document-table-header); color: #fff; text-align: left; padding: 5.5pt 7pt; font-family: var(--font-heading); font-size: 8pt; text-transform: uppercase; letter-spacing: 0.04em; }
    td { padding: 5.5pt 7pt; border-bottom: 1px solid var(--document-table-border); vertical-align: top; }
    tr { break-inside: avoid; }
    .tech-ctrl-table th { width: 18%; background: var(--document-accent); color: var(--document-heading); border: 1px solid var(--document-table-border); }
    .tech-ctrl-table td { border: 1px solid var(--document-table-border); }

    .badge { display: inline-block; padding: 1.5pt 5pt; border-radius: 3px; font-family: var(--font-mono); font-size: 7pt; text-transform: uppercase; font-weight: 700; }
    .badge-confirmed { background: #dcfce7; color: #166534; }
    .badge-unclear { background: #fef9c3; color: #854d0e; }
    .badge-conflicting { background: #fee2e2; color: #991b1b; }
    .badge-missing { background: #f3f4f6; color: #374151; }

    .clar-list, .evidence-grid { display: grid; gap: 8pt; margin: 8pt 0; }
    .clar-card, .ev-card { border: 1px solid var(--document-table-border); padding: 8pt 10pt; break-inside: avoid; }
    .clar-head, .ev-top { display: flex; justify-content: space-between; font-size: 8pt; color: #475569; margin-bottom: 4pt; }
    .clar-q { font-weight: 700; margin-bottom: 3pt; }
    .clar-meta { font-size: 8.5pt; margin: 0 0 2pt; }
    .ev-quote { font-style: italic; margin: 0; }

    .checklist { list-style: none; padding: 0; margin: 8pt 0; }
    .checklist li { display: flex; align-items: center; gap: 8pt; padding: 5pt 0; border-bottom: 1px solid var(--document-table-border); }
    .chk-box { display: inline-flex; width: 12pt; height: 12pt; border: 1.5px solid var(--document-primary); align-items: center; justify-content: center; font-size: 8pt; font-weight: 700; color: var(--document-primary); flex-shrink: 0; }
    .chk-text { flex: 1; }
    .chk-pri { font-family: var(--font-mono); font-size: 7.5pt; text-transform: uppercase; color: #64748b; }

    .signoff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24pt; margin-top: 24pt; break-inside: avoid; }
    .sig-line { border-bottom: 1px solid var(--document-text); height: 20pt; margin-bottom: 4pt; }
    .signoff-grid span { font-family: var(--font-mono); font-size: 7.5pt; color: #64748b; }
  `;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(design.name)} — ${esc(f.documentTitle)}</title>
  <style>${css}</style>
</head>
<body>
  ${cfg.showCover ? buildCoverHtml(design, f) : ""}
  <div class="sample-ribbon">${esc(f.bannerLabel)} &middot; Design: ${esc(design.name)} (${esc(design.provenance.sourceName)})</div>
  ${renderSharedSectionsHtml(design.id, f)}
</body>
</html>`;

  return { html, resolvedCustomization: cfg };
}

const RASTER_ORIGIN = "https://briefready-raster.invalid/";
const PDFJS_MODULE_PATH = path.resolve(
  "node_modules",
  "pdfjs-dist",
  "legacy",
  "build",
  "pdf.min.mjs"
);
const PDFJS_WORKER_PATH = path.resolve(
  "node_modules",
  "pdfjs-dist",
  "legacy",
  "build",
  "pdf.worker.min.mjs"
);

async function rasterizePreviewPages(
  pdfPath: string,
  pngPrefix: string,
  firstPage: number,
  lastPage = firstPage
) {
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.route("**/*", async (route) => {
      const url = route.request().url();
      if (url === `${RASTER_ORIGIN}index.html`) {
        await route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html><body style="margin:0;background:#fff;"><canvas id="c"></canvas></body></html>',
        });
      } else if (url === `${RASTER_ORIGIN}pdf.min.mjs`) {
        await route.fulfill({
          contentType: "application/javascript",
          body: fs.readFileSync(PDFJS_MODULE_PATH),
        });
      } else if (url === `${RASTER_ORIGIN}pdf.worker.min.mjs`) {
        await route.fulfill({
          contentType: "application/javascript",
          body: fs.readFileSync(PDFJS_WORKER_PATH),
        });
      } else if (url === `${RASTER_ORIGIN}doc.pdf`) {
        await route.fulfill({
          contentType: "application/pdf",
          body: fs.readFileSync(pdfPath),
        });
      } else {
        await route.abort();
      }
    });

    await page.goto(`${RASTER_ORIGIN}index.html`);
    const pagesToRender: number[] = [];
    for (let n = firstPage; n <= lastPage; n++) {
      pagesToRender.push(n);
    }

    const encodedPages = await page.evaluate(
      async ({ origin, pages, scale }) => {
        const pdfjsLib = await import(`${origin}pdf.min.mjs`);
        pdfjsLib.GlobalWorkerOptions.workerSrc = `${origin}pdf.worker.min.mjs`;
        const pdfRes = await fetch(`${origin}doc.pdf`);
        const raw = new Uint8Array(await pdfRes.arrayBuffer());
        const doc = await pdfjsLib.getDocument({
          data: raw,
          useWorkerFetch: false,
          isEvalSupported: false,
        }).promise;
        const canvas = document.getElementById("c") as HTMLCanvasElement;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2D canvas context unavailable for PDF rasterization.");
        const results: Array<{ pageNum: number; base64: string }> = [];
        for (const num of pages) {
          if (num < 1 || num > doc.numPages) continue;
          const pdfPage = await doc.getPage(num);
          const viewport = pdfPage.getViewport({ scale });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await pdfPage.render({ canvasContext: ctx, viewport }).promise;
          results.push({
            pageNum: num,
            base64: canvas.toDataURL("image/png").split(",")[1] || "",
          });
        }
        return results;
      },
      { origin: RASTER_ORIGIN, pages: pagesToRender, scale: 130 / 72 }
    );

    fs.mkdirSync(path.dirname(pngPrefix), { recursive: true });
    for (const item of encodedPages) {
      const filename = `${pngPrefix}_p${item.pageNum}.png`;
      const temporary = `${filename}.${process.pid}.png`;
      fs.writeFileSync(temporary, Buffer.from(item.base64, "base64"));
      fs.renameSync(temporary, filename);
    }
  } finally {
    await context.close();
  }
}

export async function renderVisualDesignPreviewPdf(
  designId: string,
  overrides?: Partial<DesignCustomizationValues> | null,
  signal?: AbortSignal,
  thumbnail = false
): Promise<{
  buffer: Buffer;
  filename: string;
  pageCount: number;
  cacheHit: boolean;
  cacheKey: string;
} | null> {
  const design = getVisualDesignById(designId);
  if (!design) return null;

  const resolvedCustomization = mergeCustomization(design, overrides);
  const styleHash = computeStyleHash(resolvedCustomization);
  const baseKey = `${design.id}_v${design.version}_f${VISUAL_PREVIEW_FIXTURE_VERSION}_r${VISUAL_RENDERER_VERSION}_${styleHash}`;
  const pdfPath = path.join(PREVIEW_CACHE_DIR, `${baseKey}.pdf`);
  const metaPath = path.join(PREVIEW_CACHE_DIR, `${baseKey}.meta.json`);

  if (fs.existsSync(pdfPath) && fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as { pageCount: number };
    return {
      buffer: fs.readFileSync(pdfPath),
      filename: `${design.name.replace(/\s+/g, "_")}_Preview.pdf`,
      pageCount: meta.pageCount,
      cacheHit: true,
      cacheKey: baseKey,
    };
  }

  return enqueuePreviewRender(pdfPath, async () => {
    const { html } = renderVisualDesignHtml(design, overrides);
    const pdfBuffer = await renderVisualDesignPdfBuffer(html, resolvedCustomization);
    const pageCount = (await PDFDocument.load(pdfBuffer)).getPageCount();
    fs.mkdirSync(PREVIEW_CACHE_DIR, { recursive: true });
    fs.writeFileSync(pdfPath, pdfBuffer);
    fs.writeFileSync(metaPath, JSON.stringify({ pageCount }), "utf8");
    return {
      buffer: pdfBuffer,
      filename: `${design.name.replace(/\s+/g, "_")}_Preview.pdf`,
      pageCount,
      cacheHit: false,
      cacheKey: baseKey,
    };
  }, thumbnail, signal);
}

export async function renderVisualDesignPagePng(
  designId: string,
  pageNumber: number,
  overrides?: Partial<DesignCustomizationValues> | null,
  signal?: AbortSignal
): Promise<{ buffer: Buffer; pageCount: number; cacheHit: boolean } | null> {
  const res = await renderVisualDesignPreviewPdf(designId, overrides, signal, true);
  if (!res) return null;
  const clamped = Math.max(1, Math.min(pageNumber, res.pageCount));
  const pngPath = path.join(PREVIEW_CACHE_DIR, `${res.cacheKey}_p${clamped}.png`);
  if (!fs.existsSync(pngPath)) {
    const prefix = path.join(PREVIEW_CACHE_DIR, res.cacheKey);
    const firstPage = clamped <= 3 ? 1 : clamped;
    const lastPage = clamped <= 3 ? Math.min(3, res.pageCount) : clamped;
    await enqueuePreviewRender(`${prefix}_p${firstPage}-${lastPage}.png`, () => rasterizePreviewPages(
      `${prefix}.pdf`, prefix, firstPage, lastPage
    ), true, signal);
  }
  return {
    buffer: fs.readFileSync(pngPath),
    pageCount: res.pageCount,
    cacheHit: res.cacheHit,
  };
}

export function adaptedToVisualFixture(
  adapted: AdaptedDocumentContent
): VisualPreviewFixture {
  const leadEv = adapted.evidence[0];
  return {
    bannerLabel: `${adapted.project.name} · Live Project Preview`,
    documentTitle: adapted.project.name,
    subtitle: adapted.project.clientName || adapted.project.category || "",
    projectName: adapted.project.name,
    clientName: adapted.project.clientName || "",
    category: adapted.project.category || "",
    preparedBy: "BriefReady",
    dateLabel: adapted.project.dateLabel,
    executiveSummary:
      adapted.executiveSummary ||
      adapted.sections[0]?.content ||
      adapted.project.description ||
      "",
    leadQuote: leadEv ? leadEv.originalQuotation : "",
    highlights: adapted.sections.slice(0, 4).map((s) => ({
      title: s.heading,
      detail: s.content.slice(0, 180),
    })),
    requirements: adapted.requirements.map((r) => ({
      code: r.reqCode,
      title: r.title,
      description: r.description,
      classification: r.classification,
      priority: r.priority,
      evidenceId: r.evidenceReferences[0]?.evidenceId ?? "—",
    })),
    clarifications: adapted.clarifications.map((c) => ({
      id: c.reqCode || c.id.slice(0, 8),
      question: c.question,
      reason: c.reason ?? "",
      status: c.resolutionStatus.status === "resolved" ? "resolved" : "open",
      clientResponse: c.clientResponse,
    })),
    checklist: adapted.checklist.map((item) => ({
      label: item.description,
      priority: item.priority,
      completed: item.completed,
    })),
    evidence: adapted.evidence.map((ev, idx) => ({
      id: `EV-${idx + 1}`,
      sourceTitle: ev.sourceTitle,
      sourceType: ev.sourceType,
      location: formatEvidenceLocationLabel(ev.location) || "Source",
      quote: ev.originalQuotation,
    })),
  };
}

export function getProjectTemplateTheme(pack: LoadedTemplatePack): string {
  if (!pack.manifest.editorialLayout?.frame) return pack.themeCss;
  return `${pack.themeCss}
    @page {
      margin:0;
      @top-left { content:none; }
      @top-center { content:none; }
      @top-right { content:none; }
      @bottom-right { content:none; }
    }
    .studio-sheet { position:relative; overflow:hidden; break-after:page; box-sizing:border-box; }
    .studio-sheet:last-child { break-after:auto; }
    .studio-sheet .fig-text { box-sizing:border-box; }
    .studio-sheet table { table-layout:fixed; overflow-wrap:anywhere; }
    .studio-sheet th, .studio-sheet td { padding:4px 5px; }
    .native-source-cover { position:relative; width:100%; height:100%; overflow:hidden; }
    .native-source-cover > :first-child:is(.cover, .cover-page, .man-cover) {
      width:100%; height:100%; min-height:0; max-height:100%; box-sizing:border-box;
    }
  `;
}

export function getProjectCompositionPack(design: VisualDocumentTemplate): LoadedTemplatePack | undefined {
  const pack = getTemplatePackById(design.id);
  if (pack) return pack;
  const columns = legacyLayoutColumns[design.id];
  if (!columns) return undefined;
  const cfg = design.defaultStyling;
  const html = renderVisualDesignHtml(design).html;
  const themeCss = (html.match(/<style>([\s\S]*?)<\/style>/i)?.[1] || "")
    .replace(/:root\s*\{[^}]*\}/g, "");
  const layoutHtml = buildCoverHtml(design, {
    ...SHARED_VISUAL_PREVIEW_FIXTURE,
    documentTitle: "{{DOC_TITLE}}", projectName: "{{PROJECT_NAME}}", clientName: "{{CLIENT_NAME}}",
    subtitle: "{{DOC_SUBTITLE}}", preparedBy: "{{PREPARED_BY}}", category: "{{CATEGORY}}",
    dateLabel: "{{DATE_LABEL}}", bannerLabel: "{{BANNER_LABEL}}",
  });
  return {
    packDir: "", layoutHtml, themeCss, assetDataUris: {},
    manifest: {
      id: design.id, name: design.name, description: design.description,
      designCategory: design.designCategory, version: design.version, sourceVersion: design.version,
      sourceFormat: "Native HTML", pageSize: cfg.pageSize, defaultStyling: cfg,
      provenance: design.provenance, supportedPageLayouts: ["cover", "measured-content"],
      supportedComponents: ["source-cover", "editorial-blocks"], sourceAssets: [],
      adaptations: ["Bound source cover and measured project content"], unsupportedElements: [],
      originalPreviews: { cover: "", interior: "" }, customizableProperties: design.customizableProperties,
      compositionAdapter: "source-editorial",
      editorialLayout: { frame: "source-layout", width: 793.7008, height: 1122.5197, columns,
        inset: 64, contentTop: 82, contentBottom: 1062, columnGap: 24 },
    },
  };
}

function bindSourceLayout(pack: LoadedTemplatePack, adapted: AdaptedDocumentContent, width: number, height: number) {
  if (pack.manifest.id === "pack_tech_briefready_report") {
    const project = adapted.project;
    const summaryText = adapted.executiveSummary?.trim() || "";
    const descText = project.description?.trim() || "";
    const clientText = project.clientName?.trim() || "To be confirmed";
    const catText = (project.category?.trim() || "TECHNICAL REPORT").toUpperCase();
    const dateText = (project.dateLabel?.trim() || "").toUpperCase();
    const eyebrowText = [catText, dateText].filter(Boolean).join("  ·  ");
    const stats = adapted.statistics;
    const scopeLine = stats
      ? `${stats.requirements.total} Requirements · ${stats.clarifications.open} Open Clarifications`
      : project.statusLabel;

    const decorativeLayers: Array<{ marginHtml: string; bottomHtml: string }> = [];
    let coverHtml = "";
    const dom = new JSDOM(pack.layoutHtml);
    try {
      const { document } = dom.window;
      const numPx = (style: string, key: string) => {
        const m = new RegExp(`${key}\\s*:\\s*([\\d.]+)px`, "i").exec(style);
        return m ? Number(m[1]) : 0;
      };
      for (const pnum of [3, 5, 8, 12, 15, 29]) {
        const sec = document.querySelector(`section[data-fig-node-id="br:page:${pnum}"]`);
        if (!sec) continue;
        const marginParts: string[] = [];
        const bottomParts: string[] = [];
        sec.querySelectorAll(".fig-vector").forEach((node) => {
          const el = node as HTMLElement;
          const st = el.getAttribute("style") || "";
          const left = numPx(st, "left");
          const top = numPx(st, "top");
          const w = numPx(st, "width");
          const h = numPx(st, "height");
          if (w <= 0 || h <= 0) return;
          const clone = el.cloneNode(true) as HTMLElement;
          clone.setAttribute("data-editable", "false");
          clone.style.pointerEvents = "none";
          clone.style.zIndex = "0";
          if (top >= 910 && top + h <= 1068) {
            bottomParts.push(clone.outerHTML);
          } else if ((left + w <= 58 || left >= 734) && top >= 70 && top + h <= 1050) {
            marginParts.push(clone.outerHTML);
          }
        });
        if (marginParts.length || bottomParts.length) {
          decorativeLayers.push({
            marginHtml: marginParts.join(""),
            bottomHtml: bottomParts.join(""),
          });
        }
      }

      const p1 = document.querySelector('section[data-fig-node-id="br:page:1"]');
      if (p1) {
        p1.classList.add("studio-sheet");
        p1.setAttribute("data-page-id", "source-cover");
        p1.setAttribute("data-fig-node-id", "source-cover");
        p1.setAttribute("data-page-name", "Cover");

        const setTxt = (id: string, value: string, styleOverrides?: Record<string, string>) => {
          const el = p1.querySelector(`[data-fig-node-id="${id}"]`) as HTMLElement | null;
          if (!el) return;
          el.textContent = value;
          if (styleOverrides) {
            for (const [k, v] of Object.entries(styleOverrides)) el.style.setProperty(k, v);
          }
        };
        const hideEl = (id: string) => {
          const el = p1.querySelector(`[data-fig-node-id="${id}"]`) as HTMLElement | null;
          if (el) el.remove();
        };

        // Keep BRIEFREADY logo, left yellow+navy spine, all illustrations, pastel blobs & bottom diagram.
        // Replace ONLY sample project text with the user's real project information.
        setTxt("br:p1:txt:3", eyebrowText, {
          "letter-spacing": "0.14em",
          "width": "420px",
          "white-space": "nowrap",
        });

        const longestWord = Math.max(0, ...project.name.split(/\s+/).map((w) => w.length));
        const titleSize = longestWord >= 11 || project.name.length > 36 ? "38px" : project.name.length > 24 ? "44px" : "48px";
        setTxt("br:p1:txt:4", project.name.toUpperCase(), {
          "top": "176px",
          "width": "240px",
          "font-size": titleSize,
          "line-height": "1.06",
          "word-break": "normal",
          "overflow-wrap": "normal",
        });
        hideEl("br:p1:txt:5");
        hideEl("br:p1:txt:6");
        hideEl("br:p1:txt:7");

        if (descText) {
          setTxt("br:p1:txt:8", descText.slice(0, 145) + (descText.length > 145 ? "…" : ""), {
            "width": "540px",
            "line-height": "1.35",
          });
        } else {
          hideEl("br:p1:txt:8");
        }

        if (summaryText) {
          setTxt("br:p1:txt:9", "EXECUTIVE OVERVIEW", { "letter-spacing": "0.08em", "width": "220px" });
          setTxt("br:p1:txt:10", summaryText.slice(0, 220) + (summaryText.length > 220 ? "…" : ""), {
            "width": "515px",
            "font-family": "var(--font-body, Inter, sans-serif)",
            "font-size": "12.5px",
            "line-height": "1.42",
            "color": "#102747",
            "top": "562px",
          });
          hideEl("br:p1:txt:11");
        } else {
          hideEl("br:p1:txt:9");
          hideEl("br:p1:txt:10");
          hideEl("br:p1:txt:11");
          hideEl("br:p1:shape:5");
          hideEl("br:p1:shape:6");
        }

        setTxt("br:p1:txt:12", "PROJECT DETAILS", { "width": "180px", "white-space": "nowrap" });
        const divider = p1.querySelector('[data-fig-node-id="br:p1:shape:7"]') as HTMLElement | null;
        if (divider) {
          divider.style.left = "236px";
          divider.style.width = "482px";
        }

        // Card 1: Client
        setTxt("br:p1:txt:15", "CL", { "text-align": "center", "left": "112px", "width": "42px" });
        setTxt("br:p1:txt:13", "Client", { "font-weight": "700", "width": "220px" });
        setTxt("br:p1:txt:17", clientText, { "width": "220px" });

        // Card 2: Status
        setTxt("br:p1:txt:16", "ST", { "text-align": "center", "left": "428px", "width": "42px" });
        setTxt("br:p1:txt:14", "Status", { "font-weight": "700", "width": "220px" });
        setTxt("br:p1:txt:18", project.statusLabel, { "width": "220px" });

        // Card 3: Date
        setTxt("br:p1:txt:21", "DT", { "text-align": "center", "left": "112px", "width": "42px" });
        setTxt("br:p1:txt:19", "Date", { "font-weight": "700", "width": "220px" });
        setTxt("br:p1:txt:23", project.dateLabel, { "width": "220px" });

        // Card 4: Scope
        setTxt("br:p1:txt:22", "RQ", { "text-align": "center", "left": "428px", "width": "42px" });
        setTxt("br:p1:txt:20", "Scope Summary", { "font-weight": "700", "width": "220px" });
        setTxt("br:p1:txt:24", scopeLine, { "width": "220px" });

        coverHtml = p1.outerHTML;
      }
    } finally {
      dom.window.close();
    }

    return {
      headingHtml: `<div class="br-sec-heading"><span class="br-sec-num">{{NUM}}</span><span class="br-sec-title">{{HEADING}}</span></div>`,
      coverHtml,
      decorativeLayers,
    };
  }

  const dom = new JSDOM(pack.layoutHtml);
  try {
    const { document, NodeFilter } = dom.window;
    const profile = sourceLayoutProfiles[pack.manifest.id];
    const sampleHeading = document.querySelector(profile?.heading || "h2");
    const heading = sampleHeading?.cloneNode(false) as HTMLElement | undefined;
    if (heading) {
      heading.innerHTML = "{{HEADING}}";
      heading.style.overflowWrap = "anywhere";
    }
    const root = document.createElement("div");
    root.className = "native-source-cover";
    const regions = document.querySelectorAll(profile?.cover || ".cover");
    for (const node of regions) {
      const region = document.createElement("div");
      for (const attr of node.attributes) region.setAttribute(attr.name, attr.value);
      if (/^h[1-6]$/i.test(node.tagName)) region.append(node.cloneNode(true));
      else region.innerHTML = node.innerHTML;
      root.append(region);
    }
    const project = adapted.project;
    const slots: Record<string, string | null> = {
      DOC_TITLE: project.name, PROJECT_NAME: project.name, CLIENT_NAME: project.clientName,
      DOC_SUBTITLE: project.description, CATEGORY: project.category, DATE_LABEL: project.dateLabel,
      PREPARED_BY: "BriefReady", BANNER_LABEL: project.statusLabel,
    };
    if (adapted.statistics) {
      const { requirements, clarifications, checklist } = adapted.statistics;
      Object.assign(slots, {
        HIGHLIGHT_1_TITLE: "Requirements", HIGHLIGHT_1_DETAIL: `${requirements.total} recorded`,
        HIGHLIGHT_2_TITLE: "Clarifications", HIGHLIGHT_2_DETAIL: `${clarifications.open} open`,
        HIGHLIGHT_3_TITLE: "Checklist", HIGHLIGHT_3_DETAIL: `${checklist.completed} of ${checklist.total} complete`,
      });
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text);
    let count = 0;
    for (const node of texts) {
      const bindings = [...node.data.matchAll(/\{\{([A-Z_]+)\}\}/g)]
        .map((match) => slots[match[1]]).filter(Boolean);
      if (!bindings.length) {
        const label = node.data.trim();
        const isCaption = /^(?:BRIEF|REPORT|Project|Client|Category|Date|Prepared)$/i.test(label);
        const isMarker = Boolean(adapted.statistics && node.parentElement?.classList.contains("num-circle") && /^[1-3]$/.test(label));
        if (!isCaption && !isMarker) node.remove();
        continue;
      }
      const fields = document.createDocumentFragment();
      bindings.forEach((value, index) => {
        if (index) fields.append(" · ");
        const object = document.createElement("div");
        const id = `source-cover-field-${count++}`;
        object.className = "fig-text";
        object.setAttribute("data-fig-node-id", id);
        object.setAttribute("data-instance-id", id);
        object.setAttribute("data-editorial-object", "true");
        object.setAttribute("data-editable", "true");
        object.setAttribute("style", "position:relative;display:inline;overflow-wrap:anywhere");
        object.textContent = value;
        fields.append(object);
      });
      node.replaceWith(fields);
    }
    return {
      headingHtml: heading?.outerHTML,
      coverHtml: count ? `<section class="fig-page studio-sheet" data-page-id="source-cover" data-fig-node-id="source-cover" data-page-name="Cover" style="width:${width}px;height:${height}px;background:var(--document-background)">${root.outerHTML}</section>` : "",
    };
  } finally {
    dom.window.close();
  }
}

export function buildFigTemplatePackHtml(
  pack: LoadedTemplatePack,
  cfg: DesignCustomizationValues,
  adapted: AdaptedDocumentContent,
  composedBody?: string
): string {
  const pageDims =
    cfg.pageSize === "Letter"
      ? cfg.orientation === "landscape"
        ? "11in 8.5in"
        : "8.5in 11in"
      : cfg.orientation === "landscape"
      ? "297mm 210mm"
      : "210mm 297mm";

  const baseVarsCss = `
    :root {
      --document-primary: ${cfg.primaryColor};
      --document-secondary: ${cfg.secondaryColor};
      --document-accent: ${cfg.accentColor};
      --document-text: ${cfg.bodyTextColor};
      --document-heading: ${cfg.headingColor};
      --document-background: ${cfg.backgroundColor};
      --document-table-header: ${cfg.tableHeaderColor};
      --document-table-border: ${cfg.tableBorderColor};
      --font-heading: ${cfg.headingFont};
      --font-body: ${cfg.bodyFont};
      --font-mono: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      --body-size-pt: ${cfg.bodySizePt}pt;
      --heading-scale: ${cfg.headingScale};
      --line-height: ${cfg.lineHeight};
      --para-spacing-pt: ${cfg.paragraphSpacingPt}pt;
      --page-margin-mm: ${cfg.marginMm}mm;
    }
    @page { size: ${pageDims}; margin: 0; }
  `;

  let bodyHtml = composedBody ?? renderFigPackWithProjectData(pack, adapted);
  for (const [assetName, dataUri] of Object.entries(pack.assetDataUris)) {
    bodyHtml = bodyHtml.split(`{{ASSET:${assetName}}}`).join(dataUri);
  }
  let themeCss = getProjectTemplateTheme(pack)
    .split("{{DESIGN_NAME}}")
    .join(cssStr(pack.manifest.name));
  for (const [assetName, dataUri] of Object.entries(pack.assetDataUris)) {
    themeCss = themeCss.split(`{{ASSET:${assetName}}}`).join(dataUri);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(pack.manifest.name)} — ${esc(adapted.project.name)}</title>
  <style>${baseVarsCss}\n${themeCss}</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

export async function composeProjectVisualBody(
  pack: LoadedTemplatePack,
  cfg: DesignCustomizationValues,
  adapted: AdaptedDocumentContent
): Promise<string> {
  const declared = pack.manifest.editorialLayout;
  const studio = declared?.frame === "studio-report";
  const source = declared?.frame === "source-layout";
  const frame = studio || source;
  const original = frame ? "" : renderFigPackWithProjectData(pack, adapted);
  if (!declared || (!frame && (cfg.orientation === "landscape" || cfg.pageSize !== pack.manifest.pageSize))) return original;
  const paper = cfg.pageSize === "Letter" ? [816, 1056] : [declared.width, declared.height];
  const width = cfg.orientation === "landscape" ? paper[1] : paper[0];
  const height = cfg.orientation === "landscape" ? paper[0] : paper[1];
  const bound = source ? bindSourceLayout(pack, adapted, width, height) : null;
  const layout = frame ? {
    ...declared, width, height, inset: cfg.marginMm * 96 / 25.4,
    contentBottom: height - (declared.height - declared.contentBottom),
    sourceHeadingHtml: bound?.headingHtml,
    sourceDecorativeLayers: (bound as { decorativeLayers?: Array<{ marginHtml: string; bottomHtml: string }> } | null)?.decorativeLayers,
  } : declared;
  const composition = createEditorialComposition(layout, adapted, cfg);
  if (!composition.unitIds.length) {
    if (!frame) return original;
    if (cfg.showCover && adapted.arrangement.includeCover !== false && bound?.coverHtml) return bound.coverHtml;
    if (composition.coverHtml) return composition.coverHtml;
    throw new Error("Select report content or enable the cover to create a Studio Report.");
  }
  const browser = await getSharedChromiumBrowser();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const fontErrors: string[] = [];
    await page.route("**/*", async (route) => {
      if (await fulfillRenderingFont(route, fontErrors)) return;
      if (/^data:font\//i.test(route.request().url())) await route.continue();
      else await route.abort();
    });
    const head = renderingFontCss(cfg.headingFont, cfg.bodyFont) + "\n" +
      themeFontProperties(cfg.headingFontSelection, cfg.bodyFontSelection);
    const measurement = buildFigTemplatePackHtml(pack, cfg, adapted, composition.measurementHtml);
    await page.setContent(measurement.replace("</head>", `<style>${head}</style></head>`), { waitUntil: "load" });
    await checkRenderingFonts(page, fontErrors);
    // tsx can add a local function-name helper when compiling this callback.
    // Supply it inside the Chromium context without sending any project content as code.
    const evaluateBlocks = `(input) => { const __name = (fn) => fn; return (${measureEditorialBlocks.toString()})(input); }`;
    const parts = await page.evaluate(({ source, input }) =>
      new Function(`return (${source})`)()(input) as ReturnType<typeof measureEditorialBlocks>, {
      source: evaluateBlocks,
      input: {
        units: composition.measurementUnits,
        capacity: layout.contentBottom - layout.contentTop,
        gap: composition.gap,
      },
    });
    const cover = source ? (cfg.showCover && adapted.arrangement.includeCover !== false ? bound?.coverHtml : "") : studio ? composition.coverHtml :
      original.match(/<section\b[^>]*data-page-name="Cover"[^>]*>[\s\S]*?<\/section>/i)?.[0] ?? "";
    return [cover, composition.paginate(parts)].filter(Boolean).join("\n");
  } finally {
    await context.close();
  }
}

export async function renderProjectVisualDesignHtml(
  design: VisualDocumentTemplate,
  adapted: AdaptedDocumentContent,
  overrides?: Partial<DesignCustomizationValues> | null
): Promise<{ html: string; resolvedCustomization: DesignCustomizationValues }> {
  const cfg = mergeCustomization(design, overrides);
  const pack = getProjectCompositionPack(design);
  if (pack) {
    if (getTemplateCompositionAdapter(pack)) {
      return {
        html: buildFigTemplatePackHtml(pack, cfg, adapted, await composeProjectVisualBody(pack, cfg, adapted)),
        resolvedCustomization: cfg,
      };
    }
    return {
      html: renderTemplatePackHtml(pack, cfg, adaptedToVisualFixture(adapted)),
      resolvedCustomization: cfg,
    };
  }
  // Fallback for non-pack designs
  return renderVisualDesignHtml(design, overrides);
}

export function computeVisualPreviewConfigHash(input: {
  designId: string;
  designVersion: string;
  contentHash: string;
  customization: DesignCustomizationValues;
}): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        rendererVersion: VISUAL_RENDERER_VERSION,
        designId: input.designId,
        designVersion: input.designVersion,
        contentHash: input.contentHash,
        customization: input.customization,
      })
    )
    .digest("hex")
    .slice(0, 24);
}

export type ProjectPreviewResult =
  | { status: "not_found" }
  | { status: "forbidden" }
  | {
      status: "ok";
      buffer: Buffer;
      filename: string;
      pageCount: number;
      cacheHit: boolean;
      cacheKey: string;
      contentHash: string;
      configHash: string;
    };

export async function renderProjectVisualDesignPreviewPdf(
  designId: string,
  ownerId: string,
  projectId: string,
  arrangement?: Partial<DocumentArrangement> | null,
  overrides?: Partial<DesignCustomizationValues> | null,
  signal?: AbortSignal,
  thumbnail = false
): Promise<ProjectPreviewResult> {
  const design = getVisualDesignById(designId);
  if (!design) return { status: "not_found" };

  const data = await ProjectDocumentDataService.getProjectDocumentData(projectId, ownerId);
  if (!data) return { status: "not_found" };
  if (data === "forbidden") return { status: "forbidden" };

  const adapted = adaptProjectDocumentData(data, arrangement);
  const resolvedCustomization = mergeCustomization(design, overrides);
  const styleHash = computeStyleHash(resolvedCustomization);
  const configHash = computeVisualPreviewConfigHash({
    designId: design.id,
    designVersion: design.version,
    contentHash: adapted.contentHash,
    customization: resolvedCustomization,
  });
  const ownerHash = crypto
    .createHash("sha256")
    .update(ownerId)
    .digest("hex")
    .slice(0, 12);
  const privateDir = path.join(
    PREVIEW_CACHE_DIR,
    "private",
    ownerHash,
    projectId.replace(/[^a-zA-Z0-9_-]/g, "_")
  );
  fs.mkdirSync(privateDir, { recursive: true });

  const baseKey = `${design.id}_v${design.version}_r${VISUAL_RENDERER_VERSION}_${adapted.contentHash}_${styleHash}`;
  const pdfPath = path.join(privateDir, `${baseKey}.pdf`);
  const metaPath = path.join(privateDir, `${baseKey}.meta.json`);

  if (fs.existsSync(pdfPath) && fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as { pageCount: number };
    return {
      status: "ok",
      buffer: fs.readFileSync(pdfPath),
      filename: `${adapted.project.name.replace(/\s+/g, "_")}_${design.id}_Preview.pdf`,
      pageCount: meta.pageCount,
      cacheHit: true,
      cacheKey: baseKey,
      contentHash: adapted.contentHash,
      configHash,
    };
  }

  return enqueuePreviewRender(pdfPath, async (): Promise<ProjectPreviewResult> => {
    const { html } = await renderProjectVisualDesignHtml(design, adapted, overrides);
    const pdfBuffer = await renderVisualDesignPdfBuffer(html, resolvedCustomization);
    const pageCount = (await PDFDocument.load(pdfBuffer)).getPageCount();
    fs.mkdirSync(PREVIEW_CACHE_DIR, { recursive: true });
    fs.writeFileSync(pdfPath, pdfBuffer);
    fs.writeFileSync(metaPath, JSON.stringify({ pageCount }), "utf8");
    return {
      status: "ok",
      buffer: pdfBuffer,
      filename: `${adapted.project.name.replace(/\s+/g, "_")}_${design.id}_Preview.pdf`,
      pageCount,
      cacheHit: false,
      cacheKey: baseKey,
      contentHash: adapted.contentHash,
      configHash,
    };
  }, thumbnail, signal);
}

export async function renderProjectVisualDesignPagePng(
  designId: string,
  ownerId: string,
  projectId: string,
  pageNumber: number,
  arrangement?: Partial<DocumentArrangement> | null,
  overrides?: Partial<DesignCustomizationValues> | null,
  signal?: AbortSignal
): Promise<
  | { status: "not_found" }
  | { status: "forbidden" }
  | { status: "ok"; buffer: Buffer; pageCount: number; cacheHit: boolean }
> {
  const res = await renderProjectVisualDesignPreviewPdf(
    designId,
    ownerId,
    projectId,
    arrangement,
    overrides,
    signal,
    true
  );
  if (res.status !== "ok") return res;

  const ownerHash = crypto
    .createHash("sha256")
    .update(ownerId)
    .digest("hex")
    .slice(0, 12);
  const privateDir = path.join(
    PREVIEW_CACHE_DIR,
    "private",
    ownerHash,
    projectId.replace(/[^a-zA-Z0-9_-]/g, "_")
  );
  const clamped = Math.max(1, Math.min(pageNumber, res.pageCount));
  const pngPath = path.join(privateDir, `${res.cacheKey}_p${clamped}.png`);
  if (!fs.existsSync(pngPath)) {
    await enqueuePreviewRender(pngPath, () => rasterizePreviewPages(
      path.join(privateDir, `${res.cacheKey}.pdf`), path.join(privateDir, res.cacheKey), clamped
    ), true, signal);
  }
  return {
    status: "ok",
    buffer: fs.readFileSync(pngPath),
    pageCount: res.pageCount,
    cacheHit: res.cacheHit,
  };
}

export interface VisualDesignPresetDto {
  id: string;
  designId: string;
  name: string;
  customization: DesignCustomizationValues;
  createdAt: string;
  updatedAt: string;
}

export async function listVisualDesignPresets(ownerId: string): Promise<VisualDesignPresetDto[]> {
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT id, design_id, name, customization_json, created_at, updated_at
       FROM visual_design_presets
       WHERE owner_id = ?
       ORDER BY updated_at DESC`
    )
    .all(ownerId)) as Array<{
    id: string;
    design_id: string;
    name: string;
    customization_json: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    designId: r.design_id,
    name: r.name,
    customization: JSON.parse(r.customization_json) as DesignCustomizationValues,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function saveVisualDesignPreset(input: {
  ownerId: string;
  designId: string;
  name: string;
  customization: Partial<DesignCustomizationValues>;
}): Promise<VisualDesignPresetDto> {
  const design = getVisualDesignById(input.designId);
  if (!design) throw new Error("Visual design template not found.");

  const resolved = mergeCustomization(design, input.customization);
  const id = `vpreset_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const db = getDb();
  await db.prepare(
    `INSERT INTO visual_design_presets (id, owner_id, design_id, name, customization_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.ownerId,
    design.id,
    input.name.trim() || `${design.name} Preset`,
    JSON.stringify(resolved),
    now,
    now
  );

  return {
    id,
    designId: design.id,
    name: input.name.trim() || `${design.name} Preset`,
    customization: resolved,
    createdAt: now,
    updatedAt: now,
  };
}

export async function deleteVisualDesignPreset(presetId: string, ownerId: string): Promise<boolean> {
  const db = getDb();
  const res = await db
    .prepare("DELETE FROM visual_design_presets WHERE id = ? AND owner_id = ?")
    .run(presetId, ownerId);
  return res.changes > 0;
}
