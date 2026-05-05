"""Typhoon LLM (SCB 10X / OpenTyphoon), exposed as a livekit-agents LLM.

Typhoon serves an OpenAI-compatible chat completions endpoint at
https://api.opentyphoon.ai/v1, so we reuse `livekit.plugins.openai.LLM`
with the Typhoon base URL and our API key.

Chosen over Mistral 7B (Ollama) for stronger Thai-language responses —
see CLAUDE.md §0 ("local-first, with cloud LLM for better Thai language
support").
"""
from __future__ import annotations

import logging
import os

from livekit.plugins import openai

log = logging.getLogger("plugins.typhoon")

_DEFAULT_MODEL = "typhoon-v2.1-12b-instruct"
_DEFAULT_BASE_URL = "https://api.opentyphoon.ai/v1"


def build_typhoon_llm(
    *,
    model: str | None = None,
    base_url: str | None = None,
    api_key: str | None = None,
) -> openai.LLM:
    """Build an OpenAI-compatible LLM pointed at the Typhoon API.

    Constructor kwargs win over environment variables, which win over defaults.
    Raises RuntimeError if no API key is resolvable — Typhoon is a paid cloud
    service and silently using a missing key would just yield 401s mid-session.
    """
    resolved_model = model or os.getenv("TYPHOON_MODEL", _DEFAULT_MODEL)
    resolved_base = base_url or os.getenv("TYPHOON_BASE_URL", _DEFAULT_BASE_URL)
    resolved_key = api_key or os.getenv("TYPHOON_API_KEY", "")
    if not resolved_key:
        raise RuntimeError(
            "TYPHOON_API_KEY is not set. Add it to agent/.env "
            "(get a key at https://opentyphoon.ai/)."
        )
    log.info("LLM provider=typhoon model=%s base_url=%s", resolved_model, resolved_base)
    return openai.LLM(
        model=resolved_model,
        api_key=resolved_key,
        base_url=resolved_base,
    )


def get_system_prompt() -> str:
    """The Taco system prompt from env, with the documented default in §10."""
    return os.getenv(
        "SYSTEM_PROMPT",
        "You are Taco, a helpful local AI assistant. Be concise.",
    )
