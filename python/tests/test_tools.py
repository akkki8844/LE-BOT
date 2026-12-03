from __future__ import annotations

import unittest

from lebot.ai.tools import build_tools, open_registered_file
from lebot.config import Config


class ToolTests(unittest.TestCase):
    def test_enum_contains_registered_aliases(self) -> None:
        config = Config(
            {
                "fileAliases": [
                    {"id": "1", "alias": "diagram", "path": ""},
                    {"id": "2", "alias": "resume", "path": ""},
                ]
            }
        )
        tools = build_tools(config.aliases)
        self.assertEqual(len(tools), 1)
        enum = tools[0]["function"]["parameters"]["properties"]["alias"]["enum"]
        self.assertEqual(enum, ["diagram", "resume"])

    def test_no_aliases_means_no_tools(self) -> None:
        self.assertEqual(build_tools([]), [])

    def test_empty_path_is_reported_clearly(self) -> None:
        config = Config({"fileAliases": [{"id": "1", "alias": "diagram", "path": ""}]})
        result = open_registered_file(config, "diagram")
        self.assertFalse(result["opened"])
        self.assertIn("no file path", result["message"])

    def test_unknown_alias_is_rejected(self) -> None:
        config = Config({"fileAliases": []})
        result = open_registered_file(config, "diagram")
        self.assertFalse(result["opened"])
        self.assertIn("No file alias", result["message"])


if __name__ == "__main__":
    unittest.main()