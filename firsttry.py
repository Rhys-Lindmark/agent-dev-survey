"""Live first-try results from the Head of Language project (github.com/Rhys-Lindmark/agent-native-lang/firsttry).

Downloads its results.json, keeps what the survey page charts, and adds paired task-level intervals for the
comparisons the page's headline makes. Writes site/data/firsttry.json.

    python3 firsttry.py
"""
import json
import random
import urllib.request
from pathlib import Path

SRC = "https://raw.githubusercontent.com/Rhys-Lindmark/agent-native-lang/main/firsttry/results.json"
PAGE = "https://ai.rhyslindmark.com/agent-native"
OUT = Path(__file__).parent / "site" / "data" / "firsttry.json"
NAMES = {"python": "Python", "javascript": "JavaScript", "typescript": "TypeScript", "go": "Go", "rust": "Rust", "cpp": "C++", "c": "C"}
MODEL_NAMES = {"deepseek-v4.1-flash": "DeepSeek V4.1 Flash", "qwen3.8-flash": "Qwen 3.8 Flash", "gemma-4-31b": "Gemma 4 31B",
               "mistral-small-2603": "Mistral Small"}


def paired(f, tasks, a, b, reps=4000):
    """First-try rate of a minus b, with a 95% bootstrap interval over tasks (samples are paired within a task)."""
    d = lambda ts: sum(f[t][a][0] - f[t][b][0] for t in ts) / sum(f[t][a][1] for t in ts)
    rnd = random.Random(1)
    bs = sorted(d([rnd.choice(tasks) for _ in tasks]) for _ in range(reps))
    return {"diff": round(d(tasks), 4), "ci95": [round(bs[int(reps * 0.025)], 4), round(bs[int(reps * 0.975) - 1], 4)]}


def main():
    r = json.loads(urllib.request.urlopen(SRC, timeout=30).read())
    big = set(r["needs_bigint"])
    f = r["first_try_by_task"]
    tasks = [t for t in f if t not in big]
    P = r["by_language"]["portable"]
    out = {
        "source": SRC, "page": PAGE, "readme": "https://github.com/Rhys-Lindmark/agent-native-lang/blob/main/firsttry/README.md",
        "models": [MODEL_NAMES.get(m, m) for m in r["models"]],
        "n_tasks": len(tasks), "n_tasks_all": len(f), "samples_per_task": 2,
        "langs": [NAMES[l] for l in sorted(P, key=lambda l: -P[l]["first_try"]["rate"])],
        "first_try": {NAMES[l]: v["first_try"] for l, v in P.items()},
        "after_feedback": {NAMES[l]: v["after_feedback"] for l, v in P.items()},
        "by_model": {MODEL_NAMES.get(m, m): {NAMES[l]: v["first_try"]["rate"] for l, v in L.items() if l in NAMES}
                     for m, L in r["by_model_language"]["portable"].items()},
        "paired": {f"{NAMES[a]} minus {NAMES[b]}": paired(f, tasks, a, b)
                   for a, b in [("javascript", "go"), ("python", "go"), ("cpp", "go"), ("cpp", "c"), ("python", "rust")]},
    }
    OUT.write_text(json.dumps(out, indent=1))
    print(f"wrote {OUT.name}: {', '.join(f'{l} {out['first_try'][l]['rate']:.0%}' for l in out['langs'])}")


if __name__ == "__main__":
    main()
