from __future__ import annotations

import asyncio
import platform
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import numpy as np

from .audio import tones
from .audio.clap import ClapDetector
from .audio.devices import list_input_devices
from .audio.hub import AudioHub
from .audio.recorder import VadRecorder
from .audio.wakeword import WakeWordEngine
from .ai.brain import Brain
from .ai.fireworks import test_connection
from .ai.stt import transcribe
from .ai.tools import open_registered_file
from .ai.tts import Speaker
from .config import Config
from .events import emit, log, toast
from .history import History

STOP_PHRASES = {
    "stop",
    "stop it",
    "stop listening",
    "never mind",
    "nevermind",
    "cancel",
    "cancel that",
    "go to sleep",
    "that's all",
    "thats all",
}


class Agent:
    def __init__(self) -> None:
        self.config = Config()
        self.history = History()
        self.state = "IDLE"
        self.session = 0
        self.lock = threading.RLock()
        self.cancel_event = threading.Event()
        self.calibrating = False
        self.calibration_stop = threading.Event()
        self.executor = ThreadPoolExecutor(max_workers=6, thread_name_prefix="lebot")
        self._started = False
        self._vosk_notice_shown = False
        self._model_download_attempted = False

        self.hub = AudioHub(self.config, is_active=lambda: self.state != "IDLE")
        self.clap = ClapDetector(self.config, self._on_double_clap)
        self.hub.subscribe(self.clap.feed)
        self.wake = WakeWordEngine()
        self.recorder = VadRecorder()
        self.speaker = Speaker(
            self.config,
            on_start=self._on_speak_start,
            on_done=self._on_speak_done,
            on_level=self._on_tts_level,
        )

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        if self._started:
            return
        self._started = True
        self.hub.start()
        self.executor.submit(self._load_wake_model)

    def _load_wake_model(self) -> None:
        available = self.wake.load()
        emit("backend", self.backend_info())
        if available:
            return
        if not self._vosk_notice_shown:
            self._vosk_notice_shown = True
            toast(
                "Fetching the offline wake-word model",
                "About 40 MB, once. Double-clap keeps working in the meantime.",
                "default",
            )
        self.executor.submit(self._fetch_wake_model)

    def _fetch_wake_model(self) -> None:
        if self._model_download_attempted:
            return
        self._model_download_attempted = True
        try:
            from .audio.wakeword import download_model

            download_model()
        except Exception as error:
            log(f"wake-word model download failed: {error}")
            toast(
                "Wake word model unavailable",
                "Double-clap still starts listening. Connect to the internet and reopen LE Bot to retry.",
                "warning",
            )
            return
        self.wake.reset()
        if self.wake.load():
            emit("backend", self.backend_info())
            toast("Wake word ready", "Double-clap, then say “LE Bot”.", "success")

    def apply_config(self, data: dict[str, Any]) -> None:
        previous_device = self.config.get("wake.inputDeviceId")
        self.config.replace(data)
        self.clap.enabled = bool(self.config.get("wake.clapEnabled", True))
        if previous_device != self.config.get("wake.inputDeviceId"):
            self.hub.restart()

    def shutdown(self) -> None:
        self.cancel()
        self.hub.stop()
        self.executor.shutdown(wait=False, cancel_futures=True)

    # ------------------------------------------------------------------ state
    def set_state(self, state: str, detail: str = "") -> None:
        if self.state == state and not detail:
            return
        self.state = state
        emit("state", {"state": state, "detail": detail})

    def _on_speak_start(self) -> None:
        self.hub.set_muted(True)
        self.set_state("SPEAKING")

    def _on_speak_done(self) -> None:
        self.hub.set_muted(False)
        self._on_tts_level(0.0)
        if self.state == "SPEAKING":
            self.set_state("IDLE")

    def _on_tts_level(self, level: float) -> None:
        emit("level", {"level": max(0.0, min(1.0, level)), "source": "tts"})

    # ------------------------------------------------------------------ wake
    def _on_double_clap(self) -> None:
        if self.calibrating or self.state != "IDLE":
            return
        if not bool(self.config.get("wake.clapEnabled", True)):
            return
        self.trigger_wake("clap")

    def trigger_wake(self, source: str = "clap") -> bool:
        with self.lock:
            if self.state != "IDLE":
                return False
            self.session += 1
            session = self.session
            self.cancel_event = threading.Event()
            cancel_event = self.cancel_event
        direct = bool(self.config.get("wake.directMode", False)) or not self.wake.available
        if direct:
            self.executor.submit(self._listen_flow, session, source)
        else:
            self.executor.submit(self._wake_window_flow, session, source, cancel_event)
        return True

    def _wake_window_flow(self, session: int, source: str, cancel_event: threading.Event) -> None:
        self.set_state("ARMED", f"Say “{self.config.get('wake.phrase', 'LE Bot')}”")
        tones.armed()
        time.sleep(0.12)
        window = float(self.config.get("wake.windowSeconds", 3.0))
        phrase = str(self.config.get("wake.phrase", "LE Bot"))
        detected = self.wake.listen(self.hub, window, phrase, cancel_event)
        if session != self.session:
            return
        if detected:
            self._listen_flow(session, source)
        else:
            self.set_state("IDLE")

    def start_listening(self, source: str = "hotkey") -> bool:
        with self.lock:
            if self.state == "THINKING":
                return False
            if self.state in ("LISTENING", "ARMED"):
                self.cancel()
            elif self.state == "SPEAKING":
                self.speaker.stop()
            self.session += 1
            session = self.session
            self.cancel_event = threading.Event()
        self.executor.submit(self._listen_flow, session, source)
        return True

    def _listen_flow(self, session: int, source: str) -> None:
        if session != self.session:
            return
        self.set_state("LISTENING")
        emit("overlay.expand", {"source": source})
        # The expanded notch is the visual cue to speak; an audio cue here
        # would either be captured by the VAD or mask the start of a command.
        recorder = VadRecorder()
        self.recorder = recorder
        path = recorder.record(self.hub)
        if session != self.session or self.cancel_event.is_set():
            return
        if not path:
            self.set_state("IDLE")
            emit("overlay.collapse", {})
            return

        self.set_state("THINKING")
        try:
            text = transcribe(self.config.api_key, path)
        except Exception as error:
            log(f"transcription failed: {error}")
            if session == self.session:
                toast("Speech recognition failed", str(error), "error")
                self.set_state("IDLE")
                emit("overlay.collapse", {})
            return
        if session != self.session or self.cancel_event.is_set():
            return

        normalized = re.sub(r"[^a-z ]", "", text.lower()).strip()
        if not normalized:
            toast("Didn't catch that", "Try again a little closer to the microphone.", "default")
            self.set_state("IDLE")
            emit("overlay.collapse", {})
            return
        if normalized in STOP_PHRASES:
            self.set_state("IDLE")
            emit("overlay.collapse", {})
            return
        self.process_command(text, source="voice", session=session)

    # ------------------------------------------------------------------ commands
    def submit_typed(self, text: str) -> dict[str, Any]:
        text = text.strip()
        if not text:
            return {"accepted": False}
        normalized = re.sub(r"[^a-z ]", "", text.lower()).strip()
        if normalized in STOP_PHRASES:
            self.cancel()
            return {"accepted": True}
        with self.lock:
            if self.state == "THINKING":
                return {"accepted": False}
            if self.state in ("LISTENING", "ARMED"):
                self.cancel()
            elif self.state == "SPEAKING":
                self.speaker.stop()
            self.session += 1
            session = self.session
            self.cancel_event = threading.Event()
        self.executor.submit(self.process_command, text, "typed", session)
        return {"accepted": True}

    def process_command(self, text: str, source: str = "typed", session: int | None = None) -> None:
        if session is not None and session != self.session:
            return
        started = time.monotonic()
        self.set_state("THINKING")
        emit("overlay.expand", {"source": source})
        emit("subtitle", {"text": "", "final": False})
        self.speaker.begin()

        accumulated = ""
        tool_used: str | None = None

        def on_delta(delta: str) -> None:
            nonlocal accumulated
            if session is not None and session != self.session:
                return
            accumulated += delta
            self.speaker.feed(delta)
            emit("subtitle", {"text": accumulated, "delta": delta, "final": False})

        def on_tool(name: str) -> None:
            nonlocal tool_used
            tool_used = name
            toast("Opening registered file", name, "default")

        brain = Brain(self.config)
        try:
            result = brain.run(text, on_delta, on_tool)
            latency = int((time.monotonic() - started) * 1000)
            if session is not None and session != self.session:
                self.speaker.stop()
                return
            if result.text:
                emit("subtitle", {"text": result.text, "final": True})
                self.speaker.end()
            else:
                self.speaker.stop()
                self.set_state("IDLE")
                emit("overlay.collapse", {})
            self.history.add(
                source=source,
                command=text,
                tool=tool_used,
                response=result.text,
                latency_ms=latency,
                model=result.model,
                input_tokens=result.input_tokens,
                output_tokens=result.output_tokens,
                success=True,
            )
        except Exception as error:
            latency = int((time.monotonic() - started) * 1000)
            log(f"command failed: {error}")
            if session is not None and session != self.session:
                self.speaker.stop()
                return
            self.speaker.stop()
            toast("LE Bot hit an error", str(error), "error")
            emit("subtitle", {"text": "", "final": True})
            self.set_state("IDLE")
            emit("overlay.collapse", {})
            self.history.add(
                source=source,
                command=text,
                tool=tool_used,
                response=str(error),
                latency_ms=latency,
                model=str(self.config.get("primaryModel", "unknown")),
                input_tokens=0,
                output_tokens=0,
                success=False,
            )

    def cancel(self) -> None:
        self.session += 1
        self.cancel_event.set()
        self.recorder.stop()
        self.speaker.stop()
        self.hub.set_muted(False)
        self.set_state("IDLE")
        emit("overlay.collapse", {})

    # ------------------------------------------------------------------ calibration
    def calibrate(self, seconds: float = 10.0) -> dict[str, Any]:
        if self.state != "IDLE":
            raise RuntimeError("LE Bot is busy. Run calibration while it is idle.")
        seconds = max(2.0, min(30.0, seconds))
        self.calibration_stop.clear()
        self.calibrating = True
        self.clap.enabled = False
        rms_samples: list[float] = []
        clap_count = 0

        def on_clap(_onset: float) -> None:
            nonlocal clap_count
            clap_count += 1

        detector = ClapDetector(self.config, lambda: None, on_clap=on_clap)
        detector.enabled = True

        def on_audio(samples: np.ndarray) -> None:
            rms = float(np.sqrt(np.mean(np.square(samples)) + 1e-12))
            rms_samples.append(rms)
            detector.feed(samples)

        unsubscribe = self.hub.subscribe(on_audio)
        started = time.monotonic()
        try:
            while not self.calibration_stop.is_set():
                elapsed = time.monotonic() - started
                if elapsed >= seconds:
                    break
                emit(
                    "calibration",
                    {
                        "progress": min(1.0, elapsed / seconds),
                        "samples": rms_samples[-80:],
                        "done": False,
                    },
                )
                time.sleep(0.1)
        finally:
            unsubscribe()
            self.calibrating = False
            self.clap.enabled = bool(self.config.get("wake.clapEnabled", True))

        if rms_samples:
            noise_floor = float(np.percentile(rms_samples, 55))
            peak = float(np.percentile(rms_samples, 99))
        else:
            noise_floor, peak = 0.004, 0.0
        target = max(noise_floor * 4.0, peak * 0.22, 0.02)
        sensitivity = 1.0 - (target - 0.018) / 0.09
        sensitivity = max(0.1, min(0.95, sensitivity))
        result = {
            "noiseFloor": noise_floor,
            "suggestedSensitivity": round(sensitivity, 2),
            "peakRms": peak,
            "clapsDetected": clap_count,
            "samples": rms_samples[-120:],
            "progress": 1.0,
            "done": True,
        }
        emit("calibration", result)
        return result

    # ------------------------------------------------------------------ rpc helpers
    def backend_info(self) -> dict[str, Any]:
        return {
            "connected": True,
            "pythonVersion": platform.python_version(),
            "platform": platform.platform(),
            "voskAvailable": self.wake.available,
            "voskModelPath": self.wake.model_path,
        }

    def list_voices(self) -> list[dict[str, str]]:
        try:
            import edge_tts

            voices = asyncio.run(edge_tts.list_voices())
            return [
                {
                    "name": str(voice.get("ShortName", "")).replace("Neural", "").split("-")[-1],
                    "shortName": str(voice.get("ShortName", "")),
                    "gender": str(voice.get("Gender", "")),
                    "locale": str(voice.get("Locale", "")),
                }
                for voice in voices
                if str(voice.get("Locale", "")).startswith("en-")
            ]
        except Exception as error:
            log(f"voice list failed: {error}")
            return []

    def open_alias(self, alias: str) -> dict[str, Any]:
        return open_registered_file(self.config, alias)

    def test_key(self) -> dict[str, Any]:
        return test_connection(self.config.api_key)

    def dispatch(self, method: str, params: dict[str, Any]) -> Any:
        if method == "backend.info":
            return self.backend_info()
        if method == "audio.devices":
            return list_input_devices()
        if method == "audio.calibrate.start":
            return self.calibrate(float(params.get("seconds", 10)))
        if method == "audio.calibrate.stop":
            self.calibration_stop.set()
            return {"stopped": True}
        if method == "wake.test":
            return {"started": self.trigger_wake("test")}
        if method == "listening.start":
            return {"started": self.start_listening(str(params.get("source", "hotkey")))}
        if method == "listening.cancel":
            self.cancel()
            return {"cancelled": True}
        if method == "command.text":
            return self.submit_typed(str(params.get("text", "")))
        if method == "tts.stop":
            self.speaker.stop()
            return {"stopped": True}
        if method == "history.list":
            return self.history.list(str(params.get("query", "")))
        if method == "history.clear":
            self.history.clear()
            return {"cleared": True}
        if method == "files.open":
            return self.open_alias(str(params.get("alias", "")))
        if method == "models.voices":
            return self.list_voices()
        if method == "models.test":
            return self.test_key()
        raise ValueError(f"Unknown method: {method}")