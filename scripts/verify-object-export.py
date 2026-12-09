"""Compare the Stage 5 editor geometry and the first exported PDF page."""

import json
import math
import sys
from pathlib import Path

import pymupdf


def verify(directory):
    saved = json.loads((directory / "geometry.json").read_text())
    canvas = saved["canvasSize"]
    shape = saved["shape"]
    with pymupdf.open(directory / "manipulated.pdf") as document:
        page = document[0]
        sx, sy = page.rect.width / canvas["width"], page.rect.height / canvas["height"]
        rotation = float(shape["transform"].removeprefix("rotate(").removesuffix("deg)"))
        angle = math.radians(rotation)
        dx, dy = shape["w"] / 2 - 1, shape["h"] / 2 - 1
        cx, cy = shape["x"] + shape["w"] / 2, shape["y"] + shape["h"] / 2
        corners = [
            ((cx + x * math.cos(angle) - y * math.sin(angle)) * sx,
             (cy + x * math.sin(angle) + y * math.cos(angle)) * sy)
            for x in (-dx, dx) for y in (-dy, dy)
        ]
        xs, ys = zip(*corners)
        expected = (min(xs), min(ys), max(xs), max(ys))
        curve = next(
            drawing for drawing in page.get_drawings()
            if drawing.get("color")
            and max(abs(a - b) for a, b in zip(drawing["color"], (254 / 255, 105 / 255, 90 / 255))) < 0.01
            and max(abs(a - b) for a, b in zip(drawing["rect"], expected)) < 2
        )
        title = " ".join(saved["text"].split())
        spans = [
            (trace["seqno"], trace["dir"], "".join(chr(character[0]) for character in trace["chars"]))
            for trace in page.get_texttrace()
        ]
        matches = [span for span in spans if title in " ".join(span[2].split())]
        assert len(matches) == 1, (title, matches)
        assert matches[0][0] > curve["seqno"], (matches[0], curve["seqno"])
        title_rotation = float(saved["title"]["transform"].removeprefix("rotate(").removesuffix("deg)"))
        assert abs(math.degrees(math.atan2(matches[0][1][1], matches[0][1][0])) - title_rotation) < 0.2
        assert saved["landscape"] == (page.rect.width > page.rect.height)
        page.get_pixmap(matrix=pymupdf.Matrix(1.25, 1.25)).save(directory / "exported-page.png")
        print(directory.name, "PDF object bounds", tuple(round(v, 2) for v in curve["rect"]),
              "text and graphic rotations", title_rotation, rotation, "pages", len(document))


if __name__ == "__main__":
    for argument in sys.argv[1:]:
        verify(Path(argument))
