import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional


def safe_collection_name(project_id: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "_", project_id)
    name = f"br_proj_{cleaned}"
    return name[:63]


def http_json(url: str, payload: Dict[str, Any], timeout: int = 45) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    ollama_api_key = os.environ.get("OLLAMA_API_KEY", "").strip()
    if ollama_api_key:
        headers["Authorization"] = f"Bearer {ollama_api_key}"
    req = urllib.request.Request(
        url,
        data=data,
        headers=headers,
        method="POST",
    )
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    if host in ("127.0.0.1", "localhost", "::1"):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_ollama_ocr(image_bytes: bytes, ollama_url: str, model: str = "glm-ocr:latest") -> Dict[str, Any]:
    b64 = base64.b64encode(image_bytes).decode("ascii")
    base = ollama_url.rstrip("/")
    try:
        res = http_json(
            f"{base}/api/generate",
            {
                "model": model,
                "prompt": "Text Recognition:",
                "images": [b64],
                "stream": False,
                "options": {
                    "num_predict": 1536,
                    "temperature": 0,
                    "repeat_penalty": 1.15,
                },
            },
            timeout=90,
        )
        raw = (res.get("response") or "").strip()
        # Deduplicate repeated fenced blocks if glm-ocr loops on small UI screenshots
        parts = [
            re.sub(r"^[a-zA-Z0-9_-]+\n", "", p.strip())
            for p in re.split(r"```+", raw)
            if p.strip()
        ]
        seen_parts: List[str] = []
        for part in parts:
            if part and part not in seen_parts:
                seen_parts.append(part)
        cleaned = "\n".join(seen_parts).strip() if seen_parts else raw
        return {"ok": True, "text": cleaned}
    except Exception as exc:
        return {"ok": False, "text": "", "error": str(exc)}


def get_ollama_embedding(text: str, ollama_url: str, model: str = "nomic-embed-text") -> List[float]:
    base = ollama_url.rstrip("/")
    res = http_json(
        f"{base}/api/embeddings",
        {"model": model, "prompt": text},
        timeout=60,
    )
    emb = res.get("embedding")
    if not isinstance(emb, list) or len(emb) == 0:
        raise RuntimeError("Empty embedding returned from Ollama")
    return emb


def extract_pdf(file_path: str, ollama_url: str) -> Dict[str, Any]:
    import fitz  # PyMuPDF

    try:
        fitz.TOOLS.mupdf_display_warnings(False)
    except Exception:
        pass

    blocks: List[Dict[str, Any]] = []
    warnings: List[str] = []
    seq = 1

    try:
        doc = fitz.open(file_path)
    except Exception as exc:
        return {"status": "Failed", "blocks": [], "warnings": [], "error": f"Corrupt or unreadable PDF: {exc}"}

    if doc.page_count == 0:
        doc.close()
        return {"status": "Failed", "blocks": [], "warnings": [], "error": "PDF contains zero pages."}

    had_partial_ocr_failure = False

    for page_idx in range(doc.page_count):
        page = doc[page_idx]
        page_num = page_idx + 1
        raw_blocks = page.get_text("blocks") or []
        text_blocks = [b for b in raw_blocks if len(b) >= 5 and isinstance(b[4], str) and b[4].strip()]
        text_blocks.sort(key=lambda b: (round(b[1], 1), round(b[0], 1)))

        if text_blocks:
            para_num = 1
            for tb in text_blocks:
                content = tb[4].strip()
                bbox = [round(float(tb[0]), 2), round(float(tb[1]), 2), round(float(tb[2]), 2), round(float(tb[3]), 2)]
                blocks.append({
                    "content": content,
                    "content_type": "paragraph",
                    "page_number": page_num,
                    "paragraph_number": para_num,
                    "line_start": None,
                    "line_end": None,
                    "bounding_box": bbox,
                    "extraction_method": "pymupdf_text",
                    "extraction_confidence": None,
                    "sequence_number": seq,
                })
                seq += 1
                para_num += 1

            # Attempt table detection on text pages
            try:
                tables = page.find_tables()
                if tables and getattr(tables, "tables", None):
                    for t in tables.tables:
                        rows = t.extract()
                        if rows:
                            table_text = "\n".join(
                                [" | ".join([(cell or "").strip() for cell in row]) for row in rows]
                            ).strip()
                            if table_text:
                                blocks.append({
                                    "content": table_text,
                                    "content_type": "table",
                                    "page_number": page_num,
                                    "paragraph_number": None,
                                    "line_start": None,
                                    "line_end": None,
                                    "bounding_box": list(t.bbox) if getattr(t, "bbox", None) else None,
                                    "extraction_method": "pymupdf_table",
                                    "extraction_confidence": None,
                                    "sequence_number": seq,
                                })
                                seq += 1
            except Exception:
                pass
        else:
            # Scanned / image-only page -> run local GLM OCR
            pix = page.get_pixmap(dpi=160)
            ocr = run_ollama_ocr(pix.tobytes("png"), ollama_url)
            if ocr["ok"] and ocr["text"]:
                warnings.append(
                    f"Page {page_num} appeared image-only and was processed with local GLM OCR; verify exact wording against original PDF."
                )
                blocks.append({
                    "content": ocr["text"],
                    "content_type": "ocr_text",
                    "page_number": page_num,
                    "paragraph_number": 1,
                    "line_start": None,
                    "line_end": None,
                    "bounding_box": None,
                    "extraction_method": "ollama_glm_ocr",
                    "extraction_confidence": None,
                    "sequence_number": seq,
                })
                seq += 1
            else:
                had_partial_ocr_failure = True
                warnings.append(
                    f"Page {page_num} had no embedded text and local OCR failed: {ocr.get('error', 'empty output')}"
                )

    doc.close()

    if len(blocks) == 0:
        return {
            "status": "Failed",
            "blocks": [],
            "warnings": warnings,
            "error": "No readable text or OCR content could be extracted from this PDF.",
        }

    status = "Partially Completed" if had_partial_ocr_failure else "Completed"
    return {"status": status, "blocks": blocks, "warnings": warnings, "error": None}


def extract_docx(file_path: str) -> Dict[str, Any]:
    import docx

    try:
        document = docx.Document(file_path)
    except Exception as exc:
        return {"status": "Failed", "blocks": [], "warnings": [], "error": f"Corrupt or unreadable DOCX: {exc}"}

    blocks: List[Dict[str, Any]] = []
    seq = 1
    para_num = 1

    for para in document.paragraphs:
        text = (para.text or "").strip()
        if not text:
            continue
        style_name = (para.style.name if para.style else "").lower()
        if "heading" in style_name:
            ctype = "heading"
        elif "list" in style_name:
            ctype = "list_item"
        else:
            ctype = "paragraph"

        blocks.append({
            "content": text,
            "content_type": ctype,
            "page_number": None,
            "paragraph_number": para_num,
            "line_start": None,
            "line_end": None,
            "bounding_box": None,
            "extraction_method": "python_docx",
            "extraction_confidence": None,
            "sequence_number": seq,
        })
        seq += 1
        para_num += 1

    for table_idx, table in enumerate(document.tables):
        lines: List[str] = []
        for row in table.rows:
            cells = [c.text.strip().replace("\n", " ") for c in row.cells]
            if any(cells):
                lines.append(" | ".join(cells))
        if lines:
            blocks.append({
                "content": f"[Table {table_idx + 1}]\n" + "\n".join(lines),
                "content_type": "table",
                "page_number": None,
                "paragraph_number": table_idx + 1,
                "line_start": None,
                "line_end": None,
                "bounding_box": None,
                "extraction_method": "python_docx_table",
                "extraction_confidence": None,
                "sequence_number": seq,
            })
            seq += 1

    # Extract non-empty header/footer notes if present
    seen_hf = set()
    for sec in document.sections:
        for hf in (sec.header, sec.footer):
            if not hf:
                continue
            for para in hf.paragraphs:
                text = (para.text or "").strip()
                if text and text not in seen_hf:
                    seen_hf.add(text)
                    blocks.append({
                        "content": text,
                        "content_type": "paragraph",
                        "page_number": None,
                        "paragraph_number": para_num,
                        "line_start": None,
                        "line_end": None,
                        "bounding_box": None,
                        "extraction_method": "python_docx_header_footer",
                        "extraction_confidence": None,
                        "sequence_number": seq,
                    })
                    seq += 1
                    para_num += 1

    if len(blocks) == 0:
        return {"status": "Failed", "blocks": [], "warnings": [], "error": "DOCX document is empty."}

    return {"status": "Completed", "blocks": blocks, "warnings": [], "error": None}


def extract_txt(file_path: str) -> Dict[str, Any]:
    try:
        raw = open(file_path, "rb").read()
    except Exception as exc:
        return {"status": "Failed", "blocks": [], "warnings": [], "error": f"Cannot read TXT file: {exc}"}

    if not raw.strip():
        return {"status": "Failed", "blocks": [], "warnings": [], "error": "TXT file is empty."}

    encoding = "utf-8"
    try:
        import chardet  # type: ignore
        detected = chardet.detect(raw)
        encoding = detected.get("encoding") or "utf-8"
    except ImportError:
        pass

    try:
        text = raw.decode(encoding, errors="strict")
    except Exception:
        try:
            text = raw.decode("utf-8", errors="replace")
        except Exception:
            text = raw.decode("latin-1", errors="replace")

    lines = text.splitlines()
    blocks: List[Dict[str, Any]] = []
    seq = 1
    para_num = 1

    current_lines: List[str] = []
    start_line = 1

    for idx, line in enumerate(lines, start=1):
        if line.strip():
            if not current_lines:
                start_line = idx
            current_lines.append(line)
        else:
            if current_lines:
                blocks.append({
                    "content": "\n".join(current_lines),
                    "content_type": "paragraph",
                    "page_number": None,
                    "paragraph_number": para_num,
                    "line_start": start_line,
                    "line_end": idx - 1,
                    "bounding_box": None,
                    "extraction_method": f"txt_{encoding.lower()}",
                    "extraction_confidence": None,
                    "sequence_number": seq,
                })
                seq += 1
                para_num += 1
                current_lines = []

    if current_lines:
        blocks.append({
            "content": "\n".join(current_lines),
            "content_type": "paragraph",
            "page_number": None,
            "paragraph_number": para_num,
            "line_start": start_line,
            "line_end": len(lines),
            "bounding_box": None,
            "extraction_method": f"txt_{encoding.lower()}",
            "extraction_confidence": None,
            "sequence_number": seq,
        })

    return {"status": "Completed", "blocks": blocks, "warnings": [], "error": None}


def extract_image(file_path: str, ollama_url: str) -> Dict[str, Any]:
    from PIL import Image

    try:
        with Image.open(file_path) as img:
            img.verify()
        with Image.open(file_path) as img:
            width, height = img.size
    except Exception as exc:
        return {"status": "Failed", "blocks": [], "warnings": [], "error": f"Corrupt or unreadable image: {exc}"}

    raw_bytes = open(file_path, "rb").read()
    ocr = run_ollama_ocr(raw_bytes, ollama_url)
    if not ocr["ok"]:
        return {
            "status": "Failed",
            "blocks": [],
            "warnings": ["Local GLM OCR could not process this image."],
            "error": ocr.get("error") or "OCR failed.",
        }

    text = ocr["text"].strip()
    if not text:
        return {
            "status": "Partially Completed",
            "blocks": [],
            "warnings": ["OCR completed but detected no readable text in this image."],
            "error": None,
        }

    return {
        "status": "Completed",
        "blocks": [
            {
                "content": text,
                "content_type": "ocr_text",
                "page_number": 1,
                "paragraph_number": 1,
                "line_start": None,
                "line_end": None,
                "bounding_box": [0, 0, width, height],
                "extraction_method": "ollama_glm_ocr",
                "extraction_confidence": None,
                "sequence_number": 1,
            }
        ],
        "warnings": [
            "Extracted via local GLM OCR; verify exact numbers and spellings against the original image."
        ],
        "error": None,
    }


def cmd_index(payload: Dict[str, Any]) -> Dict[str, Any]:
    import chromadb

    project_id = payload["project_id"]
    source_id = payload["source_id"]
    chunks = payload["chunks"]
    ollama_url = payload["ollama_url"]
    chroma_dir = payload["chroma_dir"]
    embedding_model = payload.get("embedding_model", "nomic-embed-text")

    os.makedirs(chroma_dir, exist_ok=True)
    client = chromadb.PersistentClient(path=chroma_dir)
    col_name = safe_collection_name(project_id)
    collection = client.get_or_create_collection(name=col_name)

    # Remove stale entries for this source_id first
    try:
        collection.delete(where={"source_id": source_id})
    except Exception:
        pass

    if not chunks:
        return {"ok": True, "collection": col_name, "indexed": 0}

    ids: List[str] = []
    embeddings: List[List[float]] = []
    documents: List[str] = []
    metadatas: List[Dict[str, Any]] = []

    for ch in chunks:
        emb = get_ollama_embedding(ch["chunk_text"], ollama_url, embedding_model)
        ids.append(ch["id"])
        embeddings.append(emb)
        documents.append(ch["chunk_text"])
        metadatas.append({
            "project_id": project_id,
            "source_id": source_id,
            "evidence_ids": json.dumps(ch["evidence_ids"]),
            "location_metadata": json.dumps(ch["location_metadata"]),
            "chunk_index": int(ch["chunk_index"]),
        })

    collection.upsert(
        ids=ids,
        embeddings=embeddings,
        documents=documents,
        metadatas=metadatas,
    )
    return {"ok": True, "collection": col_name, "indexed": len(ids)}


def cmd_query(payload: Dict[str, Any]) -> Dict[str, Any]:
    import chromadb

    project_id = payload["project_id"]
    query_text = payload["query"]
    source_id = payload.get("source_id")
    top_k = int(payload.get("top_k", 5))
    ollama_url = payload["ollama_url"]
    chroma_dir = payload["chroma_dir"]
    embedding_model = payload.get("embedding_model", "nomic-embed-text")

    if not os.path.exists(chroma_dir):
        return {"ok": True, "matches": []}

    client = chromadb.PersistentClient(path=chroma_dir)
    col_name = safe_collection_name(project_id)
    try:
        collection = client.get_collection(name=col_name)
    except Exception:
        return {"ok": True, "matches": []}

    count = collection.count()
    if count == 0:
        return {"ok": True, "matches": []}

    emb = get_ollama_embedding(query_text, ollama_url, embedding_model)
    where_filter: Dict[str, Any] = {"project_id": project_id}
    if source_id:
        where_filter = {"$and": [{"project_id": project_id}, {"source_id": source_id}]}

    res = collection.query(
        query_embeddings=[emb],
        n_results=min(top_k, count),
        where=where_filter,
        include=["documents", "metadatas", "distances"],
    )

    matches: List[Dict[str, Any]] = []
    ids_list = (res.get("ids") or [[]])[0]
    docs_list = (res.get("documents") or [[]])[0]
    metas_list = (res.get("metadatas") or [[]])[0]
    dists_list = (res.get("distances") or [[]])[0]

    for idx, cid in enumerate(ids_list):
        meta = metas_list[idx] if idx < len(metas_list) else {}
        dist = float(dists_list[idx]) if idx < len(dists_list) else 1.0
        matches.append({
            "chunk_id": cid,
            "chunk_text": docs_list[idx] if idx < len(docs_list) else "",
            "source_id": meta.get("source_id"),
            "evidence_ids": json.loads(meta.get("evidence_ids") or "[]"),
            "location_metadata": json.loads(meta.get("location_metadata") or "{}"),
            "semantic_score": max(0.0, 1.0 / (1.0 + dist)),
        })

    return {"ok": True, "matches": matches}


def cmd_delete(payload: Dict[str, Any]) -> Dict[str, Any]:
    import chromadb

    project_id = payload["project_id"]
    source_id = payload["source_id"]
    chroma_dir = payload["chroma_dir"]

    if not os.path.exists(chroma_dir):
        return {"ok": True, "deleted": True}

    client = chromadb.PersistentClient(path=chroma_dir)
    col_name = safe_collection_name(project_id)
    try:
        collection = client.get_collection(name=col_name)
        collection.delete(where={"source_id": source_id})
    except Exception:
        pass
    return {"ok": True, "deleted": True}


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ext = sub.add_parser("extract")
    p_ext.add_argument("--file", required=True)
    p_ext.add_argument("--source-type", required=True, choices=["pdf", "docx", "txt", "image"])
    p_ext.add_argument("--ollama-url", default="http://127.0.0.1:11434")

    sub.add_parser("index")
    sub.add_parser("query")
    sub.add_parser("delete")

    args = parser.parse_args()

    if args.cmd == "extract":
        if args.source_type == "pdf":
            out = extract_pdf(args.file, args.ollama_url)
        elif args.source_type == "docx":
            out = extract_docx(args.file)
        elif args.source_type == "txt":
            out = extract_txt(args.file)
        else:
            out = extract_image(args.file, args.ollama_url)
        print(json.dumps(out))
        return

    stdin_payload = json.loads(sys.stdin.read() or "{}")
    if args.cmd == "index":
        out = cmd_index(stdin_payload)
    elif args.cmd == "query":
        out = cmd_query(stdin_payload)
    else:
        out = cmd_delete(stdin_payload)
    print(json.dumps(out))


if __name__ == "__main__":
    main()
