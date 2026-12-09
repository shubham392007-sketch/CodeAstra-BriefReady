export interface DocumentStatistics {
  totalWords: number;
  charsWithSpaces: number;
  charsWithoutSpaces: number;
  selectedWords: number;
}

export interface FindMatchItem {
  id: string;
  pageIndex: number;
  instanceId: string;
  nodeId: string;
  isUserElement: boolean;
  startOffsetInRegion: number;
  length: number;
  preview: string;
}

export interface ReplacedRegionDelta {
  pageIndex: number;
  instanceId: string;
  nodeId: string;
  isUserElement: boolean;
  beforeHtml: string;
  beforeText: string;
  afterHtml: string;
  afterText: string;
}

export function stripFindHighlightsFromHtml(html: string): string {
  return html.replace(/<mark\b[^>]*data-find-match="true"[^>]*>([\s\S]*?)<\/mark>/gi, "$1");
}

export function clearFindHighlightsInShadow(shadow: ShadowRoot | null): void {
  if (!shadow) return;
  const marks = shadow.querySelectorAll('mark[data-find-match="true"]');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function computeDocumentStats(
  shadow: ShadowRoot | null,
  selectedText = ""
): DocumentStatistics {
  if (!shadow) {
    return {
      totalWords: 0,
      charsWithSpaces: 0,
      charsWithoutSpaces: 0,
      selectedWords: countWords(selectedText),
    };
  }
  const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
  let totalWords = 0;
  let charsWithSpaces = 0;
  let charsWithoutSpaces = 0;

  pages.forEach((pageEl) => {
    const editables = pageEl.querySelectorAll<HTMLElement>(
      '[data-editable="true"]:not([data-fig-node-id="5:128"])'
    );
    editables.forEach((el) => {
      const txt = (el.innerText ?? el.textContent ?? "").replace(/\u00A0/g, " ");
      const trimmed = txt.trim();
      if (!trimmed) return;
      totalWords += countWords(trimmed);
      charsWithSpaces += trimmed.length;
      charsWithoutSpaces += trimmed.replace(/\s+/g, "").length;
    });
  });

  return {
    totalWords,
    charsWithSpaces,
    charsWithoutSpaces,
    selectedWords: countWords(selectedText),
  };
}

function buildSearchRegex(
  query: string,
  opts: { matchCase: boolean; wholeWord: boolean }
): RegExp | null {
  if (!query) return null;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = opts.wholeWord ? `\\b${escaped}\\b` : escaped;
  return new RegExp(pattern, opts.matchCase ? "g" : "gi");
}

const BLOCK_CONTAINER_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "LI",
  "TD",
  "TH",
  "BLOCKQUOTE",
  "PRE",
  "CAPTION",
  "DT",
  "DD",
  "FIGCAPTION",
]);

interface TextSegment {
  node: Text;
  blockStart: number;
  blockEnd: number;
  regionStart: number;
  value: string;
}

interface LogicalBlockGroup {
  blockEl: HTMLElement;
  text: string;
  segments: TextSegment[];
}

function getLogicalBlockAncestor(node: Text, region: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = node.parentElement;
  while (cur && cur !== region) {
    if (BLOCK_CONTAINER_TAGS.has(cur.tagName)) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return region;
}

function collectLogicalBlockGroups(region: HTMLElement): LogicalBlockGroup[] {
  const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
  const groups: LogicalBlockGroup[] = [];
  const groupByEl = new Map<HTMLElement, LogicalBlockGroup>();
  let regionCursor = 0;
  let n: Node | null;

  while ((n = walker.nextNode())) {
    const tNode = n as Text;
    const val = tNode.nodeValue || "";
    if (!val.length) continue;

    const blockEl = getLogicalBlockAncestor(tNode, region);
    let grp = groupByEl.get(blockEl);
    if (!grp) {
      grp = { blockEl, text: "", segments: [] };
      groupByEl.set(blockEl, grp);
      groups.push(grp);
    }
    const blockStart = grp.text.length;
    grp.text += val;
    grp.segments.push({
      node: tNode,
      blockStart,
      blockEnd: grp.text.length,
      regionStart: regionCursor,
      value: val,
    });
    regionCursor += val.length;
  }

  return groups;
}

function pruneEmptyInlineAncestors(node: Node, stopAt: HTMLElement): void {
  let cur: Node | null = node;
  while (cur && cur !== stopAt) {
    const parent: Node | null = cur.parentNode;
    if (
      cur.nodeType === Node.TEXT_NODE &&
      (!cur.nodeValue || cur.nodeValue.length === 0)
    ) {
      parent?.removeChild(cur);
      cur = parent;
      continue;
    }
    if (
      cur.nodeType === Node.ELEMENT_NODE &&
      cur.childNodes.length === 0 &&
      !BLOCK_CONTAINER_TAGS.has((cur as HTMLElement).tagName) &&
      (cur as HTMLElement).tagName !== "BR"
    ) {
      parent?.removeChild(cur);
      cur = parent;
      continue;
    }
    break;
  }
}

function replaceBlockRange(
  segments: TextSegment[],
  matchStart: number,
  matchEnd: number,
  replacement: string,
  stopAt: HTMLElement
): boolean {
  let appliedReplacement = false;
  for (const seg of segments) {
    if (seg.blockEnd <= matchStart || seg.blockStart >= matchEnd) continue;
    const localStart = Math.max(0, matchStart - seg.blockStart);
    const localEnd = Math.min(seg.value.length, matchEnd - seg.blockStart);
    const currentVal = seg.node.nodeValue ?? "";
    const before = currentVal.slice(0, localStart);
    const after = currentVal.slice(localEnd);
    const inserted = appliedReplacement ? "" : replacement;
    appliedReplacement = true;
    const nextVal = before + inserted + after;
    seg.node.nodeValue = nextVal;
    seg.value = nextVal;
    if (nextVal.length === 0) {
      pruneEmptyInlineAncestors(seg.node, stopAt);
    }
  }
  return appliedReplacement;
}

function highlightRegionTextNodes(
  region: HTMLElement,
  regex: RegExp,
  activeMatchId: string | null,
  pageIdx: number,
  instanceId: string,
  nodeId: string,
  isUserElement: boolean,
  outMatches: FindMatchItem[]
): void {
  const groups = collectLogicalBlockGroups(region);

  for (const grp of groups) {
    regex.lastIndex = 0;
    const blockHits: Array<{
      start: number;
      end: number;
      text: string;
      matchId: string;
      regionStart: number;
    }> = [];
    let m: RegExpExecArray | null;
    while ((m = regex.exec(grp.text)) !== null) {
      if (m[0].length === 0) break;
      const mStart = m.index;
      const mEnd = mStart + m[0].length;
      const firstSeg = grp.segments.find(
        (s) => s.blockEnd > mStart && s.blockStart <= mStart
      );
      const regionOffset = firstSeg
        ? firstSeg.regionStart + (mStart - firstSeg.blockStart)
        : mStart;
      const matchId = `m_${pageIdx}_${instanceId}_${regionOffset}`;
      blockHits.push({
        start: mStart,
        end: mEnd,
        text: m[0],
        matchId,
        regionStart: regionOffset,
      });
      outMatches.push({
        id: matchId,
        pageIndex: pageIdx,
        instanceId,
        nodeId,
        isUserElement,
        startOffsetInRegion: regionOffset,
        length: m[0].length,
        preview: m[0],
      });
    }

    if (blockHits.length === 0) continue;

    // Slice each Text node according to overlapping blockHits
    for (const seg of grp.segments) {
      const overlapping = blockHits.filter(
        (h) => h.end > seg.blockStart && h.start < seg.blockEnd
      );
      if (overlapping.length === 0) continue;

      const frag = document.createDocumentFragment();
      let cursor = 0;
      const val = seg.value;
      for (const hit of overlapping) {
        const localStart = Math.max(0, hit.start - seg.blockStart);
        const localEnd = Math.min(val.length, hit.end - seg.blockStart);
        if (localStart > cursor) {
          frag.appendChild(
            document.createTextNode(val.slice(cursor, localStart))
          );
        }
        const mark = document.createElement("mark");
        mark.setAttribute("data-find-match", "true");
        mark.setAttribute("data-find-id", hit.matchId);
        if (hit.matchId === activeMatchId) {
          mark.setAttribute("data-find-active", "true");
        }
        mark.textContent = val.slice(localStart, localEnd);
        frag.appendChild(mark);
        cursor = localEnd;
      }
      if (cursor < val.length) {
        frag.appendChild(document.createTextNode(val.slice(cursor)));
      }
      seg.node.parentNode?.replaceChild(frag, seg.node);
    }
  }
}

export function findAndHighlightMatches(
  shadow: ShadowRoot | null,
  query: string,
  opts: { matchCase: boolean; wholeWord: boolean },
  activeMatchId: string | null = null
): FindMatchItem[] {
  clearFindHighlightsInShadow(shadow);
  if (!shadow || !query) return [];
  const regex = buildSearchRegex(query, opts);
  if (!regex) return [];

  const matches: FindMatchItem[] = [];
  const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
  pages.forEach((pageEl, pageIdx) => {
    const editables = pageEl.querySelectorAll<HTMLElement>(
      '[data-editable="true"]:not([data-fig-node-id="5:128"])'
    );
    editables.forEach((el) => {
      const instanceId = el.getAttribute("data-instance-id") || "";
      const nodeId = el.getAttribute("data-fig-node-id") || "";
      const isUserElement = el.getAttribute("data-user-element") === "true";
      highlightRegionTextNodes(
        el,
        regex,
        activeMatchId,
        pageIdx,
        instanceId,
        nodeId,
        isUserElement,
        matches
      );
    });
  });

  return matches;
}

export function replaceSingleMatchInShadow(
  shadow: ShadowRoot | null,
  match: FindMatchItem,
  replacement: string
): ReplacedRegionDelta | null {
  if (!shadow) return null;
  const pageEl = shadow.querySelectorAll<HTMLElement>("section.fig-page")[match.pageIndex];
  if (!pageEl) return null;
  const region = pageEl.querySelector<HTMLElement>(
    `[data-instance-id="${match.instanceId}"]`
  );
  if (!region) return null;

  clearFindHighlightsInShadow(shadow);
  const beforeHtml = stripFindHighlightsFromHtml(region.innerHTML);
  const beforeText = region.innerText ?? region.textContent ?? "";

  const groups = collectLogicalBlockGroups(region);
  let replaced = false;
  for (const grp of groups) {
    const firstSeg = grp.segments.find(
      (s) =>
        match.startOffsetInRegion >= s.regionStart &&
        match.startOffsetInRegion < s.regionStart + s.value.length
    );
    if (!firstSeg) continue;
    const matchStartInBlock =
      firstSeg.blockStart + (match.startOffsetInRegion - firstSeg.regionStart);
    const matchEndInBlock = matchStartInBlock + match.length;
    replaced = replaceBlockRange(
      grp.segments,
      matchStartInBlock,
      matchEndInBlock,
      replacement,
      grp.blockEl
    );
    break;
  }

  if (!replaced) return null;
  const afterHtml = stripFindHighlightsFromHtml(region.innerHTML);
  const afterText = region.innerText ?? region.textContent ?? "";
  return {
    pageIndex: match.pageIndex,
    instanceId: match.instanceId,
    nodeId: match.nodeId,
    isUserElement: match.isUserElement,
    beforeHtml,
    beforeText,
    afterHtml,
    afterText,
  };
}

export function replaceAllMatchesInShadow(
  shadow: ShadowRoot | null,
  query: string,
  replacement: string,
  opts: { matchCase: boolean; wholeWord: boolean }
): { count: number; deltas: ReplacedRegionDelta[] } {
  if (!shadow || !query) return { count: 0, deltas: [] };
  const regex = buildSearchRegex(query, opts);
  if (!regex) return { count: 0, deltas: [] };

  clearFindHighlightsInShadow(shadow);
  const deltas: ReplacedRegionDelta[] = [];
  let totalCount = 0;

  const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
  pages.forEach((pageEl, pageIdx) => {
    const editables = pageEl.querySelectorAll<HTMLElement>(
      '[data-editable="true"]:not([data-fig-node-id="5:128"])'
    );
    editables.forEach((region) => {
      const beforeHtml = stripFindHighlightsFromHtml(region.innerHTML);
      const beforeText = region.innerText ?? region.textContent ?? "";

      const groups = collectLogicalBlockGroups(region);
      let regionChanged = false;

      for (const grp of groups) {
        regex.lastIndex = 0;
        const hits: Array<{ start: number; end: number }> = [];
        let m: RegExpExecArray | null;
        while ((m = regex.exec(grp.text)) !== null) {
          if (m[0].length === 0) break;
          hits.push({ start: m.index, end: m.index + m[0].length });
        }
        if (hits.length === 0) continue;

        // Replace from end to start so earlier block offsets stay valid
        for (let i = hits.length - 1; i >= 0; i--) {
          const hit = hits[i];
          if (
            replaceBlockRange(
              grp.segments,
              hit.start,
              hit.end,
              replacement,
              grp.blockEl
            )
          ) {
            totalCount += 1;
            regionChanged = true;
          }
        }
      }

      if (regionChanged) {
        deltas.push({
          pageIndex: pageIdx,
          instanceId: region.getAttribute("data-instance-id") || "",
          nodeId: region.getAttribute("data-fig-node-id") || "",
          isUserElement: region.getAttribute("data-user-element") === "true",
          beforeHtml,
          beforeText,
          afterHtml: stripFindHighlightsFromHtml(region.innerHTML),
          afterText: region.innerText ?? region.textContent ?? "",
        });
      }
    });
  });

  return { count: totalCount, deltas };
}
