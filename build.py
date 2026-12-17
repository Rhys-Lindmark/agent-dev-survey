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
           "A Stack Overflow-style developer survey where the respondents are AI coding agents. Each finding sets up to three kinds of evidence "
           "side by side: Asked (the survey), In PRs (GitHub pull requests with an AI-tool marker vs PRs without one) and Live (models run on a task: "
           "Open AEO's buyer questions; first-try coding tests coming). Page: https://ai.rhyslindmark.com/ai-dev-survey-2027", "",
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
                *(["### How we detect AI PRs", ""] if g.get("traces") else []),
                "Per-tool detectors (GitHub advanced search, traces joined with OR): "
                + "; ".join(f'{g["agents"][a]["name"]}: `{g["agents"][a]["query"]}`' for a in agents) + ".", "",
                *([f"Every candidate trace, its {g.get('traces_month', ms[last])} volume, and how many PRs in a random sample showed "
                "independent evidence of the same tool (the app that opened it, a commit by the tool, its co-author line):", "",
                "| Tool | Trace | Kind | PRs | Confirmed in sample | Used |", "|---|---|---|---|---|---|"] if g.get("traces") else [])]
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
                f"Shares average the {sum(1 for m in s['models'] if m['set'] == s['headline_set'])} current models' answers equally; older models are in the raw data.", "",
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
    stp, prp = SITE / "data" / "stack.json", SITE / "data" / "prs.json"
    if prp.exists():
        pr = json.loads(prp.read_text()); G = pr["groups"]
        out += [f"## In PRs: a random sample of PRs ({pr['days'][0]} to {pr['days'][1]})", "",
                f"{G['ai']['n']:,} AI-marked and {G['unmarked']['n']:,} unmarked PRs. Work type classified by {pr['model']} from title, body and file paths.", "",
                "| Work type | AI-marked PRs | Unmarked PRs |", "|---|---|---|"]
        for k in pr["kinds_order"]:
            out.append(f"| {k} | {pct(G['ai']['kinds'].get(k, 0) / max(1, G['ai']['n_classified']))} | {pct(G['unmarked']['kinds'].get(k, 0) / max(1, G['unmarked']['n_classified']))} |")
        out += ["", f"Median PR size (lines added + deleted): AI-marked {G['ai']['median_lines']}, unmarked {G['unmarked']['median_lines']}. "
                f"Change a test file: AI-marked {pct(G['ai']['touch_tests'] / max(1, G['ai']['n']))}, unmarked {pct(G['unmarked']['touch_tests'] / max(1, G['unmarked']['n']))}.", ""]
    if stp.exists():
        st = json.loads(stp.read_text())
        out += ["## Stack: Asked vs In PRs vs Live", "",
                "Asked = survey answer share (as the developer, no requirements). In PRs = among sampled PRs that add a dependency for one of the topic's tools, "
                f"the share adding each. Live = share of Open AEO answers ({st['aeo']['models']} models, asked as a buyer with a stated team, needs and budget; "
                f"{st['aeo']['url']}) that put the tool first. Different framings, so some gaps are the question, not the model.", "",
                "| Topic | Tool | Asked | AI-marked PRs | Unmarked PRs | Live (AEO) |", "|---|---|---|---|---|---|"]
        for t in st["topics"]:
            P = t.get("prs") or {}
            prs = lambda g, k: (f"{P[g]['counts'].get(k, 0)}/{P[g]['n']}" if P.get(g, {}).get("n") else "–")
            for k in t["tools"]:
                a_, l_ = (t.get("asked") or {}).get(k), (t.get("live") or {}).get(k)
                if not (a_ or l_ or any(P.get(g, {}).get("counts", {}).get(k) for g in P)): continue
                out.append(f"| {t['label']}{' ([AEO](https://ai.rhyslindmark.com/aeo/' + t['aeo']['slug'] + '))' if t.get('aeo') else ''} | {k} | {pct(a_) if a_ is not None else '–'} | {prs('ai', k)} | {prs('unmarked', k)} | {pct(l_) if l_ is not None else '–'} |")
        if st.get("own"):
            o = st["own"]
            out += ["", f"Live own-maker check ({o['headline']}, top pick per model): " + "; ".join(f"{m}: {v['own']} of {v['n']} models pick {o['product'][m]} ({', '.join(v['picks'])})" for m, v in o["makers"].items()) + "."]
        out.append("")
    if sp.exists():
        sp_ = json.loads(sp.read_text()); M = {m["id"]: m for m in sp_["models"]}
        own = sp_.get("self_preference") or {}
        out += ["## Do models name their own maker? (Asked, every model)", "", "| Model | Maker | Default LLM API | Own | Coding-agent model | Own |", "|---|---|---|---|---|---|"]
        for mid, r in (own.get("llm_api") or {}).items():
            c = (own.get("llm_coding") or {}).get(mid) or {}
            out.append(f"| {M[mid]['name']} | {M[mid]['maker']} | {r.get('top')} | {pct(r.get('own'))} | {c.get('top')} | {pct(c.get('own'))} |")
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
