# Build the animated 20 s system intro and prepend it to the demo reel.
#
#   powershell -ExecutionPolicy Bypass -File tools/make_demo_intro.ps1
#
# Requires the same pieces as tools/make_demo_video.ps1: ffmpeg-static in
# %TEMP%\setu-video, the captured frames in dist\demo-frames and the reel
# (dist\Setu-demo-elevenlabs.mp4, or -Reel to pick another file).
#
# Output: dist\Setu-demo-full.mp4 = 20 s animated intro + the reel.
# The intro is motion graphics over real app frames (slow zoom, step labels,
# fades) - not a screen recording.

param(
  [string]$Reel = 'dist\Setu-demo-elevenlabs.mp4'
)

$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path $env:TEMP 'setu-video'
$ff = Join-Path $work 'node_modules\ffmpeg-static\ffmpeg.exe'
if (-not (Test-Path $ff)) { throw 'run tools/make_demo_video.ps1 once first (ffmpeg-static)' }
Copy-Item 'C:\Windows\Fonts\segoeui.ttf' (Join-Path $work 'font.ttf') -Force
Push-Location $work
try {
  # Scenes: image (or card), duration, label.
  $scenes = @(
    @('card',   '3.5', 'SETU'),
    @('overview', '3.5', 'The handoff is the gap'),
    @('crash',  '3.5', '1 - Detect + 20 s cancel'),
    @('awaiting', '3.5', '2 - Handshake with the trauma desk'),
    @('triage', '3',   '3 - Triage + medical card'),
    @('impact', '3',   '4 - Every run logged')
  )
  $dir = Join-Path $root 'dist\demo-frames'
  $i = 0
  foreach ($s in $scenes) {
    $i++
    $dur = [double]$s[1]
    $label = $s[2]
    $dt = "drawtext=fontfile=font.ttf:text='$label':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=h-90:box=1:boxcolor=black@0.55:boxborderw=16:alpha='if(lt(t\,0.5)\,t/0.5\,1)'"
    $fade = "fade=t=in:st=0:d=0.4,fade=t=out:st=$([math]::Round($dur - 0.4, 2)):d=0.4"
    if ($s[0] -eq 'card') {
      $vf = @(
        "drawtext=fontfile=font.ttf:text='SETU':fontcolor=0xf2c14e:fontsize=140:x=(w-text_w)/2:y=300:alpha='min(1\,t/0.8)'",
        "drawtext=fontfile=font.ttf:text='The bridge from crash to care':fontcolor=white:fontsize=36:x=(w-text_w)/2:y=470:alpha='min(1\,max(0\,(t-0.6)/0.8))'",
        "drawtext=fontfile=font.ttf:text='crash  >  handshake  >  care':fontcolor=0x8da1b3:fontsize=26:x=(w-text_w)/2:y=540:alpha='min(1\,max(0\,(t-1.2)/0.8))'",
        $fade
      ) -join ','
      & $ff -y -f lavfi -i "color=c=0x04070c:s=1280x900:d=${dur}:r=30" -vf $vf -c:v libx264 -preset medium -pix_fmt yuv420p "intro-$i.mp4" 2>$null | Out-Null
    } else {
      # Slow zoom on the real frame (2x scale first so the zoom stays sharp).
      $vf = @(
        "scale=2560:1800",
        "zoompan=z='1+0.0010*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x900:fps=30",
        $dt,
        $fade
      ) -join ','
      & $ff -y -loop 1 -i "$dir\$($s[0]).png" -t $dur -vf $vf -r 30 -c:v libx264 -preset medium -pix_fmt yuv420p "intro-$i.mp4" 2>$null | Out-Null
    }
    if (-not (Test-Path "intro-$i.mp4")) { throw "intro scene $i failed" }
    Write-Host "intro scene $i ($($s[0])) done"
  }

  # Video: intro scenes + reel video stream.
  & $ff -y -i (Join-Path $root $Reel) -c:v copy -an 'reel-video.mp4' 2>$null | Out-Null
  $vlist = ((1..$scenes.Count | ForEach-Object { "file 'intro-$_.mp4'" }) + "file 'reel-video.mp4'") -join "`n"
  [System.IO.File]::WriteAllText((Join-Path $work 'intro-vlist.txt'), $vlist)
  & $ff -y -f concat -safe 0 -i 'intro-vlist.txt' -c copy 'video-full.mp4' 2>$null | Out-Null
  if (-not (Test-Path 'video-full.mp4')) { throw 'video concat failed' }

  # Audio: 20 s of silence in front of the reel audio.
  $introLen = ($scenes | ForEach-Object { [double]$_[1] } | Measure-Object -Sum).Sum
  & $ff -y -i (Join-Path $root $Reel) -vn -ar 44100 -ac 2 'reel-audio.wav' 2>$null | Out-Null
  & $ff -y -f lavfi -i "anullsrc=r=44100:cl=stereo" -t $introLen 'silence.wav' 2>$null | Out-Null
  $alist = "file 'silence.wav'`nfile 'reel-audio.wav'"
  [System.IO.File]::WriteAllText((Join-Path $work 'intro-alist.txt'), $alist)
  & $ff -y -f concat -safe 0 -i 'intro-alist.txt' -c copy 'audio-full.wav' 2>$null | Out-Null
  if (-not (Test-Path 'audio-full.wav')) { throw 'audio concat failed' }

  & $ff -y -i 'video-full.mp4' -i 'audio-full.wav' -c:v copy -c:a aac -b:a 160k -shortest (Join-Path $root 'dist\Setu-demo-full.mp4') 2>$null | Out-Null
  if (-not (Test-Path (Join-Path $root 'dist\Setu-demo-full.mp4'))) { throw 'final mux failed' }
  $f = Get-Item (Join-Path $root 'dist\Setu-demo-full.mp4')
  Write-Host ("wrote dist\Setu-demo-full.mp4 ({0:N0} bytes, intro {1:N1}s)" -f $f.Length, $introLen)
}
finally {
  Pop-Location
}
