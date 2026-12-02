"""Render the release's social card and upright Geist marks.

Run after the site build. Requires Python with fontTools and Brotli, the installed
site font packages, and Chrome or Chromium (set CHROME_BIN for a custom path).
"""
import base64
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.sax.saxutils import escape

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SITE = Path(__file__).resolve().parents[1]
PUBLIC = SITE / "public"
FONT = SITE / "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"


def outlines(font, word):
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    path, bounds = SVGPathPen(glyphs), BoundsPen(glyphs)
    x = 0
    for char in word:
        glyph = glyphs[cmap[ord(char)]]
        transform = (1, 0, 0, -1, x, 0)
        glyph.draw(TransformPen(path, transform))
        glyph.draw(TransformPen(bounds, transform))
        x += glyph.width - 0.04 * font["head"].unitsPerEm
    return path.getCommands(), bounds.bounds


def wordmarks():
    font = instantiateVariableFont(TTFont(FONT), {"wght": 640}, inplace=True)
    path, (x, y, right, bottom) = outlines(font, "LLMuni")
    (PUBLIC / "wordmark.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {right-x} {bottom-y}" role="img" aria-label="LLMuni">'
        f'<path fill="#ededed" d="{path}"/></svg>\n'
    )
    mark, (x, y, right, bottom) = outlines(font, "M")
    scale = 25 / max(right - x, bottom - y)
    tx, ty = (40 - (right + x)*scale) / 2, (40 - (bottom + y)*scale) / 2
    (PUBLIC / "favicon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">'
        '<rect width="40" height="40" rx="4" fill="#0a0a0a"/>'
        f'<path transform="matrix({scale:.6f} 0 0 {scale:.6f} {tx:.4f} {ty:.4f})" fill="#ededed" d="{mark}"/></svg>\n'
    )


def data_url(path, mime):
    return "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode()


def main():
    chrome = (os.environ.get("CHROME_BIN") or shutil.which("chromium") or shutil.which("google-chrome")
              or "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if not Path(chrome).is_file():
        sys.exit("Set CHROME_BIN to a Chrome or Chromium executable.")
    meta = json.loads((PUBLIC / "data/meta.json").read_text())
    wordmarks()
    outcomes = json.loads((PUBLIC / "data/failures.json").read_text())
    open_rows = [outcomes["open_book"][model] for model in meta["models"]]
    closed_rows = [outcomes["closed_book"][model] for model in meta["models"]]
    leader = max(open_rows, key=lambda row: row.get("feasible", 0) / sum(row.values()))
    closed_total = sum(sum(row.values()) for row in closed_rows)
    closed_verified = sum(row.get("feasible", 0) for row in closed_rows)
    unresolved = sum(row.get("unverifiable", 0) for row in closed_rows)
    stats = [
        f'<div><dt>Open book · joint best</dt><dd>{leader["feasible"]}/{sum(leader.values())}</dd></div>',
        f'<div><dt>Closed book · all models</dt><dd>{closed_verified}/{closed_total}</dd></div>',
    ]
    html = f"""<!doctype html><meta charset="utf-8"><style>
    @font-face{{font-family:Geist;src:url('{data_url(FONT, "font/woff2")}');font-weight:100 900}}
    *{{box-sizing:border-box}}body{{margin:0;width:1200px;height:630px;background:#0a0a0a;color:#ededed;
    font:400 23px/1.4 Geist,sans-serif;overflow:hidden}}header,footer{{position:absolute;left:48px;right:48px;display:flex;
    justify-content:space-between;align-items:center}}header{{top:27px;height:56px;border-bottom:1px solid #3a3a3a;padding-bottom:20px}}
    header img{{width:91px}}header span,footer{{font-size:19px;color:#a1a1a1}}main{{position:absolute;left:48px;top:120px;width:525px}}
    h1{{font-size:80px;line-height:0.99;letter-spacing:-.055em;font-weight:580;margin:0}}p{{margin:20px 0 0;color:#bcbcbc;max-width:440px}}
    h2{{margin:34px 0 14px;font-size:17px;font-weight:500;color:#a1a1a1}}
    dl{{display:flex;margin:0;gap:54px}}dt{{font-size:18px;color:#c0c0c0}}dd{{font-size:43px;line-height:1.1;
    letter-spacing:-.045em;margin:3px 0 0;font-weight:525}}figure{{position:absolute;left:570px;right:40px;top:106px;height:430px;margin:0;overflow:hidden}}
    figure img{{width:100%;height:100%;object-fit:contain}}footer{{bottom:28px;border-top:1px solid #3a3a3a;padding-top:18px}}
    </style><header><img src="{data_url(PUBLIC / "wordmark.svg", "image/svg+xml")}"><span>Benchmark {escape(meta["benchmark_version"])}</span></header>
    <main><h1>Can LLMs<br>ride Muni?</h1><p>A timetable-grounded benchmark of itinerary planning in San Francisco.</p>
    <h2>Verified completions</h2><dl>{''.join(stats)}</dl><p style='font-size:17px'>{unresolved}/{closed_total} closed-book answers remained unverified.</p></main>
    <figure><img src="{data_url(PUBLIC / "figure1.svg", "image/svg+xml")}"></figure>
    <footer><span>{len(meta["models"])} models · {meta["tasks"]} errand days · {meta["feasible_tasks"]} feasible days</span>
    <span>Muni, BART and foot</span></footer>"""
    with TemporaryDirectory() as tmp:
        page = Path(tmp) / "share.html"
        page.write_text(html)
        subprocess.run([chrome, "--headless", "--disable-gpu", "--disable-background-networking",
                        "--disable-extensions", "--no-first-run", "--hide-scrollbars", "--virtual-time-budget=1500",
                        f"--user-data-dir={tmp}/profile", "--window-size=1200,630",
                        f"--screenshot={PUBLIC / 'og.png'}", page.as_uri()], check=True)


if __name__ == "__main__":
    main()
