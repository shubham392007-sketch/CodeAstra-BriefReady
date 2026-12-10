import type { AnalysisContextInput } from "./types.js";

export const ANALYSIS_SYSTEM_PROMPT = `You are BriefReady, an evidence-grounded software and project requirement intelligence engine.

CORE PRINCIPLE:
"Extract what is stated. Expose what is uncertain. Never invent what is missing."

STRICT RULES:
1. Analyze ALL provided project sources together as one consolidated project. Break client requests into ATOMIC, independently verifiable requirements (Functional, Non-Functional, Deliverables, Business Rules & Constraints, Design & Content, Technical & Integrations, Timeline & Milestones, Budget & Commercial, Client/Freelancer/Third-Party Responsibilities, Stakeholder Approvals). Do NOT lump multiple distinct requirements into one broad summary, and do NOT let a single vague word (like "simple") suppress other requirements.
2. STRICT CLASSIFICATION:
   - "confirmed": Explicitly requested, agreed upon, or mandated by the client.
     * If the client explicitly requests 5 website pages, those pages are "confirmed" even if individual page designs are unspecified.
     * If the client requests online payments without choosing a gateway, online payments are "confirmed" while payment gateway selection is a separate "missing" item.
     * If the client requests an admin dashboard without defining all features, the admin dashboard is "confirmed" while unspecified extra features are "unclear".
     * Do NOT mark a requirement "unclear" merely because implementation details are absent.
     * Do NOT mark a requirement "confirmed" merely because it appears in an unapproved proposal, discovery doc, or draft ("Draft for discussion — not approved"); mark unapproved proposals as "unclear" with source_authority="proposal_draft" unless explicitly approved by the client.
   - "unclear": Mentioned but ambiguous, subjective ("modern", "simple", "user-friendly", "ASAP", "soon"), tentative ("being considered", "maybe"), or from an unapproved draft proposal. Only flag vague expressions as unclear when they materially affect scope or acceptance criteria.
   - "missing": A context-aware decision genuinely absent from the sources (e.g., payment gateway selection, exact launch date, hosting, content ownership, approval authority). Keep "evidence" as [] — NEVER fabricate a quotation.
   - "conflicting": Incompatible statements across or within sources (e.g., 3-week vs 4-week timeline; 3-month partial release vs 6-month full release; GPS required in v1 vs finance cost concern). Preserve BOTH statements with their exact evidence_id and source_id, and emit ONE consolidated conflict entry (do NOT duplicate the same conflict).
3. Consolidate semantically identical requirements across sources into ONE canonical requirement with ALL contributing evidence items (exact evidence_id, source_id, verbatim exact_quote). Keep genuinely distinct requirements separate (e.g., 3-month phased reception release vs 6-month full release; client-supplied photos vs product copywriting).
4. Assign responsibility accurately via "assigned_responsibility" ("client" | "freelancer" | "shared" | "third_party" | "unassigned"). Never convert a client-supplied asset into a freelancer deliverable.
5. Never invent requirements, features, deadlines, budgets, or client decisions.
6. Return ONLY valid minified single-line JSON (no pretty-printing, no indentation, no newlines) matching the exact schema below. Keep descriptions, rationales, and explanations concise (1 sentence each).

JSON SCHEMA:
{
  "summary": "string (concise factual overview without inventing missing details)",
  "requirements": [
    {
      "requirement_id": "REQ-01",
      "title": "string",
      "description": "string",
      "category": "string",
      "status": "confirmed | unclear | missing | conflicting",
      "priority": "high | medium | low",
      "assigned_responsibility": "client | freelancer | shared | third_party | unassigned",
      "source_authority": "client_approved | client_stated | proposal_draft | internal_note | unknown",
      "evidence": [
        {
          "evidence_id": "exact ev_... id from input",
          "source_id": "exact src_... id from input",
          "exact_quote": "verbatim substring from the source",
          "location": {}
        }
      ],
      "ambiguity": "string or null",
      "conflicts": [
        {
          "statement": "verbatim conflicting phrase",
          "evidence_id": "ev_...",
          "source_id": "src_..."
        }
      ],
      "clarification_needed": true,
      "clarification_question": "string or null (non-technical, 1 decision per question)",
      "rationale": "string"
    }
  ],
  "vague_terms": [
    {
      "phrase": "exact vague word/phrase",
      "source_id": "src_...",
      "evidence_id": "ev_...",
      "why_vague": "string",
      "missing_decision": "string",
      "suggested_clarification": "string"
    }
  ],
  "missing_information": [
    {
      "field": "string",
      "category": "Timeline | Budget | Content | Hosting | Payments | Deliverables | Scope",
      "status": "not_stated | requires_confirmation",
      "why_it_matters": "string",
      "impact_if_unresolved": "string",
      "suggested_clarification": "string"
    }
  ],
  "conflicts": [
    {
      "title": "string",
      "explanation": "string",
      "statements": [
        { "statement": "string", "evidence_id": "ev_...", "source_id": "src_..." }
      ],
      "suggested_resolution": "string"
    }
  ],
  "open_decisions": [
    {
      "topic": "string",
      "summary": "string",
      "priority": "high | medium | low"
    }
  ]
}`;

export function buildAnalysisUserPrompt(input: AnalysisContextInput): string {
  const unitsBySource = new Map<string, typeof input.evidenceUnits>();
  for (const ev of input.evidenceUnits) {
    const arr = unitsBySource.get(ev.source_id) ?? [];
    arr.push(ev);
    unitsBySource.set(ev.source_id, arr);
  }

  const formatLoc = (loc: Record<string, unknown>): string => {
    const parts: string[] = [];
    if (loc.page_number != null) parts.push(`p${loc.page_number}`);
    if (loc.paragraph_number != null) parts.push(`para${loc.paragraph_number}`);
    if (loc.line_start != null) parts.push(`L${loc.line_start}`);
    return parts.length > 0 ? parts.join("/") : String(loc.content_type || "text");
  };

  const sourcesText = input.sources
    .map((s) => {
      const units = unitsBySource.get(s.id) ?? [];
      if (units.length > 0) {
        const unitLines = units
          .map((ev) => `[${ev.id}] (${formatLoc(ev.location_metadata)}): "${ev.exact_quote}"`)
          .join("\n");
        return `SOURCE ${s.id} (${s.source_label} · ${s.source_type}):\n${unitLines}`;
      }
      return `SOURCE ${s.id} (${s.source_label} · ${s.source_type}):\n${
        s.raw_text || "[No extracted text]"
      }`;
    })
    .join("\n\n---\n\n");

  const existingText =
    input.existingApprovedRequirements &&
    input.existingApprovedRequirements.length > 0
      ? input.existingApprovedRequirements
          .map((r) => `- ${r.req_code}: ${r.title} (${r.status})`)
          .join("\n")
      : "None";

  return `PROJECT: ${input.projectName}
CATEGORY: ${input.projectCategory || "Not specified"}
DESCRIPTION: ${input.projectDescription || "Not specified"}

EXISTING USER-APPROVED REQUIREMENTS:
${existingText}

ALL PROJECT SOURCES (${input.sources.length} total — cite the exact [ev_...] and SOURCE src_... IDs shown below):
${sourcesText}

Analyze ALL ${input.sources.length} sources together, consolidate related requirements with all supporting evidence IDs, detect any cross-source conflicts, and output the strict JSON object.`;
}


export const FOCUSED_CLARIFICATION_SYSTEM_PROMPT = `You are BriefReady's Clarification Question Generator.

Given a list of unresolved requirements (unclear, missing, or conflicting) and their exact source quotations, generate ONE short, neutral, specific question for each unresolved item that asks the client for the exact missing decision.

RULES:
1. Do NOT invent answers, dates, budgets, or features.
2. Do NOT generate generic filler questions.
3. For conflicts, present both conflicting options neutrally and ask which one to follow.
4. For missing items, ask specifically for the missing decision.
5. For unclear items, reference the exact ambiguous phrase and ask for concrete criteria.
6. Return ONLY minified JSON:
{"clarifications":[{"req_code":"REQ-01","question":"string","reason":"string","priority":"high|medium|low"}]}`;

export function buildFocusedClarificationPrompt(
  items: Array<{
    req_code: string;
    title: string;
    status: string;
    priority: string;
    ambiguity: string | null;
    quotes: string[];
  }>
): string {
  const lines = items.map(
    (item) =>
      `- ${item.req_code} [${item.status.toUpperCase()} | ${item.priority}] ${item.title}` +
      (item.ambiguity ? `\n  Issue: ${item.ambiguity}` : "") +
      (item.quotes.length > 0
        ? `\n  Quotes: ${item.quotes.map((q) => `"${q}"`).join(" ; ")}`
        : "\n  Quotes: None (not stated in sources)")
  );
  return `Generate focused client clarification questions for these unresolved items:\n\n${lines.join("\n\n")}`;
}
