#!/usr/bin/env node
/**
 * Builds `release/LE-Bot-Setup-<version>.exe` from `release/win-unpacked`.
 *
 * `npm run dist` (electron-builder's own NSIS target) is the normal Windows path.
 * This script exists so the very same installer can also be produced on a Linux
 * build machine: electron-builder needs Wine there to pre-generate the NSIS
 * uninstaller, this script lets NSIS generate it natively while compiling.
 *
 * Usage:
 *   npm run build && npx electron-builder --win --dir
 *   node scripts/build-windows-installer.mjs
 *
 * Environment overrides:
 *   ELECTRON_BUILDER_NSIS_DIR            NSIS bundle directory (contains makensis)
 *   ELECTRON_BUILDER_NSIS_RESOURCES_DIR  directory with `windows/Plugins` or `plugins`
 *   ELECTRON_BUILDER_7ZIP_PATH           path to a 7za/7z executable
 */

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const productName = pkg.build?.productName ?? 'LE Bot'
const version = pkg.version
const appId = pkg.build?.appId ?? 'com.lebot.desktop'
const exeName = `${productName}.exe`
const appDir = join(root, 'release', 'win-unpacked')
const outFile = join(root, 'release', `LE-Bot-Setup-${version}.exe`)
const workDir = join(root, 'release', '.installer')
const appArchive = join(workDir, 'app-64.7z')
const nsiFile = join(workDir, 'installer.nsi')

const isWindows = process.platform === 'win32'

function fail(message) {
  console.error(`\n  x ${message}\n`)
  process.exit(1)
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) fail(`${command} exited with code ${result.status}`)
}

function findOnPath(names) {
  const probe = isWindows ? 'where' : 'which'
  for (const name of names) {
    const result = spawnSync(probe, [name], { encoding: 'utf8' })
    if (result.status === 0) {
      const first = result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)[0]
      if (first && existsSync(first)) return first
    }
  }
  return null
}

function resolve7za() {
  if (process.env.ELECTRON_BUILDER_7ZIP_PATH && existsSync(process.env.ELECTRON_BUILDER_7ZIP_PATH)) {
    return process.env.ELECTRON_BUILDER_7ZIP_PATH
  }
  const found = findOnPath(['7za', '7z', '7za.exe', '7z.exe'])
  if (found) return found
  fail('Could not find 7za/7z. Install p7zip or set ELECTRON_BUILDER_7ZIP_PATH.')
}

function resolveNsis() {
  const bundle = process.env.ELECTRON_BUILDER_NSIS_DIR
  if (bundle) {
    const candidates = [
      join(bundle, 'linux', 'x64', 'makensis'),
      join(bundle, 'linux', 'makensis'),
      join(bundle, 'bin', 'makensis.exe'),
      join(bundle, 'makensis.exe'),
      join(bundle, 'makensis')
    ]
    const match = candidates.find((candidate) => existsSync(candidate))
    if (match) return match
  }
  const found = findOnPath(['makensis', 'makensis.exe'])
  if (found) return found
  fail('Could not find makensis. Set ELECTRON_BUILDER_NSIS_DIR or install NSIS.')
}

function resolvePlugins(nsisPath) {
  const roots = [
    process.env.ELECTRON_BUILDER_NSIS_RESOURCES_DIR,
    dirname(dirname(dirname(nsisPath))),
    isWindows ? 'C:/Program Files (x86)/NSIS' : null
  ].filter(Boolean)

  for (const base of roots) {
    for (const candidate of [
      join(base, 'windows', 'Plugins', 'x86-unicode'),
      join(base, 'Plugins', 'x86-unicode'),
      join(base, 'x86-unicode'),
      join(base, 'plugins', 'x86-unicode')
    ]) {
      if (existsSync(join(candidate, 'nsis7z.dll'))) return candidate
    }
  }
  fail('Could not locate the NSIS nsis7z plugin (x86-unicode). Set ELECTRON_BUILDER_NSIS_RESOURCES_DIR.')
}

if (!existsSync(join(appDir, exeName))) {
  fail(
    `Missing packaged app: ${appDir}\n` +
      '  Run "npm run build" and then "npx electron-builder --win --dir" first.'
  )
}

// Electron ships a default_app.asar used only by the bare runtime; the packaged
// app has its own app.asar and never needs it.
const defaultAppAsar = join(appDir, 'resources', 'default_app.asar')
if (existsSync(defaultAppAsar)) rmSync(defaultAppAsar, { force: true })

const sevenZip = resolve7za()
const makensis = resolveNsis()
const pluginsDir = resolvePlugins(makensis)
const iconPath = [join(root, 'build', 'icon.ico'), join(root, 'build', 'icon.png')].find((p) => existsSync(p))

mkdirSync(workDir, { recursive: true })
rmSync(outFile, { force: true })
if (process.env.LEBOT_REUSE_APP_ARCHIVE !== '1') rmSync(appArchive, { force: true })

if (process.env.LEBOT_REUSE_APP_ARCHIVE === '1' && existsSync(appArchive)) {
  console.log(`  • reusing ${appArchive}`)
} else if (true) {
console.log(`  • compressing ${productName} (7z)`)
run(sevenZip, [
  'a',
  '-bd',
  '-mx=9',
  '-mtc=off',
  '-mtm=off',
  '-mta=off',
  '-mmt=on',
  '-m0=lzma2',
  appArchive,
  join(appDir, '*')
])
}

const nsi = `; LE Bot installer — generated by scripts/build-windows-installer.mjs
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
SetDatablockOptimize on
CRCCheck on
XPStyle on

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!addplugindir /x86-unicode "${pluginsDir.replace(/\\/g, '/')}"

!define APP_NAME "${productName}"
!define APP_VERSION "${version}"
!define APP_PUBISHER "${pkg.build?.win?.publisherName ?? 'LE Bot'}"
!define APP_ID "${appId}"
!define APP_EXE "${exeName}"
!define UNINST_EXE "Uninstall ${productName}.exe"
!define INSTALL_MARKER ".lebot-install"

Name "\${APP_NAME}"
OutFile "${outFile.replace(/\\/g, '/')}"
InstallDir "$LOCALAPPDATA\\Programs\\\${APP_NAME}"
InstallDirRegKey HKCU "Software\\\${APP_NAME}" "InstallLocation"
RequestExecutionLevel user
BrandingText "\${APP_NAME} \${APP_VERSION}"

VIProductVersion "${version.split('.').concat(['0', '0', '0', '0']).slice(0, 4).join('.')}"
VIAddVersionKey /LANG=1033 "ProductName" "\${APP_NAME}"
VIAddVersionKey /LANG=1033 "ProductVersion" "\${APP_VERSION}"
VIAddVersionKey /LANG=1033 "FileVersion" "\${APP_VERSION}"
VIAddVersionKey /LANG=1033 "FileDescription" "\${APP_NAME} installer"
VIAddVersionKey /LANG=1033 "CompanyName" "\${APP_PUBISHER}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright (c) 2026 \${APP_PUBISHER}"

${iconPath ? `!define MUI_ICON "${iconPath.replace(/\\/g, '/')}"\n!define MUI_UNICON "${iconPath.replace(/\\/g, '/')}"` : ''}
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\\\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch \${APP_NAME}"
!define MUI_FINISHPAGE_NOREBOOTSUPPORT

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "!\${APP_NAME}" SecMain
  SectionIn RO
  SetShellVarContext current
  SetRegView 64

  DetailPrint "Closing any running \${APP_NAME} instance..."
  nsExec::Exec 'taskkill /IM "\${APP_EXE}" /F'
  Pop $0
  Sleep 400

  IfFileExists "$INSTDIR\\\${INSTALL_MARKER}" 0 noCleanup
    DetailPrint "Removing the previous installation..."
    RMDir /r "$INSTDIR"
  noCleanup:

  CreateDirectory "$INSTDIR"
  SetOutPath "$INSTDIR"
  SetCompress off
  File "/oname=app-64.7z" "${appArchive.replace(/\\/g, '/')}"
  SetCompress auto
  DetailPrint "Extracting \${APP_NAME}..."
  Nsis7z::Extract "$INSTDIR\\app-64.7z"
  Delete "$INSTDIR\\app-64.7z"

  FileOpen $0 "$INSTDIR\\\${INSTALL_MARKER}" w
  FileWrite $0 "\${APP_NAME} \${APP_VERSION}"
  FileClose $0

  WriteUninstaller "$INSTDIR\\\${UNINST_EXE}"

  CreateShortCut "$DESKTOP\\\${APP_NAME}.lnk" "$INSTDIR\\\${APP_EXE}" "" "$INSTDIR\\\${APP_EXE}" 0
  CreateDirectory "$SMPROGRAMS\\\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\\\${APP_NAME}\\\${APP_NAME}.lnk" "$INSTDIR\\\${APP_EXE}" "" "$INSTDIR\\\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\\\${APP_NAME}\\Uninstall \${APP_NAME}.lnk" "$INSTDIR\\\${UNINST_EXE}"

  WriteRegStr HKCU "Software\\\${APP_NAME}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\\\${APP_NAME}" "Version" "\${APP_VERSION}"

  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "DisplayName" "\${APP_NAME}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "DisplayVersion" "\${APP_VERSION}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "Publisher" "\${APP_PUBISHER}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "DisplayIcon" "$INSTDIR\\\${APP_EXE}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "UninstallString" '"$INSTDIR\\\${UNINST_EXE}"'
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "QuietUninstallString" '"$INSTDIR\\\${UNINST_EXE}" /S'
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "NoRepair" 1

  \${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64

  nsExec::Exec 'taskkill /IM "\${APP_EXE}" /F'
  Pop $0
  Sleep 400

  Delete "$DESKTOP\\\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\\\${APP_NAME}\\\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\\\${APP_NAME}\\Uninstall \${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\\\${APP_NAME}"

  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\${APP_ID}"
  DeleteRegKey HKCU "Software\\\${APP_NAME}"

  \${GetParameters} $R0
  ClearErrors
  \${GetOptions} $R0 "/purge" $R1
  \${If} \${Errors}
    DetailPrint "Keeping your settings in %APPDATA%\\\${APP_NAME}"
  \${Else}
    RMDir /r "$APPDATA\\\${APP_NAME}"
  \${EndIf}

  RMDir /r "$INSTDIR"
SectionEnd

Function .onInit
  ; nothing to pre-initialise: default install dir is per-user and writable
FunctionEnd
`

writeFileSync(nsiFile, nsi, 'utf8')

console.log(`  • compiling installer (${makensis})`)
run(makensis, [nsiFile], { cwd: workDir })

if (!existsSync(outFile)) fail(`makensis finished but ${outFile} is missing`)

const sizeMb = (statSync(outFile).size / (1024 * 1024)).toFixed(1)
console.log(`\n  • installer ready: ${outFile} (${sizeMb} MB)\n`)
