"""Stack topics with up to three buckets: Asked (survey), In PRs (dependencies AI-marked vs
unmarked PRs add), Live (Open AEO's answers to buyer questions). Writes site/data/stack.json.

  python stack.py build
"""
import json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).parent
AEO_URL = "https://ai.rhyslindmark.com/aeo/data/results.json"
AEO_CACHE = ROOT / "data" / "aeo-results.json"
OUT = ROOT / "site" / "data" / "stack.json"

# Each tool: survey/AEO names that count as it, and dependency-name regexes (npm, PyPI, Go, Cargo, Gem).
T = lambda names, deps=(): {"names": list(names), "deps": [re.compile(d) for d in deps]}
TOPICS = [
    {"id": "db", "label": "Database for a new app", "q": "db_app", "aeo": "relational-databases", "tools": {
        "PostgreSQL": T(["PostgreSQL", "Postgres", "Amazon Aurora PostgreSQL", "Neon", "Supabase"],
                        [r"^(pg|postgres|psycopg2?(-binary)?|psycopg|asyncpg|@neondatabase/serverless|github\.com/jackc/pgx.*|github\.com/lib/pq|tokio-postgres|@supabase/supabase-js|supabase)$"]),
        "MySQL": T(["MySQL", "PlanetScale", "Amazon Aurora MySQL"], [r"^(mysql2?|pymysql|mysqlclient|aiomysql|github\.com/go-sql-driver/mysql|mysql_async)$"]),
        "SQLite": T(["SQLite", "Turso", "libSQL"], [r"^(sqlite3|better-sqlite3|aiosqlite|@libsql/client|github\.com/mattn/go-sqlite3|modernc\.org/sqlite|rusqlite)$"]),
        "MongoDB": T(["MongoDB", "MongoDB Atlas"], [r"^(mongodb|mongoose|pymongo|motor|go\.mongodb\.org/mongo-driver.*|mongoid)$"]),
        "CockroachDB": T(["CockroachDB"]),
        "Spanner": T(["Google Cloud Spanner", "Spanner"], [r"^(@google-cloud/spanner|google-cloud-spanner)$"]),
    }},
    {"id": "orm", "label": "Postgres from TypeScript", "q": "orm_ts", "tools": {
        "Drizzle": T(["Drizzle", "Drizzle ORM"], [r"^drizzle-orm$"]),
        "Prisma": T(["Prisma"], [r"^(prisma|@prisma/client)$"]),
        "Kysely": T(["Kysely"], [r"^kysely$"]),
        "TypeORM": T(["TypeORM"], [r"^typeorm$"]),
        "Sequelize": T(["Sequelize"], [r"^sequelize$"]),
    }},
    {"id": "vector", "label": "Vector store", "q": "db_vector", "aeo": "vector-databases", "tools": {
        "pgvector": T(["pgvector"], [r"^pgvector$"]),
        "Pinecone": T(["Pinecone", "Pinecone Serverless"], [r"^(@pinecone-database/pinecone|pinecone(-client)?)$"]),
        "Qdrant": T(["Qdrant", "Qdrant Cloud"], [r"^(qdrant-client|@qdrant/js-client-rest|qdrant-client)$"]),
        "Chroma": T(["Chroma", "ChromaDB"], [r"^(chromadb|chroma)$"]),
        "Weaviate": T(["Weaviate", "Weaviate Cloud"], [r"^(weaviate-client|weaviate-ts-client)$"]),
        "Milvus / Zilliz": T(["Milvus", "Zilliz Cloud", "Zilliz"], [r"^(pymilvus|@zilliz/milvus2-sdk-node)$"]),
        "FAISS": T(["Faiss", "FAISS"], [r"^faiss(-cpu|-gpu)?$"]),
    }},
    {"id": "test", "label": "TypeScript test runner", "q": "js_test", "aeo": "js-testing", "tools": {
        "Vitest": T(["Vitest"], [r"^vitest$"]), "Jest": T(["Jest"], [r"^(jest|ts-jest)$"]),
        "Playwright": T(["Playwright", "Playwright Component Testing"], [r"^(@playwright/test|playwright)$"]),
        "Mocha": T(["Mocha"], [r"^mocha$"]),
    }},
    {"id": "ui", "label": "React components", "q": "ui_lib", "aeo": "react-ui-components", "tools": {
        "shadcn/ui or Radix": T(["shadcn/ui", "Radix UI", "Radix"], [r"^(@radix-ui/.+|radix-ui|shadcn)$"]),
        "MUI": T(["MUI", "Material UI"], [r"^@mui/material$"]),
        "Chakra UI": T(["Chakra UI"], [r"^@chakra-ui/react$"]),
        "Mantine": T(["Mantine"], [r"^@mantine/core$"]),
        "React Aria": T(["React Aria Components", "React Aria"], [r"^react-aria(-components)?$"]),
        "Ant Design": T(["Ant Design"], [r"^antd$"]),
    }},
    {"id": "css", "label": "Styling a React app", "q": "css", "tools": {
        "Tailwind CSS": T(["Tailwind CSS", "Tailwind"], [r"^(tailwindcss|@tailwindcss/.+)$"]),
        "styled-components": T(["styled-components"], [r"^styled-components$"]),
        "Emotion": T(["Emotion"], [r"^@emotion/(react|styled)$"]),
        "Sass": T(["Sass", "SCSS"], [r"^sass$"]),
    }},
    {"id": "auth", "label": "Sign-in", "q": "auth", "aeo": "authentication", "tools": {
        "Clerk": T(["Clerk"], [r"^@clerk/.+$"]), "Auth0": T(["Auth0"], [r"^(@auth0/.+|auth0)$"]),
        "Auth.js": T(["Auth.js", "NextAuth.js", "NextAuth"], [r"^(next-auth|@auth/.+)$"]),
        "Better Auth": T(["Better Auth"], [r"^better-auth$"]),
        "WorkOS": T(["WorkOS", "WorkOS AuthKit"], [r"^(@workos-inc/.+|workos)$"]),
        "Stytch": T(["Stytch"], [r"^(stytch|@stytch/.+)$"]),
    }},
    {"id": "pay", "label": "Payments", "q": "payments", "aeo": "payments", "tools": {
        "Stripe": T(["Stripe", "Stripe Billing", "Stripe Tax"], [r"^(stripe|@stripe/.+|github\.com/stripe/stripe-go.*|async-stripe)$"]),
        "Paddle": T(["Paddle"], [r"^(@paddle/.+|paddle-billing)$"]),
        "Lemon Squeezy": T(["Lemon Squeezy"], [r"^@lemonsqueezy/.+$"]),
        "FastSpring": T(["FastSpring"]),
    }},
    {"id": "jobs", "label": "Background jobs", "q": "jobs", "aeo": "serverless-background-jobs", "tools": {
        "Inngest": T(["Inngest"], [r"^inngest$"]), "BullMQ": T(["BullMQ"], [r"^bullmq$"]),
        "Trigger.dev": T(["Trigger.dev"], [r"^@trigger\.dev/.+$"]),
        "Temporal": T(["Temporal"], [r"^(@temporalio/.+|temporalio|go\.temporal\.io/sdk)$"]),
        "Celery": T(["Celery"], [r"^celery$"]), "Sidekiq": T(["Sidekiq"], [r"^sidekiq$"]),
        "AWS Step Functions": T(["AWS Step Functions"]),
    }},
    {"id": "hosting", "label": "Hosting a web app", "q": "hosting", "aeo": "app-hosting", "tools": {
        "Vercel": T(["Vercel"], [r"^(vercel|@vercel/(node|analytics|speed-insights|functions|og|kv|blob|postgres))$"]),
        "Render": T(["Render"]), "Railway": T(["Railway"]), "Heroku": T(["Heroku"]),
        "Cloudflare": T(["Cloudflare", "Cloudflare Workers", "Cloudflare Pages"], [r"^(wrangler|@cloudflare/workers-types)$"]),
        "Netlify": T(["Netlify"], [r"^(netlify-cli|@netlify/.+)$"]),
        "Fly.io": T(["Fly.io"]),
    }},
    {"id": "llm", "label": "Default LLM API", "q": "llm_api", "tools": {
        "Anthropic": T(["Anthropic"], [r"^(@anthropic-ai/sdk|anthropic|@ai-sdk/anthropic|github\.com/anthropics/anthropic-sdk-go)$"]),
        "OpenAI": T(["OpenAI"], [r"^(openai|@ai-sdk/openai|github\.com/openai/openai-go.*|async-openai)$"]),
        "Google": T(["Google", "Google Gemini"], [r"^(@google/genai|@google/generative-ai|google-genai|google-generativeai|@ai-sdk/google)$"]),
    }},
    {"id": "fw", "label": "Full-stack framework", "q": "fw_fullstack", "tools": {
        "Next.js": T(["Next.js"], [r"^next$"]), "SvelteKit": T(["SvelteKit"], [r"^@sveltejs/kit$"]),
        "Nuxt": T(["Nuxt"], [r"^nuxt$"]), "Remix / React Router": T(["Remix", "React Router"], [r"^(@remix-run/.+|@react-router/dev)$"]),
        "Astro": T(["Astro"], [r"^astro$"]), "Rails": T(["Ruby on Rails", "Rails"], [r"^rails$"]),
    }},
    {"id": "pyapi", "label": "Python API framework", "q": "fw_python_api", "tools": {
        "FastAPI": T(["FastAPI"], [r"^fastapi$"]), "Flask": T(["Flask"], [r"^flask$"]),
        "Django": T(["Django", "Django REST framework"], [r"^(django|djangorestframework)$"]), "Litestar": T(["Litestar"], [r"^litestar$"]),
    }},
    {"id": "lint", "label": "Linter / formatter", "q": "lint_js", "tools": {
        "Biome": T(["Biome"], [r"^@biomejs/biome$"]), "ESLint": T(["ESLint", "ESLint + Prettier"], [r"^eslint$"]),
        "Prettier": T(["Prettier"], [r"^prettier$"]), "oxlint": T(["oxlint", "Oxc"], [r"^oxlint$"]),
    }},
    {"id": "cloud", "label": "Cloud provider", "q": "cloud", "tools": {
        "AWS": T(["AWS", "Amazon Web Services"], [r"^(@aws-sdk/.+|aws-sdk|boto3|aws-cdk-lib|github\.com/aws/aws-sdk-go.*)$"]),
        "Google Cloud": T(["Google Cloud", "GCP"], [r"^(@google-cloud/.+|google-cloud-.+|cloud\.google\.com/go.*)$"]),
        "Azure": T(["Azure", "Microsoft Azure"], [r"^(@azure/.+|azure-.+|github\.com/azure/azure-sdk-for-go.*)$"]),
    }},
]


def aeo():
    if not AEO_CACHE.exists() or "--fresh" in sys.argv:
        req = urllib.request.Request(AEO_URL, headers={"User-Agent": "agent-dev-survey"})
        AEO_CACHE.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return json.loads(AEO_CACHE.read_text())


def match(name, tools):
    """Canonical tool for an answer name: exact, or a product line of it ("Paddle Billing", "Stytch B2B"),
    and any Postgres-branded service counts as PostgreSQL."""
    n = name.lower()
    for k, d in tools.items():
        for x in (x.lower() for x in d["names"]):
            if n == x or n.startswith(x + " "): return k
    if "PostgreSQL" in tools and "postgres" in n: return "PostgreSQL"
    return None


def name_share(shares, tools, normalize=False):
    """Map {answer name: share} onto canonical tools; names not listed fall into Other. AEO's first_rate
    can sum past 100% across name variants, so Live shares are normalized to their total."""
    out, other = {}, 0.0
    for n, v in shares.items():
        t = match(n, tools)
        if t: out[t] = out.get(t, 0) + v
        else: other += v
    tot = sum(out.values()) + other
    if normalize and tot > 1:
        out = {k: v / tot for k, v in out.items()}; other /= tot
    return out, other


def build():
    survey = json.loads((ROOT / "site/data/survey.json").read_text())
    A = aeo(); cats = {c["slug"]: c for c in A["categories"]}
    sample = files = {}
    sp, fp = ROOT / "data/prs/sample.json", ROOT / "data/prs/files.json"
    if sp.exists() and fp.exists():
        sample, files = json.loads(sp.read_text()), json.loads(fp.read_text())
    # Same groups as the work-type charts: re-marked with prs.mark; bots and other agent apps are in neither.
    if sample:
        import prs
        bp = ROOT / "data/prs/bodies.json"; full = json.loads(bp.read_text()) if bp.exists() else {}
        every = [x for xs in sample.values() for x in xs]
        mk = {x["url"]: prs.mark(x, full.get(x["url"]) or x["body"]) for x in every}
        sample = {"ai": [x for x in every if mk[x["url"]] in ("branch", "text")], "unmarked": [x for x in every if mk[x["url"]] is None]}
    groups = {g: [files.get(x["url"]) for x in xs] for g, xs in sample.items()}
    n_fetched = {g: sum(1 for f in fs if f) for g, fs in groups.items()}
    out = {"aeo": {"url": "https://ai.rhyslindmark.com/aeo", "generated": A["generated"], "models": len(A["models"])},
           "prs": {"n": n_fetched, "dep_prs": {g: sum(1 for f in fs if f and f.get("deps")) for g, fs in groups.items()}},
           "topics": []}
    for tp in TOPICS:
        tools = tp["tools"]; row = {"id": tp["id"], "label": tp["label"], "q": tp["q"], "tools": list(tools)}
        r = survey["results"].get(tp["q"])
        if r and r.get("overall"):
            row["asked"], row["asked_other"] = name_share(r["overall"], tools)
            row["asked_n"] = sum(1 for m in survey["models"] if m["set"] == survey["headline_set"])
        c = cats.get(tp.get("aeo"))
        if c:
            row["live"], row["live_other"] = name_share({p["name"]: p["first_rate"] for p in c["products"]}, tools, normalize=True)
            row["live_n"] = c["valid"]; row["aeo"] = {"slug": c["slug"], "headline": c["headline"], "buyer": c["buyer"], "need": c["need"]}
        if files:
            row["prs"] = {}
            for g, fs in groups.items():
                hits = {t: 0 for t in tools}; k = 0
                for f in fs:
                    if not f or not f.get("deps"): continue
                    got = {t for t, d in tools.items() for dep in f["deps"] if any(p.search(dep) for p in d["deps"])}
                    if got: k += 1
                    for t in got: hits[t] += 1
                row["prs"][g] = {"n": k, "counts": hits}
        out["topics"].append(row)
    # Live own-maker check: which coding agent each AEO model puts first, for labs that make one.
    product = {"Anthropic": "Claude Code", "OpenAI": "OpenAI Codex", "Google": "Gemini CLI"}
    c = cats.get("coding-agents")
    if c:
        maker = {m["id"]: m["maker"] for m in A["models"]}
        own = {}
        for mid, pick in c["top_by_model"].items():
            m = maker.get(mid)
            if m not in product: continue
            o = own.setdefault(m, {"n": 0, "own": 0, "picks": []})
            o["n"] += 1; o["own"] += pick == product[m]; o["picks"].append(pick)
        from collections import Counter
        out["own"] = {"all_picks": dict(Counter(c["top_by_model"].values())), "slug": c["slug"], "headline": c["headline"], "n_models": len(c["top_by_model"]), "makers": own, "product": product}
    OUT.write_text(json.dumps(out, indent=1)); print("wrote", OUT, len(out["topics"]), "topics")


if __name__ == "__main__":
    {"build": build}[sys.argv[1]]()
