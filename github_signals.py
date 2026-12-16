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
  Jules          opened by the GitHub App google-labs-jules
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

AGENTS = {
    "claude": {"name": "Claude Code", "maker": "Anthropic", "q": '"Generated with Claude Code"'},
    "codex": {"name": "Codex", "maker": "OpenAI", "q": 'head:codex/ NOT "Generated with Claude Code"'},
    "copilot": {"name": "Copilot coding agent", "maker": "GitHub", "q": "author:app/copilot-swe-agent"},
    "devin": {"name": "Devin", "maker": "Cognition", "q": "author:app/devin-ai-integration"},
    "jules": {"name": "Jules", "maker": "Google", "q": "author:app/google-labs-jules"},
    "cursor": {"name": "Cursor agent", "maker": "Anysphere", "q": "author:app/cursor"},
}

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
        "note": "Copilot's copilot/ branches and its app agree through October 2026, so its decline is real. "
                "In November about 23k copilot/ PRs did not come through its app, so November may be undercounted.",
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
        p = subprocess.run(["gh", "api", "-X", "GET", endpoint, "-f", f"q={q}", "-f", "per_page=1",
                            "--jq", ".total_count"], capture_output=True, text=True)
        if p.returncode == 0 and p.stdout.strip().isdigit():
            return int(p.stdout.strip())
        err = (p.stderr or p.stdout).strip()
        wait = 20 * (attempt + 1) if "rate limit" in err.lower() or "403" in err or "429" in err else 5
        print(f"  retry in {wait}s: {err[:120]}", file=sys.stderr)
        time.sleep(wait)
    raise RuntimeError(f"search failed: {q}")


def plan():
    """Every (cache key, kind, query) the build needs."""
    jobs = []
    for y, m in months(FIRST_MONTH, LAST_MONTH):
        r = mrange(y, m)
        jobs.append((f"all|{mkey(y, m)}", "issues", f"is:pr {r}"))
        for a, spec in AGENTS.items():
            jobs.append((f"agent|{a}|{mkey(y, m)}", "issues", f"is:pr {spec['q']} {r}"))
    for y, m in months(LANG_FROM, LAST_MONTH, LANG_STEP):
        r = mrange(y, m)
        for lang in LANGS:
            jobs.append((f"lang|all|{lang}|{mkey(y, m)}", "issues", f'is:pr language:"{lang}" {r}'))
            jobs.append((f"lang|claude|{lang}|{mkey(y, m)}", "issues",
                         f'is:pr {AGENTS["claude"]["q"]} language:"{lang}" {r}'))
    y, m = LAST_MONTH
    for a, spec in AGENTS.items():
        if a == "claude":
            continue
        for lang in LANGS:
            jobs.append((f"lang|{a}|{lang}|{mkey(y, m)}", "issues",
                         f'is:pr {spec["q"]} language:"{lang}" {mrange(y, m)}'))
    y, m = MERGE_MONTH
    for a, spec in AGENTS.items():
        jobs.append((f"merged|{a}|{mkey(y, m)}", "issues", f"is:pr {spec['q']} is:merged {mrange(y, m)}"))
        jobs.append((f"open|{a}|{mkey(y, m)}", "issues", f"is:pr {spec['q']} is:open {mrange(y, m)}"))
    jobs.append((f"merged|all|{mkey(y, m)}", "issues", f"is:pr is:merged {mrange(y, m)}"))
    jobs.append((f"open|all|{mkey(y, m)}", "issues", f"is:pr is:open {mrange(y, m)}"))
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
    print(f"{len(todo)} queries to run ({len(cache)} cached)")
    lock, gate, last = threading.Lock(), threading.Lock(), [0.0]
    done = [0]

    def one(job):
        key, kind, q = job
        with gate:
            wait = last[0] + (6.5 if kind == "code" else 2.1) - time.time()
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


def build():
    c = load_cache()
    ms = [mkey(*x) for x in months(FIRST_MONTH, LAST_MONTH)]
    lms = [mkey(*x) for x in months(LANG_FROM, LAST_MONTH, LANG_STEP)]
    last = mkey(*LAST_MONTH)
    mm = mkey(*MERGE_MONTH)
    out = {
        "collected": c.get("_collected"),
        "months": ms,
        "lang_months": lms,
        "agents": {a: {**{k: v for k, v in s.items() if k != "q"}, "query": s["q"], "break": BREAKS.get(a)}
                   for a, s in AGENTS.items()},
        "langs": LANGS,
        "all_prs": [c.get(f"all|{m}") for m in ms],
        "agent_prs": {a: [c.get(f"agent|{a}|{m}") for m in ms] for a in AGENTS},
        "lang_all": {l: [c.get(f"lang|all|{l}|{m}") for m in lms] for l in LANGS},
        "lang_claude": {l: [c.get(f"lang|claude|{l}|{m}") for m in lms] for l in LANGS},
        "lang_by_agent_last": {a: {l: c.get(f"lang|{a}|{l}|{last}") for l in LANGS} for a in AGENTS},
        "merge_month": mm,
        "merge": {a: {"total": c.get(f"agent|{a}|{mm}"), "merged": c.get(f"merged|{a}|{mm}"),
                      "open": c.get(f"open|{a}|{mm}")} for a in AGENTS},
        "config_files": {n: c.get(f"config|{n}") for n in CONFIG_FILES},
        "validation": VALIDATION,
        "config_queries": CONFIG_FILES,
    }
    out["merge"]["all"] = {"total": c.get(f"all|{mm}"), "merged": c.get(f"merged|all|{mm}"),
                           "open": c.get(f"open|all|{mm}")}
    for a in AGENTS:
        out["lang_by_agent_last"][a] = out["lang_by_agent_last"][a] if a != "claude" else \
            {l: c.get(f"lang|claude|{l}|{last}") for l in LANGS}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1))
    missing = sum(1 for k, _, _ in plan() if k not in c)
    print(f"wrote {OUT.relative_to(ROOT)} ({missing} queries still missing)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "collect"
    {"collect": collect, "build": build}[cmd]()
