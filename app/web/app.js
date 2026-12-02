"use strict";
/* WireLume front end: explorer, tabs, editor, lab panel (inputs, truth table, waveform, circuit) and console. */
const $ = (id) => document.getElementById(id);

// --- platform + shortcuts ---
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
// Inside the desktop app Ctrl/Cmd+N and W are free to use. In a browser tab they belong to the
// browser, so the browser build uses Alt for those.
const APP = !!window.cpsNative || new URLSearchParams(location.search).has("app");
const KEYS = {
  run: [["Mod+Enter"], "Simulate the open file"],
  palette: [["Mod+P"], "Go to file: search your folder and open a file"],
  save: [["Mod+S"], "Save now (files also save by themselves a moment after you stop typing)"],
  newFile: [[APP ? "Mod+N" : "Alt+Mod+N"], "New file"],
  closeTab: [[APP ? "Mod+W" : "Alt+W"], "Close the current tab"],
  nextTab: [MAC ? ["Mod+Shift+]"] : ["Ctrl+Tab", "Mod+Shift+]"], "Next tab"],
  prevTab: [MAC ? ["Mod+Shift+["] : ["Ctrl+Shift+Tab", "Mod+Shift+["], "Previous tab"],
  tabInputs: [APP ? ["Mod+1", "Alt+1"] : ["Alt+1"], "Inputs tab"],
  tabTable: [APP ? ["Mod+2", "Alt+2"] : ["Alt+2"], "Truth table tab"],
  tabWave: [APP ? ["Mod+3", "Alt+3"] : ["Alt+3"], "Waveform tab"],
  tabCircuit: [APP ? ["Mod+4", "Alt+4"] : ["Alt+4"], "Circuit tab"],
  prevTime: [APP ? ["Mod+[", "Alt+ArrowLeft"] : ["Alt+ArrowLeft"], "Move the time cursor to the previous change"],
  nextTime: [APP ? ["Mod+]", "Alt+ArrowRight"] : ["Alt+ArrowRight"], "Move the time cursor to the next change"],
  wide: [["Mod+E"], "Make the lab panel wider, or back"],
  copyCode: [["Alt+C"], "Copy the whole file"],
  comment: [["Mod+/"], "Comment or uncomment the selected lines"],
  toggleSide: [["Mod+B"], "Show or hide the file list"],
  toggleConsole: [["Mod+J"], "Show or hide the console"],
  zoomIn: [["Mod+="], "Bigger code"],
  zoomOut: [["Mod+-"], "Smaller code"],
  openFolder: [["Mod+O"], "Open a different folder"],
  settings: [["Mod+,"], "Settings"],
  help: [MAC ? ["Mod+Shift+/", "F1"] : ["F1"], "This guide"],
};
const SYM = MAC ? { Mod: "⌘", Ctrl: "⌃", Shift: "⇧", Alt: "⌥", Enter: "↵", Tab: "⇥", ArrowLeft: "←", ArrowRight: "→" }
  : { Mod: "Ctrl", ArrowLeft: "Left", ArrowRight: "Right" };
function keyLabel(combo) {
  const parts = combo.split(/\+(?!$)/).map((p) => SYM[p] || p);
  return MAC ? parts.join("") : parts.join("+");
}
const keyOf = (id) => keyLabel(KEYS[id][0][0]);
const CODES = { Enter: "Enter", Tab: "Tab", "/": "Slash", ",": "Comma", "=": "Equal", "-": "Minus", "]": "BracketRight",
  "[": "BracketLeft", F1: "F1", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight" };
function matches(e, combo) {
  const parts = combo.split(/\+(?!$)/);
  const key = parts.pop();
  const want = { meta: false, ctrl: false, shift: parts.includes("Shift"), alt: parts.includes("Alt") };
  for (const p of parts) {
    if (p === "Mod") want[MAC ? "meta" : "ctrl"] = true;
    if (p === "Ctrl") want.ctrl = true;
  }
  if (e.metaKey !== want.meta || e.ctrlKey !== want.ctrl || e.shiftKey !== want.shift || e.altKey !== want.alt) return false;
  if (/^\d$/.test(key)) return e.code === "Digit" + key;
  return e.code === (CODES[key] || "Key" + key);
}
const shortcutFor = (e) => Object.keys(KEYS).find((id) => KEYS[id][0].some((c) => matches(e, c)));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const local = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
async function api(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// ================================================================ themes + fonts
const THEMES = {
  "vercel-dark": { name: "Vercel Dark", v: { bg: "#0a0a0a", panel: "#0a0a0a", raised: "#111111", hover: "#1a1a1a", sel: "#232323", line: "#1f1f1f", "line-2": "#2e2e2e", tx: "#ededed", mu: "#a1a1a1", fa: "#707070", ac: "#ededed", acT: "#0a0a0a", focus: "#52a8ff", ok: "#62c073", er: "#ff6166", wa: "#f5a524", k: "#ff4d8d", f: "#c472fb", ty: "#52a8ff", n: "#ff9300", s: "#62c073", c: "#5b5b5b", meta: "#a1a1a1", op: "#ededed", selbg: "rgba(82,168,255,.22)" } },
  "tokyo-night": { name: "Tokyo Night", v: { bg: "#16161e", panel: "#1a1b26", raised: "#1f2335", hover: "#232433", sel: "#2a2e42", line: "#24273a", "line-2": "#33374d", tx: "#c0caf5", mu: "#9aa5ce", fa: "#565f89", ac: "#7aa2f7", acT: "#16161e", focus: "#7aa2f7", ok: "#9ece6a", er: "#f7768e", wa: "#e0af68", k: "#bb9af7", f: "#7aa2f7", ty: "#2ac3de", n: "#ff9e64", s: "#9ece6a", c: "#565f89", meta: "#7dcfff", op: "#89ddff", selbg: "rgba(122,162,247,.22)" } },
  "one-dark": { name: "One Dark Pro", v: { bg: "#21252b", panel: "#282c34", raised: "#2c313a", hover: "#2c313c", sel: "#353b45", line: "#181a1f", "line-2": "#3e4451", tx: "#abb2bf", mu: "#9da5b4", fa: "#636d83", ac: "#61afef", acT: "#21252b", focus: "#61afef", ok: "#98c379", er: "#e06c75", wa: "#e5c07b", k: "#c678dd", f: "#61afef", ty: "#e5c07b", n: "#d19a66", s: "#98c379", c: "#5c6370", meta: "#c678dd", op: "#56b6c2", selbg: "rgba(97,175,239,.2)" } },
  "catppuccin": { name: "Catppuccin", v: { bg: "#181825", panel: "#1e1e2e", raised: "#232336", hover: "#26263a", sel: "#313244", line: "#25253a", "line-2": "#3a3a52", tx: "#cdd6f4", mu: "#a6adc8", fa: "#6c7086", ac: "#cba6f7", acT: "#1e1e2e", focus: "#89b4fa", ok: "#a6e3a1", er: "#f38ba8", wa: "#f9e2af", k: "#cba6f7", f: "#89b4fa", ty: "#f9e2af", n: "#fab387", s: "#a6e3a1", c: "#6c7086", meta: "#f5c2e7", op: "#89dceb", selbg: "rgba(137,180,250,.22)" } },
  "rose-pine": { name: "Rosé Pine", v: { bg: "#191724", panel: "#191724", raised: "#1f1d2e", hover: "#211f30", sel: "#2a283e", line: "#21202e", "line-2": "#2e2b42", tx: "#e0def4", mu: "#908caa", fa: "#6e6a86", ac: "#ebbcba", acT: "#191724", focus: "#9ccfd8", ok: "#9ccfd8", er: "#eb6f92", wa: "#f6c177", k: "#31748f", f: "#ebbcba", ty: "#9ccfd8", n: "#f6c177", s: "#f6c177", c: "#6e6a86", meta: "#c4a7e7", op: "#908caa", selbg: "rgba(156,207,216,.18)" } },
  "github-dark": { name: "GitHub Dark", v: { bg: "#010409", panel: "#0d1117", raised: "#161b22", hover: "#161b22", sel: "#21262d", line: "#21262d", "line-2": "#30363d", tx: "#e6edf3", mu: "#9198a1", fa: "#6e7681", ac: "#238636", acT: "#ffffff", focus: "#4493f8", ok: "#3fb950", er: "#f85149", wa: "#d29922", k: "#ff7b72", f: "#d2a8ff", ty: "#79c0ff", n: "#79c0ff", s: "#a5d6ff", c: "#8b949e", meta: "#ff7b72", op: "#e6edf3", selbg: "rgba(56,139,253,.25)" } },
  "vesper": { name: "Vesper", v: { bg: "#0b0b0b", panel: "#101010", raised: "#161616", hover: "#1a1a1a", sel: "#232323", line: "#1c1c1c", "line-2": "#2c2c2c", tx: "#ffffff", mu: "#a0a0a0", fa: "#6e6e6e", ac: "#ffc799", acT: "#101010", focus: "#ffc799", ok: "#99ffe4", er: "#ff8080", wa: "#ffc799", k: "#a0a0a0", f: "#ffc799", ty: "#ffc799", n: "#ffc799", s: "#99ffe4", c: "#5a5a5a", meta: "#a0a0a0", op: "#a0a0a0", selbg: "rgba(255,199,153,.18)" } },
  "github-light": { name: "GitHub Light", v: { bg: "#f6f8fa", panel: "#ffffff", raised: "#ffffff", hover: "#eff2f5", sel: "#e6eaef", line: "#d8dee4", "line-2": "#c8d1da", tx: "#1f2328", mu: "#59636e", fa: "#818b98", ac: "#1f2328", acT: "#ffffff", focus: "#0969da", ok: "#1a7f37", er: "#cf222e", wa: "#9a6700", k: "#cf222e", f: "#8250df", ty: "#0550ae", n: "#0550ae", s: "#0a3069", c: "#6e7781", meta: "#cf222e", op: "#1f2328", selbg: "rgba(9,105,218,.16)" } },
};
const CODE_FONTS = ["Geist Mono", "JetBrains Mono", "Fira Code", "IBM Plex Mono", "Source Code Pro", "Roboto Mono", "Red Hat Mono", "Martian Mono", "SF Mono (system)"];
const UI_FONTS = { system: MAC ? "SF Pro (system)" : "System font", Geist: "Geist", Inter: "Inter", "DM Sans": "DM Sans", Manrope: "Manrope" };

let settings = { theme: "vercel-dark", codeFont: "Geist Mono", uiFont: "system", fontSize: 14, autosave: true, tl: 2 };
function applySettings() {
  const t = THEMES[settings.theme] || THEMES["vercel-dark"];
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(t.v)) root.setProperty("--" + k, v);
  const monoTail = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  const uiTail = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  root.setProperty("--mono", settings.codeFont === "SF Mono (system)" ? monoTail : `"${settings.codeFont}", ${monoTail}`);
  root.setProperty("--ui", settings.uiFont === "system" ? uiTail : `"${settings.uiFont}", ${uiTail}`);
  root.setProperty("--fs", settings.fontSize + "px");
  document.querySelector('meta[name="viewport"]');
  document.documentElement.style.colorScheme = settings.theme === "github-light" ? "light" : "dark";
  if (window.cm) { cm.refresh(); setTimeout(() => cm.refresh(), 300); }
}

// ================================================================ editor
// Only re-indent a line when you finish typing a closing keyword (end, endcase, else…) or a lone
// closing bracket at the start of it. The stock Verilog mode re-indents on every "(" and "[",
// which makes the line jump while you type an expression.
CodeMirror.extendMode("verilog", {
  electricInput: /^\s*(?:end|endcase|endmodule|endfunction|endtask|endgenerate|endspecify|endprimitive|join|join_any|join_none|else|[)\]}])$/,
});
const cm = CodeMirror($("editor"), {
  mode: "text/x-verilog", theme: "cps", indentUnit: 4, tabSize: 4, indentWithTabs: false,
  lineNumbers: true, matchBrackets: true, autoCloseBrackets: true, styleActiveLine: true,
  gutters: ["cps-marks", "CodeMirror-linenumbers"],
  extraKeys: {
    "Cmd-/": "toggleComment", "Ctrl-/": "toggleComment",
    Tab: (c) => (c.somethingSelected() ? c.indentSelection("add") : c.replaceSelection("    ", "end")),
    "Shift-Tab": (c) => c.indentSelection("subtract"),
  },
});
window.cm = cm;
cm.on("cursorActivity", () => { const p = cm.getCursor(); $("stCursor").textContent = `Ln ${p.line + 1}, Col ${p.ch + 1}`; if (window.highlightCells) highlightCells(); });

// ================================================================ state
let info = {};
let treeData = [];
const expanded = new Set(local.get("cps.expanded", []));
const files = new Map();   // path -> file state
let order = [];            // open tab order
let active = null;         // active path
let running = false;
let lastEvent = 0;
let uid = 1;
const F = () => files.get(active);
const base = (p) => p.split("/").pop();
const dirOf = (p) => p.split("/").slice(0, -1).join("/");

// ================================================================ files: open / close / save
async function openFile(path, { focus = true } = {}) {
  if (!files.has(path)) {
    let j;
    try { j = await api("/api/file?path=" + encodeURIComponent(path)); }
    catch (e) { toast(e.message); return; }
    const doc = CodeMirror.Doc(j.content, /\.(v|sv|vh|svh)$/i.test(path) ? "text/x-verilog" : "text/plain");
    const meta = j.meta || {};
    const f = { path, doc, saved: j.content, meta, res: null, T: 0, tab: null, level: "rtl", stale: false, marks: [] };
    doc.on("change", () => onEdit(f));
    files.set(path, f);
  }
  if (!order.includes(path)) order.push(path);
  activate(path, focus);
}
function activate(path, focus = true) {
  clearCodeValues();
  active = path;
  const f = F();
  if (f) {
    cm.swapDoc(f.doc);
    if (focus) cm.focus();
    expandTo(path);
  }
  $("emptyEd").hidden = !!f;
  renderTabs(); renderCrumbs(); renderTree(); renderLab(); renderConsole(); renderCodeValues();
  saveSession();
}
function closeFile(path) {
  const f = files.get(path);
  if (f && isDirty(f)) saveFile(f);
  files.delete(path);
  const i = order.indexOf(path);
  order = order.filter((p) => p !== path);
  if (active === path) {
    const next = order[Math.min(i, order.length - 1)];
    if (next) activate(next);
    else { active = null; cm.swapDoc(CodeMirror.Doc("")); activate(null, false); }
  } else renderTabs();
  saveSession();
}
const isDirty = (f) => f.doc.getValue() !== f.saved;
let saveTimers = new Map();
function onEdit(f) {
  clearMarks(f);
  if (!f.stale) { f.stale = true; if (f === F()) clearCodeValues(); }
  renderTabs(); renderTreeDirty();
  $("stSave").textContent = "Edited";
  if (settings.autosave) {
    clearTimeout(saveTimers.get(f.path));
    saveTimers.set(f.path, setTimeout(() => saveFile(f), 700));
  }
}
async function saveFile(f, announce) {
  if (!f) return;
  clearTimeout(saveTimers.get(f.path));
  const content = f.doc.getValue();
  try {
    await api("/api/save", { path: f.path, content, meta: metaOf(f) });
    f.saved = content;
    $("stSave").textContent = "Saved";
    if (announce) toast(`Saved ${base(f.path)}`);
  } catch (e) { $("stSave").textContent = "Not saved: " + e.message; }
  renderTabs(); renderTreeDirty();
}
const metaOf = (f) => ({ ...f.meta });
let metaTimer;
function saveMetaSoon() {
  const f = F(); if (!f) return;
  clearTimeout(metaTimer);
  metaTimer = setTimeout(() => api("/api/save", { path: f.path, meta: metaOf(f) }).catch(() => {}), 400);
}
let sessTimer;
function saveSession() {
  clearTimeout(sessTimer);
  sessTimer = setTimeout(() => api("/api/session", { open: order, active }).catch(() => {}), 300);
}

// ================================================================ tabs + crumbs
function renderTabs() {
  const el = $("ftabs");
  el.innerHTML = "";
  for (const p of order) {
    const f = files.get(p);
    const t = document.createElement("div");
    t.className = `ftab${p === active ? " active" : ""}${f && isDirty(f) ? " dirty" : ""}`;
    t.title = p;
    t.innerHTML = `<span>${esc(base(p))}</span><button class="x" title="Close (${esc(keyOf("closeTab"))})"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    t.onclick = (e) => { if (!e.target.closest(".x")) activate(p); };
    t.onauxclick = (e) => { if (e.button === 1) closeFile(p); };
    t.querySelector(".x").onclick = () => closeFile(p);
    el.appendChild(t);
  }
}
function renderCrumbs() {
  const c = $("crumbs");
  const f = F();
  if (!f) { c.innerHTML = `<span class="last">${esc(info.wsName || "WireLume")}</span>`; document.title = "WireLume"; return; }
  const parts = f.path.split("/");
  c.innerHTML = [info.wsName, ...parts].map((s, i, a) => `<span class="${i === a.length - 1 ? "last" : ""}">${esc(s)}</span>`).join('<span class="sep">/</span>');
  document.title = `${base(f.path)} - WireLume`;
}

// ================================================================ explorer tree
const ICON = {
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  dir: '<svg class="ico" viewBox="0 0 24 24"><path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z"/></svg>',
  file: '<svg class="ico" viewBox="0 0 24 24"><path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8L14 3.5z"/><path d="M14 3.5V8h4.5"/></svg>',
};
let pendingInput = null; // {kind:'new-file'|'new-dir'|'rename', dir, path}
function renderTree() {
  const el = $("tree");
  el.innerHTML = "";
  const walk = (items, depth, parent) => {
    if (pendingInput && pendingInput.kind !== "rename" && pendingInput.dir === parent) el.appendChild(inputRow(depth));
    for (const it of items) {
      const row = document.createElement("div");
      row.className = "node" + (it.path === active ? " active" : "") + (it.dir && expanded.has(it.path) ? " open" : "");
      row.style.paddingLeft = 8 + depth * 14 + "px";
      row.dataset.path = it.path;
      row.dataset.dir = it.dir ? "1" : "";
      row.draggable = true;
      if (pendingInput && pendingInput.kind === "rename" && pendingInput.path === it.path) {
        row.innerHTML = (it.dir ? ICON.chev + ICON.dir : `<span style="width:14px"></span>${langBadge(it.name)}`);
        row.appendChild(nameInput(it.name));
      } else {
        const f = files.get(it.path);
        row.innerHTML = it.dir
          ? `${ICON.chev}${ICON.dir}<span class="nm">${esc(it.name)}</span>`
          : `<span style="width:14px"></span>${langBadge(it.name)}<span class="nm">${esc(it.name)}</span>${f && isDirty(f) ? '<span class="dirty"></span>' : ""}`;
      }
      el.appendChild(row);
      if (it.dir && expanded.has(it.path)) walk(it.children, depth + 1, it.path);
    }
  };
  walk(treeData, 0, "");
  if (!treeData.length && !pendingInput) {
    el.innerHTML = `<div class="tree-empty">This folder is empty. Create a file with the button above, or import a problem with Competitive Companion.</div>`;
  }
  const inp = el.querySelector("input");
  if (inp) { inp.focus(); const dot = inp.value.lastIndexOf("."); inp.setSelectionRange(0, dot > 0 && pendingInput.kind !== "new-dir" ? dot : inp.value.length); }
}
function renderTreeDirty() {
  document.querySelectorAll("#tree .node").forEach((n) => {
    const f = files.get(n.dataset.path);
    const has = n.querySelector(".dirty");
    if (f && isDirty(f) && !has) n.insertAdjacentHTML("beforeend", '<span class="dirty"></span>');
    if ((!f || !isDirty(f)) && has) has.remove();
  });
}
const langBadge = (name) => /\.(v|sv)$/i.test(name) ? '<span class="lang">V</span>' : ICON.file;
function inputRow(depth) {
  const row = document.createElement("div");
  row.className = "node";
  row.style.paddingLeft = 8 + depth * 14 + "px";
  row.innerHTML = pendingInput.kind === "new-dir" ? ICON.chev + ICON.dir : `<span style="width:14px"></span><span class="lang">V</span>`;
  row.appendChild(nameInput(pendingInput.kind === "new-dir" ? "" : ""));
  return row;
}
function nameInput(value) {
  const inp = document.createElement("input");
  inp.value = value;
  inp.placeholder = pendingInput.kind === "new-dir" ? "folder name" : "name.v";
  let done = false;
  const finish = async (ok) => {
    if (done) return; done = true;
    const p = pendingInput; pendingInput = null;
    let name = inp.value.trim();
    if (!ok || !name) { renderTree(); return; }
    try {
      if (p.kind === "rename") {
        const to = (dirOf(p.path) ? dirOf(p.path) + "/" : "") + name;
        if (to !== p.path) await renamePath(p.path, to);
        else renderTree();
      } else {
        if (p.kind === "new-file" && !/\.[a-z0-9]+$/i.test(name)) name += ".v";
        const path = (p.dir ? p.dir + "/" : "") + name;
        const j = await api("/api/new", { path, dir: p.kind === "new-dir" });
        treeData = j.tree;
        if (p.kind === "new-dir") { expanded.add(path); persistExpanded(); renderTree(); }
        else { renderTree(); await openFile(path); }
      }
    } catch (e) { toast(e.message); renderTree(); }
  };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
  inp.onblur = () => finish(true);
  inp.onclick = (e) => e.stopPropagation();
  return inp;
}
function startNew(kind, dir) {
  if (dir == null) {
    const f = F();
    dir = f ? dirOf(f.path) : "";
  }
  if (dir) { expanded.add(dir); persistExpanded(); }
  if (document.body.classList.contains("noside")) toggleSide();
  pendingInput = { kind, dir };
  renderTree();
}
function expandTo(path) {
  const parts = path.split("/");
  let changed = false;
  for (let i = 1; i < parts.length; i++) { const d = parts.slice(0, i).join("/"); if (!expanded.has(d)) { expanded.add(d); changed = true; } }
  if (changed) persistExpanded();
}
const persistExpanded = () => local.set("cps.expanded", [...expanded]);
async function refreshTree() { try { treeData = (await api("/api/tree")).tree; } catch {} renderTree(); }

$("tree").addEventListener("click", (e) => {
  const n = e.target.closest(".node"); if (!n || !n.dataset.path) return;
  if (n.dataset.dir) { expanded.has(n.dataset.path) ? expanded.delete(n.dataset.path) : expanded.add(n.dataset.path); persistExpanded(); renderTree(); }
  else openFile(n.dataset.path);
});
$("tree").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const n = e.target.closest(".node");
  const p = n && n.dataset.path;
  const isDir = n && n.dataset.dir;
  const dir = !p ? "" : isDir ? p : dirOf(p);
  const items = [
    ["New file", () => startNew("new-file", dir), keyOf("newFile")],
    ["New folder", () => startNew("new-dir", dir)],
  ];
  if (p) items.push("-",
    ["Rename", () => { pendingInput = { kind: "rename", path: p }; renderTree(); }],
    ["Copy path", () => copyText(info.workspace + "/" + p, "Path copied")],
    ...(info.canReveal ? [[revealLabel(), () => api("/api/reveal", { path: p })]] : []),
    "-", ["Move to trash", () => deletePath(p), null, "danger"]);
  showMenu(e.clientX, e.clientY, items);
});
// drag a file/folder onto a folder to move it
let dragPath = null;
$("tree").addEventListener("dragstart", (e) => { const n = e.target.closest(".node"); dragPath = n && n.dataset.path; e.dataTransfer.effectAllowed = "move"; });
$("tree").addEventListener("dragover", (e) => {
  const n = e.target.closest(".node");
  document.querySelectorAll(".node.drop").forEach((x) => x.classList.remove("drop"));
  if (!dragPath) return;
  e.preventDefault();
  if (n && n.dataset.dir && n.dataset.path !== dragPath) n.classList.add("drop");
});
$("tree").addEventListener("drop", async (e) => {
  e.preventDefault();
  const n = e.target.closest(".node");
  const target = n && n.dataset.dir ? n.dataset.path : (n ? dirOf(n.dataset.path) : "");
  document.querySelectorAll(".node.drop").forEach((x) => x.classList.remove("drop"));
  const src = dragPath; dragPath = null;
  if (!src || target === dirOf(src) || target === src || target.startsWith(src + "/")) return;
  await renamePath(src, (target ? target + "/" : "") + base(src));
  if (target) { expanded.add(target); persistExpanded(); renderTree(); }
});
async function renamePath(from, to) {
  for (const f of files.values()) if ((f.path === from || f.path.startsWith(from + "/")) && isDirty(f)) await saveFile(f);
  try { treeData = (await api("/api/rename", { from, to })).tree; }
  catch (e) { toast(e.message); renderTree(); return; }
  for (const p of [...files.keys()]) {
    if (p === from || p.startsWith(from + "/")) {
      const np = to + p.slice(from.length);
      const f = files.get(p); f.path = np; files.delete(p); files.set(np, f);
      order = order.map((x) => (x === p ? np : x));
      if (active === p) active = np;
    }
  }
  renderTree(); renderTabs(); renderCrumbs(); saveSession();
}
async function deletePath(p) {
  try { treeData = (await api("/api/delete", { path: p })).tree; }
  catch (e) { toast(e.message); return; }
  for (const q of [...files.keys()]) if (q === p || q.startsWith(p + "/")) { files.get(q).saved = files.get(q).doc.getValue(); closeFile(q); }
  renderTree();
  toast(`${base(p)} moved to the trash folder`);
}

// ================================================================ context menu
function showMenu(x, y, items) {
  const m = $("ctx");
  m.innerHTML = "";
  for (const it of items) {
    if (it === "-") { m.insertAdjacentHTML("beforeend", '<div class="msep"></div>'); continue; }
    const [label, fn, key, cls] = it;
    const b = document.createElement("button");
    b.className = "mi" + (cls ? " " + cls : "");
    b.innerHTML = `<span>${esc(label)}</span>${key ? `<kbd>${key}</kbd>` : ""}`;
    b.onclick = () => { hideMenu(); fn(); };
    m.appendChild(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + "px";
  m.style.top = Math.min(y, innerHeight - r.height - 8) + "px";
}
const hideMenu = () => ($("ctx").hidden = true);
addEventListener("mousedown", (e) => { if (!e.target.closest("#ctx")) hideMenu(); });
addEventListener("blur", hideMenu);

// ================================================================ lab: simulate, inputs, truth table, waveform, circuit
const LAB_TABS = ["inputs", "table", "wave", "circuit"];
const R = () => (F() ? F().res : null);
const isHdl = (p) => /\.(v|sv)$/i.test(p || "");

function setTab(tab) {
  const f = F(); if (!f) return;
  f.tab = tab;
  renderLab();
}
document.querySelectorAll(".ltab").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

function renderLab() {
  const f = F();
  const r = f && f.res;
  const tab = (f && f.tab) || "inputs";
  const ok = !!(r && r.ok);
  document.querySelectorAll(".ltab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab && ok));
  document.querySelectorAll(".lpane").forEach((p) => p.classList.toggle("on", ok && p.id === "pane-" + tab));
  const em = $("lempty");
  em.hidden = ok;
  em.classList.toggle("err", !!r && !ok);
  $("tbar").hidden = !ok;
  if (!ok) {
    const [big, small] = !r
      ? [f && !isHdl(f.path) ? "Open a .v file to simulate it" : `Press ${keyOf("run")} to simulate`,
         "The app tests your module, then shows its truth table, its signals over time, and the circuit it turns into."]
      : r.stage === "compile" ? ["The code didn’t compile", `The console shows the line and the reason. Fix it, then press ${keyOf("run")} again.`]
      : r.stage === "stimulus" ? ["Check the input lines", r.message]
      : [r.message || "Simulation failed", "Details are in the console."];
    em.querySelector(".big").textContent = big;
    em.querySelector("p:not(.big)").textContent = small;
    if (r && r.stage === "stimulus") { em.hidden = true; document.querySelectorAll(".lpane").forEach((p) => p.classList.toggle("on", p.id === "pane-inputs")); renderInputs(); }
    return;
  }
  if (tab === "inputs") renderInputs();
  if (tab === "table") renderTable();
  if (tab === "wave") { sizeWave(); drawWave(); }
  if (tab === "circuit") renderCircuit();
  applyTime();
}

// ---------------------------------------------------------------- run
function setStatus(text, cls = "") { const s = $("stLeft"); s.textContent = text; s.className = cls; }
async function simulate() {
  const f = F();
  if (running || !f) return;
  if (!isHdl(f.path)) { toast("Open a .v file to simulate it"); return; }
  running = true;
  $("runBtn").classList.add("busy");
  setStatus("Simulating…");
  if (settings.autosave || isDirty(f)) saveFile(f);
  const dir = dirOf(f.path);
  const overrides = {};
  for (const x of files.values()) if (dirOf(x.path) === dir && isHdl(x.path)) overrides[x.path] = x.doc.getValue();
  let r;
  try {
    r = await api("/api/run", { path: f.path, files: overrides, stimulus: f.meta.stimulus ?? null });
  } catch (e) {
    r = { ok: false, stage: "server", message: "Can't reach the local server. Reopen the app.", log: e.message };
  }
  running = false;
  $("runBtn").classList.remove("busy");
  const first = !f.res || !f.res.ok;
  f.res = r;
  f.stale = false;
  f.circuitKey = null;
  if (r.stimulusDefault && !f.meta.stimulus) { f.meta.stimulus = r.stimulusDefault; saveMetaSoon(); }
  clearMarks(f);
  if (r.ok) {
    f.T = Math.min(f.T ?? 0, r.wave.end || 0);
    if (first || f.T == null) f.T = r.combinational && r.mode === "auto" ? 5 : 0;
    f.view = null;
    if (first) f.tab = r.mode === "auto" && r.combinational ? "table" : "wave";
    const n = r.rows.length;
    const bits = (r.inputs || []).reduce((s, x) => s + ((r.widths || {})[x] || 1), 0);
    const sampled = r.combinational && !r.clock && n < 2 ** bits;
    const what = r.mode === "tb" ? `ran your testbench ${r.tb}` : sampled ? `tested ${n} random input combinations (all ${2 ** bits} would be too many)` : r.combinational && !r.clock ? `tested ${n} input combination${n === 1 ? "" : "s"}` : r.clock ? `simulated ${n} clock cycle${n === 1 ? "" : "s"}` : `simulated ${n} step${n === 1 ? "" : "s"}`;
    setStatus(`${r.top || r.tb}: ${what} in ${r.ms} ms${r.latches.length ? `. ${r.latches.length} latch warning${r.latches.length > 1 ? "s" : ""}` : ""}`, r.latches.length ? "er" : "ok");
    for (const l of r.latches) if (l.file === f.path) mark(f, l.line - 1, "e");
  } else {
    setStatus(r.message || "Simulation failed", "er");
    markErrors(f, r.log || "");
    if (document.body.classList.contains("nocon")) toggleConsole();
  }
  renderConsole(); renderLab(); renderCodeValues();
}

function markErrors(f, log) {
  const re = new RegExp(`${f.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)`, "g");
  let m; const seen = new Set();
  while ((m = re.exec(log))) if (!seen.has(m[1])) { seen.add(m[1]); mark(f, +m[1] - 1, "e"); }
}

// ---------------------------------------------------------------- console
function renderConsole() {
  const f = F();
  const el = $("clog"), sum = $("csum");
  const r = f && f.res;
  if (!r) { el.innerHTML = '<span class="hint">Compile errors, warnings and your $display output show up here.</span>'; sum.textContent = ""; sum.className = "csum"; return; }
  let h = "";
  if (!r.ok) {
    h += `<span class="ln t er">${esc(r.message || "Simulation failed")}</span>`;
    if (r.log) h += `<span class="ln">${linkify(r.log)}</span>`;
    sum.textContent = r.stage === "compile" ? "Compile error" : r.stage === "setup" ? "Setup needed" : "Didn't run";
    sum.className = "csum er";
  } else {
    h += `<span class="ln t">${esc(r.mode === "tb" ? `Ran your testbench ${r.tb}` : `Tested ${r.top} automatically`)} <span class="ok">in ${r.ms} ms</span></span>`;
    for (const l of r.latches) {
      h += `<span class="explain"><b>Latch on <code>${esc(l.signal)}</code></b>, from the block at <span class="loc" data-f="${esc(l.file)}" data-l="${l.line}" data-c="1">${esc(l.file)}:${l.line}</span>.
        Inside <code>always @(*)</code>, some path through the code never assigns <code>${esc(l.signal)}</code>, so the hardware has to remember its old value.
        That memory is a latch, which is rarely what you want. Give <code>${esc(l.signal)}</code> a value on every path: add an <code>else</code>, a <code>default:</code> in the case, or set it once at the top of the block.</span>`;
    }
    for (const w of r.warnings) h += `<span class="ln t wa">Warning</span><span class="ln">${linkify(w)}</span>`;
    if (r.printed && r.printed.trim()) h += `<span class="ln t">Your $display output</span><span class="ln printed">${linkify(r.printed.replace(/\n+$/, ""))}</span>`;
    sum.textContent = r.latches.length ? `${r.latches.length} latch${r.latches.length > 1 ? "es" : ""}` : r.warnings.length ? `${r.warnings.length} warning${r.warnings.length > 1 ? "s" : ""}` : "OK";
    sum.className = "csum " + (r.latches.length ? "er" : "ok");
  }
  el.innerHTML = h;
}
function linkify(text) {
  return esc(text).replace(/([\w./-]+\.s?v):(\d+)(?::(\d+))?/g, (m, file, ln, col) =>
    `<span class="loc" data-f="${file}" data-l="${ln}" data-c="${col || 1}">${m}</span>`);
}
$("clog").addEventListener("click", async (e) => {
  const el = e.target.closest(".loc"); if (!el) return;
  const target = el.dataset.f;
  if (target && target !== active && allFiles().includes(target)) await openFile(target);
  const pos = { line: +el.dataset.l - 1, ch: Math.max(0, +el.dataset.c - 1) };
  cm.setCursor(pos); cm.scrollIntoView(pos, 120); cm.focus();
});
$("clearCon").onclick = () => { $("clog").innerHTML = ""; };

// ---------------------------------------------------------------- inputs tab
function portsHtml(r) {
  if (!r.ports || !r.ports.length) return "";
  return `<div class="ports">${r.ports.map((p) => `<span class="pn">${esc(p.name)}</span><span class="pd">${p.dir}${p.name === r.clock ? ", clock" : ""}</span><span class="pw">${p.width} bit${p.width > 1 ? "s" : ""}</span>`).join("")}</div>`;
}
function renderInputs() {
  const f = F(), r = f.res, el = $("pane-inputs");
  if (!r.ok && r.stage === "stimulus") {
    el.innerHTML = `<div class="inp"><h3 style="color:var(--er)">${esc(r.message)}</h3><textarea class="stim" id="stim" spellcheck="false"></textarea><div class="row-btns"><button class="btn" id="stimRun">Simulate</button><button class="btn ghost" id="stimReset">Reset to example inputs</button></div></div>`;
    const ta = $("stim"); ta.value = f.meta.stimulus || "";
    ta.oninput = () => { f.meta.stimulus = ta.value; saveMetaSoon(); };
    $("stimRun").onclick = simulate; $("stimReset").onclick = () => { f.meta.stimulus = null; saveMetaSoon(); simulate(); };
    return;
  }
  let h = `<div class="inp">`;
  if (r.mode === "tb") {
    h += `<h3>Your testbench drives this design</h3><p><code>${esc(r.tb)}</code> has no ports, so the app runs it as a testbench. Its <code>$display</code> output is in the console, and every signal it touches is in the Waveform tab.</p>`;
    if (r.top) h += `<h3>${esc(r.top)}</h3>${portsHtml(r)}`;
  } else if (r.combinational && !r.clock) {
    const n = r.rows.length;
    h += `<h3>${esc(r.top)} is combinational</h3><p>Its outputs depend only on its inputs, so the app tries all ${n} input combinations by itself. See the Truth table tab.</p>${portsHtml(r)}`;
  } else {
    h += `<h3>${esc(r.top)} ${r.clock ? `is clocked by <code>${esc(r.clock)}</code>` : "has memory"}</h3>
      <p>Write the inputs ${r.clock ? "for each clock cycle" : "for each 10 ns step"}, one line each, then press ${keyOf("run")}. ${r.clock ? "Inputs change on the falling edge, so they're stable at the rising edge." : ""}</p>
      ${portsHtml(r)}
      <textarea class="stim" id="stim" spellcheck="false"></textarea>
      <div class="row-btns"><button class="btn" id="stimRun">Simulate</button><button class="btn ghost" id="stimReset">Reset to example inputs</button></div>`;
  }
  h += `</div>`;
  el.innerHTML = h;
  const ta = $("stim");
  if (ta) {
    ta.value = f.meta.stimulus || "";
    ta.oninput = () => { f.meta.stimulus = ta.value; saveMetaSoon(); };
    ta.onkeydown = (e) => { if (matches(e, "Mod+Enter")) { e.preventDefault(); simulate(); } };
    $("stimRun").onclick = simulate;
    $("stimReset").onclick = () => { f.meta.stimulus = null; saveMetaSoon(); simulate(); };
  }
}

// ---------------------------------------------------------------- value helpers
function valueAt(changes, t) {
  if (!changes || !changes.length) return null;
  let lo = 0, hi = changes.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (changes[m][0] <= t + 1e-9) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? changes[0][1].replace(/./g, "x") : changes[ans][1];
}
function fmtVal(bits, width, radix) {
  if (bits == null) return "";
  if (width === 1) return bits;
  if (/[xz]/.test(bits)) return /^[x]+$/.test(bits) ? "x" : /^[z]+$/.test(bits) ? "z" : bits;
  if (radix === "bin") return bits;
  const v = BigInt("0b" + bits);
  if (radix === "hex") return "0x" + v.toString(16).toUpperCase();
  return v.toString();
}
const radixOf = (f, name, width) => (f.radix && f.radix[name]) || (width > 1 ? "dec" : "bin");

// signals shown for the design (ports first, then internal)
function waveSignals(r) {
  const out = [], seen = new Set();
  const dut = r.wave.dut;
  const order = new Map((r.ports || []).map((p, i) => [p.name, i]));
  for (const s of r.wave.signals) {
    let label;
    if (s.scope === dut) label = s.name;
    else if (s.scope.startsWith(dut + ".")) label = s.scope.slice(dut.length + 1) + "." + s.name;
    else if (r.mode === "tb") label = (s.scope === r.tb ? "" : s.scope.replace(r.tb + ".", "") + ".") + s.name;
    else continue;
    if (seen.has(label)) continue;
    seen.add(label);
    const inDut = s.scope === dut;
    const port = inDut && order.has(s.name);
    out.push({ ...s, label, inDut, rank: r.mode === "tb" && !s.scope.startsWith(dut) ? -1 : port ? order.get(s.name) : 1000 });
  }
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

// ---------------------------------------------------------------- truth table + K-map
function parsedRows(r) {
  const ins = r.inputs || [], outs = r.outputs || [];
  return r.rows.map((line) => {
    const [l, rr] = line.split("|");
    const a = l.trim().split(/\s+/), b = (rr || "").trim().split(/\s+/).filter(Boolean);
    return { k: +a[0], ins: a.slice(1, 1 + ins.length), outs: b.slice(0, outs.length) };
  });
}
function renderTable() {
  const f = F(), r = f.res, el = $("pane-table");
  if (!r.ok) { el.innerHTML = `<div class="inp"><p>Fix the error in the console, then press ${keyOf("run")} again.</p></div>`; return; }
  if (r.mode === "tb" || !r.rows.length) {
    el.innerHTML = `<div class="inp"><p>${r.mode === "tb" ? "The table is built by the automatic test. Open the design file itself (not the testbench) and press " + keyOf("run") + " to see it." : "Nothing to show yet: add input lines in the Inputs tab."}</p></div>`;
    return;
  }
  const comb = r.combinational && !r.clock;
  const radix = f.tradix || "bin";
  const W = r.widths || {};
  const rows = parsedRows(r);
  const fmt = (b, name) => {
    const w = W[name] || b.length;
    return fmtVal(b, w, w === 1 ? "bin" : radix);
  };
  let h = `<div class="tt-wrap"><div class="tt-tools"><span class="hint">${comb ? (rows.length < 2 ** r.inputs.reduce((s, x) => s + (W[x] || 1), 0) ? `${rows.length} random input combinations (too many inputs to list them all)` : `All ${rows.length} input combinations`) : `Outputs after each rising clock edge, ${rows.length} cycles`}. Click a row to see that moment in the other tabs.</span><div class="grow"></div>
    <div class="seg" id="tradix">${["bin", "dec", "hex"].map((x) => `<button data-r="${x}" class="${x === radix ? "on" : ""}">${x}</button>`).join("")}</div></div>
    <table class="tt"><thead><tr><th>${comb ? "#" : "Cycle"}</th>${r.inputs.map((n, i) => `<th class="${i === 0 ? "sep" : ""}">${esc(n)}</th>`).join("")}${r.outputs.map((n, i) => `<th class="${i === 0 ? "sep" : ""}">${esc(n)}</th>`).join("")}</tr></thead><tbody>`;
  for (const row of rows.slice(0, 4096)) {
    h += `<tr data-k="${row.k}"><td class="k">${row.k}</td>${row.ins.map((v, i) => `<td class="${i === 0 ? "sep" : ""}">${fmt(v, r.inputs[i])}</td>`).join("")}${row.outs.map((v, i) => {
      const x = /[xz]/.test(v); const one = !x && (W[r.outputs[i]] || 1) === 1 && v === "1";
      return `<td class="o${i === 0 ? " sep" : ""}${x ? " x" : ""}${one ? " one" : ""}">${fmt(v, r.outputs[i])}</td>`;
    }).join("")}</tr>`;
  }
  h += `</tbody></table>`;
  if (comb) h += kmapHtml(f, r, rows);
  h += `</div>`;
  el.innerHTML = h;
  el.querySelectorAll("#tradix button").forEach((b) => (b.onclick = () => { f.tradix = b.dataset.r; renderTable(); applyTime(); }));
  el.querySelectorAll("tbody tr").forEach((tr) => (tr.onclick = () => setTime(+tr.dataset.k * 10 + (comb ? 5 : 9))));
  const sel = $("kmOut");
  if (sel) sel.onchange = () => { f.kmOut = sel.value; renderTable(); applyTime(); };
}

// input bits (MSB first per port) and output bits for the K-map
function bitNames(names, W) {
  const out = [];
  for (const n of names) { const w = W[n] || 1; for (let i = w - 1; i >= 0; i--) out.push(w > 1 ? `${n}[${i}]` : n); }
  return out;
}
function kmapHtml(f, r, rows) {
  const W = r.widths || {};
  const vars = bitNames(r.inputs, W);
  const outBits = bitNames(r.outputs, W);
  if (!vars.length || vars.length > 6 || !outBits.length) return "";
  const choice = outBits.includes(f.kmOut) ? f.kmOut : outBits[0];
  // value of the chosen output bit for every minterm
  let oi = 0, bitIdx = 0;
  for (const n of r.outputs) { const w = W[n] || 1; for (let i = w - 1; i >= 0; i--) { if ((w > 1 ? `${n}[${i}]` : n) === choice) { oi = r.outputs.indexOf(n); bitIdx = w - 1 - i; } } }
  const ones = [], dont = [];
  for (const row of rows) {
    const m = parseInt(row.ins.join(""), 2);
    const c = (row.outs[oi] || "")[bitIdx];
    if (c === "1") ones.push(m); else if (c !== "0") dont.push(m);
  }
  const sop = minimizeSOP(ones, dont, vars);
  let h = `<div class="kmap-wrap"><div class="kmap-head"><b>Simplified logic</b><select id="kmOut">${outBits.map((b) => `<option ${b === choice ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></div>`;
  if (vars.length >= 2 && vars.length <= 4) h += kmapGrid(vars, ones, dont);
  h += `<div class="sop"><span class="lb">Minimal sum of products (from the truth table)</span>${esc(choice)} = ${esc(sop)}</div></div>`;
  return h;
}
const GRAY = [[0], [0, 1], [0, 1, 3, 2]];
function kmapGrid(vars, ones, dont) {
  const n = vars.length, rb = n >> 1, cb = n - rb;
  const rowsG = GRAY[rb] || [0], colsG = GRAY[cb];
  const lab = (code, bits) => code.toString(2).padStart(bits, "0");
  const rv = vars.slice(0, rb).join(" "), cv = vars.slice(rb).join(" ");
  // the diagonal runs corner to corner; labels sit in opposite triangles, so the cell must be about
  // as wide as both labels side by side for the line to pass between them
  const cw = (rv.length + cv.length) * 6.9 + 48;
  let h = `<table class="km"><tr><th class="corner" style="width:${Math.round(cw)}px;min-width:${Math.round(cw)}px"><span class="cv">${esc(cv)}</span><span class="rv">${esc(rv)}</span></th>${colsG.map((c) => `<th>${lab(c, cb)}</th>`).join("")}</tr>`;
  for (const rc of rowsG) {
    h += `<tr><th>${rb ? lab(rc, rb) : ""}</th>`;
    for (const cc of colsG) {
      const m = (rc << cb) | cc;
      const v = ones.includes(m) ? "1" : dont.includes(m) ? "x" : "0";
      h += `<td class="${v === "1" ? "one" : "zero"}" title="minterm ${m}">${v}</td>`;
    }
    h += `</tr>`;
  }
  return h + `</table>`;
}
// Quine-McCluskey with a greedy cover; plenty for up to 6 variables
function minimizeSOP(ones, dont, vars) {
  const n = vars.length;
  if (!ones.length) return "0";
  if (ones.length + dont.length === 1 << n && ones.length) return "1";
  let terms = [...new Set([...ones, ...dont])].map((m) => ({ v: m, mask: 0, ms: [m] }));
  const primes = [];
  while (terms.length) {
    const next = new Map(), used = new Set();
    for (let i = 0; i < terms.length; i++) for (let j = i + 1; j < terms.length; j++) {
      const a = terms[i], b = terms[j];
      if (a.mask !== b.mask) continue;
      const d = a.v ^ b.v;
      if (d && !(d & (d - 1))) {
        const key = `${a.v & ~d}/${a.mask | d}`;
        if (!next.has(key)) next.set(key, { v: a.v & ~d, mask: a.mask | d, ms: [...new Set([...a.ms, ...b.ms])] });
        used.add(i); used.add(j);
      }
    }
    terms.forEach((t, i) => { if (!used.has(i)) primes.push(t); });
    terms = [...next.values()];
  }
  const need = new Set(ones), chosen = [];
  while (need.size) {
    let best = null, bestCover = -1;
    for (const p of primes) {
      const c = p.ms.filter((m) => need.has(m)).length;
      const lits = n - popcount(p.mask);
      if (c > bestCover || (c === bestCover && best && lits < n - popcount(best.mask))) { best = p; bestCover = c; }
    }
    if (!best || bestCover <= 0) break;
    chosen.push(best); best.ms.forEach((m) => need.delete(m));
  }
  return chosen.map((p) => {
    const lits = [];
    for (let i = 0; i < n; i++) {
      const bit = 1 << (n - 1 - i);
      if (p.mask & bit) continue;
      lits.push((p.v & bit ? "" : "~") + vars[i]);
    }
    return lits.length ? (lits.length > 1 && chosen.length > 1 ? lits.join("·") : lits.join("·")) : "1";
  }).join(" + ");
}
const popcount = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

// ---------------------------------------------------------------- waveform
const WV = { name: 190, row: 30, axis: 28 };
let wctx = null, wDpr = 1;
function sizeWave() {
  const c = $("wcanvas"), box = $("wbox");
  wDpr = window.devicePixelRatio || 1;
  c.width = Math.max(1, box.clientWidth * wDpr); c.height = Math.max(1, box.clientHeight * wDpr);
  wctx = c.getContext("2d");
}
function css(v) { return getComputedStyle(document.documentElement).getPropertyValue("--" + v).trim(); }
function waveView(f) {
  const end = Math.max(1, f.res.wave.end || 1);
  if (!f.view) f.view = { t0: 0, t1: end };
  return f.view;
}
function niceStep(span, px) {
  const raw = span / Math.max(1, px / 90);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}
function drawWave() {
  const f = F(); if (!f || !f.res || !f.res.ok || !wctx) return;
  const r = f.res, ctx = wctx, c = $("wcanvas");
  const W = c.width / wDpr, H = c.height / wDpr;
  ctx.setTransform(wDpr, 0, 0, wDpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const sigs = waveSignals(r);
  f.wsigs = sigs;
  const v = waveView(f);
  const x0 = WV.name, pw = W - x0 - 12;
  const X = (t) => x0 + ((t - v.t0) / (v.t1 - v.t0)) * pw;
  const font = getComputedStyle(document.body).getPropertyValue("--mono") || "monospace";
  const C = { tx: css("tx"), mu: css("mu"), fa: css("fa"), line: css("line"), line2: css("line-2"), ok: css("ok"), er: css("er"), wa: css("wa"), ty: css("ty"), focus: css("focus"), sel: css("sel"), panel: css("panel") };
  // axis
  ctx.font = `11px ${font}`; ctx.textBaseline = "middle";
  const step = niceStep(v.t1 - v.t0, pw);
  ctx.strokeStyle = C.line; ctx.fillStyle = C.fa; ctx.lineWidth = 1;
  for (let t = Math.ceil(v.t0 / step) * step; t <= v.t1 + 1e-9; t += step) {
    const x = Math.round(X(t)) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, WV.axis - 6); ctx.lineTo(x, H); ctx.stroke();
    ctx.fillText(`${+t.toFixed(3)} ns`, x + 4, WV.axis / 2);
  }
  ctx.strokeStyle = C.line2; ctx.beginPath(); ctx.moveTo(0, WV.axis + 0.5); ctx.lineTo(W, WV.axis + 0.5); ctx.stroke();
  const scroll = f.wscroll || 0;
  ctx.save(); ctx.beginPath(); ctx.rect(0, WV.axis + 1, W, H - WV.axis); ctx.clip();
  sigs.forEach((s, i) => {
    const top = WV.axis + 4 + i * WV.row - scroll;
    if (top > H || top + WV.row < WV.axis) return;
    const y1 = top + 7, y0 = top + WV.row - 7, ym = (y0 + y1) / 2;
    // name column
    const rad = radixOf(f, s.label, s.width);
    ctx.fillStyle = s.inDut || r.mode === "tb" ? C.tx : C.mu;
    ctx.font = `12px ${font}`;
    const nm = s.label + (s.width > 1 ? `[${s.width - 1}:0]` : "");
    ctx.fillText(nm.length > 18 ? nm.slice(0, 17) + "…" : nm, 12, ym);
    const cur = fmtVal(valueAt(s.changes, f.T), s.width, rad);
    ctx.fillStyle = cur === "1" ? C.ok : /x|z/.test(cur) ? C.er : C.mu;
    ctx.textAlign = "right"; ctx.fillText(cur.length > 10 ? cur.slice(0, 9) + "…" : cur, x0 - 10, ym); ctx.textAlign = "left";
    ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(0, top + WV.row - 0.5); ctx.lineTo(W, top + WV.row - 0.5); ctx.stroke();
    // trace
    const ch = s.changes; if (!ch.length) return;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, top, pw, WV.row); ctx.clip();
    for (let k = 0; k < ch.length; k++) {
      const ta = ch[k][0], tb = k + 1 < ch.length ? ch[k + 1][0] : Math.max(r.wave.end, ta);
      if (tb < v.t0 || ta > v.t1) continue;
      const xa = Math.max(X(ta), x0 - 2), xb = Math.min(X(tb), x0 + pw + 2);
      const val = ch[k][1];
      if (s.width === 1) {
        if (val === "x" || val === "z") {
          ctx.fillStyle = val === "x" ? C.er + "33" : C.wa + "33"; ctx.fillRect(xa, y1, xb - xa, y0 - y1);
          ctx.strokeStyle = val === "x" ? C.er : C.wa; ctx.beginPath(); ctx.moveTo(xa, ym); ctx.lineTo(xb, ym); ctx.stroke();
        } else {
          const y = val === "1" ? y1 : y0;
          if (val === "1") { ctx.fillStyle = C.ok + "1a"; ctx.fillRect(xa, y1, xb - xa, y0 - y1); }
          ctx.strokeStyle = val === "1" ? C.ok : C.fa; ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (k > 0) { const pv = ch[k - 1][1]; ctx.moveTo(xa, pv === "1" ? y1 : pv === "0" ? y0 : ym); ctx.lineTo(xa, y); } else ctx.moveTo(xa, y);
          ctx.lineTo(xb, y); ctx.stroke(); ctx.lineWidth = 1;
        }
      } else {
        const bad = /[xz]/.test(val);
        const col = bad ? C.er : C.ty;
        const e = Math.min(4, (xb - xa) / 2);
        ctx.strokeStyle = col; ctx.fillStyle = col + "1f"; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(xa, ym); ctx.lineTo(xa + e, y1); ctx.lineTo(xb - e, y1); ctx.lineTo(xb, ym); ctx.lineTo(xb - e, y0); ctx.lineTo(xa + e, y0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
        const text = fmtVal(val, s.width, rad);
        ctx.font = `11.5px ${font}`;
        const tw = ctx.measureText(text).width;
        if (tw + 10 < xb - xa) { ctx.fillStyle = bad ? C.er : C.tx; ctx.fillText(text, Math.max(xa, x0) + Math.min(8, (xb - xa - tw) / 2) + (xa < x0 ? 4 : 0), ym + 0.5); }
      }
    }
    ctx.restore();
  });
  ctx.restore();
  // cursor
  const cx = Math.round(X(f.T)) + 0.5;
  if (cx >= x0 && cx <= x0 + pw) {
    ctx.strokeStyle = C.focus; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, WV.axis); ctx.lineTo(cx, H); ctx.stroke(); ctx.lineWidth = 1;
    const lab = `${+f.T.toFixed(3)} ns`; ctx.font = `11px ${font}`;
    const w = ctx.measureText(lab).width + 10;
    ctx.fillStyle = C.focus; ctx.fillRect(cx - w / 2, 4, w, 18); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText(lab, cx, 13.5); ctx.textAlign = "left";
  }
  ctx.strokeStyle = C.line2; ctx.beginPath(); ctx.moveTo(x0 - 0.5, 0); ctx.lineTo(x0 - 0.5, H); ctx.stroke();
  $("waveHint").textContent = `Drag to move the cursor. ${MAC ? "⌘" : "Ctrl"}+scroll zooms.`;
}
(() => {
  const box = $("wbox");
  let dragging = false;
  const tAt = (e) => {
    const f = F(), v = waveView(f), r = box.getBoundingClientRect();
    const pw = r.width - WV.name - 12;
    return v.t0 + ((e.clientX - r.left - WV.name) / pw) * (v.t1 - v.t0);
  };
  box.addEventListener("mousedown", (e) => {
    const f = F(); if (!f || !f.res || !f.res.ok) return;
    const r = box.getBoundingClientRect();
    if (e.clientX - r.left < WV.name) { // toggle radix on name click
      const i = Math.floor((e.clientY - r.top - WV.axis - 4 + (f.wscroll || 0)) / WV.row);
      const s = (f.wsigs || [])[i];
      if (s && s.width > 1) { f.radix = f.radix || {}; const cur = radixOf(f, s.label, s.width); f.radix[s.label] = { bin: "dec", dec: "hex", hex: "bin" }[cur]; drawWave(); renderCodeValues(); }
      return;
    }
    dragging = true; setTime(snapTime(f, tAt(e), 6 * (waveView(f).t1 - waveView(f).t0) / r.width));
  });
  addEventListener("mousemove", (e) => { if (dragging) { const f = F(); setTime(Math.max(0, Math.min(f.res.wave.end, tAt(e)))); } });
  addEventListener("mouseup", () => (dragging = false));
  box.addEventListener("wheel", (e) => {
    const f = F(); if (!f || !f.res || !f.res.ok) return;
    e.preventDefault();
    const v = waveView(f), span = v.t1 - v.t0, end = Math.max(1, f.res.wave.end);
    if (e.metaKey || e.ctrlKey) {
      const t = tAt(e), k = Math.exp(e.deltaY * 0.01);
      let ns = Math.min(end * 1.05, Math.max(0.5, span * k));
      v.t0 = t - (t - v.t0) * (ns / span); v.t1 = v.t0 + ns;
    } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      const d = ((e.shiftKey ? e.deltaY : e.deltaX) / box.clientWidth) * span;
      v.t0 += d; v.t1 += d;
    } else {
      const max = Math.max(0, (f.wsigs || []).length * WV.row + WV.axis + 20 - box.clientHeight);
      f.wscroll = Math.max(0, Math.min(max, (f.wscroll || 0) + e.deltaY));
    }
    if (v.t0 < 0) { v.t1 -= v.t0; v.t0 = 0; }
    drawWave();
  }, { passive: false });
  const zoom = (k) => { const f = F(); if (!f || !f.res) return; const v = waveView(f), mid = f.T, span = (v.t1 - v.t0) * k; v.t0 = Math.max(0, mid - span / 2); v.t1 = v.t0 + span; drawWave(); };
  $("wZoomIn").onclick = () => zoom(0.5);
  $("wZoomOut").onclick = () => zoom(2);
  $("wFit").onclick = () => { const f = F(); if (f) { f.view = null; drawWave(); } };
  new ResizeObserver(() => { if (F() && F().tab === "wave" && F().res) { sizeWave(); drawWave(); } }).observe(box);
})();
function changeTimes(f) {
  if (f._times && f._timesRes === f.res) return f._times;
  const set = new Set([0]);
  for (const s of waveSignals(f.res)) for (const c of s.changes) set.add(c[0]);
  f._times = [...set].sort((a, b) => a - b); f._timesRes = f.res;
  return f._times;
}
function snapTime(f, t, tol) {
  const ts = changeTimes(f);
  let best = t, bd = tol;
  for (const x of ts) { const d = Math.abs(x - t); if (d < bd) { bd = d; best = x; } }
  return Math.max(0, Math.min(f.res.wave.end, best));
}

// ---------------------------------------------------------------- circuit
async function renderCircuit() {
  const f = F(), r = f.res;
  const stage = $("cstage");
  const level = f.level || "rtl";
  document.querySelectorAll("#levelSeg button").forEach((b) => b.classList.toggle("on", b.dataset.level === level));
  if (!r.ok || !r.circuit || !r.circuit[level]) {
    stage.innerHTML = ""; $("circHint").textContent = r.ok ? "Yosys was not found, so the circuit can't be drawn. See the console." : "";
    f.circuitKey = null; return;
  }
  const key = level + ":" + r.ms + ":" + (r.top || "");
  if (f.circuitKey === key && stage.firstChild) { colorCircuit(); return; }
  f.circuitKey = key;
  const c = r.circuit[level];
  const n = Object.keys(c.cells).length;
  $("circHint").textContent = n > 400 ? `${n} cells: drawing may take a moment…` : `${n} ${level === "rtl" ? "blocks" : "gates and flip-flops"}. Click one to find its code.`;
  stage.innerHTML = "";
  let svg;
  try { svg = await netlistsvg.render(JSON.parse(JSON.stringify(c.netlist))); }
  catch (e) { stage.innerHTML = `<p class="hint" style="padding:20px">Couldn't draw this circuit: ${esc(String(e.message || e))}</p>`; return; }
  if (F() !== f || f.circuitKey !== key) return;
  stage.innerHTML = svg;
  const el = stage.querySelector("svg");
  el.querySelectorAll("style").forEach((s) => s.remove());
  // index wires by the bits they carry
  f.wires = [];
  el.querySelectorAll("[class*='net_']").forEach((w) => {
    const m = /net_([\d,]+)/.exec(w.getAttribute("class"));
    if (m) f.wires.push({ el: w, bits: m[1].split(",") });
  });
  // cells: latches, click to code
  el.querySelectorAll("g[id^='cell_']").forEach((g) => {
    const name = g.id.slice(5);
    const type = c.cells[name] || "";
    if (/latch/i.test(type)) g.classList.add("latch");
    if (!(name in c.cells)) return;
    g.addEventListener("click", (e) => {
      e.stopPropagation();
      const lines = (c.cellLines[name] || []).filter((x) => x.startsWith(f.path + ":")).map((x) => +x.split(":").pop());
      if (!lines.length) { toast(level === "gate" ? "Gates come from the optimizer, so they don't map to one line. Switch to Blocks." : "This block has no single source line"); return; }
      const pos = { line: Math.min(...lines) - 1, ch: 0 };
      cm.setCursor(pos); cm.scrollIntoView(pos, 120); cm.focus(); highlightCells();
    });
  });
  // value labels next to ports
  f.portLabels = [];
  const ns = "http://www.w3.org/2000/svg";
  for (const p of r.ports || []) {
    const g = el.querySelector(`g[id="cell_${CSS.escape(p.name)}"]`);
    if (!g) continue;
    const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute("transform") || "");
    if (!m) continue;
    const w = +(g.getAttribute("s:width") || 30), h = +(g.getAttribute("s:height") || 20);
    const t = document.createElementNS(ns, "text");
    t.setAttribute("class", "pval");
    const isIn = p.dir === "input";
    t.setAttribute("x", isIn ? +m[1] - 6 : +m[1] + w + 6);
    t.setAttribute("y", +m[2] + h / 2 + 4);
    t.setAttribute("text-anchor", isIn ? "end" : "start");
    el.appendChild(t);
    f.portLabels.push({ el: t, port: p });
  }
  fitCircuit();
  colorCircuit(); highlightCells();
}
document.querySelectorAll("#levelSeg button").forEach((b) => (b.onclick = () => { const f = F(); if (!f) return; f.level = b.dataset.level; renderCircuit(); }));
function colorCircuit() {
  const f = F(); if (!f || !f.res || !f.res.ok || !f.wires) return;
  const level = f.level || "rtl";
  const bits = (f.res.circuit[level] || {}).bits || {};
  const T = f.T || 0;
  const bv = (b) => (b === "0" || b === "1" ? b : valueAt(bits[b], T) ?? "?");
  for (const w of f.wires) {
    w.el.classList.remove("v0", "v1", "vx", "vbus");
    if (w.bits.length === 1) {
      const v = bv(w.bits[0]);
      w.el.classList.add(v === "1" ? "v1" : v === "0" ? "v0" : v === "?" ? "v0" : "vx");
    } else {
      const vs = w.bits.map(bv);
      w.el.classList.add(vs.some((v) => v === "x" || v === "z") ? "vx" : "vbus");
    }
  }
  const sigs = f.res.wave.signals.filter((s) => s.scope === f.res.wave.dut);
  for (const { el, port } of f.portLabels || []) {
    const s = sigs.find((x) => x.name === port.name);
    const val = s ? valueAt(s.changes, T) : null;
    const txt = val == null ? "" : fmtVal(val, port.width, radixOf(f, port.name, port.width));
    el.textContent = txt;
    el.setAttribute("class", "pval " + (port.width > 1 ? (/[xz]/.test(txt) ? "x" : "bus") : txt === "1" ? "one" : txt === "0" ? "zero" : "x"));
  }
}
function highlightCells() {
  const f = F(); if (!f || !f.res || !f.res.ok || (f.tab !== "circuit")) return;
  const c = f.res.circuit && f.res.circuit[f.level || "rtl"]; if (!c) return;
  const line = cm.getCursor().line + 1;
  const key = `${f.path}:${line}`;
  document.querySelectorAll("#cstage g[id^='cell_']").forEach((g) => {
    const lines = c.cellLines[g.id.slice(5)] || [];
    g.classList.toggle("hl", lines.includes(key));
  });
}
// pan + zoom
function cview(f) { if (!f.cv) f.cv = { x: 20, y: 20, k: 1 }; return f.cv; }
function applyCview() { const f = F(); if (!f) return; const v = cview(f); $("cstage").style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; }
function fitCircuit() {
  const f = F(); const svg = $("cstage").querySelector("svg"); if (!f || !svg) return;
  const box = $("cbox"), w = +svg.getAttribute("width"), h = +svg.getAttribute("height");
  const k = Math.min(2.2, Math.max(0.15, Math.min((box.clientWidth - 120) / w, (box.clientHeight - 60) / h)));
  f.cv = { k, x: (box.clientWidth - w * k) / 2 + 30, y: Math.max(20, (box.clientHeight - h * k) / 2) };
  applyCview();
}
$("cFit").onclick = fitCircuit;
(() => {
  const box = $("cbox");
  let drag = null;
  box.addEventListener("mousedown", (e) => { if (e.target.closest("g[id^='cell_']")) return; const f = F(); if (!f) return; const v = cview(f); drag = { x: e.clientX - v.x, y: e.clientY - v.y }; box.classList.add("drag"); });
  addEventListener("mousemove", (e) => { if (!drag) return; const v = cview(F()); v.x = e.clientX - drag.x; v.y = e.clientY - drag.y; applyCview(); });
  addEventListener("mouseup", () => { drag = null; box.classList.remove("drag"); });
  box.addEventListener("wheel", (e) => {
    const f = F(); if (!f) return; e.preventDefault();
    const v = cview(f), r = box.getBoundingClientRect();
    if (e.metaKey || e.ctrlKey || !e.deltaX) {
      const k2 = Math.min(6, Math.max(0.08, v.k * Math.exp(-e.deltaY * 0.0022)));
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      v.x = mx - (mx - v.x) * (k2 / v.k); v.y = my - (my - v.y) * (k2 / v.k); v.k = k2;
    } else { v.x -= e.deltaX; v.y -= e.deltaY; }
    applyCview();
  }, { passive: false });
})();

// ---------------------------------------------------------------- time
function setTime(t) {
  const f = F(); if (!f || !f.res || !f.res.ok) return;
  f.T = Math.max(0, Math.min(f.res.wave.end, t));
  applyTime();
}
function applyTime() {
  const f = F(); if (!f || !f.res || !f.res.ok) return;
  const r = f.res, T = f.T || 0, end = r.wave.end || 0;
  const sl = $("tSlider"); sl.max = end; sl.value = T;
  const step = Math.floor(T / 10);
  const comb = r.combinational && !r.clock;
  $("tLabel").textContent = `t = ${+T.toFixed(3)} ns` + (r.mode === "auto" && r.rows.length ? (comb ? `, row ${Math.min(step, r.rows.length - 1)}` : r.clock ? `, cycle ${step}` : `, step ${step}`) : "");
  if (f.tab === "wave") drawWave();
  if (f.tab === "circuit") colorCircuit();
  if (f.tab === "table") {
    let curRow = null;
    document.querySelectorAll("#pane-table tbody tr").forEach((tr) => { const on = +tr.dataset.k === step; tr.classList.toggle("cur", on); if (on) curRow = tr; });
    if (curRow) curRow.scrollIntoView({ block: "nearest" });
  }
  updateCodeValues();
}
$("tSlider").addEventListener("input", (e) => { const f = F(); if (f) setTime(snapTime(f, +e.target.value, (f.res.wave.end || 1) / 200)); });
function stepTime(dir) {
  const f = F(); if (!f || !f.res || !f.res.ok) return;
  const ts = changeTimes(f), T = f.T || 0;
  const nx = dir > 0 ? ts.find((t) => t > T + 1e-9) : [...ts].reverse().find((t) => t < T - 1e-9);
  if (nx != null) setTime(nx);
}
$("tPrev").onclick = () => stepTime(-1);
$("tNext").onclick = () => stepTime(1);

// ---------------------------------------------------------------- values next to the code
let codeWidgets = [];
function clearCodeValues() { codeWidgets.forEach((w) => w.mark.clear()); codeWidgets = []; }
function renderCodeValues() {
  clearCodeValues();
  const f = F(); if (!f || !f.res || !f.res.ok || f.stale) return;
  const r = f.res;
  const sigs = r.wave.signals.filter((s) => s.scope === r.wave.dut);
  if (!sigs.length) return;
  // the stale copy is gone; edits since the run hide these until the next run
  const mod = (r.modules || []).find((m) => m.name === r.top);
  if (!mod || mod.file !== f.path) return;
  const byName = new Map(sigs.map((s) => [s.name, s]));
  const lines = f.doc.getValue().split("\n");
  // signals assigned on many lines (big case statements) only get a value on their declaration
  const assignCount = new Map();
  for (const text of lines) {
    const re0 = /\b([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)?(<=|=)(?!=)/g; let m0;
    const seen0 = new Set();
    while ((m0 = re0.exec(text.replace(/\/\/.*$/, "")))) if (byName.has(m0[1]) && !seen0.has(m0[1])) { seen0.add(m0[1]); assignCount.set(m0[1], (assignCount.get(m0[1]) || 0) + 1); }
  }
  lines.forEach((text, i) => {
    const code = text.replace(/\/\/.*$/, "");
    const names = [];
    const re = /(?:\bassign\s+)?\b([A-Za-z_]\w*)\s*(?:\[[^\]]*\]\s*)?(<=|=)(?!=)/g;
    let m;
    while ((m = re.exec(code))) if (byName.has(m[1]) && !names.includes(m[1]) && (assignCount.get(m[1]) || 0) <= 3) names.push(m[1]);
    const d = /^\s*(input|output|inout)\b/.test(code) || /^\s*(reg|wire)\b/.test(code);
    if (d && !names.length) {
      for (const w of code.replace(/\[[^\]]*\]/g, " ").split(/[\s,;()]+/)) if (byName.has(w) && !names.includes(w)) names.push(w);
    }
    if (!names.length) return;
    const span = document.createElement("span");
    span.className = "cm-val";
    const mark = f.doc.setBookmark({ line: i, ch: text.length }, { widget: span, insertLeft: true });
    codeWidgets.push({ mark, span, items: names.slice(0, 4).map((n) => byName.get(n)) });
  });
  updateCodeValues();
}
function updateCodeValues() {
  const f = F(); if (!f || !f.res || !f.res.ok) return;
  const T = f.T || 0;
  for (const w of codeWidgets) {
    const parts = w.items.map((s) => {
      const v = fmtVal(valueAt(s.changes, T), s.width, radixOf(f, s.name, s.width));
      return { s, v };
    });
    w.span.className = "cm-val" + (parts.length === 1 && parts[0].v === "1" ? " one" : parts.some((p) => /x|z/.test(p.v)) ? " x" : "");
    w.span.innerHTML = parts.map(({ s, v }) => `${esc(s.name)} = <b>${esc(v)}</b>`).join("&nbsp;&nbsp;");
  }
}

function mark(f, line, cls) {
  if (line < 0 || line >= f.doc.lineCount()) return;
  f.marks.push(f.doc.addLineClass(line, "background", cls === "e" ? "line-error" : "line-warn"));
  const g = document.createElement("span"); g.className = "gm " + cls;
  if (f === F()) cm.setGutterMarker(line, "cps-marks", g);
}
function clearMarks(f) {
  if (!f || !f.marks.length) return;
  f.marks.forEach((h) => f.doc.removeLineClass(h, "background"));
  f.marks = [];
  if (f === F()) cm.clearGutter("cps-marks");
}

// ================================================================ quick open
let palItems = [], palSel = 0;
const allFiles = () => { const out = []; const w = (xs) => xs.forEach((x) => (x.dir ? w(x.children) : out.push(x.path))); w(treeData); return out; };
function openPalette() {
  $("palette").hidden = false; $("palInput").value = ""; palSel = 0; renderPalette(); $("palInput").focus();
}
const closePalette = () => { $("palette").hidden = true; if (F()) cm.focus(); };
function fuzzy(q, s) {
  let i = 0, score = 0, out = "", last = -2;
  const ls = s.toLowerCase();
  for (let j = 0; j < s.length; j++) {
    if (i < q.length && ls[j] === q[i]) { score += j === last + 1 ? 3 : 1; last = j; i++; out += `<mark>${esc(s[j])}</mark>`; }
    else out += esc(s[j]);
  }
  return i === q.length ? { score: score - s.length * 0.01, html: out } : null;
}
function renderPalette() {
  const q = $("palInput").value.trim().toLowerCase();
  const recent = local.get("cps.recent", []);
  palItems = allFiles().map((p) => {
    if (!q) return { p, score: recent.includes(p) ? 100 - recent.indexOf(p) : 0, html: esc(base(p)) };
    const m = fuzzy(q, base(p)) || fuzzy(q, p);
    return m && { p, score: m.score, html: fuzzy(q, base(p)) ? m.html : esc(base(p)) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 60);
  const raw = $("palInput").value.trim();
  if (raw && !allFiles().some((p) => p.toLowerCase() === raw.toLowerCase() || base(p).toLowerCase() === raw.toLowerCase()))
    palItems.push({ create: raw });
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  const list = $("palList");
  list.innerHTML = palItems.length ? "" : '<div class="pal-empty">No files yet. Type a name to create one.</div>';
  palItems.forEach((it, i) => {
    const d = document.createElement("div");
    d.className = "prow" + (i === palSel ? " sel" : "");
    d.innerHTML = it.create
      ? `<span class="lang">＋</span><span class="nm">Create ${esc(/\.[a-z0-9]+$/i.test(it.create) ? it.create : it.create + ".v")}</span>`
      : `${langBadge(base(it.p))}<span class="nm">${it.html}</span><span class="dir">${esc(dirOf(it.p))}</span>`;
    d.onmousemove = () => { if (palSel !== i) { palSel = i; renderPalette(); } };
    d.onclick = () => choosePalette(i);
    list.appendChild(d);
  });
  list.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
}
async function choosePalette(i) {
  const it = palItems[i]; if (!it) return;
  closePalette();
  if (it.create) {
    let path = it.create.replace(/^\/+/, "");
    if (!/\.[a-z0-9]+$/i.test(path)) path += ".v";
    try { treeData = (await api("/api/new", { path })).tree; await openFile(path); }
    catch (e) { toast(e.message); }
  } else openFile(it.p);
}
$("openPalette").onclick = openPalette;
$("palInput").addEventListener("input", () => { palSel = 0; renderPalette(); });
$("palInput").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); renderPalette(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); palSel = Math.max(0, palSel - 1); renderPalette(); }
  else if (e.key === "Enter") { e.preventDefault(); choosePalette(palSel); }
  else if (e.key === "Escape") closePalette();
});
$("palette").addEventListener("mousedown", (e) => { if (e.target.id === "palette") closePalette(); });
function trackRecent(p) { const r = local.get("cps.recent", []).filter((x) => x !== p); r.unshift(p); local.set("cps.recent", r.slice(0, 30)); }

// ================================================================ settings
function openSettings() {
  const sw = $("swatches");
  sw.innerHTML = "";
  for (const [id, t] of Object.entries(THEMES)) {
    const v = t.v;
    const b = document.createElement("button");
    b.className = "sw" + (settings.theme === id ? " on" : "");
    b.innerHTML = `<div class="pv" style="background:${v.panel};color:${v.tx}"><span style="color:${v.k}">int</span> <span style="color:${v.f}">main</span>() {\n  <span style="color:${v.ty}">cout</span> << <span style="color:${v.s}">"ok"</span>;</div><span class="lb">${t.name}</span>`;
    b.onclick = () => { setSetting("theme", id); openSettings(); };
    sw.appendChild(b);
  }
  const cf = $("codeFont"); cf.innerHTML = CODE_FONTS.map((x) => `<option ${x === settings.codeFont ? "selected" : ""}>${x}</option>`).join("");
  const uf = $("uiFont"); uf.innerHTML = Object.entries(UI_FONTS).map(([k, x]) => `<option value="${k}" ${k === settings.uiFont ? "selected" : ""}>${x}</option>`).join("");
  $("fontSize").value = settings.fontSize; $("fontSizeVal").textContent = settings.fontSize + " px";
  $("autosave").checked = settings.autosave;
  $("wsPath").textContent = info.workspace; $("wsPath").title = info.workspace;
  $("settings").hidden = false;
}
function setSetting(k, v) { settings[k] = v; applySettings(); api("/api/settings", { [k]: v }).catch(() => {}); }
$("settingsBtn").onclick = openSettings;
$("closeSet").onclick = () => ($("settings").hidden = true);
$("settings").addEventListener("mousedown", (e) => { if (e.target.id === "settings") $("settings").hidden = true; });
$("codeFont").onchange = (e) => setSetting("codeFont", e.target.value);
$("uiFont").onchange = (e) => setSetting("uiFont", e.target.value);
$("fontSize").oninput = (e) => { $("fontSizeVal").textContent = e.target.value + " px"; setSetting("fontSize", +e.target.value); };
$("autosave").onchange = (e) => setSetting("autosave", e.target.checked);
async function changeWorkspace() {
  if (!info.canReveal) { toast("The folder picker needs macOS or Windows"); return; }
  for (const f of files.values()) if (isDirty(f)) await saveFile(f);
  const j = await api("/api/workspace", { choose: true }).catch((e) => ({ error: e.message }));
  if (j.cancelled || j.error) { if (j.error) toast(j.error); return; }
  info.workspace = j.workspace; info.wsName = base(j.workspace);
  treeData = j.tree; files.clear(); order = []; active = null;
  $("wsName").textContent = info.wsName; $("wsName").title = info.workspace; $("wsPath").textContent = info.workspace;
  cm.swapDoc(CodeMirror.Doc("")); activate(null, false);
  toast(`Opened ${info.wsName}`);
}
$("changeWs").onclick = changeWorkspace;
$("changeWs2").onclick = changeWorkspace;
$("revealWs").onclick = () => api("/api/reveal", { path: "" });

// ================================================================ layout: sidebar, splits, console
function toggleSide() { document.body.classList.toggle("noside"); local.set("cps.noside", document.body.classList.contains("noside")); cm.refresh(); }
function toggleConsole() { document.body.classList.toggle("nocon"); local.set("cps.nocon", document.body.classList.contains("nocon")); cm.refresh(); }
$("toggleSide").onclick = toggleSide;
$("toggleCon").onclick = toggleConsole;
function drag(handle, onMove) {
  handle.addEventListener("mousedown", (e) => {
    e.preventDefault(); handle.classList.add("drag");
    const mv = (ev) => { onMove(ev); cm.refresh(); };
    const up = () => { handle.classList.remove("drag"); removeEventListener("mousemove", mv); removeEventListener("mouseup", up); };
    addEventListener("mousemove", mv); addEventListener("mouseup", up);
  });
}
(() => {
  const sw = local.get("cps.sideW", 240), iow = local.get("cps.labW", null), ch = local.get("cps.conH", 150);
  document.documentElement.style.setProperty("--side-w", sw + "px");
  if (iow) $("lab").style.width = iow + "px";
  $("console").style.height = ch + "px";
  if (local.get("cps.noside", false)) document.body.classList.add("noside");
  if (local.get("cps.nocon", false)) document.body.classList.add("nocon");
  drag($("sgrip"), (e) => { const w = Math.min(420, Math.max(170, e.clientX)); document.documentElement.style.setProperty("--side-w", w + "px"); local.set("cps.sideW", w); });
  drag($("vgrip"), (e) => { document.body.classList.remove("wide"); const w = Math.min(innerWidth * 0.8, Math.max(320, innerWidth - e.clientX)); $("lab").style.width = w + "px"; local.set("cps.labW", Math.round(w)); });
  drag($("conGrip"), (e) => { document.body.classList.remove("nocon"); const h = Math.min(innerHeight * 0.6, Math.max(70, innerHeight - 26 - e.clientY)); $("console").style.height = h + "px"; local.set("cps.conH", Math.round(h)); });
})();

// ================================================================ misc actions
async function copyText(text, msg) {
  const nat = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.cps;
  if (nat) { nat.postMessage({ copy: text }); toast(msg); return; }
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast("Couldn't copy"); }
}
$("copyBtn").onclick = () => { const f = F(); if (f) copyText(f.doc.getValue(), "Code copied"); };
$("runBtn").onclick = () => simulate();
$("expandLab").onclick = toggleWide;
function toggleWide() { document.body.classList.toggle("wide"); local.set("cps.wide", document.body.classList.contains("wide")); cm.refresh(); }
$("newFileBtn").onclick = () => startNew("new-file", "");
$("newDirBtn").onclick = () => startNew("new-dir", "");
$("refreshBtn").onclick = refreshTree;
$("emptyNew").onclick = () => startNew("new-file", "");

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2400);
}

// --- labels that depend on the platform ---
function revealLabel() {
  return info.platform === "win" ? "Show in Explorer" : "Show in Finder";
}
function applyKeyLabels() {
  const tips = { toggleSide: "toggleSide", openPalette: "palette", copyBtn: "copyCode", settingsBtn: "settings",
    runBtn: "run", newFileBtn: "newFile", toggleCon: "toggleConsole", helpBtn: "help", expandLab: "wide",
    tPrev: "prevTime", tNext: "nextTime" };
  for (const [el, id] of Object.entries(tips)) {
    const n = $(el); if (!n) continue;
    n.dataset.tip = n.dataset.tip || n.title;
    n.title = `${n.dataset.tip} (${keyOf(id)})`;
  }
  for (const k of document.querySelectorAll("kbd[data-key]")) k.textContent = keyOf(k.dataset.key);
  $("wZoomOut").title = `Zoom out (${MAC ? "⌘" : "Ctrl"}+scroll)`;
}

// --- guide (F1) ---
function buildHelp() {
  const rows = Object.entries(KEYS).map(([, [combos, what]]) =>
    `<tr><td>${what}</td><td>${combos.map((c) => `<kbd>${esc(keyLabel(c))}</kbd>`).join(" ")}</td></tr>`).join("");
  const run = keyOf("run");
  $("helpBody").innerHTML = `
    <h3>What WireLume does</h3>
    <p>Write a Verilog module, press ${run}, and WireLume shows how it behaves: a truth table, the signals over time, and the circuit Yosys turns it into. You don't have to write a testbench. WireLume reads the module's ports and writes one for you.</p>
    <p>It simulates the file that is open. If the file has several modules, the last one that no other module in the file uses is the one tested. The other <code>.v</code> files in the same folder are compiled with it, so a module can use modules from its neighbours (example 03 does this).</p>

    <h3>Inputs</h3>
    <p>For a <b>combinational</b> module (outputs depend only on the inputs), WireLume tries every input combination by itself and the Inputs tab only lists the ports. With more than 12 input bits there are too many combinations, so it tries 256 random ones instead.</p>
    <p>For a module with a <b>clock</b> or with memory, you write the inputs in the Inputs tab: one line per clock cycle (or per 10&nbsp;ns step without a clock), values in the order of the columns named in the first comment line. Values can be written as <code>1</code>, <code>13</code>, <code>0b1101</code>, <code>0xD</code> or <code>4'b1101</code>. A reset input is held active for the first cycles. The clock is generated for you, and inputs change on its falling edge, so they are stable at the rising edge. Your lines are saved with the file. <i>Reset to example inputs</i> brings back the generated ones.</p>

    <h3>Truth table and waveform</h3>
    <p>The truth table has one row per combination, or one per cycle for a clocked module. The waveform shows every signal, including the ones inside the module. Drag on it to move the time cursor; ${keyOf("prevTime")} and ${keyOf("nextTime")} jump to the previous or next change. ${MAC ? "⌘" : "Ctrl"}+scroll zooms. Click a signal name to switch between binary, decimal and hex.</p>
    <p>The slider under the panel is the same time cursor. Moving it also updates the values written on the wires in the Circuit tab.</p>

    <h3>Circuit</h3>
    <p><b>Blocks</b> shows the circuit at word level: adders, multiplexers, comparators and registers, with your submodules as boxes. <b>Gates</b> flattens everything into AND, OR, XOR, NOT, multiplexers and flip-flops, which is close to what a chip would contain. Each wire shows its value at the time cursor. Scroll to zoom, drag to pan, <i>Fit</i> to see everything.</p>

    <h3>Latch warnings</h3>
    <p>If an <code>always @(*)</code> block doesn't give a signal a value on every path (an <code>if</code> without <code>else</code>, a <code>case</code> without <code>default</code>), the hardware has to remember the old value, which makes a latch. That is almost always a mistake. WireLume marks the line in red and explains how to fix it. Example 09 shows one.</p>

    <h3>Your own testbench</h3>
    <p>A module with no ports is treated as a testbench and run as written. Its <code>$display</code> output appears in the console and every signal it touches is in the waveform. Example 10 shows the pattern. <code>$dumpfile</code> and <code>$dumpvars</code> are not needed; WireLume records everything itself.</p>

    <h3>Errors</h3>
    <p>When the code doesn't compile, the console shows Icarus Verilog's message with the file and line, and the line is marked in the editor. Click the location in the console to jump to it.</p>

    <h3>Files</h3>
    <p>Your files live in <code>${esc(info.workspace || "")}</code>. They save on their own. Deleted files go to a <code>.trash</code> folder inside it instead of being erased. Input lines and other per-file settings are kept in a <code>.wirelume</code> folder next to them. The <code>examples</code> folder holds ten small designs, from logic gates to a state machine; edit them freely.</p>

    <h3>Shortcuts</h3>
    <table class="keys">${rows}</table>`;
}
function toggleHelp() {
  const h = $("help");
  h.hidden = !h.hidden;
  if (!h.hidden) $("helpBody").scrollTop = 0;
}
$("helpBtn").onclick = toggleHelp;
$("closeHelp").onclick = () => ($("help").hidden = true);
$("help").addEventListener("mousedown", (e) => { if (e.target.id === "help") $("help").hidden = true; });

// Shortcuts the Mac menu bar already handles (see macos/main.swift).
const MENU_KEYS = new Set(["run", "palette", "save", "newFile", "closeTab", "nextTab", "prevTab", "tabInputs", "tabTable",
  "tabWave", "tabCircuit", "prevTime", "nextTime", "wide", "toggleSide", "toggleConsole", "zoomIn", "zoomOut", "openFolder",
  "settings", "help"]);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!$("help").hidden) { $("help").hidden = true; return; }
    if (!$("settings").hidden) { $("settings").hidden = true; return; }
    hideMenu();
  }
  const id = shortcutFor(e);
  if (!id || id === "comment") return; // comment is handled by the editor
  if (window.cpsNative && e.metaKey && MENU_KEYS.has(id)) return;
  const overlay = !$("palette").hidden || !$("settings").hidden || !$("help").hidden;
  if (overlay && !["palette", "settings", "help", "run", "save"].includes(id)) return;
  if (id === "openFolder" && !APP) return; // leave Ctrl+O / ⌘O to the browser
  e.preventDefault();
  window.cps.command(id);
});

addEventListener("pagehide", () => {
  for (const f of files.values()) if (isDirty(f)) {
    try { navigator.sendBeacon("/api/save", JSON.stringify({ path: f.path, content: f.doc.getValue(), meta: metaOf(f) })); } catch {}
  }
  try { navigator.sendBeacon("/api/session", JSON.stringify({ open: order, active })); } catch {}
  try { navigator.sendBeacon("/api/bye", "{}"); } catch {}
});
const _activate = activate;
activate = function (p, focus) { if (p) trackRecent(p); return _activate(p, focus); };

// ================================================================ commands (keyboard and the Mac menu bar)
window.cps = {
  command(name) {
    const f = F();
    const C = {
      newFile: () => startNew("new-file"),
      newFolder: () => startNew("new-dir"),
      palette: () => ($("palette").hidden ? openPalette() : closePalette()),
      openFolder: changeWorkspace,
      save: () => saveFile(f, true),
      saveAll: () => Promise.all([...files.values()].filter(isDirty).map((x) => saveFile(x))),
      reveal: () => api("/api/reveal", { path: f ? f.path : "" }),
      help: toggleHelp,
      copyCode: () => $("copyBtn").click(),
      closeTab: () => active && closeFile(active),
      settings: openSettings,
      toggleSide, toggleConsole,
      zoomIn: () => setSetting("fontSize", Math.min(24, settings.fontSize + 1)),
      zoomOut: () => setSetting("fontSize", Math.max(10, settings.fontSize - 1)),
      nextTab: () => order.length > 1 && activate(order[(order.indexOf(active) + 1) % order.length]),
      prevTab: () => order.length > 1 && activate(order[(order.indexOf(active) - 1 + order.length) % order.length]),
      run: () => simulate(),
      wide: toggleWide,
      tabInputs: () => setTab("inputs"), tabTable: () => setTab("table"), tabWave: () => setTab("wave"), tabCircuit: () => setTab("circuit"),
      prevTime: () => stepTime(-1), nextTime: () => stepTime(1),
    };
    return C[name] ? C[name]() : null;
  },
};
// keep the native window title in sync
new MutationObserver(() => {
  const h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.cps;
  if (h) h.postMessage({ title: document.title });
}).observe(document.querySelector("title"), { childList: true });

// ================================================================ boot
(async function boot() {
  info = await api("/api/info");
  info.wsName = base(info.workspace);
  settings = { ...settings, ...info.settings };
  applySettings();
  treeData = info.tree;
  $("wsName").textContent = info.wsName; $("wsName").title = info.workspace;
  $("revealWs").hidden = !info.canReveal;
  $("revealWs").textContent = revealLabel();
  if (window.cpsNative) document.body.classList.add("native");
  applyKeyLabels();
  buildHelp();
  const t = info.tools || {};
  const missing = ["iverilog", "yosys"].filter((x) => !t[x]);
  $("stCompiler").textContent = missing.length ? `Not found: ${missing.join(", ")}` : "Icarus Verilog + Yosys";
  $("stCompiler").title = [t.iverilog, t.yosys].filter(Boolean).join("\n");
  if (local.get("cps.wide", false)) document.body.classList.add("wide");
  const sess = info.session || {};
  const all = new Set(allFiles());
  for (const p of (sess.open || []).filter((p) => all.has(p))) await openFile(p, { focus: false });
  if (sess.active && files.has(sess.active)) activate(sess.active);
  else if (!order.length) {
    const first = ["examples/01_gates/gates.v", ...all][0];
    if (all.has(first)) await openFile(first);
    else if (!all.size) { treeData = (await api("/api/new", { path: "top.v" })).tree; await openFile("top.v"); }
    else activate(null, false);
  }
  renderTree();
})();
