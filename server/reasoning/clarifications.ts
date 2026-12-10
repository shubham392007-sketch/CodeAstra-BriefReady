import type {
  AIReasoningProvider,
  FocusedClarificationInputItem,
} from "./types.js";
import { semanticSimilarity, type ValidatedRequirement } from "./validator.js";

export interface GeneratedClarificationRecord {
  req_code: string;
  title: string;
  req_status: ValidatedRequirement["status"];
  priority: ValidatedRequirement["priority"];
  question: string;
  reason: string;
  source_quote: string | null;
  status: "open" | "resolved";
  client_reply: string | null;
}

export interface PreviousClarificationSnapshot {
  title: string;
  question: string;
  status: string;
  client_reply: string | null;
}

export interface ClarificationStageResult {
  clarifications: GeneratedClarificationRecord[];
  countBeforeValidation: number;
  countAfterValidation: number;
  recoveryAttempts: number;
}

function normText(s: unknown): string {
  return (typeof s === "string" ? s : "").toLowerCase().replace(/\s+/g, " ").trim();
}

function isUsableQuestion(q: string | null | undefined): q is string {
  if (typeof q !== "string") return false;
  const trimmed = q.trim();
  if (trimmed.length < 12) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === "please clarify." ||
    lower === "n/a" ||
    lower === "none" ||
    lower === "tbd"
  ) {
    return false;
  }
  return true;
}

function buildDeterministicFallbackQuestion(req: ValidatedRequirement): string {
  const quote = req.evidence[0]?.exact_quote;
  const issueText = `${req.title} ${req.ambiguity || ""} ${quote || ""}`.toLowerCase();

  if (req.status === "conflicting") {
    const stmts = req.conflicts
      .map((c) => c.statement?.trim())
      .filter((s): s is string => Boolean(s));
    if (stmts.length >= 2) {
      return `Your request contains conflicting statements for ${req.title} ("${stmts[0]}" vs "${stmts[1]}"). Which option should we use?`;
    }
    return `Your project sources contain conflicting details regarding ${req.title}. Which version should we treat as final?`;
  }

  if (req.status === "missing") {
    return `Could you confirm ${req.title} so that the project scope can be finalized?`;
  }

  if (
    /\b(launch|deadline|timeline|date|festival|quickly|soon|asap|schedule)\b/.test(
      issueText
    )
  ) {
    const targetPhrase = quote ? `"${quote}"` : req.title;
    return `What exact target date or timeline should we use for ${targetPhrase}?`;
  }

  const targetPhrase = quote ? `"${quote}"` : `"${req.title}"`;
  return `Could you clarify what you mean by ${targetPhrase} in the context of this project?`;
}

function buildClarificationReason(req: ValidatedRequirement): string {
  if (req.ambiguity && req.ambiguity.trim()) return req.ambiguity.trim();
  if (req.rationale && req.rationale.trim()) return req.rationale.trim();
  if (req.status === "missing") {
    return "Important project decision is not stated in the provided sources.";
  }
  if (req.status === "conflicting") {
    return "Contradictory statements appear across the provided sources.";
  }
  return "Ambiguous or subjective wording requires concrete client confirmation.";
}

/**
 * Two-stage clarification generation with deterministic validation & recovery:
 * Stage A: Collect all actionable unresolved requirements.
 * Stage B: Validate LLM-supplied questions, run a focused LLM recovery pass for any
 *          unresolved items missing questions, and apply evidence-grounded templates
 *          if any item still lacks a valid question.
 */
export async function generateValidatedClarifications(params: {
  requirements: ValidatedRequirement[];
  adapter: AIReasoningProvider;
  previousClarifications?: PreviousClarificationSnapshot[];
  signal?: AbortSignal;
}): Promise<ClarificationStageResult> {
  const { requirements, adapter, previousClarifications = [], signal } = params;

  // Stage A: Identify actionable unresolved items
  const unresolved = requirements.filter((r) => r.status !== "confirmed");
  if (unresolved.length === 0) {
    return {
      clarifications: [],
      countBeforeValidation: 0,
      countAfterValidation: 0,
      recoveryAttempts: 0,
    };
  }

  const countBeforeValidation = unresolved.filter((r) =>
    isUsableQuestion(r.clarification_question)
  ).length;

  const questionByReqCode = new Map<
    string,
    { question: string; reason: string; priority: ValidatedRequirement["priority"] }
  >();
  const seenQuestions = new Set<string>();

  for (const req of unresolved) {
    if (isUsableQuestion(req.clarification_question)) {
      const qNorm = normText(req.clarification_question);
      if (!seenQuestions.has(qNorm)) {
        seenQuestions.add(qNorm);
        questionByReqCode.set(req.req_code, {
          question: req.clarification_question.trim(),
          reason: buildClarificationReason(req),
          priority: req.priority,
        });
      }
    }
  }

  // Stage B (LLM focused recovery): if any unresolved items lack valid questions
  const missingQuestionItems: FocusedClarificationInputItem[] = unresolved
    .filter((r) => !questionByReqCode.has(r.req_code))
    .map((r) => ({
      req_code: r.req_code,
      title: r.title,
      status: r.status,
      priority: r.priority,
      ambiguity: r.ambiguity,
      quotes: r.evidence.map((e) => e.exact_quote),
    }));

  let recoveryAttempts = 0;
  if (
    missingQuestionItems.length > 0 &&
    typeof adapter.generate_clarification_questions_focused === "function"
  ) {
    recoveryAttempts = 1;
    try {
      const recovered = await adapter.generate_clarification_questions_focused(
        missingQuestionItems,
        { signal }
      );
      for (const item of recovered) {
        if (!isUsableQuestion(item.question)) continue;
        const qNorm = normText(item.question);
        if (seenQuestions.has(qNorm)) continue;
        const target = unresolved.find((r) => r.req_code === item.req_code);
        if (!target || questionByReqCode.has(target.req_code)) continue;
        seenQuestions.add(qNorm);
        questionByReqCode.set(target.req_code, {
          question: item.question.trim(),
          reason: item.reason || buildClarificationReason(target),
          priority:
            item.priority === "high" ||
            item.priority === "medium" ||
            item.priority === "low"
              ? item.priority
              : target.priority,
        });
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through to deterministic evidence-grounded template recovery
    }
  }

function isDuplicateQuestion(candidate: string, seen: Set<string>): boolean {
  const n = normText(candidate);
  if (seen.has(n)) return true;
  for (const existing of seen) {
    if (semanticSimilarity(n, existing) >= 0.7) return true;
  }
  return false;
}

  // Deterministic evidence-grounded fallback for any remaining unresolved items
  for (const req of unresolved) {
    if (!questionByReqCode.has(req.req_code)) {
      const fallbackQ = buildDeterministicFallbackQuestion(req);
      const qNorm = normText(fallbackQ);
      if (!isDuplicateQuestion(qNorm, seenQuestions)) {
        seenQuestions.add(qNorm);
        questionByReqCode.set(req.req_code, {
          question: fallbackQ,
          reason: buildClarificationReason(req),
          priority: req.priority,
        });
      }
    }
  }

  const prevResolvedByTitle = new Map<string, PreviousClarificationSnapshot>();
  for (const prev of previousClarifications) {
    if (
      prev.status === "resolved" &&
      typeof prev.client_reply === "string" &&
      prev.client_reply.trim().length > 0
    ) {
      prevResolvedByTitle.set(normText(prev.title), prev);
    }
  }

  const records: GeneratedClarificationRecord[] = [];
  for (const req of unresolved) {
    const entry = questionByReqCode.get(req.req_code);
    if (!entry) continue;
    const prevResolved = prevResolvedByTitle.get(normText(req.title));
    records.push({
      req_code: req.req_code,
      title: req.title,
      req_status: req.status,
      priority: entry.priority,
      question: entry.question,
      reason: entry.reason,
      source_quote: req.evidence[0]?.exact_quote ?? null,
      status: prevResolved ? "resolved" : "open",
      client_reply: prevResolved?.client_reply ?? null,
    });
  }

  return {
    clarifications: records,
    countBeforeValidation,
    countAfterValidation: records.length,
    recoveryAttempts,
  };
}
