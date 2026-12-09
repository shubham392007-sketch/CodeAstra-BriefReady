import { z } from "zod";

export const ParagraphBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("paragraph"),
    text: z.string(),
  })
  .strict();

export const HeadingBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("heading"),
    level: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    text: z.string(),
  })
  .strict();

export const BulletListBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("bullet_list"),
    items: z.array(z.string()),
  })
  .strict();

export const NumberedListBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("numbered_list"),
    items: z.array(z.string()),
  })
  .strict();

export const RequirementReferenceBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("requirement_ref"),
    requirementRef: z.string().min(1),
  })
  .strict();

export const ClarificationReferenceBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("clarification_ref"),
    clarificationRef: z.string().min(1),
  })
  .strict();

export const EvidenceReferenceBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("evidence_ref"),
    evidenceRef: z.string().min(1),
  })
  .strict();

export const ChecklistReferenceBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("checklist_ref"),
    checklistRef: z.string().min(1),
  })
  .strict();

export const KeyValueBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("key_value"),
    entries: z.array(
      z
        .object({
          key: z.string(),
          value: z.string(),
        })
        .strict()
    ),
  })
  .strict();

export const StatisticBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("statistic"),
    items: z.array(
      z
        .object({
          label: z.string(),
          value: z.string(),
        })
        .strict()
    ),
  })
  .strict();

export const UnresolvedDecisionBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("unresolved_decision"),
    title: z.string(),
    reason: z.string(),
    requirementRef: z.string().optional(),
  })
  .strict();

export const TableBlockSchema = z
  .object({
    id: z.string().min(1),
    type: z.literal("table"),
    headers: z.array(z.string()),
    rows: z.array(z.array(z.string())),
  })
  .strict();

export const ContentBlockSchema = z.discriminatedUnion("type", [
  ParagraphBlockSchema,
  HeadingBlockSchema,
  BulletListBlockSchema,
  NumberedListBlockSchema,
  RequirementReferenceBlockSchema,
  ClarificationReferenceBlockSchema,
  EvidenceReferenceBlockSchema,
  ChecklistReferenceBlockSchema,
  KeyValueBlockSchema,
  StatisticBlockSchema,
  UnresolvedDecisionBlockSchema,
  TableBlockSchema,
]);

export type ContentBlock = z.infer<typeof ContentBlockSchema>;

export function formatCleanLocation(
  loc?: Record<string, unknown> | null
): string {
  if (!loc) return "";
  const parts: string[] = [];
  const page = loc.page_number ?? loc.page;
  const para = loc.paragraph_index ?? loc.paragraph;
  const lineStart = loc.line_start ?? loc.line;
  const lineEnd = loc.line_end;

  if (typeof page === "number" && Number.isFinite(page) && page > 0) {
    parts.push(`p.${Math.trunc(page)}`);
  }
  if (typeof para === "number" && Number.isFinite(para) && para > 0) {
    parts.push(`para ${Math.trunc(para)}`);
  }
  if (typeof lineStart === "number" && Number.isFinite(lineStart) && lineStart > 0) {
    if (
      typeof lineEnd === "number" &&
      Number.isFinite(lineEnd) &&
      lineEnd > lineStart
    ) {
      parts.push(`lines ${Math.trunc(lineStart)}–${Math.trunc(lineEnd)}`);
    } else {
      parts.push(`line ${Math.trunc(lineStart)}`);
    }
  }
  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

export function parseLegacyContentToBlocks(
  sectionId: string,
  content: string,
  options?: { validReqCodes?: Set<string> }
): ContentBlock[] {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const blocks: ContentBlock[] = [];
  const lines = normalized.split("\n");
  let idx = 0;
  let seq = 0;
  const nextId = (suffix: string) => `${sectionId}_b${++seq}_${suffix}`;
  const validReqCodes = options?.validReqCodes;

  while (idx < lines.length) {
    const line = lines[idx].trim();
    if (!line) {
      idx += 1;
      continue;
    }

    // Bullet list (resolving authoritative [REQ-XX] markers when validReqCodes is provided)
    if (/^[-*•]\s+/.test(line)) {
      let items: string[] = [];
      const flushBullets = () => {
        if (items.length > 0) {
          blocks.push({ id: nextId("ul"), type: "bullet_list", items });
          items = [];
        }
      };

      while (idx < lines.length && /^[-*•]\s+/.test(lines[idx].trim())) {
        const body = lines[idx].trim().replace(/^[-*•]\s+/, "");
        const reqMatch = validReqCodes
          ? /^\[(REQ-[A-Z0-9_-]+)\]/i.exec(body)
          : null;
        if (reqMatch && validReqCodes?.has(reqMatch[1].toUpperCase())) {
          flushBullets();
          blocks.push({
            id: nextId("req"),
            type: "requirement_ref",
            requirementRef: reqMatch[1].toUpperCase(),
          });
        } else {
          items.push(body);
        }
        idx += 1;
      }
      flushBullets();
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (idx < lines.length && /^\d+\.\s+/.test(lines[idx].trim())) {
        items.push(lines[idx].trim().replace(/^\d+\.\s+/, ""));
        idx += 1;
      }
      blocks.push({ id: nextId("ol"), type: "numbered_list", items });
      continue;
    }

    // Paragraph (collect contiguous non-list lines)
    const paraLines: string[] = [];
    while (
      idx < lines.length &&
      lines[idx].trim() !== "" &&
      !/^[-*•]\s+/.test(lines[idx].trim()) &&
      !/^\d+\.\s+/.test(lines[idx].trim())
    ) {
      paraLines.push(lines[idx].trim());
      idx += 1;
    }
    const text = paraLines.join("\n");
    if (text) {
      blocks.push({ id: nextId("p"), type: "paragraph", text });
    }
  }

  return blocks;
}
