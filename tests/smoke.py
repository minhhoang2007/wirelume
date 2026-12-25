"""End-to-end check of a running WireLume server: every example simulates and draws, errors and
latches are reported, files can be created, renamed and deleted.

    python tests/smoke.py                       # server at http://127.0.0.1:7788
    python tests/smoke.py http://127.0.0.1:7788
    python tests/smoke.py --bundled             # also check the tools come from the app's tools folder

Exits with status 1 if anything fails. CI runs it on Windows, macOS and Linux.
"""
import json
import sys
import time
import urllib.request

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
BUNDLED = "--bundled" in sys.argv
BASE = (ARGS[0] if ARGS else "http://127.0.0.1:7788").rstrip("/")
failures = []


def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), method="POST")
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read())


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=60) as r:
        return json.loads(r.read())


def check(name, cond, detail=""):
    print(("ok    " if cond else "FAIL  ") + name + ("" if cond else f"\n      {str(detail)[-1500:]}"), flush=True)
    if not cond:
        failures.append(name)


def wait_ready():
    for _ in range(180):
        try:
            return get("/api/info")
        except Exception:
            time.sleep(1)
    sys.exit("server did not start")


def files_in(tree):
    for n in tree:
        if n["dir"]:
            yield from files_in(n["children"])
        else:
            yield n["path"]


info = wait_ready()
print("tools:", info.get("tools"), "| platform:", info.get("platform"))
check("Icarus Verilog found", bool(info["tools"].get("iverilog")), info["tools"])
check("Yosys found", bool(info["tools"].get("yosys")), info["tools"])
if BUNDLED:
    paths = info.get("toolPaths", {})
    check("tools come from the app's own tools folder",
          all(p and "tools" in p.replace("\\", "/").split("/") for p in paths.values()), paths)

examples = [p for p in files_in(info["tree"]) if p.startswith("examples/") and p.endswith(".v")]
check("examples are copied into a new folder", len(examples) >= 10, examples)

# Designs to open: every file except the module the testbench example tests (it is opened via its testbench).
for path in examples:
    if path.endswith("10_own_testbench/and_gate.v") or path.endswith("03_adder/full_adder.v"):
        continue
    r = post("/api/run", {"path": path})
    name = path.split("/", 2)[-1]
    if not r.get("ok"):
        check(f"{name}: simulates", False, {k: r.get(k) for k in ("stage", "message", "log", "warnings")})
        continue
    check(f"{name}: simulates", True)
    if r.get("mode") == "tb":
        check(f"{name}: testbench output is shown", "PASS" in (r.get("printed") or ""), r.get("printed"))
        continue
    circ = r.get("circuit") or {}
    check(f"{name}: RTL and gate circuits are drawn", set(circ) >= {"rtl", "gate"},
          {"circuit": list(circ), "warnings": r.get("warnings")})
    check(f"{name}: waveform has signals", len(r.get("wave", {}).get("signals", [])) > 0, r.get("wave"))
    gate_bits = (circ.get("gate") or {}).get("bits") or {}
    check(f"{name}: gate wires have values", len(gate_bits) > 0, list(circ.get("gate", {}).keys()))
    if "latch" in path:
        check(f"{name}: the latch is reported", any(l["signal"] == "y" for l in r.get("latches", [])), r.get("latches"))
    else:
        check(f"{name}: no latch reported", not r.get("latches"), r.get("latches"))

# Errors point at the file and line.
stamp = time.time_ns()
bad = f"smoke-{stamp}/broken.v"
post("/api/new", {"path": bad, "content": "module broken(input a, output y);\n  assign y = a &;\nendmodule\n"})
r = post("/api/run", {"path": bad})
check("syntax error is reported", not r.get("ok") and r.get("stage") == "compile", r)
check("syntax error names the file and line", f"{bad}:2" in (r.get("log") or ""), r.get("log"))

# Unsaved editor contents and non-ASCII text.
src = "// tiếng Việt ✓\nmodule inv(input a, output y);\n  assign y = ~a;\nendmodule\n"
r = post("/api/run", {"path": bad, "files": {bad: src}})
check("unsaved code and UTF-8 comments simulate", r.get("ok") and r.get("top") == "inv", r.get("log") or r.get("message"))

# Your own stimulus for a sequential design.
counter = next(p for p in examples if "counter" in p)
first = post("/api/run", {"path": counter})
stim = first.get("stimulusDefault") or ""
r = post("/api/run", {"path": counter, "stimulus": stim})
check("custom stimulus runs", r.get("ok") and len(r.get("rows", [])) > 0, r.get("message"))

# Files: rename into a new folder, keep metadata, delete to trash.
post("/api/save", {"path": bad, "content": src, "meta": {"stimulus": "a=1"}})
post("/api/rename", {"from": bad, "to": f"smoke-{stamp}/sub/inv.v"})
f = get(f"/api/file?path=smoke-{stamp}/sub/inv.v")
check("files: save, rename into a new folder, keep metadata", f["content"] == src and f["meta"].get("stimulus") == "a=1", f)
post("/api/delete", {"path": f"smoke-{stamp}"})
tree = get("/api/tree")["tree"]
check("files: delete moves to trash", all(n["name"] != f"smoke-{stamp}" for n in tree), [n["name"] for n in tree])

print()
if failures:
    print(f"{len(failures)} failed: " + ", ".join(failures))
    sys.exit(1)
print("all passed")
