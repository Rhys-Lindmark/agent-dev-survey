#!/usr/bin/env python3
"""What coding agents actually ship: pull-request counts from GitHub search.

Standard library only. Uses the `gh` CLI for auth (run `gh auth login` once).

  python3 github_signals.py collect    query GitHub (cached; safe to re-run)
  python3 github_signals.py build      write site/data/github.json from the cache

Every PR an agent opens leaves a fingerprint we can search for:

  Claude Code    the PR body says "Generated with Claude Code"
  OpenAI Codex   the PR comes from a codex/... branch (Codex's default branch
                 prefix), minus PRs that carry Claude Code's footer
  Copilot agent  opened by the GitHub App copilot-swe-agent
  Devin          opened by the GitHub App devin-ai-integration
  Cursor         opened by the GitHub App cursor (background agents)

Counts come from the search API's total_count. A PR's "language" is the primary
language of its repository, as GitHub detects it. Agents that leave no
fingerprint (most local use of Cursor, Gemini CLI, Aider, etc.) are invisible
here, so these are floors, not totals.
"""
from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "data" / "github-cache.json"
OUT = ROOT / "site" / "data" / "github.json"

# Per-agent detectors: every trace that held up on a hand-checked sample, joined with OR
# (GitHub's advanced search), so each PR counts once per agent. See traces.py and
# data/traces/precision.json for each trace's volume and precision.
AGENTS = {
    "claude": {"name": "Claude Code", "maker": "Anthropic",
               "q": '("Generated with Claude Code" OR "noreply@anthropic.com" OR head:claude/)',
               "traces": ["cc_footer", "cc_coauthor", "cc_branch"]},
    "codex": {"name": "Codex", "maker": "OpenAI",
              "q": 'head:codex/ NOT "Generated with Claude Code" NOT "noreply@anthropic.com"',
              "traces": ["cx_branch"]},
    "copilot": {"name": "Copilot", "maker": "GitHub", "q": "(author:app/copilot-swe-agent OR head:copilot/)",
                "traces": ["cp_app", "cp_branch"]},
    "cursor": {"name": "Cursor", "maker": "Anysphere", "q": '(author:app/cursor OR head:cursor/ OR "cursoragent@cursor.com")',
               "traces": ["cu_app", "cu_branch", "cu_coauthor"]},
    "devin": {"name": "Devin", "maker": "Cognition", "q": '(author:app/devin-ai-integration OR head:devin/ OR "app.devin.ai/sessions")',
              "traces": ["dv_app", "dv_branch", "dv_body"]},
}
# Any AI-tool marker: the union of every detector above, one count per PR.
AI_ANY = "(" + " OR ".join(['"Generated with Claude Code"', '"noreply@anthropic.com"', "head:claude/", "head:codex/",
                            "author:app/copilot-swe-agent", "head:copilot/", "author:app/cursor", "head:cursor/",
                            '"cursoragent@cursor.com"', "author:app/devin-ai-integration", "head:devin/",
                            '"app.devin.ai/sessions"']) + ")"

LANGS = ["TypeScript", "Python", "JavaScript", "Go", "Rust", "Java", "C#", "C++", "C",
         "PHP", "Ruby", "Swift", "Kotlin", "Dart", "Shell", "Zig", "Elixir", "HTML"]

# Config and context files agents read. Code search counts files (approximate).
CONFIG_FILES = {
    "AGENTS.md": "filename:AGENTS.md",
    "CLAUDE.md": "filename:CLAUDE.md",
    "GEMINI.md": "filename:GEMINI.md",
    ".cursorrules": "filename:.cursorrules",
    ".cursor/rules": "path:.cursor/rules",
    "copilot-instructions.md": "path:.github filename:copilot-instructions.md",
    ".claude/skills": "path:.claude/skills filename:SKILL.md",
    ".mcp.json": "filename:.mcp.json",
    "llms.txt": "filename:llms.txt",
}

# Months after which an agent's fingerprint stopped working. Empty now: Codex's
# old fingerprint (a chatgpt.com/codex/tasks/... link in the PR body) vanished
# after Oct 2025, so Codex is counted by its branch prefix instead.
BREAKS = {}

# How the fingerprints were checked (2026-12-16), shown on the page.
VALIDATION = {
    "codex": {
        "old_query": '"chatgpt.com/codex/tasks"',
        "calibration_month": "2025-10",
        "branch": 410733, "task_link": 420718, "both": 398192,
        "sample_month": "2026-11", "sample": 30, "confirmed": 15, "consistent": 13, "other_tool": 2,
        "claude_overlap": 39798,
        "note": "Confirmed: opened through OpenAI's chatgpt-codex-connector GitHub app, or committed by Codex. "
                "Consistent: codex/ branch, human-authored commits, no other agent's marker (Codex CLI's default). "
                "Other tool: a Kimi cron job and a custom bot reusing the codex/ prefix.",
    },
    "copilot": {
        "branch_vs_app": {"2026-03": [314145, 309097], "2026-06": [68255, 65634], "2026-10": [61091, 56950],
                          "2026-11": [38811, 15622]},
        "note": "Copilot is counted by its app OR its copilot/ branches. The two agreed within 7% in Mar, Jun and Oct 2026, but in "
                "Nov 2026 the app opened 15.6k PRs against 38.8k on copilot/ branches, and only 1 of 25 sampled app PRs used a copilot/ "
                "branch. Copilot's fall from 314k PRs in Mar 2026 may partly be a change in the traces it leaves, not only in use.",
    },
}

FIRST_MONTH = (2025, 1)
LAST_MONTH = (2026, 11)  # last complete month at collection time
LANG_FROM = (2025, 3)    # Claude Code's research preview shipped late Feb 2025
LANG_STEP = 2            # language series sample every other month: Mar 2025 ... Nov 2026
MERGE_MONTH = (2026, 10)  # a month old, so most PRs have had time to be decided


def months(start, end, step=1):
    y, m = start
    while (y, m) <= end:
        yield y, m
        m += step
        while m > 12:
            y, m = y + 1, m - 12


def mrange(y, m):
    last = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1)).day
    return f"created:{y}-{m:02d}-01..{y}-{m:02d}-{last:02d}"


def mkey(y, m):
    return f"{y}-{m:02d}"


def load_cache():
    return json.loads(CACHE.read_text()) if CACHE.exists() else {}


def save_cache(c):
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".tmp")
    tmp.write_text(json.dumps(c, indent=0, sort_keys=True))
    tmp.replace(CACHE)


def search(kind: str, q: str) -> int:
    """total_count for one search; retries on rate limits."""
    endpoint = "search/issues" if kind == "issues" else "search/code"
    for attempt in range(8):
        extra = ["-f", "advanced_search=true"] if kind == "issues" else []
        p = subprocess.run(["gh", "api", "-X", "GET", endpoint, "-f", f"q={q}", "-f", "per_page=1", *extra,
                            "--jq", ".total_count"], capture_output=True, text=True)
        if p.returncode == 0 and p.stdout.strip().isdigit():
            return int(p.stdout.strip())
        err = (p.stderr or p.stdout).strip()
        wait = 20 * (attempt + 1) if "rate limit" in err.lower() or "403" in err or "429" in err else 5
        print(f"  retry in {wait}s: {err[:120]}", file=sys.stderr)
        time.sleep(wait)
    raise RuntimeError(f"search failed: {q}")


def lang_months():
    """Every other month from LANG_FROM, plus every month of the last quarter (pooled for the headline)."""
    ms = {mkey(*x) for x in months(LANG_FROM, LAST_MONTH, LANG_STEP)}
    y, m = LAST_MONTH
    for k in range(3):
        mm, yy = m - k, y
        while mm < 1: mm, yy = mm + 12, yy - 1
        ms.add(mkey(yy, mm))
    return sorted(ms)


def plan():
    """Every (cache key, kind, query) the build needs."""
    jobs = []
    for y, m in months(FIRST_MONTH, LAST_MONTH):
        r = mrange(y, m)
        jobs.append((f"all|{mkey(y, m)}", "issues", f"is:pr {r}"))
        jobs.append((f"aiany|{mkey(y, m)}", "issues", f"is:pr {AI_ANY} {r}"))
        for a, spec in AGENTS.items():
            jobs.append((f"det|{a}|{mkey(y, m)}", "issues", f"is:pr {spec['q']} {r}"))
    for mk in lang_months():
        y, m = map(int, mk.split("-")); r = mrange(y, m)
        for lang in LANGS:
            jobs.append((f"lang|all|{lang}|{mk}", "issues", f'is:pr language:"{lang}" {r}'))
            jobs.append((f"lang|aiany|{lang}|{mk}", "issues", f'is:pr {AI_ANY} language:"{lang}" {r}'))
    y, m = LAST_MONTH
    for a, spec in AGENTS.items():
        for lang in LANGS:
            jobs.append((f"dlang|{a}|{lang}|{mkey(y, m)}", "issues",
                         f'is:pr {spec["q"]} language:"{lang}" {mrange(y, m)}'))
    # Merge-rate queries were dropped 2026-12-16 with the merge section (cached results kept).
    for name, q in CONFIG_FILES.items():
        jobs.append((f"config|{name}", "code", q))
    return jobs


def collect():
    """One request at a time, started no faster than the search API's limits
    (30/min issues, 10/min code). Concurrent searches trip the secondary limit."""
    import threading
    from concurrent.futures import ThreadPoolExecutor
    cache = load_cache()
    todo = [j for j in plan() if j[0] not in cache]
    # The language index needs the last three months first; per-tool language detail is least urgent.
    last3 = tuple(lang_months()[-3:])
    # 2026-12-16: OR queries are throttled to about one per 2 to 3 minutes, so collect only what the
    # language index needs (the last three months); older language months and per-tool detail stay as cached.
    todo = [j for j in todo if not j[0].startswith(("dlang|", "lang|")) or (j[0].startswith("lang|") and j[0].endswith(last3))]
    print(f"{len(todo)} queries to run ({len(cache)} cached)")
    lock, gate, last = threading.Lock(), threading.Lock(), [0.0]
    done = [0]

    def one(job):
        key, kind, q = job
        with gate:
            wait = last[0] + (6.5 if kind == "code" else 20) - time.time()  # OR queries trip the secondary limit at 2s
            if wait > 0:
                time.sleep(wait)
            last[0] = time.time()
        n = search(kind, q)
        with lock:
            cache[key] = n
            done[0] += 1
            if done[0] % 10 == 0 or done[0] == len(todo):
                save_cache(cache)
                print(f"  {done[0]}/{len(todo)}  {key} = {n:,}", flush=True)

    with ThreadPoolExecutor(1) as ex:  # 2 in flight tripped GitHub's secondary rate limit
        list(ex.map(one, todo))
    save_cache(cache)
    cache["_collected"] = dt.date.today().isoformat()
    save_cache(cache)


# Concentration check for the language index (2026-12-16): 100 Claude Code-marked PRs per language on
# 2026-10-14 and 2026-11-18 (GitHub search, default order), grouped by repository.
CONCENTRATION = {
    "checked": {"Swift": [66, 59, 0.18, "manaflow-ai/cmux"], "TypeScript": [85, 82, 0.08, "hiephv1-0385/rendiff-fixtures"],
                "Rust": [69, 68, 0.10, "seo-rii/latexd"], "Ruby": [63, 74, 0.09, "Spinoza0/homebrew-tap"]},
    "note": "A rough concentration check (100 PRs with the Claude Code footer on each of two days, in GitHub's relevance order, for Swift, "
            "TypeScript, Rust and Ruby) found 59 to 85 repositories per sample and no single repository above 18% of one (manaflow-ai/cmux, "
            "in Swift). It does not cover branch-marked PRs, other tools, Java or the unmarked PRs.",
}


def build():
    c = load_cache()
    ms = [mkey(*x) for x in months(FIRST_MONTH, LAST_MONTH)]
    last = mkey(*LAST_MONTH)
    lms = [m for m in lang_months() if all(f"lang|all|{l}|{m}" in c and f"lang|aiany|{l}|{m}" in c for l in LANGS)]
    traces = json.loads((ROOT / "data" / "traces" / "precision.json").read_text()) if (ROOT / "data" / "traces" / "precision.json").exists() else {}
    tcounts = json.loads((ROOT / "data" / "traces" / "counts.json").read_text()) if (ROOT / "data" / "traces" / "counts.json").exists() else {}
    out = {
        "collected": c.get("_collected"),
        "months": ms,
        "lang_months": lms,
        "agents": {a: {"name": s["name"], "maker": s["maker"], "query": s["q"], "traces": s["traces"], "break": BREAKS.get(a)}
                   for a, s in AGENTS.items()},
        "ai_any_query": AI_ANY,
        "langs": LANGS,
        "all_prs": [c.get(f"all|{m}") for m in ms],
        "ai_any": [c.get(f"aiany|{m}") for m in ms],
        "agent_prs": {a: [c.get(f"det|{a}|{m}") for m in ms] for a in AGENTS},
        "lang_all": {l: [c.get(f"lang|all|{l}|{m}") for m in lms] for l in LANGS},
        "lang_ai": {l: [c.get(f"lang|aiany|{l}|{m}") for m in lms] for l in LANGS},
        "lang_by_agent_last": {a: {l: c.get(f"dlang|{a}|{l}|{last}") for l in LANGS} for a in AGENTS},
        "config_files": {n: c.get(f"config|{n}") for n in CONFIG_FILES},
        "validation": VALIDATION, "concentration": CONCENTRATION,
        "traces": {k: {**v, "count": tcounts.get(k)} for k, v in traces.items()},
        "traces_month": "2026-11",
        "config_queries": CONFIG_FILES,
    }
    prec = {}
    for a, sp in AGENTS.items():
        ws = [(tcounts.get(t) or 0, traces[t]["confirmed"] / traces[t]["n"]) for t in sp["traces"] if t in traces and traces[t].get("n")]
        prec[a] = sum(w * r for w, r in ws) / sum(w for w, _ in ws) if ws and sum(w for w, _ in ws) else None
    i = ms.index(last)
    tool_sum = sum(out["agent_prs"][a][i] or 0 for a in AGENTS)
    corr = sum((out["agent_prs"][a][i] or 0) * (prec[a] if prec[a] is not None else 1) for a in AGENTS)
    out["corroborated"] = {"month": last, "precision": prec,
                           "prs": round(out["ai_any"][i] * corr / tool_sum) if tool_sum and out["ai_any"][i] else None,
                           "note": "Each tool's count weighted by the share of its sampled PRs (25 per trace, one page of recent results) that showed "
                                   "independent evidence of the same tool. Unconfirmed is not wrong: Codex run locally commits as the developer."}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1))
    missing = sum(1 for k, _, _ in plan() if k not in c)
    print(f"wrote {OUT.relative_to(ROOT)} ({missing} queries still missing)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "collect"
    {"collect": collect, "build": build}[cmd]()
