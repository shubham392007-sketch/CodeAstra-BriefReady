import { DEFAULT_OLLAMA_BASE_URL } from "../providers.js";
import { ANALYSIS_SYSTEM_PROMPT, buildAnalysisUserPrompt } from "./prompts.js";
import {
  buildStandardBriefSections,
  extractJsonObject,
} from "./sarvamAdapter.js";
import type {
  AIReasoningProvider,
  AnalysisContextInput,
  BriefSectionOutput,
  ConflictItem,
  MissingInfoItem,
  RawAnalysisPayload,
  RawRequirementItem,
  RequirementStatus,
  VagueTermItem,
} from "./types.js";

export class OllamaReasoningAdapter implements AIReasoningProvider {
  readonly providerName = "ollama" as const;
  readonly modelIdentifier: string;
  private readonly baseUrl: string;

  constructor(
    baseUrl = DEFAULT_OLLAMA_BASE_URL,
    modelIdentifier = "qwen3:8b"
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.modelIdentifier = modelIdentifier;
  }

  private async chatJson(
    systemPrompt: string,
    userPrompt: string
  ): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 150000);

    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.modelIdentifier,
          stream: false,
          think: false,
          format: "json",
          options: {
            temperature: 0.1,
            num_predict: 1400,
          },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(
          `Ollama error HTTP ${res.status} at ${this.baseUrl}: ${txt}`
        );
      }

      const data = (await res.json()) as {
        message?: { content?: string };
      };
      const content = data.message?.content || "";
      return extractJsonObject(content);
    } finally {
      clearTimeout(timeout);
    }
  }

  async analyze_requirements(
    input: AnalysisContextInput
  ): Promise<RawAnalysisPayload> {
    const raw = await this.chatJson(
      ANALYSIS_SYSTEM_PROMPT,
      buildAnalysisUserPrompt(input)
    );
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

  async generate_brief_sections(
    summary: string,
    requirements: RawRequirementItem[]
  ): Promise<BriefSectionOutput[]> {
    return buildStandardBriefSections(summary, requirements);
  }
}
