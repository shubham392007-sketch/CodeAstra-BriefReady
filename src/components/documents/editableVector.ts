import { chartSvg, type ChartSeries } from "./nativeElements";
import type { GraphicVectorItem } from "./designLibraryCatalog";

type Paint = "fill" | "stroke" | "stop-color";
export interface VectorProperties {
  channels: Array<{ id: string; paint: Paint; color: string }>;
  strokeWidth: number | null;
  lineStyle: string;
  opacity: number;
  flipX: boolean;
  flipY: boolean;
  chart?: ChartSeries;
  source?: { id: string; author: string; license: string; url: string };
}

export type VectorChange =
  | { type: "paint"; id: string; color: string }
  | { type: "strokeWidth"; value: number }
  | { type: "lineStyle"; value: string }
  | { type: "opacity"; value: number }
  | { type: "flipX" | "flipY" }
  | { type: "chart"; chart: ChartSeries };

const drawable = "path,rect,circle,ellipse,line,polyline,polygon,text,tspan";
const attr = (paint: Paint) => "data-vector-" + paint;

function parseSvg(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const node = template.content.firstElementChild;
  if (!node || node.localName !== "svg") throw new Error("This catalog asset is not a vector.");
  return node as SVGSVGElement;
}

function normalizePaint(svg: SVGSVGElement, base: string) {
  const initial = { fill: base, stroke: "none", color: base };
  const ids = new Map<string, string>();
  function walk(node: SVGElement, inherited: typeof initial) {
    const color = node.style.color || node.getAttribute("color") || inherited.color;
    const valueFor = (key: "fill" | "stroke") => {
      const value = node.style.getPropertyValue(key) || node.getAttribute(key) || inherited[key];
      return value === "inherit" ? inherited[key] : value;
    };
    const next = { color: color === "currentColor" || color === "inherit" ? inherited.color : color, fill: valueFor("fill"), stroke: valueFor("stroke") };
    const paints: Paint[] = node.closest("mask, clipPath") ? [] : node.localName === "stop" ? ["stop-color"] : node.matches(drawable) ? ["fill", "stroke"] : [];
    for (const paint of paints) {
      let value = paint === "stop-color" ? node.style.stopColor || node.getAttribute("stop-color") || "#000000" : next[paint];
      if (value.toLowerCase() === "currentcolor") value = next.color;
      if (paint === "fill" && node.localName === "line") continue;
      if (!value || /^(?:none|transparent|url\()/i.test(value)) continue;
      node.style.removeProperty(paint);
      node.setAttribute(paint, value);
      const key = paint + ":" + value.toLowerCase();
      if (!ids.has(key)) ids.set(key, paint + "-" + ids.size);
      node.setAttribute(attr(paint), ids.get(key)!);
    }
    for (const child of node.children) if (child.namespaceURI === svg.namespaceURI) walk(child as SVGElement, next);
  }
  walk(svg, initial);
}

function scopeIds(svg: SVGSVGElement, instanceId: string) {
  const ids = new Map<string, string>();
  svg.querySelectorAll("[id]").forEach((node, i) => {
    const id = instanceId + "-asset-" + i;
    ids.set(node.id, id);
    node.id = id;
  });
  for (const node of [svg, ...svg.querySelectorAll("*")]) {
    for (const attribute of node.getAttributeNames()) {
      const value = node.getAttribute(attribute)!;
      const next = value.replace(/url\(\s*["']?#([^)"'\s]+)["']?\s*\)/g, (match, id: string) =>
        ids.has(id) ? "url(#" + ids.get(id) + ")" : match);
      if (next !== value) node.setAttribute(attribute, next);
      else if ((attribute === "href" || attribute === "xlink:href") && value.startsWith("#") && ids.has(value.slice(1))) {
        node.setAttribute(attribute, "#" + ids.get(value.slice(1)));
      }
    }
  }
}

export function prepareEditableVector(html: string, instanceId: string, color = "#231f20", provenance?: GraphicVectorItem["provenance"]) {
  const svg = parseSvg(html);
  if (!svg.hasAttribute("data-native-vector")) normalizePaint(svg, color);
  svg.setAttribute("data-native-vector", "true");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.style.display = "block";
  if (provenance) {
    svg.dataset.sourceId = provenance.sourceId;
    svg.dataset.sourceAuthor = provenance.author;
    svg.dataset.sourceLicense = provenance.license;
    svg.dataset.sourceLicenseUrl = provenance.licenseUrl;
  }
  scopeIds(svg, instanceId);
  return svg.outerHTML;
}

const paintKinds: Paint[] = ["fill", "stroke", "stop-color"];

function toHex(color: string) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "#231f20";
  context.fillStyle = "#231f20";
  context.fillStyle = color;
  const resolved = context.fillStyle;
  if (/^#[a-f0-9]{6}$/i.test(resolved)) return resolved;
  const rgb = resolved.match(/[\d.]+/g)?.slice(0, 3);
  return rgb?.length === 3 ? "#" + rgb.map((value) => Math.round(Number(value)).toString(16).padStart(2, "0")).join("") : "#231f20";
}

export function readVectorProperties(root: HTMLElement | undefined | null): VectorProperties | undefined {
  const svg = root?.querySelector<SVGSVGElement>("svg[data-native-vector]");
  if (!svg) return;
  const channels = new Map<string, VectorProperties["channels"][number]>();
  for (const paint of paintKinds) {
    for (const node of svg.querySelectorAll("[" + attr(paint) + "]")) {
      const id = node.getAttribute(attr(paint))!;
      if (!channels.has(id)) channels.set(id, { id, paint, color: toHex(node.getAttribute(paint) || "#231f20") });
    }
  }
  const stroke = svg.querySelector("[data-vector-stroke]");
  let chart: ChartSeries | undefined;
  try { if (svg.dataset.chart) chart = JSON.parse(svg.dataset.chart) as ChartSeries; } catch { /* old or malformed chart metadata */ }
  return {
    channels: [...channels.values()],
    strokeWidth: stroke ? Number.parseFloat(getComputedStyle(stroke).strokeWidth) || 1 : null,
    lineStyle: svg.dataset.lineStyle ?? "original",
    opacity: Number(svg.getAttribute("opacity") ?? 1),
    flipX: svg.dataset.flipX === "true", flipY: svg.dataset.flipY === "true", chart,
    source: svg.dataset.sourceId ? {
      id: svg.dataset.sourceId, author: svg.dataset.sourceAuthor ?? "",
      license: svg.dataset.sourceLicense ?? "", url: svg.dataset.sourceLicenseUrl ?? "",
    } : undefined,
  };
}

export function changeVector(svg: SVGSVGElement, change: VectorChange, instanceId: string) {
  if (change.type === "chart") {
    const replacement = parseSvg(prepareEditableVector(chartSvg(change.chart), instanceId));
    for (const key of ["flipX", "flipY"] as const) if (svg.dataset[key]) replacement.dataset[key] = svg.dataset[key];
    const opacity = svg.getAttribute("opacity");
    if (opacity) replacement.setAttribute("opacity", opacity);
    replacement.style.transform = svg.style.transform;
    svg.replaceWith(replacement);
    return;
  }
  if (change.type === "paint" && /^#[0-9a-f]{6}$/i.test(change.color)) {
    const beforeColors = new Set<string>();
    for (const paint of paintKinds) {
      const nodes = svg.querySelectorAll("[" + attr(paint) + '="' + CSS.escape(change.id) + '"]');
      for (const node of nodes) {
        beforeColors.add((node.getAttribute(paint) ?? "").toLowerCase());
        node.setAttribute(paint, change.color);
      }
    }
    if (svg.dataset.chart) {
      const chart = JSON.parse(svg.dataset.chart) as ChartSeries;
      chart.palette = chart.palette.map((color) => beforeColors.has(color.toLowerCase()) ? change.color : color);
      svg.dataset.chart = JSON.stringify(chart);
    }
  } else if (change.type === "opacity") {
    svg.setAttribute("opacity", String(Math.max(0, Math.min(1, change.value))));
  } else if (change.type === "flipX" || change.type === "flipY") {
    svg.dataset[change.type] = String(svg.dataset[change.type] !== "true");
    svg.style.transform = "scale(" + (svg.dataset.flipX === "true" ? -1 : 1) + "," + (svg.dataset.flipY === "true" ? -1 : 1) + ")";
  } else if (change.type === "strokeWidth" || change.type === "lineStyle") {
    const dashes: Record<string, string> = { solid: "none", dashed: "8 5", dotted: "1 4" };
    for (const part of svg.querySelectorAll("[data-vector-stroke]")) {
      if (change.type === "strokeWidth") part.setAttribute("stroke-width", String(Math.max(0.1, Math.min(24, change.value))));
      else if (dashes[change.value]) part.setAttribute("stroke-dasharray", dashes[change.value]);
    }
    if (change.type === "lineStyle") svg.dataset.lineStyle = change.value;
  }
}
