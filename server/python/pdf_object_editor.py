import json
import sys
import pymupdf as fitz


def _hex_to_rgb01(hex_color: str | None) -> tuple[float, float, float]:
    if not hex_color or not isinstance(hex_color, str):
        return (0.0, 0.0, 0.0)
    s = hex_color.strip().lstrip("#")
    if len(s) != 6:
        return (0.0, 0.0, 0.0)
    try:
        r = int(s[0:2], 16) / 255.0
        g = int(s[2:4], 16) / 255.0
        b = int(s[4:6], 16) / 255.0
        return (r, g, b)
    except ValueError:
        return (0.0, 0.0, 0.0)


def _int_color_to_hex(color_int: int | None) -> str:
    if color_int is None:
        return "#000000"
    r = (color_int >> 16) & 255
    g = (color_int >> 8) & 255
    b = color_int & 255
    return f"#{r:02x}{g:02x}{b:02x}"


def _map_font_name(font_name: str | None) -> tuple[str, bool]:
    if not font_name:
        return ("helv", False)
    lower = font_name.lower()
    if "courier" in lower or "mono" in lower or "cour" in lower:
        return ("cour", "cour" not in lower)
    if "times" in lower or "serif" in lower or "georgia" in lower or "tiro" in lower:
        return ("tiro", "tiro" not in lower and "times" not in lower)
    if "helv" in lower or "arial" in lower or "sans" in lower or "inter" in lower:
        return ("helv", "helv" not in lower and "arial" not in lower)
    return ("helv", True)


def inspect_page(pdf_path: str, page_index: int) -> dict:
    doc = fitz.open(pdf_path)
    try:
        if page_index < 0 or page_index >= len(doc):
            raise ValueError(f"Invalid pageIndex {page_index} for {len(doc)}-page PDF")
        page = doc[page_index]
        rect = page.rect
        text_dict = page.get_text("dict")
        text_objects = []
        idx = 0
        for block in text_dict.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                spans = line.get("spans", [])
                if not spans:
                    continue
                line_text = "".join(s.get("text", "") for s in spans).strip()
                if not line_text:
                    continue
                first_span = spans[0]
                bbox = line.get("bbox", first_span.get("bbox", [0, 0, 0, 0]))
                text_objects.append({
                    "id": f"txt_{page_index}_{idx}",
                    "text": line_text,
                    "bbox": [round(float(v), 2) for v in bbox],
                    "font": first_span.get("font", "Helvetica"),
                    "size": round(float(first_span.get("size", 11.0)), 2),
                    "colorHex": _int_color_to_hex(first_span.get("color", 0)),
                })
                idx += 1

        image_objects = []
        seen_boxes = set()
        for img_idx, info in enumerate(page.get_image_info(xrefs=True)):
            xref = int(info.get("xref", 0) or 0)
            bbox = [round(float(v), 2) for v in info.get("bbox", [0, 0, 0, 0])]
            key = (xref, tuple(bbox))
            if key in seen_boxes:
                continue
            seen_boxes.add(key)
            image_objects.append({
                "id": f"img_{page_index}_{img_idx}",
                "xref": xref,
                "bbox": bbox,
                "width": int(info.get("width", 0) or 0),
                "height": int(info.get("height", 0) or 0),
            })

        return {
            "pageCount": len(doc),
            "pageIndex": page_index,
            "pageWidth": round(float(rect.width), 2),
            "pageHeight": round(float(rect.height), 2),
            "textObjects": text_objects,
            "imageObjects": image_objects,
        }
    finally:
        doc.close()


def edit_text(pdf_path: str, out_path: str, payload: dict) -> dict:
    doc = fitz.open(pdf_path)
    try:
        page_index = int(payload["pageIndex"])
        page = doc[page_index]
        action = payload.get("action", "replace")
        font_name, substituted = _map_font_name(payload.get("fontName"))
        font_size = float(payload.get("fontSize") or 11.0)
        color_rgb = _hex_to_rgb01(payload.get("colorHex"))
        bg_rgb = _hex_to_rgb01(payload.get("bgColorHex") or "#ffffff")

        if action in ("replace", "delete"):
            bbox = [float(v) for v in payload["bbox"]]
            redact_rect = fitz.Rect(bbox[0] - 1, bbox[1] - 1, bbox[2] + 1, bbox[3] + 1)
            page.add_redact_annot(redact_rect, fill=bg_rgb)
            page.apply_redactions(
                images=fitz.PDF_REDACT_IMAGE_NONE,
                graphics=fitz.PDF_REDACT_LINE_ART_NONE,
            )

        if action in ("replace", "add"):
            new_text = str(payload.get("newText") or "")
            if new_text.strip():
                bbox = [float(v) for v in payload["bbox"]]
                x0 = bbox[0]
                y0 = bbox[1]
                max_x1 = max(bbox[2] + 40, min(page.rect.width - 24, x0 + max(180.0, bbox[2] - bbox[0])))
                max_y1 = max(bbox[3] + font_size * 1.5, y0 + font_size * 4.0)
                target_rect = fitz.Rect(x0, y0, max_x1, min(page.rect.height - 12, max_y1))
                align_map = {"left": 0, "center": 1, "right": 2, "justify": 3}
                align = align_map.get(str(payload.get("align", "left")).lower(), 0)
                rc = page.insert_textbox(
                    target_rect,
                    new_text,
                    fontsize=font_size,
                    fontname=font_name,
                    color=color_rgb,
                    align=align,
                )
                if rc < 0:
                    # Fallback to single-line insertion if textbox overflowed
                    page.insert_text(
                        fitz.Point(x0, y0 + font_size),
                        new_text,
                        fontsize=font_size,
                        fontname=font_name,
                        color=color_rgb,
                    )

        doc.save(out_path, garbage=3, deflate=True)
        return {"ok": True, "fontSubstituted": substituted, "appliedFont": font_name}
    finally:
        doc.close()


def edit_image(pdf_path: str, out_path: str, payload: dict) -> dict:
    doc = fitz.open(pdf_path)
    try:
        page_index = int(payload["pageIndex"])
        page = doc[page_index]
        action = payload["action"]
        xref = int(payload.get("xref") or 0)
        old_bbox = payload.get("oldBbox")
        new_bbox = payload.get("newBbox")
        image_path = payload.get("imagePath")
        rotate = int(payload.get("rotate") or 0)

        img_bytes = None
        if action == "move_resize" and xref > 0:
            extracted = doc.extract_image(xref)
            if not extracted or not extracted.get("image"):
                raise ValueError(f"Could not extract image xref {xref}")
            img_bytes = extracted["image"]
        elif image_path:
            with open(image_path, "rb") as f:
                img_bytes = f.read()

        if action in ("delete", "replace", "move_resize"):
            if old_bbox and len(old_bbox) == 4:
                redact_rect = fitz.Rect([float(v) for v in old_bbox])
                page.add_redact_annot(redact_rect, fill=None)
                page.apply_redactions(
                    images=fitz.PDF_REDACT_IMAGE_REMOVE,
                    text=fitz.PDF_REDACT_TEXT_NONE,
                    graphics=fitz.PDF_REDACT_LINE_ART_NONE,
                )
            elif xref > 0:
                page.delete_image(xref)

        if action in ("add", "replace", "move_resize"):
            if not img_bytes:
                raise ValueError("Image bytes are required for this operation.")
            target_coords = new_bbox or old_bbox
            if not target_coords or len(target_coords) != 4:
                raise ValueError("Target bounding box is required.")
            target_rect = fitz.Rect([float(v) for v in target_coords])
            page.insert_image(
                target_rect,
                stream=img_bytes,
                rotate=rotate,
                keep_proportion=not bool(new_bbox),
            )

        doc.save(out_path, garbage=3, deflate=True)
        return {"ok": True}
    finally:
        doc.close()


def main() -> None:
    cmd = sys.argv[1]
    if cmd == "inspect":
        res = inspect_page(sys.argv[2], int(sys.argv[3]))
    elif cmd == "edit_text":
        with open(sys.argv[4], "r", encoding="utf-8") as f:
            payload = json.load(f)
        res = edit_text(sys.argv[2], sys.argv[3], payload)
    elif cmd == "edit_image":
        with open(sys.argv[4], "r", encoding="utf-8") as f:
            payload = json.load(f)
        res = edit_image(sys.argv[2], sys.argv[3], payload)
    else:
        raise ValueError(f"Unknown command: {cmd}")
    print(json.dumps(res))


if __name__ == "__main__":
    main()
