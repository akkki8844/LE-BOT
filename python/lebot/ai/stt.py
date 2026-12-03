from __future__ import annotations

from pathlib import Path

import httpx

from ..events import log
from .fireworks import TRANSCRIPTIONS_URL, auth_headers


def transcribe(api_key: str, audio_path: str) -> str:
    if not api_key:
        raise RuntimeError("FIREWORKS_API_KEY is not configured. Add it in Command Center → Models & API.")
    path = Path(audio_path)
    with path.open("rb") as handle:
        audio_bytes = handle.read()
    try:
        response = httpx.post(
            TRANSCRIPTIONS_URL,
            headers=auth_headers(api_key),
            files={"file": (path.name, audio_bytes, "audio/wav")},
            data={
                "model": "whisper-v3-turbo",
                "response_format": "json",
                "temperature": "0",
            },
            timeout=45.0,
        )
    finally:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass
    if response.status_code >= 400:
        raise RuntimeError(f"Fireworks STT HTTP {response.status_code}: {response.text[:220]}")
    payload = response.json()
    text = str(payload.get("text", "")).strip()
    log(f"STT: {text!r}")
    return text