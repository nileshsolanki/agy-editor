# agy-editor

**A lightweight, editable file browser and code editor for Google Antigravity's side pane.**

Antigravity already gives you a read-only file viewer, web browser, markdown preview, terminal, and a host of other features that make it a joy to work in. **agy-editor** fills the one small gap: it's a very lightweight editor right inside the Antigravity side pane so you don't have to leave Antigravity for quick edits like `.env` / `.dev.vars`, config tweaks, or small code changes.

![agy-editor running alongside Antigravity](docs/demo.gif)

---

## Install

### Quick Install with `npx` (Recommended)

Requires **Node.js ≥ 18**. Run:

```bash
npx github:nileshsolanki/agy-editor
```

Then:
1. Restart **Antigravity** (or refresh MCP servers from **MCP Servers** settings).
2. Click the **`+`** menu in the side pane and select **File Browser**.

### Alternative: `git clone`

```bash
git clone https://github.com/nileshsolanki/agy-editor.git ~/.gemini/config/plugins/mcp-file-browser
```

To update later, re-run `npx github:nileshsolanki/agy-editor` (or `git -C ~/.gemini/config/plugins/mcp-file-browser pull`).

---

## Features

| Feature | Details |
| --- | --- |
| **Respects Antigravity Theme** | Automatically adapts to your selected Antigravity light/dark theme and host CSS variables (`--color-background-*`, `--color-text-*`, `--font-sans`, `--font-mono`). |
| **Right-Hand File Tree** | Lazy-loaded, collapsible workspace tree with Antigravity-style SVG file & folder icons, hidden scrollbars (supports both vertical and horizontal scrolling), and a quick folder path bar/switcher. |
| **Multi-Tab CodeMirror 6 Editor** | Open multiple files in tabs, each keeping its own undo/redo history (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`), cursor & scroll position, unsaved dot (`●`), and `Cmd/Ctrl+S` save. |
| **In-File Find & Replace** | Built-in `Cmd/Ctrl+F` search & replace bar styled to match Antigravity. |
| **Filter & Global Search** | **Files** tab recursively filters filenames (`Filter files...`); **Search** tab runs workspace-wide text search (`Aa` case toggle) and jumps straight to the matching line. |
| **Wide Syntax Highlighting** | Go, Shell (`bash`/`zsh`/`sh`), TypeScript/TSX, JavaScript/JSX, Python, Rust, C/C++, Java, Kotlin, Swift, Ruby, PHP, Lua, R, PowerShell, SQL, HTML/Vue/Svelte, CSS/SCSS, JSON, YAML, TOML, Dockerfile, `.env`/`.ini`/`.properties`, Markdown, XML/SVG, and Diff. |
| **Zero Model Context Clutter** | All file-listing, read, write, and search tools are marked `visibility: ["app"]`, keeping them hidden from the agent's context. |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl + S` | Save active file |
| `Cmd/Ctrl + F` | Open Find & Replace in active file |
| `Cmd/Ctrl + Z` | Undo |
| `Cmd/Ctrl + Shift + Z` | Redo |
| `Tab` / `Shift + Tab` | Indent / Outdent |

---

## Building from Source

The repository ships pre-bundled (`dist/server.mjs` and `assets/app.html`) so `npx` / `git clone` users don't need to install dependencies. To modify and rebuild:

```bash
npm install
npm run build
```

`npm run build` runs `build.mjs` (via `esbuild`) to bundle:
- `src/client.ts` + CodeMirror 6 + `@modelcontextprotocol/ext-apps` → `assets/app.html`
- `src/server.mjs` + `@modelcontextprotocol/sdk` → `dist/server.mjs`

---

## License

MIT
