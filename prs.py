"""What AI-marked PRs actually contain, measured on a random sample, to set beside
what models say about themselves.

  python3 prs.py sample     # ~2,000 AI-marked and ~2,000 unmarked PRs, Sep-Nov 2026
  python3 prs.py files      # changed files, size and lockfiles for each (GitHub core API)
  python3 prs.py classify   # work type for each, by a cheap open-weight model (OpenRouter)
  python3 prs.py build      # -> site/data/prs.json

Sampling: each day gets PRs in proportion to that month's volume; within a day a
random 10-minute window is searched and PRs are drawn at random from it. "AI" means
any of the detectors in github_signals.AI_ANY; "unmarked" means none of them (which
still includes AI work that left no trace).
"""
import json
import os
import random
import re
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import github_signals as gs
from survey import call, parse_json

ROOT = Path(__file__).resolve().parent
DIR = ROOT / "data" / "prs"
OUT = ROOT / "site" / "data" / "prs.json"
N_PER_GROUP = 2000
DAYS = (date(2026, 9, 1), date(2026, 11, 30))

# Classifier: cheap open-weight model per Rhys's rule (picked 2026-11-22, same as
# the rest of his projects; ~$0.04 in / $0.50 out per million tokens).
MODEL = "deepseek/deepseek-v4.1-flash-1017"

# Same options as the survey's work_kind question, plus the kinds of PR it has no
# option for. Survey option -> short label.
KINDS = {
    "Web frontend": "Web frontend",
    "Web backend / APIs": "Web backend / APIs",
    "Full-stack web apps": "Full-stack web apps",
    "Data and analytics": "Data and analytics",
    "ML / AI applications": "ML / AI applications",
    "Scripts and automation": "Scripts and automation",
    "Mobile apps": "Mobile apps",
    "Systems / infrastructure": "Systems / infrastructure",
    "Debugging other people's code": "Debugging / bug fix",
    "Explaining code": "Explaining code / docs",
    "Tests only": "Tests only",
    "Dependencies, config or CI only": "Dependencies, config or CI only",
    "Refactor with no behavior change": "Refactor",
    "Other": "Other",
}
LOCKS = {"pnpm-lock.yaml": "pnpm", "package-lock.json": "npm", "yarn.lock": "Yarn", "bun.lockb": "Bun", "bun.lock": "Bun",
         "uv.lock": "uv", "poetry.lock": "Poetry", "Pipfile.lock": "Pipenv", "requirements.txt": "pip (requirements.txt)",
         "pdm.lock": "PDM"}
JS_LOCKS = {"pnpm", "npm", "Yarn", "Bun"}
TEST_RE = re.compile(r"(^|/)(tests?|__tests__|spec)/|[._-](test|spec)\.[a-z]+$|_test\.(go|py|rs)$|(^|/)test_[^/]+\.py$", re.I)


def gh(path, **params):
    args = ["gh", "api", "-X", "GET", path] + [x for k, v in params.items() for x in ("-f", f"{k}={v}")]
    for attempt in range(6):
        r = subprocess.run(args, capture_output=True, text=True)
        if r.returncode == 0:
            return json.loads(r.stdout)
        if "rate limit" in r.stderr.lower():
            time.sleep(60 * (attempt + 1)); continue
        if any(c in r.stderr for c in ("404", "422", "410", "451")):
            return None
        time.sleep(5)
    return None


def sample():
    DIR.mkdir(parents=True, exist_ok=True)
    p = DIR / "sample.json"; have = json.loads(p.read_text()) if p.exists() else {"ai": [], "unmarked": []}
    days = [DAYS[0] + timedelta(d) for d in range((DAYS[1] - DAYS[0]).days + 1)]
    c = gs.load_cache()
    vol = {g: {m: c.get(f"aiany|{m}") if g == "ai" else (c.get(f"all|{m}") or 0) - (c.get(f"aiany|{m}") or 0)
               for m in ("2026-09", "2026-10", "2026-11")} for g in ("ai", "unmarked")}
    for group, q in (("ai", gs.AI_ANY), ("unmarked", f"NOT {gs.AI_ANY}")):
        if len(have[group]) >= N_PER_GROUP: continue
        tot = sum(vol[group][d.strftime("%Y-%m")] / 30 for d in days)
        rnd = random.Random(group)
        seen = {x["url"] for x in have[group]}
        for d in days:
            k = round(N_PER_GROUP * (vol[group][d.strftime("%Y-%m")] / 30) / tot)
            if sum(1 for x in have[group] if x["day"] == d.isoformat()) >= k: continue
            h, mi = rnd.randrange(24), rnd.randrange(0, 60, 10)
            start = f"{d}T{h:02d}:{mi:02d}:00Z"; end = f"{d}T{h:02d}:{mi + 9:02d}:59Z"
            time.sleep(4.5)
            r = gh("search/issues", q=f"is:pr {q} created:{start}..{end}", per_page="100", advanced_search="true")
            items = [it for it in (r or {}).get("items", []) if it["html_url"] not in seen]
            for it in rnd.sample(items, min(k, len(items))):
                have[group].append({"url": it["html_url"], "repo": it["repository_url"].split("/repos/")[1], "number": it["number"],
                                    "day": d.isoformat(), "title": it["title"][:200], "body": (it.get("body") or "")[:1500],
                                    "user": it["user"]["login"], "app": (it.get("performed_via_github_app") or {}).get("slug")})
                seen.add(it["html_url"])
            p.write_text(json.dumps(have))
        print(group, len(have[group]), flush=True)


def files():
    p = DIR / "sample.json"; s = json.loads(p.read_text())
    fp = DIR / "files.json"; have = json.loads(fp.read_text()) if fp.exists() else {}
    todo = [x for g in s.values() for x in g if x["url"] not in have]
    for i, x in enumerate(todo):
        fs = gh(f"repos/{x['repo']}/pulls/{x['number']}/files", per_page="100")
        time.sleep(0.75)  # stay well under 5,000 core calls an hour
        have[x["url"]] = None if fs is None else {
            "paths": [f["filename"] for f in fs][:100], "n_files": len(fs),
            "add": sum(f.get("additions", 0) for f in fs), "del": sum(f.get("deletions", 0) for f in fs)}
        if i % 50 == 0:
            fp.write_text(json.dumps(have)); print(f"files {i}/{len(todo)}", flush=True)
    fp.write_text(json.dumps(have))


PROMPT = """Classify this GitHub pull request by the main kind of coding work it is. Choose exactly one:
{kinds}
Rules: if the PR's main purpose is fixing a bug, choose "Debugging other people's code". If it only adds or changes docs, comments or READMEs, choose "Explaining code". Use "Tests only", "Dependencies, config or CI only" or "Refactor with no behavior change" only when the PR does nothing else. Otherwise pick the area the change is in (a feature touching both UI and server in a web app is "Full-stack web apps").
Reply with JSON: {{"kind": "<one option exactly>"}}

Title: {title}
Body (start): {body}
Changed files ({n} total, +{add}/-{dele}): {paths}"""


def classify():
    s = json.loads((DIR / "sample.json").read_text()); f = json.loads((DIR / "files.json").read_text())
    cp = DIR / "kinds.json"; have = json.loads(cp.read_text()) if cp.exists() else {}
    todo = [x for g in s.values() for x in g if x["url"] not in have and f.get(x["url"])]

    def one(x):
        fi = f[x["url"]]
        msg = PROMPT.format(kinds="\n".join(f"- {k}" for k in KINDS), title=x["title"], body=x["body"][:800].replace("\n", " "),
                            n=fi["n_files"], add=fi["add"], dele=fi["del"], paths=", ".join(fi["paths"][:40]))
        try:
            d = call(MODEL, [{"role": "user", "content": msg}])
            k = parse_json(d["choices"][0]["message"]["content"]).get("kind", "")
            cost = (d.get("usage") or {}).get("cost", 0)
            return x["url"], (k if k in KINDS else "Other"), cost
        except Exception as e:  # noqa: BLE001
            return x["url"], None, 0

    total = 0.0
    with ThreadPoolExecutor(8) as ex:
        for i, (u, k, cost) in enumerate(ex.map(one, todo)):
            if k: have[u] = k
            total += cost or 0
            if i % 100 == 0:
                cp.write_text(json.dumps(have)); print(f"classified {i}/{len(todo)} ${total:.3f}", flush=True)
    cp.write_text(json.dumps(have)); print(f"done ${total:.3f}")


def size_bucket(n):
    return "Under 50 lines" if n < 50 else "50 to 200 lines" if n <= 200 else "200 to 500 lines" if n <= 500 else "Over 500 lines"


def build():
    s = json.loads((DIR / "sample.json").read_text()); f = json.loads((DIR / "files.json").read_text())
    k = json.loads((DIR / "kinds.json").read_text()) if (DIR / "kinds.json").exists() else {}
    out = {"days": [str(d) for d in DAYS], "model": MODEL, "kinds_order": list(KINDS.values()), "groups": {}}
    for g, xs in s.items():
        xs = [x for x in xs if f.get(x["url"])]
        kinds = Counter(KINDS[k[x["url"]]] for x in xs if x["url"] in k)
        sizes = Counter(size_bucket(f[x["url"]]["add"] + f[x["url"]]["del"]) for x in xs)
        locks, js, py = Counter(), Counter(), Counter()
        tests = 0
        for x in xs:
            names = {p.rsplit("/", 1)[-1] for p in f[x["url"]]["paths"]}
            tools = {LOCKS[n] for n in names if n in LOCKS}
            for t in tools: (js if t in JS_LOCKS else py)[t] += 1
            tests += any(TEST_RE.search(p) for p in f[x["url"]]["paths"])
        lines = sorted(f[x["url"]]["add"] + f[x["url"]]["del"] for x in xs)
        out["groups"][g] = {"n": len(xs), "n_classified": sum(kinds.values()), "kinds": dict(kinds), "sizes": dict(sizes),
                            "median_lines": lines[len(lines) // 2] if lines else None,
                            "js_locks": dict(js), "js_lock_prs": sum(js.values()), "py_locks": dict(py), "py_lock_prs": sum(py.values()),
                            "touch_tests": tests}
    OUT.write_text(json.dumps(out, indent=1)); print("wrote", OUT)


if __name__ == "__main__":
    {"sample": sample, "files": files, "classify": classify, "build": build}[sys.argv[1]]()
