from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Callable

import httpx

from ..config import Config
from ..events import log
from .fireworks import CHAT_URL, auth_headers
from .tools import build_tools, open_registered_file

SYSTEM_PROMPT = """You are LE Bot, a precise, calm Windows desktop voice assistant.
You open local files only through the open_registered_file tool and its registered aliases.
Rules:
- Keep spoken replies under two sentences, natural, with no markdown and no emojis.
- When the user asks to open, pull up, show, or launch a file, call open_registered_file with the exact alias.
- Never invent a file path or an alias. If no alias matches, say so briefly.
- If a request is ambiguous, ask one short clarifying question.
- For general questions, answer directly and concisely.
- If the user says stop, cancel, or never mind, return an empty response."""

REASONING_MARKERS = (
    "step by step",
    "compare",
    "analyze",
    "analyse",
    "plan",
    "debug",
    "calculate",
    "reason",
    "trade-off",
    "tradeoff",
    "pros and cons",
    "how would you",
    "write a",
    "code",
    "explain why",
    "in detail",
    "research",
    "strategy",
    "architecture",
)


def needs_deep_reasoning(text: str) -> bool:
    lowered = text.lower()
    if len(text) > 220:
        return True
    if any(marker in lowered for marker in REASONING_MARKERS):
        return True
    return text.count("?") > 1


@dataclass
class BrainResult:
    text: str
    tool: str | None
    model: str
    input_tokens: int
    output_tokens: int
    cached_tokens: int = 0


@dataclass
class _StreamResult:
    text: str = ""
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0


class Brain:
    def __init__(self, config: Config) -> None:
        self.config = config

    def run(
        self,
        command: str,
        on_delta: Callable[[str], None],
        on_tool: Callable[[str], None],
    ) -> BrainResult:
        api_key = self.config.api_key
        if not api_key:
            raise RuntimeError("Fireworks API key is missing. Add it in Command Center → Models & API.")

        primary = str(self.config.get("primaryModel", "accounts/fireworks/models/glm-5p3-flash"))
        fallback = str(self.config.get("fallbackModel", "accounts/fireworks/models/deepseek-v4p1-flash"))
        use_fallback = bool(self.config.get("useFallbackForReasoning", True))
        chosen = fallback if (use_fallback and needs_deep_reasoning(command)) else primary
        candidates = [chosen]
        other = fallback if chosen == primary else primary
        if other and other != chosen:
            candidates.append(other)

        aliases = self.config.aliases
        tools = build_tools(aliases)
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": command},
        ]

        last_error: Exception | None = None
        for model in candidates:
            try:
                return self._run_with_model(model, messages, tools, on_delta, on_tool)
            except Exception as error:
                log(f"model {model} failed: {error}")
                last_error = error
        raise RuntimeError(str(last_error) if last_error else "All Fireworks models failed.")

    def _run_with_model(
        self,
        model: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        on_delta: Callable[[str], None],
        on_tool: Callable[[str], None],
    ) -> BrainResult:
        first = self._stream(model, messages, tools, on_delta)
        total_input = first.input_tokens or self._estimate_input(messages, tools)
        total_output = first.output_tokens or self._estimate_tokens(first.text)
        cached = first.cached_tokens

        if not first.tool_calls:
            return BrainResult(first.text.strip(), None, model, total_input, total_output, cached)

        call = first.tool_calls[0]
        function = call.get("function", {})
        name = str(function.get("name", ""))
        raw_arguments = str(function.get("arguments", "{}") or "{}")
        try:
            arguments = json.loads(raw_arguments)
        except json.JSONDecodeError:
            arguments = {}

        tool_result: dict[str, Any]
        if name == "open_registered_file":
            alias = str(arguments.get("alias", ""))
            on_tool(name)
            tool_result = open_registered_file(self.config, alias)
        else:
            tool_result = {"opened": False, "message": f"Unknown tool '{name}'."}

        follow_up: list[dict[str, Any]] = [
            *messages,
            {
                "role": "assistant",
                "content": first.text or None,
                "tool_calls": [
                    {
                        "id": call.get("id", "call_0"),
                        "type": "function",
                        "function": {"name": name, "arguments": raw_arguments},
                    }
                ],
            },
            {
                "role": "tool",
                "tool_call_id": call.get("id", "call_0"),
                "content": json.dumps(tool_result),
            },
        ]
        second = self._stream(model, follow_up, tools, on_delta)
        total_input += second.input_tokens or self._estimate_input(follow_up, tools)
        total_output += second.output_tokens or self._estimate_tokens(second.text)
        cached += second.cached_tokens
        return BrainResult(second.text.strip(), name, model, total_input, total_output, cached)

    def _stream(
        self,
        model: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        on_delta: Callable[[str], None],
    ) -> _StreamResult:
        temperature = float(self.config.get("temperature", 0.1))
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": 420,
            "stream": True,
        }
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = "auto"

        result = _StreamResult()
        tool_calls: dict[int, dict[str, Any]] = {}
        headers = {**auth_headers(self.config.api_key), "Content-Type": "application/json"}

        with httpx.stream("POST", CHAT_URL, headers=headers, json=payload, timeout=90.0) as response:
            if response.status_code >= 400:
                body = response.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"Fireworks chat HTTP {response.status_code}: {body[:240]}")
            for line in response.iter_lines():
                if not line or not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except json.JSONDecodeError:
                    continue
                usage = chunk.get("usage")
                if isinstance(usage, dict):
                    result.input_tokens = int(usage.get("prompt_tokens", 0) or 0)
                    result.output_tokens = int(usage.get("completion_tokens", 0) or 0)
                    details = usage.get("prompt_tokens_details") or {}
                    if isinstance(details, dict):
                        result.cached_tokens = int(details.get("cached_tokens", 0) or 0)
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta") or {}
                content = delta.get("content")
                if content:
                    result.text += content
                    on_delta(content)
                for tool_delta in delta.get("tool_calls") or []:
                    index = int(tool_delta.get("index", 0))
                    entry = tool_calls.setdefault(
                        index,
                        {"id": tool_delta.get("id") or f"call_{index}", "function": {"name": "", "arguments": ""}},
                    )
                    if tool_delta.get("id"):
                        entry["id"] = tool_delta["id"]
                    function = tool_delta.get("function") or {}
                    if function.get("name"):
                        entry["function"]["name"] = function["name"]
                    if function.get("arguments"):
                        entry["function"]["arguments"] += function["arguments"]
        result.tool_calls = [tool_calls[index] for index in sorted(tool_calls)]
        return result

    @staticmethod
    def _estimate_tokens(text: str) -> int:
        return max(1, len(text) // 4)

    def _estimate_input(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> int:
        return self._estimate_tokens(json.dumps(messages) + json.dumps(tools))