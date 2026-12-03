#!/usr/bin/env python3
"""Assemble the self-contained Windows Python runtime that ships with LE Bot.

The packaged app never asks the user to install Python: ``python/runtime`` holds an
embeddable CPython 3.11 plus every wheel the audio/AI backend needs, and
``electron/services/python-bridge.ts`` launches ``resources/python/runtime/python.exe``.

Usage
-----
    python scripts/prepare-python-runtime.py

Options
-------
    --embed-zip PATH   Use a local CPython embeddable zip instead of downloading it
    --wheelhouse PATH  Reuse a directory of already-downloaded wheels
    --keep-wheels PATH Keep the downloaded wheels in this directory

Requires Python 3.9+ and pip on the build machine (only for the wheel download step).
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PYTHON_DIR = ROOT / "python"
RUNTIME_DIR = PYTHON_DIR / "runtime"

PYTHON_VERSION = "3.11.9"
EMBED_URL = f"https://www.python.org/ftp/python/{PYTHON_VERSION}/python-{PYTHON_VERSION}-embed-amd64.zip"

# requirements.txt markers are evaluated for the *build* host, so Windows-only
# dependencies are listed explicitly here for the cross-platform wheel download.
WINDOWS_PACKAGES = [
    "numpy>=1.26,<3.0",
    "sounddevice>=0.4.7",
    "webrtcvad-wheels>=2.0.14",
    "vosk>=0.3.45",
    "edge-tts>=7.0.0",
    "miniaudio>=0.61",
    "httpx>=0.27",
    "pyttsx3>=2.90",
    "pywin32>=306",
]

PTH_LINES = [
    "python311.zip",
    ".",
    "Lib\\site-packages",
    "Lib\\site-packages\\win32",
    "Lib\\site-packages\\win32\\lib",
    "Lib\\site-packages\\Pythonwin",
    "..",
]


def log(message: str) -> None:
    print(f"  • {message}", flush=True)


def download_embed_zip(target: Path) -> Path:
    if target.exists():
        log(f"using cached {target.name}")
        return target
    log(f"downloading {EMBED_URL}")
    target.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(EMBED_URL, timeout=120) as response, target.open("wb") as out:
        shutil.copyfileobj(response, out)
    return target


def download_wheels(destination: Path) -> None:
    destination.mkdir(parents=True, exist_ok=True)
    command = [
        sys.executable,
        "-m",
        "pip",
        "download",
        "--no-cache-dir",
        "--only-binary=:all:",
        "--platform",
        "win_amd64",
        "--platform",
        "any",
        "--python-version",
        "3.11",
        "--implementation",
        "cp",
        "--abi",
        "cp311",
        "--abi",
        "none",
        "-d",
        str(destination),
        *WINDOWS_PACKAGES,
    ]
    log("resolving Windows wheels with pip")
    # srt (a vosk dependency) is source-only on PyPI; fetch it separately below.
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        log("bulk resolve failed, falling back to per-package download")
        for package in WINDOWS_PACKAGES:
            subprocess.run(command[:-len(WINDOWS_PACKAGES)] + [package], capture_output=True, text=True)
    srt = subprocess.run(
        [sys.executable, "-m", "pip", "wheel", "srt", "--no-deps", "-w", str(destination), "--no-cache-dir"],
        capture_output=True,
        text=True,
    )
    if srt.returncode != 0:
        log("warning: could not build the 'srt' wheel; vosk needs it at runtime")
    if not list(destination.glob("*.whl")):
        raise SystemExit("no wheels were downloaded")


def extract_embed(embed_zip: Path) -> None:
    if RUNTIME_DIR.exists():
        shutil.rmtree(RUNTIME_DIR)
    RUNTIME_DIR.mkdir(parents=True)
    with zipfile.ZipFile(embed_zip) as archive:
        archive.extractall(RUNTIME_DIR)
    log(f"extracted embeddable CPython into {RUNTIME_DIR.relative_to(ROOT)}")


def install_wheels(wheelhouse: Path) -> None:
    site = RUNTIME_DIR / "Lib" / "site-packages"
    site.mkdir(parents=True, exist_ok=True)
    for wheel in sorted(wheelhouse.glob("*.whl")):
        with zipfile.ZipFile(wheel) as archive:
            for name in archive.namelist():
                if name.endswith("/"):
                    continue
                relative = name
                if ".data/" in name:
                    _, _, rest = name.partition(".data/")
                    area, _, tail = rest.partition("/")
                    if area not in ("purelib", "platlib"):
                        continue
                    relative = tail
                target = site / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(name) as source, target.open("wb") as output:
                    shutil.copyfileobj(source, output)
    log(f"installed {len(list(wheelhouse.glob('*.whl')))} wheels into site-packages")


def tidy_runtime() -> None:
    site = RUNTIME_DIR / "Lib" / "site-packages"
    for path in list(site.rglob("__pycache__")) + list(site.rglob("*.dist-info")):
        shutil.rmtree(path, ignore_errors=True)
    for path in site.rglob("tests"):
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
    # pywin32 loads these DLLs by name; keeping them next to python.exe makes the
    # Windows loader find them without the (skipped) post-install script.
    system32 = site / "pywin32_system32"
    if system32.is_dir():
        for dll in system32.glob("*.dll"):
            shutil.copyfile(dll, RUNTIME_DIR / dll.name)

    (RUNTIME_DIR / "python311._pth").write_text("\n".join(PTH_LINES) + "\n", encoding="utf-8")
    log("pruned caches and wrote python311._pth")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--embed-zip", type=Path, default=None)
    parser.add_argument("--wheelhouse", type=Path, default=None)
    parser.add_argument("--keep-wheels", type=Path, default=None)
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        embed_zip = args.embed_zip or download_embed_zip(Path(tmp) / f"python-{PYTHON_VERSION}-embed-amd64.zip")
        if not embed_zip.exists():
            raise SystemExit(f"embeddable zip not found: {embed_zip}")

        wheelhouse = args.wheelhouse or Path(tmp) / "wheels"
        if not args.wheelhouse:
            download_wheels(wheelhouse)
        if not list(wheelhouse.glob("*.whl")):
            raise SystemExit(f"no wheels in {wheelhouse}")
        if args.keep_wheels:
            args.keep_wheels.mkdir(parents=True, exist_ok=True)
            for wheel in wheelhouse.glob("*.whl"):
                shutil.copy2(wheel, args.keep_wheels / wheel.name)

        extract_embed(embed_zip)
        install_wheels(wheelhouse)
        tidy_runtime()

    size = sum(p.stat().st_size for p in RUNTIME_DIR.rglob("*") if p.is_file())
    print(f"\n  runtime ready: {RUNTIME_DIR.relative_to(ROOT)} ({size / (1024 * 1024):.0f} MB)")


if __name__ == "__main__":
    main()
