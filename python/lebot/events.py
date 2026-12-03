"""Thread-safe newline-delimited JSON event emitter for the Electron bridge."""

from __future__ import annotations

import json
import sys
import threading
from typing import Any

_lock = threading.Lock()


def _write(payload: dict[str, Any]) -> None:
    line = json.dumps(payload, ensure_ascii=False)
    with _lock:
        try:
            sys.stdout.write(line + "\n")
            sys.stdout.flush()
        except (BrokenPipeError, ValueError):
            pass


def emit(event: str, data: Any) -> None:
    _write({"event": event, "data": data})


def respond(request_id: int, result: Any) -> None:
    _write({"id": request_id, "result": result})


def respond_error(request_id: int, message: str) -> None:
    _write({"id": request_id, "error": message})


def log(message: str) -> None:
    try:
        sys.stderr.write(f"[lebot] {message}\n")
        sys.stderr.flush()
    except (BrokenPipeError, ValueError):
        pass


def toast(title: str, description: str = "", variant: str = "default") -> None:
    emit(
        "toast",
        {
            "id": f"toast-{threading.get_ident()}-{abs(hash((title, description))) % 10_000_000}",
            "title": title,
            "description": description,
            "variant": variant,
        },
    )