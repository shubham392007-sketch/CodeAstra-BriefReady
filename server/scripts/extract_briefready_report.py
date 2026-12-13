#!/usr/bin/env python3
"""
Extracts BriefReady-round 2 pdf.pdf (39 pages) into a native editable
template pack at server/documents/template-packs/pack_tech_briefready_report/.
- Preserves exact A4 dimensions (594.96 x 841.92 pt -> 793.28 x 1122.56 px at 96 DPI).
- Filters the ~6,200/page background dot-grid primitives into a single locked CSS dot-grid layer.
- Preserves the 8 raster screenshots as editable image objects.
- Converts structural rectangles/rules into native editable shape elements.
- Clusters vector artwork into grouped, deduplicated, sanitized SVG illustrations.
- Reconstructs Type 3, Anton, and DejaVu Sans Mono text into clean editable text boxes.
"""

import hashlib
import html
import json
import math
import os
import re
from pathlib import Path
import pymupdf

PDF_PATH = Path("template-sources/BriefReady-round 2 pdf.pdf")
PACK_DIR = Path("server/documents/template-packs/pack_tech_briefready_report")
ASSETS_DIR = PACK_DIR / "assets"
SCREENSHOTS_DIR = ASSETS_DIR
ILLUSTRATIONS_DIR = ASSETS_DIR / "illustrations"
LAYOUTS_DIR = PACK_DIR / "layouts"
STYLES_DIR = PACK_DIR / "styles"

SCALE = 96.0 / 72.0  # 1.3333333... (PDF pt -> 96 DPI CSS px)

PAGE_LAYOUT_NAMES = {
    1: "Illustrated Report Cover",
    2: "Detailed Table of Contents",
    3: "Part 1: Executive Overview",
    4: "System Architecture & Screenshot",
    5: "Core Capabilities Matrix",
    6: "Pipeline & Extraction Overview",
    7: "Comparison & Benchmark Table",
    8: "Part 2: Document Intelligence",
    9: "Technical Architecture Diagram",
    10: "Workspace & Ingestion View",
    11: "Clarification Engine View",
    12: "Brief Studio View",
    13: "Requirement Extraction Pipeline",
    14: "Evidence Grounding Architecture",
    15: "Part 3: Workflow & Composition",
    16: "Template Gallery View",
    17: "Measured Layout Workflow",
    18: "Multi-Format Export Flow",
    19: "Quality & Validation Gates",
    20: "Illustration & Asset Pipeline",
    21: "Typography & Theme System",
    22: "Two-Column Technical Comparison",
    23: "Requirement Classification Diagram",
    24: "Advanced PDF Editor View",
    25: "State-Transition Diagram",
    26: "Export Centre View",
    27: "Part 4: Engineering & Verification",
    28: "Engineering & System Diagram",
    29: "Security & Access Control",
    30: "Database Schema Diagram",
    31: "Validation Matrix I",
    32: "Version History & Validation View",
    33: "Validation Matrix II",
    34: "Conclusion & Key Outcomes",
    35: "References & Standards",
    36: "Appendix A: API Endpoints",
    37: "Appendix B: Schema & Contracts",
    38: "Appendix C: Verification Evidence",
    39: "Appendix D: Glossary & Notes",
}


def rgb_to_hex(rgb):
    if not rgb:
        return None
    if isinstance(rgb, (int, float)):
        v = max(0, min(255, int(round(rgb * 255))))
        return f"#{v:02x}{v:02x}{v:02x}"
    if len(rgb) >= 3:
        r = max(0, min(255, int(round(rgb[0] * 255))))
        g = max(0, min(255, int(round(rgb[1] * 255))))
        b = max(0, min(255, int(round(rgb[2] * 255))))
        return f"#{r:02x}{g:02x}{b:02x}"
    return None


def int_color_to_hex(c):
    r = (c >> 16) & 0xFF
    g = (c >> 8) & 0xFF
    b = c & 0xFF
    return f"#{r:02x}{g:02x}{b:02x}"


def is_dot_grid_primitive(d):
    rect = d["rect"]
    if rect.width <= 1.7 and rect.height <= 1.7 and d.get("color") is None:
        fill = rgb_to_hex(d.get("fill"))
        if fill in ("#9aa7ba", "#99a7ba", "#9ba7ba", "#9aa6b9", "#9ba8bb"):
            return True
    return False


def is_simple_rect_or_rule(d):
    items = d.get("items", [])
    if len(items) == 1 and items[0][0] == "re":
        return True
    if len(items) == 1 and items[0][0] == "l":
        p1, p2 = items[0][1], items[0][2]
        if abs(p1.x - p2.x) < 0.35 or abs(p1.y - p2.y) < 0.35:
            return True
    return False


def drawing_to_svg_path(d, ox, oy):
    parts = []
    cur_x = cur_y = sub_x = sub_y = None

    def same_pt(x, y):
        return cur_x is not None and abs(cur_x - x) <= 0.06 and abs(cur_y - y) <= 0.06

    def close_if_returned():
        if sub_x is not None and cur_x is not None and abs(cur_x - sub_x) <= 0.06 and abs(cur_y - sub_y) <= 0.06:
            if parts and parts[-1] != "Z":
                parts.append("Z")

    for item in d.get("items", []):
        op = item[0]
        if op == "l":
            p1, p2 = item[1], item[2]
            x1, y1 = (p1.x - ox) * SCALE, (p1.y - oy) * SCALE
            x2, y2 = (p2.x - ox) * SCALE, (p2.y - oy) * SCALE
            if not same_pt(x1, y1):
                close_if_returned()
                parts.append(f"M{x1:.2f},{y1:.2f}")
                sub_x, sub_y = x1, y1
            parts.append(f"L{x2:.2f},{y2:.2f}")
            cur_x, cur_y = x2, y2
        elif op == "c":
            p1, p2, p3, p4 = item[1], item[2], item[3], item[4]
            x1, y1 = (p1.x - ox) * SCALE, (p1.y - oy) * SCALE
            x2, y2 = (p2.x - ox) * SCALE, (p2.y - oy) * SCALE
            x3, y3 = (p3.x - ox) * SCALE, (p3.y - oy) * SCALE
            x4, y4 = (p4.x - ox) * SCALE, (p4.y - oy) * SCALE
            if not same_pt(x1, y1):
                close_if_returned()
                parts.append(f"M{x1:.2f},{y1:.2f}")
                sub_x, sub_y = x1, y1
            parts.append(f"C{x2:.2f},{y2:.2f} {x3:.2f},{y3:.2f} {x4:.2f},{y4:.2f}")
            cur_x, cur_y = x4, y4
        elif op == "re":
            r = item[1]
            x = (r.x0 - ox) * SCALE
            y = (r.y0 - oy) * SCALE
            w = r.width * SCALE
            h = r.height * SCALE
            parts.append(f"M{x:.2f},{y:.2f} h{w:.2f} v{h:.2f} h{-w:.2f} Z")
            cur_x = cur_y = sub_x = sub_y = None
        elif op == "qu":
            q = item[1]
            pts = [q.ul, q.ur, q.lr, q.ll]
            parts.append(
                f"M{(pts[0].x - ox)*SCALE:.2f},{(pts[0].y - oy)*SCALE:.2f} "
                + " ".join(f"L{(pt.x - ox)*SCALE:.2f},{(pt.y - oy)*SCALE:.2f}" for pt in pts[1:])
                + " Z"
            )
            cur_x = cur_y = sub_x = sub_y = None
    if not parts:
        return ""
    close_if_returned()
    d_attr = " ".join(parts)
    if d.get("closePath") and not d_attr.endswith("Z"):
        d_attr += " Z"

    fill_hex = rgb_to_hex(d.get("fill"))
    stroke_hex = rgb_to_hex(d.get("color"))
    fill_attr = f'fill="{fill_hex}"' if fill_hex else 'fill="none"'
    fill_op = d.get("fill_opacity")
    fill_op_attr = f' fill-opacity="{fill_op:.2f}"' if fill_op is not None and fill_op < 0.99 else ""

    stroke_attr = f' stroke="{stroke_hex}"' if stroke_hex else ' stroke="none"'
    sw = (d.get("width") or 1.0) * SCALE
    sw_attr = f' stroke-width="{sw:.2f}"' if stroke_hex else ""
    stroke_op = d.get("stroke_opacity")
    stroke_op_attr = f' stroke-opacity="{stroke_op:.2f}"' if stroke_op is not None and stroke_op < 0.99 else ""

    dashes = d.get("dashes") or ""
    dash_attr = ""
    if dashes and stroke_hex:
        nums = [float(n) for n in re.findall(r"[\d.]+", str(dashes))]
        if nums and any(n > 0 for n in nums):
            dash_vals = " ".join(f"{n*SCALE:.2f}" for n in nums)
            dash_attr = f' stroke-dasharray="{dash_vals}"'

    linecap = d.get("lineCap")
    cap_attr = ""
    if stroke_hex and isinstance(linecap, (list, tuple)) and linecap:
        cap_map = {0: "butt", 1: "round", 2: "square"}
        cap_attr = f' stroke-linecap="{cap_map.get(linecap[0], "round")}" stroke-linejoin="round"'

    return f'<path d="{d_attr}" {fill_attr}{fill_op_attr}{stroke_attr}{sw_attr}{stroke_op_attr}{dash_attr}{cap_attr}/>'


def cluster_vector_drawings(drawings):
    n = len(drawings)
    if n == 0:
        return []
    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(i, j):
        ri, rj = find(i), find(j)
        if ri != rj:
            parent[ri] = rj

    rects = [d["rect"] for d in drawings]
    pad = 8.0
    for i in range(n):
        ri = rects[i]
        if ri.width > 240 or ri.height > 240:
            continue
        xi0, yi0, xi1, yi1 = ri.x0 - pad, ri.y0 - pad, ri.x1 + pad, ri.y1 + pad
        for j in range(i + 1, n):
            rj = rects[j]
            if rj.width > 240 or rj.height > 240:
                continue
            if not (xi1 < rj.x0 or rj.x1 < xi0 or yi1 < rj.y0 or rj.y1 < yi0):
                union(i, j)

    groups = {}
    for i in range(n):
        r = find(i)
        groups.setdefault(r, []).append(drawings[i])
    return list(groups.values())


def font_group_for_span(font_name):
    fn = (font_name or "").lower()
    if "anton" in fn:
        return "anton"
    if "dejavusansmono" in fn or "mono" in fn:
        return "mono-bold" if "bold" in fn else "mono"
    return "body"


def css_font_for_group(group):
    if group == "anton":
        return "Anton, Impact, sans-serif"
    if group in ("mono", "mono-bold"):
        return "'DejaVu Sans Mono', 'JetBrains Mono', Consolas, monospace"
    return "Inter, 'Plus Jakarta Sans', system-ui, sans-serif"


def extract_text_boxes(page):
    d = page.get_text("dict")
    raw_lines = []
    for block in d.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            if not spans:
                continue
            # Merge adjacent spans on same line with same (font_group, size_r, color, flags_bold)
            merged_spans = []
            for sp in spans:
                txt = sp.get("text", "")
                if not txt:
                    continue
                fg = font_group_for_span(sp.get("font", ""))
                sz = round(sp.get("size", 10.0), 1)
                col = int_color_to_hex(sp.get("color", 0))
                bold = (fg == "mono-bold") or bool(sp.get("flags", 0) & 16)
                if (
                    merged_spans
                    and merged_spans[-1]["fg"] == fg
                    and abs(merged_spans[-1]["size"] - sz) < 0.2
                    and merged_spans[-1]["color"] == col
                    and merged_spans[-1]["bold"] == bold
                ):
                    merged_spans[-1]["text"] += txt
                    merged_spans[-1]["x1"] = max(merged_spans[-1]["x1"], sp["bbox"][2])
                else:
                    merged_spans.append({
                        "fg": fg,
                        "size": sz,
                        "color": col,
                        "bold": bold,
                        "text": txt,
                        "x0": sp["bbox"][0],
                        "y0": sp["bbox"][1],
                        "x1": sp["bbox"][2],
                        "y1": sp["bbox"][3],
                    })
            if not merged_spans:
                continue
            full_text = "".join(s["text"] for s in merged_spans).strip()
            if not full_text:
                continue
            x0 = min(s["x0"] for s in merged_spans)
            y0 = min(s["y0"] for s in merged_spans)
            x1 = max(s["x1"] for s in merged_spans)
            y1 = max(s["y1"] for s in merged_spans)
            raw_lines.append({
                "x0": x0, "y0": y0, "x1": x1, "y1": y1,
                "spans": merged_spans,
                "primary": merged_spans[0],
                "text": full_text,
            })

    # Sort top-to-bottom, left-to-right
    raw_lines.sort(key=lambda l: (round(l["y0"], 1), round(l["x0"], 1)))

    # Group consecutive lines into clean paragraph/heading boxes
    boxes = []
    for ln in raw_lines:
        p = ln["primary"]
        if boxes:
            prev = boxes[-1]
            pp = prev["primary"]
            same_style = (
                pp["fg"] == p["fg"]
                and abs(pp["size"] - p["size"]) < 0.3
                and pp["color"] == p["color"]
                and len(prev["lines"][-1]["spans"]) == 1
                and len(ln["spans"]) == 1
            )
            dy = ln["y0"] - prev["y1"]
            x_close = abs(ln["x0"] - prev["x0"]) < 6.0
            if same_style and x_close and -2.0 <= dy <= p["size"] * 0.75:
                prev["lines"].append(ln)
                prev["x0"] = min(prev["x0"], ln["x0"])
                prev["y0"] = min(prev["y0"], ln["y0"])
                prev["x1"] = max(prev["x1"], ln["x1"])
                prev["y1"] = max(prev["y1"], ln["y1"])
                continue
        boxes.append({
            "x0": ln["x0"], "y0": ln["y0"], "x1": ln["x1"], "y1": ln["y1"],
            "lines": [ln],
            "primary": p,
        })
    return boxes


def main():
    if not PDF_PATH.exists():
        raise FileNotFoundError(f"Missing source PDF: {PDF_PATH}")

    for d in [PACK_DIR, ASSETS_DIR, SCREENSHOTS_DIR, ILLUSTRATIONS_DIR, LAYOUTS_DIR, STYLES_DIR]:
        d.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(str(PDF_PATH))
    page_w_pt = doc[0].rect.width
    page_h_pt = doc[0].rect.height
    page_w_px = round(page_w_pt * SCALE, 2)
    page_h_px = round(page_h_pt * SCALE, 2)

    svg_dedup = {}  # hash -> { filename, count, widthPx, heightPx, pages }
    source_assets = []
    pages_html = []

    for pno in range(len(doc)):
        page = doc[pno]
        page_num = pno + 1
        page_name = PAGE_LAYOUT_NAMES.get(page_num, f"Page {page_num}")
        els = []

        # 1. Locked dot-grid background layer (replaces ~6,200 tiny dot primitives cleanly)
        els.append(
            f'<div class="fig-node br-dot-grid" data-fig-node-id="br:p{page_num}:grid" '
            f'data-editable="false" data-locked="true" data-canvas-object="true" data-element-kind="shape" '
            f'style="position:absolute;left:0px;top:0px;width:{page_w_px}px;height:{page_h_px}px;z-index:0;"></div>'
        )

        # 2. Classify drawings: skip dot-grid, emit simple shapes, cluster complex illustrations
        drawings = page.get_drawings()
        complex_draws = []
        shape_idx = 0
        for d in drawings:
            if is_dot_grid_primitive(d):
                continue
            r = d["rect"]
            if r.width <= 0.05 and r.height <= 0.05:
                continue
            if is_simple_rect_or_rule(d):
                shape_idx += 1
                x = round(r.x0 * SCALE, 2)
                y = round(r.y0 * SCALE, 2)
                w = round(max(1.0, r.width * SCALE), 2)
                h = round(max(1.0, r.height * SCALE), 2)
                fill_hex = rgb_to_hex(d.get("fill"))
                stroke_hex = rgb_to_hex(d.get("color"))
                sw = round((d.get("width") or 1.0) * SCALE, 2)
                fill_op = d.get("fill_opacity")
                op_css = f"opacity:{fill_op:.2f};" if fill_op is not None and fill_op < 0.99 else ""
                bg_css = f"background-color:{fill_hex};" if fill_hex else "background-color:transparent;"
                border_css = f"border:{sw}px solid {stroke_hex};" if stroke_hex else ""
                # Slight z-index layering: full white card at z=1, banners/fills at z=2
                z = 1 if (fill_hex == "#ffffff" and w > 500 and h > 700) else 2
                els.append(
                    f'<div class="fig-node fig-shape" data-fig-node-id="br:p{page_num}:shape:{shape_idx}" '
                    f'data-editable="true" data-locked="false" data-canvas-object="true" data-element-kind="shape" '
                    f'style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;{bg_css}{border_css}{op_css}box-sizing:border-box;z-index:{z};"></div>'
                )
            else:
                complex_draws.append(d)

        # 3. Cluster complex vector primitives into grouped SVG illustrations
        clusters = cluster_vector_drawings(complex_draws)
        for ill_idx, group in enumerate(clusters, start=1):
            gx0 = min(d["rect"].x0 for d in group)
            gy0 = min(d["rect"].y0 for d in group)
            gx1 = max(d["rect"].x1 for d in group)
            gy1 = max(d["rect"].y1 for d in group)
            gw = max(2.0, (gx1 - gx0) * SCALE)
            gh = max(2.0, (gy1 - gy0) * SCALE)

            paths = [drawing_to_svg_path(d, gx0, gy0) for d in group]
            paths = [p for p in paths if p]
            if not paths:
                continue

            svg_inner = "".join(paths)
            svg_norm = (
                f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {gw:.2f} {gh:.2f}" '
                f'width="100%" height="100%" preserveAspectRatio="xMidYMid meet">{svg_inner}</svg>'
            )
            h8 = hashlib.sha256(svg_norm.encode("utf-8")).hexdigest()[:10]
            if h8 not in svg_dedup:
                fname = f"ill_{len(svg_dedup) + 1:03d}_{h8}.svg"
                (ILLUSTRATIONS_DIR / fname).write_text(svg_norm, encoding="utf-8")
                source_assets.append(f"assets/illustrations/{fname}")
                svg_dedup[h8] = {
                    "hash": h8,
                    "filename": fname,
                    "assetPath": f"illustrations/{fname}",
                    "widthPx": round(gw, 2),
                    "heightPx": round(gh, 2),
                    "pathCount": len(paths),
                    "pages": [page_num],
                    "svg": svg_norm,
                }
            else:
                if page_num not in svg_dedup[h8]["pages"]:
                    svg_dedup[h8]["pages"].append(page_num)

            x = round(gx0 * SCALE, 2)
            y = round(gy0 * SCALE, 2)
            w = round(gw, 2)
            h = round(gh, 2)
            # Inline SVG so Advanced PDF Editor can select, move, resize, rotate, and recolor fills/strokes directly
            els.append(
                f'<div class="fig-node fig-vector" data-fig-node-id="br:p{page_num}:ill:{ill_idx}" '
                f'data-editable="true" data-locked="false" data-canvas-object="true" data-element-kind="vector" '
                f'data-illustration-hash="{h8}" '
                f'style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;z-index:4;">{svg_norm}</div>'
            )

        # 4. Extract raster screenshots (8 pages)
        for img_idx, inf in enumerate(page.get_image_info(xrefs=True), start=1):
            xref = inf["xref"]
            base_img = doc.extract_image(xref)
            ext = base_img.get("ext", "png")
            fname = f"screen_p{page_num:02d}_{img_idx}.{ext}"
            (SCREENSHOTS_DIR / fname).write_bytes(base_img["image"])
            asset_key = fname
            if f"assets/{asset_key}" not in source_assets:
                source_assets.append(f"assets/{asset_key}")
            bbox = inf["bbox"]
            x = round(bbox[0] * SCALE, 2)
            y = round(bbox[1] * SCALE, 2)
            w = round((bbox[2] - bbox[0]) * SCALE, 2)
            h = round((bbox[3] - bbox[1]) * SCALE, 2)
            els.append(
                f'<img class="fig-node fig-image" data-fig-node-id="br:p{page_num}:img:{img_idx}" '
                f'data-editable="true" data-locked="false" data-canvas-object="true" data-element-kind="image" '
                f'src="{{{{ASSET:{asset_key}}}}}" alt="BriefReady Application Screenshot (Page {page_num})" '
                f'style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;object-fit:contain;z-index:5;border-radius:4px;" />'
            )

        # 5. Extract editable text boxes
        tboxes = extract_text_boxes(page)
        for t_idx, tb in enumerate(tboxes, start=1):
            p = tb["primary"]
            x = round(tb["x0"] * SCALE, 2)
            y = round(tb["y0"] * SCALE, 2)
            # Add slight horizontal buffer (+6px) so font metrics never wrap prematurely
            w = round(max(12.0, (tb["x1"] - tb["x0"]) * SCALE + 6.0), 2)
            h = round(max(12.0, (tb["y1"] - tb["y0"]) * SCALE + 2.0), 2)
            font_css = css_font_for_group(p["fg"])
            fs_px = round(p["size"] * SCALE, 2)
            col = p["color"]
            fw = "700" if p["bold"] else "400"

            line_html_parts = []
            for ln in tb["lines"]:
                if len(ln["spans"]) == 1:
                    line_html_parts.append(html.escape(ln["spans"][0]["text"]))
                else:
                    span_parts = []
                    for sp in ln["spans"]:
                        s_font = css_font_for_group(sp["fg"])
                        s_fs = round(sp["size"] * SCALE, 2)
                        s_fw = "700" if sp["bold"] else "400"
                        span_parts.append(
                            f'<span style="font-family:{s_font};font-size:{s_fs}px;color:{sp["color"]};font-weight:{s_fw};">'
                            f'{html.escape(sp["text"])}</span>'
                        )
                    line_html_parts.append("".join(span_parts))
            inner_html = "<br/>".join(line_html_parts)

            els.append(
                f'<div class="fig-node fig-text" data-fig-node-id="br:p{page_num}:txt:{t_idx}" '
                f'data-editable="true" data-locked="false" data-canvas-object="true" data-element-kind="text" '
                f'data-flow="fixed" '
                f'style="position:absolute;left:{x}px;top:{y}px;width:{w}px;min-height:{h}px;'
                f'font-family:{font_css};font-size:{fs_px}px;color:{col};font-weight:{fw};'
                f'line-height:1.28;z-index:10;white-space:normal;">{inner_html}</div>'
            )

        pages_html.append(
            f'<section class="fig-page br-report-page" data-fig-node-id="br:page:{page_num}" '
            f'data-page-name="{html.escape(page_name)}" '
            f'style="position:relative;width:{page_w_px}px;height:{page_h_px}px;overflow:hidden;background:#ffffff;">\n'
            + "\n".join(els)
            + "\n</section>"
        )

    # Write layouts/template.html
    (LAYOUTS_DIR / "template.html").write_text("\n".join(pages_html), encoding="utf-8")

    # Write styles/theme.css (supports both Sample Preview 39-page layout and My Project source-editorial layout)
    theme_css = """
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; padding: 0; background: #ffffff; color: var(--document-text, #28282D); font-family: var(--font-body, Inter, sans-serif); }
.fig-page.br-report-page {
  position: relative;
  width: 793.28px;
  height: 1122.56px;
  background: var(--document-background, #ffffff);
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}
.fig-page.br-report-page:last-child {
  page-break-after: auto;
  break-after: auto;
}
.br-dot-grid {
  background-color: var(--document-background, #ffffff);
  background-image: radial-gradient(#9aa7ba 0.85px, transparent 0.85px);
  background-size: 12px 12px;
  pointer-events: none;
}
/* Dynamic Project Editorial Styling for BriefReady Illustrated Technical Report */
.source-editorial-page, .editorial-page {
  background-color: var(--document-background, #ffffff);
  background-image: radial-gradient(#9aa7ba 0.8px, transparent 0.8px);
  background-size: 12px 12px;
}
.br-sec-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--document-primary, #102747);
  color: #ffffff;
  border-left: 6px solid var(--document-accent, #F5C542);
  padding: 7px 14px;
  margin: 14px 0 10px 0;
  font-family: var(--font-heading, Anton, Impact, sans-serif);
  font-size: calc(13.5pt * var(--heading-scale, 1));
  letter-spacing: 0.03em;
  text-transform: uppercase;
}
.br-quote-callout {
  background: var(--document-secondary, #F4F5F7);
  border-left: 5px solid var(--document-accent, #F5C542);
  padding: 10px 14px;
  margin: 8px 0;
}
"""
    (STYLES_DIR / "theme.css").write_text(theme_css.strip() + "\n", encoding="utf-8")

    # Write illustrations index for Graphics Library registration
    ill_index = [
        {
            "hash": v["hash"],
            "filename": v["filename"],
            "assetPath": v["assetPath"],
            "widthPx": v["widthPx"],
            "heightPx": v["heightPx"],
            "pathCount": v["pathCount"],
            "pages": v["pages"],
        }
        for v in svg_dedup.values()
    ]
    (ASSETS_DIR / "illustrations-index.json").write_text(json.dumps(ill_index, indent=2), encoding="utf-8")

    # Write manifest.json
    manifest = {
        "id": "pack_tech_briefready_report",
        "name": "BriefReady — Illustrated Technical Report",
        "description": "39-page illustrated A4 technical implementation report featuring Anton condensed navy headings, DejaVu Sans Mono technical labels, dot-grid editorial frames, yellow section badges, vector illustrations, and structured tables.",
        "designCategory": "Technology & Innovation",
        "featured": True,
        "version": "1.0.0",
        "sourceVersion": "round-2",
        "sourceFormat": "pdf-pymupdf",
        "pageSize": "A4",
        "compositionAdapter": "source-editorial",
        "editorialLayout": {
            "frame": "source-layout",
            "width": page_w_px,
            "height": page_h_px,
            "inset": 64,
            "contentTop": 82,
            "contentBottom": 1054,
            "columns": 1,
            "columnGap": 24,
            "blockGap": 8
        },
        "supportedPageLayouts": list(dict.fromkeys(PAGE_LAYOUT_NAMES.values())),
        "sourceAssets": source_assets,
        "adaptations": [
            "Normalized A4 PDF points (594.96 x 841.92 pt) to 96 DPI CSS pixels (793.28 x 1122.56 px) without stretching.",
            "Converted ~6,200 repeating background dot-grid primitives per page into a single locked CSS dot-grid layer.",
            "Mapped unnamed Type 3 body text runs to Inter while preserving embedded Anton Regular display headings and DejaVu Sans Mono technical labels.",
            "Clustered and deduplicated vector drawing primitives into sanitized, recolorable SVG illustration assets."
        ],
        "unsupportedElements": [
            "Embedded Type 3 glyph outlines lack original TrueType font tables; body runs are mapped to Inter.",
            "8 embedded raster application screenshots (pages 4, 10, 11, 12, 16, 24, 26, 32) are editable as image objects; text inside raster screenshots is not individually editable."
        ],
        "provenance": {
            "sourceName": "BriefReady-round 2 pdf.pdf",
            "author": "CodeAstra / BriefReady",
            "sourceUrl": "local://template-sources/BriefReady-round 2 pdf.pdf",
            "repositoryUrl": None,
            "upstreamRevision": "round-2",
            "license": "Proprietary / Internal BriefReady Template Source",
            "licenseFilePath": "server/documents/upstream-licenses/briefready-report-LICENSE.txt"
        },
        "defaultStyling": {
            "primaryColor": "#102747",
            "secondaryColor": "#F4F5F7",
            "accentColor": "#F5C542",
            "headingColor": "#102747",
            "bodyTextColor": "#28282D",
            "backgroundColor": "#FFFFFF",
            "tableHeaderColor": "#102747",
            "tableBorderColor": "#CBD5E1",
            "headingFont": "Anton, Impact, sans-serif",
            "bodyFont": "Inter, 'Plus Jakarta Sans', system-ui, sans-serif",
            "bodySizePt": 9.5,
            "headingScale": 1.0,
            "lineHeight": 1.4,
            "paragraphSpacingPt": 6,
            "pageSize": "A4",
            "orientation": "portrait",
            "marginMm": 17,
            "showCover": True,
            "showHeader": True,
            "showFooter": True,
            "showPageNumbers": True
        },
        "customizableProperties": [
            { "key": "primaryColor", "label": "Primary Navy", "group": "colors", "controlType": "color" },
            { "key": "accentColor", "label": "Highlight Yellow", "group": "colors", "controlType": "color" },
            { "key": "secondaryColor", "label": "Callout Surface", "group": "colors", "controlType": "color" },
            { "key": "headingColor", "label": "Heading Colour", "group": "colors", "controlType": "color" },
            { "key": "bodyTextColor", "label": "Body Text", "group": "colors", "controlType": "color" },
            { "key": "tableHeaderColor", "label": "Table Header", "group": "colors", "controlType": "color" },
            { "key": "tableBorderColor", "label": "Table Border", "group": "colors", "controlType": "color" },
            { "key": "headingFont", "label": "Heading Font", "group": "typography", "controlType": "font" },
            { "key": "bodyFont", "label": "Body Font", "group": "typography", "controlType": "font" },
            { "key": "bodySizePt", "label": "Body Size (pt)", "group": "typography", "controlType": "range", "min": 8.5, "max": 12, "step": 0.5 },
            { "key": "headingScale", "label": "Heading Scale", "group": "typography", "controlType": "range", "min": 0.85, "max": 1.25, "step": 0.05 },
            { "key": "lineHeight", "label": "Line Height", "group": "typography", "controlType": "range", "min": 1.15, "max": 1.8, "step": 0.05 },
            { "key": "paragraphSpacingPt", "label": "Paragraph Spacing (pt)", "group": "typography", "controlType": "range", "min": 4, "max": 14, "step": 1 },
            { "key": "pageSize", "label": "Page Size", "group": "page", "controlType": "select", "options": [{"label": "A4", "value": "A4"}, {"label": "Letter", "value": "Letter"}] },
            { "key": "orientation", "label": "Orientation", "group": "page", "controlType": "select", "options": [{"label": "Portrait", "value": "portrait"}, {"label": "Landscape", "value": "landscape"}] },
            { "key": "marginMm", "label": "Margins (mm)", "group": "page", "controlType": "range", "min": 12, "max": 28, "step": 1 },
            { "key": "showCover", "label": "Show Cover Page", "group": "page", "controlType": "boolean" },
            { "key": "showHeader", "label": "Show Running Header", "group": "page", "controlType": "boolean" },
            { "key": "showFooter", "label": "Show Running Footer", "group": "page", "controlType": "boolean" },
            { "key": "showPageNumbers", "label": "Show Page Numbers", "group": "page", "controlType": "boolean" }
        ],
        "supportedComponents": [
            "illustrated_report_cover",
            "table_of_contents",
            "navy_section_banner",
            "numbered_editorial_sections",
            "structured_table",
            "technical_diagrams",
            "evidence_quotes",
            "checklist",
            "running_header_footer"
        ],
        "originalPreviews": {
            "cover": "/api/visual-designs/pack_tech_briefready_report/pages/1.png",
            "interior": "/api/visual-designs/pack_tech_briefready_report/pages/2.png"
        }
    }
    (PACK_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Write license notice
    lic_path = Path("server/documents/upstream-licenses/briefready-report-LICENSE.txt")
    lic_path.parent.mkdir(parents=True, exist_ok=True)
    lic_path.write_text(
        "BriefReady — Illustrated Technical Report\n"
        "Source: BriefReady-round 2 pdf.pdf (CodeAstra / BriefReady 2026)\n"
        "Usage: Internal BriefReady template pack and extracted vector illustration collection.\n",
        encoding="utf-8"
    )

    print(
        json.dumps({
            "pages": len(pages_html),
            "uniqueIllustrations": len(svg_dedup),
            "screenshots": len(list(SCREENSHOTS_DIR.glob("*"))),
            "pageSizePx": [page_w_px, page_h_px],
        }, indent=2)
    )


if __name__ == "__main__":
    main()
