"""WireLume's engine: find modules, build a testbench, simulate with Icarus Verilog,
synthesize with Yosys, and turn everything into JSON the UI can draw."""
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time

IS_WIN = os.name == "nt"
IS_MAC = sys.platform == "darwin"
EXE = ".exe" if IS_WIN else ""
NOWIN = {"creationflags": 0x08000000} if IS_WIN else {}  # CREATE_NO_WINDOW: no console flashing up
ROOT = os.environ.get("WL_ROOT") or os.path.dirname(os.path.abspath(__file__))

# The Windows installer and the Mac app ship Yosys and Icarus Verilog in tools/ next to app/.
# Without them (running from source), the tools come from the PATH or Homebrew.
BUNDLED = os.environ.get("WL_TOOLS") or os.path.join(os.path.dirname(ROOT), "tools")
EXTRA_PATH = ["/opt/homebrew/bin", "/usr/local/bin", os.path.expanduser("~/.homebrew/bin")]


def which(name):
    p = os.path.join(BUNDLED, "bin", name + EXE)
    if os.path.isfile(p):
        return p
    return shutil.which(name, path=os.environ.get("PATH", "") + os.pathsep + os.pathsep.join(EXTRA_PATH))


TOOLS = {"iverilog": which("iverilog"), "vvp": which("vvp"), "yosys": which("yosys")}


def tool_env():
    """Bundled tools find their own libraries through PATH on Windows."""
    env = dict(os.environ)
    if os.path.isdir(BUNDLED):
        extra = [os.path.join(BUNDLED, d) for d in ("bin", "lib") if os.path.isdir(os.path.join(BUNDLED, d))]
        env["PATH"] = os.pathsep.join(extra + [env.get("PATH", "")])
    return env


def iverilog_cmd(cwd):
    """iverilog starts its helper programs (ivlpp, ivl) through cmd.exe on Windows without quoting
    their path, so an install folder with a space in it (C:\\Users\\Jane Doe\\...) breaks it. In that
    case a directory junction next to the run folder points at the helpers, and -B names it by a
    relative path, which has no spaces."""
    exe = TOOLS["iverilog"]
    if not IS_WIN:
        return [exe]
    base = os.path.join(os.path.dirname(os.path.dirname(exe)), "lib", "ivl")
    if not os.path.isdir(base) or " " not in base:
        return [exe]
    link = os.path.join(os.path.dirname(cwd), "wirelume-ivl")
    try:
        if os.path.isdir(link) and os.path.normcase(os.path.realpath(link)) != os.path.normcase(os.path.realpath(base)):
            os.rmdir(link)  # a junction left by another install; rmdir removes only the link
        if not os.path.isdir(link):
            subprocess.run(["cmd", "/c", "mklink", "/J", link, base], capture_output=True, **NOWIN)
        if os.path.isfile(os.path.join(link, "ivl.exe")):
            return [exe, "-B", os.path.relpath(link, cwd)]
    except OSError:
        pass
    return [exe]


def read_text(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read()


def write_text(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def tool_versions():
    out = {}
    for k in ("iverilog", "yosys"):
        p = TOOLS.get(k)
        if not p:
            out[k] = None
            continue
        try:
            r = subprocess.run([p, "-V"], capture_output=True, text=True, encoding="utf-8", errors="replace",
                               timeout=20, env=tool_env(), **NOWIN)
            out[k] = (r.stdout or r.stderr).strip().splitlines()[0]
        except Exception:
            out[k] = None
    return out


def install_hint(tool):
    if os.path.isdir(BUNDLED):
        return f"{tool} is missing from WireLume's tools folder. Reinstall WireLume."
    if IS_MAC:
        return f"{tool} was not found. Run `brew install {'icarus-verilog' if tool == 'Icarus Verilog' else 'yosys'}`."
    return f"{tool} was not found. Install it and make sure it is on the PATH."

# --------------------------------------------------------------- source scanning

COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)
MODULE = re.compile(r"\bmodule\s+(\w+)\s*(#\s*\((?:[^()]|\([^()]*\))*\))?\s*(\((?:[^()]|\([^()]*\))*\))?\s*;(.*?)\bendmodule\b", re.S)
KEYWORDS = set("""always and assign automatic begin buf bufif0 bufif1 case casex casez cell cmos config deassign default
defparam design disable edge else end endcase endconfig endfunction endgenerate endmodule endprimitive endspecify
endtable endtask event for force forever fork function generate genvar highz0 highz1 if ifnone incdir include initial
inout input instance integer join large liblist library localparam macromodule medium module nand negedge nmos nor
noshowcancelled not notif0 notif1 or output parameter pmos posedge primitive pull0 pull1 pulldown pullup
pulsestyle_onevent pulsestyle_ondetect rcmos real realtime reg release repeat rnmos rpmos rtran rtranif0 rtranif1
scalared showcancelled signed small specify specparam strong0 strong1 supply0 supply1 table task time tran tranif0
tranif1 tri tri0 tri1 triand trior trireg unsigned use uwire vectored wait wand weak0 weak1 while wire wor xnor xor
logic bit byte int shortint longint always_ff always_comb always_latch""".split())


def strip_comments(src):
    return COMMENT.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), src)


def scan_modules(files):
    """files: {relpath: content}. Returns {name: {file, line, has_ports, body, instances}}."""
    mods = {}
    for path, src in files.items():
        clean = strip_comments(src)
        for m in MODULE.finditer(clean):
            ports = (m.group(3) or "").strip("() \n\t")
            mods[m.group(1)] = {"file": path, "line": clean.count("\n", 0, m.start()) + 1,
                                "has_ports": bool(ports.strip()), "body": m.group(4)}
    names = set(mods)
    for name, info in mods.items():
        insts = []
        for im in re.finditer(r"(?m)^\s*(\w+)\s*(?:#\s*\((?:[^()]|\([^()]*\))*\)\s*)?(\w+)\s*\(", info["body"]):
            if im.group(1) in names and im.group(1) != name:
                insts.append((im.group(1), im.group(2)))
        info["instances"] = insts
    return mods


def pick_tops(mods, active):
    """Return (mode, design_top, tb_top, dut_instance)."""
    in_file = [n for n, m in mods.items() if m["file"] == active]
    tbs = [n for n in in_file if not mods[n]["has_ports"]]
    if tbs:
        tb = tbs[-1]
        inst = mods[tb]["instances"]
        if not inst:
            return "tb", None, tb, None
        return "tb", inst[0][0], tb, inst[0][1]
    used = {i[0] for n in in_file for i in mods[n]["instances"]}
    cands = [n for n in in_file if n not in used] or in_file
    if not cands:
        return None, None, None, None
    return "auto", cands[-1], None, None

# --------------------------------------------------------------- helpers

def run(cmd, cwd, timeout=20, stdin=None):
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=timeout, input=stdin, env=tool_env(), **NOWIN)
        return r.returncode, r.stdout, r.stderr
    except subprocess.TimeoutExpired as ex:
        return -9, (ex.stdout or b"").decode() if isinstance(ex.stdout, bytes) else (ex.stdout or ""), "timeout"


def parse_number(tok, width):
    tok = tok.strip().replace("_", "")
    try:
        if re.fullmatch(r"\d+'[bB][01xXzZ]+", tok) or tok.lower().startswith("0b"):
            v = int(tok.split("'")[-1][1:] if "'" in tok else tok[2:], 2)
        elif re.fullmatch(r"\d+'[hH][0-9a-fA-F]+", tok) or tok.lower().startswith("0x"):
            v = int(tok.split("'")[-1][1:] if "'" in tok else tok[2:], 16)
        elif re.fullmatch(r"\d+'[dD]\d+", tok):
            v = int(tok.split("'")[-1][1:])
        else:
            v = int(tok, 0) if tok else 0
    except ValueError:
        raise ValueError(f"can't read value '{tok}'")
    if v < 0:
        v &= (1 << width) - 1
    if v >= (1 << width):
        raise ValueError(f"value {tok} does not fit in {width} bit{'s' if width > 1 else ''}")
    return v

# --------------------------------------------------------------- yosys

# Yosys names the process `$proc$file.v:12$3` (before 0.60) or `\top.$file.v:12$proc$3` (newer).
LATCH_RE = re.compile(r"Latch inferred for signal `([^']+?)' from process `[^']*?\$(?:proc\$)?([^$:']+):(\d+)\$")


def yosys_synth(cwd, files, top, level):
    """level 'rtl' (word-level cells) or 'gate' (AND/OR/XOR/MUX/NOT + flip-flops)."""
    reads = "; ".join(f"read_verilog -sv {f}" for f in files)
    if level == "rtl":
        flow = "proc -norom; opt -nosdff -nodffe; opt_clean -purge; autoname"   # keeps submodules as boxes
    else:
        flow = ("proc -norom; flatten; opt -nosdff -nodffe; techmap; opt -nosdff -nodffe; "
                "abc -g AND,OR,XOR,MUX; opt_clean -purge; autoname")
    script = (f"{reads}; hierarchy -check -top {top}; {flow}; stat; "
              f"write_json {level}.json; write_verilog -noattr {level}_net.v")
    code, out, err = run([TOOLS["yosys"], "-q", "-l", f"{level}.log", "-p", script], cwd, timeout=60)
    log = read_text(os.path.join(cwd, f"{level}.log")) if os.path.exists(os.path.join(cwd, f"{level}.log")) else ""
    if code != 0:
        return None, log + err
    return json.loads(read_text(os.path.join(cwd, f"{level}.json"))), log


def module_of(netlist, top):
    mods = netlist["modules"]
    return mods.get(top) or next(iter(mods.values()))


def ports_of(netlist, top):
    m = module_of(netlist, top)
    ports = []
    for name, p in m["ports"].items():
        ports.append({"name": name, "dir": p["direction"], "width": len(p["bits"])})
    return ports


def has_state(netlist, top):
    m = module_of(netlist, top)
    return any(re.search(r"dff|DFF|latch|LATCH|mem", c["type"]) for c in m["cells"].values())

# --------------------------------------------------------------- testbench

CLK_NAMES = re.compile(r"^(clk|clock|clk_i|i_clk|clk_in|sys_clk)$", re.I)
RST_NAMES = re.compile(r"^(rst|reset|rst_n|reset_n|rstn|resetn|nrst|i_rst|rst_i|areset)$", re.I)


def classify_inputs(ports, src_body):
    ins = [p for p in ports if p["dir"] == "input"]
    clk = next((p for p in ins if p["width"] == 1 and CLK_NAMES.match(p["name"])), None)
    if not clk:
        m = re.search(r"posedge\s+(\w+)", src_body or "")
        if m:
            clk = next((p for p in ins if p["name"] == m.group(1) and p["width"] == 1), None)
    return clk, [p for p in ins if p is not clk]


def default_stimulus(ports, clk, data_ins, combinational):
    if combinational:
        return ""
    names = [p["name"] for p in data_ins]
    unit = "clock cycle" if clk else "step (10 ns)"
    lines = [f"# One line per {unit}. Columns: " + (" ".join(names) if names else "(no inputs besides the clock)"),
             "# Values: 0, 1, 13, 0b1101, 0xD, 4'b1101. The edit is saved with this file."]
    rows = []
    rnd = random.Random(len(names) * 31 + 5)
    for cyc in range(12):
        row = []
        for p in data_ins:
            n = p["name"].lower()
            if RST_NAMES.match(n):
                active_low = n.endswith("_n") or n in ("rstn", "resetn", "nrst")
                on = cyc < 2
                row.append(str(int(not on) if active_low else int(on)))
            elif n in ("en", "enable", "ce", "start", "go"):
                row.append("1")
            else:
                row.append(str(rnd.getrandbits(p["width"])))
        rows.append(" ".join(row) if row else "-")
    return "\n".join(lines + rows) + "\n"


def parse_stimulus(text, data_ins):
    rows = []
    for ln, raw in enumerate((text or "").splitlines(), 1):
        line = raw.split("#")[0].strip()
        if not line:
            continue
        toks = [] if line == "-" else line.replace(",", " ").split()
        if len(toks) != len(data_ins):
            names = " ".join(p["name"] for p in data_ins)
            raise ValueError(f"Stimulus line {ln} has {len(toks)} value{'s' if len(toks) != 1 else ''}, "
                             f"but the module has {len(data_ins)} input{'s' if len(data_ins) != 1 else ''} ({names}).")
        try:
            rows.append([parse_number(t, p["width"]) for t, p in zip(toks, data_ins)])
        except ValueError as ex:
            raise ValueError(f"Stimulus line {ln}: {ex}")
    return rows


def decl(p, kind):
    rng = f"[{p['width'] - 1}:0] " if p["width"] > 1 else ""
    return f"  {kind} {rng}{p['name']};"


def make_tb(top, ports, clk, data_ins, combinational, stim_rows):
    outs = [p for p in ports if p["dir"] != "input"]
    lines = ["`timescale 1ns/1ps", "module __tb;"]
    if clk:
        lines.append(f"  reg {clk['name']} = 0;")
    for p in data_ins:
        lines.append(decl(p, "reg"))
    for p in outs:
        lines.append(decl(p, "wire"))
    conns = ", ".join(f".{p['name']}({p['name']})" for p in ports)
    lines.append(f"  {top} dut ({conns});")
    if clk:
        lines.append(f"  always #5 {clk['name']} = ~{clk['name']};")
    fmt = "@@ %0d " + " ".join("%b" for _ in data_ins) + " | " + " ".join("%b" for _ in outs)
    names = [p["name"] for p in data_ins] + [p["name"] for p in outs]
    lines.append("  initial begin")
    vectors = []
    if combinational:
        total = sum(p["width"] for p in data_ins)
        if total <= 12:
            for v in range(1 << total):
                row, shift = [], total
                for p in data_ins:
                    shift -= p["width"]
                    row.append((v >> shift) & ((1 << p["width"]) - 1))
                vectors.append(row)
        else:
            rnd = random.Random(7)
            vectors = [[rnd.getrandbits(p["width"]) for p in data_ins] for _ in range(256)]
        steps = vectors
        settle, after = 5, 5     # apply at 10k, print at 10k+5
    else:
        steps = stim_rows
        settle, after = 9, 1     # apply at the falling edge 10k, rising edge 10k+5, print at 10k+9
    for k, row in enumerate(steps):
        assigns = " ".join(f"{p['name']} = {p['width']}'d{v};" for p, v in zip(data_ins, row))
        args = ", ".join([str(k)] + names)
        lines.append(f'    {assigns} #{settle} $display("{fmt}", {args}); #{after};')
    if not steps:
        lines.append("    #100;")
    lines.append("    $finish;")
    lines.append("  end")
    lines.append("endmodule")
    return "\n".join(lines) + "\n", len(steps)


DUMP_STMT = re.compile(r"\$dump(file|vars|on|off|all|limit|flush)\b[^;]*;")


def strip_dumps(src):
    return DUMP_STMT.sub(lambda m: "/*" + m.group(0).replace("*/", "") + "*/", src)


def dump_module(scope, path):
    return f"module __dump; initial begin $dumpfile(\"{path}\"); $dumpvars(0, {scope}); end endmodule\n"

# --------------------------------------------------------------- VCD

UNIT_NS = {"s": 1e9, "ms": 1e6, "us": 1e3, "ns": 1.0, "ps": 1e-3, "fs": 1e-6}


def parse_vcd(path, max_changes=400000):
    """Returns (signals, end_time) with times in nanoseconds."""
    sigs, by_id, scope = [], {}, []
    t = 0
    count = 0
    scale = 1.0
    ts_buf = None
    with open(path, encoding="utf-8", errors="replace") as f:
        in_defs = True
        for line in f:
            line = line.strip()
            if not line:
                continue
            if in_defs:
                if ts_buf is not None or line.startswith("$timescale"):
                    ts_buf = (ts_buf or "") + " " + line
                    if "$end" in ts_buf:
                        m = re.search(r"(\d+)\s*(s|ms|us|ns|ps|fs)", ts_buf)
                        if m:
                            scale = int(m.group(1)) * UNIT_NS[m.group(2)]
                        ts_buf = None
                    continue
                if line.startswith("$scope"):
                    scope.append(line.split()[2])
                elif line.startswith("$upscope"):
                    scope.pop()
                elif line.startswith("$var"):
                    parts = line.split()
                    width, ident, name = int(parts[2]), parts[3], parts[4]
                    if name.startswith("\\"):
                        name = name[1:]
                    s = {"name": name, "scope": ".".join(scope), "width": width, "kind": parts[1], "changes": []}
                    sigs.append(s)
                    by_id.setdefault(ident, []).append(s)
                elif line.startswith("$enddefinitions"):
                    in_defs = False
                continue
            c = line[0]
            if c == "#":
                t = round(int(line[1:]) * scale, 6)
            elif c in "01xzXZ":
                for s in by_id.get(line[1:], []):
                    _push(s, t, c.lower())
                count += 1
            elif c in "bB":
                val, ident = line[1:].split()
                for s in by_id.get(ident, []):
                    _push(s, t, val.lower().rjust(s["width"], "0" if val[0] in "01" else val[0].lower()))
                count += 1
            elif c in "rR":
                pass
            if count > max_changes:
                break
    return sigs, t


def _push(s, t, v):
    ch = s["changes"]
    if ch and ch[-1][0] == t:
        ch[-1][1] = v
    elif not ch or ch[-1][1] != v:
        ch.append([t, v])

# --------------------------------------------------------------- netlist bit values

def bit_values(netlist, top, sigs, scope):
    """Map yosys bit ids -> [[t, '0'|'1'|'x'|'z'], ...] using the netlist simulation's VCD."""
    m = module_of(netlist, top)
    names = {}
    for nm, n in m["netnames"].items():
        names[nm.lstrip("\\")] = n["bits"]
    out = {}
    for s in sigs:
        if s["scope"] != scope:
            continue
        bits = names.get(s["name"])
        if not bits or len(bits) != s["width"]:
            continue
        for i, b in enumerate(bits):
            if not isinstance(b, int) or str(b) in out:
                continue
            idx = s["width"] - 1 - i  # VCD values are MSB first, yosys bits LSB first
            seq = []
            for t, v in s["changes"]:
                c = v[idx] if idx < len(v) else "x"
                if not seq or seq[-1][1] != c:
                    seq.append([t, c])
            out[str(b)] = seq
    return out


def cell_lines(netlist, top, rel_of):
    m = module_of(netlist, top)
    res = {}
    for name, c in m["cells"].items():
        src = c.get("attributes", {}).get("src", "")
        lines = set()
        for part in src.split("|"):
            mm = re.match(r"(.+?):(\d+)\.\d+-(\d+)\.\d+", part)
            if mm and mm.group(2) != "0":
                f = rel_of.get(os.path.basename(mm.group(1)), mm.group(1))
                for ln in range(int(mm.group(2)), min(int(mm.group(3)), int(mm.group(2)) + 40) + 1):
                    lines.add(f"{f}:{ln}")
        res[name] = sorted(lines)
    return res

# --------------------------------------------------------------- main entry

def fix_paths(text, tmp, rel_of):
    text = text.replace(tmp + os.sep, "").replace(tmp, "")
    for base, rel in rel_of.items():
        text = re.sub(rf"(?<![\w/]){re.escape(base)}:", rel + ":", text)
    return text


def analyze(files, active, stimulus=None):
    """files: {relpath: content} of the active file's folder. Returns a JSON-able result."""
    if not TOOLS["iverilog"] or not TOOLS["vvp"]:
        return {"ok": False, "stage": "setup", "message": install_hint("Icarus Verilog")}
    t0 = time.perf_counter()
    tmp = tempfile.mkdtemp(prefix="wirelume-")
    res = {"ok": False, "log": "", "warnings": [], "latches": []}
    try:
        rel_of = {}
        local = {}
        for i, (rel, src) in enumerate(files.items()):
            base = os.path.basename(rel)
            name = base if base not in local.values() else f"{i}_{base}"
            local[rel] = name
            rel_of[name] = rel
            write_text(os.path.join(tmp, name), src)
        mods = scan_modules(files)
        mode, top, tb_top, dut_inst = pick_tops(mods, active)
        if not mode:
            res.update(stage="scan", message="No module found in this file. Start with `module name (...); ... endmodule`.")
            return res
        tb_files = {n for n, m in mods.items() if not m["has_ports"]}
        design_files = sorted({local[m["file"]] for n, m in mods.items() if n not in tb_files})
        res.update(mode=mode, top=top, tb=tb_top,
                   modules=[{"name": n, "file": m["file"], "line": m["line"], "tb": n in tb_files} for n, m in mods.items()])

        # 1) syntax check of the design with iverilog (clear error messages)
        if design_files:
            code, out, err = run([*iverilog_cmd(tmp), "-g2012", "-Wall", "-Wno-timescale", "-o", "chk",
                                  *( ["-s", top] if top else []), *design_files], tmp)
            msg = fix_paths((out + err).strip(), tmp, rel_of)
            if code != 0:
                res.update(stage="compile", message="Compile error", log=msg)
                return res
            if msg:
                res["warnings"].append(msg)

        # 2) synthesis (circuit views + ports + latch detection)
        nets = {}
        if top and TOOLS["yosys"]:
            for level in ("rtl", "gate"):
                nl, log = yosys_synth(tmp, design_files, top, level)
                if nl is None:
                    e = log.rfind("ERROR")
                    res["warnings"].append("Yosys couldn't draw this design:\n" +
                                           fix_paths(log[e:e + 3000] if e >= 0 else log[-3000:], tmp, rel_of))
                    break
                nets[level] = nl
                if level == "rtl":
                    for sig, f, ln in LATCH_RE.findall(log):
                        res["latches"].append({"signal": sig.split(".")[-1].lstrip("\\"),
                                               "file": rel_of.get(os.path.basename(f), f), "line": int(ln)})
        elif top and not TOOLS["yosys"]:
            res["warnings"].append("The circuit view is off: " + install_hint("Yosys"))

        # ports: from yosys when available, else a light parse is not attempted
        ports = ports_of(nets["rtl"], top) if "rtl" in nets else []
        res["ports"] = ports
        combinational = ("gate" in nets and not has_state(nets["gate"], top))
        res["combinational"] = combinational

        # 3) testbench
        if mode == "auto":
            if not nets:
                res.update(stage="synth", message="Couldn't read the module's ports.", log="\n".join(res["warnings"]))
                return res
            clk, data_ins = classify_inputs(ports, mods[top]["body"])
            if combinational and clk is None:
                rows = []
            else:
                if stimulus is None or not stimulus.strip():
                    stimulus = default_stimulus(ports, clk, data_ins, False)
                    res["stimulusDefault"] = stimulus
                try:
                    rows = parse_stimulus(stimulus, data_ins)
                except ValueError as ex:
                    res.update(stage="stimulus", message=str(ex))
                    return res
            tb_src, nvec = make_tb(top, ports, clk, data_ins, combinational and clk is None, rows)
            write_text(os.path.join(tmp, "__tb.v"), tb_src)
            tb_list, tb_name, scope = ["__tb.v"], "__tb", "__tb.dut"
            res["clock"] = clk["name"] if clk else None
            res["inputs"] = [p["name"] for p in data_ins]
            res["outputs"] = [p["name"] for p in ports if p["dir"] != "input"]
            res["widths"] = {p["name"]: p["width"] for p in ports}
            res["tbSource"] = tb_src
        else:
            # user testbench: strip its dump calls, we add our own
            tb_rel = mods[tb_top]["file"]
            tb_local = local[tb_rel]
            write_text(os.path.join(tmp, tb_local), strip_dumps(files[tb_rel]))
            tb_list, tb_name = [tb_local], tb_top
            scope = f"{tb_top}.{dut_inst}" if dut_inst else tb_top

        # 4) RTL simulation
        write_text(os.path.join(tmp, "__dump.v"), dump_module(tb_name, "rtl.vcd"))
        src_files = [x for x in design_files if x not in tb_list] + tb_list + ["__dump.v"]
        code, out, err = run([*iverilog_cmd(tmp), "-g2012", "-Wno-timescale", "-o", "sim", "-s", tb_name, "-s", "__dump",
                              *src_files], tmp)
        if code != 0:
            res.update(stage="compile", message="Compile error", log=fix_paths((out + err).strip(), tmp, rel_of))
            return res
        code, out, err = run([TOOLS["vvp"], "-n", "sim"], tmp, timeout=10)
        stdout = fix_paths(out, tmp, rel_of)
        if code == -9:
            res["warnings"].append("The simulation ran for more than 10 seconds and was stopped. "
                                   "Does your testbench call $finish?")
        rows, printed = [], []
        for line in stdout.splitlines():
            if line.startswith("@@ "):
                rows.append(line[3:])
            elif not line.startswith("VCD info:") and "$finish called at" not in line:
                printed.append(line)
        res["printed"] = "\n".join(printed)[-20000:]
        res["rows"] = rows
        if os.path.exists(os.path.join(tmp, "rtl.vcd")):
            sigs, end = parse_vcd(os.path.join(tmp, "rtl.vcd"))
            keep = (lambda s: s["scope"].startswith(scope)) if mode == "auto" else (lambda s: s["scope"].startswith(tb_name))
            res["wave"] = {"signals": [s for s in sigs if keep(s) and not s["name"].startswith("$") and s["kind"] != "parameter"],
                           "end": end, "dut": scope}
        else:
            res["wave"] = {"signals": [], "end": 0, "dut": scope}

        # 5) netlist simulations -> values on every wire of the drawn circuits
        circuit = {}
        for level, nl in nets.items():
            netv = f"{level}_net.v"
            write_text(os.path.join(tmp, f"__dump_{level}.v"), dump_module(scope, f"{level}_net.vcd"))
            code, out, err = run([*iverilog_cmd(tmp), "-g2012", "-Wno-timescale", "-o", f"sim_{level}",
                                  "-s", tb_name, "-s", "__dump", netv, *tb_list, f"__dump_{level}.v"], tmp)
            bits = {}
            if code == 0:
                run([TOOLS["vvp"], "-n", f"sim_{level}"], tmp, timeout=10)
                vp = os.path.join(tmp, f"{level}_net.vcd")
                if os.path.exists(vp):
                    s2, _ = parse_vcd(vp)
                    bits = bit_values(nl, top, s2, scope)
            m = module_of(nl, top)
            circuit[level] = {"netlist": {"modules": {top: m}}, "bits": bits,
                              "cellLines": cell_lines(nl, top, rel_of),
                              "cells": {k: v["type"] for k, v in m["cells"].items()}}
        res["circuit"] = circuit
        res["ok"] = True
        res["ms"] = int((time.perf_counter() - t0) * 1000)
        return res
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
