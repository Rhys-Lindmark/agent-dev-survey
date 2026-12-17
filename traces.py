"""Audit of the AI traces a pull request can carry on GitHub.

For each candidate trace (PR-body text, branch prefix, bot/app author, label) this
measures its Nov 2026 volume with GitHub search, then pulls a sample of hits and
records the independent evidence in each one (the app that opened it, bot authors,
commit authors and Co-authored-by trailers, other tools' markers) so precision can
be judged per trace.

  python3 traces.py count            # volume of every candidate (cached)
  python3 traces.py sample <id>...   # pull ~25 hits per trace with evidence
  python3 traces.py judge            # per-trace precision table from the samples

Results: data/traces/counts.json, data/traces/samples/<id>.json, data/traces/precision.json
"""
import json
import random
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIR = ROOT / "data" / "traces"
MONTH = "created:2026-11-01..2026-11-30"

# id: (agent, kind, query, default) -- default says whether the tool leaves the trace
# unless the user turns it off (on), only in some modes (mode), or only by user choice (opt).
TRACES = {
    "cc_footer":   ("claude", "body",   '"Generated with Claude Code"', "on: footer in PRs Claude Code writes; includeCoAuthoredBy / attribution settings turn it off"),
    "cc_coauthor": ("claude", "body",   '"noreply@anthropic.com"', "on: Co-Authored-By: Claude trailer, visible in the PR body after a squash"),
    "cc_branch":   ("claude", "branch", "head:claude/", "mode: Claude Code on the web and the GitHub Action name branches claude/…"),
    "cx_link":     ("codex",  "body",   '"chatgpt.com/codex"', "was on: Codex cloud linked its task until Oct 2025"),
    "cx_branch":   ("codex",  "branch", "head:codex/", "on: Codex cloud, app and CLI default to codex/… branches"),
    "cx_label":    ("codex",  "label",  "label:codex", "opt: a label some repos add"),
    "cp_app":      ("copilot", "app",   "author:app/copilot-swe-agent", "on: Copilot coding agent opens the PR as its app"),
    "cp_branch":   ("copilot", "branch", "head:copilot/", "on: Copilot coding agent names branches copilot/…"),
    "cu_app":      ("cursor", "app",    "author:app/cursor", "mode: Cursor background agents can open PRs as the Cursor app"),
    "cu_branch":   ("cursor", "branch", "head:cursor/", "on: Cursor background agents name branches cursor/…"),
    "cu_coauthor": ("cursor", "body",   '"cursoragent@cursor.com"', "on: Co-authored-by: Cursor Agent trailer"),
    "dv_app":      ("devin",  "app",    "author:app/devin-ai-integration", "on: Devin opens PRs as its app"),
    "dv_body":     ("devin",  "body",   '"app.devin.ai/sessions"', "on: Devin links its session"),
    "dv_branch":   ("devin",  "branch", "head:devin/", "on: Devin names branches devin/…"),
    "gm_body":     ("gemini", "body",   '"Gemini CLI"', "none by default: mentions only"),
    "gm_coauthor": ("gemini", "body",   '"gemini-code-assist"', "mode: Gemini Code Assist bot co-author"),
    "amp_body":    ("amp",    "body",   '"ampcode.com/threads"', "on: Amp links its thread (Amp-Thread trailer)"),
    "aider_body":  ("aider",  "body",   '"aider.chat"', "on in commits (aider: prefix / co-author), rarely in PR bodies"),
    "oc_body":     ("opencode", "body", '"opencode.ai"', "on: opencode co-author / link"),
    "fac_body":    ("factory", "body",  '"factory.ai"', "on: Factory Droid links / co-author"),
    "lbl_ai":      ("any",    "label",  'label:"ai-generated"', "opt: label repos add"),
}

# Evidence for each tool that does not come from the trace being judged.
TOOL_SIGNS = {
    "claude": [r"Generated with \[?Claude Code", r"noreply@anthropic\.com", r"claude\.ai/code", r"^claude\[bot\]$"],
    "codex": [r"chatgpt-codex-connector", r"chatgpt\.com/codex", r"^codex$", r"codex@openai\.com"],
    "copilot": [r"copilot-swe-agent", r"^Copilot$", r"COPILOT CODING AGENT", r"198982749\+Copilot@users\.noreply"],
    "cursor": [r"cursoragent@cursor\.com", r"^cursor(\[bot\])?$", r"Cursor Agent", r"cursor\.com/(agents|background-agent)"],
    "devin": [r"devin-ai-integration", r"app\.devin\.ai"],
    "gemini": [r"gemini-code-assist", r"Gemini CLI"],
    "amp": [r"ampcode\.com"],
    "aider": [r"^aider:", r"aider\.chat"],
    "opencode": [r"opencode\.ai", r"opencode"],
    "factory": [r"factory\.ai", r"factory-droid", r"Droid"],
    "other_ai": [r"kimi", r"windsurf", r"kiro\.dev", r"openhands", r"sweep", r"\[bot\]"],
}


def gh(path, **params):
    args = ["gh", "api", "-X", "GET", path]
    for k, v in params.items():
        args += ["-f", f"{k}={v}"]
    for attempt in range(6):
        r = subprocess.run(args, capture_output=True, text=True)
        if r.returncode == 0:
            return json.loads(r.stdout)
        if "rate limit" in r.stderr.lower() or "403" in r.stderr:
            time.sleep(30 * (attempt + 1)); continue
        if "422" in r.stderr or "404" in r.stderr:
            return None
        time.sleep(5)
    raise RuntimeError(r.stderr[:300])


def search(q, **kw):
    time.sleep(2.2)  # search API: 30/min
    return gh("search/issues", q=q, advanced_search="true", **kw)


def load(p, default):
    return json.loads(p.read_text()) if p.exists() else default


def count():
    DIR.mkdir(parents=True, exist_ok=True)
    p = DIR / "counts.json"; c = load(p, {})
    qs = {tid: f"is:pr {t[2]} {MONTH}" for tid, t in TRACES.items()}
    qs["all"] = f"is:pr {MONTH}"
    for tid, q in qs.items():
        if tid in c: continue
        r = search(q, per_page="1")
        c[tid] = r["total_count"] if r else None
        print(f"{tid:<12} {c[tid]!s:>10}  {q}", flush=True)
        p.write_text(json.dumps(c, indent=1))
    return c


def evidence(item):
    """Independent signals from the PR itself and its commits."""
    repo = item["repository_url"].split("/repos/")[1]; n = item["number"]
    pr = gh(f"repos/{repo}/pulls/{n}") or {}
    commits = gh(f"repos/{repo}/pulls/{n}/commits", per_page="20") or []
    authors, trailers, msgs = set(), set(), []
    for c in commits:
        a = c.get("commit", {}).get("author") or {}
        authors.add(f'{a.get("name", "")} <{a.get("email", "")}>')
        if c.get("author"): authors.add(c["author"].get("login", ""))
        m = c.get("commit", {}).get("message", "")
        msgs.append(m.split("\n")[0][:100])
        trailers |= set(re.findall(r"(?im)^co-authored-by:.*$", m))
    return {
        "url": item["html_url"], "repo": repo, "user": item["user"]["login"],
        "app": (item.get("performed_via_github_app") or {}).get("slug"),
        "head": pr.get("head", {}).get("ref"), "title": item["title"][:120],
        "body": (item.get("body") or "")[-600:], "labels": [l["name"] for l in item.get("labels", [])],
        "authors": sorted(authors), "trailers": sorted(trailers), "msgs": msgs[:5],
        "additions": pr.get("additions"), "deletions": pr.get("deletions"),
    }


def sample(ids, n=25):
    (DIR / "samples").mkdir(parents=True, exist_ok=True)
    counts = load(DIR / "counts.json", {})
    for tid in ids:
        p = DIR / "samples" / f"{tid}.json"
        if p.exists(): continue
        q = f"is:pr {TRACES[tid][2]} {MONTH}"
        total = counts.get(tid) or 0
        pages = max(1, min(1000, total) // n)
        random.seed(tid)
        page = random.randint(1, pages)
        r = search(q, per_page=str(n), page=str(page), sort="created")
        items = (r or {}).get("items", [])
        out = [evidence(it) for it in items]
        p.write_text(json.dumps(out, indent=1))
        print(f"{tid}: {len(out)} sampled (page {page})", flush=True)


def signs(e, skip_field=None):
    """Which tools have evidence in a sampled PR, ignoring the field the trace itself uses."""
    fields = {"user": [e["user"]], "app": [e["app"] or ""], "body": [e["body"]],
              "authors": e["authors"], "trailers": e["trailers"], "msgs": e["msgs"], "head": [e["head"] or ""]}
    found = {}
    for tool, pats in TOOL_SIGNS.items():
        for f, vals in fields.items():
            if f == skip_field: continue
            for v in vals:
                if any(re.search(pt, v, re.I | re.M) for pt in pats):
                    found.setdefault(tool, set()).add(f)
    return {k: sorted(v) for k, v in found.items()}


def judge():
    res = {}
    for tid, (agent, kind, q, default) in TRACES.items():
        p = DIR / "samples" / f"{tid}.json"
        if not p.exists(): continue
        rows = json.loads(p.read_text())
        skip = {"body": "body", "branch": "head", "app": "app", "label": None}[kind]
        conf = other = none = 0; notes = []
        for e in rows:
            s = signs(e, skip)
            if agent in s or (agent == "any" and any(t != "other_ai" for t in s)): conf += 1
            elif any(t for t in s if t not in ("other_ai",)) or "other_ai" in s: other += 1; notes.append((e["url"], s))
            else: none += 1
        res[tid] = {"agent": agent, "kind": kind, "query": q, "default": default, "n": len(rows),
                    "confirmed": conf, "other_tool": other, "no_other_evidence": none, "other_examples": notes[:4]}
        print(f"{tid:<12} n={len(rows):<3} confirmed={conf:<3} other={other:<3} none={none}")
    (DIR / "precision.json").write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "count"
    if cmd == "count": count()
    elif cmd == "sample": sample(sys.argv[2:] or list(TRACES))
    elif cmd == "judge": judge()
