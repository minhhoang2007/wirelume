# WireLume

WireLume is a desktop app that shows what a Verilog module actually does. Write some code, press Ctrl+Enter (⌘↵ on a Mac), and you get the truth table, the waveforms and the circuit, with no testbench to write.

![WireLume](docs/screenshot.png)

## Install

Get the latest version from [Releases](../../releases). Yosys and Icarus Verilog come with it, so there is nothing else to install.

- **Windows 10/11**: run `WireLume-Setup.exe`. The app isn't signed, so Windows may show a warning. Click **More info**, then **Run anyway**.
- **macOS 11+**: open the `.dmg` for your Mac and drag WireLume into Applications. The app isn't notarized by Apple, so run this once in Terminal before opening it:

  ```bash
  xattr -dr com.apple.quarantine /Applications/WireLume.app
  ```

To verify a download, run `gh attestation verify <file> --repo minhhoang2007/wirelume`.

## Run from source

You need Python 3, Yosys and Icarus Verilog.

```bash
./run.sh
```

## License

MIT. CodeMirror, netlistsvg, elkjs and the Geist fonts keep their own licenses, in `app/web/vendor/`. The released apps include unmodified copies of [Yosys](https://github.com/YosysHQ/yosys) (ISC) and [Icarus Verilog](https://github.com/steveicarus/iverilog) (GPL 2.0 or later) from [OSS CAD Suite](https://github.com/YosysHQ/oss-cad-suite-build). Their source code is available from those projects, and the exact build is named by `OSS_CAD_SUITE` in `.github/workflows/build.yml`.
