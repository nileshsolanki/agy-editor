<p align="left">
  <img src="assets/logo.svg?v=2" alt="agy-editor icon" width="40" height="40" align="left" />
  <h1>&nbsp; agy-editor ✏️</h1>
</p>

<br clear="left" />

> **A tiny, snappy file browser & code editor that lives right inside Google Antigravity's side pane.**

Antigravity already spoils us with a read-only file viewer, web browser, markdown preview, terminal, and a whole bunch of other goodies that make us love the app. 🚀

**agy-editor** is a super lightweight editor for those moments when you just want to tweak `.env` / `.dev.vars`, fix a config typo, or edit a few lines of code **without** alt-tabbing out to another IDE. 🛋️✨

![agy-editor running alongside Antigravity](docs/demo.gif)

---

## ⚡ Quick Install

### 1-Liner with `npx` (Recommended)

Make sure you have **Node.js ≥ 18**, then run:

```bash
npx github:nileshsolanki/agy-editor
```

Then:
1. Restart **Antigravity** (or hit refresh in **MCP Servers** settings) 🔄
2. Click **`+`** in the side pane → **File Browser** 🎉

### Alternative: `git clone`

```bash
git clone https://github.com/nileshsolanki/agy-editor.git ~/.gemini/config/plugins/mcp-file-browser
```

To update later, just run `npx github:nileshsolanki/agy-editor` again (or `git -C ~/.gemini/config/plugins/mcp-file-browser pull`).

---

## ✨ What's Inside

| Feature | Why It's Nice |
| --- | --- |
| 🎨 **Respects Antigravity Theme** | Automatically follows your selected Antigravity light/dark theme and host CSS tokens (`--color-background-*`, `--color-text-*`, `--font-sans`, `--font-mono`). |
| 🗂️ **Right-Hand File Tree** | Lazy-loaded, collapsible workspace tree with crisp SVG icons, hidden scrollbars (vertical + horizontal scroll!), and a quick folder path switcher. |
| 📑 **Multi-Tab CodeMirror 6 Editor** | Open multiple files in tabs, each with its own undo/redo history (`Cmd/Ctrl+Z`), cursor & scroll position, unsaved dot (`●`), and `Cmd/Ctrl+S` save. |
| 🔍 **Sleek In-File Find & Replace** | Built-in `Cmd/Ctrl+F` search & replace bar styled to blend right into Antigravity. |
| 🧭 **Filter & Global Search** | **Files** tab filters filenames on the fly (`Filter files...`); **Search** tab greps across your workspace (`Aa` case toggle) and jumps straight to the line. |
| 🌈 **25+ Languages Highlighted** | Go, Shell (`bash`/`zsh`/`sh`), TypeScript/TSX, JavaScript/JSX, Python, Rust, C/C++, Java, Kotlin, Swift, Ruby, PHP, Lua, R, PowerShell, SQL, HTML/Vue/Svelte, CSS/SCSS, JSON, YAML, TOML, Dockerfile, `.env`/`.ini`, Markdown, XML/SVG, and Diff. |
| 🤫 **Zero Model Context Clutter** | Every file-listing, read, write, and search tool uses `visibility: ["app"]`, so it never bloats your agent's context window. |

---

## ⌨️ Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl + S` | 💾 Save active file |
| `Cmd/Ctrl + F` | 🔍 Find & Replace in active file |
| `Cmd/Ctrl + Z` | ↩️ Undo |
| `Cmd/Ctrl + Shift + Z` | ↪️ Redo |
| `Tab` / `Shift + Tab` | ⇥ Indent / Outdent |

---

## 🛠️ Hacking on It

Everything ships pre-bundled (`dist/server.mjs` and `assets/app.html`) so `npx` / `git clone` users don't have to install anything. If you want to customize it:

```bash
npm install
npm run build
```

`npm run build` uses `esbuild` via `build.mjs` to pack:
- `src/client.ts` + CodeMirror 6 + `@modelcontextprotocol/ext-apps` → `assets/app.html`
- `src/server.mjs` + `@modelcontextprotocol/sdk` → `dist/server.mjs`

---

## 📄 License

MIT — go wild! 🎉
