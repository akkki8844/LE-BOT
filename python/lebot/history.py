"""SQLite-backed command history with cost estimation."""

from __future__ import annotations

import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from .events import emit

PRICES = {
    "accounts/fireworks/models/glm-5p3-flash": (0.15, 0.03, 0.50),
    "accounts/fireworks/models/deepseek-v4p1-flash": (0.30, 0.006, 1.20),
}


def estimate_cost(model: str, input_tokens: int, output_tokens: int, cached_tokens: int = 0) -> float:
    input_price, cached_price, output_price = PRICES.get(model, (0.15, 0.03, 0.50))
    billable_input = max(0, input_tokens - cached_tokens)
    return (
        billable_input / 1_000_000 * input_price
        + cached_tokens / 1_000_000 * cached_price
        + output_tokens / 1_000_000 * output_price
    )


class History:
    def __init__(self, db_path: str | None = None) -> None:
        base = db_path or os.environ.get("LEBOT_USER_DATA") or str(Path.home() / ".lebot")
        Path(base).mkdir(parents=True, exist_ok=True)
        self.path = str(Path(base) / "lebot_history.db")
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(self.path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp INTEGER NOT NULL,
                    source TEXT NOT NULL,
                    command TEXT NOT NULL,
                    tool TEXT,
                    response TEXT,
                    latency_ms INTEGER NOT NULL,
                    model TEXT NOT NULL,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    cost_usd REAL NOT NULL DEFAULT 0,
                    success INTEGER NOT NULL DEFAULT 1
                )
                """
            )

    def add(
        self,
        *,
        source: str,
        command: str,
        tool: str | None,
        response: str,
        latency_ms: int,
        model: str,
        input_tokens: int,
        output_tokens: int,
        success: bool = True,
    ) -> dict[str, Any]:
        cost = estimate_cost(model, input_tokens, output_tokens)
        entry = {
            "timestamp": int(time.time() * 1000),
            "source": source,
            "command": command,
            "tool": tool,
            "response": response,
            "latencyMs": int(latency_ms),
            "model": model,
            "inputTokens": int(input_tokens),
            "outputTokens": int(output_tokens),
            "costUsd": cost,
            "success": success,
        }
        with self._lock, self._conn:
            cursor = self._conn.execute(
                """
                INSERT INTO history
                    (timestamp, source, command, tool, response, latency_ms, model,
                     input_tokens, output_tokens, cost_usd, success)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry["timestamp"],
                    source,
                    command,
                    tool,
                    response,
                    int(latency_ms),
                    model,
                    int(input_tokens),
                    int(output_tokens),
                    cost,
                    1 if success else 0,
                ),
            )
            entry["id"] = int(cursor.lastrowid or 0)
        emit("history", entry)
        return entry

    def list(self, query: str = "", limit: int = 250) -> list[dict[str, Any]]:
        sql = "SELECT * FROM history"
        params: list[Any] = []
        if query.strip():
            sql += " WHERE command LIKE ? OR response LIKE ? OR tool LIKE ?"
            like = f"%{query.strip()}%"
            params.extend([like, like, like])
        sql += " ORDER BY timestamp DESC LIMIT ?"
        params.append(limit)
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [
            {
                "id": row["id"],
                "timestamp": row["timestamp"],
                "source": row["source"],
                "command": row["command"],
                "tool": row["tool"],
                "response": row["response"] or "",
                "latencyMs": row["latency_ms"],
                "model": row["model"],
                "inputTokens": row["input_tokens"],
                "outputTokens": row["output_tokens"],
                "costUsd": row["cost_usd"],
                "success": bool(row["success"]),
            }
            for row in rows
        ]

    def clear(self) -> None:
        with self._lock, self._conn:
            self._conn.execute("DELETE FROM history")