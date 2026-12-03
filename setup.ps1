# LE Bot — one-time setup for running from source.
# Already installed LE Bot with LE-Bot-Setup-1.0.0.exe? You do not need this file.
# Right-click this file → "Run with PowerShell", or run:  powershell -ExecutionPolicy Bypass -File setup.ps1

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Require-Command($name, $hint) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        Write-Host "Missing $name. $hint" -ForegroundColor Red
        exit 1
    }
}

Write-Host "LE Bot setup" -ForegroundColor Magenta
Write-Host "============" -ForegroundColor Magenta
Require-Command node "Install Node.js 20 LTS from https://nodejs.org"
Require-Command python "Install Python 3.11 x64 from https://python.org and tick 'Add python.exe to PATH'"

Write-Host "\n[1/3] Installing Electron + React dependencies…" -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "\n[2/3] Installing local audio + AI dependencies…" -ForegroundColor Cyan
python -m pip install --upgrade pip
$inVenv = python -c "import sys; print(1 if sys.prefix != sys.base_prefix else 0)"
if ($inVenv -eq "1") {
    python -m pip install -r python\requirements.txt
} else {
    python -m pip install --user -r python\requirements.txt
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "\n[3/3] Downloading the offline wake-word model…" -ForegroundColor Cyan
python python\scripts\download_models.py

Write-Host "\nSetup complete. Launching LE Bot…" -ForegroundColor Green
Write-Host "Tip: double-click start.cmd next time." -ForegroundColor DarkGray
npm run dev