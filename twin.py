"""The page as plain markdown for agents (served at /ai-dev-survey-2027.md).

Mirrors site/app.js: the same buckets, key findings, section headlines and appendix. The headline
logic is ported from assemble() and renderKey(); when one changes, change the other.
"""
import json, re
from pathlib import Path

SITE = Path(__file__).resolve().parent / "site"
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
BUCKET = {"asked": "Asked", "prs": "In PRs", "live": "Live", "exhaust": "Exhaust"}


def pct(x, d=0):
    return "–" if x is None else f"{x * 100:.{d}f}%"


def big(n):
    if n is None: return "–"
    if n >= 1e6: return f"{n / 1e6:.{0 if n >= 1e7 else 1}f}M"
    if n >= 1e3: return f"{n / 1e3:.{0 if n >= 1e4 else 1}f}k"
    return str(round(n))


def month(m):
    y, mo = m.split("-"); return f"{MONTHS[int(mo) - 1]} {y}"


def plain(html):
    return re.sub(r"<[^>]+>", "", html or "").replace("<b>", "")


def load(name):
    p = SITE / "data" / name
    return json.loads(p.read_text()) if p.exists() else None


def ranked(shares):
    return sorted((shares or {}).items(), key=lambda kv: -kv[1])


def tops(shares, n=6):
    return ", ".join(f"{k} {pct(v)}" for k, v in ranked(shares)[:n]) or "–"


def tag(ts):
    return " ".join(f"[{BUCKET[t]}]" for t in ts if t)


def markdown():
    g, s, pr, st, ex = load("github.json"), load("survey.json"), load("prs.json"), load("stack.json"), load("exhaust.json")
    ft = load("firsttry.json")
    R = (s or {}).get("results", {})
    models = {m["id"]: m for m in (s or {}).get("models", [])}
    head = [m for m in models.values() if m["set"] == (s or {}).get("headline_set")]
    HN = len(head)
    top = lambda qid, k=0: (ranked(R.get(qid, {}).get("overall")) + [(None, 0)] * 3)[k]
    out = ["# Agent Developer Survey 2027", "",
           "A Stack Overflow-style developer survey where the respondents are AI models. Page: https://ai.rhyslindmark.com/ai-dev-survey-2027", "",
           "Source: https://github.com/Rhys-Lindmark/agent-dev-survey · Data: https://github.com/Rhys-Lindmark/agent-dev-survey/tree/main/data/answers", "",
           "Each section sets up to three kinds of evidence side by side:", "",
           "- **Asked**: what models say in the survey. Self-report: what a model says it would do, not what it does.",
           "- **In PRs**: what GitHub pull requests that carry an AI tool's marker show, against PRs with no marker; plus other exhaust (instruction files, SDK downloads, revenue). Undercounts AI work, most for tools that leave no marker by default.",
           "- **Live**: what models recommend when run on a described buyer's question (Open AEO, 10 of the same models), and first-try coding tests in seven languages (compiled and run against hidden tests). The recommendations are still the model's words, under a buyer's requirements.", ""]
    if s:
        out += [f"{s['respondents']} survey sessions from {sum(1 for m in models.values() if m['n'])} AI models answered "
                f"{s.get('questions_asked') or len(s['questions'])} questions. Headline shares average the {HN} current models equally; "
                "older models are in the raw data.", ""]

    # ---- GitHub numbers, as renderGithub computes them
    gx = None
    if g:
        ms, last = g["months"], len(g["months"]) - 1
        agents = list(g["agents"])
        ai = g.get("ai_any") or [sum(g["agent_prs"][a][i] or 0 for a in agents) for i in range(len(ms))]
        share = [a / t if t else None for a, t in zip(ai, g["all_prs"])]
        gx = {"ms": ms, "last": last, "ai": ai, "share": share, "agents": agents, "rows": []}
        if g.get("lang_ai"):
            lms = g["lang_months"]; q3 = list(range(max(0, len(lms) - 3), len(lms)))
            A = {l: sum(g["lang_ai"][l][i] or 0 for i in q3) for l in g["langs"]}
            U = {l: sum(max(0, (g["lang_all"][l][i] or 0) - (g["lang_ai"][l][i] or 0)) for i in q3) for l in g["langs"]}
            tA, tU = sum(A.values()), sum(U.values())
            gx["rows"] = sorted(((l, A[l] / tA, U[l] / tU, (A[l] / tA) / (U[l] / tU) if U[l] else 0, A[l]) for l in g["langs"]), key=lambda x: -x[3])
            gx["q3"] = f"{month(lms[q3[0]])} to {month(lms[q3[-1]])}"

    H = {}
    lp = R.get("_languages_pooled", {}).get("overall")
    rr = [r for r in (gx or {}).get("rows", []) if r[4] >= 1000]
    if lp:
        lt = ranked(lp)
        H["lang"] = (f"Asked, models pick **{lt[0][0]}** most ({pct(lt[0][1])} of language picks across 11 scenarios, three of them systems work), "
                     f"then {lt[1][0]} ({pct(lt[1][1])}).")
        if len(rr) > 3:
            H["lang"] += f" In PRs, AI tools over-write **{rr[0][0]}** ({rr[0][3]:.1f}× its share of unmarked PRs) and under-write **{rr[-1][0]}** and **{rr[-2][0]}** ({rr[-1][3]:.2f}× and {rr[-2][3]:.2f}×), by share of marked vs unmarked PRs."

    PG = (pr or {}).get("groups", {})
    AIg, UNg, RAWg = PG.get("ai"), PG.get("people"), PG.get("ai_unweighted")  # ai weighted to the month's marker mix; people = no marker, no bot, no agent app
    PS, GP = (pr or {}).get("sampled") or {}, (pr or {}).get("gaps") or {}
    gapf = lambda i: f"{round(GP[i]['diff'] * 100)} points, {' to '.join(str(round(v * 100)) for v in GP[i]['ci95'])}" if i in GP else "–"
    if AIg and AIg.get("n_classified"):
        mp = {"Debugging other people's code": "Debugging / bug fix", "Explaining code": "Explaining code / docs"}
        say = {mp.get(k, k): v for k, v in (R.get("work_kind", {}).get("overall") or {}).items()}
        sh = lambda G, k: G["kinds"].get(k, 0) / G["n_classified"]
        k = max((x for x in pr["kinds_order"] if x != "Other"), key=lambda x: sh(AIg, x) - sh(UNg, x))
        ask = next((q for q, v in mp.items() if v == k), k)
        cur = [m for m in s["models"] if m["set"] == s["headline_set"] and m["n"]]
        sess = round(sum((R["work_kind"].get("by_model", {}).get(m["id"], {}).get(ask, 0)) * m["n"] for m in cur)); nsess = sum(m["n"] for m in cur)
        always = sum(1 for m in cur if R.get("pr_size", {}).get("by_model", {}).get(m["id"], {}).get("50 to 200 lines", 0) >= 0.999)
        asktxt = (f"models almost never name it as the work they are asked to do most ({['no', 'one', 'two'][sess]} of {nsess} survey sessions)" if sess <= 2
                  else f"{sess} of {nsess} survey sessions name it as the work they are asked to do most")
        wf, go = GP.get("web_frontend"), GP.get("over_500")
        sizev = "compare with" if not go else "run larger than" if go["ci95"][0] > 0 else "run smaller than" if go["ci95"][1] < 0 else "overall are about as large as"
        szp = lambda G, k2: pct(G["sizes"].get(k2, 0) / G["n"])
        def cmpt(gid, more, fewer, same, k2):
            x = GP.get(gid)
            if not x: return ""
            return f"{more if x['ci95'][0] > 0 else fewer if x['ci95'][1] < 0 else same} ({szp(AIg, k2)} against {szp(UNg, k2)} {k2.lower()})"
        size = (f" {always} of {len(cur)} models always say they prefer PRs of 50 to 200 lines; {szp(AIg, '50 to 200 lines')} of AI-marked PRs are that size. "
                f"Against PRs with no marker they have {cmpt('under_50', 'more tiny PRs', 'fewer tiny PRs', 'about as many tiny PRs', 'Under 50 lines')}, and "
                f"{cmpt('over_500', 'more large ones', 'fewer large ones', 'no clear difference in large ones', 'Over 500 lines')}.") if always else ""
        H["work"] = (f"**{k}** is the kind of work AI-marked PRs over-represent most: **{pct(sh(AIg, k))}** of them against {pct(sh(UNg, k))} of PRs with no marker"
                     + (f" ({round(wf['ci95'][0] * 100)} to {round(wf['ci95'][1] * 100)} points more)" if wf and k == "Web frontend" else "") + f", yet {asktxt}.{size}")
    elif s:
        H["work"] = f"Asked what they are asked to do most, models say {top('work_kind')[0].lower()} ({pct(top('work_kind')[1])}), then {top('work_kind', 1)[0].lower()} ({pct(top('work_kind', 1)[1])})."

    first = lambda o: ranked(o)[0] if o else (None, 0)
    if st:
        gaps = []
        for t in st["topics"]:
            if t.get("asked") and t.get("live"):
                a, l = first(t["asked"]), first(t["live"])
                gap = a[1] - t["live"].get(a[0], 0) if a[0] != l[0] else 0
                if gap > 0.3: gaps.append((gap, t, a, l))
        gaps.sort(key=lambda x: -x[0])
        agree = [t for t in st["topics"] if t.get("asked") and t.get("live") and first(t["asked"])[0] == first(t["live"])[0] and first(t["live"])[1] > 0.5]
        if len(gaps) >= 2:
            (_, x, xa, xl), (_, y, ya, yl) = gaps[:2]
            H["stack"] = (f"With no requirements, models pick **{xa[0]}** for {x['label'].lower()} ({pct(xa[1])} of current models) and **{ya[0]}** for "
                          f"{y['label'].lower()} ({pct(ya[1])}). Given a buyer whose needs favour something else, the same models put **{xl[0]}** ({pct(xl[1])}) "
                          f"and **{yl[0]}** ({pct(yl[1])}) first")
            if agree:
                H["stack"] += "; where the needs fit the default they agree (" + "; ".join(
                    f"{first(t['asked'])[0]} {pct(first(t['asked'])[1])} asked, {pct(first(t['live'])[1])} live" for t in agree[:2]) + ")"
            H["stack"] += "."
        for t in st["topics"]:
            p = (t.get("prs") or {}).get("ai")
            if t.get("asked") and p and p["n"] >= 20:
                a, q = first(t["asked"]), first(p["counts"])
                if q[0] and a[0] != q[0] and q[1] > 0:
                    H["stack_prs"] = f"In PRs, {t['label'].lower()} diverges too: models pick {a[0]}, but AI-marked PRs that add one most often add **{q[0]}** ({q[1]} of {p['n']})."
                    break

    # ---- Key findings
    key = []
    if gx:
        last, ms = gx["last"], gx["ms"]
        cc = (g["agent_prs"].get("claude") or [0] * len(ms))[last] / gx["ai"][last]
        j = ms.index("2025-06") if "2025-06" in ms and g["agent_prs"].get("claude") else None
        o = [(g["ai_any"][k] - g["agent_prs"]["claude"][k]) / g["all_prs"][k] for k in range(j, len(ms))] if j is not None else []
        others = f": other tools' marked share has stayed between {pct(min(o), 1)} and {pct(max(o), 1)} since {month(ms[j])}" if o else ""
        co = g.get("corroborated") or {}
        corr = f", about {pct(co['prs'] / g['all_prs'][last])} counting only hits our samples could corroborate" if co.get("prs") else ""
        key.append((["prs"], f"**{pct(gx['share'][last], 1)}** of public pull requests opened on GitHub in {month(ms[last])} carried an AI-tool marker "
                    f"({gx['ai'][last] / 1e6:.1f}M of {g['all_prs'][last] / 1e6:.1f}M{corr}), up from under 0.1% before May 2025. Claude Code, which marks by "
                    f"default, is {pct(cc)} of marked PRs and nearly all of the rise{others}; most other tools leave no marker by default, so their share is the most undercounted."))
        if isinstance(R.get("pct_ai_2027", {}).get("overall"), (int, float)):
            key.append((["asked", "prs"], f"Models guess AI will write **{round(R['pct_ai_2027']['overall'])}%** of new code pushed to GitHub in 2027. "
                        f"Markers already show an AI tool on {pct(gx['share'][last])} of public PRs, though a marked PR is not all AI-written."))
    if H.get("lang"): key.append((["asked", "prs" if rr else None], H["lang"]))
    if ft and s:
        F = ft["first_try"]
        key.append((["asked", "live"], f"Models say their code works first try most often in **Python** and fails most in C++ and JavaScript. Tested on {ft['n_tasks']} tasks, "
                    f"Python does lead ({pct(F['Python']['rate'])}), but **JavaScript** passes {pct(F['JavaScript']['rate'])} and Go, the models' second pick, {pct(F['Go']['rate'])}."))
    if AIg and AIg.get("n_classified"): key.append((["asked", "prs"], H["work"]))
    if H.get("stack"): key.append((["asked", "live"], H["stack"]))
    if s and top("lang_desired")[0]:
        key.append((["asked"], f"**{top('lang_desired')[0]}** is the language models most want to write more of ({pct(top('lang_desired')[1])} of current models), "
                    f"and asked Rust or Go for a new backend at a team that knows neither, {pct(R['rust_or_go']['overall'].get('Go', 0))} pick Go."))
    out += ["## Key findings", ""] + [f"- {tag(t)} {x}" for t, x in key[:6]] + [""]

    def section(title, tags, headline, body=()):
        out.extend([f"## {title} {tag(tags)}", ""] + ([headline, ""] if headline else []) + list(body) + ([""] if body else []))

    # ---- Sections, in page order
    if s:
        section("Who answered", ["asked"], f"{s['respondents']} survey sessions from {sum(1 for m in models.values() if m['n'])} models made by "
                f"{len({m['maker'] for m in models.values() if m['n']})} labs.",
                ["| Model | Maker | Released | Respondents | Set |", "|---|---|---|---|---|"] +
                [f"| {m['name']} | {m['maker']} | {m['released']} | {m['n']} | {m['set']} |" for m in sorted(models.values(), key=lambda m: (m['set'] != s['headline_set'], m['maker'], m['released'])) if m['n']])

    if gx:
        last, ms, agents = gx["last"], gx["ms"], gx["agents"]
        co = g.get("corroborated") or {}
        cx = (g.get("traces") or {}).get("cx_branch") or {}
        body = ["Public repositories only. A marker means an AI tool wrote at least part of the PR, usually with a person driving it. Unmarked PRs are \"no AI marker\", "
                "not \"human\"; they include unmarked AI work and bots such as Dependabot. Some marker hits are not the tool, so the count is not a strict floor.", ""]
        if co.get("prs"):
            body += [f"Corroborated estimate: weighting each tool by the share of its sample (25 recent hits per trace, one page of results, so they can cluster) "
                     f"that showed independent evidence of the tool gives {co['prs']:,} PRs in {month(co['month'])}, {pct(co['prs'] / g['all_prs'][last])} of all, "
                     f"against {pct(gx['share'][last], 1)} counting every hit.", ""]
        v = g.get("validation") or {}
        if v.get("codex"):
            body += [f"Codex: in Oct 2025, {pct(v['codex']['both'] / v['codex']['branch'])} of codex/ PRs carried Codex's task link. Since the link vanished, only "
                     f"{cx.get('confirmed')} of {cx.get('n')} sampled codex/ PRs show independent Codex evidence; local Codex commits as the developer, so unconfirmed is "
                     f"not wrong, but Codex's count could be as low as about {big(g['agent_prs']['codex'][last] * ((co.get('precision') or {}).get('codex') or 0.32))}.", ""]
        if v.get("copilot", {}).get("note"): body += [f"Copilot: {v['copilot']['note']}", ""]
        body += [
                "Detectors (GitHub advanced search, traces joined with OR): " + "; ".join(f"{g['agents'][a]['name']}: `{g['agents'][a]['query']}`" for a in agents) + ".", ""]
        if g.get("traces"):
            used = {t for a in agents for t in g["agents"][a].get("traces", [])}
            body += ["### How we detect AI PRs", "", f"Every candidate trace, its {month(g.get('traces_month', ms[last]))} volume, and how many PRs in a random sample of 25 "
                     "showed independent evidence of the same tool (the app that opened it, a commit by the tool, its co-author line):", "",
                     "| Tool | Trace | Kind | PRs | Confirmed in sample | Used |", "|---|---|---|---|---|---|"]
            for k, t in sorted(g["traces"].items(), key=lambda kv: (kv[0] not in used, -(kv[1].get("count") or 0))):
                body.append(f'| {g["agents"].get(t["agent"], {}).get("name", t["agent"])} | `{t["query"]}` | {t["kind"]} | {t.get("count") or 0:,} | {t["confirmed"]}/{t["n"]} | {"yes" if k in used else "no"} |')
            body.append("")
        f = lambda v: "–" if v is None else f"{v:,}"
        body += ["| Month | " + " | ".join(g["agents"][a]["name"] for a in agents) + " | Any marker | All PRs |", "|---" * (len(agents) + 3) + "|"]
        body += [f"| {m} | " + " | ".join(f(g["agent_prs"][a][i]) for a in agents) + f" | {f(gx['ai'][i])} | {f(g['all_prs'][i])} |" for i, m in enumerate(ms)]
        pa = R.get("pct_ai_2027", {}).get("overall")
        h = (f"**{pct(gx['share'][last], 1)}** of public pull requests opened on GitHub in {month(ms[last])} carried an AI-tool marker, {gx['ai'][last] / 1e6:.1f}M of "
             f"{g['all_prs'][last] / 1e6:.1f}M" + (f" (about {pct(co['prs'] / g['all_prs'][last])} counting only hits our samples could corroborate)." if co.get("prs") else "."))
        if isinstance(pa, (int, float)): h += f" Asked to guess, models say AI will write {round(pa)}% of new code pushed in 2027."
        body = ["Per repository, the share is uneven: in 138 established popular repositories, November's pooled share was 18.2% and the median "
                "repository's 5.3% (https://ai.rhyslindmark.com/oss-bot#ai-oss, which also compares merge outcomes).", ""] + body
        section("How many PRs carry an AI tool's marker", ["prs", "asked"], h, body)

    if s:
        body = [f"- [Asked] **{q['ask']}** {tops(R.get(q['id'], {}).get('overall'))}" for q in s["questions"] if q["id"] in ("work_kind", "pr_size", "tdd")]
        if AIg:
            fr = lambda G, key, k, n: pct(G[key].get(k, 0) / max(1, G[n]))
            body += ["", f"In PRs: PRs opened {pr['days'][0]} to {pr['days'][1]}, drawn from the first 100 GitHub search results in random one-minute windows "
                     f"(GitHub's own order, so not strictly random) and checked locally for the same markers as the monthly counts (title, body, author app, branch; "
                     f"not comments): {PS['ai']:,} AI-marked (from {AIg['n_repos']:,} repositories) and {PS['people']:,} with no marker. Left out of both: {PS['bot']:,} "
                     f"bot PRs and {PS['other_agent']:,} PRs from agent apps the monthly counts don't detect (the Codex connector, the Claude app, Jules and others). "
                     f"AI-marked shares are weighted to {month(PS['weights_month'])}'s marker mix ({pct(PS['pop_branch_share'])} branch-marked, the rest by footer, trailer or app); "
                     f"{PS['text']} sampled PRs stand for the second kind, weighted by sampling route, so those shares are noisier. About 3% of the no-marker PRs still say in their text that AI wrote them ('Made with Cursor', 'PR created by Gemini'); they stay in that group, as in the monthly counts. Work type classified by {pr['model']} from title, body and file paths. "
                     f"The survey's numbers are the share of models picking each answer, not a share of their work, so compare rankings, not sizes."
                     + (f" {pr['check']}" if pr.get("check") else ""), "",
                     "| Work type | AI-marked PRs (weighted) | AI-marked, unweighted | No AI marker |", "|---|---|---|---|"]
            body += [f"| {k} | {fr(AIg, 'kinds', k, 'n_classified')} | {fr(RAWg, 'kinds', k, 'n_classified')} | {fr(UNg, 'kinds', k, 'n_classified')} |" for k in pr["kinds_order"]]
            body += ["", "| PR size (lines added + deleted) | AI-marked PRs (weighted) | AI-marked, unweighted | No AI marker |", "|---|---|---|---|"]
            body += [f"| {k} | {fr(AIg, 'sizes', k, 'n')} | {fr(RAWg, 'sizes', k, 'n')} | {fr(UNg, 'sizes', k, 'n')} |" for k in ("Under 50 lines", "50 to 200 lines", "200 to 500 lines", "Over 500 lines")]
            body += ["", f"Gaps, AI-marked (weighted) minus no marker, with 95% intervals (sampling error only): web frontend {gapf('web_frontend')}; dependencies, config or CI only {gapf('deps_config_ci')}; "
                     f"under 50 lines {gapf('under_50')}; over 500 lines {gapf('over_500')}; 50 to 200 lines {gapf('lines_50_200')}; changes a test file {gapf('touch_tests')}. "
                     f"Median PR size: AI-marked {AIg['median_lines']}, no marker {UNg['median_lines']} (generated files count). Change a test file: AI-marked "
                     f"{pct(AIg['touch_tests'] / max(1, AIg['n']))}, no marker {pct(UNg['touch_tests'] / max(1, UNg['n']))}. Branch-marked PRs run a little larger "
                     f"than footer-marked ones; the weighting moves these shares by a few points."]
        section("What work agents do", ["asked", "prs" if AIg else None], H.get("work"), body)

        body = [f"- [Asked] **Most popular languages across {len(R['_languages_pooled']['questions'])} scenarios:** {tops(lp, 10)}"]
        if gx and gx["rows"]:
            body += ["", f"### Which languages AI over-writes ({gx['q3']})", "", "Index = a language's share of AI-marked PRs / its share of PRs with no AI marker, "
                     f"by repository primary language, within these {len(g['langs'])} languages. It reflects which languages' developers use tools that leave a marker "
                     "(mostly Claude Code); unmarked PRs include AI work from tools that leave none, so it is not a measure of which languages AI handles best. "
                     + ((g.get("concentration") or {}).get("note") or ""), "", "| Language | AI-marked share | Unmarked share | Index |", "|---|---|---|---|"]
            body += [f"| {l} | {a:.1%} | {u:.1%} | {x:.2f}x |" for l, a, u, x, _ in gx["rows"]]
        section("Languages", ["asked", "prs" if rr else None], H.get("lang"), body)

        out.insert(len(out) - 1, "\n[Live] A live coding test (https://ai.rhyslindmark.com/agent-native) ran Python, TypeScript, Rust and Vow, a new language built for agents, on 17 tasks: without model-written tests 16 to 21% of injected bugs shipped in Python, TypeScript and Rust alike; making code pass the model's own tests cut that to about 3%, though those tests were wrong more often than the code. The new language mostly cost first-try passes.")
        out.insert(len(out) - 1, "")
        section("Does it work on the first try?", ["asked", "live"] if ft else ["asked"],
                f"Models say their code most often works on the first try in **{top('lang_reliable')[0]}** ({pct(top('lang_reliable')[1])}) and most often fails in "
                f"**{top('lang_unreliable')[0]}** ({pct(top('lang_unreliable')[1])})." + (
                    f" Tested, Python does pass most often on the first try ({pct(ft['first_try']['Python']['rate'])}), but the rest of the ranking flips: **JavaScript**, which "
                    f"{pct(R['lang_unreliable']['overall'].get('JavaScript', 0))} of models name as where their code fails, passes {pct(ft['first_try']['JavaScript']['rate'])}, while "
                    f"**Go**, their second pick to work, passes {pct(ft['first_try']['Go']['rate'])}. C, not C++, is lowest ({pct(ft['first_try']['C']['rate'])})."
                    if ft else " Live tests of that claim are coming."),
                [f"- [Asked] Works first try: {tops(R['lang_reliable']['overall'])}", f"- [Asked] Fails first try: {tops(R['lang_unreliable']['overall'])}"] + ([
                    "", f"[Live] Tested ({', '.join(ft['models'])}; {ft['n_tasks']} stdin-to-stdout tasks, two programs each per language, compiled and run against hidden "
                    f"tests; source {ft['page']}). \"First try\" means passing every hidden test, stricter than the survey's \"works\".", "",
                    "| Language | First try | 95% interval | After one round of feedback |", "|---|---|---|---|"] + [
                    f"| {l} | {pct(ft['first_try'][l]['rate'])} | {round(ft['first_try'][l]['ci95'][0] * 100)}–{round(ft['first_try'][l]['ci95'][1] * 100)}% | {pct(ft['after_feedback'][l]['rate'])} |"
                    for l in ft["langs"]] + ["", f"JavaScript minus Go, first try: {round(ft['paired']['JavaScript minus Go']['diff'] * 100)} points "
                    f"({' to '.join(str(round(x * 100)) for x in ft['paired']['JavaScript minus Go']['ci95'])}, paired by task); JavaScript is at or above Go for every model. "
                    "These are cheaper models than the survey's current set (two of the four are in it)."] if ft else []))

        body = []
        if st:
            dp = st.get("prs") or {}
            body += ["Asked = survey answer share, as the developer with no requirements. In PRs = among sampled PRs that add a new dependency (not a version bump) "
                     f"for one of the topic's tools, how many add each, shown as counts" + (f": only {dp['dep_prs']['ai']} of {dp['n']['ai']} sampled AI-marked PRs and "
                     f"{dp['dep_prs']['unmarked']} of {dp['n']['unmarked']} with no marker add any new dependency, so these counts are too small to read as shares" if dp.get("dep_prs") else "") + f". Live = share of Open AEO answers ({st['aeo']['models']} of the same models, asked as a buyer with a stated team, needs and budget; "
                     f"{st['aeo']['url']}) that put the tool first. Most gaps come from the buyer's needs, not the model changing its mind.", "",
                     "| Topic | Tool | Asked | AI-marked PRs | No AI marker | Live (AEO) |", "|---|---|---|---|---|---|"]
            for t in st["topics"]:
                P = t.get("prs") or {}
                prs = lambda gr, k: (f"{P[gr]['counts'].get(k, 0)}/{P[gr]['n']}" if P.get(gr, {}).get("n") else "–")
                for k in t["tools"]:
                    a_, l_ = (t.get("asked") or {}).get(k), (t.get("live") or {}).get(k)
                    if not (a_ or l_ or any(P.get(x, {}).get("counts", {}).get(k) for x in P)): continue
                    link = f" ([AEO](https://ai.rhyslindmark.com/aeo/{t['aeo']['slug']}))" if t.get("aeo") else ""
                    body.append(f"| {t['label']}{link} | {k} | {pct(a_) if a_ is not None else '–'} | {prs('ai', k)} | {prs('unmarked', k)} | {pct(l_) if l_ is not None else '–'} |")
        if AIg and AIg.get("js_lock_n", 0) >= 20:
            lk = lambda G, key, n: ", ".join(f"{k} {pct(v / G[n])}" for k, v in sorted(G[key].items(), key=lambda x: -x[1]))
            body += ["", f"In PRs, JavaScript package manager by the lockfile a PR changed: AI-marked ({AIg['js_lock_n']} PRs, weighted) {lk(AIg, 'js_locks', 'js_lock_prs')}; "
                     f"no marker ({UNg['js_lock_n']}) {lk(UNg, 'js_locks', 'js_lock_prs')}. Asked: {tops(R.get('js_pm', {}).get('overall'))}. Most of these PRs likely edit an existing "
                     "project, so the lockfile mostly shows the repository's earlier choice, not what the agent would pick for a new one. Python lockfile PRs are too few to report."]
        hasp = (st and any(((t.get("prs") or {}).get("ai") or {}).get("n", 0) >= 10 for t in st["topics"])) or (AIg or {}).get("js_lock_prs")
        section("Databases, frameworks and tools", ["asked", "prs" if hasp else None, "live" if st else None], " ".join(x for x in (H.get("stack"), H.get("stack_prs")) if x), body)

        section("Admired and dreaded", ["asked", "live"],
                f"**{top('lang_desired')[0]}** is the language models most want to write more of ({pct(top('lang_desired')[1])}), and **{top('lang_dreaded')[0]}** the one they "
                f"most want never to write again ({pct(top('lang_dreaded')[1])}). Asked Rust or Go for a new backend at a team that knows neither, "
                f"{pct(R['rust_or_go']['overall'].get('Go', 0))} pick Go.",
                [f"- Want to write more: {tops(R['lang_desired']['overall'])}", f"- Never again: {tops(R['lang_dreaded']['overall'])}", "",
                 f"[Live] In a live test of Python, TypeScript, Rust and a new agent-native language (https://ai.rhyslindmark.com/agent-native), the language mattered less "
                 "than whether the model had to pass its own tests: shipped bugs fell from about 19% to 3% with them, and Python, TypeScript and Rust were indistinguishable without them."])

        # Own maker, current models only
        sp = s.get("self_preference") or {}
        by = {}
        for mid, r in (sp.get("llm_api") or {}).items():
            m = models.get(mid)
            if m and m["set"] == s["headline_set"]: by.setdefault(m["maker"], []).append(r["own"])
        avg = lambda xs: sum(xs) / len(xs) if xs else 0
        outs = [mid for mid in (R.get("llm_api", {}).get("by_model") or {}) if models.get(mid, {}).get("set") == s["headline_set"] and models[mid]["maker"] not in ("Anthropic", "OpenAI")]
        h = ""
        if outs and "Anthropic" in by and "OpenAI" in by:
            o = lambda lab: avg([R["llm_api"]["by_model"][mid].get(lab, 0) for mid in outs])
            h = (f"Asked which model API to call, models from the other {len({models[m]['maker'] for m in outs})} labs split **{pct(o('Anthropic'))} Anthropic, "
                 f"{pct(o('OpenAI'))} OpenAI**. Anthropic's own models pick Anthropic {pct(avg(by['Anthropic']))} of the time; OpenAI's pick OpenAI {pct(avg(by['OpenAI']))}.")
            own = (st or {}).get("own")
            if own and own["makers"].get("OpenAI") and own["all_picks"].get(own["product"]["Anthropic"]):
                h += (f" Asked live which coding agent to buy, {own['all_picks'][own['product']['Anthropic']]} of {own['n_models']} models put {own['product']['Anthropic']} first; "
                      f"{own['product']['OpenAI']} was the top pick of {own['makers']['OpenAI']['own']} model, one of OpenAI's own.")
        section("Do models recommend their own maker?", ["asked", "live" if (st or {}).get("own") else None], h,
                [f"- {k}: own maker in {pct(avg(v))} of default-LLM-API answers ({len(v)} current models)" for k, v in sorted(by.items(), key=lambda kv: -avg(kv[1]))] +
                ["", "Every model's answers are in the appendix."])

        ff = R.get("first_file", {}).get("overall") or {}
        cfg = ""
        if ex and ex.get("config"):
            ks = [k for k in ex["config"] if any(ex["config"][k])]
            i = max(j for j, v in enumerate(ex["config"][ks[0]]) if v is not None) if ks else 0
            rk = sorted(((k, ex["config"][k][i] or 0) for k in ks), key=lambda kv: -kv[1])
            if len(rk) > 1:
                cfg = f" In commit messages, **{rk[0][0]}** is named {rk[0][1] / max(1, rk[1][1]):.1f}× as often as {rk[1][0]} ({month(ex['months'][i])})."
        section("Agent instruction files", ["asked", "exhaust" if cfg else None],
                f"Asked which file they open first in an unfamiliar repo, {pct(ff.get('AGENTS.md', 0))} of answers say AGENTS.md and {pct(ff.get('README.md', 0))} README.md.{cfg}",
                [f"- [Asked] **{q['ask']}** {tops(R.get(q['id'], {}).get('overall'))}" for q in s["questions"] if q["id"] in ("first_file", "want_files")])

    if ex and (ex.get("reported") or ex.get("npm")):
        body = []
        for sec in (ex.get("reported") or {}).get("sections", []):
            body += [f"### {sec['title']}", "", plain(sec.get("take", "")), ""]
            for k, pts in sec.get("series", {}).items():
                body += [f"- {k}: " + "; ".join(f"{p['date']} {p['value']}" + (f" ([{p['source']}]({p['url']}))" if p.get("url") else "") for p in pts if p.get("url"))]
            body.append("")
        first_take = next((plain(x.get("take")) for x in (ex.get("reported") or {}).get("sections", []) if x.get("take")), "")
        section("Adoption and revenue", ["exhaust"], first_take, body)

    # ---- Appendix: every question, full text
    if s:
        out += ["## Appendix", "", "Every survey question with its top answers (shares average the current models equally).", ""]
        for sec in s["sections"]:
            out += [f"### {sec['title']}", ""]
            for q in (q for q in s["questions"] if q["section"] == sec["id"]):
                r = R.get(q["id"]) or {}
                if q["type"] in ("pick", "choice", "multi"):
                    out.append(f"- **{q['ask']}** {tops(r.get('overall'))}")
                elif q["type"] in ("scale", "number") and r.get("overall") is not None:
                    out.append(f"- **{q['ask']}** average {r['overall']:.1f}")
                elif q["type"] == "text":
                    out.append(f"- **{q['ask']}**")
                    out += [f"  - {models.get(mid, {}).get('name', mid)}: \"{v[0]}\"" for mid, v in list((r.get("by_model") or {}).items())[:12]]
            out.append("")
        sp = s.get("self_preference") or {}
        out += ["### Own maker: every model", "", "| Model | Maker | Default LLM API | Own | Coding-agent model | Own |", "|---|---|---|---|---|---|"]
        for mid, r in (sp.get("llm_api") or {}).items():
            c = (sp.get("llm_coding") or {}).get(mid) or {}
            out.append(f"| {models[mid]['name']} | {models[mid]['maker']} | {r.get('top')} | {pct(r.get('own'))} | {c.get('top')} | {pct(c.get('own'))} |")
        out.append("")
        if (st or {}).get("own"):
            o = st["own"]
            out += [f"Live own-maker check ({o['headline']}, top pick per model): " + "; ".join(
                f"{m}: {v['own']} of {v['n']} models pick {o['product'][m]} ({', '.join(v['picks'])})" for m, v in o["makers"].items()) + ".", ""]
    out += ["Code and raw answers: https://github.com/Rhys-Lindmark/agent-dev-survey", ""]
    return "\n".join(out)
