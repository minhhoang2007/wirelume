"""Build the Windows app and its installer. Run on Windows from the repository root:

    pip install pyinstaller pywebview pefile macholib
    python scripts/bundle_tools.py C:/oss-cad-suite tools
    python windows/build.py --installer

Produces dist/WireLume/ (WireLume.exe, app/, tools/) and, with --installer,
dist/WireLume-Setup.exe, which needs Inno Setup 6. The GitHub Actions workflow does all of this.
"""
import argparse
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
OUT = os.path.join(DIST, "WireLume")


def find_iscc():
    for p in (shutil.which("iscc"), r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
              r"C:\Program Files\Inno Setup 6\ISCC.exe"):
        if p and os.path.isfile(p):
            return p
    sys.exit("Inno Setup 6 not found (ISCC.exe). Install it from https://jrsoftware.org/isinfo.php")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--installer", action="store_true", help="also build dist/WireLume-Setup.exe")
    args = ap.parse_args()
    tools = os.path.join(ROOT, "tools")
    if not os.path.isfile(os.path.join(tools, "bin", "yosys.exe")):
        sys.exit("tools/bin/yosys.exe not found. Run scripts/bundle_tools.py first.")

    shutil.rmtree(DIST, ignore_errors=True)
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--windowed",
                    "--name", "WireLume", "--icon", os.path.join(ROOT, "windows", "wirelume.ico"),
                    "--paths", os.path.join(ROOT, "app"), "--hidden-import", "server", "--hidden-import", "vsim",
                    "--distpath", DIST, "--workpath", os.path.join(ROOT, "build", "pyinstaller"),
                    "--specpath", os.path.join(ROOT, "build"),
                    os.path.join(ROOT, "windows", "wirelume_windows.py")], check=True)

    app = os.path.join(OUT, "app")
    for part in ("web", "examples"):
        shutil.copytree(os.path.join(ROOT, "app", part), os.path.join(app, part))
    shutil.copytree(tools, os.path.join(OUT, "tools"))
    shutil.copy2(os.path.join(ROOT, "LICENSE"), OUT)

    if args.installer:
        subprocess.run([find_iscc(), os.path.join(ROOT, "windows", "installer.iss")], check=True)
        print("done:", os.path.join(DIST, "WireLume-Setup.exe"))


if __name__ == "__main__":
    main()
