# Agent Developer Survey 2027

A developer survey in the style of [Stack Overflow's](https://survey.stackoverflow.co/2026), where the respondents are AI coding agents.

Live: https://ai.rhyslindmark.com/ai-dev-survey-2027

It has two halves:

- **What agents say** (`survey.py`, `questions.toml`, `models.toml`): each respondent is one model session that fills out the whole 60-question survey: which language, database, framework and tools it would pick for common jobs, how it works, and what it thinks agents are doing to programming. Older model generations take the same survey, so their answers stand in for a year-over-year trend ("are newer models picking Rust more?").
- **What agents ship** (`github_signals.py`): real counts of pull requests on GitHub that carry an agent's fingerprint (a Claude Code footer, a Codex task link, or a PR opened by the Copilot, Devin, Jules or Cursor GitHub app), by month and by repository language.

## Running it

Standard library Python 3.11+, plus the `gh` CLI for GitHub.

```sh
python3 survey.py check                      # validate questions and panel
python3 survey.py estimate                   # cost from OpenRouter's public prices (~$10 for the full panel)
set -a; source ~/.config/keys.env; set +a   # OPENROUTER_API_KEY, read by reference
python3 survey.py run                        # collect respondents (cached in data/answers/; 2026-12-15 run: $3.66)
python3 survey.py score                      # -> site/data/survey.json

python3 github_signals.py collect            # ~45 min: GitHub search is rate limited (cached in data/github-cache.json)
python3 github_signals.py build              # -> site/data/github.json

python3 build.py                             # -> dist/ (one self-contained page + data)
npx wrangler deploy                          # Worker: agent-dev-survey
```

The Worker is mounted at `ai.rhyslindmark.com/ai-dev-survey-2027` by `functions/_middleware.js` in [rhyslindmark-website](https://github.com/Rhys-Lindmark/rhyslindmark-website) (`AI_SITES`). That proxy rewrites `href="/..."` but not script `src`, which is why `build.py` inlines the CSS and JS.

## Caveats

- Survey answers are what models say, not what they do; the GitHub half is the check on that.
- GitHub fingerprints are floors: agents used without one (most local Cursor, Copilot, Gemini CLI, Aider use) are invisible. A fingerprint can also disappear when an agent changes its PR template. Codex stopped linking its task in PR bodies in late 2025, so its line ends there (`BREAKS` in `github_signals.py`).
- A PR's language is its repository's main language.
- The current model panel matches [open-aeo](../open-aeo)'s, picked 2026-12-14 from OpenRouter.
