from __future__ import annotations

import queue
import re
import tempfile
import threading
import uuid
from pathlib import Path
from typing import Callable

import numpy as np

from ..config import Config
from ..events import log


class Speaker:
    """Sentence-streamed TTS with edge-tts (neural) and Windows SAPI fallback."""

    def __init__(
        self,
        config: Config,
        on_start: Callable[[], None],
        on_done: Callable[[], None],
        on_level: Callable[[float], None],
    ) -> None:
        self.config = config
        self.on_start = on_start
        self.on_done = on_done
        self.on_level = on_level
        self.queue: queue.Queue[tuple[str, str | None]] = queue.Queue()
        self.buffer = ""
        self.active = False
        self.stop_event = threading.Event()
        self._lock = threading.Lock()
        self._thread = threading.Thread(target=self._run, name="speaker", daemon=True)
        self._thread.start()

    def begin(self) -> None:
        self.stop_event.clear()
        with self._lock:
            self.buffer = ""

    def feed(self, delta: str) -> None:
        if not delta:
            return
        with self._lock:
            self.buffer += delta
            while True:
                match = re.search(r"[.!?…](?:[\"'])?(?=\s|$)", self.buffer)
                if not match:
                    break
                end = match.end()
                sentence = self.buffer[:end].strip()
                self.buffer = self.buffer[end:]
                if sentence:
                    self.queue.put(("text", sentence))

    def end(self) -> None:
        with self._lock:
            remainder = self.buffer.strip()
            self.buffer = ""
        if remainder:
            self.queue.put(("text", remainder))
        self.queue.put(("end", None))

    def stop(self) -> None:
        self.stop_event.set()
        with self._lock:
            self.buffer = ""
        try:
            while True:
                self.queue.get_nowait()
        except queue.Empty:
            pass
        self.queue.put(("end", None))
        try:
            import sounddevice as sd

            sd.stop()
        except Exception:
            pass

    def _run(self) -> None:
        while True:
            kind, payload = self.queue.get()
            if kind == "text" and payload:
                if self.stop_event.is_set():
                    continue
                if not self.active:
                    self.active = True
                    try:
                        self.on_start()
                    except Exception:
                        pass
                try:
                    self._speak(payload)
                except Exception as error:
                    log(f"TTS error: {error}")
            elif kind == "end":
                if self.active:
                    self.active = False
                    try:
                        self.on_done()
                    except Exception:
                        pass

    def _speak(self, text: str) -> None:
        engine = str(self.config.get("tts.engine", "edge"))
        if engine == "sapi":
            self._speak_sapi(text)
            return
        try:
            self._speak_edge(text)
        except Exception as error:
            log(f"edge-tts failed, falling back to Windows SAPI: {error}")
            self._speak_sapi(text)

    def _speak_edge(self, text: str) -> None:
        import asyncio

        import edge_tts
        import miniaudio
        import sounddevice as sd

        voice = str(self.config.get("tts.voice", "en-US-AriaNeural"))
        rate = str(self.config.get("tts.rate", "+0%"))
        volume = float(self.config.get("tts.volume", 1.0))
        volume_pct = int(round((volume - 1.0) * 100))
        volume_arg = f"{volume_pct:+d}%"

        directory = Path(tempfile.gettempdir()) / "lebot-tts"
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"speech-{uuid.uuid4().hex[:10]}.mp3"

        async def synthesize() -> None:
            communicate = edge_tts.Communicate(text, voice, rate=rate, volume=volume_arg)
            await communicate.save(str(path))

        asyncio.run(synthesize())
        if self.stop_event.is_set():
            path.unlink(missing_ok=True)
            return

        decoded = miniaudio.decode_file(str(path))
        path.unlink(missing_ok=True)
        channels = max(1, int(decoded.nchannels))
        pcm = np.asarray(decoded.samples, dtype=np.int16)
        if channels > 1:
            pcm = pcm.reshape(-1, channels).mean(axis=1).astype(np.int16)
        audio = pcm.astype(np.float32) / 32768.0
        sample_rate = int(decoded.sample_rate)

        with sd.OutputStream(samplerate=sample_rate, channels=1, dtype="float32") as stream:
            chunk_size = 1024
            for index in range(0, len(audio), chunk_size):
                if self.stop_event.is_set():
                    break
                chunk = audio[index : index + chunk_size]
                stream.write(chunk.reshape(-1, 1))
                rms = float(np.sqrt(np.mean(np.square(chunk)) + 1e-12))
                self.on_level(min(1.0, rms * 5.5))
        self.on_level(0.0)

    def _speak_sapi(self, text: str) -> None:
        try:
            import pyttsx3
        except Exception as error:
            log(f"Windows SAPI unavailable: {error}")
            return
        rate = str(self.config.get("tts.rate", "+0%"))
        try:
            percent = int(rate.replace("%", "").replace("+", ""))
        except ValueError:
            percent = 0
        volume = float(self.config.get("tts.volume", 1.0))
        self.on_level(0.32)
        com_initialized = False
        try:
            import pythoncom

            pythoncom.CoInitialize()
            com_initialized = True
        except Exception:
            pass
        try:
            engine = pyttsx3.init()
            engine.setProperty("rate", int(178 * (1 + percent / 100)))
            engine.setProperty("volume", max(0.0, min(1.0, volume)))
            engine.say(text)
            engine.runAndWait()
            engine.stop()
        except Exception as error:
            log(f"SAPI playback error: {error}")
        finally:
            if com_initialized:
                try:
                    pythoncom.CoUninitialize()
                except Exception:
                    pass
            self.on_level(0.0)