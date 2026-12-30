# MCP File Browser for Antigravity

A lightweight, zero-context-clutter **MCP App** side-panel plugin (`aux_pane`) for **Google Antigravity** that gives you a collapsible workspace file tree, filename filtering, global text search, multi-tab code editor, and syntax highlighting — right inside the Antigravity side pane.

![MCP File Browser Demo](docs/demo.gif)

## Features

- **Right-Hand Collapsible File Tree**: Lazy-loaded directory tree with Antigravity-style SVG file & folder icons, hidden scrollbars (supports both vertical and horizontal scrolling), and a quick folder path switcher (`↑` / path bar / `↗` pin-as-root).
- **Multi-Tab CodeMirror 6 Editor**:
  - Per-tab undo/redo history (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`), cursor & scroll position preservation, unsaved indicator (`●`), and `Cmd/Ctrl+S` save.
  - Built-in sleek **Find & Replace** (`Cmd/Ctrl+F`).
  - Automatic light & dark theme integration matching your selected Antigravity theme.
- **Filter & Global Search**:
  - **Files tab**: Recursively filter workspace filenames/paths as you type.
  - **Search tab**: Global text search across workspace files with case-sensitive toggle (`Aa`) and click-to-jump to the exact line.
- **Wide Language Support**: Go, Shell (`bash`/`zsh`/`sh`), TypeScript/TSX, JavaScript/JSX, Python, Rust, C/C++, Java, Kotlin, Swift, Ruby, PHP, Lua, R, PowerShell, SQL, HTML/Vue/Svelte, CSS/SCSS, JSON, YAML, TOML, Dockerfile, `.env`/`.ini`/`.properties`, Markdown, XML/SVG, and Diff.
- **Zero Model Context Clutter**: Every file-listing, read, write, and search tool is marked `visibility: ["app"]`, so the model's tool list stays completely clean.

---

## Installation

### Prerequisites

- **Node.js ≥ 18** (`node` available in `PATH`, `nvm`, `Homebrew`, `volta`, or `fnm`)
- **Google Antigravity**

### 1-Step Install (Pre-bundled, No `npm install` Required)

Clone directly into your Antigravity plugins directory:

```bash
git clone https://github.com/nileshsolanki/mcp-file-browser.git ~/.gemini/config/plugins/mcp-file-browser
```

Then:
1. Restart **Antigravity** (or refresh MCP servers from **MCP Servers** settings).
2. Click the **`+`** menu in the side pane and select **File Browser**.

### Updating

```bash
git -C ~/.gemini/config/plugins/mcp-file-browser pull
```

Then restart the `mcp-file-browser` server in **MCP Servers** settings.

---

## Development & Building from Source

If you want to modify the UI or server:

```bash
cd ~/.gemini/config/plugins/mcp-file-browser
npm install
npm run build
```

`npm run build` runs `build.mjs`, which:
1. Bundles `src/client.ts` + CodeMirror 6 + `@modelcontextprotocol/ext-apps` into a single self-contained `assets/app.html` (required by Antigravity's strict `default-src 'none'` iframe CSP).
2. Bundles `src/server.mjs` + `@modelcontextprotocol/sdk` into `dist/server.mjs` so end users don't need `node_modules`.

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

## Architecture

```text
mcp-file-browser/
├── plugin.json             # Antigravity plugin manifest
├── mcp_config.json         # MCP server launcher config
├── bin/tasks-server        # Portable Node.js launcher
├── dist/server.mjs         # Bundled MCP server (zero runtime deps)
├── assets/app.html         # Self-contained MCP App HTML UI
├── src/
│   ├── server.mjs          # MCP server (roots/list, app-only file/search tools)
│   ├── client.ts           # CodeMirror 6 + @modelcontextprotocol/ext-apps UI
│   └── app.template.html   # HTML shell & theme-aware CSS
└── build.mjs               # esbuild single-file bundler
```

### App-Only MCP Tools (`visibility: ["app"]`)

| Tool | Purpose |
| --- | --- |
| `open_file_browser` | `aux_pane` entrypoint (`ui://file-browser/app.html`) |
| `list_files` | Lazy-load directory contents |
| `read_file` | Read UTF-8 text/code file (2 MiB cap, binary detection) |
| `write_file` | Save edited file to disk |
| `set_workspace_root` | Switch and persist active root folder |
| `search_files` | Recursive filename/path filter |
| `search_in_files` | Global text search across workspace files |

All file operations validate paths against the active root directory to prevent path traversal.

---

## License

MIT
