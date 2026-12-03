"""Download the small offline Vosk model used for the 3-second wake-word window.

Usage (Windows PowerShell):
    python scripts\download_models.py
"""

from __future__ import annotations

import os
import sys
import urllib.request
import zipfile
from pathlib import Path

MODEL_NAME = "vosk-model-small-en-us-0.15"
MODEL_URL = f"https://alphacephei.com/vosk/models/{MODEL_NAME}.zip"


def target_dir() -> Path:
    user_data = os.environ.get("LEBOT_USER_DATA")
    if user_data:
        return Path(user_data) / "models"
    if sys.platform.startswith("win"):
        appdata = os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "LE Bot" / "models"
    return Path.home() / ".lebot" / "models"


def main() -> None:
    destination = target_dir()
    destination.mkdir(parents=True, exist_ok=True)
    model_path = destination / MODEL_NAME
    if model_path.is_dir():
        print(f"Model already installed: {model_path}")
        return

    zip_path = destination / f"{MODEL_NAME}.zip"
    print(f"Downloading {MODEL_URL}")
    with urllib.request.urlopen(MODEL_URL) as response, zip_path.open("wb") as output:
        total = int(response.headers.get("Content-Length", 0))
        downloaded = 0
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            output.write(chunk)
            downloaded += len(chunk)
            if total:
                print(f"\r{downloaded / 1_048_576:.1f} / {total / 1_048_576:.1f} MB", end="", flush=True)
    print("\nExtracting…")
    with zipfile.ZipFile(zip_path) as archive:
        archive.extractall(destination)
    zip_path.unlink(missing_ok=True)
    print(f"Installed wake-word model to {model_path}")


if __name__ == "__main__":
    main()