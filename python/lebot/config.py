"""Runtime configuration synced from the Electron Command Center."""

from __future__ import annotations

import threading
from typing import Any


class Config:
    def __init__(self, data: dict[str, Any] | None = None) -> None:
        self._lock = threading.RLock()
        self._data: dict[str, Any] = data or {}

    def replace(self, data: dict[str, Any]) -> None:
        with self._lock:
            self._data = data or {}

    def get(self, path: str, default: Any = None) -> Any:
        with self._lock:
            node: Any = self._data
            for part in path.split("."):
                if not isinstance(node, dict) or part not in node:
                    return default
                node = node[part]
            return node

    @property
    def data(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._data)

    @property
    def api_key(self) -> str:
        return str(self.get("fireworksApiKey", "") or "").strip()

    @property
    def aliases(self) -> list[dict[str, Any]]:
        aliases = self.get("fileAliases", []) or []
        return [alias for alias in aliases if isinstance(alias, dict) and alias.get("alias")]

    def find_alias(self, name: str) -> dict[str, Any] | None:
        needle = name.strip().lower()
        for alias in self.aliases:
            if str(alias.get("alias", "")).strip().lower() == needle:
                return alias
        return None