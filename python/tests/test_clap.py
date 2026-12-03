from __future__ import annotations

import unittest
from unittest import mock

import numpy as np

from lebot.audio.clap import ClapDetector
from lebot.config import Config


def clap_block(rng: np.random.Generator, amplitude: float = 0.55) -> np.ndarray:
    t = np.arange(512) / 16000
    noise = rng.standard_normal(512)
    envelope = np.exp(-t / 0.006)
    return (noise * envelope * amplitude).astype(np.float32)


def silence() -> np.ndarray:
    return np.zeros(512, dtype=np.float32)


class ClapDetectorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.config = Config(
            {
                "wake": {
                    "sensitivity": 0.55,
                    "minClapGapMs": 150,
                    "maxClapGapMs": 600,
                }
            }
        )
        self.doubles = 0
        self.claps = 0
        self.detector = ClapDetector(self.config, self._double, self._clap)
        self.rng = np.random.default_rng(4)

    def _double(self) -> None:
        self.doubles += 1

    def _clap(self, _onset: float) -> None:
        self.claps += 1

    def _run_blocks(self, blocks: list[np.ndarray]) -> None:
        clock = [1000.0]
        with mock.patch("lebot.audio.clap.time.monotonic", side_effect=lambda: clock[0]):
            for block in blocks:
                self.detector.feed(block)
                clock[0] += 0.032

    def test_double_clap_triggers(self) -> None:
        blocks = [clap_block(self.rng)] + [silence()] * 7 + [clap_block(self.rng)] + [silence()] * 3
        self._run_blocks(blocks)
        self.assertGreaterEqual(self.claps, 2)
        self.assertEqual(self.doubles, 1)

    def test_single_clap_does_not_trigger(self) -> None:
        self._run_blocks([clap_block(self.rng)] + [silence()] * 20)
        self.assertEqual(self.doubles, 0)

    def test_speech_like_tone_is_rejected(self) -> None:
        t = np.arange(512) / 16000
        tone = (0.35 * np.sin(2 * np.pi * 190 * t)).astype(np.float32)
        self._run_blocks([tone] * 30)
        self.assertEqual(self.doubles, 0)
        self.assertEqual(self.claps, 0)


if __name__ == "__main__":
    unittest.main()