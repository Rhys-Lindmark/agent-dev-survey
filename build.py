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
        ms, last = g["months"], len(g["months"]) - 1
        ai = g.get("ai_any") or [sum(g["agent_prs"][a][i] or 0 for a in agents) for i in range(len(ms))]
        out += ["## Exhaust: AI traces on GitHub (measured)", "",
                f"Pull requests with an AI-tool marker: {ai[last]:,} of {g['all_prs'][last]:,} PRs in {ms[last]} "
                f"({ai[last] / g['all_prs'][last]:.1%}). A lower bound: tools whose markers are off or absent are not counted, "
                "and a marker means an AI tool wrote at least part of the PR, not that no human was involved.", "",
                "### How we detect AI PRs", "",
                "Per-tool detectors (GitHub advanced search, traces joined with OR): "
                + "; ".join(f'{g["agents"][a]["name"]}: `{g["agents"][a]["query"]}`' for a in agents) + ".", "",
                f"Every candidate trace, its {g.get('traces_month', ms[last])} volume, and how many PRs in a random sample showed "
                "independent evidence of the same tool (the app that opened it, a commit by the tool, its co-author line):", "",
                "| Tool | Trace | Kind | PRs | Confirmed in sample | Used |", "|---|---|---|---|---|---|"]
        used = {t for a in agents for t in g["agents"][a].get("traces", [])}
        for k, t in sorted((g.get("traces") or {}).items(), key=lambda kv: (kv[0] not in used, -(kv[1].get("count") or 0))):
            out.append(f'| {g["agents"].get(t["agent"], {}).get("name", t["agent"])} | `{t["query"]}` | {t["kind"]} | '
                       f'{t.get("count") or 0:,} | {t["confirmed"]}/{t["n"]} | {"yes" if k in used else "no"} |')
        out += ["", "| Month | " + " | ".join(g["agents"][a]["name"] for a in agents) + " | Any marker | All PRs |",
                "|---" * (len(agents) + 3) + "|"]
        f = lambda v: "–" if v is None else f"{v:,}"
        for i, m in enumerate(ms):
            out.append(f"| {m} | " + " | ".join(f(g["agent_prs"][a][i]) for a in agents) + f" | {f(ai[i])} | {f(g['all_prs'][i])} |")
        if g.get("lang_ai"):
            lms = g["lang_months"]; q3 = list(range(max(0, len(lms) - 3), len(lms)))
            A = {l: sum(g["lang_ai"][l][i] or 0 for i in q3) for l in g["langs"]}
            U = {l: sum(max(0, (g["lang_all"][l][i] or 0) - (g["lang_ai"][l][i] or 0)) for i in q3) for l in g["langs"]}
            tA, tU = sum(A.values()), sum(U.values())
            rows = sorted(((l, (A[l] / tA) / (U[l] / tU) if U[l] else 0) for l in g["langs"]), key=lambda x: -x[1])
            out += ["", f"### Which languages AI over-writes ({lms[q3[0]]} to {lms[q3[-1]]})", "",
                    "Index = a language's share of AI-marked PRs / its share of PRs with no AI marker, by repository primary language, "
                    f"within these {len(g['langs'])} languages. Over 1.0 means AI tools write it more than everyone else.", "",
                    "| Language | AI-marked share | Unmarked share | Index |", "|---|---|---|---|"]
            for l, x in rows:
                out.append(f"| {l} | {A[l] / tA:.1%} | {U[l] / tU:.1%} | {x:.2f}x |")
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
