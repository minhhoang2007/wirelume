#!/usr/bin/env python3
"""WireLume: a local lab for writing Verilog modules and seeing how they work.

Run: python3 server.py   (then open http://127.0.0.1:7788). Standard library only. Uses the
Yosys and Icarus Verilog shipped in ../tools, or the ones on the PATH.
"""
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import vsim

ROOT = os.environ.get("WL_ROOT") or os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(ROOT, "web")
EXAMPLES = os.path.join(ROOT, "examples")
DATA = os.path.expanduser(os.environ.get("WL_DATA", os.path.join(ROOT, ".data")))
CONFIG_FILE = os.path.join(DATA, "config.json")
DEFAULT_WS = os.path.join(DATA, "code")
PORT = int(os.environ.get("WL_PORT", "7788"))
IS_MAC = platform.system() == "Darwin"
IS_WIN = os.name == "nt"
NOWIN = vsim.NOWIN
read_text, write_text = vsim.read_text, vsim.write_text
os.makedirs(DATA, exist_ok=True)

# --- config ---

DEFAULT_SETTINGS = {"theme": "vercel-dark", "codeFont": "Geist Mono", "uiFont": "system", "fontSize": 14,
                    "autosave": True}
_cfg_lock = threading.Lock()


def load_config():
    try:
        c = json.loads(read_text(CONFIG_FILE))
    except Exception:
        c = {}
    c.setdefault("workspace", DEFAULT_WS)
    c["settings"] = {**DEFAULT_SETTINGS, **c.get("settings", {})}
    return c


def save_config(c):
    with _cfg_lock:
        tmp = CONFIG_FILE + ".tmp"
        write_text(tmp, json.dumps(c, indent=1, ensure_ascii=False))
        os.replace(tmp, CONFIG_FILE)


CONFIG = load_config()


def ws():
    p = os.path.expanduser(CONFIG["workspace"])
    first = not os.path.exists(p)
    os.makedirs(p, exist_ok=True)
    if first and os.path.isdir(EXAMPLES) and os.path.realpath(p) == os.path.realpath(DEFAULT_WS):
        shutil.copytree(EXAMPLES, os.path.join(p, "examples"), dirs_exist_ok=True)
    old, new = os.path.join(p, ".vlab"), os.path.join(p, META_DIR)
    if os.path.isdir(old) and not os.path.exists(new):  # folders made by earlier builds
        try:
            os.rename(old, new)
        except OSError:
            pass
    return p

# --- workspace files ---

TEXT_EXT = {".v", ".sv", ".vh", ".svh", ".txt", ".md", ".mem", ".hex"}
HDL_EXT = {".v", ".sv"}
META_DIR = ".wirelume"


class PathError(Exception):
    pass


def resolve(rel):
    rel = (rel or "").replace("\\", "/").strip("/")
    root = os.path.realpath(ws())
    full = os.path.realpath(os.path.join(root, rel))
    if full != root and not full.startswith(root + os.sep):
        raise PathError("path outside workspace")
    return full


def meta_path(rel):
    return os.path.join(ws(), META_DIR, rel.strip("/") + ".json")


def read_meta(rel):
    try:
        return json.loads(read_text(meta_path(rel)))
    except Exception:
        return {}


def write_meta(rel, meta):
    p = meta_path(rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    write_text(p, json.dumps(meta, ensure_ascii=False, indent=1))


def tree():
    def walk(d, rel):
        items = []
        try:
            names = sorted(os.listdir(d), key=lambda n: (not os.path.isdir(os.path.join(d, n)), n.lower()))
        except OSError:
            return items
        for n in names:
            if n.startswith(".") or n == "node_modules":
                continue
            full = os.path.join(d, n)
            r = f"{rel}/{n}" if rel else n
            if os.path.isdir(full):
                items.append({"name": n, "path": r, "dir": True, "children": walk(full, r)})
            elif os.path.splitext(n)[1].lower() in TEXT_EXT:
                items.append({"name": n, "path": r, "dir": False})
        return items
    return walk(ws(), "")


def unique_path(rel):
    base, ext = os.path.splitext(rel)
    cand, i = rel, 2
    while os.path.exists(resolve(cand)):
        cand = f"{base}-{i}{ext}"
        i += 1
    return cand


def new_module_source(rel):
    name = re.sub(r"\W", "_", os.path.splitext(os.path.basename(rel))[0]) or "top"
    if name[0].isdigit():
        name = "m_" + name
    return (f"module {name} (\n    input  a,\n    input  b,\n    output y\n);\n"
            f"    assign y = a & b;\nendmodule\n")


def create_entry(rel, is_dir, content=None):
    full = resolve(rel)
    if os.path.exists(full):
        raise PathError(f"{rel} already exists")
    if is_dir:
        os.makedirs(full)
    else:
        os.makedirs(os.path.dirname(full), exist_ok=True)
        if content is None:
            content = new_module_source(rel) if os.path.splitext(rel)[1] in HDL_EXT else ""
        write_text(full, content)
    return rel


def move_meta(src, dst):
    a, b = meta_path(src), meta_path(dst)
    if os.path.exists(a):
        os.makedirs(os.path.dirname(b), exist_ok=True)
        os.replace(a, b)
    da, db = a[:-5], b[:-5]
    if os.path.isdir(da):
        os.makedirs(os.path.dirname(db), exist_ok=True)
        os.replace(da, db)


def rename_entry(src, dst):
    a, b = resolve(src), resolve(dst)
    if not os.path.exists(a):
        raise PathError(f"{src} not found")
    if os.path.exists(b):
        raise PathError(f"{dst} already exists")
    os.makedirs(os.path.dirname(b), exist_ok=True)
    os.replace(a, b)
    move_meta(src, dst)


def delete_entry(rel):
    a = resolve(rel)
    if a == os.path.realpath(ws()):
        raise PathError("can't delete the workspace")
    trash = os.path.join(ws(), ".trash", time.strftime("%Y%m%d-%H%M%S"))
    os.makedirs(trash, exist_ok=True)
    shutil.move(a, os.path.join(trash, os.path.basename(a)))
    mp = meta_path(rel)
    if os.path.exists(mp):
        os.remove(mp)


def _sh(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", **NOWIN)


def choose_folder():
    if IS_MAC:
        r = _sh(["osascript", "-e", 'POSIX path of (choose folder with prompt "Choose a folder for your Verilog files")'])
        p = r.stdout.strip()
        return p.rstrip("/") if r.returncode == 0 and p else None
    if IS_WIN:
        ps = ("Add-Type -AssemblyName System.Windows.Forms;"
              "$d = New-Object System.Windows.Forms.FolderBrowserDialog;"
              "$d.Description = 'Choose a folder for your Verilog files';"
              "if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }")
        r = _sh(["powershell", "-NoProfile", "-STA", "-Command", ps])
        p = r.stdout.strip()
        return p if r.returncode == 0 and p else None
    return None


def reveal(full):
    if IS_MAC:
        subprocess.Popen(["open", "-R", full] if os.path.isfile(full) else ["open", full])
    elif IS_WIN:
        subprocess.Popen(f'explorer /select,"{full}"' if os.path.isfile(full) else ["explorer", full])
    else:
        return False
    return True


def folder_sources(rel, overrides):
    """All Verilog files next to `rel` (same folder), with unsaved editor contents applied."""
    d = os.path.dirname(resolve(rel))
    root = os.path.realpath(ws())
    files = {}
    for n in sorted(os.listdir(d)):
        if os.path.splitext(n)[1].lower() in HDL_EXT and not n.startswith("."):
            full = os.path.join(d, n)
            r = os.path.relpath(full, root).replace(os.sep, "/")
            files[r] = read_text(full)
    for r, c in (overrides or {}).items():
        if os.path.dirname(r) == os.path.dirname(rel):
            files[r] = c
    return files

# --- HTTP ---

MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/api/info":
                return self._json({"tools": TOOL_VERSIONS, "workspace": ws(), "isMac": IS_MAC,
                                   "platform": "mac" if IS_MAC else "win" if IS_WIN else "linux",
                                   "canReveal": IS_MAC or IS_WIN,
                                   "toolPaths": vsim.TOOLS,
                                   "settings": CONFIG["settings"], "tree": tree(),
                                   "session": CONFIG.get("session", {})})
            if u.path == "/api/tree":
                return self._json({"workspace": ws(), "tree": tree()})
            if u.path == "/api/file":
                rel = q.get("path", "")
                full = resolve(rel)
                if not os.path.isfile(full):
                    return self._json({"error": f"{rel} not found"}, 404)
                content = read_text(full)
                return self._json({"path": rel, "content": content, "meta": read_meta(rel)})
        except PathError as ex:
            return self._json({"error": str(ex)}, 400)
        path = "/index.html" if u.path == "/" else u.path
        full = os.path.normpath(os.path.join(WEB, path.lstrip("/")))
        if not full.startswith(WEB) or not os.path.isfile(full):
            self.send_response(404)
            self.end_headers()
            return
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", MIME.get(os.path.splitext(full)[1], "application/octet-stream"))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        u = urlparse(self.path)
        try:
            b = self._body()
            if u.path == "/api/run":
                files = folder_sources(b["path"], b.get("files"))
                res = vsim.analyze(files, b["path"], b.get("stimulus"))
                return self._json(res)
            if u.path == "/api/save":
                rel = b["path"]
                full = resolve(rel)
                if "content" in b:
                    os.makedirs(os.path.dirname(full), exist_ok=True)
                    write_text(full, b["content"])
                if "meta" in b:
                    write_meta(rel, {**read_meta(rel), **b["meta"]})
                return self._json({"ok": True})
            if u.path == "/api/new":
                rel = b["path"]
                if b.get("unique"):
                    rel = unique_path(rel)
                create_entry(rel, bool(b.get("dir")), b.get("content"))
                return self._json({"path": rel, "tree": tree()})
            if u.path == "/api/rename":
                rename_entry(b["from"], b["to"])
                return self._json({"ok": True, "tree": tree()})
            if u.path == "/api/delete":
                delete_entry(b["path"])
                return self._json({"ok": True, "tree": tree()})
            if u.path == "/api/reveal":
                return self._json({"ok": reveal(resolve(b.get("path", "")))})
            if u.path == "/api/workspace":
                p = choose_folder() if b.get("choose") else os.path.expanduser(b.get("path", ""))
                if not p:
                    return self._json({"cancelled": True})
                if not os.path.isdir(p):
                    return self._json({"error": f"{p} is not a folder"}, 400)
                CONFIG["workspace"] = p
                CONFIG["session"] = {}
                save_config(CONFIG)
                return self._json({"workspace": ws(), "tree": tree()})
            if u.path == "/api/settings":
                CONFIG["settings"] = {**CONFIG["settings"], **b}
                save_config(CONFIG)
                return self._json(CONFIG["settings"])
            if u.path == "/api/session":
                CONFIG["session"] = b
                save_config(CONFIG)
                return self._json({"ok": True})
        except PathError as ex:
            return self._json({"error": str(ex)}, 400)
        except (KeyError, OSError, ValueError) as ex:
            return self._json({"error": str(ex)}, 400)
        self.send_response(404)
        self.end_headers()


TOOL_VERSIONS = {}


def start():
    """Start the server in the background and return it (the Windows app calls this)."""
    TOOL_VERSIONS.update(vsim.tool_versions())
    print("WireLume")
    for k, v in TOOL_VERSIONS.items():
        print(f"  {k:9}:", v or "NOT FOUND")
    if not os.path.exists(CONFIG_FILE):
        save_config(CONFIG)
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print("  workspace:", ws())
    print("  open     :", f"http://127.0.0.1:{PORT}", flush=True)
    return srv


def main():
    srv = start()
    if "--no-open" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(f"http://127.0.0.1:{PORT}")).start()
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        srv.shutdown()


if __name__ == "__main__":
    main()
