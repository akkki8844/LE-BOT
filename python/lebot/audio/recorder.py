from __future__ import annotations

import tempfile
import threading
import time
import uuid
import wave
from collections import deque
from pathlib import Path

import numpy as np

from ..events import log
from .hub import AudioHub


class VadRecorder:
    """Records a single utterance, auto-stopping on trailing silence."""

    def __init__(self) -> None:
        self.stop_event = threading.Event()

    def stop(self) -> None:
        self.stop_event.set()

    def record(
        self,
        hub: AudioHub,
        max_seconds: float = 15.0,
        silence_ms: int = 1050,
        no_speech_timeout: float = 4.0,
    ) -> str | None:
        self.stop_event.clear()
        try:
            import webrtcvad

            vad = webrtcvad.Vad(2)
        except Exception as error:
            log(f"webrtcvad unavailable, using energy VAD: {error}")
            vad = None

        frame_length = 480  # 30 ms at 16 kHz
        pending = np.zeros(0, dtype=np.float32)
        pre_roll: deque[np.ndarray] = deque(maxlen=10)
        frames: list[np.ndarray] = []
        started = False
        voiced_run = 0
        silence_run = 0
        noise = 0.005
        done = threading.Event()
        lock = threading.Lock()
        started_at = time.monotonic()

        def on_audio(samples: np.ndarray) -> None:
            nonlocal pending, started, voiced_run, silence_run, noise
            with lock:
                pending = np.concatenate((pending, samples))
                while len(pending) >= frame_length:
                    frame = pending[:frame_length]
                    pending = pending[frame_length:]
                    pcm = (np.clip(frame, -1.0, 1.0) * 32767).astype(np.int16)
                    rms = float(np.sqrt(np.mean(np.square(frame)) + 1e-12))
                    if vad is not None:
                        try:
                            is_speech = vad.is_speech(pcm.tobytes(), 16000)
                        except Exception:
                            is_speech = rms > 0.02
                    else:
                        if rms < noise * 1.6:
                            noise = 0.97 * noise + 0.03 * rms
                        is_speech = rms > max(0.012, noise * 2.6)

                    if not started:
                        pre_roll.append(pcm)
                        voiced_run = voiced_run + 1 if is_speech else 0
                        if voiced_run >= 2:
                            started = True
                            frames.extend(pre_roll)
                            pre_roll.clear()
                            silence_run = 0
                    else:
                        frames.append(pcm)
                        silence_run = 0 if is_speech else silence_run + 1
                        if silence_run * 30 >= silence_ms:
                            done.set()
                            return
                if started and len(frames) * 30 / 1000 >= max_seconds:
                    done.set()

        unsubscribe = hub.subscribe(on_audio)
        try:
            while not done.wait(0.05):
                if self.stop_event.is_set():
                    break
                elapsed = time.monotonic() - started_at
                if not started and elapsed > no_speech_timeout:
                    break
                if elapsed > max_seconds + 1.0:
                    break
        finally:
            unsubscribe()

        if not frames or self.stop_event.is_set():
            return None

        audio = np.concatenate(frames)
        if len(audio) < 16000 * 0.25:
            return None

        directory = Path(tempfile.gettempdir()) / "lebot-audio"
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"utterance-{uuid.uuid4().hex[:10]}.wav"
        with wave.open(str(path), "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(16000)
            wav.writeframes(audio.astype(np.int16).tobytes())
        return str(path)