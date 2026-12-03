# LE Bot

A Siri-like desktop AI assistant for **Windows 10/11**: double-clap + “LE Bot” wake word, a dynamic top notch, a violet screen-edge glow, a Command Center, and Fireworks AI for speech and tool-routing.

- **UI:** Electron · React · TypeScript · Vite · Tailwind CSS · shadcn/ui · Framer Motion
- **Local audio:** `sounddevice` (WASAPI/MME) · `webrtcvad` · Vosk wake word · zero idle API cost
- **AI:** Fireworks `whisper-v3-turbo` STT · `glm-5p3-flash` brain · `deepseek-v4p1-flash` reasoning fallback
- **Voice out:** `edge-tts` neural voices with Windows SAPI offline fallback
- **Control:** deterministic `open_registered_file(alias)` tool — aliases are injected as a strict JSON-schema `enum`, so the model can never invent a path.

---

## Quick start (Windows 10/11)

### 0. Install the ready-made app (no Node, no Python)

Run **`release\LE-Bot-Setup-1.0.0.exe`** (or the copy you downloaded). It is a
per-user installer — no administrator prompt — that unpacks LE Bot into
`%LOCALAPPDATA%\Programs\LE Bot`, creates Desktop and Start-Menu shortcuts, and
registers an uninstaller in *Apps & features*.

Everything LE Bot needs is inside the installer: the Electron runtime, the Python
agent, and a self-contained CPython 3.11 runtime with all audio/AI wheels
(`numpy`, `sounddevice` + PortAudio, `webrtcvad`, `vosk`, `edge-tts`, `miniaudio`,
`pyttsx3` + SAPI). **You do not need to install Python or Node.js.**

The build is unsigned, so SmartScreen shows a warning the first time:
**More info → Run anyway**.

Uninstall from *Apps & features*. Your settings in `%APPDATA%\LE Bot` are kept;
uninstall quietly with `"Uninstall LE Bot.exe" /S` and add `/purge` to delete the
settings too.

### 1. Prerequisites — only for building from source

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 20 LTS or newer | Includes npm |
| Python | **3.11 x64** | Tick **“Add python.exe to PATH”** during install |
| Microphone | any input device | Windows Settings → Privacy → Microphone must allow desktop apps |

### 2. One-click setup (recommended)

Right-click **`setup.ps1`** → **Run with PowerShell**. It installs npm packages,
installs the audio/AI dependencies into your Python user site, downloads the
offline wake-word model, and launches LE Bot.

If PowerShell blocks scripts, run this once instead:

```powershell
powershell -ExecutionPolicy Bypass -File setup.ps1
```

### 3. Manual install

```powershell
cd LE-BOT
npm install

cd python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python scripts\download_models.py   # ~40 MB offline wake-word model
cd ..
```

> If PowerShell blocks the venv activation script, run
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or skip the venv and
> install with `python -m pip install -r requirements.txt`.

### 4. Run

```powershell
npm run dev
```

or double-click **`start.cmd`** after setup. LE Bot automatically uses
`python\.venv\Scripts\python.exe` when it exists.

The violet notch appears at the top of your primary display and LE Bot sits in the
system tray. On first launch the Fireworks key is seeded from
`resources/config.local.json` (git-ignored, shipped inside the installer) or from
`FIREWORKS_API_KEY`; it is written to `%APPDATA%\LE Bot\config.json` and can be
changed in **Command Center → Models & API**.

### 4. Build the Windows installer

```powershell
python scripts\prepare-python-runtime.py   # once: builds python\runtime (CPython + wheels)
npm run dist                              # electron-builder + NSIS, needs Windows or Wine
```

or, on a Linux build machine (no Wine required):

```bash
python3 scripts/prepare-python-runtime.py
npm run build
npx electron-builder --win --dir
node scripts/build-windows-installer.mjs   # compresses win-unpacked + compiles NSIS natively
```

Both routes write `release\LE-Bot-Setup-1.0.0.exe`. It installs the app **plus** the
bundled Python runtime, so the target machine needs nothing pre-installed.

`scripts/prepare-python-runtime.py` downloads the CPython 3.11 embeddable zip and
the Windows wheels, unpacks them into `python/runtime` (git-ignored) and writes the
`python311._pth` that puts the agent on the import path.
`electron/services/python-bridge.ts` prefers `resources\python\runtime\python.exe`
when it exists, then a venv, then a system Python.

---

## How to use it

### Wake

1. **Double-clap** — two sharp claps **150–600 ms** apart. LE Bot arms for 3 seconds.
2. Say **“LE Bot”**. The notch expands, plays a soft chime, and starts listening.
3. Speak your command. `webrtcvad` stops recording automatically when you finish.

No clap needed in a quiet room or a noisy one:

- **`Win + W`** — instantly focuses the notch in `LISTENING` mode.
- Windows 11 sometimes reserves `Win+W` for Widgets. If `globalShortcut.register('Super+W')`
  returns `false`, LE Bot automatically falls back to **`Alt + Space`**, then
  **`Ctrl + Shift + Space`**, and shows a toast telling you which one is active.
- You can set any Electron accelerator in **Command Center → Models & API → Global wake hotkey**.

### Dismiss / interrupt

- **`Esc`** — cancels listening, thinking, or speech and collapses the notch.
- Say **“stop”**, **“never mind”**, or **“cancel”** while it is listening.
- Click the notch input to type a command silently. **Enter** sends, **Esc** closes.

### Open files by voice

1. Open **Command Center → File Shortcuts**.
2. Add an alias (e.g. `diagram`) and browse to a file
   (`C:\Users\you\Pictures\architecture.png`).
3. Say: **“LE Bot, pull up the diagram.”**

Aliases are injected into the `open_registered_file(alias)` tool as a strict `enum`.
The model can only choose a registered key; the Python agent resolves the path with
`pathlib.Path` and opens it via `os.startfile()`. If an alias has no path yet, LE Bot
says so instead of guessing.

### Command Center

Open it from the tray icon or the gear button on the notch.

- **Overview** — live state badge, mic meter, Test Wake, backend health.
- **File Shortcuts** — add/edit/delete aliases, browse for files, test-open.
- **Audio & Triggers** — clap sensitivity, inter-clap timing, mic selector,
  wake phrase/window, direct mode, 10-second clap calibration, glow intensity.
- **Models & API** — masked Fireworks key + connection test, primary/fallback
  models, temperature, TTS engine/voice/rate/volume, hotkey customizer.
- **Command History** — searchable log with tool, model, latency, and estimated cost.

---

## Architecture

```
┌──────────────────────────── Electron ────────────────────────────┐
│ main process                                                     │
│  ├─ overlay window  (transparent, fullscreen, click-through)     │
│  ├─ command center window                                        │
│  ├─ tray + globalShortcut (Win+W → Alt+Space fallback)           │
│  └─ config store (config.json, fs.watch hot reload)              │
│            │ newline-delimited JSON-RPC over stdio               │
└────────────┼─────────────────────────────────────────────────────┘
             ▼
┌──────────────────────── Python agent ────────────────────────────┐
│ AudioHub (one 16 kHz mic stream, fan-out)                        │
│  ├─ ClapDetector ──► WakeWordEngine (Vosk, 3 s) ──► VadRecorder  │
│  │                                              webrtcvad stop   │
│  ▼                                                               │
│ Fireworks whisper-v3-turbo ──► Brain (glm-5p3-flash, temp 0.1)   │
│                                  ├─ static system + tool schemas │
│                                  ├─ deepseek-v4p1-flash fallback │
│                                  └─ open_registered_file(alias)  │
│                                          │                       │
│                                          ▼                       │
│                              os.startfile(pathlib.Path)          │
│                                          │                       │
│                              Speaker (edge-tts / SAPI)           │
└──────────────────────────────────────────────────────────────────┘
```

### Zero idle API cost

Standby uses only local DSP. Fireworks is called **after** a wake event:

1. Clap detection is a local numpy transient detector (spectral flatness, crest
   factor, onset ratio, fast-decay validation, adaptive noise floor).
2. The wake word runs in a local Vosk model for at most 3 seconds.
3. Only then is audio sent to `whisper-v3-turbo`.

### Prompt caching

The system prompt and tool schemas are static and always the first messages, so
Fireworks can cache them automatically. The primary model runs at
`temperature: 0.1`. Requests that look multi-step (comparisons, plans, debugging,
long prompts) route to `deepseek-v4p1-flash`; the fallback also catches primary
model errors.

### Glow and notch

The overlay is a fullscreen transparent window at the `screen-saver` z-level with
`skipTaskbar`. It is click-through by default (`setIgnoreMouseEvents(true,
{ forward: true })`) and only becomes interactive while the cursor is over the
notch. The glow and notch use the calibrated spring
`stiffness: 420, damping: 32, mass: 0.8`, with `layoutId` shared-element morphing.
Mic/TTS RMS drives glow intensity in real time.

---

## Configuration

`%APPDATA%\LE Bot\config.json` (created on first launch). Edits from the Command
Center are written atomically and hot-reloaded by the Python agent; you can also
edit the file directly and it will be picked up.

Useful fields:

```jsonc
{
  "fireworksApiKey": "fw_...",
  "primaryModel": "accounts/fireworks/models/glm-5p3-flash",
  "fallbackModel": "accounts/fireworks/models/deepseek-v4p1-flash",
  "temperature": 0.1,
  "wake": {
    "sensitivity": 0.55,
    "minClapGapMs": 150,
    "maxClapGapMs": 600,
    "windowSeconds": 3.0,
    "inputDeviceId": null
  },
  "hotkey": { "accelerator": "Super+W", "fallbackAccelerator": "Alt+Space" },
  "fileAliases": [{ "id": "diagram", "alias": "diagram", "path": "C:\\..." }]
}
```

Environment overrides: `FIREWORKS_API_KEY`, `LEBOT_PYTHON`, `LEBOT_VOSK_MODEL`,
`LEBOT_USER_DATA`.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| “Backend offline” | The installer ships its own runtime; if you built from source, run `python scripts\prepare-python-runtime.py` (or install Python 3.11 + `pip install -r python\requirements.txt`) and set `LEBOT_PYTHON` to a `python.exe` path if needed. |
| No wake word after clap | The small Vosk model (~40 MB) downloads automatically on first launch; offline, drop it in `%APPDATA%\LE Bot\models` or run `python scripts\download_models.py`. Without the model LE Bot intentionally falls back to direct listening after a double-clap. |
| Claps not detected | Command Center → Audio & Triggers → **Start 10s calibration**, clap naturally 4–6 times, then **Apply**. |
| False triggers from keyboard/speech | Lower sensitivity (e.g. 45%) and keep the mic away from fans. |
| `Win+W` opens Widgets | LE Bot already falls back to `Alt+Space`; customize it in Models & API. |
| Mic meter is flat | Select the correct input device and check Windows microphone privacy settings. |
| No speech output | `edge-tts` needs internet. Switch the engine to **Windows SAPI** for offline use. |
| SmartScreen warning on installer | Expected for an unsigned local build — click **More info → Run anyway**. |

---

## Development

```powershell
npm run dev          # Electron + Vite + Python agent
npm run typecheck    # TypeScript (main + renderer)
npm run build        # production bundle
cd python
$env:PYTHONPATH="."
python -m unittest discover -s tests -v
```

Project layout:

```
electron/            main process, windows, tray, hotkeys, config, IPC, Python bridge
src/overlay/         notch, edge glow, waveform, toasts
src/command-center/  shadcn/ui control panel pages
src/components/ui/   shadcn/ui primitives
python/lebot/        agent, audio pipeline, Fireworks STT/brain/TTS, history
python/tests/        unit tests for clap detection, tool enum, wake phrase
scripts/             input assets, Python-runtime + installer build scripts
resources/           tray/app icons, example config (+ local config.local.json)
```

## Notes

- The Fireworks key is **not** committed to git: it lives in
  `resources/config.local.json` (git-ignored) and `resources/config.example.json`
  holds a placeholder. Rotate it in the Fireworks dashboard if the installer or that
  file is shared.
- This project is designed for a local single-user Windows desktop. No audio or
  command history is uploaded anywhere except the Fireworks API calls described above.