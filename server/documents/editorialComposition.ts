import type { TemplatePackManifest } from "./templatePackLoader.js";
import type { ContentBlock } from "../briefs/contentBlocks.js";
import type { AdaptedDocumentContent } from "./visualTemplateDataAdapter.js";
import type { DesignCustomizationValues } from "./visualTemplatesRegistry.js";
import {
  escHtml,
  renderPresentationBlocks,
  sanitizePresentationText,
  type PresentationRefTracker,
} from "./presentationMapper.js";

type Layout = NonNullable<TemplatePackManifest["editorialLayout"]> & {
  sourceDecorativeLayers?: Array<{ marginHtml: string; bottomHtml: string }>;
};
type MeasuredPart = { html: string; height: number };
export const EDITORIAL_GAP = 6;

export function createEditorialComposition(layout: Layout, adapted: AdaptedDocumentContent, appearance?: DesignCustomizationValues) {
  const studio = layout.frame === "studio-report";
  const source = layout.frame === "source-layout";
  const packFrame = studio || source;
  const { width, height, inset, contentTop, contentBottom } = layout;
  const columns = layout.columns ?? 1;
  const columnGap = layout.columnGap ?? 0;
  const blockGap = layout.blockGap ?? EDITORIAL_GAP;
  const contentWidth = (width - inset * 2 - (columns - 1) * columnGap) / columns;
  const showCover = adapted.arrangement.includeCover !== false && (!studio || appearance?.showCover !== false);
  const tracker: PresentationRefTracker = {
    reqCodes: new Set(), clarIds: new Set(), evIds: new Set(), chkIds: new Set(),
  };
  const isBrReport = Boolean(source && layout.sourceHeadingHtml?.includes("br-sec-heading"));
  const options = {
    style: packFrame ? "studio" as const : "proposal" as const,
    containerWidthPx: contentWidth,
    showRequirementIds: Boolean(adapted.arrangement.showRequirementIds),
    variant: isBrReport ? ("briefready-report" as const) : undefined,
  };
  let sectionCounter = 0;
  function sectionUnits(id: string, title: string, source: ContentBlock[]) {
    const blocks = source.flatMap((block) => {
      if (block.type === "evidence_ref" && tracker.evIds.has(block.evidenceRef)) return [];
      if (block.type === "key_value") {
        return block.entries.flatMap((entry) =>
          renderPresentationBlocks([{ ...block, entries: [entry] }], adapted, tracker, options)
        );
      }
      return renderPresentationBlocks([block], adapted, tracker, options).map((rendered) => ({
        ...rendered, subsection: block.type === "heading",
      }));
    });
    if (!blocks.length) return [];
    sectionCounter += 1;
    const heading = escHtml(sanitizePresentationText(title, options));
    return [
      { id, html: source ? (layout.sourceHeadingHtml ?? '<h2 style="font-family:var(--font-heading);color:var(--document-heading);margin:0 0 8px">{{HEADING}}</h2>').replace("{{NUM}}", String(sectionCounter)).replace("{{HEADING}}", heading)
        : studio ? `<h2 class="big-title" style="margin:0 0 8px;font-size:calc(18pt * var(--heading-scale));border-bottom:3px solid var(--document-primary);padding-bottom:5px;overflow-wrap:anywhere">${heading}</h2>`
        : `<h2 style="margin:0 0 6px;font-family:var(--font-heading);font-size:21px;color:#18171c">${heading}</h2>`, heading: true, reqCode: undefined },
      ...blocks.map((block, i) => ({
        id: `${id}-block-${i}`,
        html: packFrame ? block.html
          .replace(/font-size:([\d.]+)px/g, (_match, size) => `font-size:calc(var(--body-size-pt) * ${Number(size) / 11.5})`)
          .replace(/line-height:[\d.]+px/g, "line-height:var(--line-height)") : block.html,
        heading: i < blocks.length - 1 && (
          ("subsection" in block && block.subsection === true) ||
          (/^<p\b/i.test(block.html) && block.plainText.trim().endsWith(":"))
        ),
        reqCode: block.reqCode,
      })),
    ];
  }
  const units = adapted.sections.flatMap((section, index) => {
    if (section.key === "evidence_appendix" && !section.manuallyEdited && adapted.evidence.length) return [];
    let blocks: ContentBlock[] = section.blocks.length
      ? section.blocks
      : [{ id: section.sectionId, type: "paragraph", text: section.content }];
    if (section.key === "project_overview" && !section.manuallyEdited) {
      blocks = blocks.flatMap((block): ContentBlock[] => {
        if (block.type !== "paragraph") return [block];
        return block.text.split(/\r?\n/).filter((line) => line.trim()).map((line, index) => {
          const field = /^(Project Name|Client \/ Organization|Category|Project Description|Project Objective|Project Context):\s*(.+)$/i.exec(line);
          return field
            ? { id: `${block.id}-${index}`, type: "key_value", entries: [{ key: field[1], value: field[2] }] }
            : { id: `${block.id}-${index}`, type: "paragraph", text: line };
        });
      });
    }
    if (section.key === "budget_commercial" && !section.manuallyEdited) {
      blocks = blocks.filter((block) => {
        if (block.type !== "requirement_ref") return true;
        const requirement = adapted.requirements.find((r) =>
          r.reqCode === block.requirementRef || r.id === block.requirementRef);
        const wording = requirement ? `${requirement.title} ${requirement.description}` : "";
        return /\b(budget|project cost|project fee|retainer|invoice|commercial|pricing model|milestone payment)\b/i.test(wording);
      });
    }
    return sectionUnits(`section-${index}`, section.heading, blocks);
  });
  const statistics = adapted.statistics;
  if (statistics && !adapted.sections.some((section) => section.blocks.some((block) => block.type === "statistic"))) {
    units.push(...sectionUnits("statistics", "Project at a glance", [{
      id: "project-statistics",
      type: "statistic",
      items: [
        { label: "Requirements", value: String(statistics.requirements.total) },
        { label: "Open clarifications", value: String(statistics.clarifications.open) },
        { label: "Evidence items", value: String(statistics.evidenceCount) },
        { label: "Checklist complete", value: `${statistics.checklist.completed}/${statistics.checklist.total}` },
      ],
    }]));
  }
  units.push(
    ...sectionUnits("requirements", "Requirements", adapted.requirements
      .filter((r) => !tracker.reqCodes.has(r.reqCode))
      .map((r) => ({ id: r.id, type: "requirement_ref", requirementRef: r.reqCode }))),
    ...sectionUnits("clarifications", "Clarifications", adapted.clarifications
      .filter((c) => !tracker.clarIds.has(c.id))
      .map((c) => ({ id: c.id, type: "clarification_ref", clarificationRef: c.id }))),
    ...sectionUnits("evidence", "Evidence", adapted.evidence
      .filter((e) => !tracker.evIds.has(e.id))
      .map((e) => ({ id: e.id, type: "evidence_ref", evidenceRef: e.id }))),
    ...sectionUnits("checklist", "Checklist", adapted.checklist
      .filter((c) => !tracker.chkIds.has(c.id))
      .map((c) => ({ id: c.id, type: "checklist_ref", checklistRef: c.id }))),
  );
  if (!packFrame) units.push(...sectionUnits("sign-off", "Project sign-off", [
    { id: "project-sign-off", type: "key_value", entries: [
      { key: "Reviewer", value: adapted.project.clientName || "________________________" },
      { key: "Signature", value: "________________________" },
      { key: "Date", value: "________________________" },
    ] },
  ]));

  function object(id: string, html: string, top: number, measuredHeight?: number, reqCode?: string, left = inset, objectWidth = contentWidth) {
    const reference = reqCode ? ` data-req-code="${escHtml(reqCode)}"` : "";
    const minimum = measuredHeight === undefined ? "" : `min-height:${measuredHeight}px;`;
    return `<div class="fig-text" data-editable="true" data-editorial-object="true" data-fig-node-id="${id}" data-instance-id="${id}"${reference} style="position:absolute;left:${left}px;top:${top}px;width:${objectWidth}px;${minimum}display:flow-root;overflow-wrap:anywhere;font-family:var(--font-body);font-size:var(--body-size-pt);line-height:var(--line-height)">${html}</div>`;
  }

  function studioPage(id: string, name: string, body: string) {
    const cls = source ? "fig-page studio-sheet source-editorial-page" : "fig-page studio-sheet";
    const canvasBg = source ? "transparent" : "var(--document-background)";
    return `<section class="${cls}" data-page-id="${id}" data-fig-node-id="${id}" data-page-name="${name}" style="width:${width}px;height:${height}px;background-color:var(--document-background)"><div class="fig-canvas" style="position:relative;width:${width}px;height:${height}px;background:${canvasBg}">${body}</div></section>`;
  }

  function shape(id: string, x: number, y: number, w: number, h: number, background: string) {
    return `<div class="fig-node" data-fig-node-id="${id}" data-instance-id="${id}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${background}"></div>`;
  }

  const studioCover = studio && showCover ? studioPage("studio-cover", "Cover", [
    shape("studio-cover-photo", 0, 0, width, height, `linear-gradient(180deg,rgba(20,20,24,.68),rgba(20,20,24,.35)),url('{{ASSET:${layout.coverAsset}}}') center / cover`),
    shape("studio-cover-band", 0, height - 130, width, 130, "var(--document-primary)"),
    object("studio-cover-title", `<h1 style="margin:0;font-family:var(--font-heading);font-size:calc(36pt * var(--heading-scale));line-height:1.08;color:var(--document-primary)">${escHtml(adapted.project.name)}</h1>`, 110, undefined, undefined, inset, width - 2 * inset),
    object("studio-cover-date", `<strong>Studio Report</strong><br>${escHtml(adapted.project.dateLabel)}`, height - 89),
    object("studio-cover-client", [adapted.project.clientName, adapted.project.category, adapted.project.statusLabel].filter(Boolean).map(escHtml).join("<br>"), height - 89, undefined, undefined, inset + contentWidth + columnGap),
  ].join("")) : "";

  const decorativeLayers = layout.sourceDecorativeLayers ?? [];

  function pageHtml(index: number, body: string, includeBottomDoodles = false) {
    const pageId = `editorial-page-${index}`;
    const pageNumber = index + (showCover ? 2 : 1);
    if (isBrReport) {
      const rightMeta = escHtml([adapted.project.category, adapted.project.dateLabel].filter(Boolean).join(" · "));
      const deco = decorativeLayers.length ? decorativeLayers[index % decorativeLayers.length] : null;
      const head = appearance?.showHeader === false ? "" : [
        object(`${pageId}-header`, `<div style="font-weight:700;font-size:9.5pt;color:var(--document-primary, #102747);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(adapted.project.name)}</div>`, 36, undefined, undefined, inset, Math.round((width - inset * 2) * 0.68)),
        object(`${pageId}-header-meta`, `<div style="text-align:right;font-size:8.5pt;color:#5B6B85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${rightMeta}</div>`, 37, undefined, undefined, inset + Math.round((width - inset * 2) * 0.68), Math.round((width - inset * 2) * 0.32)),
        shape(`${pageId}-rule`, inset, 58, width - inset * 2, 2.5, "var(--document-accent, #F5C542)"),
      ].join("");
      const partBanner = index === 0
        ? `<div class="br-part-banner" style="position:absolute;left:${inset}px;top:72px;width:${width - inset * 2}px;z-index:2;">PART I &mdash; PROJECT BRIEF &amp; SCOPE</div>`
        : "";
      const marginDeco = deco?.marginHtml || "";
      const bottomDeco = includeBottomDoodles && deco?.bottomHtml ? deco.bottomHtml : "";
      const foot = appearance?.showFooter === false ? "" : [
        object(`${pageId}-footer-note`, `<div style="font-size:8pt;color:#5B6B85">Extract what is stated. Expose what is uncertain. Never invent what is missing.</div>`, height - 48, undefined, undefined, inset, width - inset * 2 - 56),
        ...(appearance?.showPageNumbers === false ? [] : [
          object(`${pageId}-footer`, `<div style="text-align:right;font-weight:700;font-size:9.5pt;color:var(--document-primary, #102747)">${pageNumber}</div>`, height - 50, undefined, undefined, width - inset - 44, 44),
        ]),
      ].join("");
      return studioPage(pageId, "Report page", marginDeco + bottomDeco + head + partBanner + body + foot);
    }
    if (packFrame) {
      const head = appearance?.showHeader === false ? "" : [
        ...(studio ? [shape(`${pageId}-square`, inset, 32, 34, 34, "var(--document-primary)")] : []),
        shape(`${pageId}-rule`, inset, 66, width - inset * 2, 2, "var(--document-primary)"),
        object(`${pageId}-header`, escHtml(adapted.project.name), 39, undefined, undefined, inset + (studio ? 48 : 0), width - inset * 2 - (studio ? 48 : 0)),
      ].join("");
      const number = appearance?.showPageNumbers === false || appearance?.showFooter === false ? "" :
        object(`${pageId}-footer`, `<div style="text-align:right;font-weight:700;color:var(--document-primary, #102747)">${pageNumber}</div>`, height - 50, undefined, undefined, width - inset - 44, 44);
      return studioPage(pageId, studio ? "Studio Report" : "Project content", head + body + number);
    }
    return `<section class="fig-page" data-fig-node-id="${pageId}" data-page-id="${pageId}" data-page-name="Project information"><div class="fig-canvas" style="width:${width}px;height:${height}px;background:#fff;color:#18171c"><div class="fig-node" data-fig-node-id="${pageId}-rule" style="left:0;top:0;width:${width}px;height:4px;background:var(--document-primary)"></div>${object(`${pageId}-header`, escHtml(adapted.project.name), 31)}${body}${object(`${pageId}-footer`, String(pageNumber).padStart(2, "0"), height - 40)}</div></section>`;
  }

  return {
    coverHtml: studioCover,
    gap: blockGap,
    measurementHtml: pageHtml(0, units.map((unit) => object(unit.id, unit.html, 0)).join("")),
    unitIds: units.map((unit) => unit.id),
    measurementUnits: units.map(({ id, heading }) => ({ id, heading })),
    paginate(measurements: MeasuredPart[][]) {
      const gap = blockGap;
      const pages: string[] = [];
      let top = isBrReport ? contentTop + 44 : contentTop;
      let column = 0;
      let objects: string[] = [];
      const fragments = units.flatMap((unit, index) => measurements[index].map((part, offset) => ({
        ...unit, ...part,
        id: offset ? `${unit.id}-continuation-${offset}` : unit.id,
        heading: unit.heading && offset === measurements[index].length - 1,
      })));
      fragments.forEach((unit, index) => {
        const { height } = unit;
        let end = index;
        while (fragments[end]?.heading && end < fragments.length - 1) end += 1;
        const nextHeight = unit.id === "sign-off"
          ? fragments.slice(index + 1).reduce((sum, field) => sum + field.height + gap, 0)
          : fragments.slice(index + 1, end + 1).reduce((sum, field) => sum + field.height + gap, 0);
        if (!Number.isFinite(height) || height + nextHeight > contentBottom - contentTop) {
          throw new Error("A document block exceeds the usable page height.");
        }
        if (objects.length && top + height + nextHeight > contentBottom) {
          column += 1;
          if (column === columns) {
            pages.push(pageHtml(pages.length, objects.join(""), top <= 905));
            objects = [];
            column = 0;
          }
          top = contentTop;
        }
        objects.push(object(unit.id, unit.html, top, height, unit.reqCode, inset + column * (contentWidth + columnGap)));
        top += height + gap;
      });
      if (objects.length) pages.push(pageHtml(pages.length, objects.join(""), top <= 905));
      return pages.join("\n");
    },
  };
}
