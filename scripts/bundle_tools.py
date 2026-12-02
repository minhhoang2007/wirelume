"""Copy the parts of OSS CAD Suite that WireLume needs (Yosys and Icarus Verilog) into a small folder.

    pip install pefile macholib
    python scripts/bundle_tools.py oss-cad-suite-windows-x64-20261201.tgz tools
    python scripts/bundle_tools.py path/to/unpacked/oss-cad-suite tools

OSS CAD Suite is about 2 GB unpacked; WireLume only uses yosys, yosys-abc, iverilog and vvp.
This copies those programs, the Icarus Verilog back end (lib/ivl), the Yosys support files
(share/yosys) and exactly the libraries they load, found by reading the binaries' import tables.
Works on any OS, for either the Windows or the macOS build of the suite. The GitHub Actions
workflow runs it before packaging.
"""
import glob
import os
import shutil
import sys
import tarfile
import tempfile

PROGRAMS = ["yosys", "yosys-abc", "iverilog", "vvp"]
SKIP_SHARE = {"plugins", "python3"}
UNPACK = ("bin/", "libexec/", "lib/", "share/yosys/", "license/", "VERSION")


def unpack(archive):
    """Unpack only the folders this script reads (the whole suite is about 2 GB)."""
    out = tempfile.mkdtemp(prefix="oss-cad-suite-")
    with tarfile.open(archive, "r:gz") as tf:
        for m in tf:
            rel = m.name.split("/", 1)[1] if "/" in m.name else ""
            if rel.startswith(UNPACK):
                try:
                    tf.extract(m, out, filter="fully_trusted")
                except TypeError:  # Python before 3.12
                    tf.extract(m, out)
    return out


def copy(src_root, dst_root, rel):
    s, d = os.path.join(src_root, rel), os.path.join(dst_root, rel)
    os.makedirs(os.path.dirname(d), exist_ok=True)
    shutil.copy2(s, d)  # follows symlinks, so versioned library names become plain files


def windows_imports(path):
    import pefile
    try:
        pe = pefile.PE(path, fast_load=True)
        pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_IMPORT"]])
    except pefile.PEFormatError:
        return []
    return [e.dll.decode().lower() for e in getattr(pe, "DIRECTORY_ENTRY_IMPORT", [])]


def mac_imports(path):
    from macholib.MachO import MachO
    try:
        m = MachO(path)
    except Exception:  # shell scripts (the suite's wrappers) and data files
        return []
    out = []
    for h in m.headers:
        for lc, _cmd, data in h.commands:
            if lc.cmd in (0xC, 0x80000018, 0x8000001F, 0x80000023):  # LOAD, WEAK, REEXPORT, LAZY dylib
                out.append(data.rstrip(b"\0").decode())
    return out


def bundle_windows(src, dst):
    roots = []
    for p in PROGRAMS:
        roots.append(f"bin/{p}.exe")
    roots += [os.path.relpath(f, src) for f in glob.glob(os.path.join(src, "lib", "ivl", "*")) if os.path.isfile(f)]
    dlls = {}
    for d in ("bin", "lib"):
        for f in os.listdir(os.path.join(src, d)):
            if f.lower().endswith(".dll"):
                dlls.setdefault(f.lower(), f"{d}/{f}")
    todo, done = list(roots), set()
    while todo:
        rel = todo.pop()
        if rel in done:
            continue
        done.add(rel)
        for name in windows_imports(os.path.join(src, rel)):
            if name in dlls:
                todo.append(dlls[name])
    # Every DLL goes next to the programs in bin/, the first place Windows looks.
    for rel in sorted(done):
        if rel.lower().endswith(".dll"):
            os.makedirs(os.path.join(dst, "bin"), exist_ok=True)
            shutil.copy2(os.path.join(src, rel), os.path.join(dst, "bin", os.path.basename(rel)))
        else:
            copy(src, dst, rel)
    for f in glob.glob(os.path.join(src, "lib", "ivl", "**", "*"), recursive=True):
        if os.path.isfile(f):
            copy(src, dst, os.path.relpath(f, src))


def bundle_mac(src, dst):
    # bin/ holds small bash wrappers that start the real programs in libexec/.
    roots = [f"bin/{p}" for p in PROGRAMS] + [f"libexec/{p}" for p in PROGRAMS] + ["libexec/realpath"]
    roots += [os.path.relpath(f, src) for f in glob.glob(os.path.join(src, "libexec", "*ivl*")) if os.path.isfile(f)]
    roots += [os.path.relpath(f, src) for f in glob.glob(os.path.join(src, "lib", "ivl", "**", "*"), recursive=True)
              if os.path.isfile(f)]
    todo, done = list(roots), set()
    while todo:
        rel = todo.pop()
        if rel in done or not os.path.exists(os.path.join(src, rel)):
            continue
        done.add(rel)
        for name in mac_imports(os.path.join(src, rel)):
            if name.startswith(("/usr/lib/", "/System/")):
                continue
            lib = os.path.join("lib", os.path.basename(name))
            if os.path.exists(os.path.join(src, lib)):
                todo.append(lib)
            else:
                sys.exit(f"{rel} needs {name}, which is not in the suite")
    for rel in sorted(done):
        copy(src, dst, rel)
        os.chmod(os.path.join(dst, rel), 0o755)


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, dst = sys.argv[1], sys.argv[2]
    tmp = None
    if os.path.isfile(src):
        print(f"unpacking {src}...", flush=True)
        src = tmp = unpack(src)
    if os.path.isdir(os.path.join(src, "oss-cad-suite")):
        src = os.path.join(src, "oss-cad-suite")
    shutil.rmtree(dst, ignore_errors=True)
    if os.path.isfile(os.path.join(src, "bin", "yosys.exe")):
        bundle_windows(src, dst)
    elif os.path.isfile(os.path.join(src, "libexec", "yosys")):
        bundle_mac(src, dst)
    else:
        sys.exit(f"{src} does not look like an OSS CAD Suite folder")

    share = os.path.join(src, "share", "yosys")
    for entry in os.listdir(share):
        s = os.path.join(share, entry)
        if entry in SKIP_SHARE:
            continue
        if os.path.isdir(s):
            shutil.copytree(s, os.path.join(dst, "share", "yosys", entry))
        else:
            copy(src, dst, os.path.join("share", "yosys", entry))
    for lic in ("LICENSE.yosys", "LICENSE.iverilog"):
        if os.path.exists(os.path.join(src, "license", lic)):
            copy(src, dst, os.path.join("license", lic))
    if os.path.exists(os.path.join(src, "VERSION")):
        copy(src, dst, "VERSION")

    if tmp:
        shutil.rmtree(tmp, ignore_errors=True)
    size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(dst) for f in fs)
    print(f"{dst}: {size / 2**20:.0f} MB")


if __name__ == "__main__":
    main()
