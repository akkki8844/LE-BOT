from __future__ import annotations

import json
import unittest
from unittest import mock

from lebot.ai.brain import Brain
from lebot.config import Config


def _sse(payload: dict) -> str:
    return "data: " + json.dumps(payload)


class _FakeResponse:
    status_code = 200

    def __init__(self, lines: list[str]) -> None:
        self._lines = lines

    def read(self) -> bytes:
        return b""

    def iter_lines(self):
        yield from self._lines


class _FakeContext:
    def __init__(self, lines: list[str]) -> None:
        self._lines = lines

    def __enter__(self) -> _FakeResponse:
        return _FakeResponse(self._lines)

    def __exit__(self, *args) -> bool:
        return False


class BrainTests(unittest.TestCase):
    def test_tool_call_round_trip(self) -> None:
        calls: list[dict] = []

        def fake_stream(method, url, headers=None, json=None, timeout=None):
            calls.append(json)
            if len(calls) == 1:
                return _FakeContext(
                    [
                        _sse(
                            {
                                "choices": [
                                    {
                                        "delta": {
                                            "tool_calls": [
                                                {
                                                    "index": 0,
                                                    "id": "call_1",
                                                    "function": {
                                                        "name": "open_registered_file",
                                                        "arguments": '{"alias": "diagram"}',
                                                    },
                                                }
                                            ]
                                        }
                                    }
                                ]
                            }
                        ),
                        "data: [DONE]",
                    ]
                )
            return _FakeContext(
                [
                    _sse({"choices": [{"delta": {"content": "The diagram alias has no path yet."}}]}),
                    "data: [DONE]",
                ]
            )

        config = Config(
            {
                "fireworksApiKey": "test",
                "primaryModel": "accounts/fireworks/models/glm-5p3-flash",
                "fallbackModel": "accounts/fireworks/models/deepseek-v4p1-flash",
                "fileAliases": [{"id": "1", "alias": "diagram", "path": ""}],
            }
        )
        with mock.patch("lebot.ai.brain.httpx.stream", side_effect=fake_stream):
            result = Brain(config).run("pull up the diagram", lambda _delta: None, lambda _tool: None)

        self.assertEqual(result.tool, "open_registered_file")
        self.assertEqual(result.text, "The diagram alias has no path yet.")
        self.assertEqual([message["role"] for message in calls[1]["messages"]], ["system", "user", "assistant", "tool"])
        self.assertIn("no file path", calls[1]["messages"][-1]["content"])
        self.assertEqual(calls[0]["temperature"], 0.1)
        self.assertEqual(
            calls[0]["tools"][0]["function"]["parameters"]["properties"]["alias"]["enum"],
            ["diagram"],
        )


if __name__ == "__main__":
    unittest.main()