import {
  ANALYSIS_SYSTEM_PROMPT,
  FOCUSED_CLARIFICATION_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  buildFocusedClarificationPrompt,
} from "./prompts.js";
import type {
  AIReasoningProvider,
  AnalysisContextInput,
  BriefSectionOutput,
  ConflictItem,
  FocusedClarificationInputItem,
  FocusedClarificationOutputItem,
  GenerationDiagnostics,
  MissingInfoItem,
  RawAnalysisPayload,
  RawRequirementItem,
  RequirementStatus,
  VagueTermItem,
} from "./types.js";

function sanitizeJsonCandidate(raw: string): string {
  return raw
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/\}\s*\{/g, "},{")
    .replace(/\]\s*\{/g, "],{");
}

function repairTruncatedJson(candidate: string): Record<string, unknown> | null {
  // Trim back to the last complete '}' or ']' and close any open containers
  let cut = candidate.length;
  for (let attempts = 0; attempts < 40 && cut > 10; attempts++) {
    const slice = candidate.slice(0, cut).replace(/,\s*$/, "");
    // Balance braces/brackets ignoring characters inside double-quoted strings
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    for (let i = 0; i < slice.length; i++) {
      const ch = slice[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === "{") stack.push("}");
      else if (ch === "[") stack.push("]");
      else if ((ch === "}" || ch === "]") && stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
    if (!inString) {
      const closed = sanitizeJsonCandidate(slice + stack.reverse().join(""));
      try {
        return JSON.parse(closed) as Record<string, unknown>;
      } catch {
        // step back to previous '}'
      }
    }
    const prevBrace = candidate.lastIndexOf("}", cut - 2);
    if (prevBrace <= 0) break;
    cut = prevBrace + 1;
  }
  return null;
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  if (start === -1) {
    throw new Error("Model did not return a JSON object.");
  }
  const end = cleaned.lastIndexOf("}");
  const rawSlice =
    end > start ? cleaned.slice(start, end + 1) : cleaned.slice(start);
  const candidate = sanitizeJsonCandidate(rawSlice);

  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch (err) {
    const repaired = repairTruncatedJson(candidate);
    if (repaired) return repaired;
    throw err;
  }
}

export class SarvamReasoningAdapter implements AIReasoningProvider {
  readonly providerName = "sarvam" as const;
  readonly modelIdentifier: string;
  private readonly apiKey: string;

  constructor(apiKey: string, modelIdentifier = "sarvam-105b") {
    this.apiKey = apiKey;
    this.modelIdentifier = modelIdentifier;
  }

  private async chatJson(systemPrompt: string, userPrompt: string): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    const baseUrl = (
      process.env.SARVAM_API_BASE_URL || "https://api.sarvam.ai"
    ).replace(/\/+$/, "");

    try {
      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": this.apiKey.trim(),
        },
        body: JSON.stringify({
          model: this.modelIdentifier,
          temperature: 0.1,
          max_tokens: 8192,
          reasoning_effort: "low",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new Error("Sarvam API subscription key is invalid (401/403).");
      }
      if (res.status === 429) {
        throw new Error("Sarvam AI rate limit reached (429). Retry shortly.");
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`Sarvam AI error HTTP ${res.status}: ${txt}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content || "";
      return extractJsonObject(content);
    } finally {
      clearTimeout(timeout);
    }
  }

  async analyze_requirements(
    input: AnalysisContextInput,
    options?: {
      signal?: AbortSignal;
      onDiagnostics?: (d: GenerationDiagnostics) => void;
    }
  ): Promise<RawAnalysisPayload> {
    const startedMs = Date.now();
    const userPrompt = buildAnalysisUserPrompt(input);
    let raw: Record<string, unknown>;
    try {
      raw = await this.chatJson(ANALYSIS_SYSTEM_PROMPT, userPrompt);
    } catch (err) {
      if (err instanceof SyntaxError || (err instanceof Error && /JSON/i.test(err.message))) {
        raw = await this.chatJson(
          ANALYSIS_SYSTEM_PROMPT,
          `${userPrompt}\n\nIMPORTANT: Ensure strictly valid RFC 8259 JSON with properly escaped quotes.`
        );
      } else {
        throw err;
      }
    }
    options?.onDiagnostics?.({
      provider: "sarvam",
      model: this.modelIdentifier,
      request_started_at: new Date(startedMs).toISOString(),
      total_duration_ms: Date.now() - startedMs,
      done: true,
      json_parse_ok: true,
    });
    return raw as unknown as RawAnalysisPayload;
  }

  async classify_requirement(
    requirement: RawRequirementItem
  ): Promise<RequirementStatus> {
    return requirement.status;
  }

  async detect_ambiguity(input: AnalysisContextInput): Promise<VagueTermItem[]> {
    const full = await this.analyze_requirements(input);
    return full.vague_terms ?? [];
  }

  async detect_conflicts(input: AnalysisContextInput): Promise<ConflictItem[]> {
    const full = await this.analyze_requirements(input);
    return full.conflicts ?? [];
  }

  async identify_missing_information(
    input: AnalysisContextInput
  ): Promise<MissingInfoItem[]> {
    const full = await this.analyze_requirements(input);
    return full.missing_information ?? [];
  }

  async generate_clarification_questions(
    requirements: RawRequirementItem[]
  ): Promise<string[]> {
    return requirements
      .filter((r) => r.status !== "confirmed" && r.clarification_question)
      .map((r) => r.clarification_question as string);
  }

  async generate_clarification_questions_focused(
    items: FocusedClarificationInputItem[]
  ): Promise<FocusedClarificationOutputItem[]> {
    if (items.length === 0) return [];
    const raw = await this.chatJson(
      FOCUSED_CLARIFICATION_SYSTEM_PROMPT,
      buildFocusedClarificationPrompt(items)
    );
    const arr = Array.isArray(raw.clarifications) ? raw.clarifications : [];
    return arr
      .filter(
        (c): c is FocusedClarificationOutputItem =>
          Boolean(c) &&
          typeof (c as FocusedClarificationOutputItem).req_code === "string" &&
          typeof (c as FocusedClarificationOutputItem).question === "string" &&
          (c as FocusedClarificationOutputItem).question.trim().length > 0
      )
      .map((c) => ({
        req_code: c.req_code.trim(),
        question: c.question.trim(),
        reason:
          typeof c.reason === "string" && c.reason.trim()
            ? c.reason.trim()
            : "Clarification needed to finalize scope.",
        priority: c.priority,
      }));
  }

  async generate_brief_sections(
    summary: string,
    requirements: RawRequirementItem[]
  ): Promise<BriefSectionOutput[]> {
    return buildStandardBriefSections(summary, requirements);
  }

  async analyze_client_response(params: {
    requirementTitle: string;
    requirementDescription: string;
    requirementStatus: RequirementStatus;
    questionAsked: string;
    clientReply: string;
  }) {
    const raw = await this.chatJson(
      `You are BriefReady's Client Response Analyzer. Analyze ONLY what the client's recorded reply explicitly states. Never invent missing details. Return ONLY minified JSON matching:
{"summary":"string","confirms":["string"],"changes":["string"],"still_unresolved":["string"],"contradictions":["string"],"suggested_status":"confirmed|unclear|missing|conflicting","suggested_title":"string","suggested_description":"string","resolves_clarification":true}`,
      `Requirement: ${params.requirementTitle} (${params.requirementStatus})\nCurrent description: ${params.requirementDescription}\nQuestion asked: ${params.questionAsked}\nRecorded client reply: ${params.clientReply}`
    );
    return {
      summary: String(raw.summary || "Analyzed client response."),
      confirms: Array.isArray(raw.confirms) ? raw.confirms.map(String) : [],
      changes: Array.isArray(raw.changes) ? raw.changes.map(String) : [],
      still_unresolved: Array.isArray(raw.still_unresolved)
        ? raw.still_unresolved.map(String)
        : [],
      contradictions: Array.isArray(raw.contradictions)
        ? raw.contradictions.map(String)
        : [],
      suggested_status: (["confirmed", "unclear", "missing", "conflicting"].includes(
        String(raw.suggested_status)
      )
        ? String(raw.suggested_status)
        : params.requirementStatus) as RequirementStatus,
      suggested_title: String(raw.suggested_title || params.requirementTitle),
      suggested_description: String(
        raw.suggested_description || params.requirementDescription
      ),
      resolves_clarification: Boolean(raw.resolves_clarification),
    };
  }
}

export function buildStandardBriefSections(
  summary: string,
  requirements: RawRequirementItem[]
): BriefSectionOutput[] {
  const confirmed = requirements.filter((r) => r.status === "confirmed");
  const unclear = requirements.filter((r) => r.status === "unclear");
  const conflicting = requirements.filter((r) => r.status === "conflicting");
  const missing = requirements.filter((r) => r.status === "missing");

  return [
    {
      heading: "Executive Summary",
      content: summary,
      status_tag: "Verified",
    },
    {
      heading: `Confirmed Scope (${confirmed.length})`,
      content:
        confirmed.length > 0
          ? confirmed
              .map(
                (r) =>
                  `• ${r.title}: ${r.description}${
                    r.evidence[0]?.exact_quote
                      ? ` (Evidence: "${r.evidence[0].exact_quote}")`
                      : ""
                  }`
              )
              .join("\n")
          : "No confirmed requirements yet.",
      status_tag: "Confirmed",
    },
    {
      heading: `Unclear & Conflicting Items (${
        unclear.length + conflicting.length
      })`,
      content:
        unclear.length + conflicting.length > 0
          ? [...conflicting, ...unclear]
              .map(
                (r) =>
                  `• [${r.status.toUpperCase()}] ${r.title}: ${
                    r.clarification_question || r.description
                  }`
              )
              .join("\n")
          : "No unclear or conflicting items.",
      status_tag: "To be confirmed",
    },
    {
      heading: `Missing Information — Never Invented (${missing.length})`,
      content:
        missing.length > 0
          ? missing
              .map(
                (r) =>
                  `• [MISSING] ${r.title}: ${
                    r.clarification_question || r.description
                  }`
              )
              .join("\n")
          : "No missing information flagged.",
      status_tag: "Missing",
    },
  ];
}
