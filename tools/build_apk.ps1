# Build dist/GoldenLink.apk from the web app.
#
# Toolchain: Node, JDK 17 and Android SDK 34. Either set NODE_HOME / JAVA_HOME /
# ANDROID_HOME yourself, or use the portable install this project was built with
# in %LOCALAPPDATA%\GoldenLinkBuild (Node, JDK 17, Android SDK).
#
#   powershell -ExecutionPolicy Bypass -File tools/build_apk.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$toolchain = Join-Path $env:LOCALAPPDATA 'GoldenLinkBuild'

$node = if ($env:NODE_HOME) { $env:NODE_HOME } else { Join-Path $toolchain 'node' }
$java = if ($env:JAVA_HOME) { $env:JAVA_HOME } else {
  (Get-ChildItem (Join-Path $toolchain 'jdk') -Directory | Select-Object -First 1).FullName
}
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $toolchain 'android-sdk' }

$env:JAVA_HOME = $java
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:PATH = "$node;$java\bin;$sdk\platform-tools;$env:PATH"

# 1. Slim web bundle for the APK (no tests, SQL, desktop apps or zips).
$www = Join-Path $root 'android-app\www'
if (Test-Path $www) { Remove-Item $www -Recurse -Force }
New-Item -ItemType Directory -Path $www | Out-Null
Copy-Item (Join-Path $root 'index.html'), (Join-Path $root 'manifest.webmanifest'), (Join-Path $root 'sw.js') -Destination $www
Copy-Item (Join-Path $root 'assets') -Destination $www -Recurse
Copy-Item (Join-Path $root 'icons') -Destination $www -Recurse

# 2. Dependencies + native sync + Gradle build.
Push-Location (Join-Path $root 'android-app')
try {
  if (-not (Test-Path 'node_modules')) { & npm.cmd install --no-audit --no-fund }
  & npx.cmd cap sync android
  Push-Location android
  try { & .\gradlew.bat assembleDebug --no-daemon --console=plain }
  finally { Pop-Location }
} finally { Pop-Location }

# 3. Publish the APK.
$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $out -Force | Out-Null
Copy-Item (Join-Path $root 'android-app\android\app\build\outputs\apk\debug\app-debug.apk') (Join-Path $out 'GoldenLink.apk') -Force
Write-Host "built $out\GoldenLink.apk"
