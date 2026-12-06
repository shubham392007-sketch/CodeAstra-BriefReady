import json
import sys
from pathlib import Path


def export_docx(payload: dict, out_path: str) -> None:
    from docx import Document

    doc = Document()
    doc.add_heading(f"{payload['project_name']} — Project Brief", level=0)
    meta = [
        f"Client: {payload.get('client_name') or 'To be confirmed'}",
        f"Version: v{payload.get('version_number', 1)}",
        f"Generated: {payload.get('updated_at', '')}",
    ]
    doc.add_paragraph(" | ".join(meta))

    doc.add_heading("Executive Summary", level=1)
    doc.add_paragraph(payload.get("executive_summary", ""))

    for sec in payload.get("sections", []):
        if not sec.get("visible", True):
            continue
        heading = sec.get("heading", "Section")
        tag = sec.get("status_tag")
        doc.add_heading(f"{heading}" + (f" [{tag.upper()}]" if tag else ""), level=1)
        if sec.get("manually_edited"):
            p_note = doc.add_paragraph("[Manually Edited]")
            p_note.runs[0].italic = True
        for line in (sec.get("content") or "").splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            if stripped.startswith("- ") or stripped.startswith("* "):
                doc.add_paragraph(stripped[2:], style="List Bullet")
            else:
                doc.add_paragraph(stripped)

    checklist = payload.get("checklist", [])
    if checklist:
        doc.add_heading("Actionable Project Checklist", level=1)
        table = doc.add_table(rows=1, cols=4)
        table.style = "Table Grid"
        hdr = table.rows[0].cells
        hdr[0].text = "Done"
        hdr[1].text = "Category"
        hdr[2].text = "Priority"
        hdr[3].text = "Description"
        for item in checklist:
            row = table.add_row().cells
            row[0].text = "Yes" if item.get("completed") else "No"
            row[1].text = str(item.get("category", ""))
            row[2].text = str(item.get("priority", "")).upper()
            row[3].text = str(item.get("description", ""))

    doc.save(out_path)


def export_pdf(payload: dict, out_path: str) -> None:
    import fitz

    doc = fitz.open()
    page_w, page_h = 595, 842  # A4
    margin = 48
    max_w = page_w - 2 * margin
    y = margin
    page = doc.new_page(width=page_w, height=page_h)

    def ensure_space(needed: float):
        nonlocal page, y
        if y + needed > page_h - margin:
            page = doc.new_page(width=page_w, height=page_h)
            y = margin

    def draw_wrapped(text: str, fontsize: float = 10, bold: bool = False, color=(0.14, 0.12, 0.12)):
        nonlocal y
        fontname = "helv" if not bold else "hebo"
        words = text.split()
        if not words:
            y += fontsize * 0.6
            return
        lines = []
        cur = ""
        for w in words:
            cand = f"{cur} {w}".strip()
            if fitz.get_text_length(cand, fontname=fontname, fontsize=fontsize) <= max_w:
                cur = cand
            else:
                if cur:
                    lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)

        line_h = fontsize * 1.38
        for ln in lines:
            ensure_space(line_h + 4)
            page.insert_text((margin, y + fontsize), ln, fontname=fontname, fontsize=fontsize, color=color)
            y += line_h

    draw_wrapped(f"{payload['project_name']} — PROJECT BRIEF", fontsize=17, bold=True)
    y += 4
    draw_wrapped(
        f"Client: {payload.get('client_name') or 'To be confirmed'} | Version: v{payload.get('version_number', 1)}",
        fontsize=9,
        color=(0.35, 0.35, 0.35),
    )
    y += 10

    draw_wrapped("EXECUTIVE SUMMARY", fontsize=12, bold=True)
    y += 2
    for para in (payload.get("executive_summary") or "").splitlines():
        if para.strip():
            draw_wrapped(para.strip(), fontsize=10)
    y += 8

    for sec in payload.get("sections", []):
        if not sec.get("visible", True):
            continue
        ensure_space(36)
        tag = f" [{sec['status_tag'].upper()}]" if sec.get("status_tag") else ""
        draw_wrapped(f"{sec.get('heading', 'Section')}{tag}", fontsize=12, bold=True)
        y += 2
        for para in (sec.get("content") or "").splitlines():
            if para.strip():
                draw_wrapped(para.strip(), fontsize=9.5)
        y += 8

    checklist = payload.get("checklist", [])
    if checklist:
        ensure_space(40)
        draw_wrapped("ACTIONABLE PROJECT CHECKLIST", fontsize=12, bold=True)
        y += 2
        for item in checklist:
            mark = "[x]" if item.get("completed") else "[ ]"
            draw_wrapped(
                f"{mark} ({str(item.get('priority', '')).upper()} | {item.get('category', '')}) {item.get('description', '')}",
                fontsize=9.5,
            )

    doc.save(out_path)
    doc.close()


def main() -> None:
    if len(sys.argv) < 4:
        print("Usage: export_worker.py <pdf|docx> <payload.json> <out_path>", file=sys.stderr)
        sys.exit(2)
    fmt = sys.argv[1].lower()
    payload = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    out_path = sys.argv[3]
    if fmt == "docx":
        export_docx(payload, out_path)
    elif fmt == "pdf":
        export_pdf(payload, out_path)
    else:
        raise ValueError(f"Unsupported format: {fmt}")


if __name__ == "__main__":
    main()
