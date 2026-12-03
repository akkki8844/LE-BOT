from __future__ import annotations

import unittest

from lebot.audio.wakeword import matches_phrase


class WakeWordTests(unittest.TestCase):
    def test_exact_and_fuzzy_matches(self) -> None:
        self.assertTrue(matches_phrase("le bot", "LE Bot"))
        self.assertTrue(matches_phrase("hey le bot open the diagram", "LE Bot"))
        self.assertTrue(matches_phrase("lebot", "LE Bot"))
        self.assertTrue(matches_phrase("lee bot", "LE Bot"))

    def test_unrelated_speech_does_not_match(self) -> None:
        self.assertFalse(matches_phrase("the weather is nice today", "LE Bot"))
        self.assertFalse(matches_phrase("", "LE Bot"))


if __name__ == "__main__":
    unittest.main()