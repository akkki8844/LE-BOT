from __future__ import annotations

import difflib
import json
import os
import re
import threading
import time
from pathlib import Path

import numpy as np

from ..events import log
from .hub import AudioHub

MODEL_NAME = "vosk-model-small-en-us-0.15"
MODEL_URL = f"https://alphacephei.com/vosk/models/{MODEL_NAME}.zip"


def model_root() -> Path:
    """Directory that stores the downloaded wake-word model."""
    user_data = os.environ.get("LEBOT_USER_DATA")
    if user_data:
        return Path(user_data) / "models"
    appdata = os.environ.get("APPDATA")
    if appdata:
        return Path(appdata) / "LE Bot" / "models"
    return Path.home() / ".lebot" / "models"


def download_model(destination: Path | None = None) -> Path | None:
    """Fetch + unpack the small offline Vosk model. Returns the model directory."""
    import urllib.request
    import zipfile

    root = destination or model_root()
    root.mkdir(parents=True, exist_ok=True)
    model_dir = root / MODEL_NAME
    if model_dir.is_dir():
        return model_dir

    archive = root / f"{MODEL_NAME}.zip.part"
    final_archive = root / f"{MODEL_NAME}.zip"
    log(f"downloading wake-word model from {MODEL_URL}")
    with urllib.request.urlopen(MODEL_URL, timeout=60) as response, final_archive.open("wb") as output:
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            output.write(chunk)
    archive.unlink(missing_ok=True)
    with zipfile.ZipFile(final_archive) as bundle:
        for member in bundle.infolist():
            name = member.filename
            if name.startswith("/") or ".." in Path(name).parts:
                continue
            bundle.extract(member, root)
    final_archive.unlink(missing_ok=True)
    if not model_dir.is_dir():
        raise RuntimeError(f"model archive did not contain {MODEL_NAME}")
    log(f"wake-word model installed at {model_dir}")
    return model_dir



def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def matches_phrase(text: str, phrase: str) -> bool:
    tokens = _tokens(text)
    if not tokens:
        return False
    target = "".join(_tokens(phrase)) or "lebot"
    compact = "".join(tokens)
    if target in compact:
        return True
    for size in (1, 2, 3):
        for index in range(0, len(tokens) - size + 1):
            gram = "".join(tokens[index : index + size])
            if abs(len(gram) - len(target)) > 2:
                continue
            if difflib.SequenceMatcher(None, gram, target).ratio() >= 0.8:
                return True
    return False


class WakeWordEngine:
    """Offline wake-word spotting with a small Vosk model."""

    def __init__(self) -> None:
        self.model = None
        self.available = False
        self.model_path: str | None = None
        self._attempted = False

    def _candidate_paths(self) -> list[Path]:
        env_model = os.environ.get("LEBOT_VOSK_MODEL")
        user_data = os.environ.get("LEBOT_USER_DATA")
        resources = os.environ.get("LEBOT_RESOURCES")
        here = Path(__file__).resolve().parents[2]
        candidates = []
        if env_model:
            candidates.append(Path(env_model))
        if user_data:
            candidates.append(Path(user_data) / "models" / "vosk-model-small-en-us-0.15")
        if resources:
            candidates.append(Path(resources) / "vosk-model")
        candidates.append(here / "models" / "vosk-model-small-en-us-0.15")
        candidates.append(here / "models" / "vosk-model")
        return candidates

    def reset(self) -> None:
        """Allow a later load() attempt, e.g. after the model finished downloading."""
        self.model = None
        self.available = False
        self.model_path = None
        self._attempted = False

    def load(self) -> bool:
        if self._attempted:
            return self.available
        self._attempted = True
        try:
            from vosk import Model, SetLogLevel
        except Exception as error:
            log(f"vosk unavailable: {error}")
            return False

        for candidate in self._candidate_paths():
            if candidate.is_dir():
                try:
                    SetLogLevel(-1)
                    self.model = Model(str(candidate))
                    self.model_path = str(candidate)
                    self.available = True
                    log(f"wake-word model loaded: {candidate}")
                    return True
                except Exception as error:
                    log(f"failed to load vosk model at {candidate}: {error}")
        log("no local Vosk model found; double-clap will use direct listen mode")
        return False

    def listen(
        self,
        hub: AudioHub,
        seconds: float,
        phrase: str,
        stop_event: threading.Event,
    ) -> bool:
        if not self.available or self.model is None:
            return False
        from vosk import KaldiRecognizer

        recognizer = KaldiRecognizer(self.model, 16000)
        recognizer.SetWords(False)
        detected = threading.Event()

        def on_audio(samples: np.ndarray) -> None:
            try:
                pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16).tobytes()
                if recognizer.AcceptWaveform(pcm):
                    text = json.loads(recognizer.Result()).get("text", "")
                else:
                    text = json.loads(recognizer.PartialResult()).get("partial", "")
                if matches_phrase(text, phrase):
                    detected.set()
            except Exception as error:
                log(f"wake recognizer error: {error}")

        unsubscribe = hub.subscribe(on_audio)
        deadline = time.monotonic() + max(0.5, seconds)
        try:
            while not detected.is_set() and not stop_event.is_set():
                if time.monotonic() >= deadline:
                    break
                detected.wait(0.04)
        finally:
            unsubscribe()
        return detected.is_set()