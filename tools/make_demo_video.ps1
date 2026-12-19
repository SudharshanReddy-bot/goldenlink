# Build a silent demo reel from real app frames.
#
#   powershell -ExecutionPolicy Bypass -File tools/make_demo_video.ps1
#
# What it does:
#   1. installs ffmpeg-static into %TEMP%\setu-video (once, via npm)
#   2. starts tools/serve.py on port 8765 (unless one is already listening)
#   3. captures 8 real app states with headless Edge via tools/demo-frames.html
#   4. encodes a title card, 3.5 s captioned shots and a closing card, then
#      concatenates them to dist\Setu-demo.mp4 (about 35 s)
#
# This is a silent reel for B-roll or a storyboard, NOT the narrated 2-minute
# submission video (see PITCH-MATERIAL.md for that script). Every app frame is
# the real UI driven through the app's own store/router - nothing is mocked.
#
# Requirements: Windows Edge, Node/npm, Python. The output lives in dist/
# (gitignored), frames stay in dist/demo-frames/.

$ErrorActionPreference = 'Continue'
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
Push-Location $work
try {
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
      $ok = $false
      foreach ($attempt in 1..3) {
        $profile = Join-Path $env:TEMP ("setu-df-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
        Remove-Item "$dir\$f.png" -Force -ErrorAction SilentlyContinue
        & $edge --headless=new --disable-gpu --no-first-run --user-data-dir=$profile --window-size=1280,900 `
          --virtual-time-budget=14000 --screenshot="$dir\$f.png" "http://127.0.0.1:8765/tools/demo-frames.html?frame=$f" 2>$null | Out-Null
        Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path "$dir\$f.png") { $ok = $true; break }
        Start-Sleep -Seconds 1
      }
      if (-not $ok) { throw "frame capture failed: $f" }
      Write-Host "captured $f"
    }

    # --- title card -------------------------------------------------------
    $vfTitle = @(
      "drawtext=fontfile=font.ttf:text='SETU':fontcolor=0xf2c14e:fontsize=120:x=(w-text_w)/2:y=300",
      "drawtext=fontfile=font.ttf:text='The bridge from crash to care':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=460",
      "drawtext=fontfile=font.ttf:text='IIT Madras Road Safety Hackathon 2027 - Theme 3':fontcolor=0x8da1b3:fontsize=24:x=(w-text_w)/2:y=520",
      'fade=t=in:st=0:d=0.5'
    ) -join ','
    & $ff -y -f lavfi -i 'color=c=0x04070c:s=1280x900:d=3' -vf $vfTitle -r 30 -c:v libx264 -preset medium -pix_fmt yuv420p 'clip-0.mp4' 2>$null | Out-Null
    if (-not (Test-Path 'clip-0.mp4')) { throw 'title card encode failed' }
    Write-Host 'encoded title card'

    # --- shots ------------------------------------------------------------
    # Order follows the demo script: detect -> handshake -> triage/medical -> evidence.
    $shots = @(
      @('overview', 'The gap is coordination - the victim cannot speak, the caller is a stranger'),
      @('crash', 'Impact + stop signature, not one bump. 20 seconds to cancel a false alarm'),
      @('awaiting', 'The nearest trauma-ready hospital gets the card, GPS and people count'),
      @('triage', 'Two-stage triage - what a bystander sees, then what the crew measures'),
      @('medical', 'Blood group and allergies travel with the alert. The QR is an opaque card ID'),
      @('impact', 'Every run is logged, sample data stays separate, the drill CSV exports'),
      @('lab', 'Sensor regression - 6 of 6 synthetic crashes, capped false alarms, CSV replay'),
      @('cinematic3d', 'The whole response loop as a 3D replay - six moves, one bridge')
    )
    $i = 0
    foreach ($s in $shots) {
      $i++
      $vf = "drawbox=x=0:y=820:w=1280:h=80:color=black@0.60:t=fill,drawtext=fontfile=font.ttf:text='$($s[1])':fontcolor=white:fontsize=30:x=(w-text_w)/2:y=848"
      & $ff -y -loop 1 -i "$dir\$($s[0]).png" -t 3.5 -vf $vf -r 30 -c:v libx264 -preset medium -pix_fmt yuv420p "clip-$i.mp4" 2>$null | Out-Null
      Write-Host "encoded shot $i ($($s[0]))"
    }

    # --- closing card -----------------------------------------------------
    $n = $shots.Count + 1
    $vfEnd = @(
      "drawtext=fontfile=font.ttf:text='Simulation only - no link to 112, hospitals or ambulances':fontcolor=white:fontsize=30:x=(w-text_w)/2:y=380",
      "drawtext=fontfile=font.ttf:text='In a real emergency, call 112':fontcolor=0xff5566:fontsize=40:x=(w-text_w)/2:y=440",
      "drawtext=fontfile=font.ttf:text='sudharshanreddy-bot.github.io/goldenlink':fontcolor=0x8da1b3:fontsize=22:x=(w-text_w)/2:y=520",
      'fade=t=out:st=3.5:d=0.5'
    ) -join ','
    & $ff -y -f lavfi -i 'color=c=0x04070c:s=1280x900:d=4' -vf $vfEnd -r 30 -c:v libx264 -preset medium -pix_fmt yuv420p "clip-$n.mp4" 2>$null | Out-Null
    if (-not (Test-Path "clip-$n.mp4")) { throw 'closing card encode failed' }
    Write-Host 'encoded closing card'

    $list = (0..$n | ForEach-Object { "file 'clip-$_.mp4'" }) -join "`n"
    # No BOM: ffmpeg's concat demuxer would treat the first line as invalid.
    [System.IO.File]::WriteAllText((Join-Path $work 'list.txt'), $list)
    & $ff -y -f concat -safe 0 -i 'list.txt' -c copy (Join-Path $root 'dist\Setu-demo.mp4') 2>$null | Out-Null
    Write-Host 'wrote dist\Setu-demo.mp4'
  }
  finally {
    if ($server) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  }
}
finally {
  Pop-Location
}
