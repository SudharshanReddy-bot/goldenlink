"""GoldenLink desktop launcher.

Packaged into GoldenLink.exe with PyInstaller (see tools/build_desktop.py).

On launch it:
  1. extracts the bundled single-file web app to %LOCALAPPDATA%\\GoldenLink\\
  2. opens it in Microsoft Edge "app mode" (a clean window, no tabs or
     address bar), falling back to the default browser when Edge is absent.

Set GOLDENLINK_TEST=1 to only extract the file and exit (used by the build
check). Nothing is sent anywhere; the app itself is fully local.
"""
import os
import subprocess
import sys
import webbrowser
from pathlib import Path

APP_NAME = "GoldenLink"
HTML_NAME = "GoldenLink.html"


def bundled_html() -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / "GoldenLink-single-file.html"


def target_path() -> Path:
    local = os.environ.get("LOCALAPPDATA")
    base = Path(local) if local else Path.home() / "AppData" / "Local"
    out = base / APP_NAME
    out.mkdir(parents=True, exist_ok=True)
    return out / HTML_NAME


def find_edge() -> Path | None:
    candidates = []
    for env in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
        root = os.environ.get(env)
        if root:
            candidates.append(Path(root) / "Microsoft" / "Edge" / "Application" / "msedge.exe")
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return None


def main() -> int:
    src = bundled_html()
    if not src.is_file():
        return 1
    dst = target_path()
    dst.write_bytes(src.read_bytes())
    url = dst.as_uri()

    if os.environ.get("GOLDENLINK_TEST"):
        return 0

    edge = find_edge()
    if edge:
        profile = dst.parent / "profile"
        subprocess.Popen(
            [str(edge), f"--app={url}", f"--user-data-dir={profile}", "--window-size=1280,860"],
            close_fds=True,
        )
    else:
        webbrowser.open(url)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
