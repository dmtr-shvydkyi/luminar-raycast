#!/usr/bin/env python3
"""Turn Figma SVG exports into the extension's icon PNGs.

    python3 scripts/icons/make-icons.py <out-dir> <file.svg> [<file.svg> ...]

Each SVG becomes <out-dir>/<svg name>.png: the section background and component-set outline that
Figma exports around a component are dropped, every fill/stroke becomes flat white (no opacity,
gradients or filters), it is rendered at 8x with NSImage (scripts/icons/render.swift), cropped to the
glyph and scaled so its longer side is 58 px, centred in an 80 px canvas — the size of the tool icons.
Needs Pillow and Swift (Xcode command line tools).
"""
import os, re, subprocess, sys, tempfile
from PIL import Image

TARGET, CANVAS = 58, 80
NUM = re.compile(r"-?\d+(?:\.\d+)?")
HERE = os.path.dirname(os.path.abspath(__file__))


def clean(svg: str, name: str) -> str:
    keep = []
    for line in svg.split("\n"):
        s = line.strip()
        if re.match(r'<rect width="[\d.]+" height="[\d.]+" fill="#1E1E1E"', s):
            continue  # section background
        if s.startswith("<rect") and "stroke-dasharray" in s:
            continue  # component-set outline
        m = re.search(r' d="([^"]*)"', s)
        if m and any(abs(float(x)) >= 200 for x in NUM.findall(m.group(1))):
            continue  # the page/section frame around the component
        if name == "keyboard-shortcuts" and re.search(r'fill-opacity="0\.0[68]"', s):
            continue  # keycap plate, keep only the ⌘ glyph
        keep.append(line)
    svg = "\n".join(keep)
    svg = re.sub(r' (fill|stroke|stop-color|flood-color)="(?!none)[^"]*"', r' \1="#FFFFFF"', svg)
    svg = re.sub(r' (fill-opacity|stroke-opacity|opacity|stop-opacity|flood-opacity)="[^"]*"', "", svg)
    return re.sub(r' filter="url\([^)]*\)"', "", svg)


def main(out_dir: str, files: list[str]) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        white, rendered = os.path.join(tmp, "white"), os.path.join(tmp, "render")
        os.makedirs(white), os.makedirs(rendered)
        for f in files:
            name = os.path.splitext(os.path.basename(f))[0]
            with open(f) as src, open(os.path.join(white, name + ".svg"), "w") as dst:
                dst.write(clean(src.read(), name))
        subprocess.run(["swift", os.path.join(HERE, "render.swift"), white, rendered], check=True)
        for png in sorted(os.listdir(rendered)):
            im = Image.open(os.path.join(rendered, png)).convert("RGBA")
            alpha = im.split()[-1]
            box = alpha.point(lambda v: 255 if v > 8 else 0).getbbox()
            if not box:
                print("empty after cleaning:", png)
                continue
            glyph = Image.merge("RGBA", (Image.new("L", im.size, 255),) * 3 + (alpha,)).crop(box)
            k = TARGET / max(glyph.size)
            glyph = glyph.resize((max(1, round(glyph.width * k)), max(1, round(glyph.height * k))), Image.LANCZOS)
            out = Image.new("RGBA", (CANVAS, CANVAS), (255, 255, 255, 0))
            out.alpha_composite(glyph, ((CANVAS - glyph.width) // 2, (CANVAS - glyph.height) // 2))
            out.save(os.path.join(out_dir, png), optimize=True)
            print("ok", os.path.join(out_dir, png))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
