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

export function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model did not return a JSON object.");
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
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
    const timeout = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": this.apiKey.trim(),
        },
        body: JSON.stringify({
          model: this.modelIdentifier,
          temperature: 0.1,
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
    const raw = await this.chatJson(
      ANALYSIS_SYSTEM_PROMPT,
      buildAnalysisUserPrompt(input)
    );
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
