from __future__ import annotations

import threading
import time
from typing import Callable

import numpy as np

from ..config import Config
from ..events import emit, log

Subscriber = Callable[[np.ndarray], None]


class AudioHub:
    """Single shared 16 kHz microphone stream with fan-out subscribers.

    The clap detector, wake-word recognizer, VAD recorder, and calibration
    session all subscribe here, so Windows never has to open the mic twice.
    """

    def __init__(self, config: Config, is_active: Callable[[], bool]) -> None:
        self.config = config
        self.is_active = is_active
        self.sample_rate = 16000
        self.block_size = 512
        self._actual_rate = 16000
        self._stream = None
        self._thread: threading.Thread | None = None
        self._running = False
        self._muted = False
        self._subscribers: list[Subscriber] = []
        self._lock = threading.RLock()
        self._level_tick = 0
        self._error_reported = False

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._run, name="audio-hub", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._running = False
        try:
            if self._stream is not None:
                self._stream.stop()
                self._stream.close()
        except Exception:
            pass
        self._stream = None
        if (
            self._thread is not None
            and self._thread.is_alive()
            and self._thread is not threading.current_thread()
        ):
            self._thread.join(timeout=1.0)
        self._thread = None

    def restart(self) -> None:
        self.stop()
        time.sleep(0.15)
        self.start()

    def set_muted(self, muted: bool) -> None:
        self._muted = muted

    @property
    def muted(self) -> bool:
        return self._muted

    def subscribe(self, callback: Subscriber) -> Callable[[], None]:
        with self._lock:
            self._subscribers.append(callback)

        def unsubscribe() -> None:
            with self._lock:
                if callback in self._subscribers:
                    self._subscribers.remove(callback)

        return unsubscribe

    def _open_stream(self):
        import sounddevice as sd

        device = self.config.get("wake.inputDeviceId")
        device = int(device) if device is not None else None
        try:
            self._actual_rate = 16000
            return sd.InputStream(
                device=device,
                samplerate=16000,
                channels=1,
                dtype="float32",
                blocksize=self.block_size,
                callback=self._callback,
            )
        except Exception as primary_error:
            log(f"16 kHz input unavailable ({primary_error}); using device native rate")
            info = sd.query_devices(device, "input") if device is not None else sd.query_devices(kind="input")
            rate = int(info.get("default_samplerate", 48000) or 48000)
            self._actual_rate = rate
            return sd.InputStream(
                device=device,
                samplerate=rate,
                channels=1,
                dtype="float32",
                blocksize=max(256, int(rate * 0.032)),
                callback=self._callback,
            )

    def _run(self) -> None:
        while self._running:
            try:
                with self._open_stream() as stream:
                    self._stream = stream
                    self._error_reported = False
                    log(f"microphone stream open at {self._actual_rate} Hz")
                    while self._running:
                        time.sleep(0.2)
            except Exception as error:
                self._stream = None
                if not self._error_reported:
                    self._error_reported = True
                    log(f"microphone unavailable: {error}")
                    emit(
                        "toast",
                        {
                            "id": "mic-unavailable",
                            "title": "Microphone unavailable",
                            "description": "Check your input device in Command Center. Typed commands still work.",
                            "variant": "error",
                        },
                    )
                time.sleep(3.0)

    def _resample(self, samples: np.ndarray) -> np.ndarray:
        if self._actual_rate == 16000:
            return samples
        target = max(1, int(len(samples) * 16000 / self._actual_rate))
        old_axis = np.linspace(0.0, 1.0, num=len(samples), endpoint=False)
        new_axis = np.linspace(0.0, 1.0, num=target, endpoint=False)
        return np.interp(new_axis, old_axis, samples).astype(np.float32)

    def _callback(self, indata, frames, time_info, status) -> None:  # noqa: ANN001
        try:
            samples = self._resample(np.asarray(indata[:, 0], dtype=np.float32).copy())
            rms = float(np.sqrt(np.mean(np.square(samples)) + 1e-12))
            if self._muted:
                # TTS owns the glow while the mic is muted; don't interleave zeros.
                self._level_tick += 1
                return

            with self._lock:
                subscribers = list(self._subscribers)
            for callback in subscribers:
                try:
                    callback(samples)
                except Exception as error:
                    log(f"audio subscriber error: {error}")

            self._level_tick += 1
            active = self.is_active()
            if active or self._level_tick % 3 == 0:
                emit("level", {"level": min(1.0, rms * 9.0), "source": "mic"})
        except Exception as error:
            log(f"audio callback error: {error}")