"""Exhaust: real-world trails of AI coding beyond PR markers.

  python3 exhaust.py collect   # SDK downloads (npm, PyPI) and config-file commit counts (GitHub)
  python3 exhaust.py build     # -> site/data/exhaust.json (adds data/exhaust-reported.json as is)

Reported figures (Ramp AI Index, company revenue) are typed in by hand from their
sources, with date and URL, in data/exhaust-reported.json.
"""
import calendar
import json
import subprocess
import sys
import time
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "data" / "exhaust-cache.json"
REPORTED = ROOT / "data" / "exhaust-reported.json"
OUT = ROOT / "site" / "data" / "exhaust.json"
MONTHS = [f"{y}-{m:02d}" for y in (2025, 2026) for m in range(1, 13) if f"{y}-{m:02d}" <= "2026-11"]

NPM = {"Anthropic": "@anthropic-ai/sdk", "OpenAI": "openai", "Google": "@google/genai"}
PYPI = {"Anthropic": "anthropic", "OpenAI": "openai", "Google": "google-genai"}
# Commits whose message names the file: a proxy for repos adding or editing it.
CONFIG = {"AGENTS.md": '"AGENTS.md"', "CLAUDE.md": '"CLAUDE.md"', ".cursorrules / .cursor/rules": '".cursorrules" OR ".cursor/rules"',
          "copilot-instructions.md": '"copilot-instructions"', "GEMINI.md": '"GEMINI.md"', ".windsurfrules": '".windsurfrules"'}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "agent-dev-survey"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def collect():
    c = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    for who, pkg in NPM.items():
        m = Counter()
        for a, b in (("2025-01-01", "2025-12-31"), ("2026-01-01", "2026-11-30")):
            for x in get(f"https://api.npmjs.org/downloads/range/{a}:{b}/{pkg}").get("downloads", []):
                m[x["day"][:7]] += x["downloads"]
        c[f"npm|{who}"] = dict(m)
    for who, pkg in PYPI.items():
        m = Counter()
        for x in get(f"https://pypistats.org/api/packages/{pkg}/overall?mirrors=false").get("data", []):
            m[x["date"][:7]] += x["downloads"]
        c[f"pypi|{who}"] = dict(m)
    CACHE.write_text(json.dumps(c, indent=0))
    for name, q in CONFIG.items():
        for mo in MONTHS:
            k = f"cfg|{name}|{mo}"
            if k in c: continue
            y, m = map(int, mo.split("-"))
            rng = f"committer-date:{mo}-01..{mo}-{calendar.monthrange(y, m)[1]:02d}"
            time.sleep(15)  # 2026-12-16: 4.5s tripped the secondary limit (shared with the PR sampler)
            r = subprocess.run(["gh", "api", "-X", "GET", "search/commits", "-f", f"q={q} {rng}", "-f", "per_page=1", "--jq", ".total_count"],
                               capture_output=True, text=True)
            if r.returncode: print("fail", k, r.stderr[:120]); time.sleep(90); continue
            c[k] = int(r.stdout.strip()); CACHE.write_text(json.dumps(c, indent=0))
            print(k, c[k], flush=True)


def build():
    c = json.loads(CACHE.read_text())
    out = {"months": MONTHS,
           "npm": {w: [c[f"npm|{w}"].get(m) for m in MONTHS] for w in NPM},
           "pypi_months": sorted({m for w in PYPI for m in c[f"pypi|{w}"]})[:-1],  # drop the partial current month
           "npm_packages": NPM, "pypi_packages": PYPI, "config_queries": CONFIG,
           "config": {n: [c.get(f"cfg|{n}|{m}") for m in MONTHS] for n in CONFIG}}
    out["pypi"] = {w: [c[f"pypi|{w}"].get(m) for m in out["pypi_months"]] for w in PYPI}
    if REPORTED.exists():
        out["reported"] = json.loads(REPORTED.read_text())
    OUT.write_text(json.dumps(out, indent=1)); print("wrote", OUT)


if __name__ == "__main__":
    {"collect": collect, "build": build}[sys.argv[1]]()
