from __future__ import annotations

import httpx

CHAT_URL = "https://api.fireworks.ai/inference/v1/chat/completions"
TRANSCRIPTIONS_URL = "https://audio.fireworks.ai/v1/audio/transcriptions"
MODELS_URL = "https://api.fireworks.ai/inference/v1/models"


def auth_headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {api_key}", "Accept": "application/json"}


def test_connection(api_key: str) -> dict[str, object]:
    if not api_key:
        return {"ok": False, "message": "No API key configured."}
    try:
        response = httpx.get(MODELS_URL, headers=auth_headers(api_key), timeout=20.0)
        if response.status_code == 200:
            payload = response.json()
            count = len(payload.get("data", [])) if isinstance(payload, dict) else 0
            return {"ok": True, "message": f"Authenticated. {count} models visible to this key."}
        return {"ok": False, "message": f"HTTP {response.status_code}: {response.text[:180]}"}
    except Exception as error:
        return {"ok": False, "message": str(error)}