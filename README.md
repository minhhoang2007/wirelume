# WireLume

WireLume is a small app for learning Verilog by seeing what your code does. You write a module, press Ctrl+Enter, and WireLume tests it for you: it shows the truth table, the signals over time, and the circuit your code turns into, with the value on every wire. You don't have to write a testbench. It runs on Windows and macOS, and Yosys and Icarus Verilog are included, so there is nothing else to install.

![WireLume showing the waveform of a traffic light state machine](docs/screenshot.png)

I built it while taking a digital logic course, because I wanted to see the gates and the waveforms without setting up a whole FPGA toolchain.

## Download

Get the latest version from the [Releases](../../releases) page.

### Windows

Requirements: Windows 10 or 11, 64-bit.

1. Download `WireLume-Setup.exe` and run it. The app isn't signed, so Windows may show "Windows protected your PC" first: click **More info**, then **Run anyway**.
2. Click through the installer and open WireLume from the Start menu or the desktop shortcut.

WireLume installs for your user only, so it doesn't ask for administrator rights. To uninstall, use **Settings → Apps** in Windows; your Verilog files are kept.

### macOS

Requirements: macOS 11 (Big Sur) or later.

1. Download the disk image for your Mac: `WireLume-mac-apple-silicon.dmg` for M1 and newer, `WireLume-mac-intel.dmg` for Intel Macs. (Apple menu → About This Mac shows which one you have.) Open it and drag **WireLume** onto the **Applications** folder.
2. macOS blocks apps that aren't notarized by Apple, so before the first launch open Terminal and run:

   ```bash
   xattr -dr com.apple.quarantine /Applications/WireLume.app
   ```

   This only removes the "downloaded from the internet" mark from WireLume and the tools inside it. Use this command rather than **Open Anyway** in System Settings, because Open Anyway only unblocks the app itself and not the Yosys and Icarus Verilog programs it carries.
3. Open WireLume. It runs on Python, which comes with Apple's Command Line Tools. If your Mac doesn't have them yet, WireLume opens Apple's installer: click **Install**, wait until it finishes (a few minutes), then open WireLume again. If you have used `git` in Terminal or installed Xcode, you already have them.

### Checking a download

Every release file is built by GitHub Actions from the code in this repository, and GitHub records that with a signed build attestation. To check that a file you downloaded is exactly what the workflow built, install the [GitHub CLI](https://cli.github.com) and run:

```bash
gh attestation verify WireLume-Setup.exe --repo minhhoang2007/wirelume
```

(or the name of the `.dmg` you downloaded). It prints the commit and workflow the file came from, and fails if the file was changed after the build.

## Getting started

The first time you open WireLume, it creates a folder for your files with ten examples in it, from logic gates to a state machine. `examples/01_gates/gates.v` is open. Press Ctrl+Enter (⌘↵ on a Mac) to simulate it, then look through the tabs on the right.

To write your own, press Ctrl+N (⌘N), type a name like `mux2.v` and press Enter.

WireLume simulates the file that is open. If the file has several modules, it tests the last one that no other module in the file uses. The other `.v` files in the same folder are compiled with it, so a module can use modules from its neighbours: `03_adder` builds a 4-bit adder out of `full_adder.v`.

## What you see

### Inputs

- A **combinational** module (its outputs depend only on its inputs) needs nothing from you. WireLume tries every input combination by itself. With more than 12 input bits there are too many, so it tries 256 random combinations instead.
- A module with a **clock** or with memory needs inputs over time. The Inputs tab has one line per clock cycle (or per 10 ns step if there is no clock), with the values in the order of the columns named in the first comment line. Values can be written as `1`, `13`, `0b1101`, `0xD` or `4'b1101`. WireLume fills in an example to start from, with the reset held active for the first cycles. The clock is generated for you, and inputs change on its falling edge, so they are stable at the rising edge. Your lines are saved with the file; **Reset to example inputs** brings back the generated ones.

### Truth table

One row per input combination, or one row per clock cycle. Click a row to move the time cursor to that moment. For small combinational modules it also shows a Karnaugh map and the simplest sum of products for each output.

### Waveform

Every signal over time, including the wires and registers inside the module. Drag to move the time cursor, Ctrl+scroll (⌘-scroll) to zoom, and click a signal name to switch between binary, decimal and hex. Alt+Left and Alt+Right jump to the previous or next change.

The current value of each signal is also written next to it in the code.

### Circuit

The circuit Yosys builds from your code:

- **Blocks** shows it at word level: adders, multiplexers, comparators and registers, with your own submodules as boxes.
- **Gates** flattens everything into AND, OR, XOR, NOT, multiplexers and flip-flops, close to what a chip would contain.

Each wire shows its value at the time cursor, so moving the slider under the panel shows values travelling through the circuit. Scroll to zoom, drag to pan, and click a block to find the code that made it.

### Latch warnings

If an `always @(*)` block doesn't give a signal a value on every path, for example an `if` without `else` or a `case` without `default`, the hardware has to remember the old value. That makes a latch, which is almost always a mistake. WireLume marks the line in red and explains how to fix it. `09_latch_mistake` shows one.

### Your own testbench

A module with no ports is treated as a testbench and run as you wrote it. Its `$display` output appears in the console and every signal it touches appears in the waveform. `$dumpfile` and `$dumpvars` are not needed. `10_own_testbench` shows the pattern.

### Errors

When the code doesn't compile, the console shows Icarus Verilog's message with the file and line, and the line is marked in the editor. Click the location in the console to jump to it.

## Keyboard shortcuts

Press F1 in the app (⌘⇧/ on a Mac) to see this list at any time.

| Action | Windows | Mac |
|---|---|---|
| Simulate | Ctrl+Enter | ⌘↵ |
| Go to file (search your files) | Ctrl+P | ⌘P |
| New file | Ctrl+N | ⌘N |
| Close tab | Ctrl+W | ⌘W |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab | ⌘⇧] / ⌘⇧[ |
| Inputs, Truth table, Waveform, Circuit | Ctrl+1 ... Ctrl+4 | ⌘1 ... ⌘4 |
| Previous / next change in time | Ctrl+[ / Ctrl+] | ⌘[ / ⌘] |
| Wider lab panel | Ctrl+E | ⌘E |
| Comment or uncomment lines | Ctrl+/ | ⌘/ |
| Copy the whole file | Alt+C | ⌥C |
| Save now | Ctrl+S | ⌘S |
| Show or hide the file list | Ctrl+B | ⌘B |
| Show or hide the console | Ctrl+J | ⌘J |
| Bigger / smaller code | Ctrl+= / Ctrl+- | ⌘= / ⌘- |
| Open another folder | Ctrl+O | ⌘O |
| Settings | Ctrl+, | ⌘, |
| Guide | F1 | ⌘⇧/ |

Alt+1 to Alt+4 and Alt+Left / Alt+Right also work for the lab tabs and the time cursor.

## Your files

Your files are kept in a `WireLume` folder in your home folder:

- Windows: `C:\Users\<your name>\WireLume\code`
- macOS: `~/WireLume/code`

You can switch to any other folder with **Change folder** at the bottom of the file list. Files save by themselves a moment after you stop typing. Deleting a file in WireLume doesn't erase it: it is moved to a `.trash` folder inside your folder. Input lines and other per-file settings are stored next to your files in a hidden `.wirelume` folder, so copying the whole folder to another computer keeps them.

## Building from source

The app is a small Python server (standard library only) and a plain JavaScript page, wrapped in a native window.

Run it in a browser on any system with Python 3, [Yosys](https://github.com/YosysHQ/yosys) and [Icarus Verilog](https://github.com/steveicarus/iverilog) on the PATH (on a Mac: `brew install yosys icarus-verilog`; on Linux the simplest is to unpack [OSS CAD Suite](https://github.com/YosysHQ/oss-cad-suite-build/releases) and add its `bin` folder to the PATH):

```bash
./run.sh
```

It opens `http://127.0.0.1:7788`. In a browser tab Ctrl+N, Ctrl+W and Ctrl+1 to Ctrl+4 belong to the browser, so there they are Ctrl+Alt+N, Alt+W and Alt+1 to Alt+4.

The released apps carry their own copy of Yosys and Icarus Verilog, taken from [OSS CAD Suite](https://github.com/YosysHQ/oss-cad-suite-build). `scripts/bundle_tools.py` copies just the four programs WireLume uses and the libraries they load into `tools/` (about 70 MB instead of 2 GB):

```bash
pip install pefile macholib
python scripts/bundle_tools.py oss-cad-suite-darwin-arm64-20261201.tgz tools
```

Build the Mac app (needs the Command Line Tools):

```bash
./build.sh                 # builds WireLume.app and installs it into /Applications
./build.sh --dist arm64    # builds build/WireLume-mac-apple-silicon.dmg (needs tools/)
./build.sh --dist x86_64   # builds build/WireLume-mac-intel.dmg (needs tools/ from the Intel suite)
```

Build the Windows installer (needs Python 3, [Inno Setup 6](https://jrsoftware.org/isinfo.php) and `tools/` made from the Windows suite):

```bash
pip install pyinstaller pywebview
python windows/build.py --installer
```

Every push runs `.github/workflows/build.yml`. It downloads OSS CAD Suite, builds the Windows installer and both Mac disk images, installs the Windows app, and runs `tests/smoke.py` against the installed Windows app, both Mac apps and a Linux run from source. The tests simulate every example and check the truth tables, waveforms, circuits, latch warnings, error messages and file handling. Pushing a tag such as `v1.0.0` also publishes the three files as a release.

Project layout:

- `app/server.py` serves the page and handles your files.
- `app/vsim.py` finds the modules, writes the testbench, runs Icarus Verilog and Yosys and turns the results into what the page draws.
- `app/web/` is the page, plain JavaScript with [CodeMirror 5](https://codemirror.net/5/) and [netlistsvg](https://github.com/nturley/netlistsvg).
- `app/examples/` is what a new user's folder starts with.
- `macos/` is the Mac window (Swift). `windows/` is the Windows window (Python with pywebview) and the installer script.

## License

MIT. CodeMirror (MIT), netlistsvg (MIT, with elkjs under the Eclipse Public License 2.0) and the Geist fonts (SIL Open Font License) are included with their licenses in `app/web/vendor/`. The released apps include [Yosys](https://github.com/YosysHQ/yosys) (ISC license) and [Icarus Verilog](https://github.com/steveicarus/iverilog) (GPL 2.0 or later) from OSS CAD Suite, unmodified, with their licenses in the `tools/license` folder of the installed app. WireLume runs them as separate programs. Their source code is available from those projects, and the exact build used is named by `OSS_CAD_SUITE` in the workflow.
