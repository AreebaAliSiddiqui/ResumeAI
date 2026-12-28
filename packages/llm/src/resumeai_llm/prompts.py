"""Loads the versioned prompt files in ``prompts/`` at the root of the repository."""

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

_INPUT_RE = re.compile(r"\{\{(\w+)\}\}")


@dataclass(frozen=True)
class Prompt:
    """One version of a task's prompt."""

    task: str
    version: str
    system: str
    user: str

    def render_user(self, inputs: Mapping[str, str]) -> str:
        """Insert the inputs in one pass, so that braces inside an input are left alone."""
        if set(_INPUT_RE.findall(self.user)) != set(inputs):
            raise ValueError(f"Inputs do not match prompt {self.task}/{self.version}")
        return _INPUT_RE.sub(lambda match: inputs[match[1]].strip(), self.user)


@lru_cache(maxsize=1)
def prompts_dir() -> Path:
    # The images keep the layout of the repository, so this also works there.
    for parent in Path(__file__).resolve().parents:
        if (parent / "prompts" / "manifest.json").is_file():
            return parent / "prompts"
    raise FileNotFoundError("The prompts directory was not found")


@lru_cache
def load_prompt(task: str, version: str | None = None) -> Prompt:
    root = prompts_dir()
    if version is None:
        version = str(json.loads((root / "manifest.json").read_text(encoding="utf-8"))[task])
    text = (root / task / f"{version}.md").read_text(encoding="utf-8").replace("\r\n", "\n")
    match = re.fullmatch(r"## system\n(.+?)\n## user\n(.+)", text.strip(), re.DOTALL)
    if match is None:
        raise ValueError(f"Prompt {task}/{version} needs a system and a user section")
    return Prompt(task, version, match[1].strip(), match[2].strip())
