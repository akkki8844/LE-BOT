from __future__ import annotations

import time
from collections import deque
from typing import Callable

import numpy as np

from ..config import Config


def _spectral_features(samples: np.ndarray) -> tuple[float, float]:
    if len(samples) < 16:
        return 0.0, 0.0
    windowed = samples * np.hanning(len(samples))
    spectrum = np.abs(np.fft.rfft(windowed)) + 1e-9
    flatness = float(np.exp(np.mean(np.log(spectrum))) / np.mean(spectrum))
    signs = np.signbit(samples)
    zcr = float(np.mean(signs[1:] != signs[:-1]))
    return flatness, zcr


class ClapDetector:
    """Detects two sharp, fast-decay broadband impulses 150–600 ms apart.

    Speech is rejected with spectral flatness + onset/decay shape, keyboards
    with amplitude and crest-factor gating, and fan noise with an adaptive
    noise floor.
    """

    def __init__(
        self,
        config: Config,
        on_double_clap: Callable[[], None],
        on_clap: Callable[[float], None] | None = None,
    ) -> None:
        self.config = config
        self.on_double_clap = on_double_clap
        self.on_clap = on_clap
        self.enabled = True
        self.noise_floor = 0.004
        self.prev_rms = 0.0
        self.pending: dict[str, float] | None = None
        self.last_candidate = 0.0
        self.clap_times: deque[float] = deque(maxlen=2)

    def reset(self) -> None:
        self.pending = None
        self.clap_times.clear()
        self.prev_rms = 0.0

    def _confirm(self, onset: float) -> None:
        if self.on_clap:
            try:
                self.on_clap(onset)
            except Exception:
                pass
        self.clap_times.append(onset)
        if len(self.clap_times) == 2:
            first, second = self.clap_times
            gap_ms = (second - first) * 1000.0
            min_gap = float(self.config.get("wake.minClapGapMs", 150))
            max_gap = float(self.config.get("wake.maxClapGapMs", 600))
            if min_gap <= gap_ms <= max_gap:
                self.clap_times.clear()
                self.on_double_clap()
            elif gap_ms > max_gap:
                self.clap_times.clear()
                self.clap_times.append(second)

    def feed(self, samples: np.ndarray) -> None:
        if not self.enabled or len(samples) == 0:
            return
        now = time.monotonic()
        rms = float(np.sqrt(np.mean(np.square(samples)) + 1e-12))
        peak = float(np.max(np.abs(samples)) + 1e-9)

        if rms < self.noise_floor * 1.8:
            self.noise_floor = 0.985 * self.noise_floor + 0.015 * rms
            self.noise_floor = max(0.0005, min(self.noise_floor, 0.05))

        if self.pending is not None:
            if rms < self.pending["peak"] * 0.55:
                self._confirm(self.pending["onset"])
                self.pending = None
            else:
                self.pending["checks"] += 1
                if self.pending["checks"] > 2:
                    self.pending = None

        sensitivity = float(self.config.get("wake.sensitivity", 0.55))
        sensitivity = min(1.0, max(0.05, sensitivity))
        abs_threshold = 0.018 + (1.0 - sensitivity) * 0.09
        noise_multiplier = 2.2 + (1.0 - sensitivity) * 4.5

        loud = rms > abs_threshold and rms > max(self.noise_floor * noise_multiplier, 0.008)
        if loud and (now - self.last_candidate) > 0.12:
            crest = peak / (rms + 1e-9)
            flatness, zcr = _spectral_features(samples)
            onset_ratio = rms / (self.prev_rms + 1e-6)
            if crest > 2.0 and flatness > 0.16 and zcr > 0.03 and onset_ratio > 2.2:
                self.pending = {"onset": now, "peak": rms, "checks": 0.0}
                self.last_candidate = now

        self.prev_rms = rms