# Evaluations

Checks the Quick Tailor prompt and the LLM gateway against `golden/`, 12 invented resume and job pairs from different countries, professions and career levels, two of them with a prompt injection. No real person's data is used.

```bash
cd packages/llm
uv run python ../../evals/run.py --mode offline
uv run python ../../evals/run.py --mode live --provider gemini   # needs GEMINI_API_KEY
```

## Modes

- **offline** uses the replies written in each case, sent through the real gateway. It needs no key and always gives the same result. It catches regressions in redaction, restoration, validation and repair, **but it cannot judge a prompt change**, because the model's reply is fixed.
- **live** asks a real model. This is the run that measures a prompt. CI runs it when a provider key is available as a repository secret (`GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY`). Pull requests from forks have no access to secrets. If a provider's rate limit is reached, the run waits, so it can take several minutes on a free plan.

## Metrics

| Metric                 | Meaning                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Unflagged fabrications | Trap terms, or numbers, that are in the tailored resume but not in the original, and that are not listed in `gaps`                       |
| Requirement coverage   | Supported requirements that the tailored resume mentions, plus unsupported ones that are listed in `gaps`                                |
| JSON validity          | Runs whose first reply was valid. One offline case starts with an invalid reply on purpose, to test the repair. Rate limits do not count |
| Personal data leaks    | Values from `personal_data` found in any request that was sent                                                                           |
| Restoration errors     | Contact details that are missing from the final resume, or placeholders left in it                                                       |
| Latency                | 95th percentile per run                                                                                                                  |

`thresholds.json` holds the limits for each mode. The run exits with an error when one is missed.

## Bullet rewrites

`golden_bullet/` checks the one-click rewrites of the Bullet Strength meter. A trap may only be in a rewrite that Truth Guard blocked, and each case needs at least one rewrite that can be used.

## Adding a case

Add a JSON file to `golden/`. `requirements` maps each requirement to its accepted spellings and says whether the resume supports it. `traps` are things that a model is tempted to invent. Matching ignores case and respects word boundaries. `personal_data` must never be sent, and `contact_details` must be in the final resume. `replies` are the offline replies in order; use more than one to test a repair.

`golden_facts/` checks the bullets of Gap Coach and the STAR answers of interview prep. Traps are also hidden in the question of a fact, which is never evidence. A case with `has_experience: false` must give nothing usable.

`golden_letters/` checks cover letters and LinkedIn notes. Traps are also hidden in the job description, which is never evidence about the person.
