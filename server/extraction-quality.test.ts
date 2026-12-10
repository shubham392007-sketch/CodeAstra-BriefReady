import assert from "node:assert/strict";
import test from "node:test";
import { validateAndGuardAnalysis, mergeValidatedAnalyses } from "./reasoning/validator.js";
import { generateValidatedClarifications } from "./reasoning/clarifications.js";
import type { AIReasoningProvider, AnalysisContextInput, RawAnalysisPayload } from "./reasoning/types.js";

function makeStubAdapter(questions: Record<string, string> = {}): AIReasoningProvider {
  return {
    providerName: "sarvam",
    modelIdentifier: "sarvam-105b",
    async analyze_requirements() {
      throw new Error("not used");
    },
    async classify_requirement() {
      return "unclear";
    },
    async detect_ambiguity() {
      return [];
    },
    async detect_conflicts() {
      return [];
    },
    async generate_clarifications(items) {
      return items.map((i) => ({
        req_code: i.req_code,
        question: questions[i.req_code] || `Please clarify ${i.title} (${i.status})?`,
        reason: i.ambiguity || "Needs client confirmation",
        priority: i.priority,
      }));
    },
    async interpret_client_response() {
      throw new Error("not used");
    },
    async generate_brief_sections() {
      return [];
    },
  };
}

test("LuxeLiving E-Commerce: confirmed pages/payments/dashboard, missing gateway, unapproved draft guard, and single 3w-vs-4w conflict", async () => {
  const input: AnalysisContextInput = {
    projectId: "prj_luxeliving",
    projectName: "LuxeLiving E-Commerce",
    sources: [
      {
        id: "src_wa",
        source_label: "WhatsApp Chat",
        source_type: "message",
        raw_text:
          "We need a modern 5-page website (Home, Catalog, Product Detail, Cart, Contact) with online payments and an admin dashboard. Target launch is 3 weeks. Client will provide product photos.",
      },
      {
        id: "src_pdf",
        source_label: "LuxeLiving_Client_Proposal.pdf",
        source_type: "pdf",
        raw_text:
          "Status: Draft for discussion — not approved. Proposed timeline: 4 weeks. Payment gateway not yet decided. Proposed loyalty rewards program.",
      },
    ],
    evidenceUnits: [
      {
        id: "ev_1",
        source_id: "src_wa",
        block_id: "blk_1",
        exact_quote: "We need a modern 5-page website (Home, Catalog, Product Detail, Cart, Contact)",
        location_metadata: { message_index: 1 },
      },
      {
        id: "ev_2",
        source_id: "src_wa",
        block_id: "blk_2",
        exact_quote: "with online payments and an admin dashboard.",
        location_metadata: { message_index: 2 },
      },
      {
        id: "ev_3",
        source_id: "src_wa",
        block_id: "blk_3",
        exact_quote: "Target launch is 3 weeks.",
        location_metadata: { message_index: 3 },
      },
      {
        id: "ev_4",
        source_id: "src_wa",
        block_id: "blk_4",
        exact_quote: "Client will provide product photos.",
        location_metadata: { message_index: 4 },
      },
      {
        id: "ev_5",
        source_id: "src_pdf",
        block_id: "blk_5",
        exact_quote: "Status: Draft for discussion — not approved. Proposed timeline: 4 weeks.",
        location_metadata: { page_number: 1, paragraph_number: 1 },
      },
      {
        id: "ev_6",
        source_id: "src_pdf",
        block_id: "blk_6",
        exact_quote: "Proposed loyalty rewards program.",
        location_metadata: { page_number: 1, paragraph_number: 2 },
      },
    ],
    ragPassages: [],
  };

  const raw: RawAnalysisPayload = {
    summary: "LuxeLiving e-commerce website redesign.",
    requirements: [
      {
        title: "5-Page Website Structure",
        description: "Build Home, Catalog, Product Detail, Cart, and Contact pages.",
        category: "Deliverables",
        status: "confirmed",
        priority: "high",
        assigned_responsibility: "freelancer",
        source_authority: "client_stated",
        evidence: [
          {
            evidence_id: "ev_1",
            source_id: "src_wa",
            exact_quote: "We need a modern 5-page website (Home, Catalog, Product Detail, Cart, Contact)",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Online Payment Support",
        description: "Support online checkout payments.",
        category: "Functional",
        status: "confirmed",
        priority: "high",
        evidence: [
          {
            evidence_id: "ev_2",
            source_id: "src_wa",
            exact_quote: "with online payments and an admin dashboard.",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Admin Dashboard",
        description: "Provide an admin dashboard for store management.",
        category: "Functional",
        status: "confirmed",
        priority: "high",
        evidence: [
          {
            evidence_id: "ev_2",
            source_id: "src_wa",
            exact_quote: "with online payments and an admin dashboard.",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Additional Admin Dashboard Analytics & Bulk Tools",
        description: "Exact reporting and bulk management features inside admin dashboard are unspecified.",
        category: "Functional",
        status: "unclear",
        priority: "medium",
        evidence: [
          {
            evidence_id: "ev_2",
            source_id: "src_wa",
            exact_quote: "with online payments and an admin dashboard.",
            location: {},
          },
        ],
        ambiguity: "Specific admin workflows beyond basic management are undefined.",
        conflicts: [],
        clarification_needed: true,
      },
      {
        title: "Client Product Photography",
        description: "Client supplies product images.",
        category: "Design & Content",
        status: "confirmed",
        priority: "medium",
        evidence: [
          {
            evidence_id: "ev_4",
            source_id: "src_wa",
            exact_quote: "Client will provide product photos.",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Loyalty Rewards Program",
        description: "Proposed in unapproved draft PDF.",
        category: "Functional",
        status: "confirmed", // LLM mistakenly marked draft proposal as confirmed
        priority: "low",
        source_authority: "proposal_draft",
        evidence: [
          {
            evidence_id: "ev_6",
            source_id: "src_pdf",
            exact_quote: "Proposed loyalty rewards program.",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
    ],
    vague_terms: [],
    missing_information: [
      {
        field: "Payment Gateway Selection",
        category: "Payments",
        status: "not_stated",
        why_it_matters: "Determines checkout integration and fees.",
        impact_if_unresolved: "Cannot implement payment API.",
        suggested_clarification: "Which payment gateway (e.g., Razorpay, Stripe) should be integrated?",
      },
    ],
    conflicts: [
      {
        title: "Launch Timeline Conflict (3 Weeks vs 4 Weeks)",
        explanation: "WhatsApp specifies 3 weeks while the draft proposal states 4 weeks.",
        statements: [
          { statement: "Target launch is 3 weeks.", evidence_id: "ev_3", source_id: "src_wa" },
          { statement: "Status: Draft for discussion — not approved. Proposed timeline: 4 weeks.", evidence_id: "ev_5", source_id: "src_pdf" },
        ],
        suggested_resolution: "Should we target the 3-week launch or the 4-week proposal timeline?",
      },
      // Duplicate conflict sharing the same evidence IDs must be deduplicated
      {
        title: "Project Delivery Schedule Disagreement",
        explanation: "Conflicting 3-week and 4-week estimates.",
        statements: [
          { statement: "Target launch is 3 weeks.", evidence_id: "ev_3", source_id: "src_wa" },
          { statement: "Status: Draft for discussion — not approved. Proposed timeline: 4 weeks.", evidence_id: "ev_5", source_id: "src_pdf" },
        ],
        suggested_resolution: "Confirm 3 weeks vs 4 weeks.",
      },
    ],
    open_decisions: [],
  };

  const validated = validateAndGuardAnalysis(raw, input);
  const pagesReq = validated.requirements.find((r) => r.title === "5-Page Website Structure");
  assert.equal(pagesReq?.status, "confirmed", "Explicit 5 pages must remain confirmed despite 'modern'");

  const payReq = validated.requirements.find((r) => r.title === "Online Payment Support");
  assert.equal(payReq?.status, "confirmed");

  const gatewayReq = validated.requirements.find((r) => r.title === "Payment Gateway Selection");
  assert.equal(gatewayReq?.status, "missing");
  assert.equal(gatewayReq?.evidence.length, 0, "Missing requirement must never have fabricated quotes");

  const photosReq = validated.requirements.find((r) => r.title === "Client Product Photography");
  assert.equal(photosReq?.assigned_responsibility, "client");

  const loyaltyReq = validated.requirements.find((r) => r.title === "Loyalty Rewards Program");
  assert.equal(loyaltyReq?.status, "unclear", "Unapproved proposal draft must be downgraded from confirmed to unclear");

  assert.equal(validated.conflicts.length, 1, "Duplicate 3w vs 4w conflict must be consolidated into 1");
  const conflictReqs = validated.requirements.filter((r) => r.status === "conflicting");
  assert.equal(conflictReqs.length, 1);

  const clarStage = await generateValidatedClarifications({
    requirements: validated.requirements,
    adapter: makeStubAdapter(),
  });
  assert.ok(clarStage.clarifications.every((c) => c.status === "open"));
});

test("MediSphere Hospital: phased 3m vs 6m conflict and deduplicated timeline/retention questions", async () => {
  const input: AnalysisContextInput = {
    projectId: "prj_medisphere",
    projectName: "MediSphere Hospital",
    sources: [
      {
        id: "src_dir",
        source_label: "Director Notes",
        source_type: "message",
        raw_text: "Include patient registration, laboratory workflows, and role-based access control. Full release in 6 months.",
      },
      {
        id: "src_rec",
        source_label: "Reception Team",
        source_type: "message",
        raw_text: "Reception needs appointment and registration modules within 3 months.",
      },
    ],
    evidenceUnits: [
      {
        id: "ev_m1",
        source_id: "src_dir",
        block_id: "b1",
        exact_quote: "Include patient registration, laboratory workflows, and role-based access control.",
        location_metadata: {},
      },
      {
        id: "ev_m2",
        source_id: "src_dir",
        block_id: "b2",
        exact_quote: "Full release in 6 months.",
        location_metadata: {},
      },
      {
        id: "ev_m3",
        source_id: "src_rec",
        block_id: "b3",
        exact_quote: "Reception needs appointment and registration modules within 3 months.",
        location_metadata: {},
      },
    ],
    ragPassages: [],
  };

  const raw: RawAnalysisPayload = {
    summary: "MediSphere hospital management platform.",
    requirements: [
      {
        title: "Patient Registration",
        description: "Register patients with name and mobile number.",
        category: "Functional",
        status: "confirmed",
        priority: "high",
        evidence: [{ evidence_id: "ev_m1", source_id: "src_dir", exact_quote: "Include patient registration, laboratory workflows, and role-based access control.", location: {} }],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Laboratory Diagnostic Workflows",
        description: "Manage lab tests and reports.",
        category: "Functional",
        status: "confirmed",
        priority: "high",
        evidence: [{ evidence_id: "ev_m1", source_id: "src_dir", exact_quote: "Include patient registration, laboratory workflows, and role-based access control.", location: {} }],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Role-Based Access Control",
        description: "Restrict access to sensitive consultation notes.",
        category: "Security",
        status: "confirmed",
        priority: "high",
        evidence: [{ evidence_id: "ev_m1", source_id: "src_dir", exact_quote: "Include patient registration, laboratory workflows, and role-based access control.", location: {} }],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
    ],
    vague_terms: [],
    missing_information: [
      {
        field: "Patient Data Retention Policy",
        category: "Scope",
        status: "not_stated",
        why_it_matters: "Compliance requirement.",
        impact_if_unresolved: "Storage design unclear.",
        suggested_clarification: "How long must patient records be retained?",
      },
      {
        field: "Data Retention Policy for Patient Records",
        category: "Scope",
        status: "not_stated",
        why_it_matters: "Compliance requirement.",
        impact_if_unresolved: "Storage design unclear.",
        suggested_clarification: "What is the data retention period for patient records?",
      },
    ],
    conflicts: [
      {
        title: "Phased Release Timeline (3-Month Partial vs 6-Month Full Release)",
        explanation: "Reception requests selected modules in 3 months while director targets 6-month full release.",
        statements: [
          { statement: "Full release in 6 months.", evidence_id: "ev_m2", source_id: "src_dir" },
          { statement: "Reception needs appointment and registration modules within 3 months.", evidence_id: "ev_m3", source_id: "src_rec" },
        ],
        suggested_resolution: "Should we deliver a phased 3-month release for reception before the 6-month full launch?",
      },
    ],
    open_decisions: [],
  };

  const validated = validateAndGuardAnalysis(raw, input);
  assert.equal(validated.requirements.filter((r) => r.status === "confirmed").length, 3);
  assert.equal(validated.missing_information.length, 1, "Duplicate retention missing_information must be deduplicated");
  assert.equal(validated.requirements.filter((r) => r.status === "conflicting").length, 1);

  const clarStage = await generateValidatedClarifications({
    requirements: validated.requirements,
    adapter: makeStubAdapter({
      "REQ-04": "Should we plan a 3-month phased release for reception ahead of the 6-month full release?",
      "REQ-05": "What data retention period is required for patient records?",
    }),
  });
  assert.equal(clarStage.clarifications.length, 2);
});

test("RouteFlow Logistics: GPS v1 conflict, offline sync, and undecided allocation", () => {
  const input: AnalysisContextInput = {
    projectId: "prj_routeflow",
    projectName: "RouteFlow Logistics",
    sources: [
      {
        id: "src_owner",
        source_label: "Owner Brief",
        source_type: "message",
        raw_text: "Support shipment workflows, offline mobile sync, payment collection, and GPS tracking in v1. Manual vs automatic driver allocation is undecided.",
      },
      {
        id: "src_fin",
        source_label: "Finance Email",
        source_type: "txt",
        raw_text: "Finance team is concerned about GPS tracking cost in the first release.",
      },
    ],
    evidenceUnits: [
      {
        id: "ev_r1",
        source_id: "src_owner",
        block_id: "b1",
        exact_quote: "Support shipment workflows, offline mobile sync, payment collection, and GPS tracking in v1.",
        location_metadata: {},
      },
      {
        id: "ev_r2",
        source_id: "src_owner",
        block_id: "b2",
        exact_quote: "Manual vs automatic driver allocation is undecided.",
        location_metadata: {},
      },
      {
        id: "ev_r3",
        source_id: "src_fin",
        block_id: "b3",
        exact_quote: "Finance team is concerned about GPS tracking cost in the first release.",
        location_metadata: {},
      },
    ],
    ragPassages: [],
  };

  const raw: RawAnalysisPayload = {
    summary: "RouteFlow fleet and delivery platform.",
    requirements: [
      {
        title: "Shipment Workflows & Payment Collection",
        description: "Core delivery tracking and payment collection.",
        category: "Functional",
        status: "confirmed",
        priority: "high",
        evidence: [{ evidence_id: "ev_r1", source_id: "src_owner", exact_quote: "Support shipment workflows, offline mobile sync, payment collection, and GPS tracking in v1.", location: {} }],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Offline Mobile Sync",
        description: "Support offline functionality for drivers.",
        category: "Technical",
        status: "confirmed",
        priority: "high",
        evidence: [{ evidence_id: "ev_r1", source_id: "src_owner", exact_quote: "Support shipment workflows, offline mobile sync, payment collection, and GPS tracking in v1.", location: {} }],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
      },
      {
        title: "Driver Allocation Mode (Manual vs Automatic)",
        description: "Undecided whether driver assignment is manual or automatic.",
        category: "Workflow",
        status: "unclear",
        priority: "high",
        evidence: [{ evidence_id: "ev_r2", source_id: "src_owner", exact_quote: "Manual vs automatic driver allocation is undecided.", location: {} }],
        ambiguity: "Client explicitly marked manual vs automatic allocation as undecided.",
        conflicts: [],
        clarification_needed: true,
      },
    ],
    vague_terms: [],
    missing_information: [],
    conflicts: [
      {
        title: "GPS Tracking in First Release (Owner Requirement vs Finance Cost Concern)",
        explanation: "Owner requires GPS tracking in v1 while finance raises cost concerns.",
        statements: [
          { statement: "Support shipment workflows, offline mobile sync, payment collection, and GPS tracking in v1.", evidence_id: "ev_r1", source_id: "src_owner" },
          { statement: "Finance team is concerned about GPS tracking cost in the first release.", evidence_id: "ev_r3", source_id: "src_fin" },
        ],
        suggested_resolution: "Should GPS tracking remain in v1 or be deferred due to budget?",
      },
    ],
    open_decisions: [],
  };

  const validated = validateAndGuardAnalysis(raw, input);
  assert.equal(validated.requirements.find((r) => r.title === "Offline Mobile Sync")?.status, "confirmed");
  assert.equal(validated.requirements.find((r) => r.title.includes("Driver Allocation"))?.status, "unclear");
  assert.equal(validated.requirements.filter((r) => r.status === "conflicting").length, 1);

  // Hallucination guard & batch merge check
  const hallucinated = validateAndGuardAnalysis(
    {
      ...raw,
      requirements: [
        {
          title: "Invented Feature",
          description: "Not in source",
          category: "Functional",
          status: "confirmed",
          priority: "low",
          evidence: [{ evidence_id: "ev_fake", source_id: "src_owner", exact_quote: "Non-existent quote", location: {} }],
          ambiguity: null,
          conflicts: [],
          clarification_needed: false,
        },
      ],
    },
    input
  );
  assert.equal(hallucinated.requirements[0].status, "unclear");
  const merged = mergeValidatedAnalyses([validated, validated]);
  assert.equal(merged.requirements.length, validated.requirements.length);
});
