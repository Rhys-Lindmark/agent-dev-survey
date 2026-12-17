#!/usr/bin/env python3
"""Build dist/: one self-contained index.html (CSS and JS inlined) plus data/.

The page is mounted at ai.rhyslindmark.com/ai-dev-survey-2027 through a proxy
that rewrites href="/..." but not script src, so everything ships in one file.
"""
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE, DIST = ROOT / "site", ROOT / "dist"

def pct(x):
    return "–" if x is None else f"{x * 100:.1f}%" if x < 0.1 else f"{x * 100:.0f}%"


def top(shares, n=6):
    items = sorted((shares or {}).items(), key=lambda kv: -kv[1])[:n]
    return ", ".join(f"{k} {pct(v)}" for k, v in items) or "–"


from twin import markdown  # the .md twin mirrors the page; see twin.py


if DIST.exists():
    shutil.rmtree(DIST)
(DIST / "data").mkdir(parents=True)
html = (SITE / "index.html").read_text()
html = html.replace("/*STYLE*/", (SITE / "style.css").read_text())
html = html.replace("/*SCRIPT*/", (SITE / "app.js").read_text().replace("</script", "<\\/script"))
(DIST / "index.html").write_text(html)
for f in (SITE / "data").glob("*.json"):
    shutil.copy(f, DIST / "data" / f.name)
(DIST / "index.md").write_text(markdown())
print(f"built dist/ ({len(html) // 1024} KB page, {len(list((DIST / 'data').iterdir()))} data files)")
