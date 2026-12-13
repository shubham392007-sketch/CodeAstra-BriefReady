import http from "node:http";
import https from "node:https";
import { DEFAULT_OLLAMA_BASE_URL } from "../providers.js";
import {
  ANALYSIS_SYSTEM_PROMPT,
  FOCUSED_CLARIFICATION_SYSTEM_PROMPT,
  buildAnalysisUserPrompt,
  buildFocusedClarificationPrompt,
} from "./prompts.js";
import {
  buildStandardBriefSections,
  extractJsonObject,
} from "./sarvamAdapter.js";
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

interface OllamaStreamChunk {
  message?: { content?: string };
  done?: boolean;
  done_reason?: string;
  eval_count?: number;
  prompt_eval_count?: number;
  error?: string;
}

export class OllamaReasoningAdapter implements AIReasoningProvider {
  readonly providerName = "ollama" as const;
  readonly modelIdentifier: string;
  private readonly baseUrl: string;
  private readonly apiKey?: string;

  constructor(
    baseUrl = DEFAULT_OLLAMA_BASE_URL,
    modelIdentifier = "qwen3:8b",
    apiKey?: string
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.modelIdentifier = modelIdentifier;
    this.apiKey = apiKey?.trim() || undefined;
  }

  /**
   * Streams /api/chat NDJSON until Ollama reports done=true.
   * Never imposes an arbitrary generation timeout; only TCP connect failure
   * or an explicit AbortSignal (user cancellation / shutdown) aborts the request.
   */
  private async chatJson(
    systemPrompt: string,
    userPrompt: string,
    options?: {
      signal?: AbortSignal;
      onDiagnostics?: (d: GenerationDiagnostics) => void;
    }
  ): Promise<Record<string, unknown>> {
    if (options?.signal?.aborted) {
      throw new Error("Analysis was cancelled.");
    }

    const endpoint = new URL(`${this.baseUrl}/api/chat`);
    const payload = JSON.stringify({
      model: this.modelIdentifier,
      stream: true,
      think: false,
      format: "json",
      keep_alive: "10m",
      options: {
        temperature: 0.1,
        num_ctx: 8192,
        num_predict: 6144,
      },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const startedMs = Date.now();
    const requestStartedAt = new Date(startedMs).toISOString();
    let firstTokenMs: number | null = null;
    let evalCount: number | null = null;
    let promptEvalCount: number | null = null;
    let doneReason: string | null = null;
    let sawDone = false;

    console.info(
      "[BriefReady:Ollama]",
      JSON.stringify({
        stage: "ollama_request_start",
        model: this.modelIdentifier,
        prompt_chars: userPrompt.length,
      })
    );

    const rawContent = await new Promise<string>((resolve, reject) => {
      const transport = endpoint.protocol === "https:" ? https : http;
      let settled = false;

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        options?.signal?.removeEventListener("abort", onAbort);
        reject(err);
      };

      const finishOk = (text: string) => {
        if (settled) return;
        settled = true;
        options?.signal?.removeEventListener("abort", onAbort);
        resolve(text);
      };

      const req = transport.request(
        {
          hostname: endpoint.hostname,
          port: endpoint.port
            ? Number(endpoint.port)
            : endpoint.protocol === "https:"
              ? 443
              : 80,
          path: endpoint.pathname + endpoint.search,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(payload),
            ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          },
        },
        (res) => {
          // Disable any socket inactivity timeout during long generation
          res.setTimeout(0);

          if ((res.statusCode ?? 500) >= 400) {
            const errChunks: Buffer[] = [];
            res.on("data", (c: Buffer) => errChunks.push(c));
            res.on("end", () => {
              const body = Buffer.concat(errChunks).toString("utf8");
              finishErr(
                new Error(
                  `Ollama error HTTP ${res.statusCode} at ${this.baseUrl}: ${body}`
                )
              );
            });
            return;
          }

          let lineBuffer = "";
          const contentParts: string[] = [];

          const processLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            let chunk: OllamaStreamChunk;
            try {
              chunk = JSON.parse(trimmed) as OllamaStreamChunk;
            } catch {
              return;
            }
            if (chunk.error) {
              finishErr(new Error(`Ollama stream error: ${chunk.error}`));
              return;
            }
            const piece = chunk.message?.content;
            if (typeof piece === "string" && piece.length > 0) {
              if (firstTokenMs === null) {
                firstTokenMs = Date.now() - startedMs;
              }
              contentParts.push(piece);
            }
            if (chunk.done) {
              sawDone = true;
              evalCount =
                typeof chunk.eval_count === "number" ? chunk.eval_count : null;
              promptEvalCount =
                typeof chunk.prompt_eval_count === "number"
                  ? chunk.prompt_eval_count
                  : null;
              doneReason =
                typeof chunk.done_reason === "string"
                  ? chunk.done_reason
                  : null;
            }
          };

          res.on("data", (buf: Buffer) => {
            lineBuffer += buf.toString("utf8");
            let nlIdx = lineBuffer.indexOf("\n");
            while (nlIdx !== -1) {
              const line = lineBuffer.slice(0, nlIdx);
              lineBuffer = lineBuffer.slice(nlIdx + 1);
              processLine(line);
              nlIdx = lineBuffer.indexOf("\n");
            }
          });

          res.on("end", () => {
            if (lineBuffer.trim()) {
              processLine(lineBuffer);
            }
            if (!sawDone) {
              finishErr(
                new Error(
                  "Ollama stream ended before reporting done=true; refusing partial output."
                )
              );
              return;
            }
            finishOk(contentParts.join(""));
          });

          res.on("error", (err) => finishErr(err));
        }
      );

      // No generation timeout on the request/socket
      req.setTimeout(0);

      // Only guard initial TCP connection establishment (15s) if host is unreachable
      let connected = false;
      const connectTimer = setTimeout(() => {
        if (!connected) {
          req.destroy(
            new Error(`Timed out connecting to Ollama at ${this.baseUrl}`)
          );
        }
      }, 15000);

      req.on("socket", (socket) => {
        socket.setTimeout(0);
        if (socket.connecting) {
          socket.once("connect", () => {
            connected = true;
            clearTimeout(connectTimer);
          });
        } else {
          connected = true;
          clearTimeout(connectTimer);
        }
      });

      const onAbort = () => {
        clearTimeout(connectTimer);
        req.destroy(new Error("Analysis was cancelled."));
        finishErr(new Error("Analysis was cancelled."));
      };
      options?.signal?.addEventListener("abort", onAbort, { once: true });

      req.on("error", (err) => {
        clearTimeout(connectTimer);
        finishErr(
          err instanceof Error
            ? err
            : new Error(`Ollama connection failed: ${String(err)}`)
        );
      });

      req.write(payload);
      req.end();
    });

    const totalDurationMs = Date.now() - startedMs;
    let parsed: Record<string, unknown>;
    let jsonParseOk = false;
    try {
      parsed = extractJsonObject(rawContent);
      jsonParseOk = true;
    } finally {
      console.info(
        "[BriefReady:Ollama]",
        JSON.stringify({
          stage: "ollama_request_done",
          model: this.modelIdentifier,
          prompt_eval_count: promptEvalCount,
          eval_count: evalCount,
          total_duration_ms: totalDurationMs,
          json_parse_ok: jsonParseOk,
        })
      );
      options?.onDiagnostics?.({
        provider: "ollama",
        model: this.modelIdentifier,
        request_started_at: requestStartedAt,
        first_token_ms: firstTokenMs,
        total_duration_ms: totalDurationMs,
        eval_count: evalCount,
        done: sawDone,
        done_reason: doneReason,
        json_parse_ok: jsonParseOk,
      });
    }

    return parsed;
  }

  async analyze_requirements(
    input: AnalysisContextInput,
    options?: {
      signal?: AbortSignal;
      onDiagnostics?: (d: GenerationDiagnostics) => void;
    }
  ): Promise<RawAnalysisPayload> {
    const userPrompt = buildAnalysisUserPrompt(input);
    try {
      const raw = await this.chatJson(
        ANALYSIS_SYSTEM_PROMPT,
        userPrompt,
        options
      );
      return raw as unknown as RawAnalysisPayload;
    } catch (err) {
      if (
        !options?.signal?.aborted &&
        (err instanceof SyntaxError ||
          (err instanceof Error && /JSON/i.test(err.message)))
      ) {
        const rawRetry = await this.chatJson(
          ANALYSIS_SYSTEM_PROMPT,
          `${userPrompt}\n\nIMPORTANT: Ensure strictly valid RFC 8259 JSON with properly escaped quotes.`,
          options
        );
        return rawRetry as unknown as RawAnalysisPayload;
      }
      throw err;
    }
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
    items: FocusedClarificationInputItem[],
    options?: { signal?: AbortSignal }
  ): Promise<FocusedClarificationOutputItem[]> {
    if (items.length === 0) return [];
    const raw = await this.chatJson(
      FOCUSED_CLARIFICATION_SYSTEM_PROMPT,
      buildFocusedClarificationPrompt(items),
      { signal: options?.signal }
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
