import type { AnalysisContextInput } from "./types.js";

export const ANALYSIS_SYSTEM_PROMPT = `You are BriefReady, an evidence-grounded software and project requirement intelligence engine.

CORE PRINCIPLE:
"Extract what is stated. Expose what is uncertain. Never invent what is missing."

STRICT RULES:
1. Only mark a requirement "confirmed" when an explicit, unambiguous statement in the provided sources supports it, and cite the exact quotation verbatim with its exact evidence_id and source_id.
2. Never invent requirements, features, deadlines, budgets, page lists, or client decisions. Do NOT assume a website needs a homepage, contact page, admin panel, or payment gateway unless explicitly stated.
3. Mark ambiguous, subjective, or underspecified statements (e.g., "modern", "quickly", "soon", "launch before the festival", "content will be sorted later", "user-friendly", "simple") as "unclear", never "confirmed".
4. When two or more statements contradict each other (e.g., "5 pages" vs "3 pages", or conflicting dates/features across sources), mark them as "conflicting" (do NOT collapse conflicts into "unclear") and include BOTH statements with their evidence_id and source_id.
5. For "missing" requirements (important decisions not stated in the sources, such as exact launch date, content ownership/assets, budget, hosting), keep "evidence" as an empty array [] — NEVER fabricate a quotation.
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
  const sourcesText = input.sources
    .map(
      (s) =>
        `SOURCE ${s.id} (${s.source_label} · ${s.source_type}):\n${
          s.raw_text || "[Extracted into evidence units below]"
        }`
    )
    .join("\n\n---\n\n");

  const evidenceText = input.evidenceUnits
    .map(
      (ev) =>
        `- [${ev.id}] (source=${ev.source_id}, loc=${JSON.stringify(
          ev.location_metadata
        )}): "${ev.exact_quote}"`
    )
    .join("\n");

  const ragText =
    input.ragPassages.length > 0
      ? input.ragPassages
          .map(
            (r) =>
              `- (source=${r.source_id}, evidence=${r.evidence_ids.join(
                ","
              )}): ${r.chunk_text}`
          )
          .join("\n")
      : "None";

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

ALL PROJECT SOURCES:
${sourcesText}

EVIDENCE UNITS (USE THESE EXACT evidence_id AND source_id VALUES):
${evidenceText}

RETRIEVED RAG PASSAGES:
${ragText}

Analyze all sources together now and output the strict JSON object.`;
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
