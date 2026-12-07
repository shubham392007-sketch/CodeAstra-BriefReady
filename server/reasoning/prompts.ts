import type { AnalysisContextInput } from "./types.js";

export const ANALYSIS_SYSTEM_PROMPT = `You are BriefReady, an evidence-grounded software and project requirement intelligence engine.

CORE PRINCIPLE:
"Extract what is stated. Expose what is uncertain. Never invent what is missing."

STRICT RULES:
1. Analyze ALL provided project sources together as one consolidated project. Extract EVERY distinct actionable requirement, business rule, operational constraint, workflow, integration, and missing decision across all sources. Do NOT let a single vague word (like "simple") suppress other requirements.
2. Only mark a requirement "confirmed" when an explicit, unambiguous statement in the provided sources supports it, and cite the exact quotation verbatim with its exact evidence_id and source_id.
3. If multiple sources describe or add details to the same requirement, consolidate them into ONE requirement and include ALL contributing evidence items (each with its exact evidence_id and source_id).
4. Never invent requirements, features, deadlines, budgets, page lists, or client decisions. Do NOT assume a website needs a homepage, contact page, admin panel, or payment gateway unless explicitly stated.
5. Mark ambiguous, subjective, or underspecified statements (e.g., "modern", "quickly", "soon", "launch before the festival", "content will be sorted later", "user-friendly", "simple") as "unclear", never "confirmed".
6. When two or more statements contradict each other across sources or within a source (e.g., "5 pages" vs "3 pages", "pay at shop" vs "pay online while booking", or conflicting dates/features), mark them as "conflicting" (do NOT collapse conflicts into "unclear") and include BOTH statements with their evidence_id and source_id.
7. For "missing" requirements (important decisions explicitly noted as undecided or not stated in the sources, such as exact launch date, content ownership/assets, budget, hosting), keep "evidence" as an empty array [] — NEVER fabricate a quotation.
8. Return ONLY valid minified single-line JSON (no pretty-printing, no indentation, no newlines) matching the exact schema below. Keep descriptions, rationales, and explanations concise (1 sentence each).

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
      "clarification_question": "string or null",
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
