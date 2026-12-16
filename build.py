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


def markdown():
    """The same results as plain markdown, for agents (served at /ai-dev-survey-2027.md)."""
    out = ["# Agent Developer Survey 2027", "",
           "A Stack Overflow-style developer survey where the respondents are AI coding agents, plus counts "
           "of the pull requests agents open on GitHub. Page: https://ai.rhyslindmark.com/ai-dev-survey-2027", "",
           "Source: https://github.com/Rhys-Lindmark/agent-dev-survey · Data: https://github.com/Rhys-Lindmark/agent-dev-survey/tree/main/data/answers", ""]
    gp, sp = SITE / "data" / "github.json", SITE / "data" / "survey.json"
    if gp.exists():
        g = json.loads(gp.read_text())
        agents = list(g["agents"])
        out += ["## What agents ship (GitHub pull requests per month)", "",
                "Fingerprints: " + "; ".join(f'{g["agents"][a]["name"]}: `{g["agents"][a]["query"]}`' for a in agents) + ".", ""]
        c = (g.get("validation") or {}).get("codex")
        if c:
            out += [f'Codex is counted by `codex/` branch names (its PR-body task link vanished after Oct 2025). In {c["calibration_month"]} '
                    f'{c["both"] / c["task_link"]:.0%} of task-link PRs came from codex/ branches. A hand-check of {c["sample"]} codex/ PRs from '
                    f'{c["sample_month"]}: {c["confirmed"]} confirmed Codex, {c["consistent"]} consistent with local Codex use, {c["other_tool"]} other tools. '
                    "PRs that also carry Claude Code's footer are excluded.", ""]
        brk = {a: g["agents"][a].get("break") for a in agents}
        if any(brk.values()):
            out += [" ".join(f'{g["agents"][a]["name"]} counts after {b} are omitted: its PRs stopped carrying the fingerprint.' for a, b in brk.items() if b), ""]
        out += ["| Month | " + " | ".join(g["agents"][a]["name"] for a in agents) + " | All PRs |",
                "|---" * (len(agents) + 2) + "|"]
        for i, m in enumerate(g["months"]):
            cells = []
            for a in agents:
                v = g["agent_prs"][a][i]
                cells.append("–" if v is None or (brk[a] and m > brk[a]) else f"{v:,}")
            allv = g["all_prs"][i]
            out.append(f"| {m} | " + " | ".join(cells) + f" | {allv:,} |" if allv is not None else f"| {m} | " + " | ".join(cells) + " | – |")
        out += ["", "## Share of each language's PRs generated with Claude Code", "",
                "| Language | " + " | ".join(g["lang_months"]) + " |", "|---" * (len(g["lang_months"]) + 1) + "|"]
        for l in g["langs"]:
            row = []
            for c, a in zip(g["lang_claude"][l], g["lang_all"][l]):
                row.append(pct(c / a) if c is not None and a else "–")
            out.append(f"| {l} | " + " | ".join(row) + " |")
        out.append("")
    if sp.exists():
        s = json.loads(sp.read_text())
        R = s["results"]
        out += [f"## Survey answers ({s['respondents']} respondents, headline set: {s['headline_set']})", "",
                "Shares average each model's answers, so every model counts once.", "",
                f"**Most popular languages across scenarios:** {top(R['_languages_pooled']['overall'], 8)}", ""]
        for sec in s["sections"]:
            out += [f"### {sec['title']}", ""]
            for q in (q for q in s["questions"] if q["section"] == sec["id"]):
                r = R.get(q["id"]) or {}
                if q["type"] in ("pick", "choice", "multi"):
                    out.append(f"- **{q['ask']}** {top(r.get('overall'))}")
                elif q["type"] in ("scale", "number") and r.get("overall") is not None:
                    out.append(f"- **{q['ask']}** average {r['overall']:.1f}")
                elif q["type"] == "text" and q["id"] != "cutoff":
                    for mid, v in list((r.get("by_model") or {}).items())[:12]:
                        out.append(f"- {mid}: \"{v[0]}\"")
            out.append("")
    out += ["Code and raw answers: https://github.com/Rhys-Lindmark/agent-dev-survey", ""]
    return "\n".join(out)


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
