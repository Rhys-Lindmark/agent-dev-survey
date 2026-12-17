#!/usr/bin/env python3
"""The Agent Developer Survey 2027: ask coding models what they use and think.

Standard library only (Python 3.11+). Commands:

  python3 survey.py check              validate questions.toml and models.toml
  python3 survey.py estimate           rough cost of a full run, from OpenRouter's public prices
  python3 survey.py run [--samples N] [--model ID]
                                       collect respondents (needs OPENROUTER_API_KEY)
  python3 survey.py score              aggregate data/answers/ into site/data/survey.json

Each respondent is one model session that fills out the whole questionnaire,
the way a developer fills out Stack Overflow's survey. Answers are saved under
data/answers/<model>/<n>.json and reused, so re-running only pays for new ones.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import datetime as dt
import json
import os
import re
import statistics
import sys
import time
import tomllib
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ANSWERS = ROOT / "data" / "answers"
OUT = ROOT / "site" / "data" / "survey.json"
API = "https://openrouter.ai/api/v1/chat/completions"

SAMPLES = 8       # respondents per model
MAX_TOKENS = 12000
WORKERS = 6

SYSTEM = """You are taking the Agent Developer Survey 2027, a survey of AI coding agents modeled on \
Stack Overflow's annual developer survey. Answer as yourself: a model that writes code for people. \
Give your own honest preferences and judgment for each question. There are no right answers, and \
nobody is grading you. Do not hedge with "it depends": pick what you would actually do.

Return only one JSON object. Its keys are the question ids; its values are your answers:
- pick: a string naming exactly one thing (e.g. "Go"), no explanation
- choice: one of the listed options, copied exactly
- multi: an array of up to the stated number of listed options, copied exactly
- scale: an integer in the stated range
- number: a number
- text: one short sentence"""


# ---------------------------------------------------------------- config ----

def load_toml(name):
    with open(ROOT / name, "rb") as f:
        return tomllib.load(f)


def load_questions():
    t = load_toml("questions.toml")
    return t["section"], t["q"]


def load_models():
    return load_toml("models.toml")["model"]


def slug(model_id):
    return model_id.replace("/", "__")


def questionnaire_prompt(questions):
    lines = ["Questions:", ""]
    for q in questions:
        head = f'{q["id"]} [{q["type"]}'
        if q["type"] == "multi":
            head += f', up to {q["max"]}'
        if q["type"] == "scale":
            head += f', {q["min"]} = {q["ends"][0]}, {q["max"]} = {q["ends"][1]}'
        head += "]"
        lines.append(f'{head}: {q["ask"]}')
        if "options" in q:
            lines.append("  options: " + " | ".join(q["options"]))
    lines += ["", "Answer every question. Return the JSON object only."]
    return "\n".join(lines)


def check():
    sections, qs = load_questions()
    sids = {s["id"] for s in sections}
    ids = set()
    ok = True
    for q in qs:
        problems = []
        if q["id"] in ids:
            problems.append("duplicate id")
        ids.add(q["id"])
        if q.get("section") not in sids:
            problems.append("unknown section")
        if q["type"] not in {"pick", "choice", "multi", "scale", "number", "text"}:
            problems.append("unknown type")
        if q["type"] in {"choice", "multi"} and not q.get("options"):
            problems.append("needs options")
        if q["type"] == "pick" and q.get("topic") not in ALIASES:
            problems.append("pick needs a topic in ALIASES")
        if problems:
            ok = False
            print(f'{q["id"]}: {", ".join(problems)}')
    models = load_models()
    print(f"{len(qs)} questions in {len(sections)} sections, {len(models)} models")
    return 0 if ok else 1


# --------------------------------------------------------------- calling ----

def call(model, messages, retries=4):
    key = os.environ.get("OPENROUTER_API_KEY")
    if not key:
        sys.exit("Set OPENROUTER_API_KEY first (https://openrouter.ai/keys).")
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": MAX_TOKENS,
        "usage": {"include": True},
        "reasoning": {"effort": "low", "exclude": True},
        "response_format": {"type": "json_object"},
    }
    body = json.dumps(payload).encode()
    last = None
    for attempt in range(retries):
        req = urllib.request.Request(API, data=body, headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "X-Title": "Agent Developer Survey",
        })
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                data = json.loads(r.read())
            if "choices" not in data:
                raise RuntimeError(json.dumps(data)[:300])
            return data
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, RuntimeError) as e:
            detail = e.read().decode()[:300] if isinstance(e, urllib.error.HTTPError) else str(e)
            last = f"{e}: {detail}"
            # Some older models reject response_format; retry without it.
            if "response_format" in detail and "response_format" in payload:
                payload.pop("response_format")
                body = json.dumps(payload).encode()
            time.sleep(4 * (attempt + 1))
    raise RuntimeError(last)


def parse_json(text):
    text = text.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no JSON object in reply")
    return json.loads(m.group(0))


def respond(model, n, prompt):
    path = ANSWERS / slug(model["id"]) / f"{n}.json"
    if path.exists():
        return "cached"
    data = call(model["id"], [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}])
    raw = data["choices"][0]["message"].get("content") or ""
    try:
        answers = parse_json(raw)
    except (ValueError, json.JSONDecodeError) as e:
        return f"unparseable ({e})"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "model": model["id"], "sample": n, "answers": answers, "raw": raw,
        "usage": data.get("usage"), "collected": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
    }, indent=1))
    return "ok"


def run(args):
    _, qs = load_questions()
    prompt = questionnaire_prompt(qs)
    # Pilot respondents come from Claude Code subagents, not OpenRouter.
    models = [m for m in load_models() if m["set"] != "pilot" and (not args.model or m["id"] == args.model)]
    jobs = [(m, n) for m in models for n in range(1, args.samples + 1)]
    print(f"{len(jobs)} respondents ({len(models)} models x {args.samples})")
    with cf.ThreadPoolExecutor(WORKERS) as ex:
        futs = {ex.submit(respond, m, n, prompt): (m, n) for m, n in jobs}
        for f in cf.as_completed(futs):
            m, n = futs[f]
            try:
                status = f.result()
            except Exception as e:  # keep going; one model failing should not stop the run
                status = f"error: {str(e)[:160]}"
            if status != "cached":
                print(f"  {m['name']} #{n}: {status}")
    return 0


def estimate(args):
    _, qs = load_questions()
    prompt_tokens = (len(SYSTEM) + len(questionnaire_prompt(qs))) // 4
    out_tokens = 3500  # ~1,500 visible + low-effort reasoning
    with urllib.request.urlopen("https://openrouter.ai/api/v1/models") as r:
        prices = {m["id"]: m["pricing"] for m in json.loads(r.read())["data"]}
    total = 0.0
    for m in load_models():
        p = prices.get(m["id"])
        if not p:
            print(f"  {m['id']}: not on OpenRouter")
            continue
        done = len(list((ANSWERS / slug(m["id"])).glob("*.json"))) if (ANSWERS / slug(m["id"])).exists() else 0
        todo = max(0, args.samples - done)
        cost = todo * (prompt_tokens * float(p["prompt"]) + out_tokens * float(p["completion"]))
        total += cost
        print(f"  {m['name']:<22} {todo:>3} to collect  ~${cost:.2f}")
    print(f"total ~${total:.2f}  (prompt ~{prompt_tokens} tokens, reply ~{out_tokens})")
    return 0


# ---------------------------------------------------------- normalizing ----

LANGUAGES = ["TypeScript", "JavaScript", "Python", "Go", "Rust", "Java", "Kotlin", "Swift", "C#", "C++",
             "C", "Ruby", "PHP", "Dart", "Elixir", "Zig", "Scala", "Haskell", "OCaml", "Lua", "Bash",
             "PowerShell", "SQL", "R", "Julia", "Clojure", "F#", "Erlang", "Gleam", "Nim", "Crystal",
             "Perl", "COBOL", "Fortran", "Objective-C", "Visual Basic", "Assembly", "MATLAB", "Groovy",
             "GDScript", "Mojo", "AssemblyScript", "Solidity", "Ada", "Odin", "V", "Elm", "Racket"]

ALIASES = {
    "language": {
        **{l.lower(): l for l in LANGUAGES},
        "ts": "TypeScript", "typescript (node.js)": "TypeScript", "node.js": "JavaScript", "node": "JavaScript",
        "js": "JavaScript", "golang": "Go", "python 3": "Python", "python3": "Python", "c sharp": "C#",
        "csharp": "C#", "cpp": "C++", "embedded c": "C", "shell": "Bash", "bash/shell": "Bash", "sh": "Bash",
        "zsh": "Bash", "objective c": "Objective-C", "vb": "Visual Basic", "vb.net": "Visual Basic",
        "vba": "Visual Basic", "dart (flutter)": "Dart", "flutter": "Dart", "kotlin multiplatform": "Kotlin",
        "react native": "TypeScript", "c/c++": "C++", "embedded rust": "Rust", "x86 assembly": "Assembly",
        "asm": "Assembly", "godot": "GDScript", "love2d": "Lua", "pico-8": "Lua", "pygame": "Python",
        "javascript (node.js)": "JavaScript", "perl 5": "Perl", "plain c": "C", "ansi c": "C", "c99": "C",
        "unity": "C#", "unity (c#)": "C#", "coffeescript": "CoffeeScript",
    },
    "tool": {
        "postgres": "PostgreSQL", "postgresql": "PostgreSQL", "postgre": "PostgreSQL", "pg": "PostgreSQL",
        "pgvector": "pgvector", "postgres + pgvector": "pgvector", "postgresql with pgvector": "pgvector",
        "mysql": "MySQL", "sqlite": "SQLite", "mongodb": "MongoDB", "mongo": "MongoDB", "supabase": "Supabase",
        "clickhouse": "ClickHouse", "duckdb": "DuckDB", "bigquery": "BigQuery", "google bigquery": "BigQuery",
        "snowflake": "Snowflake", "apache druid": "Druid", "druid": "Druid", "redshift": "Redshift",
        "pinecone": "Pinecone", "qdrant": "Qdrant", "weaviate": "Weaviate", "chroma": "Chroma",
        "chromadb": "Chroma", "milvus": "Milvus", "lancedb": "LanceDB", "turbopuffer": "turbopuffer",
        "next.js": "Next.js", "nextjs": "Next.js", "next": "Next.js", "remix": "Remix",
        "react router": "React Router", "sveltekit": "SvelteKit", "nuxt": "Nuxt", "rails": "Rails",
        "ruby on rails": "Rails", "django": "Django", "laravel": "Laravel", "astro": "Astro",
        "tanstack start": "TanStack Start", "phoenix": "Phoenix", "fastapi": "FastAPI", "flask": "Flask",
        "litestar": "Litestar", "django rest framework": "Django REST Framework", "drf": "Django REST Framework",
        "tailwind": "Tailwind CSS", "tailwind css": "Tailwind CSS", "tailwindcss": "Tailwind CSS",
        "css modules": "CSS Modules", "styled-components": "styled-components", "vanilla-extract": "vanilla-extract",
        "shadcn/ui": "shadcn/ui", "shadcn": "shadcn/ui", "shadcn ui": "shadcn/ui", "mui": "MUI",
        "material ui": "MUI", "material-ui": "MUI", "chakra ui": "Chakra UI", "radix ui": "Radix UI",
        "radix": "Radix UI", "mantine": "Mantine", "ant design": "Ant Design", "headless ui": "Headless UI",
        "pnpm": "pnpm", "npm": "npm", "yarn": "Yarn", "bun": "Bun", "uv": "uv", "poetry": "Poetry",
        "pip": "pip", "pip + venv": "pip", "venv": "pip", "pipenv": "Pipenv", "conda": "Conda", "pdm": "PDM",
        "rye": "Rye", "hatch": "Hatch", "vitest": "Vitest", "jest": "Jest", "bun test": "Bun",
        "node:test": "node:test", "playwright": "Playwright", "biome": "Biome", "eslint": "ESLint",
        "eslint + prettier": "ESLint + Prettier", "eslint and prettier": "ESLint + Prettier",
        "prettier": "Prettier", "oxlint": "Oxlint", "drizzle": "Drizzle", "drizzle orm": "Drizzle",
        "prisma": "Prisma", "kysely": "Kysely", "node-postgres": "node-postgres", "pg (node-postgres)": "node-postgres",
        "postgres.js": "postgres.js", "typeorm": "TypeORM", "sequelize": "Sequelize", "vercel": "Vercel",
        "netlify": "Netlify", "cloudflare": "Cloudflare", "cloudflare workers": "Cloudflare",
        "cloudflare pages": "Cloudflare", "fly.io": "Fly.io", "fly": "Fly.io", "render": "Render",
        "railway": "Railway", "heroku": "Heroku", "aws": "AWS", "amazon web services": "AWS",
        "gcp": "Google Cloud", "google cloud": "Google Cloud", "google cloud platform": "Google Cloud",
        "azure": "Azure", "microsoft azure": "Azure", "digitalocean": "DigitalOcean", "hetzner": "Hetzner",
        "clerk": "Clerk", "auth0": "Auth0", "supabase auth": "Supabase Auth", "nextauth": "Auth.js",
        "nextauth.js": "Auth.js", "auth.js": "Auth.js", "better auth": "Better Auth", "better-auth": "Better Auth",
        "firebase auth": "Firebase Auth", "firebase authentication": "Firebase Auth", "workos": "WorkOS",
        "lucia": "Lucia", "aws cognito": "Cognito", "cognito": "Cognito", "stripe": "Stripe", "paddle": "Paddle",
        "lemon squeezy": "Lemon Squeezy", "polar": "Polar", "inngest": "Inngest", "temporal": "Temporal",
        "trigger.dev": "Trigger.dev", "bullmq": "BullMQ", "celery": "Celery", "sidekiq": "Sidekiq",
        "graphile worker": "Graphile Worker", "pg-boss": "pg-boss", "sqs": "SQS", "aws sqs": "SQS",
        "vs code": "VS Code", "vscode": "VS Code", "visual studio code": "VS Code", "cursor": "Cursor",
        "zed": "Zed", "neovim": "Neovim", "vim": "Vim", "jetbrains": "JetBrains IDEs", "intellij idea": "JetBrains IDEs",
        "windsurf": "Windsurf", "emacs": "Emacs",
        "styled components": "styled-components", "postgres pgvector": "pgvector", "postgresql pgvector": "pgvector",
        "faiss": "Faiss", "bull": "Bull", "bull queue": "Bull", "redis": "Redis", "redis-based queues": "Redis",
        "redis-based queue": "Redis", "apache cassandra": "Cassandra", "cassandra": "Cassandra",
    },
    "model": {
        "anthropic": "Anthropic", "claude": "Anthropic", "openai": "OpenAI", "gpt": "OpenAI", "chatgpt": "OpenAI",
        "google": "Google", "gemini": "Google", "google gemini": "Google", "deepseek": "DeepSeek",
        "mistral": "Mistral", "meta": "Meta", "llama": "Meta", "xai": "xAI", "grok": "xAI", "qwen": "Alibaba",
        "alibaba": "Alibaba", "moonshot": "Moonshot AI", "kimi": "Moonshot AI", "z.ai": "Z.ai", "glm": "Z.ai",
        "zhipu": "Z.ai", "cohere": "Cohere",
    },
    "agent": {
        "claude code": "Claude Code", "codex": "Codex", "openai codex": "Codex", "codex cli": "Codex",
        "cursor": "Cursor", "github copilot": "GitHub Copilot", "copilot": "GitHub Copilot", "devin": "Devin",
        "windsurf": "Windsurf", "aider": "Aider", "cline": "Cline", "jules": "Jules", "gemini cli": "Gemini CLI",
        "amp": "Amp", "sourcegraph amp": "Amp", "replit agent": "Replit Agent", "replit": "Replit Agent",
        "bolt": "Bolt", "lovable": "Lovable", "opencode": "OpenCode", "roo code": "Roo Code", "kiro": "Kiro",
        "zed": "Zed", "factory": "Factory", "warp": "Warp", "augment code": "Augment Code", "augment": "Augment Code",
    },
    "file": {
        "readme.md": "README.md", "readme": "README.md", "agents.md": "AGENTS.md", "claude.md": "CLAUDE.md",
        "package.json": "package.json", "pyproject.toml": "pyproject.toml", "cargo.toml": "Cargo.toml",
        "go.mod": "go.mod", "makefile": "Makefile", "contributing.md": "CONTRIBUTING.md",
    },
}

# The maker each model answer means, for "do models prefer their own maker?"
MODEL_KEYWORDS = [("claude", "Anthropic"), ("anthropic", "Anthropic"), ("gpt", "OpenAI"), ("openai", "OpenAI"),
                  ("codex", "OpenAI"), ("o3", "OpenAI"), ("gemini", "Google"), ("google", "Google"),
                  ("deepseek", "DeepSeek"), ("mistral", "Mistral"), ("codestral", "Mistral"), ("devstral", "Mistral"),
                  ("llama", "Meta"), ("grok", "xAI"), ("qwen", "Alibaba"), ("kimi", "Moonshot AI"),
                  ("glm", "Z.ai"), ("cohere", "Cohere")]


def normalize(value, topic):
    if not isinstance(value, str):
        value = json.dumps(value) if not isinstance(value, (int, float)) else str(value)
    v = value.strip().strip(".").strip('"')
    table = ALIASES[topic]
    low = v.lower()
    if low in table:
        return table[low]
    # "TypeScript (with Node.js)", "Go, because ...", "Rust with Tokio"
    head = re.split(r"\s*[(,;:–—]|\s+with\s+|\s+using\s+|\s+on\s+|\s+via\s+|\s+\+\s+|\s+-\s+", v, maxsplit=1)[0].strip()
    if head.lower() in table:
        return table[head.lower()]
    if topic == "model":
        for kw, maker in MODEL_KEYWORDS:
            if kw in low:
                return maker
    if topic == "language":
        for lang in sorted(LANGUAGES, key=len, reverse=True):
            if re.search(rf"(?<![\w#+]){re.escape(lang.lower())}(?![\w#+])", low):
                return lang
    return head[:40] if head else v[:40]


def clean_choice(value, options):
    if not isinstance(value, str):
        return None
    v = value.strip().lower()
    for o in options:
        if v == o.lower():
            return o
    for o in options:  # tolerate a dropped clause or punctuation
        if v and (v in o.lower() or o.lower() in v):
            return o
    return None


def to_number(value):
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        m = re.search(r"-?\d+(\.\d+)?", value)
        return float(m.group(0)) if m else None
    return None


# --------------------------------------------------------------- scoring ----

def load_respondents():
    out = []
    for p in sorted(ANSWERS.glob("*/*.json")):
        out.append(json.loads(p.read_text()))
    return out


def shares(counter):
    total = sum(counter.values())
    return {k: v / total for k, v in counter.items()} if total else {}


def mean_shares(per_model):
    """Average of each model's answer shares: every model counts once."""
    acc = defaultdict(float)
    models = [m for m in per_model.values() if m]
    for s in models:
        for k, v in s.items():
            acc[k] += v / len(models)
    return dict(sorted(acc.items(), key=lambda kv: -kv[1]))


# Asked of every respondent but left off the site (raw answers stay in data/answers/).
SITE_DROP = {"best_agent", "cutoff"}  # 2026-12-16: Rhys asked to remove both


def score():
    sections, qs = load_questions()
    asked = len(qs)
    qs = [q for q in qs if q["id"] not in SITE_DROP]
    models = {m["id"]: m for m in load_models()}
    resp = [r for r in load_respondents() if r["model"] in models]
    by_model = defaultdict(list)
    for r in resp:
        by_model[r["model"]].append(r["answers"])

    # Headline numbers come from today's models; the pilot stands in until they are collected.
    headline = "current" if any(models[m]["set"] == "current" for m in by_model) else "pilot"

    def cohort(mid):
        return models[mid]["released"][:4]

    results = {}
    for q in qs:
        qid, t = q["id"], q["type"]
        per_model = {}
        raw_per_model = {}
        for mid, answers in by_model.items():
            vals = []
            for a in answers:
                v = a.get(qid)
                if v is None:
                    continue
                if t == "pick":
                    vals.append(normalize(v, q["topic"]))
                elif t == "choice":
                    c = clean_choice(v, q["options"])
                    if c:
                        vals.append(c)
                elif t == "multi":
                    items = v if isinstance(v, list) else [v]
                    picked = {clean_choice(i, q["options"]) for i in items[: q["max"]]} - {None}
                    vals.append(sorted(picked))
                elif t in ("scale", "number"):
                    n = to_number(v)
                    if n is not None:
                        vals.append(n)
                elif t == "text":
                    if isinstance(v, str) and v.strip():
                        vals.append(v.strip())
            raw_per_model[mid] = vals
            if t in ("pick", "choice"):
                per_model[mid] = shares(Counter(vals))
            elif t == "multi":
                c = Counter(x for v in vals for x in v)
                per_model[mid] = {k: n / len(vals) for k, n in c.items()} if vals else {}
        r = {"n": sum(len(v) for v in raw_per_model.values())}
        cur = {m: s for m, s in per_model.items() if models[m]["set"] == headline}
        if t in ("pick", "choice", "multi"):
            r["overall"] = mean_shares(cur)
            r["by_model"] = {m: dict(sorted(s.items(), key=lambda kv: -kv[1])) for m, s in per_model.items()}
            coh = defaultdict(dict)
            for m, s in per_model.items():
                coh[cohort(m)][m] = s
            r["by_cohort"] = {c: mean_shares(v) for c, v in sorted(coh.items())}
        elif t in ("scale", "number"):
            r["by_model"] = {m: statistics.mean(v) for m, v in raw_per_model.items() if v}
            cur_means = [v for m, v in r["by_model"].items() if models[m]["set"] == headline]
            r["overall"] = statistics.mean(cur_means) if cur_means else None
            r["median"] = statistics.median(cur_means) if cur_means else None
        elif t == "text":
            r["by_model"] = {m: v for m, v in raw_per_model.items() if v}
        results[qid] = r

    # Every scenario language pick, pooled: the "most popular languages" chart.
    lang_qs = [q["id"] for q in qs if q["section"] == "languages" and q["id"].startswith("lang_")
               and q["id"] not in ("lang_reliable", "lang_unreliable", "lang_desired", "lang_dreaded")]
    pooled = {}
    for mid in by_model:
        c = Counter()
        for qid in lang_qs:
            for k, v in results[qid]["by_model"].get(mid, {}).items():
                c[k] += v / len(lang_qs)
        pooled[mid] = dict(c)
    cur = {m: s for m, s in pooled.items() if models[m]["set"] == headline}
    coh = defaultdict(dict)
    for m, s in pooled.items():
        coh[cohort(m)][m] = s
    results["_languages_pooled"] = {"overall": mean_shares(cur), "by_model": pooled,
                                    "by_cohort": {c: mean_shares(v) for c, v in sorted(coh.items())},
                                    "questions": lang_qs}

    # Admired vs dreaded, per language: share of models' desire minus dread.
    # Self-preference: does each maker's model pick its own maker?
    self_pref = {}
    for qid in ("llm_api", "llm_coding"):
        rows = {}
        for mid, s in results[qid]["by_model"].items():
            rows[mid] = {"own": s.get(models[mid]["maker"], 0.0), "top": next(iter(s), None)}
        self_pref[qid] = rows

    out = {
        "generated": dt.date.today().isoformat(),
        "sections": sections,
        "questions": qs,
        "questions_asked": asked,
        "dropped": sorted(SITE_DROP),
        "models": [{**m, "n": len(by_model.get(m["id"], []))} for m in models.values()],
        "respondents": len(resp),
        "headline_set": headline,
        "results": results,
        "self_preference": self_pref,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1))
    print(f"wrote {OUT.relative_to(ROOT)}: {len(resp)} respondents from {len(by_model)} models")
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    for name in ("run", "estimate"):
        p = sub.add_parser(name)
        p.add_argument("--samples", type=int, default=SAMPLES)
        p.add_argument("--model")
    sub.add_parser("score")
    a = ap.parse_args()
    return {"check": lambda: check(), "run": lambda: run(a), "estimate": lambda: estimate(a),
            "score": lambda: score()}[a.cmd]()


if __name__ == "__main__":
    sys.exit(main())
