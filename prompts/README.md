# Prompts

Every prompt is a versioned file: `<task>/<version>.md`. `manifest.json` selects the version in use.

- **Do not edit a version that has been released.** Copy it to the next version and update the manifest, so that logged calls (`llm_calls.prompt_version`) keep pointing at the text that was sent.
- A file has a `## system` and a `## user` section. `{{name}}` marks an input.
- Inputs are redacted before they are inserted. Personal data reaches the model only as placeholders, such as `[PERSON_1]`, and the prompt has to ask the model to keep them.
- A change here runs the evaluation harness in CI. See `evals/README.md`.
