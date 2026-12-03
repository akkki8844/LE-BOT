from __future__ import annotations

from typing import Any

from ..events import log


def list_input_devices() -> list[dict[str, Any]]:
    try:
        import sounddevice as sd

        devices = sd.query_devices()
        try:
            default_input = sd.default.device[0]
        except Exception:
            default_input = None
        result: list[dict[str, Any]] = []
        for index, device in enumerate(devices):
            if int(device.get("max_input_channels", 0)) <= 0:
                continue
            result.append(
                {
                    "id": index,
                    "name": str(device.get("name", f"Input {index}")),
                    "channels": int(device.get("max_input_channels", 0)),
                    "sampleRate": float(device.get("default_samplerate", 0.0)),
                    "isDefault": index == default_input,
                }
            )
        return result
    except Exception as error:
        log(f"audio device enumeration failed: {error}")
        return []