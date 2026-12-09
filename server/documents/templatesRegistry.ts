import crypto from "node:crypto";
import { getDb } from "../db.js";
import { DEFAULT_PAGE_CONFIG, getThemeConfig } from "./themes.js";
import type {
  SemanticSectionDefinition,
  TemplateFieldDefinition,
  ThemeId,
} from "./types.js";
import { SCHEMA_VERSION } from "./types.js";

export interface StandardTemplateSeed {
  id: string;
  name: string;
  description: string;
  category:
    | "Project Proposals"
    | "Project Briefs"
    | "Requirement Documents"
    | "Scope & Agreements"
    | "Reports & Project Documentation";
  defaultTheme: ThemeId;
  sections: SemanticSectionDefinition[];
  fields: TemplateFieldDefinition[];
}

function makeField(
  id: string,
  label: string,
  type: TemplateFieldDefinition["type"],
  bindingKey: string,
  required = true,
  evidenceRequired = false
): TemplateFieldDefinition {
  return {
    id,
    label,
    type,
    description: `Resolves ${bindingKey} from authorized project context.`,
    required,
    bindingKey,
    missingValuePolicy: required ? "to_be_confirmed" : "omit_if_empty",
    evidenceRequired,
  };
}

function sec(
  sectionId: string,
  title: string,
  description: string,
  defaultBlockType: SemanticSectionDefinition["defaultBlockType"] = "paragraph",
  required = true,
  bindingKeys: string[] = []
): SemanticSectionDefinition {
  return {
    sectionId,
    title,
    description,
    required,
    defaultBlockType,
    bindingKeys,
  };
}

export const STANDARD_TEMPLATES: StandardTemplateSeed[] = [
  // PROJECT PROPOSALS (01-04)
  {
    id: "std_01_general_project_proposal",
    name: "General Project Proposal",
    description:
      "Executive summary, client objectives, proposed scope, deliverables, approach, timeline, commercial information when supplied, responsibilities, open decisions, and acceptance process.",
    category: "Project Proposals",
    defaultTheme: "corporate",
    sections: [
      sec("executive_summary", "Executive Summary", "Concise evidence-backed overview of the proposal."),
      sec("client_objectives", "Client Objectives", "Confirmed client goals and business outcomes.", "bullet_list"),
      sec("proposed_scope", "Proposed Scope", "Confirmed scope boundaries and included capabilities.", "bullet_list"),
      sec("deliverables", "Deliverables", "Tangible outputs to be delivered.", "table"),
      sec("approach", "Approach & Methodology", "Execution approach aligned with confirmed constraints."),
      sec("timeline", "Timeline", "Target schedule or To be confirmed if unconfirmed.", "table"),
      sec("commercial_info", "Commercial Information", "Budget or commercial terms only when explicitly supplied.", "paragraph", false),
      sec("responsibilities", "Responsibilities", "Client and delivery responsibilities.", "table"),
      sec("open_decisions", "Open Decisions", "Unresolved, unclear, or conflicting items requiring confirmation.", "bullet_list"),
      sec("acceptance_process", "Acceptance Process", "Review and sign-off criteria."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_objectives", "Objectives", "requirement_collection", "project.objectives", true, true),
      makeField("f_scope", "Confirmed Scope", "requirement_collection", "project.confirmed_scope", true, true),
      makeField("f_deliverables", "Deliverables", "table", "project.deliverables", true, true),
      makeField("f_timeline", "Timeline", "short_text", "project.timeline"),
      makeField("f_open_q", "Open Questions", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_02_software_development_proposal",
    name: "Software Development Proposal",
    description:
      "Business problem, proposed software, functional scope, user roles, integrations, technical constraints, deliverables, milestones, testing, acceptance criteria, and unresolved decisions.",
    category: "Project Proposals",
    defaultTheme: "technical",
    sections: [
      sec("business_problem", "Business Problem", "Problem statement supported by client sources."),
      sec("proposed_software", "Proposed Software", "System summary and architectural overview."),
      sec("functional_scope", "Functional Scope", "Confirmed functional capabilities.", "bullet_list"),
      sec("user_roles", "User Roles", "Identified user roles and permissions.", "table"),
      sec("integrations", "Integrations", "External APIs, auth, or payment integrations.", "bullet_list"),
      sec("technical_constraints", "Technical Constraints", "Hosting, stack, performance, and security constraints.", "bullet_list"),
      sec("deliverables", "Deliverables", "Software deliverables and artifacts.", "table"),
      sec("milestones", "Milestones", "Project milestones or To be confirmed.", "table"),
      sec("testing", "Testing Strategy", "Verification and QA scope."),
      sec("acceptance_criteria", "Acceptance Criteria", "Measurable acceptance conditions.", "checklist"),
      sec("unresolved_decisions", "Unresolved Decisions", "Unclear, missing, or conflicting technical decisions.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Confirmed Requirements", "requirement_collection", "project.requirements", true, true),
      makeField("f_constraints", "Technical Constraints", "list", "project.constraints", true, true),
      makeField("f_acceptance", "Acceptance Criteria", "list", "project.acceptance_criteria"),
    ],
  },
  {
    id: "std_03_website_development_proposal",
    name: "Website Development Proposal",
    description:
      "Website objectives, target audience, page requirements, features, design direction, content ownership, hosting, delivery schedule, costs when supplied, and acceptance.",
    category: "Project Proposals",
    defaultTheme: "corporate",
    sections: [
      sec("website_objectives", "Website Objectives", "Core business and user goals for the website."),
      sec("target_audience", "Target Audience", "Primary visitors and customer segments."),
      sec("page_requirements", "Page Requirements", "Confirmed and conflicting page list.", "table"),
      sec("features", "Features & Functionality", "Confirmed interactive features.", "bullet_list"),
      sec("design_direction", "Design Direction", "Visual style, responsiveness, and brand alignment."),
      sec("content_ownership", "Content Ownership", "Copy, photography, and asset responsibility."),
      sec("hosting", "Hosting & Deployment", "Domain, hosting, and SSL arrangements."),
      sec("delivery_schedule", "Delivery Schedule", "Target launch window and milestones."),
      sec("costs", "Costs & Commercials", "Supplied budget or To be confirmed.", "paragraph", false),
      sec("acceptance", "Acceptance & Launch", "Sign-off requirements before launch."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_scope", "Confirmed Scope", "requirement_collection", "project.confirmed_scope", true, true),
      makeField("f_open_q", "Open Decisions", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_04_design_services_proposal",
    name: "Design Services Proposal",
    description:
      "Client objectives, design scope, design deliverables, creative process, revision expectations, responsibilities, delivery milestones, and approval requirements.",
    category: "Project Proposals",
    defaultTheme: "creative",
    sections: [
      sec("client_objectives", "Client Objectives", "Design goals and brand outcomes."),
      sec("design_scope", "Design Scope", "Confirmed design surfaces and states.", "bullet_list"),
      sec("design_deliverables", "Design Deliverables", "Design files, prototypes, and specs.", "table"),
      sec("creative_process", "Creative Process", "Discovery, exploration, refinement, and handoff."),
      sec("revision_expectations", "Revision Expectations", "Review cycles and feedback expectations."),
      sec("responsibilities", "Responsibilities", "Client assets vs designer deliverables."),
      sec("delivery_milestones", "Delivery Milestones", "Design schedule or To be confirmed.", "table"),
      sec("approval_requirements", "Approval Requirements", "Sign-off gates before production."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_deliverables", "Design Deliverables", "table", "project.deliverables", true, true),
    ],
  },

  // PROJECT BRIEFS (05-10)
  {
    id: "std_05_general_project_brief",
    name: "General Project Brief",
    description:
      "Overview, objectives, confirmed scope, stakeholders, deliverables, constraints, dependencies, timeline, acceptance, and open questions.",
    category: "Project Briefs",
    defaultTheme: "classic",
    sections: [
      sec("overview", "Project Overview", "Evidence-backed summary of the project."),
      sec("objectives", "Objectives", "Confirmed goals.", "bullet_list"),
      sec("confirmed_scope", "Confirmed Scope", "Verified in-scope items.", "bullet_list"),
      sec("stakeholders", "Stakeholders", "Identified stakeholders and decision makers.", "table"),
      sec("deliverables", "Deliverables", "Expected deliverables.", "table"),
      sec("constraints", "Constraints", "Known technical, budget, or schedule constraints.", "bullet_list"),
      sec("dependencies", "Dependencies", "External dependencies and blockers.", "bullet_list"),
      sec("timeline", "Timeline", "Confirmed dates or To be confirmed."),
      sec("acceptance", "Acceptance Criteria", "Sign-off conditions.", "checklist"),
      sec("open_questions", "Open Questions", "Unresolved items requiring client clarification.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_desc", "Project Description", "long_text", "project.description"),
      makeField("f_scope", "Confirmed Scope", "requirement_collection", "project.confirmed_scope", true, true),
      makeField("f_open_q", "Open Questions", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_06_website_project_brief",
    name: "Website Project Brief",
    description:
      "Website goals, audience, confirmed pages, functional requirements, content requirements, design direction, hosting, timeline, acceptance, and open decisions.",
    category: "Project Briefs",
    defaultTheme: "corporate",
    sections: [
      sec("website_goals", "Website Goals", "Confirmed business objectives for the site."),
      sec("audience", "Target Audience", "Intended users and customer roles."),
      sec("confirmed_pages", "Confirmed Pages", "Verified page list and any page-count conflicts.", "table"),
      sec("functional_requirements", "Functional Requirements", "Confirmed website features with evidence.", "bullet_list"),
      sec("content_requirements", "Content Requirements", "Copy, images, and content readiness status."),
      sec("design_direction", "Design Direction", "Look, feel, and brand constraints."),
      sec("hosting", "Hosting & Domain", "Hosting environment or To be confirmed."),
      sec("timeline", "Timeline & Launch", "Target launch constraints and unconfirmed dates."),
      sec("acceptance", "Acceptance Criteria", "Criteria for final sign-off.", "checklist"),
      sec("open_decisions", "Open Decisions", "Unresolved, missing, and conflicting items.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_reqs", "Requirements", "requirement_collection", "project.requirements", true, true),
      makeField("f_timeline", "Timeline", "short_text", "project.timeline"),
      makeField("f_open_q", "Open Decisions", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_07_mobile_app_project_brief",
    name: "Mobile App Project Brief",
    description:
      "Product purpose, target users, supported platforms, features, user journeys, integrations, device constraints, release requirements, and acceptance.",
    category: "Project Briefs",
    defaultTheme: "technical",
    sections: [
      sec("product_purpose", "Product Purpose", "Core problem and mobile app objective."),
      sec("target_users", "Target Users", "Primary mobile user personas."),
      sec("supported_platforms", "Supported Platforms", "iOS, Android, and OS version targets."),
      sec("features", "Features", "Confirmed mobile capabilities.", "bullet_list"),
      sec("user_journeys", "User Journeys", "Key mobile flows and offline/push needs.", "ordered_list"),
      sec("integrations", "Integrations", "APIs, authentication, analytics, and notifications.", "bullet_list"),
      sec("device_constraints", "Device & Performance Constraints", "Hardware, offline, and store constraints."),
      sec("release_requirements", "Release Requirements", "App Store / Play Store submission needs."),
      sec("acceptance", "Acceptance Criteria", "Testing and sign-off criteria.", "checklist"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Features", "requirement_collection", "project.requirements", true, true),
      makeField("f_constraints", "Constraints", "list", "project.constraints"),
    ],
  },
  {
    id: "std_08_ui_ux_design_brief",
    name: "UI/UX Design Brief",
    description:
      "Problem statement, users, user journeys, information architecture, screens, design requirements, accessibility, research needs, deliverables, and approvals.",
    category: "Project Briefs",
    defaultTheme: "creative",
    sections: [
      sec("problem_statement", "Problem Statement", "UX problem and friction points."),
      sec("users", "Users", "Target user groups."),
      sec("user_journeys", "User Journeys", "Primary flows and edge cases.", "ordered_list"),
      sec("information_architecture", "Information Architecture", "Navigation and content hierarchy."),
      sec("screens", "Screens & Flows", "Required views and responsive states.", "table"),
      sec("design_requirements", "Design Requirements", "Component, brand, and interaction rules.", "bullet_list"),
      sec("accessibility", "Accessibility", "WCAG, contrast, and keyboard support targets."),
      sec("research_needs", "Research Needs", "Usability testing or validation gaps."),
      sec("deliverables", "Design Deliverables", "Wireframes, high-fidelity UI, and tokens.", "table"),
      sec("approvals", "Approval Gates", "Stakeholder review and sign-off process."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Design Requirements", "requirement_collection", "project.requirements", true, true),
    ],
  },
  {
    id: "std_09_branding_creative_brief",
    name: "Branding and Creative Brief",
    description:
      "Brand overview, objectives, audience, brand values, visual direction, tone of voice, design deliverables, constraints, and approval process.",
    category: "Project Briefs",
    defaultTheme: "creative",
    sections: [
      sec("brand_overview", "Brand Overview", "Background and positioning."),
      sec("objectives", "Brand Objectives", "Goals of the branding engagement.", "bullet_list"),
      sec("audience", "Target Audience", "Audience demographics and expectations."),
      sec("brand_values", "Brand Values", "Core attributes and personality.", "bullet_list"),
      sec("visual_direction", "Visual Direction", "Color, typography, and imagery direction."),
      sec("tone_of_voice", "Tone of Voice", "Messaging and copywriting principles."),
      sec("design_deliverables", "Design Deliverables", "Brand kit, guidelines, and templates.", "table"),
      sec("constraints", "Constraints", "Mandatory assets or regulatory limits."),
      sec("approval_process", "Approval Process", "Review stages and sign-off."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
    ],
  },
  {
    id: "std_10_ecommerce_project_brief",
    name: "E-commerce Project Brief",
    description:
      "Business objectives, catalogue, customer accounts, cart, checkout, payment requirements, inventory, shipping, integrations, administration, and acceptance.",
    category: "Project Briefs",
    defaultTheme: "corporate",
    sections: [
      sec("business_objectives", "Business Objectives", "Commercial and conversion goals."),
      sec("catalogue", "Product Catalogue", "SKUs, variants, categories, and search."),
      sec("customer_accounts", "Customer Accounts", "Registration, login, order history, and profiles."),
      sec("cart_checkout", "Cart & Checkout", "Cart behaviour, guest checkout, and tax calculation."),
      sec("payment_requirements", "Payment Requirements", "Payment gateways, currencies, and compliance."),
      sec("inventory", "Inventory Management", "Stock tracking and low-stock rules."),
      sec("shipping", "Shipping & Fulfillment", "Shipping zones, rates, and tracking."),
      sec("integrations", "Integrations", "ERP, CRM, email, and analytics.", "bullet_list"),
      sec("administration", "Store Administration", "Admin dashboard and order management."),
      sec("acceptance", "Acceptance Criteria", "End-to-end checkout and QA sign-off.", "checklist"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "E-commerce Requirements", "requirement_collection", "project.requirements", true, true),
    ],
  },

  // REQUIREMENT DOCUMENTS (11-15)
  {
    id: "std_11_srs",
    name: "Software Requirements Specification",
    description:
      "Introduction, purpose, scope, system overview, functional requirements, non-functional requirements, roles, interfaces, integrations, constraints, acceptance criteria, unresolved requirements, and evidence appendix.",
    category: "Requirement Documents",
    defaultTheme: "technical",
    sections: [
      sec("introduction", "1. Introduction", "Document context and intended audience."),
      sec("purpose", "2. Purpose", "Purpose of the software specification."),
      sec("scope", "3. Scope", "Confirmed system boundaries."),
      sec("system_overview", "4. System Overview", "High-level architecture and operating context."),
      sec("functional_requirements", "5. Functional Requirements", "Verified functional specifications with IDs.", "table"),
      sec("non_functional_requirements", "6. Non-Functional Requirements", "Performance, security, reliability, and usability.", "bullet_list"),
      sec("roles", "7. User Roles & Permissions", "Actors and access levels.", "table"),
      sec("interfaces", "8. External Interfaces", "UI, API, and hardware interfaces."),
      sec("integrations", "9. Integrations", "Third-party systems and data flows."),
      sec("constraints", "10. Constraints", "Design and implementation constraints."),
      sec("acceptance_criteria", "11. Acceptance Criteria", "Verification conditions.", "checklist"),
      sec("unresolved_requirements", "12. Unresolved Requirements", "Unclear, missing, or conflicting items.", "bullet_list"),
      sec("evidence_appendix", "13. Evidence Appendix", "Source quotations and decision provenance.", "table"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Functional Requirements", "requirement_collection", "project.requirements", true, true),
      makeField("f_evidence", "Evidence Appendix", "evidence_reference", "project.evidence", true, true),
    ],
  },
  {
    id: "std_12_prd",
    name: "Product Requirements Document",
    description:
      "Product vision, problem statement, objectives, user personas where supported, use cases, features, priorities, success criteria, dependencies, release scope, and unresolved decisions.",
    category: "Requirement Documents",
    defaultTheme: "executive",
    sections: [
      sec("product_vision", "Product Vision", "Long-term product direction."),
      sec("problem_statement", "Problem Statement", "User and market problem."),
      sec("objectives", "Objectives & Goals", "Measurable product objectives.", "bullet_list"),
      sec("user_personas", "User Personas", "Supported user personas from client sources.", "table", false),
      sec("use_cases", "Use Cases", "Core user scenarios.", "ordered_list"),
      sec("features", "Features & Requirements", "Prioritized feature list.", "table"),
      sec("priorities", "Priorities", "Must-have vs deferred items.", "bullet_list"),
      sec("success_criteria", "Success Criteria", "KPIs and release metrics."),
      sec("dependencies", "Dependencies", "Technical and business dependencies."),
      sec("release_scope", "Release Scope", "MVP vs future phase boundaries."),
      sec("unresolved_decisions", "Unresolved Decisions", "Open product questions.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Product Features", "requirement_collection", "project.requirements", true, true),
    ],
  },
  {
    id: "std_13_brd",
    name: "Business Requirements Document",
    description:
      "Business context, objectives, stakeholders, business processes, business requirements, business rules, constraints, expected outcomes, and acceptance.",
    category: "Requirement Documents",
    defaultTheme: "corporate",
    sections: [
      sec("business_context", "Business Context", "Organizational background and drivers."),
      sec("objectives", "Business Objectives", "Target business outcomes.", "bullet_list"),
      sec("stakeholders", "Stakeholders", "Business owners and impacted teams.", "table"),
      sec("business_processes", "Business Processes", "Current vs target workflows."),
      sec("business_requirements", "Business Requirements", "Confirmed business-level requirements.", "table"),
      sec("business_rules", "Business Rules", "Policy, compliance, and operational rules.", "bullet_list"),
      sec("constraints", "Constraints", "Budget, legal, and timeline constraints."),
      sec("expected_outcomes", "Expected Outcomes", "Operational benefits."),
      sec("acceptance", "Acceptance", "Business sign-off requirements."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Business Requirements", "requirement_collection", "project.requirements", true, true),
    ],
  },
  {
    id: "std_14_frd",
    name: "Functional Requirements Document",
    description:
      "System overview, actors, functional requirements, workflows, inputs, outputs, validation rules, exceptions, integrations, and acceptance criteria.",
    category: "Requirement Documents",
    defaultTheme: "technical",
    sections: [
      sec("system_overview", "System Overview", "Functional scope summary."),
      sec("actors", "Actors", "Human and system actors.", "table"),
      sec("functional_requirements", "Functional Requirements", "Detailed functional behaviors.", "table"),
      sec("workflows", "Workflows", "Step-by-step system flows.", "ordered_list"),
      sec("inputs_outputs", "Inputs & Outputs", "Data inputs, formats, and outputs.", "table"),
      sec("validation_rules", "Validation Rules", "Field and business-rule validations.", "bullet_list"),
      sec("exceptions", "Exceptions & Error Handling", "Failure modes and recovery."),
      sec("integrations", "Integrations", "External service contracts."),
      sec("acceptance_criteria", "Acceptance Criteria", "Functional verification checklist.", "checklist"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Functional Requirements", "requirement_collection", "project.requirements", true, true),
    ],
  },
  {
    id: "std_15_rtm",
    name: "Requirements Traceability Matrix",
    description:
      "Structured rows containing requirement ID, description, category, status, source, evidence, clarification, acceptance criteria, and verification state.",
    category: "Requirement Documents",
    defaultTheme: "technical",
    sections: [
      sec("overview", "Traceability Overview", "Summary of tracked requirements and coverage."),
      sec("traceability_matrix", "Requirements Traceability Matrix", "Complete structured traceability table.", "table"),
      sec("unresolved_summary", "Unresolved & Conflicting Items", "Items pending verification or client decision.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Traceability Rows", "requirement_collection", "project.requirements", true, true),
      makeField("f_evidence", "Evidence References", "evidence_reference", "project.evidence", true, true),
    ],
  },

  // SCOPE AND AGREEMENTS (16-19)
  {
    id: "std_16_sow",
    name: "Statement of Work",
    description:
      "Purpose, work description, deliverables, responsibilities, milestones, dependencies, assumptions, commercial terms where supplied, change process, and acceptance.",
    category: "Scope & Agreements",
    defaultTheme: "classic",
    sections: [
      sec("purpose", "Purpose", "Statement of Work purpose and engagement scope."),
      sec("work_description", "Description of Work", "Detailed services and activities."),
      sec("deliverables", "Deliverables", "Contractual deliverables.", "table"),
      sec("responsibilities", "Responsibilities", "Provider and client obligations.", "table"),
      sec("milestones", "Milestones", "Delivery milestones or To be confirmed.", "table"),
      sec("dependencies", "Dependencies", "Client inputs and third-party dependencies."),
      sec("assumptions", "Assumptions", "Explicitly stated assumptions.", "bullet_list"),
      sec("commercial_terms", "Commercial Terms", "Fees and payment terms when supplied, else To be confirmed."),
      sec("change_process", "Change Control Process", "How scope changes are evaluated and approved."),
      sec("acceptance", "Acceptance", "Formal review and sign-off procedure."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_deliverables", "Deliverables", "table", "project.deliverables", true, true),
      makeField("f_assumptions", "Assumptions", "list", "project.assumptions"),
    ],
  },
  {
    id: "std_17_scope_of_work",
    name: "Scope of Work",
    description:
      "Overview, included scope, explicitly established exclusions, deliverables, responsibilities, boundaries, milestones, acceptance, and unresolved scope.",
    category: "Scope & Agreements",
    defaultTheme: "corporate",
    sections: [
      sec("overview", "Overview", "Scope summary."),
      sec("included_scope", "Included Scope", "Confirmed in-scope features and tasks.", "bullet_list"),
      sec("exclusions", "Explicitly Established Exclusions", "Items explicitly out of scope.", "bullet_list"),
      sec("deliverables", "Deliverables", "Deliverables table.", "table"),
      sec("responsibilities", "Responsibilities", "Role split between client and team."),
      sec("boundaries", "Scope Boundaries", "Technical and operational boundaries."),
      sec("milestones", "Milestones", "Schedule milestones or To be confirmed.", "table"),
      sec("acceptance", "Acceptance", "Acceptance criteria."),
      sec("unresolved_scope", "Unresolved Scope", "Ambiguous or conflicting scope items.", "bullet_list"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_scope", "Confirmed Scope", "requirement_collection", "project.confirmed_scope", true, true),
      makeField("f_open_q", "Unresolved Scope", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_18_deliverables_agreement_draft",
    name: "Project Deliverables Agreement Draft",
    description:
      "DRAFT: Parties where supplied, project overview, deliverables, responsibilities, delivery dates, acceptance conditions, review fields, and unconfirmed terms.",
    category: "Scope & Agreements",
    defaultTheme: "classic",
    sections: [
      sec("draft_notice", "Draft Status Notice", "Clearly identifies this agreement as a non-binding draft pending legal review and client confirmation."),
      sec("parties", "Parties", "Client and service provider details where supplied, else To be confirmed."),
      sec("project_overview", "Project Overview", "Summary of the agreed project."),
      sec("deliverables", "Deliverables", "Itemized deliverables.", "table"),
      sec("responsibilities", "Responsibilities", "Client and delivery responsibilities."),
      sec("delivery_dates", "Delivery Dates", "Confirmed dates or To be confirmed.", "table"),
      sec("acceptance_conditions", "Acceptance Conditions", "Inspection and approval conditions."),
      sec("unconfirmed_terms", "Unconfirmed Terms", "Open terms requiring explicit resolution.", "bullet_list"),
      sec("review_fields", "Draft Review & Sign-off Fields", "Placeholder review fields (not approved).", "checklist"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_deliverables", "Deliverables", "table", "project.deliverables", true, true),
    ],
  },
  {
    id: "std_19_change_request",
    name: "Change Request Document",
    description:
      "Change identifier, requested change, reason, affected requirements, scope impact, timeline impact, cost impact, dependencies, and approval state.",
    category: "Scope & Agreements",
    defaultTheme: "minimal",
    sections: [
      sec("change_identifier", "Change Identifier", "Unique change ID, date, and requester."),
      sec("requested_change", "Requested Change", "Exact description of the requested modification."),
      sec("reason", "Reason & Justification", "Business or technical driver."),
      sec("affected_requirements", "Affected Requirements", "Requirements impacted by this change.", "table"),
      sec("scope_impact", "Scope Impact", "Additions, removals, or modifications."),
      sec("timeline_impact", "Timeline Impact", "Schedule impact or To be confirmed."),
      sec("cost_impact", "Cost Impact", "Commercial impact or To be confirmed."),
      sec("dependencies", "Dependencies", "Downstream impacts."),
      sec("approval_state", "Approval State", "Pending review — never auto-approved.", "checklist"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_reqs", "Affected Requirements", "requirement_collection", "project.requirements", true, true),
    ],
  },

  // REPORTS AND PROJECT DOCUMENTATION (20-24)
  {
    id: "std_20_client_meeting_summary",
    name: "Client Meeting Summary",
    description:
      "Meeting metadata, participants, topics, confirmed decisions, discussed requirements, action items, disagreements, and next steps.",
    category: "Reports & Project Documentation",
    defaultTheme: "minimal",
    sections: [
      sec("meeting_metadata", "Meeting Metadata", "Date, project, and source reference."),
      sec("participants", "Participants", "Attendees when supplied, else To be confirmed.", "bullet_list"),
      sec("topics", "Topics Discussed", "Agenda and discussion themes.", "bullet_list"),
      sec("confirmed_decisions", "Confirmed Decisions", "Explicitly recorded decisions.", "bullet_list"),
      sec("discussed_requirements", "Discussed Requirements", "Requirements raised during the meeting.", "table"),
      sec("action_items", "Action Items", "Owners and due dates where stated.", "checklist"),
      sec("disagreements", "Disagreements & Conflicts", "Unresolved contradictions.", "bullet_list"),
      sec("next_steps", "Next Steps", "Follow-up actions."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_date", "Document Date", "date", "document.creation_date"),
    ],
  },
  {
    id: "std_21_project_progress_report",
    name: "Project Progress Report",
    description:
      "Reporting period, project overview, completed work, current work, milestones, blockers, risks, decisions, and next steps. Never invents progress percentages.",
    category: "Reports & Project Documentation",
    defaultTheme: "executive",
    sections: [
      sec("reporting_period", "Reporting Period", "Period covered or To be confirmed."),
      sec("project_overview", "Project Overview", "Current project state based on verified records."),
      sec("completed_work", "Completed Work", "Verified completed items without invented percentages.", "bullet_list"),
      sec("current_work", "Current Work", "Active workstreams."),
      sec("milestones", "Milestones", "Milestone status table.", "table"),
      sec("blockers", "Blockers", "Active blockers and missing client inputs.", "bullet_list"),
      sec("risks", "Risks", "Identified project risks.", "bullet_list"),
      sec("decisions", "Decisions Required", "Open decisions impacting progress.", "bullet_list"),
      sec("next_steps", "Next Steps", "Immediate planned actions."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_open_q", "Open Decisions", "list", "project.open_questions", true, true),
    ],
  },
  {
    id: "std_22_client_clarification_report",
    name: "Client Clarification Report",
    description:
      "Project overview, unresolved requirements, priority, questions, evidence, recorded answers, open decisions, and impact.",
    category: "Reports & Project Documentation",
    defaultTheme: "corporate",
    sections: [
      sec("project_overview", "Project Overview", "Context of the clarification request."),
      sec("unresolved_requirements", "Unresolved Requirements", "Unclear, missing, and conflicting requirements.", "table"),
      sec("questions_evidence", "Clarification Questions & Evidence", "Questions linked to source evidence.", "table"),
      sec("recorded_answers", "Recorded Answers", "Answers already provided by the client.", "bullet_list"),
      sec("open_decisions", "Open Decisions", "Decisions still awaiting client confirmation.", "bullet_list"),
      sec("impact", "Impact of Unresolved Items", "Scope, timeline, or delivery risks."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_open_q", "Open Questions", "list", "project.open_questions", true, true),
      makeField("f_evidence", "Evidence", "evidence_reference", "project.evidence", true, true),
    ],
  },
  {
    id: "std_23_project_handover_document",
    name: "Project Handover Document",
    description:
      "Project overview, delivered assets, deliverables, setup instructions where supplied, dependencies, handover checklist, outstanding items, and support arrangements. Never includes passwords or secrets.",
    category: "Reports & Project Documentation",
    defaultTheme: "technical",
    sections: [
      sec("project_overview", "Project Overview", "Summary of the delivered system or project."),
      sec("delivered_assets", "Delivered Assets", "Repositories, documents, and asset references (no secrets).", "table"),
      sec("deliverables", "Deliverables Summary", "Completed deliverables.", "table"),
      sec("setup_instructions", "Setup & Operations Instructions", "Setup steps where supplied, else To be confirmed."),
      sec("dependencies", "Dependencies & Accounts", "External services without exposing credentials.", "bullet_list"),
      sec("handover_checklist", "Handover Checklist", "Verification items for transition.", "checklist"),
      sec("outstanding_items", "Outstanding Items", "Remaining open items.", "bullet_list"),
      sec("support_arrangements", "Support Arrangements", "Post-handover support terms or To be confirmed."),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_deliverables", "Deliverables", "table", "project.deliverables", true, true),
    ],
  },
  {
    id: "std_24_acceptance_signoff_checklist",
    name: "Acceptance and Sign-off Checklist",
    description:
      "Project metadata, deliverables, acceptance criteria, verification result, reviewer, outstanding issues, and approval fields. Never marks approval as completed automatically.",
    category: "Reports & Project Documentation",
    defaultTheme: "classic",
    sections: [
      sec("project_metadata", "Project Metadata", "Project, client, document version, and date."),
      sec("deliverables", "Deliverables Under Review", "Deliverables submitted for acceptance.", "table"),
      sec("acceptance_criteria", "Acceptance Criteria", "Unchecked verification items awaiting reviewer confirmation.", "checklist"),
      sec("verification_result", "Verification Result", "Pending formal review — never auto-verified."),
      sec("outstanding_issues", "Outstanding Issues", "Known unresolved items or defects.", "bullet_list"),
      sec("approval_fields", "Reviewer & Approval Fields", "Reviewer name, date, and signature placeholders (To be confirmed).", "table"),
    ],
    fields: [
      makeField("f_proj_name", "Project Name", "short_text", "project.name"),
      makeField("f_client_name", "Client Name", "short_text", "client.name"),
      makeField("f_acceptance", "Acceptance Criteria", "list", "project.acceptance_criteria"),
    ],
  },
];

export function buildStarterTiptapDoc(seed: StandardTemplateSeed): Record<string, unknown> {
  const content: Record<string, unknown>[] = [
    {
      type: "heading",
      attrs: { level: 1, blockId: `blk_title_${seed.id}`, sectionId: "header" },
      content: [
        { type: "text", text: `${seed.name}: ` },
        {
          type: "dynamicField",
          attrs: {
            id: "f_header_project",
            label: "Project Name",
            bindingKey: "project.name",
            fieldType: "short_text",
          },
        },
      ],
    },
    {
      type: "paragraph",
      attrs: { blockId: `blk_meta_${seed.id}`, sectionId: "header" },
      content: [
        { type: "text", marks: [{ type: "bold" }], text: "Client: " },
        {
          type: "dynamicField",
          attrs: {
            id: "f_header_client",
            label: "Client Name",
            bindingKey: "client.name",
            fieldType: "short_text",
          },
        },
        { type: "text", text: "   |   " },
        { type: "text", marks: [{ type: "bold" }], text: "Date: " },
        {
          type: "dynamicField",
          attrs: {
            id: "f_header_date",
            label: "Creation Date",
            bindingKey: "document.creation_date",
            fieldType: "date",
          },
        },
      ],
    },
    { type: "horizontalRule" },
  ];

  for (const s of seed.sections) {
    content.push({
      type: "heading",
      attrs: {
        level: 2,
        blockId: `blk_h_${s.sectionId}`,
        sectionId: s.sectionId,
      },
      content: [{ type: "text", text: s.title }],
    });
    content.push({
      type: "paragraph",
      attrs: {
        blockId: `blk_p_${s.sectionId}`,
        sectionId: s.sectionId,
      },
      content: [{ type: "text", text: s.description }],
    });
  }

  return {
    type: "doc",
    content,
  };
}

let seeded = false;

export function ensureStandardTemplatesSeeded(): void {
  if (seeded) return;
  const db = getDb();
  const now = new Date().toISOString();

  const existingStmt = db.prepare("SELECT id FROM templates WHERE id = ?");
  const insertTplStmt = db.prepare(
    `INSERT INTO templates (
      id, owner_id, name, description, category, kind, representation,
      current_version_id, archived, import_warnings_json, created_at, updated_at
    ) VALUES (?, NULL, ?, ?, ?, 'standard', 'native', ?, 0, '[]', ?, ?)`
  );
  const insertVerStmt = db.prepare(
    `INSERT INTO template_versions (
      id, template_id, version_number, semantic_sections_json,
      native_template_json, field_definitions_json, theme_configuration_json,
      page_configuration_json, original_file_asset_id, fixed_pdf_field_mappings_json,
      schema_version, created_by, created_at
    ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, NULL, '[]', ?, 'BriefReady System', ?)`
  );

  db.exec("BEGIN;");
  try {
    for (const seed of STANDARD_TEMPLATES) {
      const exists = existingStmt.get(seed.id) as { id: string } | undefined;
      if (exists) continue;
      const versionId = `tplv_${crypto.createHash("sha1").update(seed.id).digest("hex").slice(0, 12)}`;
      const themeCfg = getThemeConfig(seed.defaultTheme);
      const tiptapJson = buildStarterTiptapDoc(seed);

      insertTplStmt.run(
        seed.id,
        seed.name,
        seed.description,
        seed.category,
        versionId,
        now,
        now
      );
      insertVerStmt.run(
        versionId,
        seed.id,
        JSON.stringify(seed.sections),
        JSON.stringify(tiptapJson),
        JSON.stringify(seed.fields),
        JSON.stringify(themeCfg),
        JSON.stringify(DEFAULT_PAGE_CONFIG),
        SCHEMA_VERSION,
        now
      );
    }
    db.exec("COMMIT;");
    seeded = true;
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

export function resetTemplateSeedFlagForTest(): void {
  seeded = false;
}
