"""Windows entry point: starts the server in-process and shows the lab in a WebView2 window.

The installed folder looks like this (see build.py and installer.iss):
    WireLume.exe    this file, frozen by PyInstaller
    app/            web page and examples
    tools/          Yosys and Icarus Verilog (from OSS CAD Suite)

    WireLume.exe                 normal start
    WireLume.exe --server-only   no window, used by the CI smoke test
"""
import os
import socket
import sys
import time
import urllib.request

HERE = os.path.dirname(sys.executable if getattr(sys, "frozen", False) else os.path.abspath(__file__))
if not os.path.isdir(os.path.join(HERE, "app")):  # running from the source tree
    HERE = os.path.dirname(HERE)
os.environ.setdefault("WL_ROOT", os.path.join(HERE, "app"))
os.environ.setdefault("WL_TOOLS", os.path.join(HERE, "tools"))
os.environ.setdefault("WL_DATA", os.path.join(os.path.expanduser("~"), "WireLume"))
PORT = int(os.environ.setdefault("WL_PORT", "7788"))
URL = f"http://127.0.0.1:{PORT}/?app=win"


def already_running():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/info", timeout=1) as r:
            return r.status == 200
    except Exception:
        return False


def port_busy():
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", PORT)) == 0


def log_to_file():
    """A windowed exe has no console, so keep the server's messages in ~/WireLume/server.log."""
    if sys.stdout is None or not sys.stdout.isatty():
        os.makedirs(os.environ["WL_DATA"], exist_ok=True)
        f = open(os.path.join(os.environ["WL_DATA"], "server.log"), "w", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = f


def main():
    log_to_file()
    srv = None
    if not already_running():
        if port_busy():
            fail(f"Port {PORT} is used by another program, so WireLume can't start its local server.")
        import server  # noqa: E402  (needs the environment variables above)
        srv = server.start()

    if "--server-only" in sys.argv:
        while True:
            time.sleep(3600)

    try:
        import webview
        # Open files are saved by the page itself (autosave, and a beacon when the page goes away).
        webview.create_window("WireLume", URL, width=1440, height=900, min_size=(820, 520),
                              background_color="#0a0a0a", text_select=True, zoomable=False)
        webview.start(private_mode=False, storage_path=os.path.join(os.environ["WL_DATA"], ".webview"))
    except Exception as ex:  # no WebView2 runtime: use the browser instead
        print("window failed:", ex, flush=True)
        import webbrowser
        webbrowser.open(URL.replace("?app=win", ""))
        while srv:
            time.sleep(3600)
        return
    if srv:
        time.sleep(0.5)  # let the page's last save requests arrive
        srv.shutdown()


def fail(msg):
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, msg, "WireLume", 0x10)
    except Exception:
        print(msg)
    sys.exit(1)


if __name__ == "__main__":
    main()
