from __future__ import annotations

import threading

import numpy as np

from ..events import log


def _render(notes: list[tuple[float, float]], volume: float) -> tuple[np.ndarray, int]:
    sample_rate = 16000
    chunks = []
    for frequency, duration in notes:
        length = max(1, int(sample_rate * duration))
        t = np.arange(length) / sample_rate
        envelope = np.ones(length)
        fade = min(int(sample_rate * 0.008), length // 2)
        if fade > 0:
            envelope[:fade] = np.linspace(0.0, 1.0, fade)
            envelope[-fade:] = np.linspace(1.0, 0.0, fade)
        chunks.append(np.sin(2 * np.pi * frequency * t) * envelope * volume)
    return np.concatenate(chunks).astype(np.float32), sample_rate


def play_notes(notes: list[tuple[float, float]], volume: float = 0.1) -> None:
    """Play short sine notes (frequency Hz, duration seconds) without blocking."""

    def run() -> None:
        try:
            import sounddevice as sd

            samples, sample_rate = _render(notes, volume)
            sd.play(samples, sample_rate)
        except Exception as error:
            log(f"tone playback failed: {error}")

    threading.Thread(target=run, daemon=True).start()


def armed() -> None:
    play_notes([(660.0, 0.06)])


def listening_blocking() -> None:
    """Play the listen cue and wait until it finishes, so the mic never hears it."""
    try:
        import sounddevice as sd

        samples, sample_rate = _render([(520.0, 0.05), (780.0, 0.07)], 0.1)
        sd.play(samples, sample_rate)
        sd.wait()
    except Exception as error:
        log(f"tone playback failed: {error}")


def done() -> None:
    play_notes([(520.0, 0.05)])