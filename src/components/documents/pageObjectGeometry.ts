import type { VisualElementGeometryDto } from "@/lib/documentsApi";

function number(value: string, fallback: number) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function readObjectGeometry(el: HTMLElement): VisualElementGeometryDto {
  const style = el.style;
  return {
    x: number(style.left, 0),
    y: number(style.top, 0),
    width: number(style.width, el.offsetWidth),
    height: number(style.height || style.minHeight, el.offsetHeight),
    zIndex: number(style.zIndex, 1),
    rotation: number(/rotate\((-?[\d.]+)deg\)/.exec(style.transform)?.[1] ?? "", 0),
  };
}

export function applyObjectGeometry(el: HTMLElement, g: VisualElementGeometryDto) {
  const px = (value: number) => `${Math.round(value * 100) / 100}px`;
  el.style.left = px(g.x);
  el.style.top = px(g.y);
  el.style.width = px(g.width);
  if (el.dataset.editable === "true") el.style.minHeight = px(g.height);
  else el.style.height = px(g.height);
  el.style.zIndex = String(g.zIndex);
  el.style.transform = g.rotation ? `rotate(${g.rotation}deg)` : "";
}

const textProperties = [
  "color", "font-family", "font-size", "font-style", "font-weight", "line-height",
  "letter-spacing", "text-align", "text-transform", "white-space", "overflow-wrap",
];

// Retain the template's selector ancestry without retaining its containing blocks.
export function getObjectSurface(page: HTMLElement) {
  return page.querySelector<HTMLElement>(":scope > .fig-canvas") ?? page;
}

export function getObjectScale(page: HTMLElement) {
  const surface = getObjectSurface(page);
  const width = number(getComputedStyle(surface).width, surface.offsetWidth);
  return width ? surface.getBoundingClientRect().width / width : 1;
}

export function promotePageObjects(page: HTMLElement) {
  if (page.dataset.canvasMode === "true") return;
  const surface = getObjectSurface(page);
  const scale = getObjectScale(page);
  const bounds = surface.getBoundingClientRect();
  const objects = [...page.querySelectorAll<HTMLElement>('[data-representable="true"]')];
  const entries = objects.map((object, order) => {
    const style = getComputedStyle(object);
    const rect = object.getBoundingClientRect();
    const paint = textProperties.map((prop) => [prop, style.getPropertyValue(prop)] as const);
    const shell = object.ownerDocument.createDocumentFragment();
    const ancestorStack: HTMLElement[] = [];
    for (let parent = object.parentElement; parent && parent !== page && parent !== surface; parent = parent.parentElement) {
      ancestorStack.unshift(parent);
    }
    let mount: DocumentFragment | HTMLElement = shell;
    for (const parent of ancestorStack) {
      const proxy = object.ownerDocument.createElement(parent.tagName === "SECTION" ? "div" : parent.tagName);
      proxy.className = parent.className;
      proxy.style.cssText = parent.style.cssText;
      proxy.style.setProperty("display", "contents", "important");
      proxy.dataset.canvasAncestor = "true";
      mount.appendChild(proxy);
      mount = proxy;
    }
    const before = readObjectGeometry(object);
    const geometry = {
      x: (rect.left - bounds.left) / scale,
      y: (rect.top - bounds.top) / scale,
      width: before.rotation ? before.width : rect.width / scale,
      height: before.rotation ? before.height : rect.height / scale,
      zIndex: number(style.zIndex, 0),
      rotation: before.rotation,
    };
    if (before.rotation) {
      geometry.x += (rect.width / scale - geometry.width) / 2;
      geometry.y += (rect.height / scale - geometry.height) / 2;
    }
    return { object, order, shell, mount, geometry, paint, display: style.display, positioned: style.position === "absolute" };
  }).filter(({ geometry }) => geometry.width > 0 && geometry.height > 0);

  // Deepest objects leave first so an editable child retains its identity.
  for (const { object, mount, positioned } of [...entries].reverse()) {
    if (!positioned) {
      const spacer = object.cloneNode(true) as HTMLElement;
      for (const node of [spacer, ...spacer.querySelectorAll<HTMLElement>("*")]) {
        for (const name of node.getAttributeNames()) {
          if (name === "id" || name.startsWith("data-")) node.removeAttribute(name);
        }
      }
      spacer.setAttribute("aria-hidden", "true");
      spacer.dataset.canvasPlaceholder = "true";
      spacer.style.setProperty("visibility", "hidden", "important");
      object.replaceWith(spacer);
    }
    mount.appendChild(object);
  }
  let zIndex = 0;
  for (const { object, shell, geometry, display, paint } of entries.sort((a, b) =>
    a.geometry.zIndex - b.geometry.zIndex || a.order - b.order)) {
    object.dataset.canvasObject = "true";
    object.style.position = "absolute";
    object.style.boxSizing = "border-box";
    object.style.margin = "0";
    object.style.right = "auto";
    object.style.bottom = "auto";
    if (display === "inline") object.style.display = "block";
    for (const [key, value] of paint) object.style.setProperty(key, value);
    applyObjectGeometry(object, { ...geometry, zIndex: ++zIndex });
    surface.appendChild(shell);
  }
  surface.dataset.canvasSurface = "true";
  page.dataset.canvasMode = "true";
}
