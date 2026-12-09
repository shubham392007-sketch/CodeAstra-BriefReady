export interface SplitOverflowResult {
  fitHtml: string;
  overflowHtml: string | null;
  unsupportedReason?: string;
}

/**
 * Splits an overflowing HTML container at block, list-item, table-row, or
 * sentence/word boundaries using live DOM measurement inside the ShadowRoot.
 */
export function splitOverflowingElementHtml(
  el: HTMLElement,
  maxHeightPx: number
): SplitOverflowResult {
  const safeMax = Math.max(80, maxHeightPx);
  if (el.scrollHeight <= safeMax + 4) {
    return { fitHtml: el.innerHTML, overflowHtml: null };
  }

  const probe = el.cloneNode(false) as HTMLElement;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.pointerEvents = "none";
  probe.style.height = "auto";
  probe.style.minHeight = "0";
  probe.style.maxHeight = "none";
  probe.style.left = el.style.left || "0px";
  probe.style.top = el.style.top || "0px";
  probe.style.width = el.style.width || `${el.clientWidth || 495}px`;

  const parent = el.parentElement;
  if (!parent) {
    return { fitHtml: el.innerHTML, overflowHtml: null };
  }
  parent.appendChild(probe);

  try {
    const blocks = Array.from(el.children) as HTMLElement[];
    if (blocks.length === 0) {
      // Plain text node without block wrappers
      const text = el.textContent || "";
      const split = splitPlainTextToFit(probe, text, safeMax);
      return {
        fitHtml: `<p>${escapeHtml(split.fit)}</p>`,
        overflowHtml: split.overflow ? `<p>${escapeHtml(split.overflow)}</p>` : null,
      };
    }

    const fitNodes: string[] = [];
    const overflowNodes: string[] = [];
    let overflowStarted = false;

    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (overflowStarted) {
        overflowNodes.push(block.outerHTML);
        continue;
      }

      const tag = block.tagName.toLowerCase();
      probe.innerHTML = fitNodes.join("") + block.outerHTML;
      if (probe.scrollHeight <= safeMax) {
        fitNodes.push(block.outerHTML);
        continue;
      }

      // Block does not fit completely. Try sub-splitting!
      if (tag === "ul" || tag === "ol") {
        const listRes = splitListBlock(
          probe,
          fitNodes.join(""),
          block,
          safeMax
        );
        if (listRes.fitHtml) fitNodes.push(listRes.fitHtml);
        if (listRes.overflowHtml) overflowNodes.push(listRes.overflowHtml);
        overflowStarted = true;
      } else if (tag === "table") {
        const tblRes = splitTableBlock(
          probe,
          fitNodes.join(""),
          block as HTMLTableElement,
          safeMax
        );
        if (tblRes.unsupportedReason) {
          return {
            fitHtml: el.innerHTML,
            overflowHtml: null,
            unsupportedReason: tblRes.unsupportedReason,
          };
        }
        if (tblRes.fitHtml) fitNodes.push(tblRes.fitHtml);
        if (tblRes.overflowHtml) overflowNodes.push(tblRes.overflowHtml);
        overflowStarted = true;
      } else if (tag === "p" && fitNodes.length === 0) {
        // Single large paragraph exceeds entire available space -> split by sentences/words
        const text = block.textContent || "";
        const split = splitPlainTextToFit(probe, text, safeMax);
        const clsAttr = block.className ? ` class="${block.className}"` : "";
        const styleAttr = block.getAttribute("style")
          ? ` style="${block.getAttribute("style")}"`
          : "";
        if (split.fit) {
          fitNodes.push(`<p${clsAttr}${styleAttr}>${escapeHtml(split.fit)}</p>`);
        }
        if (split.overflow) {
          overflowNodes.push(
            `<p${clsAttr}${styleAttr}>${escapeHtml(split.overflow)}</p>`
          );
        }
        overflowStarted = true;
      } else {
        // Push entire block to overflow (if fitNodes is still empty, keep at least 1 block to avoid infinite loop)
        if (fitNodes.length === 0) {
          fitNodes.push(block.outerHTML);
        } else {
          overflowNodes.push(block.outerHTML);
          overflowStarted = true;
        }
      }
    }

    return {
      fitHtml: fitNodes.join(""),
      overflowHtml: overflowNodes.length > 0 ? overflowNodes.join("") : null,
    };
  } finally {
    probe.remove();
  }
}

function splitListBlock(
  probe: HTMLElement,
  prefixHtml: string,
  listEl: HTMLElement,
  maxHeightPx: number
): { fitHtml: string | null; overflowHtml: string | null } {
  const tag = listEl.tagName.toLowerCase();
  const items = Array.from(listEl.children).filter(
    (c) => c.tagName.toLowerCase() === "li"
  ) as HTMLElement[];
  const fitItems: string[] = [];
  const overItems: string[] = [];
  let spilled = false;

  for (let i = 0; i < items.length; i++) {
    const li = items[i];
    if (spilled) {
      overItems.push(li.outerHTML);
      continue;
    }
    const candidate = `<${tag}>${fitItems.join("")}${li.outerHTML}</${tag}>`;
    probe.innerHTML = prefixHtml + candidate;
    if (probe.scrollHeight <= maxHeightPx || fitItems.length === 0) {
      fitItems.push(li.outerHTML);
    } else {
      overItems.push(li.outerHTML);
      spilled = true;
    }
  }

  const startAttr =
    tag === "ol" && fitItems.length > 0
      ? ` start="${(Number(listEl.getAttribute("start")) || 1) + fitItems.length}"`
      : "";

  return {
    fitHtml: fitItems.length > 0 ? `<${tag}>${fitItems.join("")}</${tag}>` : null,
    overflowHtml:
      overItems.length > 0 ? `<${tag}${startAttr}>${overItems.join("")}</${tag}>` : null,
  };
}

function splitTableBlock(
  probe: HTMLElement,
  prefixHtml: string,
  tableEl: HTMLTableElement,
  maxHeightPx: number
): { fitHtml: string | null; overflowHtml: string | null; unsupportedReason?: string } {
  const colgroup = tableEl.querySelector("colgroup")?.outerHTML || "";
  const thead = tableEl.querySelector("thead");
  const allRows = Array.from(tableEl.querySelectorAll("tr"));
  if (allRows.length === 0) {
    return { fitHtml: tableEl.outerHTML, overflowHtml: null };
  }

  let headerRowHtml = "";
  let bodyRows: HTMLTableRowElement[] = [];
  if (thead) {
    headerRowHtml = Array.from(thead.querySelectorAll("tr"))
      .map((r) => r.outerHTML)
      .join("");
    bodyRows = allRows.filter((r) => !thead.contains(r));
  } else if (allRows[0].querySelector("th")) {
    headerRowHtml = allRows[0].outerHTML;
    bodyRows = allRows.slice(1);
  } else {
    bodyRows = allRows;
  }

  const tableAttrs = tableEl.getAttribute("style")
    ? ` style="${tableEl.getAttribute("style")}"`
    : "";

  const wrapTable = (rowsHtml: string) =>
    `<table${tableAttrs}>${colgroup}<tbody>${headerRowHtml}${rowsHtml}</tbody></table>`;

  const fitRows: string[] = [];
  const overRows: string[] = [];
  let spilled = false;

  for (let i = 0; i < bodyRows.length; i++) {
    const row = bodyRows[i];
    if (spilled) {
      overRows.push(row.outerHTML);
      continue;
    }
    probe.innerHTML = prefixHtml + wrapTable(fitRows.join("") + row.outerHTML);
    if (probe.scrollHeight <= maxHeightPx) {
      fitRows.push(row.outerHTML);
    } else if (fitRows.length === 0 && !prefixHtml) {
      return {
        fitHtml: tableEl.outerHTML,
        overflowHtml: null,
        unsupportedReason:
          "A single table row exceeds the available page height and cannot be split safely.",
      };
    } else {
      overRows.push(row.outerHTML);
      spilled = true;
    }
  }

  return {
    fitHtml: fitRows.length > 0 ? wrapTable(fitRows.join("")) : null,
    overflowHtml: overRows.length > 0 ? wrapTable(overRows.join("")) : null,
  };
}

function splitPlainTextToFit(
  probe: HTMLElement,
  text: string,
  maxHeightPx: number
): { fit: string; overflow: string } {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { fit: text, overflow: "" };
  let lo = 1;
  let hi = words.length;
  let best = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    probe.innerHTML = `<p>${escapeHtml(words.slice(0, mid).join(" "))}</p>`;
    if (probe.scrollHeight <= maxHeightPx) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return {
    fit: words.slice(0, best).join(" "),
    overflow: words.slice(best).join(" "),
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
