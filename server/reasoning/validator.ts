import type {
  AnalysisContextInput,
  AssignedResponsibility,
  EvidenceRef,
  RawAnalysisPayload,
  RawRequirementItem,
  RequirementPriority,
  RequirementStatus,
  SourceAuthorityLevel,
  VagueTermItem,
} from "./types.js";

const VALID_STATUSES = new Set<RequirementStatus>([
  "confirmed",
  "unclear",
  "missing",
  "conflicting",
]);
const VALID_PRIORITIES = new Set<RequirementPriority>(["high", "medium", "low"]);

export const VAGUE_TERMS_LEXICON: Array<{
  phrase: string;
  why_vague: string;
  missing_decision: string;
  suggested_clarification: string;
}> = [
  {
    phrase: "modern",
    why_vague: "Subjective visual term with no concrete layout or style criteria.",
    missing_decision: "Brand aesthetic, colour direction, and reference examples.",
    suggested_clarification:
      "Please share 2–3 reference websites that reflect the visual style you have in mind.",
  },
  {
    phrase: "quickly",
    why_vague: "Relative urgency term without a calendar deadline.",
    missing_decision: "Exact target launch date or delivery window.",
    suggested_clarification: "What exact target date do you need this delivered by?",
  },
  {
    phrase: "before the festival",
    why_vague: "Does not specify which festival or exact go-live date.",
    missing_decision: "Festival name and hard launch date.",
    suggested_clarification:
      "Which specific festival are you targeting, and what is the exact go-live date?",
  },
  {
    phrase: "sorted later",
    why_vague: "Defers content ownership and delivery schedule.",
    missing_decision: "Who provides copy/assets and by when.",
    suggested_clarification:
      "Who will provide the final text and images, and by what date?",
  },
  {
    phrase: "simple",
    why_vague: "Does not define which features are included or excluded.",
    missing_decision: "Exact feature boundaries.",
    suggested_clarification: "Which core actions must be included in v1?",
  },
  {
    phrase: "user-friendly",
    why_vague: "General usability goal without measurable criteria.",
    missing_decision: "Target user workflows and accessibility expectations.",
    suggested_clarification: "Who are the primary users and what flows matter most?",
  },
  {
    phrase: "fast",
    why_vague: "No concrete performance or timeline metric.",
    missing_decision: "Load-time target or project delivery date.",
    suggested_clarification: "Are there specific performance or deadline targets?",
  },
  {
    phrase: "secure",
    why_vague: "Does not specify authentication, compliance, or data rules.",
    missing_decision: "Auth method and security requirements.",
    suggested_clarification: "What login and data-protection rules are required?",
  },
  {
    phrase: "professional",
    why_vague: "Subjective brand tone expectation.",
    missing_decision: "Visual tone and reference examples.",
    suggested_clarification: "Can you share examples of the tone you prefer?",
  },
  {
    phrase: "responsive",
    why_vague: "Does not specify mobile/tablet breakpoints or priorities.",
    missing_decision: "Primary target devices.",
    suggested_clarification: "Should mobile or desktop experience be prioritized?",
  },
  {
    phrase: "asap",
    why_vague: "No concrete delivery date.",
    missing_decision: "Exact launch deadline.",
    suggested_clarification: "What is the earliest required calendar date?",
  },
  {
    phrase: "soon",
    why_vague: "Open-ended timeframe.",
    missing_decision: "Exact milestone dates.",
    suggested_clarification: "When would you like to launch?",
  },
  {
    phrase: "affordable",
    why_vague: "Budget range is unstated.",
    missing_decision: "Target budget range.",
    suggested_clarification: "What budget range are you planning for this project?",
  },
  {
    phrase: "high quality",
    why_vague: "Subjective quality expectation without acceptance criteria.",
    missing_decision: "Concrete acceptance criteria.",
    suggested_clarification: "How will you evaluate that the deliverable is ready?",
  },
  {
    phrase: "easy to use",
    why_vague: "Does not specify onboarding or workflow expectations.",
    missing_decision: "User flow expectations.",
    suggested_clarification: "Which tasks should users complete with minimal steps?",
  },
];

function norm(s: unknown): string {
  return (typeof s === "string" ? s : "").toLowerCase().replace(/\s+/g, " ").trim();
}

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "for", "of", "to", "in", "on", "with", "by",
  "is", "are", "be", "will", "should", "must", "can", "could", "as", "at",
  "from", "into", "this", "that", "their", "clarify", "confirm", "define",
  "specify", "missing", "unclear", "conflict", "conflicting", "requirement",
  "details", "decision", "selection",
]);

function semanticTokens(text: string): Set<string> {
  const words = norm(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .map((w) => w.replace(/(ings|ing|ies|es|s)$/, ""));
  return new Set(words.filter(Boolean));
}

function numericTokens(text: string): string[] {
  return (norm(text).match(/\b\d+\b/g) ?? []).sort();
}

export function semanticSimilarity(a: string, b: string): number {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = semanticTokens(na);
  const tb = semanticTokens(nb);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) {
    if (tb.has(t)) inter += 1;
  }
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

function hasIncompatibleNumbers(a: string, b: string): boolean {
  const na = numericTokens(a);
  const nb = numericTokens(b);
  if (na.length === 0 || nb.length === 0) return false;
  return na.join(",") !== nb.join(",");
}

function isPurelySubjectiveRequirement(title: string, description: string): boolean {
  const combined = norm(`${title} ${description}`);
  const hasConcreteDeliverable = /\b(\d+|page|pages|dashboard|payment|gateway|login|auth|register|registration|booking|shipment|gps|tracking|report|lab|laboratory|workflow|export|csv|pdf|api|database|integration|role|permission|audit|sms|email|notification|offline|sync)\b/i.test(
    combined
  );
  if (hasConcreteDeliverable) return false;
  return VAGUE_TERMS_LEXICON.some((lex) => norm(title).includes(lex.phrase));
}

function normalizeResponsibility(
  raw: RawRequirementItem["assigned_responsibility"],
  title: string,
  description: string,
  evidence: EvidenceRef[]
): AssignedResponsibility {
  if (
    raw === "client" ||
    raw === "freelancer" ||
    raw === "shared" ||
    raw === "third_party" ||
    raw === "unassigned"
  ) {
    return raw;
  }
  const text = norm(`${title} ${description} ${evidence.map((e) => e.exact_quote).join(" ")}`);
  if (/\b(client will provide|client provides|client supplies|client responsibility|supplied by client|client to share)\b/.test(text)) {
    return "client";
  }
  if (/\b(third[- ]party|external vendor|payment gateway provider|sms provider|erp vendor)\b/.test(text)) {
    return "third_party";
  }
  if (/\b(undecided|not yet assigned|unassigned|who will provide|ownership)\b/.test(text)) {
    return "unassigned";
  }
  if (/\b(build|develop|implement|integrate|create|design|support|display|enable)\b/.test(text)) {
    return "freelancer";
  }
  return "shared";
}

function normalizeSourceAuthority(
  raw: RawRequirementItem["source_authority"],
  evidence: EvidenceRef[]
): SourceAuthorityLevel {
  if (
    raw === "client_approved" ||
    raw === "client_stated" ||
    raw === "proposal_draft" ||
    raw === "internal_note" ||
    raw === "unknown"
  ) {
    return raw;
  }
  const quotes = norm(evidence.map((e) => e.exact_quote).join(" "));
  if (/\b(draft for discussion|not approved|unapproved|proposed|proposal only)\b/.test(quotes)) {
    return "proposal_draft";
  }
  if (evidence.length > 0) return "client_stated";
  return "unknown";
}

export interface ValidatedRequirement extends RawRequirementItem {
  req_code: string;
  validation_warnings: string[];
}

export interface ValidatedAnalysisOutput {
  summary: string;
  requirements: ValidatedRequirement[];
  vague_terms: VagueTermItem[];
  missing_information: RawAnalysisPayload["missing_information"];
  conflicts: RawAnalysisPayload["conflicts"];
  open_decisions: RawAnalysisPayload["open_decisions"];
  analysis_warnings: string[];
}

export function validateAndGuardAnalysis(
  raw: RawAnalysisPayload,
  input: AnalysisContextInput
): ValidatedAnalysisOutput {
  const analysisWarnings: string[] = [...(raw.analysis_warnings ?? [])];

  const evidenceMap = new Map(
    input.evidenceUnits.map((e) => [e.id, e] as const)
  );
  const combinedSourceNorm = norm(
    [
      ...input.sources.map((s) => s.raw_text || ""),
      ...input.evidenceUnits.map((e) => e.exact_quote),
    ].join("\n")
  );

  const seenTitles = new Set<string>();
  const validatedReqs: ValidatedRequirement[] = [];

  const rawReqs = Array.isArray(raw.requirements) ? raw.requirements : [];

  for (let i = 0; i < rawReqs.length; i++) {
    const r = rawReqs[i];
    if (!r || typeof r.title !== "string" || !r.title.trim()) {
      analysisWarnings.push(`Skipped malformed requirement at index ${i}.`);
      continue;
    }

    const titleKey = norm(r.title);
    const existingReq = validatedReqs.find((x) => {
      if (norm(x.title) === titleKey) return true;
      if (x.status !== r.status) return false;
      if (hasIncompatibleNumbers(x.title, r.title)) return false;
      return semanticSimilarity(x.title, r.title) >= 0.72;
    });
    if ((seenTitles.has(titleKey) || existingReq) && existingReq) {
      // Consolidate multi-source evidence onto the existing requirement
      if (Array.isArray(r.evidence)) {
        for (const ev of r.evidence) {
          if (!ev?.exact_quote?.trim()) continue;
          const qn = norm(ev.exact_quote);
          const matchedUnit =
            (ev.evidence_id ? evidenceMap.get(ev.evidence_id) : undefined) ||
            input.evidenceUnits.find(
              (u) => norm(u.exact_quote).includes(qn) || qn.includes(norm(u.exact_quote))
            );
          if (
            matchedUnit &&
            !existingReq.evidence.some((e) => e.evidence_id === matchedUnit.id)
          ) {
            existingReq.evidence.push({
              evidence_id: matchedUnit.id,
              source_id: matchedUnit.source_id,
              exact_quote: ev.exact_quote.trim(),
              location: matchedUnit.location_metadata,
            });
          }
        }
      }
      analysisWarnings.push(`Consolidated repeated requirement "${r.title}".`);
      continue;
    }
    seenTitles.add(titleKey);

    const warnings: string[] = [];
    let status: RequirementStatus = VALID_STATUSES.has(r.status)
      ? r.status
      : "unclear";
    if (!VALID_STATUSES.has(r.status)) {
      warnings.push(`Invalid status "${String(r.status)}" coerced to unclear.`);
    }

    const priority: RequirementPriority = VALID_PRIORITIES.has(r.priority)
      ? r.priority
      : "medium";

    let verifiedEvidence: EvidenceRef[] = [];

    if (status === "missing") {
      // Missing items must never carry fabricated quotations
      if (Array.isArray(r.evidence) && r.evidence.length > 0) {
        warnings.push("Stripped evidence quotation from missing requirement.");
      }
      verifiedEvidence = [];
    } else if (Array.isArray(r.evidence)) {
      for (const ev of r.evidence) {
        if (!ev || typeof ev.exact_quote !== "string" || !ev.exact_quote.trim()) {
          continue;
        }
        const quoteNorm = norm(ev.exact_quote);
        const storedEv = ev.evidence_id ? evidenceMap.get(ev.evidence_id) : undefined;
        const quoteExistsInSource = combinedSourceNorm.includes(quoteNorm);

        if (storedEv && quoteExistsInSource) {
          verifiedEvidence.push({
            evidence_id: storedEv.id,
            source_id: storedEv.source_id,
            exact_quote: ev.exact_quote.trim(),
            location: storedEv.location_metadata,
          });
        } else if (quoteExistsInSource) {
          // Match to best evidence unit if LLM omitted/mis-typed evidence_id
          const matchedUnit = input.evidenceUnits.find(
            (u) =>
              norm(u.exact_quote).includes(quoteNorm) ||
              quoteNorm.includes(norm(u.exact_quote))
          );
          if (matchedUnit) {
            verifiedEvidence.push({
              evidence_id: matchedUnit.id,
              source_id: matchedUnit.source_id,
              exact_quote: ev.exact_quote.trim(),
              location: matchedUnit.location_metadata,
            });
          } else {
            warnings.push(
              `Evidence ID "${ev.evidence_id}" not found for quote "${ev.exact_quote}".`
            );
          }
        } else {
          warnings.push(
            `Rejected unverified quotation not found in sources: "${ev.exact_quote}".`
          );
        }
      }
    }

    const assignedResponsibility = normalizeResponsibility(
      r.assigned_responsibility,
      r.title,
      r.description || "",
      verifiedEvidence
    );
    const sourceAuthority = normalizeSourceAuthority(
      r.source_authority,
      verifiedEvidence
    );

    // Hallucination guard: Confirmed requires at least one verified quotation
    if (status === "confirmed" && verifiedEvidence.length === 0) {
      status = "unclear";
      warnings.push(
        "No verified source quotation matched; downgraded from confirmed to unclear."
      );
    }

    // Draft-proposal guard: unapproved proposal drafts cannot become confirmed client scope
    if (status === "confirmed" && sourceAuthority === "proposal_draft") {
      status = "unclear";
      warnings.push(
        "Source is an unapproved draft/proposal; downgraded from confirmed to unclear until client confirms."
      );
    }

    // Vague-phrase guard: only downgrade if the requirement itself is purely subjective
    // (never downgrade concrete deliverables like "5 Website Pages" or "Online Payments").
    if (
      status === "confirmed" &&
      verifiedEvidence.length > 0 &&
      isPurelySubjectiveRequirement(r.title, r.description || "")
    ) {
      const matchedLex = VAGUE_TERMS_LEXICON.find((lex) =>
        verifiedEvidence.some((ev) => norm(ev.exact_quote).includes(lex.phrase))
      );
      if (matchedLex) {
        status = "unclear";
        warnings.push(
          `Requirement is purely subjective ("${matchedLex.phrase}"); downgraded from confirmed to unclear.`
        );
      }
    }

    validatedReqs.push({
      req_code: `REQ-${String(validatedReqs.length + 1).padStart(2, "0")}`,
      requirement_id: r.requirement_id,
      title: r.title.trim(),
      description:
        typeof r.description === "string" && r.description.trim()
          ? r.description.trim()
          : r.title.trim(),
      category:
        typeof r.category === "string" && r.category.trim()
          ? r.category.trim()
          : "General",
      status,
      priority,
      assigned_responsibility: assignedResponsibility,
      source_authority: sourceAuthority,
      resolution_status: status === "confirmed" ? "resolved" : "open",
      evidence: verifiedEvidence,
      ambiguity:
        typeof r.ambiguity === "string" && r.ambiguity.trim()
          ? r.ambiguity.trim()
          : null,
      conflicts: Array.isArray(r.conflicts) ? r.conflicts : [],
      clarification_needed:
        status !== "confirmed" ? true : Boolean(r.clarification_needed),
      clarification_question:
        typeof r.clarification_question === "string" &&
        r.clarification_question.trim()
          ? r.clarification_question.trim()
          : status !== "confirmed"
            ? `Please clarify "${r.title.trim()}" before finalizing scope.`
            : null,
      rationale: r.rationale ?? null,
      validation_warnings: warnings,
    });
  }

  // Deterministic extensible vague-term scan across stored evidenceUnits
  const vagueTerms: VagueTermItem[] = Array.isArray(raw.vague_terms)
    ? raw.vague_terms.filter(
        (v): v is VagueTermItem =>
          Boolean(v) && typeof v.phrase === "string" && v.phrase.trim().length > 0
      )
    : [];
  const seenVague = new Set(vagueTerms.map((v) => norm(v.phrase)));

  for (const lex of VAGUE_TERMS_LEXICON) {
    if (seenVague.has(lex.phrase)) continue;
    const matchEv = input.evidenceUnits.find((ev) =>
      norm(ev.exact_quote).includes(lex.phrase)
    );
    if (matchEv) {
      seenVague.add(lex.phrase);
      vagueTerms.push({
        phrase: lex.phrase,
        source_id: matchEv.source_id,
        evidence_id: matchEv.id,
        why_vague: lex.why_vague,
        missing_decision: lex.missing_decision,
        suggested_clarification: lex.suggested_clarification,
      });
    }
  }

  const rawMissingInfo = Array.isArray(raw.missing_information)
    ? raw.missing_information
    : [];
  const missingInfo: RawAnalysisPayload["missing_information"] = [];
  for (const m of rawMissingInfo) {
    if (!m || typeof m.field !== "string" || !m.field.trim()) continue;
    const dup = missingInfo.some(
      (existing) =>
        norm(existing.field) === norm(m.field) ||
        semanticSimilarity(existing.field, m.field) >= 0.65
    );
    if (!dup) missingInfo.push(m);
  }

  const rawConflicts = Array.isArray(raw.conflicts) ? raw.conflicts : [];
  const conflicts: RawAnalysisPayload["conflicts"] = [];
  for (const c of rawConflicts) {
    if (!c || typeof c.title !== "string" || !c.title.trim()) continue;
    const cEvIds = new Set(
      (Array.isArray(c.statements) ? c.statements : [])
        .map((s) => s?.evidence_id)
        .filter(Boolean)
    );
    const existing = conflicts.find((ex) => {
      if (norm(ex.title) === norm(c.title)) return true;
      if (semanticSimilarity(ex.title, c.title) >= 0.6) return true;
      const exEvIds = new Set(
        (Array.isArray(ex.statements) ? ex.statements : [])
          .map((s) => s?.evidence_id)
          .filter(Boolean)
      );
      if (cEvIds.size > 0 && exEvIds.size > 0) {
        let overlap = 0;
        for (const id of cEvIds) if (exEvIds.has(id)) overlap += 1;
        if (overlap >= Math.min(cEvIds.size, exEvIds.size)) return true;
      }
      return false;
    });
    if (!existing) {
      conflicts.push(c);
    } else if (Array.isArray(c.statements)) {
      for (const st of c.statements) {
        if (
          st?.statement &&
          !existing.statements.some((e) => norm(e.statement) === norm(st.statement))
        ) {
          existing.statements.push(st);
        }
      }
    }
  }

  // Ensure detected conflicts & missing_information also appear as actionable requirements/clarifications
  for (const c of conflicts) {
    if (!c || typeof c.title !== "string" || !c.title.trim()) continue;
    const exists = validatedReqs.some(
      (r) =>
        r.status === "conflicting" &&
        (norm(r.title).includes(norm(c.title)) ||
          norm(c.title).includes(norm(r.title)) ||
          semanticSimilarity(r.title, c.title) >= 0.6)
    );
    if (!exists && !seenTitles.has(norm(c.title))) {
      seenTitles.add(norm(c.title));
      validatedReqs.push({
        req_code: `REQ-${String(validatedReqs.length + 1).padStart(2, "0")}`,
        title: c.title.trim(),
        description: c.explanation || c.title.trim(),
        category: "Scope Conflict",
        status: "conflicting",
        priority: "high",
        evidence: (Array.isArray(c.statements) ? c.statements : [])
          .filter(
            (s) =>
              Boolean(s) &&
              typeof s.statement === "string" &&
              s.statement.trim().length > 0 &&
              combinedSourceNorm.includes(norm(s.statement))
          )
          .map((s) => ({
            evidence_id: s.evidence_id || input.evidenceUnits[0]?.id || "",
            source_id: s.source_id || input.sources[0]?.id || "",
            exact_quote: s.statement,
            location: {},
          })),
        ambiguity: c.explanation || null,
        conflicts: Array.isArray(c.statements) ? c.statements : [],
        clarification_needed: true,
        clarification_question:
          c.suggested_resolution ||
          `Please resolve the conflict around "${c.title.trim()}".`,
        rationale: c.explanation || null,
        validation_warnings: [],
      });
    }
  }

  for (const m of missingInfo) {
    if (!m || typeof m.field !== "string" || !m.field.trim()) continue;
    const exists = validatedReqs.some(
      (r) =>
        r.status === "missing" &&
        (norm(r.title).includes(norm(m.field)) ||
          norm(m.field).includes(norm(r.title)) ||
          semanticSimilarity(r.title, m.field) >= 0.6)
    );
    if (!exists && !seenTitles.has(norm(m.field))) {
      seenTitles.add(norm(m.field));
      validatedReqs.push({
        req_code: `REQ-${String(validatedReqs.length + 1).padStart(2, "0")}`,
        title: m.field.trim(),
        description: m.why_it_matters || `Missing decision: ${m.field.trim()}`,
        category: m.category || "Missing Information",
        status: "missing",
        priority: "medium",
        evidence: [],
        ambiguity: m.impact_if_unresolved || null,
        conflicts: [],
        clarification_needed: true,
        clarification_question:
          m.suggested_clarification ||
          `Please confirm details for "${m.field.trim()}".`,
        rationale: m.why_it_matters || null,
        validation_warnings: [],
      });
    }
  }

  if (
    validatedReqs.length > 0 &&
    validatedReqs.every((r) => r.status === "confirmed") &&
    vagueTerms.length > 0
  ) {
    const firstVague = vagueTerms[0];
    validatedReqs.push({
      req_code: `REQ-${String(validatedReqs.length + 1).padStart(2, "0")}`,
      title: `Clarify "${firstVague.phrase}"`,
      description: firstVague.why_vague,
      category: "Ambiguity",
      status: "unclear",
      priority: "medium",
      evidence: firstVague.evidence_id
        ? [
            {
              evidence_id: firstVague.evidence_id,
              source_id: firstVague.source_id,
              exact_quote: firstVague.phrase,
              location: {},
            },
          ]
        : [],
      ambiguity: firstVague.missing_decision,
      conflicts: [],
      clarification_needed: true,
      clarification_question: firstVague.suggested_clarification,
      rationale: firstVague.why_vague,
      validation_warnings: [],
    });
  }

  return {
    summary:
      typeof raw.summary === "string" && raw.summary.trim()
        ? raw.summary.trim()
        : "Requirement analysis completed from project sources.",
    requirements: validatedReqs,
    vague_terms: vagueTerms,
    missing_information: missingInfo,
    conflicts,
    open_decisions: Array.isArray(raw.open_decisions) ? raw.open_decisions : [],
    analysis_warnings: analysisWarnings,
  };
}

export function mergeValidatedAnalyses(
  batches: ValidatedAnalysisOutput[]
): ValidatedAnalysisOutput {
  if (batches.length === 1) return batches[0];

  const reqByTitle = new Map<string, ValidatedRequirement>();
  const vagueMap = new Map<string, VagueTermItem>();
  const missingMap = new Map<string, ValidatedAnalysisOutput["missing_information"][number]>();
  const conflictMap = new Map<string, ValidatedAnalysisOutput["conflicts"][number]>();
  const openMap = new Map<string, ValidatedAnalysisOutput["open_decisions"][number]>();
  const warnings = new Set<string>();
  const summaries: string[] = [];

  for (const b of batches) {
    if (
      b.summary &&
      b.summary !== "Requirement analysis completed from project sources."
    ) {
      summaries.push(b.summary);
    }
    for (const w of b.analysis_warnings) warnings.add(w);
    for (const v of b.vague_terms) {
      const k = norm(v.phrase);
      if (!vagueMap.has(k)) vagueMap.set(k, v);
    }
    for (const m of b.missing_information) {
      const k = norm(m.field);
      if (!missingMap.has(k)) missingMap.set(k, m);
    }
    for (const c of b.conflicts) {
      const k = norm(c.title);
      if (!conflictMap.has(k)) conflictMap.set(k, c);
    }
    for (const o of b.open_decisions) {
      const k = norm(o.topic);
      if (!openMap.has(k)) openMap.set(k, o);
    }
    for (const r of b.requirements) {
      const k = norm(r.title);
      const existing = reqByTitle.get(k);
      if (!existing) {
        reqByTitle.set(k, {
          ...r,
          evidence: [...r.evidence],
          conflicts: [...r.conflicts],
          validation_warnings: [...r.validation_warnings],
        });
      } else {
        for (const ev of r.evidence) {
          if (
            !existing.evidence.some(
              (e) =>
                e.evidence_id === ev.evidence_id &&
                norm(e.exact_quote) === norm(ev.exact_quote)
            )
          ) {
            existing.evidence.push(ev);
          }
        }
        if (r.status === "conflicting" && existing.status !== "conflicting") {
          existing.status = "conflicting";
          existing.clarification_needed = true;
        }
      }
    }
  }

  const mergedReqs = Array.from(reqByTitle.values()).map((r, idx) => ({
    ...r,
    req_code: `REQ-${String(idx + 1).padStart(2, "0")}`,
  }));

  return {
    summary:
      summaries[0] || "Consolidated requirement analysis completed across project sources.",
    requirements: mergedReqs,
    vague_terms: Array.from(vagueMap.values()),
    missing_information: Array.from(missingMap.values()),
    conflicts: Array.from(conflictMap.values()),
    open_decisions: Array.from(openMap.values()),
    analysis_warnings: Array.from(warnings),
  };
}
