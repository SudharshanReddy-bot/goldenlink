# Build a silent demo reel from real app frames.
#
#   powershell -ExecutionPolicy Bypass -File tools/make_demo_video.ps1
#
# What it does:
#   1. installs ffmpeg-static into %TEMP%\setu-video (once, via npm)
#   2. starts tools/serve.py on port 8765 (unless one is already listening)
#   3. captures 8 real app states with headless Edge via tools/demo-frames.html
#   4. encodes 4 s captioned clips and concatenates them to dist\Setu-demo.mp4
#
# This is a silent reel for B-roll or a storyboard, NOT the narrated 2-minute
# submission video (see PITCH-MATERIAL.md for that script). Every frame is the
# real UI driven through the app's own store/router - nothing is mocked.
#
# Requirements: Windows Edge, Node/npm, Python. The output lives in dist/
# (gitignored), frames stay in dist/demo-frames/.

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
if (-not (Test-Path $edge)) { throw 'Microsoft Edge not found.' }

$nodeHome = "$env:LOCALAPPDATA\GoldenLinkBuild\node"
$npm = if (Test-Path "$nodeHome\npm.cmd") { "$nodeHome\npm.cmd" } else { 'npm.cmd' }

$work = Join-Path $env:TEMP 'setu-video'
New-Item -ItemType Directory -Path $work -Force | Out-Null
$ff = Join-Path $work 'node_modules\ffmpeg-static\ffmpeg.exe'
if (-not (Test-Path $ff)) {
  Write-Host 'installing ffmpeg-static (one time)...'
  $env:npm_config_yes = 'true'
  & $npm install ffmpeg-static --prefix $work --no-audit --no-fund
}
if (-not (Test-Path $ff)) { throw 'ffmpeg-static install failed.' }
Copy-Item 'C:\Windows\Fonts\segoeui.ttf' (Join-Path $work 'font.ttf') -Force

# Serve the app (reuse an existing listener on 8765 if there is one).
$serving = (Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue) -ne $null
$server = $null
if (-not $serving) {
  $server = Start-Process py -ArgumentList 'tools/serve.py', '8765' -WorkingDirectory $root -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 1
}

try {
  $dir = Join-Path $root 'dist\demo-frames'
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  $frames = @('overview', 'crash', 'awaiting', 'triage', 'medical', 'impact', 'lab', 'cinematic3d')
  foreach ($f in $frames) {
    $profile = Join-Path $env:TEMP ("setu-df-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    & $edge --headless=new --disable-gpu --no-first-run --user-data-dir=$profile --window-size=1280,900 `
      --virtual-time-budget=14000 --screenshot="$dir\$f.png" "http://127.0.0.1:8765/tools/demo-frames.html?frame=$f" 2>$null | Out-Null
    Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue
    if (-not (Test-Path "$dir\$f.png")) { throw "frame capture failed: $f" }
    Write-Host "captured $f"
  }

  $captions = @(
    @('overview', 'Setu - crash-to-care coordination'),
    @('crash', 'Crash detected - impact + stop signature, 20 s to cancel'),
    @('awaiting', 'The hospital desk gets the alert, medical card and GPS'),
    @('triage', 'Two-stage triage - bystander signs + crew vitals'),
    @('medical', 'Medical ID - blood group, allergies, QR card'),
    @('impact', 'Every run is logged - sample data stays separate'),
    @('lab', 'Sensor lab - record, threshold, CSV replay'),
    @('cinematic3d', 'Cinematic 3D replay of the response loop')
  )
  $i = 0
  foreach ($c in $captions) {
    $i++
    $vf = "drawbox=x=0:y=820:w=1280:h=80:color=black@0.60:t=fill,drawtext=fontfile=font.ttf:text='$($c[1])':fontcolor=white:fontsize=30:x=(w-text_w)/2:y=848"
    & $ff -y -loop 1 -i "$dir\$($c[0]).png" -t 4 -vf $vf -r 30 -c:v libx264 -preset medium -pix_fmt yuv420p "$work\clip-$i.mp4" 2>$null | Out-Null
    Write-Host "encoded clip $i ($($c[0]))"
  }
  $list = (1..$captions.Count | ForEach-Object { "file 'clip-$_.mp4'" }) -join "`n"
  Set-Content (Join-Path $work 'list.txt') -Value $list
  & $ff -y -f concat -safe 0 -i "$work\list.txt" -c copy (Join-Path $root 'dist\Setu-demo.mp4') 2>$null | Out-Null
  Write-Host "wrote dist\Setu-demo.mp4"
}
finally {
  if ($server) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
}
