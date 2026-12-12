"""Build GoldenLink.exe (Windows one-click desktop app).

    py tools/build_desktop.py

Produces dist/GoldenLink.exe. The EXE bundles the single-file web app and
opens it in an Edge app window (or the default browser). Intermediate
PyInstaller files go to the system temp folder, so the project stays clean.
"""
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAUNCHER = ROOT / "tools" / "desktop_launcher.py"
WEBAPP = ROOT / "GoldenLink-single-file.html"
ICON_PNG = ROOT / "icons" / "icon-192.png"


def make_ico(dest: Path) -> Path:
    """Wrap the existing PNG in a minimal ICO container (Vista+ PNG-in-ICO)."""
    png = ICON_PNG.read_bytes()
    header = struct.pack("<HHH", 0, 1, 1)  # reserved, type=icon, one image
    entry = struct.pack("<BBBBHHII", 192, 192, 0, 0, 1, 32, len(png), 22)
    dest.write_bytes(header + entry + png)
    return dest


def main() -> int:
    if not WEBAPP.exists():
        print("missing GoldenLink-single-file.html; run tools/build_single_file.py first")
        return 1
    work = Path(tempfile.mkdtemp(prefix="goldenlink-build-"))
    ico = make_ico(work / "GoldenLink.ico")
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean",
        "--onefile", "--windowed",
        "--name", "GoldenLink",
        "--icon", str(ico),
        "--add-data", f"{WEBAPP};.",
        "--workpath", str(work / "build"),
        "--specpath", str(work),
        "--distpath", str(ROOT / "dist"),
        str(LAUNCHER),
    ]
    print(" ".join(cmd))
    result = subprocess.run(cmd, cwd=ROOT)
    if result.returncode != 0:
        return result.returncode
    exe = ROOT / "dist" / "GoldenLink.exe"
    print(f"\nbuilt {exe} ({exe.stat().st_size / 1_048_576:.1f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
