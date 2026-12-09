import type { AuthorizedProjectContext } from "./templateResolver.js";

export class NormalizationConflictError extends Error {
  readonly code = "DOCUMENT_GENERATION_INVALID_OUTPUT";
  constructor(message: string) {
    super(message);
    this.name = "NormalizationConflictError";
  }
}

const CANONICAL_UNRESOLVED_STATUSES = new Set([
  "unclear",
  "missing",
  "conflicting",
] as const);

function normalizeTableCell(cell: unknown, pathLabel: string): unknown {
  if (!cell || typeof cell !== "object" || Array.isArray(cell)) {
    return cell;
  }
  const obj = cell as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(obj, "")) {
    throw new NormalizationConflictError(
      `Unexpected empty property name in table cell at ${pathLabel}.`
    );
  }

  const hasValue = Object.prototype.hasOwnProperty.call(obj, "value") && obj.value !== undefined;
  const hasText = Object.prototype.hasOwnProperty.call(obj, "text") && obj.text !== undefined;

  if (hasValue && hasText) {
    if (String(obj.value) !== String(obj.text)) {
      throw new NormalizationConflictError(
        `Conflicting table cell properties 'text' and 'value' at ${pathLabel}.`
      );
    }
    const { text: _drop, ...rest } = obj;
    return rest;
  }

  if (!hasValue && hasText && typeof obj.text === "string") {
    const { text, ...rest } = obj;
    return {
      ...rest,
      value: text,
    };
  }

  return obj;
}

function normalizeUnresolvedItem(
  item: unknown,
  idx: number,
  ctx?: AuthorizedProjectContext
): unknown {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return item;
  }
  const obj = item as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(obj, "")) {
    throw new NormalizationConflictError(
      `Unexpected empty property name in unresolvedItems[${idx}].`
    );
  }

  const out: Record<string, unknown> = { ...obj };

  // Map unambiguous 'reason' -> 'explanation', preserving 'label' if present
  const hasExplanation =
    typeof out.explanation === "string" && out.explanation.trim().length > 0;
  const hasReason =
    typeof out.reason === "string" && out.reason.trim().length > 0;
  const label =
    typeof out.label === "string" && out.label.trim().length > 0
      ? out.label.trim()
      : null;

  if (!hasExplanation && hasReason) {
    const reasonText = (out.reason as string).trim();
    out.explanation =
      label && !reasonText.toLowerCase().includes(label.toLowerCase())
        ? `${label}: ${reasonText}`
        : reasonText;
  } else if (hasExplanation && label) {
    const expText = (out.explanation as string).trim();
    if (!expText.toLowerCase().includes(label.toLowerCase())) {
      out.explanation = `${label}: ${expText}`;
    }
  }
  delete out.reason;
  delete out.label;

  // Authoritative requirement status lookup when requirementId is present
  let authoritativeStatus: "unclear" | "missing" | "conflicting" | null = null;
  if (ctx && typeof out.requirementId === "string" && out.requirementId.trim()) {
    const reqId = out.requirementId.trim();
    if (ctx.unclearRequirements.some((r) => r.id === reqId)) {
      authoritativeStatus = "unclear";
    } else if (ctx.missingRequirements.some((r) => r.id === reqId)) {
      authoritativeStatus = "missing";
    } else if (ctx.conflictingRequirements.some((r) => r.id === reqId)) {
      authoritativeStatus = "conflicting";
    }
  }

  if (authoritativeStatus) {
    out.status = authoritativeStatus;
  } else if (typeof out.status === "string") {
    const normalizedStatus = out.status.trim().toLowerCase();
    if (
      CANONICAL_UNRESOLVED_STATUSES.has(
        normalizedStatus as "unclear" | "missing" | "conflicting"
      )
    ) {
      out.status = normalizedStatus;
    } else {
      throw new NormalizationConflictError(
        `Invalid unresolvedItems[${idx}].status '${out.status}'. Allowed: unclear, missing, conflicting.`
      );
    }
  }

  return out;
}

/**
 * Narrowly scoped normalizer for known, unambiguous structural aliases before strict Zod validation.
 * - Converts table cell `{ text }` -> `{ value }` only when `value` is absent and `text` is a string.
 * - Rejects conflicting `{ text, value }` or empty-string keys `""`.
 * - Normalizes unresolvedItem `reason`/`label` -> `explanation` and case/whitespace on canonical statuses.
 * - Preserves legitimate `text` on paragraphs, headings, and list items.
 */
export function normalizeGeneratedDocument(
  raw: unknown,
  ctx?: AuthorizedProjectContext
): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }

  const clone = structuredClone(raw) as Record<string, unknown>;

  if (Array.isArray(clone.sections)) {
    clone.sections = clone.sections.map((sec, sIdx) => {
      if (!sec || typeof sec !== "object" || Array.isArray(sec)) return sec;
      const secObj = sec as Record<string, unknown>;
      if (!Array.isArray(secObj.blocks)) return secObj;

      secObj.blocks = secObj.blocks.map((blk, bIdx) => {
        if (!blk || typeof blk !== "object" || Array.isArray(blk)) return blk;
        const blkObj = blk as Record<string, unknown>;
        if (blkObj.type !== "table" || !Array.isArray(blkObj.rows)) {
          return blkObj;
        }
        blkObj.rows = blkObj.rows.map((row, rIdx) => {
          if (!Array.isArray(row)) return row;
          return row.map((cell, cIdx) =>
            normalizeTableCell(
              cell,
              `sections[${sIdx}].blocks[${bIdx}].rows[${rIdx}][${cIdx}]`
            )
          );
        });
        return blkObj;
      });
      return secObj;
    });
  }

  if (Array.isArray(clone.unresolvedItems)) {
    clone.unresolvedItems = clone.unresolvedItems.map((item, idx) =>
      normalizeUnresolvedItem(item, idx, ctx)
    );
  }

  return clone;
}
