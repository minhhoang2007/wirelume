// WireLume for macOS: starts the bundled Python server and shows the page in a WKWebView
// with a real Mac menu bar. Yosys and Icarus Verilog ship inside the app (Resources/tools).
// Build: ./build.sh   (needs Xcode or the Command Line Tools: xcode-select --install)

import Cocoa
import WebKit

let PORT = 7788
let BASE = URL(string: "http://127.0.0.1:\(PORT)/")!

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?
    var quitting = false
    var replied = false

    // MARK: launch

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        if !hasCommandLineTools() {
            askForCommandLineTools()
            return
        }
        makeWindow()
        startServerIfNeeded { [weak self] ok in
            guard let self = self else { return }
            if ok {
                self.web.load(URLRequest(url: BASE))
            } else {
                self.showError("WireLume couldn't start its local server.\n\nLog: \(self.dataDir().path)/server.log")
            }
        }
        NSApp.activate(ignoringOtherApps: true)
    }

    func makeWindow() {
        let cfg = WKWebViewConfiguration()
        let ucc = WKUserContentController()
        ucc.add(self, name: "cps")
        ucc.addUserScript(WKUserScript(source: "window.cpsNative = true;",
                                       injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController = ucc
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")

        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let w = min(1480, screen.width * 0.92), h = min(940, screen.height * 0.92)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: w, height: h),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "WireLume"
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(calibratedRed: 0.04, green: 0.04, blue: 0.04, alpha: 1)
        window.minSize = NSSize(width: 820, height: 520)
        window.contentView = web
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("WireLumeMain")
        window.makeKeyAndOrderFront(nil)
    }

    // MARK: python

    /// python3 comes with Apple's Command Line Tools (or Xcode, or Homebrew).
    func hasCommandLineTools() -> Bool {
        if pythonPath() != nil && pythonPath() != "/usr/bin/python3" { return true }
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
        p.arguments = ["-p"]
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return false }
        p.waitUntilExit()
        return p.terminationStatus == 0
    }

    func askForCommandLineTools() {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
        p.arguments = ["--install"]
        try? p.run()  // opens Apple's installer window
        let a = NSAlert()
        a.messageText = "WireLume needs Apple's command line tools"
        a.informativeText = "They include Python, which runs WireLume. An installer window has opened: click Install "
            + "and wait until it finishes (a few minutes), then open WireLume again."
        a.runModal()
        NSApp.terminate(nil)
    }

    // MARK: server

    /// Your files and settings live in ~/WireLume (older builds used ~/VerilogLab, which is kept if present).
    func dataDir() -> URL {
        let home = FileManager.default.homeDirectoryForCurrentUser
        let old = home.appendingPathComponent("VerilogLab")
        let new = home.appendingPathComponent("WireLume")
        let d = (FileManager.default.fileExists(atPath: old.path) && !FileManager.default.fileExists(atPath: new.path)) ? old : new
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    func pythonPath() -> String? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        for p in ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "\(home)/.homebrew/bin/python3", "/usr/bin/python3"]
        where FileManager.default.isExecutableFile(atPath: p) {
            return p
        }
        return nil
    }

    func ping(_ done: @escaping (Bool) -> Void) {
        var req = URLRequest(url: BASE.appendingPathComponent("api/info"))
        req.timeoutInterval = 0.8
        URLSession.shared.dataTask(with: req) { _, resp, _ in
            done((resp as? HTTPURLResponse)?.statusCode == 200)
        }.resume()
    }

    func startServerIfNeeded(_ done: @escaping (Bool) -> Void) {
        ping { up in
            if up { DispatchQueue.main.async { done(true) }; return }
            DispatchQueue.main.async {
                guard let py = self.pythonPath(),
                      let res = Bundle.main.resourceURL?.appendingPathComponent("app/server.py") else {
                    done(false); return
                }
                let p = Process()
                p.executableURL = URL(fileURLWithPath: py)
                p.arguments = [res.path, "--no-open"]
                var env = ProcessInfo.processInfo.environment
                let home = FileManager.default.homeDirectoryForCurrentUser.path
                env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:\(home)/.homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
                env["WL_DATA"] = self.dataDir().path
                env["WL_PORT"] = String(PORT)
                env["PYTHONUNBUFFERED"] = "1"
                p.environment = env
                let logURL = self.dataDir().appendingPathComponent("server.log")
                FileManager.default.createFile(atPath: logURL.path, contents: nil)
                if let log = try? FileHandle(forWritingTo: logURL) {
                    p.standardOutput = log
                    p.standardError = log
                }
                do { try p.run() } catch { done(false); return }
                self.server = p
                self.waitForServer(tries: 80, done)
            }
        }
    }

    func waitForServer(tries: Int, _ done: @escaping (Bool) -> Void) {
        ping { up in
            DispatchQueue.main.async {
                if up { done(true) }
                else if tries <= 0 || !(self.server?.isRunning ?? false) { done(false) }
                else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.waitForServer(tries: tries - 1, done) } }
            }
        }
    }

    func showError(_ msg: String) {
        let a = NSAlert()
        a.messageText = "WireLume"
        a.informativeText = msg
        a.alertStyle = .warning
        a.runModal()
        NSApp.terminate(nil)
    }

    // MARK: quitting: save unsaved files first, then stop the server

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitting || web == nil { return .terminateNow }
        quitting = true
        let finish = { [weak self] in
            guard let self = self, !self.replied else { return }
            self.replied = true
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        web.evaluateJavaScript("window.cps ? cps.command('saveAll') : null") { _, _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: finish)
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0, execute: finish)   // never hang on quit
        return .terminateLater
    }

    func applicationWillTerminate(_ note: Notification) {
        if let s = server, s.isRunning { s.terminate() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        window.makeKeyAndOrderFront(nil)
        return true
    }

    // MARK: web view

    // Links with target=_blank open in the default browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.host != "127.0.0.1", url.scheme?.hasPrefix("http") == true {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("document.title") { [weak self] t, _ in
            if let t = t as? String { self?.window.title = t }
        }
    }

    // Messages from the page: clipboard and window title.
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let text = body["copy"] as? String {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(text, forType: .string)
        }
        if let title = body["title"] as? String { window.title = title }
    }

    // MARK: menu

    @objc func cmd(_ sender: NSMenuItem) {
        guard let name = sender.representedObject as? String else { return }
        web.evaluateJavaScript("window.cps && cps.command('\(name)')", completionHandler: nil)
    }

    @objc func reloadPage(_ sender: Any?) { web.reload() }

    func item(_ title: String, _ name: String, _ key: String, _ mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: #selector(cmd(_:)), keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        i.representedObject = name
        i.target = self
        return i
    }

    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem(); main.addItem(appItem)
        let app = NSMenu()
        app.addItem(withTitle: "About WireLume", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(item("Settings…", "settings", ","))
        app.addItem(.separator())
        app.addItem(withTitle: "Hide WireLume", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = app.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        app.addItem(.separator())
        app.addItem(withTitle: "Quit WireLume", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = app

        let fileItem = NSMenuItem(); main.addItem(fileItem)
        let file = NSMenu(title: "File")
        file.addItem(item("New File", "newFile", "n"))
        file.addItem(item("New Folder", "newFolder", "n", [.command, .shift]))
        file.addItem(item("Go to File…", "palette", "p"))
        file.addItem(item("Open Folder…", "openFolder", "o"))
        file.addItem(.separator())
        file.addItem(item("Save", "save", "s"))
        file.addItem(item("Save All", "saveAll", "s", [.command, .option]))
        file.addItem(.separator())
        file.addItem(item("Show in Finder", "reveal", "r", [.command, .shift]))
        file.addItem(.separator())
        file.addItem(item("Close Tab", "closeTab", "w"))
        fileItem.submenu = file

        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit

        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let view = NSMenu(title: "View")
        view.addItem(item("Inputs", "tabInputs", "1"))
        view.addItem(item("Truth Table", "tabTable", "2"))
        view.addItem(item("Waveform", "tabWave", "3"))
        view.addItem(item("Circuit", "tabCircuit", "4"))
        view.addItem(item("Wider Lab Panel", "wide", "e"))
        view.addItem(.separator())
        view.addItem(item("Toggle Explorer", "toggleSide", "b"))
        view.addItem(item("Toggle Console", "toggleConsole", "j"))
        view.addItem(.separator())
        view.addItem(item("Bigger Code", "zoomIn", "="))
        view.addItem(item("Smaller Code", "zoomOut", "-"))
        view.addItem(.separator())
        view.addItem(item("Next Tab", "nextTab", "]", [.command, .shift]))
        view.addItem(item("Previous Tab", "prevTab", "[", [.command, .shift]))
        view.addItem(.separator())
        let rl = view.addItem(withTitle: "Reload", action: #selector(reloadPage(_:)), keyEquivalent: "r")
        rl.target = self
        let fs = view.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        viewItem.submenu = view

        let runItem = NSMenuItem(); main.addItem(runItem)
        let run = NSMenu(title: "Simulate")
        run.addItem(item("Simulate", "run", "\r"))
        run.addItem(.separator())
        run.addItem(item("Previous Change", "prevTime", "["))
        run.addItem(item("Next Change", "nextTime", "]"))
        runItem.submenu = run

        let winItem = NSMenuItem(); main.addItem(winItem)
        let win = NSMenu(title: "Window")
        win.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winItem.submenu = win
        NSApp.windowsMenu = win

        let helpItem = NSMenuItem(); main.addItem(helpItem)
        let help = NSMenu(title: "Help")
        help.addItem(item("WireLume Guide and Shortcuts", "help", "/", [.command, .shift]))
        helpItem.submenu = help
        NSApp.helpMenu = help

        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
