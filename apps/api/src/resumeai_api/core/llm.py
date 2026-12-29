"""The process-wide LLM gateway."""

import threading
from typing import TYPE_CHECKING

from fastapi import FastAPI

if TYPE_CHECKING:
    from resumeai_llm.gateway import LlmGateway

_lock = threading.Lock()


def get_llm_gateway(app: FastAPI) -> "LlmGateway | None":
    """Create the gateway on first use, or return None when no provider has a key.

    Importing it loads the language model for the Privacy Shield, which slows down startup.
    """
    if hasattr(app.state, "llm_gateway"):
        injected: LlmGateway | None = app.state.llm_gateway
        return injected
    if not app.state.settings.llm_provider_order:
        return None
    with _lock:
        if not hasattr(app.state, "llm_gateway"):
            from resumeai_llm import gateway as module

            app.state.llm_gateway = module.LlmGateway.from_settings(app.state.settings)
        gateway: LlmGateway = app.state.llm_gateway
        return gateway
