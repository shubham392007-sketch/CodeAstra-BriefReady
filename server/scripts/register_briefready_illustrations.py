#!/usr/bin/env python3
"""
Registers deduplicated meaningful vector illustrations from
pack_tech_briefready_report into public/design-library/ as the
'BriefReady Illustrated Report' collection.
"""

import json
import re
from pathlib import Path

PACK_DIR = Path("server/documents/template-packs/pack_tech_briefready_report")
ILL_INDEX_PATH = PACK_DIR / "assets" / "illustrations-index.json"
ILL_DIR = PACK_DIR / "assets" / "illustrations"
LIB_DIR = Path("public/design-library")
LIB_INDEX_PATH = LIB_DIR / "index.json"


def main():
    ills = json.loads(ILL_INDEX_PATH.read_text(encoding="utf-8"))
    meaningful = [
        x for x in ills
        if max(x["widthPx"], x["heightPx"]) >= 18 and x["pathCount"] >= 2
    ]

    shard_data = {}
    new_entries = []
    for i, item in enumerate(meaningful, start=1):
        svg_path = ILL_DIR / item["filename"]
        if not svg_path.exists():
            continue
        svg_text = svg_path.read_text(encoding="utf-8")
        vb_match = re.search(r'viewBox="([^"]+)"', svg_text)
        inner_match = re.search(r"<svg[^>]*>(.*)</svg>", svg_text, re.DOTALL)
        if not vb_match or not inner_match:
            continue
        vb = vb_match.group(1)
        inner = inner_match.group(1).strip()

        slug = f"ill-{i:03d}-{item['hash'][:6]}"
        gid = f"briefready-report:{slug}"
        shard_name = "briefready-report-0.json"
        shard_data[gid] = [vb, inner]

        pages_str = " ".join(f"page-{p}" for p in item.get("pages", []))
        kw = f"briefready technical report illustration diagram vector {pages_str}"
        new_entries.append([
            gid,
            shard_name,
            f"Report Illustration {i:03d}",
            kw,
            [["briefready-report", slug]],
        ])

    (LIB_DIR / "briefready-report-0.json").write_text(
        json.dumps(shard_data, separators=(",", ":")),
        encoding="utf-8",
    )

    lib_index = json.loads(LIB_INDEX_PATH.read_text(encoding="utf-8"))
    # Remove any previous briefready-report entries for idempotency
    lib_index["index"] = [
        e for e in lib_index["index"]
        if not str(e[0]).startswith("briefready-report:")
    ]
    lib_index["index"].extend(new_entries)
    lib_index["sources"]["briefready-report"] = {
        "name": "BriefReady Illustrated Report",
        "author": "CodeAstra / BriefReady",
        "license": "Proprietary / Internal BriefReady Collection",
        "url": "",
        "stats": {
            "unique": len(new_entries),
            "duplicates": 0,
            "aliases": 0,
            "hidden": 0,
            "rejected": 0,
        },
    }
    LIB_INDEX_PATH.write_text(
        json.dumps(lib_index, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Registered {len(new_entries)} BriefReady Report illustrations into public/design-library/index.json")


if __name__ == "__main__":
    main()
