# WireLume

A small Verilog app for Windows and Mac. Write a module, press Ctrl+Enter (⌘↵ on a Mac), and see its truth table, waveforms and circuit.

![WireLume](docs/screenshot.png)

## Install

Download it from [Releases](../../releases). Yosys and Icarus Verilog are included.

- **Windows 10/11**: run `WireLume-Setup.exe`. If Windows shows a warning, click **More info**, then **Run anyway**.
- **macOS 11+**: open the `.dmg` for your Mac, drag WireLume into Applications, then run this once in Terminal:

  ```bash
  xattr -dr com.apple.quarantine /Applications/WireLume.app
  ```

To check a download: `gh attestation verify <file> --repo minhhoang2007/wirelume`

## Run from source

With Python 3, Yosys and Icarus Verilog installed:

```bash
./run.sh
```

## License

MIT. CodeMirror, netlistsvg, elkjs and the Geist fonts keep their own licenses, in `app/web/vendor/`. The released apps include unmodified copies of [Yosys](https://github.com/YosysHQ/yosys) (ISC) and [Icarus Verilog](https://github.com/steveicarus/iverilog) (GPL 2.0 or later) from [OSS CAD Suite](https://github.com/YosysHQ/oss-cad-suite-build). Their source code is available from those projects, and the exact build is named by `OSS_CAD_SUITE` in `.github/workflows/build.yml`.
