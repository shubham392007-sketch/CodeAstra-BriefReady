/** Executed inside the same Chromium document used to measure template fonts. */
export async function measureEditorialBlocks(input: {
  units: Array<{ id: string; heading: boolean }>;
  capacity: number;
  gap: number;
}) {
  await document.fonts.ready;
  let headingHeight = 0;
  return input.units.map(({ id, heading }) => {
    const source = document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`);
    if (!source) throw new Error(`Missing composition object ${id}`);
    const probe = source.cloneNode(false) as HTMLElement;
    source.after(probe);
    try {
      const measure = (html: string) => {
        probe.innerHTML = html;
        return { html, height: Math.ceil(Number.parseFloat(getComputedStyle(probe).height)) };
      };
      const original = measure(source.innerHTML);
      // A very long heading may continue, but its final fragment must leave
      // room for the first lines of the following object.
      const reserve = heading ? 72 : 0;
      const fragmentLimit = input.capacity - reserve;
      const firstLimit = fragmentLimit - headingHeight;
      let parts = [original];

      if (original.height > firstLimit) {
        const root = source.firstElementChild;
        const table = root instanceof HTMLTableElement && root.tBodies.length === 1 ? root : null;
        const list = root instanceof HTMLOListElement || root instanceof HTMLUListElement ? root : null;
        const rows = table ? Array.from(table.tBodies[0].rows) : list ? Array.from(list.children) : [];

        function partition(count: number, fragment: (start: number, end: number) => string, initialLimit = firstLimit) {
          const result: Array<{ html: string; height: number }> = [];
          let start = 0;
          while (start < count) {
            const limit = result.length ? fragmentLimit : initialLimit;
            let low = start + 1;
            let high = count;
            let next = start;
            let selected: ReturnType<typeof measure> | undefined;
            while (low <= high) {
              const end = Math.floor((low + high) / 2);
              const candidate = measure(fragment(start, end));
              if (candidate.height <= limit) {
                selected = candidate;
                next = end;
                low = end + 1;
              } else {
                high = end - 1;
              }
            }
            if (!selected) return null;
            result.push(selected);
            start = next;
          }
          return result;
        }

        const rowParts = rows.length ? partition(rows.length, (start, end) => {
          if (table) {
            const fragment = table.cloneNode(true) as HTMLTableElement;
            fragment.tBodies[0].replaceChildren(...rows.slice(start, end).map((row) => row.cloneNode(true)));
            return fragment.outerHTML;
          }
          const fragment = list!.cloneNode(false) as HTMLElement;
          if (fragment instanceof HTMLOListElement) {
            fragment.start = (list as HTMLOListElement).start + start;
          }
          fragment.append(...rows.slice(start, end).map((row) => row.cloneNode(true)));
          return fragment.outerHTML;
        }) : null;

        if (rowParts) {
          parts = rowParts;
        } else {
          function tokens(element: Element, granular = false) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const boundaries: Array<{ node: Text; offset: number }> = [];
            for (let item = walker.nextNode(); item; item = walker.nextNode()) {
              const node = item as Text;
              if (!boundaries.length) boundaries.push({ node, offset: 0 });
              if (granular) {
                const SegmenterCtor = (
                  Intl as unknown as {
                    Segmenter?: new (
                      locales?: string | string[],
                      options?: { granularity: "grapheme" | "word" | "sentence" }
                    ) => {
                      segment(input: string): Iterable<{ index: number; segment: string }>;
                    };
                  }
                ).Segmenter;
                if (SegmenterCtor) {
                  for (const segment of new SegmenterCtor(undefined, { granularity: "grapheme" }).segment(node.data)) {
                    boundaries.push({ node, offset: segment.index + segment.segment.length });
                  }
                } else {
                  let offset = 0;
                  for (const ch of node.data) {
                    offset += ch.length;
                    boundaries.push({ node, offset });
                  }
                }
                continue;
              }
              for (const token of node.data.matchAll(/\S+\s*|\s+/gu)) {
                boundaries.push({ node, offset: token.index + token[0].length });
              }
            }
            return boundaries;
          }
          function slice(element: Element, boundaries: ReturnType<typeof tokens>, start: number, end: number) {
            if (end <= start) return "";
            const range = document.createRange();
            range.setStart(boundaries[start].node, boundaries[start].offset);
            range.setEnd(boundaries[end].node, boundaries[end].offset);
            let contents: Node = range.cloneContents();
            let parent = range.commonAncestorContainer;
            if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentNode!;
            while (parent !== element) {
              const wrapper = parent.cloneNode(false);
              wrapper.appendChild(contents);
              contents = wrapper;
              parent = parent.parentNode!;
            }
            const fragment = document.createElement("div");
            fragment.appendChild(contents);
            return fragment.innerHTML;
          }
          if (rows.length) {
            parts = [];
            rows.forEach((row, index) => {
              const fields = table ? Array.from((row as HTMLTableRowElement).cells) : [row];
              const ranges = fields.map((field) => tokens(field));
              const tokenCount = Math.max(0, ...ranges.map((range) => range.length - 1));
              const emit = (start: number, end: number) => {
                const record = row.cloneNode(true) as HTMLElement;
                const targets = table ? Array.from((record as HTMLTableRowElement).cells) : [record];
                targets.forEach((target, i) => {
                  if (ranges[i].length) target.innerHTML = slice(fields[i], ranges[i], start, Math.min(end, ranges[i].length - 1));
                });
                if (table) {
                  const fragment = table.cloneNode(true) as HTMLTableElement;
                  fragment.tBodies[0].replaceChildren(record);
                  return fragment.outerHTML;
                }
                const fragment = list!.cloneNode(false) as HTMLElement;
                if (fragment instanceof HTMLOListElement) fragment.start = (list as HTMLOListElement).start + index;
                if (start > 0) record.style.listStyleType = "none";
                fragment.append(record);
                return fragment.outerHTML;
              };
              const limit = parts.length ? fragmentLimit : firstLimit;
              const whole = measure(emit(0, tokenCount));
              const records = whole.height <= limit ? [whole] : partition(tokenCount, emit, limit);
              if (!records?.length) throw new Error(`Could not fit a record fragment for ${id}.`);
              parts.push(...records);
            });
          } else {
            const splitText = (boundaries: ReturnType<typeof tokens>) =>
              partition(boundaries.length - 1, (start, end) => slice(source, boundaries, start, end));
            const textParts = splitText(tokens(source)) ?? splitText(tokens(source, true));
            if (!textParts) throw new Error(`Could not fit a content fragment for ${id}.`);
            parts = textParts;
          }
        }
      }
      const lastHeight = parts[parts.length - 1].height + input.gap;
      headingHeight = heading ? (parts.length === 1 ? headingHeight : 0) + lastHeight : 0;
      return parts;
    } finally {
      probe.remove();
    }
  });
}
