import type { DesignElementTemplate, ElementCategoryId } from "./designLibraryCatalog";

export interface ChartSeries {
  type: "bar" | "line" | "pie" | "donut";
  labels: string[];
  values: number[];
  palette: string[];
}

const ink = "#231f20";
const palettes = {
  "Office": ["#454da4", "#91a9eb", "#edeffc", "#eb793e"],
  "Ocean": ["#17677e", "#4fb1c5", "#e1f5f5", "#ed9c35"],
  "Orchard": ["#36684c", "#82a965", "#edf5df", "#d85e5a"],
  "Editorial": ["#7d3355", "#d2799c", "#fbe9f0", "#7354a5"],
  "Saffron": ["#975023", "#e59839", "#fff1db", "#476a91"],
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const svg = (body: string, width = 240, height = 120) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ' + width + ' ' + height + '">' + body + "</svg>";
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '" rx="' + rx + '"/>';
const path = (d: string, stroke: string, width = 3, dash = "") =>
  '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>";
const circle = (cx: number, cy: number, r: number, fill: string) =>
  '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"/>';

export function chartSvg(chart: ChartSeries) {
  const max = Math.max(1, ...chart.values);
  const total = chart.values.reduce((a, b) => a + b, 0) || 1;
  const width = 320;
  const height = 180;
  const card = rect(0, 0, width, height, "#f4f0e8", 8);
  let body = "";
  const points = chart.values.map((value, i) => [34 + i * 252 / Math.max(1, chart.values.length - 1), 140 - value / max * 114]);
  const label = (x: number, y: number, text: string, anchor = "middle") =>
    '<text x="' + x + '" y="' + y + '" fill="' + ink + '" font-size="10" style="font-family:sans-serif" text-anchor="' + anchor + '">' + escape(text) + "</text>";
  if (chart.type === "bar" || chart.type === "line") {
    body += path("M 24 145 H 306 M 24 28 V 145", "#8592a4", 1);
    if (chart.type === "line") body += path("M " + points.map((p) => p.join(" ")).join(" L "), chart.palette[0], 3);
    chart.values.forEach((_, i) => {
      const [x, y] = points[i];
      body += chart.type === "bar" ? rect(x - 9, y, 18, Math.max(0, 145 - y), chart.palette[i % chart.palette.length], 2)
        : circle(x, y, 4, chart.palette[0]);
      body += label(x, 162, chart.labels[i] ?? "");
    });
  } else {
    let start = -Math.PI / 2;
    // SVG arc commands need two segments for a full circle.
    chart.values.forEach((value, i) => {
      const radians = value / total * Math.PI * 2;
      const finish = start + radians;
      const colour = chart.palette[i % chart.palette.length];
      if (radians >= Math.PI * 2 - 0.00001) body += circle(97, 90, 65, colour);
      else if (radians > 0) {
        const x1 = 97 + 65 * Math.cos(start), y1 = 90 + 65 * Math.sin(start);
        const x2 = 97 + 65 * Math.cos(finish), y2 = 90 + 65 * Math.sin(finish);
        body += '<path fill="' + colour + '" d="M97 90 L' + x1 + " " + y1 + " A65 65 0 " + Number(radians > Math.PI) + " 1 " + x2 + " " + y2 + 'Z"/>';
      }
      body += rect(184, 23 + 17 * i, 10, 10, colour, 2) + label(200, 32 + 17 * i, (chart.labels[i] ?? "") + " " + value, "start");
      start = finish;
    });
    if (chart.type === "donut") {
      // Keep the opening transparent on any page background.
      const slices = body.match(/<(?:circle|path)\b[^>]*\/>/g)?.join("") ?? "";
      body = '<defs><mask id="donut-cut"><rect width="320" height="180" fill="white"/><circle cx="97" cy="90" r="38" fill="black"/></mask></defs><g mask="url(#donut-cut)">'
        + slices + "</g>" + body.replace(/<(?:circle|path)\b[^>]*\/>/g, "");
    }
  }
  return svg(card + body, width, height).replace("<svg ", '<svg data-chart="' + escape(JSON.stringify(chart)) + '" ');
}

type Part = NonNullable<DesignElementTemplate["parts"]>[number];
const text = (x: number, y: number, width: number, label: string, size = 14): Part => ({
  x, y, width, height: size + 8, kind: "textbox", html: "<p>" + escape(label) + "</p>",
  styleProps: { fontSize: size, color: ink, lineHeight: 1.15, compactText: true },
});
const vector = (x: number, y: number, width: number, height: number, body: string): Part =>
  ({ x, y, width, height, kind: "vector", html: svg(body, width, height) });

const blueprint: Record<string, [ElementCategoryId, string, (a: string, b: string) => string]> = {
  hexagon: ["shapes", "Hexagon", (a, b) => '<polygon points="60,4 178,4 234,60 178,116 60,116 6,60" fill="' + a + '" stroke="' + b + '"/>'],
  diamond: ["shapes", "Diamond", (a, b) => '<polygon points="120,4 233,60 120,116 7,60" fill="' + a + '" stroke="' + b + '"/>'],
  starburst: ["shapes", "Starburst", (a, b) => '<polygon points="120,2 138,22 170,12 178,34 217,31 208,53 238,65 207,79 214,101 176,95 165,117 136,100 120,119 102,100 75,117 63,95 25,102 32,79 2,65 32,53 22,31 62,34 71,12 101,22" fill="' + a + '" stroke="' + b + '"/>'],
  capsule: ["shapes", "Rounded capsule", (a) => rect(5, 8, 230, 104, a, 52)],
  ring: ["shapes", "Open ring", (a) => '<ellipse cx="120" cy="60" rx="101" ry="43" fill="none" stroke="' + a + '" stroke-width="20"/>'],
  triangle: ["shapes", "Triangle", (a, b) => '<polygon points="120,5 232,114 8,114" fill="' + a + '" stroke="' + b + '" stroke-width="3"/>'],
  trapezoid: ["shapes", "Trapezoid", (a, b) => '<polygon points="48,10 192,10 230,110 10,110" fill="' + a + '" stroke="' + b + '" stroke-width="3"/>'],
  cross: ["shapes", "Cross", (a) => '<path d="M91 9h58v32h72v38h-72v32H91V79H19V41h72Z" fill="' + a + '"/>'],
  chevron: ["shapes", "Solid chevron", (a, b) => '<path d="M38 9h76l78 51-78 51H38l78-51Z" fill="' + a + '" stroke="' + b + '" stroke-width="3"/>'],
  curve: ["lines", "Curved line", (a) => path("M8 86 Q58 4 120 60 T231 27", a, 4)],
  wave: ["lines", "Wave line", (a) => path("M7 60 C36 8 65 8 94 60 S152 112 181 60 S210 8 233 60", a, 4)],
  diagonal: ["lines", "Diagonal rule", (a) => path("M8 110 L232 10", a, 4)],
  dashed: ["lines", "Dashed rule", (a) => path("M7 61 H233", a, 4, "12 8")],
  dotted: ["lines", "Dotted rule", (a) => path("M7 61 H233", a, 4, "1 9")],
  double: ["lines", "Double rule", (a, b) => path("M9 54 H231", a) + path("M9 66 H231", b)],
  arrow: ["connectors", "Double arrow", (a) => path("M8 60 H232 M27 41 L8 60 L27 79 M213 41 L232 60 L213 79", a, 5)],
  elbow: ["connectors", "Elbow connector", (a) => path("M8 90 H89 Q105 90 105 74 V43 Q105 29 119 29 H230 M213 12 L230 29 L213 46", a, 4)],
  curvedArrow: ["connectors", "Curved arrow", (a) => path("M9 103 Q21 13 117 15 T228 87 M206 73l22 14 3-26", a, 4)],
  connector: ["connectors", "Dashed arrow connector", (a) => path("M15 60 H220", a, 4, "9 7") + path("M203 44 L223 60 L203 76", a, 4)],
  bracket: ["connectors", "Square brackets", (a, b) => path("M54 17 H19 V103 H54", a, 4) + path("M186 17 H221 V103 H186", b, 4)],
  corners: ["borders", "Open corners", (a) => path("M56 10 H10 V43 M184 10 H230 V43 M56 110 H10 V77 M184 110 H230 V77", a, 4)],
  inlay: ["borders", "Inset border", (a, b) => '<rect x="5" y="5" width="230" height="110" rx="10" fill="none" stroke="' + a + '" stroke-width="3"/><rect x="13" y="13" width="214" height="94" rx="6" fill="none" stroke="' + b + '"/>'],
  rule: ["borders", "Top and bottom rules", (a, b) => path("M6 12H234", a, 4) + path("M6 108H234", b, 4)],
  divider: ["borders", "Diamond divider", (a, b) => path("M8 60 H108 M132 60 H232", a, 2) + '<path d="M120 51L129 60 120 69 111 60Z" fill="' + b + '"/>'],
  gradient: ["backgrounds", "Gradient wash", (a, b) => '<defs><linearGradient id="wash"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs>' + rect(0, 0, 240, 120, "url(#wash)")],
  halo: ["backgrounds", "Radial gradient", (a, b) => '<defs><radialGradient id="halo"><stop offset="0" stop-color="' + b + '"/><stop offset="1" stop-color="' + a + '"/></radialGradient></defs>' + rect(0, 0, 240, 120, "url(#halo)")],
  pattern: ["backgrounds", "Dot grid", (a, b) => '<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse">' + rect(0, 0, 16, 16, b) + circle(4, 4, 2, a) + '</pattern></defs>' + rect(0, 0, 240, 120, "url(#dots)")],
  stripes: ["backgrounds", "Diagonal stripe pattern", (a, b) => '<defs><pattern id="stripes" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">' + rect(0, 0, 22, 22, b) + rect(0, 0, 10, 22, a) + '</pattern></defs>' + rect(0, 0, 240, 120, "url(#stripes)")],
  waves: ["backgrounds", "Layered waves", (a, b) => rect(0, 0, 240, 120, b) + '<path d="M0 75Q50 13 100 75T240 70V120H0Z" fill="' + a + '"/>'],
  ribbon: ["accents", "Folded ribbon", (a, b) => '<path d="M9 32h222l-18 28 18 28H9l18-28Z" fill="' + b + '"/>' + rect(26, 23, 188, 70, a, 5)],
  flag: ["accents", "Notched banner", (a, b) => '<path d="M7 24H228L206 60l22 36H7Z" fill="' + a + '"/>' + rect(7, 24, 13, 72, b)],
  label: ["accents", "Outlined label", (a, b) => '<rect x="9" y="28" width="222" height="64" rx="11" fill="' + b + '" stroke="' + a + '" stroke-width="3"/>'],
  badge: ["accents", "Scalloped badge", (a, b) => circle(120, 60, 52, a) + circle(120, 60, 43, b) + circle(120, 60, 36, a)],
  frame: ["frames", "Rounded photo frame", (a, b) => rect(5, 5, 230, 110, a, 12) + rect(13, 13, 214, 94, b, 8) + path("M20 90l50-36 33 19 36-31 73 48", a, 2)],
  arch: ["frames", "Arched picture border", (a, b) => '<path d="M52 113V64a68 60 0 0 1 136 0v49Z" fill="' + b + '" stroke="' + a + '" stroke-width="5"/>'],
  circleFrame: ["frames", "Circular photo frame", (a, b) => '<ellipse cx="120" cy="60" rx="101" ry="55" fill="' + b + '" stroke="' + a + '" stroke-width="5"/>'],
  illustration: ["illustrations", "Abstract skyline", (a, b) => circle(180, 32, 23, b) + path("M6 104h226", a) + rect(12, 58, 42, 46, a, 3) + rect(59, 37, 57, 67, b, 3) + rect(122, 50, 72, 54, a, 3)],
  sprout: ["illustrations", "Botanical sprout", (a, b) => path("M120 110V43", a, 3) + '<path d="M120 68C56 62 52 23 59 18c42 3 60 15 61 50m0 0c63-6 68-44 61-50-42 3-60 15-61 50" fill="' + b + '"/>'],
  progress: ["infographics", "Progress meter", (a, b) => rect(9, 43, 222, 32, b, 16) + rect(9, 43, 154, 32, a, 16) + circle(156, 59, 8, "#fff")],
  indicator: ["infographics", "Segmented indicator", (a, b) => [0, 1, 2, 3, 4, 5].map((i) => rect(8 + i * 39, 47, 32, 26, i < 4 ? a : b, 5)).join("")],
};

const compositeNames = [
  ["header", "Section header"], ["callout", "Callout"], ["quote", "Quotation block"],
  ["timeline", "Timeline"], ["roadmap", "Roadmap"], ["flowchart", "Flowchart"],
  ["process", "Process diagram"], ["comparison", "Comparison table"],
  ["statistics", "Statistics cards"], ["milestone", "Milestones"],
  ["photo-grid", "Photo grid"], ["columns", "Multi-column composition"],
] as const;

function composite(key: string, count: number, colour: string, tint: string): Part[] {
  if (key === "header" || key === "callout" || key === "quote") {
    const heading = key === "header" ? "Section title" : key === "quote" ? "“Quotation”" : "Key point";
    return [vector(0, 0, 300, 78, rect(0, 0, 300, 78, tint, 8) + rect(0, 0, 6, 78, colour, 3)),
      text(16, 10, 264, heading, 17), text(16, 43, 264, key === "quote" ? "Attribution" : "Supporting text", 11)];
  }
  const width = 300 / count;
  if (key === "comparison") {
    return Array.from({ length: count }, (_, i) => {
      const x = i * width;
      return [
        vector(x + 1, 2, width - 2, 25, rect(0, 0, width - 2, 25, tint, 4)),
        text(x + 7, 5, width - 14, "Option " + (i + 1), 13),
        vector(x + 1, 32, width - 2, 43, path("M0 1 H" + (width - 2) + " M0 22 H" + (width - 2) + " M0 42 H" + (width - 2), colour, 1)),
        text(x + 7, 33, width - 14, "Strength", 10),
        text(x + 7, 55, width - 14, "Trade-off", 10),
      ];
    }).flat();
  }
  const diagram = ["timeline", "roadmap", "flowchart", "process", "milestone"].includes(key);
  const items: Part[] = diagram ? [vector(0, 21, 300, 12, path("M14 6 H286", colour, 2))] : [];
  for (let i = 0; i < count; i++) {
    const x = i * width;
    if (diagram) items.push(
      vector(x + width / 2 - 9, 18, 18, 18, circle(9, 9, 8, colour)),
      vector(x + 2, 39, width - 5, 39, rect(0, 0, width - 5, 39, tint, 4)),
    );
    else if (key === "photo-grid") items.push({ ...vector(x + 2, 5, width - 5, 76,
      rect(0, 0, width - 5, 76, tint, 5) + path("M6 60l14-14 10 6 13-17 12 25", colour, 2)),
      kind: "image", styleProps: { frameMask: "rounded", imageFit: "cover" } });
    else items.push(vector(x + 2, 5, width - 5, 76, rect(0, 0, width - 5, 76, tint, 5)));
    const label = key === "statistics" ? String(20 + i * 15) : diagram ? "Step " + (i + 1) : "Column " + (i + 1);
    if (key !== "photo-grid") items.push(text(x + 7, diagram ? 42 : 13, width - 14, label, 12));
    if (key !== "photo-grid") items.push(text(x + 7, diagram ? 61 : 43, width - 14, "Add details", 9));
  }
  return items;
}

export const NATIVE_ELEMENTS: DesignElementTemplate[] = Object.entries(palettes).flatMap(([palette, colors]) => {
  const slug = palette.toLowerCase();
  return [
    ...Object.entries(blueprint).map(([id, [category, label, build]]): DesignElementTemplate => {
      const html = svg(build(colors[0], colors[1]));
      return { id: id + "-" + slug, label: label + " · " + palette, keywords: [id, category, slug], category,
        elementKind: category === "frames" ? "image" : "vector", width: 240, height: 120, html, thumbnail: html,
        ...(category === "frames" ? { styleProps: { frameMask: id === "arch" ? "arch" : id === "circleFrame" ? "circle" : "rounded", imageFit: "cover" } } : {}) };
    }),
    ...compositeNames.flatMap(([id, label]) => (["header", "callout", "quote"].includes(id) ? [1] : [2, 3, 4]).map((count): DesignElementTemplate => {
      const parts = composite(id, count, colors[0], colors[2]);
      const body = parts.map((part) => {
        if (part.kind !== "textbox") return '<svg x="' + part.x + '" y="' + part.y + '" width="' + part.width + '" height="' + part.height + '" viewBox="0 0 ' + part.width + " " + part.height + '">' + part.html.replace(/^<svg[^>]*>|<\/svg>$/g, "") + "</svg>";
        return '<text x="' + part.x + '" y="' + (part.y + (part.styleProps?.fontSize ?? 12)) + '" fill="' + ink + '" font-size="' + part.styleProps?.fontSize + '">' + part.html.replace(/<[^>]+>/g, "") + "</text>";
      }).join("");
      return { id: id + "-" + count + "-" + slug, label: label + (count > 1 ? " " + count : "") + " · " + palette,
        category: ["timeline", "roadmap", "flowchart", "process"].includes(id) ? "diagrams" : id === "photo-grid" ? "frames" : "components",
        keywords: [id, slug, label.toLowerCase()], width: 300, height: 86, elementKind: "component", parts, thumbnail: svg(body, 300, 86) };
    })),
    ...(["bar", "line", "pie", "donut"] as const).map((type): DesignElementTemplate => {
      const html = chartSvg({ type, labels: ["A", "B", "C", "D"], values: [38, 61, 25, 47], palette: colors });
      return { id: type + "-chart-" + slug, label: type[0].toUpperCase() + type.slice(1) + " chart · " + palette, category: "charts",
        keywords: [type, "chart", "data", slug], elementKind: "vector", width: 320, height: 180, html, thumbnail: html };
    }),
    ...([
      ["report-title", "Report title", "Outfit", 30, "700"],
      ["section-deck", "Section introduction", "Inter", 18, "600"],
      ["technical-caption", "Technical caption", "Roboto", 12, "500"],
      ["display-figure", "Display figure", "Outfit", 38, "800"],
    ] as const).map(([id, label, fontFamily, fontSize, fontWeight]): DesignElementTemplate => {
      const content = id === "display-figure" ? "00.0" : label;
      const elementKind = fontSize >= 18 ? "heading" : "textbox";
      return { id: id + "-" + slug, label: label + " · " + palette, category: "typography",
        keywords: [id, label.toLowerCase(), slug, "text"], width: 285, height: fontSize + 18, elementKind,
        html: "<p>" + content + "</p>",
        styleProps: { fontFamily, fontSize, fontWeight, color: colors[0], lineHeight: 1.2, compactText: true },
        thumbnail: svg('<text x="8" y="' + (fontSize + 4) + '" font-family="' + fontFamily + '" font-size="' + fontSize +
          '" font-weight="' + fontWeight + '" fill="' + colors[0] + '">' + content + "</text>", 285, fontSize + 18) };
    }),
  ];
});
