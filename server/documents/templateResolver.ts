import crypto from "node:crypto";
import type {
  EvidenceMappingEntry,
  GeneratedBlockPayload,
  GeneratedDocumentPayload,
  ModelNarrativeOutput,
  SemanticSectionDefinition,
} from "./types.js";

export function createTableCell(
  value: string,
  type: "text" | "status" | "date" | "number" | "reference" = "text",
  evidenceIds: string[] = []
): {
  value: string;
  type: "text" | "status" | "date" | "number" | "reference";
  evidenceIds: string[];
} {
  return {
    value: value.trim() || "To be confirmed.",
    type,
    evidenceIds,
  };
}

export function buildDeterministicUnresolvedItems(
  ctx: AuthorizedProjectContext
): GeneratedDocumentPayload["unresolvedItems"] {
  const clarByReq = new Map<string, string>();
  for (const c of ctx.clarifications) {
    if (c.relatedRequirementId && !clarByReq.has(c.relatedRequirementId)) {
      clarByReq.set(c.relatedRequirementId, c.id);
    }
  }

  const items: GeneratedDocumentPayload["unresolvedItems"] = [];
  for (const r of ctx.unclearRequirements) {
    items.push({
      requirementId: r.id,
      status: "unclear",
      explanation: `${r.reqCode} (${r.title}): ${r.description || "Clarification required before confirmation."}`,
      ...(clarByReq.has(r.id) ? { clarificationId: clarByReq.get(r.id) } : {}),
      evidenceIds: r.evidenceIds.filter((id) => ctx.allowedEvidenceIds.has(id)),
    });
  }
  for (const r of ctx.missingRequirements) {
    items.push({
      requirementId: r.id,
      status: "missing",
      explanation: `${r.reqCode} (${r.title}): ${r.description || "Required information is missing — To be confirmed."}`,
      ...(clarByReq.has(r.id) ? { clarificationId: clarByReq.get(r.id) } : {}),
      evidenceIds: [],
    });
  }
  for (const r of ctx.conflictingRequirements) {
    items.push({
      requirementId: r.id,
      status: "conflicting",
      explanation: `${r.reqCode} (${r.title}): ${r.description || "Conflicting statements require client resolution."}`,
      ...(clarByReq.has(r.id) ? { clarificationId: clarByReq.get(r.id) } : {}),
      evidenceIds: r.evidenceIds.filter((id) => ctx.allowedEvidenceIds.has(id)),
    });
  }
  return items;
}

function buildDeterministicTableForSection(
  sectionDef: SemanticSectionDefinition,
  ctx: AuthorizedProjectContext,
  userFields?: Record<string, string>
): Extract<GeneratedBlockPayload, { type: "table" }> {
  const sid = sectionDef.sectionId.toLowerCase();

  if (sid.includes("timeline") || sid.includes("milestone") || sid.includes("schedule")) {
    const userTimeline = userFields?.["project.timeline"]?.trim();
    const rows = userTimeline
      ? [
          [
            createTableCell("Project Target Schedule", "text"),
            createTableCell(userTimeline, "date"),
            createTableCell("User-supplied", "status"),
          ],
        ]
      : [
          [
            createTableCell("Kickoff & Discovery", "text"),
            createTableCell("To be confirmed.", "date"),
            createTableCell("Pending", "status"),
          ],
          [
            createTableCell("Final Delivery & Sign-off", "text"),
            createTableCell("To be confirmed.", "date"),
            createTableCell("Pending", "status"),
          ],
        ];
    return {
      type: "table",
      headers: ["Milestone", "Target Date", "Status"],
      rows,
    };
  }

  if (sid.includes("responsibilit") || sid.includes("role") || sid.includes("stakeholder")) {
    return {
      type: "table",
      headers: ["Party", "Responsibility", "Confirmation"],
      rows: [
        [
          createTableCell(ctx.project.clientName || "Client", "text"),
          createTableCell("Approve scope, clarify open items, and provide domain assets.", "text"),
          createTableCell("To be confirmed.", "status"),
        ],
        [
          createTableCell("Delivery Team", "text"),
          createTableCell("Deliver verified requirements and maintain evidence traceability.", "text"),
          createTableCell("Confirmed", "status"),
        ],
      ],
    };
  }

  if (sid.includes("commercial") || sid.includes("budget") || sid.includes("pricing")) {
    return {
      type: "table",
      headers: ["Item", "Terms / Amount", "Status"],
      rows: [
        [
          createTableCell("Project Budget & Payment Schedule", "text"),
          createTableCell("To be confirmed.", "text"),
          createTableCell("Unconfirmed", "status"),
        ],
      ],
    };
  }

  // Default / deliverables / requirements / traceability / acceptance table
  const reqRows =
    ctx.confirmedRequirements.length > 0
      ? ctx.confirmedRequirements.map((r) => [
          createTableCell(r.reqCode, "reference", r.evidenceIds),
          createTableCell(`${r.title}: ${r.description}`, "text", r.evidenceIds),
          createTableCell("Confirmed", "status", r.evidenceIds),
        ])
      : [
          [
            createTableCell("TBD", "reference"),
            createTableCell("Confirmed deliverables — To be confirmed.", "text"),
            createTableCell("Unconfirmed", "status"),
          ],
        ];

  return {
    type: "table",
    headers: ["ID", "Deliverable / Requirement", "Status"],
    rows: reqRows,
  };
}

export function assembleCanonicalDocumentFromNarrative(
  narrative: ModelNarrativeOutput,
  sectionDefs: SemanticSectionDefinition[],
  ctx: AuthorizedProjectContext,
  userFields?: Record<string, string>
): GeneratedDocumentPayload {
  const bySectionId = new Map(
    narrative.sections.map((s) => [s.sectionId, s.paragraphs] as const)
  );

  const sections: GeneratedDocumentPayload["sections"] = sectionDefs.map((def) => {
    const blocks: GeneratedBlockPayload[] = [];
    const modelParas = bySectionId.get(def.sectionId) ?? [];

    for (const p of modelParas) {
      blocks.push({
        type: "paragraph",
        text: p.text,
        evidenceIds: p.evidenceIds.filter((id) => ctx.allowedEvidenceIds.has(id)),
        decisionIds: p.decisionIds.filter((id) => ctx.allowedDecisionIds.has(id)),
      });
    }

    if (def.defaultBlockType === "table") {
      blocks.push(buildDeterministicTableForSection(def, ctx, userFields));
    } else if (def.defaultBlockType === "checklist" && blocks.length === 0) {
      const items =
        ctx.confirmedRequirements.length > 0
          ? ctx.confirmedRequirements.map((r) => ({
              text: `${r.reqCode}: ${r.title}`,
              evidenceIds: r.evidenceIds.filter((id) => ctx.allowedEvidenceIds.has(id)),
              decisionIds: [],
              verified: false,
            }))
          : [
              {
                text: "Confirm project acceptance criteria — To be confirmed.",
                evidenceIds: [],
                decisionIds: [],
                verified: false,
              },
            ];
      blocks.push({ type: "checklist", items });
    } else if (def.defaultBlockType === "bullet_list" && blocks.length === 0) {
      const items =
        ctx.confirmedRequirements.length > 0
          ? ctx.confirmedRequirements.map((r) => ({
              text: `${r.reqCode} — ${r.title}: ${r.description}`,
              evidenceIds: r.evidenceIds.filter((id) => ctx.allowedEvidenceIds.has(id)),
              decisionIds: [],
            }))
          : [{ text: "To be confirmed.", evidenceIds: [], decisionIds: [] }];
      blocks.push({ type: "bullet_list", items });
    }

    if (blocks.length === 0) {
      blocks.push({
        type: "paragraph",
        text: "To be confirmed.",
        evidenceIds: [],
        decisionIds: [],
      });
    }

    return {
      sectionId: def.sectionId,
      blocks,
    };
  });

  return {
    schemaVersion: "1.0",
    title: narrative.title?.trim() || `${ctx.project.name} — Document`,
    sections,
    unresolvedItems: buildDeterministicUnresolvedItems(ctx),
    proposedItems: (narrative.proposedItems ?? []).map((p) => ({
      text: p.text,
      rationale: p.rationale,
      relatedRequirementIds: p.relatedRequirementIds,
    })),
  };
}

export interface AuthorizedProjectContext {
  project: {
    id: string;
    name: string;
    clientName: string | null;
    category: string;
    description: string;
    processingMode: "online" | "offline";
  };
  confirmedRequirements: Array<{
    id: string;
    reqCode: string;
    title: string;
    description: string;
    priority: string;
    evidenceIds: string[];
  }>;
  unclearRequirements: Array<{
    id: string;
    reqCode: string;
    title: string;
    description: string;
    evidenceIds: string[];
  }>;
  missingRequirements: Array<{
    id: string;
    reqCode: string;
    title: string;
    description: string;
  }>;
  conflictingRequirements: Array<{
    id: string;
    reqCode: string;
    title: string;
    description: string;
    evidenceIds: string[];
  }>;
  evidenceItems: Array<{
    id: string;
    sourceId: string;
    sourceName: string;
    excerpt: string;
  }>;
  clarifications: Array<{
    id: string;
    question: string;
    answer: string | null;
    status: string;
    relatedRequirementId: string | null;
  }>;
  decisions: Array<{
    id: string;
    summary: string;
    decidedAt: string;
  }>;
  allowedEvidenceIds: Set<string>;
  allowedDecisionIds: Set<string>;
}

const ALLOWLISTED_BINDINGS = new Set([
  "project.name",
  "project.description",
  "client.name",
  "project.objectives",
  "project.confirmed_scope",
  "project.deliverables",
  "project.requirements",
  "project.constraints",
  "project.timeline",
  "project.acceptance_criteria",
  "project.assumptions",
  "project.open_questions",
  "project.evidence",
  "document.creation_date",
]);

export function resolveBindingValue(
  bindingKey: string,
  ctx: AuthorizedProjectContext,
  userFields?: Record<string, string>
): string {
  if (userFields && typeof userFields[bindingKey] === "string" && userFields[bindingKey].trim()) {
    return userFields[bindingKey].trim();
  }
  if (!ALLOWLISTED_BINDINGS.has(bindingKey)) {
    return "To be confirmed.";
  }

  switch (bindingKey) {
    case "project.name":
      return ctx.project.name || "To be confirmed.";
    case "project.description":
      return ctx.project.description || "To be confirmed.";
    case "client.name":
      return ctx.project.clientName?.trim() || "To be confirmed.";
    case "document.creation_date":
      return new Date().toISOString().slice(0, 10);
    case "project.objectives":
    case "project.confirmed_scope":
    case "project.deliverables":
    case "project.requirements":
      return ctx.confirmedRequirements.length > 0
        ? ctx.confirmedRequirements.map((r) => `${r.reqCode}: ${r.title}`).join("; ")
        : "To be confirmed.";
    case "project.open_questions":
      return ctx.clarifications.filter((c) => !c.answer).length > 0
        ? ctx.clarifications
            .filter((c) => !c.answer)
            .map((c) => c.question)
            .join("; ")
        : ctx.unclearRequirements.length +
            ctx.missingRequirements.length +
            ctx.conflictingRequirements.length >
          0
        ? "Unresolved items listed in Open Decisions."
        : "None recorded.";
    case "project.timeline":
    case "project.acceptance_criteria":
    case "project.constraints":
    case "project.assumptions":
      return "To be confirmed.";
    case "project.evidence":
      return `${ctx.evidenceItems.length} verified source excerpt(s)`;
    default:
      return "To be confirmed.";
  }
}

export function resolveTemplateFieldsInTiptap(
  doc: Record<string, unknown>,
  ctx: AuthorizedProjectContext,
  userFields?: Record<string, string>
): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;

  const walk = (node: Record<string, unknown>) => {
    if (node.type === "dynamicField" && node.attrs && typeof node.attrs === "object") {
      const attrs = node.attrs as Record<string, unknown>;
      const key = String(attrs.bindingKey || "");
      attrs.resolvedValue = resolveBindingValue(key, ctx, userFields);
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        if (child && typeof child === "object") {
          walk(child as Record<string, unknown>);
        }
      }
    }
  };

  walk(clone);
  return clone;
}

function makeBlockId(prefix: string): string {
  return `blk_${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function makeTextNode(
  text: string,
  evidenceIds: string[] = [],
  decisionIds: string[] = []
): Record<string, unknown> {
  if (evidenceIds.length === 0 && decisionIds.length === 0) {
    return { type: "text", text };
  }
  return {
    type: "text",
    text,
    marks: [
      {
        type: "evidenceRef",
        attrs: {
          evidenceIds,
          decisionIds,
          status: "verified",
        },
      },
    ],
  };
}

export function generatedDocToTiptapJson(
  generated: GeneratedDocumentPayload,
  sectionDefs: SemanticSectionDefinition[],
  ctx: AuthorizedProjectContext
): {
  tiptapJson: Record<string, unknown>;
  evidenceMappings: EvidenceMappingEntry[];
} {
  const sectionTitleMap = new Map(
    sectionDefs.map((s) => [s.sectionId, s.title] as const)
  );
  const evidenceMappings: EvidenceMappingEntry[] = [];
  const content: Record<string, unknown>[] = [];

  content.push({
    type: "heading",
    attrs: { level: 1, blockId: makeBlockId("title"), sectionId: "document_header" },
    content: [{ type: "text", text: generated.title }],
  });

  content.push({
    type: "paragraph",
    attrs: { blockId: makeBlockId("meta"), sectionId: "document_header" },
    content: [
      { type: "text", marks: [{ type: "bold" }], text: "Project: " },
      { type: "text", text: `${ctx.project.name}   |   ` },
      { type: "text", marks: [{ type: "bold" }], text: "Client: " },
      { type: "text", text: `${ctx.project.clientName || "To be confirmed."}   |   ` },
      { type: "text", marks: [{ type: "bold" }], text: "Date: " },
      { type: "text", text: new Date().toISOString().slice(0, 10) },
    ],
  });

  content.push({ type: "horizontalRule" });

  const pushBlock = (sectionId: string, block: GeneratedBlockPayload) => {
    const blockId = makeBlockId(sectionId.slice(0, 8));
    if (block.type === "heading") {
      content.push({
        type: "heading",
        attrs: { level: block.level, blockId, sectionId },
        content: [{ type: "text", text: block.text }],
      });
      return;
    }

    if (block.type === "paragraph") {
      content.push({
        type: "paragraph",
        attrs: { blockId, sectionId },
        content: [makeTextNode(block.text, block.evidenceIds, block.decisionIds)],
      });
      if (block.evidenceIds.length > 0 || block.decisionIds.length > 0) {
        evidenceMappings.push({
          blockId,
          sectionId,
          evidenceIds: block.evidenceIds,
          decisionIds: block.decisionIds,
          status: "verified",
        });
      }
      return;
    }

    if (block.type === "bullet_list" || block.type === "ordered_list") {
      const listType = block.type === "bullet_list" ? "bulletList" : "orderedList";
      content.push({
        type: listType,
        attrs: { blockId, sectionId },
        content: block.items.map((item) => {
          const itemId = makeBlockId("li");
          if (item.evidenceIds.length > 0 || item.decisionIds.length > 0) {
            evidenceMappings.push({
              blockId: itemId,
              sectionId,
              evidenceIds: item.evidenceIds,
              decisionIds: item.decisionIds,
              status: "verified",
            });
          }
          return {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                attrs: { blockId: itemId, sectionId },
                content: [makeTextNode(item.text, item.evidenceIds, item.decisionIds)],
              },
            ],
          };
        }),
      });
      return;
    }

    if (block.type === "checklist") {
      content.push({
        type: "taskList",
        attrs: { blockId, sectionId },
        content: block.items.map((item) => ({
          type: "taskItem",
          attrs: { checked: Boolean(item.verified) },
          content: [
            {
              type: "paragraph",
              attrs: { blockId: makeBlockId("chk"), sectionId },
              content: [makeTextNode(item.text, item.evidenceIds, item.decisionIds)],
            },
          ],
        })),
      });
      return;
    }

    if (block.type === "table") {
      const headerRow = {
        type: "tableRow",
        content: block.headers.map((h) => ({
          type: "tableHeader",
          content: [{ type: "paragraph", content: [{ type: "text", text: h }] }],
        })),
      };
      const bodyRows = block.rows.map((row) => ({
        type: "tableRow",
        content: row.map((cell) => ({
          type: "tableCell",
          content: [
            {
              type: "paragraph",
              content: [makeTextNode(cell.value || "To be confirmed.", cell.evidenceIds, [])],
            },
          ],
        })),
      }));
      content.push({
        type: "table",
        attrs: { blockId, sectionId },
        content: [headerRow, ...bodyRows],
      });
      return;
    }

    if (block.type === "field_value") {
      const valText = Array.isArray(block.value)
        ? block.value.join(", ")
        : String(block.value ?? "To be confirmed.");
      content.push({
        type: "paragraph",
        attrs: { blockId, sectionId },
        content: [makeTextNode(valText, block.evidenceIds, block.decisionIds)],
      });
    }
  };

  for (const sec of generated.sections) {
    const title = sectionTitleMap.get(sec.sectionId) || sec.sectionId.replace(/_/g, " ");
    content.push({
      type: "heading",
      attrs: { level: 2, blockId: makeBlockId(`h_${sec.sectionId}`), sectionId: sec.sectionId },
      content: [{ type: "text", text: title }],
    });
    for (const blk of sec.blocks) {
      pushBlock(sec.sectionId, blk);
    }
  }

  if (generated.unresolvedItems.length > 0) {
    content.push({
      type: "heading",
      attrs: { level: 2, blockId: makeBlockId("unresolved"), sectionId: "unresolved_register" },
      content: [{ type: "text", text: "Unresolved & Conflicting Items (To Be Confirmed)" }],
    });
    content.push({
      type: "bulletList",
      attrs: { blockId: makeBlockId("unr_list"), sectionId: "unresolved_register" },
      content: generated.unresolvedItems.map((u) => ({
        type: "listItem",
        content: [
          {
            type: "paragraph",
            attrs: { blockId: makeBlockId("unr_li"), sectionId: "unresolved_register" },
            content: [
              {
                type: "text",
                marks: [{ type: "bold" }],
                text: `[${u.status.toUpperCase()}] `,
              },
              makeTextNode(u.explanation, u.evidenceIds, []),
            ],
          },
        ],
      })),
    });
  }

  if (generated.proposedItems.length > 0) {
    content.push({
      type: "heading",
      attrs: { level: 2, blockId: makeBlockId("proposed"), sectionId: "proposed_recommendations" },
      content: [{ type: "text", text: "Proposed Recommendations (Not Yet Confirmed)" }],
    });
    content.push({
      type: "bulletList",
      attrs: { blockId: makeBlockId("prop_list"), sectionId: "proposed_recommendations" },
      content: generated.proposedItems.map((p) => ({
        type: "listItem",
        content: [
          {
            type: "paragraph",
            attrs: { blockId: makeBlockId("prop_li"), sectionId: "proposed_recommendations" },
            content: [
              {
                type: "text",
                text: `${p.text} — Rationale: ${p.rationale}`,
              },
            ],
          },
        ],
      })),
    });
  }

  return {
    tiptapJson: { type: "doc", content },
    evidenceMappings,
  };
}
