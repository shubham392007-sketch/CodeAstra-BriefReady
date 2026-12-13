import crypto from "node:crypto";
import { getDb, withTransaction } from "../db.js";
import type { EvidenceRef } from "../reasoning/types.js";
import {
  formatCleanLocation,
  type ContentBlock,
} from "./contentBlocks.js";

export interface BriefEvidenceRef extends EvidenceRef {
  source_label?: string;
}

export interface Phase5BriefSection {
  section_id: string;
  key: string;
  heading: string;
  content: string;
  generated_content: string;
  requirement_refs: string[];
  evidence_refs: BriefEvidenceRef[];
  editable: boolean;
  visible: boolean;
  is_custom: boolean;
  manually_edited: boolean;
  evidence_warning: string | null;
  status_tag?: string;
  blocks?: ContentBlock[];
  last_modified: string;
}

export interface BriefChecklistItem {
  id: string;
  brief_id: string;
  project_id: string;
  description: string;
  category: string;
  priority: "high" | "medium" | "low";
  related_requirement_id: string | null;
  related_req_code: string | null;
  evidence_refs: BriefEvidenceRef[];
  completed: boolean;
  is_custom: boolean;
  created_at: string;
  updated_at: string;
}

interface ReqRow {
  id: string;
  req_code: string;
  title: string;
  description: string;
  category: string;
  status: "confirmed" | "unclear" | "missing" | "conflicting";
  priority: "high" | "medium" | "low";
  evidence_json: string;
  ambiguity_json: string | null;
  conflicts_json: string;
  clarification_question: string | null;
  user_approved: number;
  manually_edited: number;
  rejected: number;
}

interface SourceRow {
  id: string;
  source_label: string;
  source_type: string;
  original_filename: string | null;
}

interface ClarRow {
  id: string;
  req_code: string | null;
  title: string;
  priority: "high" | "medium" | "low";
  question: string;
  user_edited_question: string | null;
  status: string;
  client_reply: string | null;
  requirement_id: string | null;
  source_quote: string | null;
}

function parseEvidence(
  json: string,
  sourceLabels: Map<string, string>
): BriefEvidenceRef[] {
  try {
    const arr = JSON.parse(json || "[]") as EvidenceRef[];
    return arr.map((e) => ({
      ...e,
      source_label: sourceLabels.get(e.source_id) || e.source_id,
    }));
  } catch {
    return [];
  }
}

function formatLocation(loc: Record<string, unknown> | undefined): string {
  const clean = formatCleanLocation(loc);
  return clean ? ` (${clean.replace(/^,\s*/, "")})` : "";
}

function filterByKeywords(reqs: ReqRow[], keywords: RegExp): ReqRow[] {
  return reqs.filter((r) =>
    keywords.test(`${r.category} ${r.title} ${r.description}`)
  );
}

function build13Sections(params: {
  project: {
    id: string;
    name: string;
    client_name: string | null;
    category: string | null;
    description: string | null;
  };
  analysisSummary: string;
  requirements: ReqRow[];
  clarifications: ClarRow[];
  sources: SourceRow[];
  vagueTerms: Array<{ phrase: string; why_vague: string }>;
  missingInfo: Array<{ field: string; why_it_matters: string }>;
  conflicts: Array<{
    title: string;
    explanation: string;
    statements: Array<{ statement: string; source_id: string }>;
  }>;
}): { executiveSummary: string; sections: Phase5BriefSection[] } {
  const {
    project,
    analysisSummary,
    requirements,
    clarifications,
    sources,
    vagueTerms,
    missingInfo,
    conflicts,
  } = params;

  const now = new Date().toISOString();
  const sourceLabels = new Map(sources.map((s) => [s.id, s.source_label]));
  const activeReqs = requirements.filter((r) => !r.rejected);
  const confirmed = activeReqs.filter((r) => r.status === "confirmed");
  const unclear = activeReqs.filter((r) => r.status === "unclear");
  const missing = activeReqs.filter((r) => r.status === "missing");
  const conflicting = activeReqs.filter((r) => r.status === "conflicting");
  const openClars = clarifications.filter((c) => c.status !== "resolved");

  const collectRefs = (list: ReqRow[]) => {
    const reqRefs = list.map((r) => r.req_code);
    const evRefs: BriefEvidenceRef[] = [];
    const seen = new Set<string>();
    for (const r of list) {
      for (const e of parseEvidence(r.evidence_json, sourceLabels)) {
        const key = `${e.source_id}:${e.exact_quote}`;
        if (!seen.has(key)) {
          seen.add(key);
          evRefs.push(e);
        }
      }
    }
    return { reqRefs, evRefs };
  };

  const makeSec = (
    key: string,
    heading: string,
    content: string,
    reqs: ReqRow[],
    statusTag?: string,
    explicitEvidence?: BriefEvidenceRef[],
    blocks?: ContentBlock[]
  ): Phase5BriefSection => {
    const { reqRefs, evRefs } = collectRefs(reqs);
    return {
      section_id: `sec_${key}`,
      key,
      heading,
      content,
      generated_content: content,
      requirement_refs: reqRefs,
      evidence_refs: explicitEvidence ?? evRefs,
      editable: true,
      visible: true,
      is_custom: false,
      manually_edited: false,
      evidence_warning: null,
      status_tag: statusTag,
      ...(blocks ? { blocks } : {}),
      last_modified: now,
    };
  };

  // 1. Project Overview
  const overviewEntries = [
    { key: "Project Name", value: project.name },
    { key: "Client / Organization", value: project.client_name || "To be confirmed" },
    { key: "Category", value: project.category || "To be confirmed" },
    { key: "Description", value: project.description || analysisSummary || "To be confirmed" },
    {
      key: "Objective",
      value:
        confirmed.length > 0
          ? confirmed.map((r) => r.title).join("; ")
          : "To be confirmed",
    },
    {
      key: "Sources",
      value: `${sources.length} source(s): ${sources.map((s) => s.source_label).join(", ")}`,
    },
  ];
  const overviewBlocks: ContentBlock[] = [
    { id: "sec_project_overview_kv", type: "key_value", entries: overviewEntries },
  ];
  const overviewContent = [
    `Project Name: ${project.name}`,
    `Client / Organization: ${project.client_name || "To be confirmed"}`,
    `Category: ${project.category || "To be confirmed"}`,
    `Project Description: ${project.description || analysisSummary || "To be confirmed"}`,
    `Project Objective: ${confirmed.length > 0 ? confirmed.map((r) => r.title).join("; ") : "To be confirmed"}`,
    `Project Context: Derived from ${sources.length} source(s) (${sources.map((s) => s.source_label).join(", ")}).`,
  ].join("\n");

  // 2. Executive Summary
  const unresolvedTotal = unclear.length + missing.length + conflicting.length;
  const executiveSummary = [
    analysisSummary || `Evidence-backed brief for ${project.name}.`,
    confirmed.length > 0
      ? `Confirmed scope currently covers ${confirmed.length} requirement(s): ${confirmed.map((r) => r.title).join(", ")}.`
      : "No requirements are fully confirmed yet.",
    unresolvedTotal > 0
      ? `Unresolved Decisions: ${unresolvedTotal} item(s) remain ${unclear.length > 0 ? `${unclear.length} unclear` : ""}${missing.length > 0 ? `, ${missing.length} missing` : ""}${conflicting.length > 0 ? `, ${conflicting.length} conflicting` : ""} and are marked "To be confirmed" until clarified by the client.`.replace(
          ": , ",
          ": "
        )
      : "All identified requirements are currently confirmed.",
  ].join("\n\n");

  // 3. Confirmed Scope
  const confirmedContent =
    confirmed.length > 0
      ? confirmed
          .map((r) => {
            const ev = parseEvidence(r.evidence_json, sourceLabels)[0];
            const cite = ev
              ? ` [Source: ${ev.source_label}${formatLocation(ev.location)} — "${ev.exact_quote}"]`
              : "";
            return `- [${r.req_code}] ${r.title}: ${r.description}${cite}`;
          })
          .join("\n")
      : "No confirmed deliverables, features, or platforms established yet — To be confirmed.";

  // 4. Design and Content Requirements
  const designReqs = filterByKeywords(
    activeReqs,
    /\b(design|ui|ux|brand|theme|style|modern|content|copy|photo|image|logo|page)\b/i
  );
  const confirmedDesign = designReqs.filter((r) => r.status === "confirmed");
  const unresolvedDesign = designReqs.filter((r) => r.status !== "confirmed");
  const designContent = [
    confirmedDesign.length > 0
      ? `Confirmed Design & Content:\n${confirmedDesign.map((r) => `- [${r.req_code}] ${r.title}: ${r.description}`).join("\n")}`
      : "Confirmed Design Direction: To be confirmed",
    unresolvedDesign.length > 0
      ? `Unresolved Design & Content Decisions (To be confirmed):\n${unresolvedDesign.map((r) => `- [${r.req_code}] ${r.title}: To be confirmed (${r.description})`).join("\n")}`
      : "Content Ownership & Assets: To be confirmed unless explicitly provided above.",
  ].join("\n\n");

  // 5. Technical Requirements
  const techReqs = filterByKeywords(
    activeReqs,
    /\b(tech|api|auth|login|database|hosting|integration|payment|stack|backend|frontend|portal|csv|export|security)\b/i
  );
  const confirmedTech = techReqs.filter((r) => r.status === "confirmed");
  const unresolvedTech = techReqs.filter((r) => r.status !== "confirmed");
  const techContent = [
    confirmedTech.length > 0
      ? `Confirmed Technologies & Integrations:\n${confirmedTech.map((r) => `- [${r.req_code}] ${r.title}: ${r.description}`).join("\n")}`
      : "Confirmed Technologies & Integrations: To be confirmed",
    unresolvedTech.length > 0
      ? `Unspecified Technical Decisions (To be confirmed):\n${unresolvedTech.map((r) => `- [${r.req_code}] ${r.title}: To be confirmed`).join("\n")}`
      : "Hosting, Performance & Security Constraints: To be confirmed if not explicitly stated in confirmed scope.",
  ].join("\n\n");

  // 6. Timeline and Milestones
  const timelineReqs = filterByKeywords(
    activeReqs,
    /\b(timeline|deadline|launch|date|schedule|milestone|week|month|quickly|soon|festival)\b/i
  );
  const confirmedTimeline = timelineReqs.filter((r) => r.status === "confirmed");
  const unresolvedTimeline = timelineReqs.filter(
    (r) => r.status !== "confirmed"
  );
  const timelineContent = [
    confirmedTimeline.length > 0
      ? `Stated Dates & Milestones:\n${confirmedTimeline.map((r) => `- [${r.req_code}] ${r.title}: ${r.description}`).join("\n")}`
      : "Exact Launch Date & Milestones: To be confirmed",
    unresolvedTimeline.length > 0
      ? `Unresolved / Vague Timeline Statements:\n${unresolvedTimeline.map((r) => `- [${r.req_code}] ${r.title}: ${r.description} (Exact date: To be confirmed)`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  // 7. Roles and Responsibilities
  const roleReqs = filterByKeywords(
    activeReqs,
    /\b(role|responsib|client|freelancer|owner|stakeholder|provide|content)\b/i
  );
  const confirmedRoles = roleReqs.filter((r) => r.status === "confirmed");
  const rolesContent = [
    confirmedRoles.length > 0
      ? `Established Responsibilities:\n${confirmedRoles.map((r) => `- [${r.req_code}] ${r.title}: ${r.description}`).join("\n")}`
      : "Client Responsibilities: To be confirmed\nFreelancer Responsibilities: To be confirmed",
    "Other Stakeholders & Sign-off Ownership: To be confirmed",
  ].join("\n\n");

  // 8. Budget and Commercial Details (exclude storefront price-filtering / checkout payment methods)
  const budgetReqs = filterByKeywords(
    activeReqs,
    /\b(budget|project cost|project fee|retainer|invoice|commercial|sow|pricing model|milestone payment)\b/i
  ).filter((r) => {
    const txt = `${r.title} ${r.description}`;
    const isStorefrontPriceFilter =
      /\b(filter|sort|range|catalog|product)\b/i.test(txt) && /\bprice\b/i.test(txt);
    const isCheckoutPaymentMethod =
      /\b(checkout|upi|stripe|razorpay|paypal|cod|cash on delivery|payment method|payment gateway|credit card)\b/i.test(
        txt
      );
    return !isStorefrontPriceFilter && !isCheckoutPaymentMethod;
  });
  const confirmedBudget = budgetReqs.filter((r) => r.status === "confirmed");
  const budgetContent =
    confirmedBudget.length > 0
      ? confirmedBudget
          .map((r) => `- [${r.req_code}] ${r.title}: ${r.description}`)
          .join("\n")
      : "Project Budget: To be confirmed\nPayment Schedule & Commercial Terms: To be confirmed";

  // 9. Unclear Requirements
  const unclearLines = unclear.map((r) => {
    const ev = parseEvidence(r.evidence_json, sourceLabels)[0];
    const amb = r.ambiguity_json
      ? (() => {
          try {
            return String(JSON.parse(r.ambiguity_json));
          } catch {
            return r.ambiguity_json;
          }
        })()
      : "Requires concrete criteria.";
    return `- [${r.req_code}] ${r.title}: ${r.description}\n  Why unclear: ${amb}${ev ? `\n  Quote: "${ev.exact_quote}" (${ev.source_label})` : ""}`;
  });
  for (const vt of vagueTerms) {
    if (!unclearLines.some((l) => l.toLowerCase().includes(vt.phrase.toLowerCase()))) {
      unclearLines.push(`- Ambiguous phrase "${vt.phrase}": ${vt.why_vague}`);
    }
  }
  const unclearContent =
    unclearLines.length > 0
      ? unclearLines.join("\n\n")
      : "No unclear requirements remaining.";

  // 10. Conflicting Requirements
  const conflictLines: string[] = conflicting.map((r) => {
    let stmts: Array<{ statement: string; source_id: string }> = [];
    try {
      stmts = JSON.parse(r.conflicts_json || "[]");
    } catch {
      stmts = [];
    }
    const stmtText =
      stmts.length > 0
        ? stmts
            .map(
              (s) =>
                `  * "${s.statement}" (Source: ${sourceLabels.get(s.source_id) || s.source_id})`
            )
            .join("\n")
        : "  * See source evidence for conflicting statements.";
    return `- [${r.req_code}] ${r.title} (Status: To be confirmed — no winner selected automatically):\n${stmtText}`;
  });
  for (const c of conflicts) {
    if (
      !conflictLines.some((l) =>
        l.toLowerCase().includes(c.title.toLowerCase())
      )
    ) {
      const stmtText = (c.statements || [])
        .map(
          (s) =>
            `  * "${s.statement}" (Source: ${sourceLabels.get(s.source_id) || s.source_id})`
        )
        .join("\n");
      conflictLines.push(
        `- ${c.title}: ${c.explanation}\n${stmtText || "  * To be confirmed"}`
      );
    }
  }
  const conflictContent =
    conflictLines.length > 0
      ? conflictLines.join("\n\n")
      : "No conflicting requirements detected.";

  // 11. Missing Information
  const missingLines = missing.map(
    (r) => `- [${r.req_code}] ${r.title}: To be confirmed (${r.description})`
  );
  for (const m of missingInfo) {
    if (
      !missingLines.some((l) =>
        l.toLowerCase().includes(m.field.toLowerCase())
      )
    ) {
      missingLines.push(
        `- ${m.field}: To be confirmed (${m.why_it_matters})`
      );
    }
  }
  const missingContent =
    missingLines.length > 0
      ? missingLines.join("\n")
      : "No critical missing information flagged.";

  // 12. Clarification Checklist
  const clarContent =
    openClars.length > 0
      ? openClars
          .map(
            (c, i) =>
              `${i + 1}. [${c.priority.toUpperCase()}] ${c.user_edited_question || c.question}${c.req_code ? ` (${c.req_code})` : ""}`
          )
          .join("\n")
      : "All clarification questions have been addressed.";

  // 13. Evidence Appendix
  const allEvRefs = collectRefs(activeReqs).evRefs;
  const appendixLines: string[] = [
    "Project Sources:",
    ...sources.map(
      (s) =>
        `- ${s.id} | ${s.source_label} (${s.source_type}${s.original_filename ? `, file: ${s.original_filename}` : ""})`
    ),
    "",
    "Referenced Evidence Quotations:",
    ...(allEvRefs.length > 0
      ? allEvRefs.map(
          (e) =>
            `- [${e.evidence_id || "ev"}] ${e.source_label || e.source_id}${formatLocation(e.location)}: "${e.exact_quote}"`
        )
      : ["- No direct quotations attached yet."]),
  ];

  const execBlocks: ContentBlock[] = [
    {
      id: "sec_executive_summary_p1",
      type: "paragraph",
      text: analysisSummary || `Evidence-backed brief for ${project.name}.`,
    },
    {
      id: "sec_executive_summary_stats",
      type: "statistic",
      items: [
        { label: "Confirmed Requirements", value: String(confirmed.length) },
        { label: "Unresolved Decisions", value: String(unresolvedTotal) },
        { label: "Open Clarifications", value: String(openClars.length) },
      ],
    },
  ];

  const confirmedBlocks: ContentBlock[] =
    confirmed.length > 0
      ? confirmed.map((r, i) => ({
          id: `sec_confirmed_scope_r${i + 1}`,
          type: "requirement_ref" as const,
          requirementRef: r.req_code,
        }))
      : [
          {
            id: "sec_confirmed_scope_empty",
            type: "paragraph",
            text: "No confirmed deliverables, features, or platforms established yet — To be confirmed.",
          },
        ];

  const buildScopedReqBlocks = (
    secKey: string,
    confirmedList: ReqRow[],
    unresolvedList: ReqRow[],
    emptyConfirmedMsg: string
  ): ContentBlock[] => {
    const out: ContentBlock[] = [];
    if (confirmedList.length > 0) {
      out.push({ id: `${secKey}_h_conf`, type: "heading", level: 3, text: "Confirmed" });
      confirmedList.forEach((r, i) =>
        out.push({
          id: `${secKey}_c${i + 1}`,
          type: "requirement_ref",
          requirementRef: r.req_code,
        })
      );
    } else {
      out.push({ id: `${secKey}_p_empty`, type: "paragraph", text: emptyConfirmedMsg });
    }
    if (unresolvedList.length > 0) {
      out.push({
        id: `${secKey}_h_unres`,
        type: "heading",
        level: 3,
        text: "Unresolved Decisions (To be confirmed)",
      });
      unresolvedList.forEach((r, i) =>
        out.push({
          id: `${secKey}_u${i + 1}`,
          type: "requirement_ref",
          requirementRef: r.req_code,
        })
      );
    }
    return out;
  };

  const designBlocks = buildScopedReqBlocks(
    "sec_design_content",
    confirmedDesign,
    unresolvedDesign,
    "Confirmed Design Direction: To be confirmed"
  );
  const techBlocks = buildScopedReqBlocks(
    "sec_technical_requirements",
    confirmedTech,
    unresolvedTech,
    "Confirmed Technologies & Integrations: To be confirmed"
  );
  const timelineBlocks = buildScopedReqBlocks(
    "sec_timeline_milestones",
    confirmedTimeline,
    unresolvedTimeline,
    "Exact Launch Date & Milestones: To be confirmed"
  );
  const rolesBlocks = buildScopedReqBlocks(
    "sec_roles_responsibilities",
    confirmedRoles,
    roleReqs.filter((r) => r.status !== "confirmed"),
    "Client & Freelancer Responsibilities: To be confirmed"
  );
  const budgetBlocks: ContentBlock[] =
    confirmedBudget.length > 0
      ? confirmedBudget.map((r, i) => ({
          id: `sec_budget_c${i + 1}`,
          type: "requirement_ref" as const,
          requirementRef: r.req_code,
        }))
      : [
          {
            id: "sec_budget_kv",
            type: "key_value",
            entries: [
              { key: "Project Budget", value: "To be confirmed" },
              { key: "Payment Schedule & Commercial Terms", value: "To be confirmed" },
            ],
          },
        ];

  const unclearBlocks: ContentBlock[] = [
    ...unclear.map((r, i) => ({
      id: `sec_unclear_r${i + 1}`,
      type: "requirement_ref" as const,
      requirementRef: r.req_code,
    })),
    ...vagueTerms
      .filter((vt) => !unclear.some((r) => r.description.toLowerCase().includes(vt.phrase.toLowerCase())))
      .map((vt, i) => ({
        id: `sec_unclear_vt${i + 1}`,
        type: "unresolved_decision" as const,
        title: `Ambiguous phrase "${vt.phrase}"`,
        reason: vt.why_vague,
      })),
  ];
  if (unclearBlocks.length === 0) {
    unclearBlocks.push({
      id: "sec_unclear_empty",
      type: "paragraph",
      text: "No unclear requirements remaining.",
    });
  }

  const conflictBlocks: ContentBlock[] = [
    ...conflicting.map((r, i) => ({
      id: `sec_conflict_r${i + 1}`,
      type: "requirement_ref" as const,
      requirementRef: r.req_code,
    })),
    ...conflicts.map((c, i) => ({
      id: `sec_conflict_c${i + 1}`,
      type: "unresolved_decision" as const,
      title: c.title,
      reason: c.explanation,
    })),
  ];
  if (conflictBlocks.length === 0) {
    conflictBlocks.push({
      id: "sec_conflict_empty",
      type: "paragraph",
      text: "No conflicting requirements detected.",
    });
  }

  const missingBlocks: ContentBlock[] = [
    ...missing.map((r, i) => ({
      id: `sec_missing_r${i + 1}`,
      type: "requirement_ref" as const,
      requirementRef: r.req_code,
    })),
    ...missingInfo.map((m, i) => ({
      id: `sec_missing_m${i + 1}`,
      type: "unresolved_decision" as const,
      title: m.field,
      reason: m.why_it_matters,
    })),
  ];
  if (missingBlocks.length === 0) {
    missingBlocks.push({
      id: "sec_missing_empty",
      type: "paragraph",
      text: "No critical missing information flagged.",
    });
  }

  const clarBlocks: ContentBlock[] =
    clarifications.length > 0
      ? clarifications.map((c, i) => ({
          id: `sec_clar_c${i + 1}`,
          type: "clarification_ref" as const,
          clarificationRef: c.id,
        }))
      : [
          {
            id: "sec_clar_empty",
            type: "paragraph",
            text: "All clarification questions have been addressed.",
          },
        ];

  const appendixBlocks: ContentBlock[] = [
    {
      id: "sec_appendix_sources",
      type: "bullet_list",
      items: sources.map(
        (s) =>
          `${s.source_label} (${s.source_type}${s.original_filename ? `, file: ${s.original_filename}` : ""})`
      ),
    },
    ...(allEvRefs.length > 0
      ? allEvRefs.map((e, i) => ({
          id: `sec_appendix_ev${i + 1}`,
          type: "evidence_ref" as const,
          evidenceRef: e.evidence_id || `${e.source_id}:${i}`,
        }))
      : [
          {
            id: "sec_appendix_no_ev",
            type: "paragraph" as const,
            text: "No direct quotations attached yet.",
          },
        ]),
  ];

  const sections: Phase5BriefSection[] = [
    makeSec("project_overview", "Project Overview", overviewContent, activeReqs, "overview", undefined, overviewBlocks),
    makeSec("executive_summary", "Executive Summary", executiveSummary, activeReqs, "summary", undefined, execBlocks),
    makeSec("confirmed_scope", "Confirmed Scope", confirmedContent, confirmed, "confirmed", undefined, confirmedBlocks),
    makeSec(
      "design_content",
      "Design and Content Requirements",
      designContent,
      designReqs,
      unresolvedDesign.length > 0 ? "partial" : "confirmed",
      undefined,
      designBlocks
    ),
    makeSec(
      "technical_requirements",
      "Technical Requirements",
      techContent,
      techReqs,
      unresolvedTech.length > 0 ? "partial" : "confirmed",
      undefined,
      techBlocks
    ),
    makeSec(
      "timeline_milestones",
      "Timeline and Milestones",
      timelineContent,
      timelineReqs,
      confirmedTimeline.length > 0 && unresolvedTimeline.length === 0
        ? "confirmed"
        : "to_be_confirmed",
      undefined,
      timelineBlocks
    ),
    makeSec("roles_responsibilities", "Roles and Responsibilities", rolesContent, roleReqs, "to_be_confirmed", undefined, rolesBlocks),
    makeSec(
      "budget_commercial",
      "Budget and Commercial Details",
      budgetContent,
      budgetReqs,
      confirmedBudget.length > 0 ? "confirmed" : "to_be_confirmed",
      undefined,
      budgetBlocks
    ),
    makeSec("unclear_requirements", "Unclear Requirements", unclearContent, unclear, "unclear", undefined, unclearBlocks),
    makeSec("conflicting_requirements", "Conflicting Requirements", conflictContent, conflicting, "conflicting", undefined, conflictBlocks),
    makeSec("missing_information", "Missing Information", missingContent, missing, "missing", undefined, missingBlocks),
    makeSec("clarification_checklist", "Clarification Checklist", clarContent, activeReqs.filter((r) => r.status !== "confirmed"), "open", undefined, clarBlocks),
    makeSec("evidence_appendix", "Evidence Appendix", appendixLines.join("\n"), activeReqs, "evidence", allEvRefs, appendixBlocks),
  ];

  return { executiveSummary, sections };
}

function buildChecklistRows(params: {
  briefId: string;
  projectId: string;
  requirements: ReqRow[];
  clarifications: ClarRow[];
  sources: SourceRow[];
}): BriefChecklistItem[] {
  const { briefId, projectId, requirements, clarifications, sources } = params;
  const now = new Date().toISOString();
  const sourceLabels = new Map(sources.map((s) => [s.id, s.source_label]));
  const items: BriefChecklistItem[] = [];

  for (const r of requirements) {
    if (r.rejected) continue;
    const ev = parseEvidence(r.evidence_json, sourceLabels);
    if (r.status === "confirmed") {
      items.push({
        id: `chk_${crypto.randomUUID().slice(0, 12)}`,
        brief_id: briefId,
        project_id: projectId,
        description: `Deliverable (${r.req_code}): ${r.title}`,
        category: "Confirmed Deliverable",
        priority: r.priority,
        related_requirement_id: r.id,
        related_req_code: r.req_code,
        evidence_refs: ev,
        completed: false,
        is_custom: false,
        created_at: now,
        updated_at: now,
      });
    } else {
      items.push({
        id: `chk_${crypto.randomUUID().slice(0, 12)}`,
        brief_id: briefId,
        project_id: projectId,
        description: `Resolve ${r.status} item (${r.req_code}): ${r.title} — To be confirmed`,
        category: "Unresolved Decision",
        priority: r.priority,
        related_requirement_id: r.id,
        related_req_code: r.req_code,
        evidence_refs: ev,
        completed: false,
        is_custom: false,
        created_at: now,
        updated_at: now,
      });
    }
  }

  for (const c of clarifications) {
    if (c.status === "resolved") continue;
    items.push({
      id: `chk_${crypto.randomUUID().slice(0, 12)}`,
      brief_id: briefId,
      project_id: projectId,
      description: `Client Clarification: ${c.user_edited_question || c.question}`,
      category: "Client Clarification",
      priority: c.priority,
      related_requirement_id: c.requirement_id,
      related_req_code: c.req_code,
      evidence_refs: [],
      completed: false,
      is_custom: false,
      created_at: now,
      updated_at: now,
    });
  }

  return items;
}

export function computeSectionEvidenceWarning(
  section: Phase5BriefSection
): string | null {
  if (section.is_custom) {
    return "Manual addition — not derived from original AI-extracted evidence.";
  }
  const orig = (section.generated_content || "").trim();
  const curr = (section.content || "").trim();
  if (!orig || curr === orig) return null;

  // If user added substantial new text not present in generated_content or evidence quotes
  const quoteNorms = section.evidence_refs.map((e) =>
    e.exact_quote.toLowerCase()
  );
  const addedLines = curr
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !orig.includes(l));
  const unsupported = addedLines.some(
    (line) => !quoteNorms.some((q) => q.includes(line.toLowerCase()))
  );
  if (unsupported || Math.abs(curr.length - orig.length) > 25) {
    return "Edited text may go beyond the original source evidence. Retained as a manual addition without altering original quotes.";
  }
  return null;
}

export async function generateOrUpdateProjectBrief(params: {
  projectId: string;
  createdBy: string;
  changeSummary?: string;
  preserveManualEdits?: boolean;
}) {
  const {
    projectId,
    createdBy,
    changeSummary = "Generated evidence-backed brief from latest analysis.",
    preserveManualEdits = true,
  } = params;
  const db = getDb();

  const project = await db
    .prepare(
      "SELECT id, name, client_name, category, description FROM projects WHERE id = ?"
    )
    .get<{
      id: string;
      name: string;
      client_name: string | null;
      category: string | null;
      description: string | null;
    }>(projectId);
  if (!project) throw new Error("Project not found.");

  const analysis = await db
    .prepare(
      "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get<{
      id: string;
      summary: string;
      vague_terms_json: string;
      missing_info_json: string;
      conflicts_json: string;
    }>(projectId);
  if (!analysis) {
    throw new Error(
      "Run requirement analysis before generating the project brief."
    );
  }

  const requirements = (await db
    .prepare(
      "SELECT * FROM requirements WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id)) as unknown as ReqRow[];
  const clarifications = (await db
    .prepare(
      "SELECT * FROM clarifications WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id)) as unknown as ClarRow[];
  const sources = (await db
    .prepare(
      "SELECT id, source_label, source_type, original_filename FROM source_documents WHERE project_id = ? ORDER BY uploaded_at ASC"
    )
    .all(projectId)) as unknown as SourceRow[];

  const built = build13Sections({
    project,
    analysisSummary: analysis.summary,
    requirements,
    clarifications,
    sources,
    vagueTerms: JSON.parse(analysis.vague_terms_json || "[]"),
    missingInfo: JSON.parse(analysis.missing_info_json || "[]"),
    conflicts: JSON.parse(analysis.conflicts_json || "[]"),
  });

  const existingBrief = await db
    .prepare(
      "SELECT * FROM brief_drafts WHERE project_id = ? ORDER BY updated_at DESC LIMIT 1"
    )
    .get<{
      id: string;
      executive_summary: string;
      sections_json: string;
      current_version_number: number;
    }>(projectId);

  const now = new Date().toISOString();
  const briefId = existingBrief?.id || `brf_${crypto.randomUUID().slice(0, 12)}`;

  let finalSections = built.sections;
  if (existingBrief && preserveManualEdits) {
    let prevSecs: Phase5BriefSection[] = [];
    try {
      prevSecs = JSON.parse(existingBrief.sections_json || "[]");
    } catch {
      prevSecs = [];
    }
    const prevByKey = new Map(
      prevSecs.map((s) => [s.key || s.section_id, s] as const)
    );
    finalSections = built.sections.map((fresh) => {
      const prev = prevByKey.get(fresh.key);
      if (prev && prev.manually_edited) {
        return {
          ...prev,
          generated_content: fresh.generated_content,
          requirement_refs: fresh.requirement_refs,
          evidence_refs: fresh.evidence_refs,
        };
      }
      return fresh;
    });
    for (const prev of prevSecs) {
      if (prev.is_custom) {
        finalSections.push(prev);
      }
    }
  }

  const existingCustomChecklist = await db
    .prepare(
      "SELECT * FROM brief_checklist_items WHERE project_id = ? AND is_custom = 1"
    )
    .all<Record<string, unknown>>(projectId);

  const generatedChecklist = buildChecklistRows({
    briefId,
    projectId,
    requirements,
    clarifications,
    sources,
  });

  const maxVerRow = await db
    .prepare(
      "SELECT MAX(version_number) AS max_v FROM brief_versions WHERE project_id = ?"
    )
    .get<{ max_v: number | null }>(projectId);
  const nextVersion = Number(maxVerRow?.max_v ?? 0) + 1;

  await withTransaction(async (tx) => {
    if (existingBrief) {
      await tx
        .prepare(
          `UPDATE brief_drafts
           SET analysis_id = ?, executive_summary = ?, sections_json = ?,
               current_version_number = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          analysis.id,
          built.executiveSummary,
          JSON.stringify(finalSections),
          nextVersion,
          now,
          briefId
        );
    } else {
      await tx
        .prepare(
          `INSERT INTO brief_drafts (
            id, analysis_id, project_id, executive_summary, sections_json,
            current_version_number, last_autosaved_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          briefId,
          analysis.id,
          projectId,
          built.executiveSummary,
          JSON.stringify(finalSections),
          nextVersion,
          now,
          now
        );
    }

    await tx
      .prepare(
        "DELETE FROM brief_checklist_items WHERE project_id = ? AND is_custom = 0"
      )
      .run(projectId);

    const insChk = tx.prepare(
      `INSERT INTO brief_checklist_items (
        id, brief_id, project_id, description, category, priority,
        related_requirement_id, related_req_code, evidence_refs_json,
        completed, is_custom, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );
    for (const c of generatedChecklist) {
      await insChk.run(
        c.id,
        c.brief_id,
        c.project_id,
        c.description,
        c.category,
        c.priority,
        c.related_requirement_id,
        c.related_req_code,
        JSON.stringify(c.evidence_refs),
        c.completed ? 1 : 0,
        c.created_at,
        c.updated_at
      );
    }

    const allChecklistSnapshot = [
      ...generatedChecklist,
      ...existingCustomChecklist,
    ];
    await tx
      .prepare(
        `INSERT INTO brief_versions (
          id, brief_id, project_id, version_number, executive_summary,
          sections_json, checklist_json, created_by, change_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `bver_${crypto.randomUUID().slice(0, 12)}`,
        briefId,
        projectId,
        nextVersion,
        built.executiveSummary,
        JSON.stringify(finalSections),
        JSON.stringify(allChecklistSnapshot),
        createdBy,
        changeSummary,
        now
      );
  });

  return getFullBriefState(projectId);
}

export async function regenerateSingleBriefSection(params: {
  projectId: string;
  sectionId: string;
  createdBy: string;
}) {
  const { projectId, sectionId, createdBy } = params;
  const db = getDb();

  const state = await getFullBriefState(projectId);
  if (!state.brief) throw new Error("Brief not found.");

  const project = await db
    .prepare(
      "SELECT id, name, client_name, category, description FROM projects WHERE id = ?"
    )
    .get<{
      id: string;
      name: string;
      client_name: string | null;
      category: string | null;
      description: string | null;
    }>(projectId);
  const analysis = await db
    .prepare(
      "SELECT * FROM analyses WHERE project_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get<{
      id: string;
      summary: string;
      vague_terms_json: string;
      missing_info_json: string;
      conflicts_json: string;
    }>(projectId);
  if (!project || !analysis) throw new Error("Analysis not found.");

  const requirements = (await db
    .prepare(
      "SELECT * FROM requirements WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id)) as unknown as ReqRow[];
  const clarifications = (await db
    .prepare(
      "SELECT * FROM clarifications WHERE analysis_id = ? ORDER BY req_code ASC"
    )
    .all(analysis.id)) as unknown as ClarRow[];
  const sources = (await db
    .prepare(
      "SELECT id, source_label, source_type, original_filename FROM source_documents WHERE project_id = ? ORDER BY uploaded_at ASC"
    )
    .all(projectId)) as unknown as SourceRow[];

  const fresh = build13Sections({
    project,
    analysisSummary: analysis.summary,
    requirements,
    clarifications,
    sources,
    vagueTerms: JSON.parse(analysis.vague_terms_json || "[]"),
    missingInfo: JSON.parse(analysis.missing_info_json || "[]"),
    conflicts: JSON.parse(analysis.conflicts_json || "[]"),
  });

  const existingSecs = state.brief.sections;
  const targetIdx = existingSecs.findIndex(
    (s) => s.section_id === sectionId || s.key === sectionId
  );
  if (targetIdx === -1) throw new Error("Section not found.");

  const currentSec = existingSecs[targetIdx];
  const freshMatch = fresh.sections.find(
    (s) => s.key === currentSec.key || s.section_id === currentSec.section_id
  );
  const restoredContent = freshMatch
    ? freshMatch.generated_content
    : currentSec.generated_content;

  const now = new Date().toISOString();
  const updatedSecs = existingSecs.map((s, idx) =>
    idx === targetIdx
      ? {
          ...(freshMatch ?? s),
          section_id: s.section_id,
          content: restoredContent,
          generated_content: restoredContent,
          manually_edited: false,
          evidence_warning: null,
          visible: s.visible,
          last_modified: now,
        }
      : s
  );

  const maxVerRow = await db
    .prepare(
      "SELECT MAX(version_number) AS max_v FROM brief_versions WHERE project_id = ?"
    )
    .get<{ max_v: number | null }>(projectId);
  const nextVersion = Number(maxVerRow?.max_v ?? 0) + 1;

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        "UPDATE brief_drafts SET sections_json = ?, current_version_number = ?, updated_at = ? WHERE id = ?"
      )
      .run(JSON.stringify(updatedSecs), nextVersion, now, state.brief!.id);

    await tx
      .prepare(
        `INSERT INTO brief_versions (
          id, brief_id, project_id, version_number, executive_summary,
          sections_json, checklist_json, created_by, change_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `bver_${crypto.randomUUID().slice(0, 12)}`,
        state.brief!.id,
        projectId,
        nextVersion,
        state.brief!.executive_summary,
        JSON.stringify(updatedSecs),
        JSON.stringify(state.checklist),
        createdBy,
        `Regenerated section "${currentSec.heading}".`,
        now
      );
  });

  return getFullBriefState(projectId);
}

export async function getFullBriefState(projectId: string) {
  const db = getDb();
  const briefRow = await db
    .prepare(
      "SELECT * FROM brief_drafts WHERE project_id = ? ORDER BY updated_at DESC LIMIT 1"
    )
    .get<Record<string, unknown>>(projectId);

  if (!briefRow) {
    return { brief: null, checklist: [], versions: [], exports: [] };
  }

  let sections: Phase5BriefSection[] = [];
  try {
    sections = JSON.parse(String(briefRow.sections_json || "[]"));
  } catch {
    sections = [];
  }

  const checklistRows = await db
    .prepare(
      "SELECT * FROM brief_checklist_items WHERE project_id = ? ORDER BY is_custom ASC, created_at ASC"
    )
    .all<Record<string, unknown>>(projectId);

  const checklist: BriefChecklistItem[] = checklistRows.map((c) => ({
    id: String(c.id),
    brief_id: String(c.brief_id),
    project_id: String(c.project_id),
    description: String(c.description),
    category: String(c.category),
    priority: c.priority as "high" | "medium" | "low",
    related_requirement_id: c.related_requirement_id
      ? String(c.related_requirement_id)
      : null,
    related_req_code: c.related_req_code ? String(c.related_req_code) : null,
    evidence_refs: JSON.parse(String(c.evidence_refs_json || "[]")),
    completed: Boolean(c.completed),
    is_custom: Boolean(c.is_custom),
    created_at: String(c.created_at),
    updated_at: String(c.updated_at),
  }));

  const versions = await db
    .prepare(
      "SELECT id, brief_id, project_id, version_number, executive_summary, sections_json, checklist_json, created_by, change_summary, created_at FROM brief_versions WHERE project_id = ? ORDER BY version_number DESC"
    )
    .all<Record<string, unknown>>(projectId);

  const exports = await db
    .prepare(
      "SELECT id, brief_id, project_id, version_number, format, filename, byte_size, created_at FROM brief_exports WHERE project_id = ? ORDER BY created_at DESC"
    )
    .all(projectId);

  return {
    brief: {
      id: String(briefRow.id),
      analysis_id: String(briefRow.analysis_id),
      project_id: String(briefRow.project_id),
      executive_summary: String(briefRow.executive_summary),
      sections,
      current_version_number: Number(briefRow.current_version_number || 1),
      last_autosaved_at: briefRow.last_autosaved_at
        ? String(briefRow.last_autosaved_at)
        : null,
      created_at: String(briefRow.created_at),
      updated_at: String(briefRow.updated_at),
    },
    checklist,
    versions: versions.map((v) => ({
      ...v,
      sections: JSON.parse(String(v.sections_json || "[]")),
      checklist: JSON.parse(String(v.checklist_json || "[]")),
    })),
    exports,
  };
}
