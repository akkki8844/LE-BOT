from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from ..config import Config


def build_tools(aliases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    keys = sorted({str(alias.get("alias", "")).strip() for alias in aliases if alias.get("alias")})
    if not keys:
        return []
    return [
        {
            "type": "function",
            "function": {
                "name": "open_registered_file",
                "description": (
                    "Open a local Windows file that the user has registered under an exact alias. "
                    "Never invent an alias or a file path."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "alias": {
                            "type": "string",
                            "enum": keys,
                            "description": "The exact registered alias of the file to open.",
                        }
                    },
                    "required": ["alias"],
                    "additionalProperties": False,
                },
            },
        }
    ]


def open_path(path: Path) -> None:
    if sys.platform.startswith("win"):
        os.startfile(str(path))  # noqa: S606 - intentional Windows shell open
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def open_registered_file(config: Config, alias: str) -> dict[str, Any]:
    entry = config.find_alias(alias)
    if entry is None:
        return {"opened": False, "message": f"No file alias named '{alias}' is registered."}
    raw_path = str(entry.get("path", "") or "").strip().strip('"')
    if not raw_path:
        return {
            "opened": False,
            "message": f"The alias '{alias}' has no file path assigned yet. Add one in the Command Center.",
        }
    path = Path(os.path.expandvars(raw_path)).expanduser()
    if not path.exists():
        return {"opened": False, "message": f"The file for '{alias}' was not found at {path}."}
    try:
        open_path(path)
        return {"opened": True, "message": f"Opening {alias}.", "path": str(path)}
    except Exception as error:
        return {"opened": False, "message": f"Windows could not open '{alias}': {error}"}