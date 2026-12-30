import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { RootsListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = process.env.PLUGIN_ROOT || path.resolve(__dirname, "..");
const APP_URI = "ui://file-browser/app.html";
const MAX_READ_BYTES = 2 * 1024 * 1024; // 2 MiB safety cap for text editor
const MAX_WALK_ENTRIES = 5000;
const IGNORED_NAMES = new Set([".git", "node_modules", ".DS_Store"]);
const SEARCH_IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  ".turbo",
  ".cache",
  "coverage",
]);
let cachedAppHtml = null;

function getDataDir() {
  const arg = process.argv.find((a) => a.startsWith("--data_dir="));
  if (arg) return arg.slice("--data_dir=".length);
  return process.env.PLUGIN_DATA || path.join(PLUGIN_ROOT, ".data");
}

const DATA_DIR = getDataDir();
const STATE_FILE = path.join(DATA_DIR, "state.json");

const server = new McpServer({
  name: "mcp-file-browser",
  version: "1.0.0",
});

let cachedWorkspaceRoot = null;
let cachedMcpRoots = null;
let lastRootSource = "homedir";

async function refreshMcpRoots() {
  try {
    const clientCaps = server.server.getClientCapabilities?.();
    if (clientCaps && !clientCaps.roots) {
      cachedMcpRoots = [];
      return cachedMcpRoots;
    }
    const rootsResult = await Promise.race([
      server.server.listRoots(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("roots timeout")), 1500)),
    ]);
    const homeDir = path.resolve(os.homedir());
    const pluginDir = path.resolve(PLUGIN_ROOT);
    const fileRoots = (rootsResult?.roots || [])
      .filter((r) => r.uri?.startsWith("file://"))
      .map((r) => path.resolve(fileURLToPath(r.uri)))
      .filter((p) => p !== "/" && p !== pluginDir);
    // Prefer non-homedir project roots first
    const nonHome = fileRoots.filter((p) => p !== homeDir);
    cachedMcpRoots = nonHome.length > 0 ? nonHome : fileRoots;
    return cachedMcpRoots;
  } catch {
    cachedMcpRoots = [];
    return cachedMcpRoots;
  }
}

server.server.oninitialized = () => {
  void refreshMcpRoots();
};

server.server.setNotificationHandler(RootsListChangedNotificationSchema, async () => {
  cachedMcpRoots = null;
  cachedWorkspaceRoot = null;
  await refreshMcpRoots();
});

async function readSavedRoot() {
  try {
    const raw = await fs.readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed?.workspaceRoot && typeof parsed.workspaceRoot === "string") {
      const resolved = path.resolve(parsed.workspaceRoot);
      const stat = await fs.stat(resolved);
      if (stat.isDirectory()) return resolved;
    }
  } catch {
    // No saved root yet
  }
  return null;
}

async function saveRoot(rootPath) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify({ workspaceRoot: rootPath }, null, 2), "utf8");
}

async function getWorkspaceRoot(forceRefresh = false) {
  if (cachedWorkspaceRoot && !forceRefresh) return cachedWorkspaceRoot;

  const homeDir = path.resolve(os.homedir());
  const pluginDir = path.resolve(PLUGIN_ROOT);

  // 1. Use MCP roots/list (retry lazily if empty or not yet fetched)
  if (!cachedMcpRoots || cachedMcpRoots.length === 0 || forceRefresh) {
    await refreshMcpRoots();
  }
  if (cachedMcpRoots && cachedMcpRoots.length > 0) {
    cachedWorkspaceRoot = cachedMcpRoots[0];
    lastRootSource = "roots";
    return cachedWorkspaceRoot;
  }

  // 2. Explicit env var
  if (process.env.WORKSPACE_ROOT) {
    cachedWorkspaceRoot = path.resolve(process.env.WORKSPACE_ROOT);
    lastRootSource = "env";
    return cachedWorkspaceRoot;
  }

  // 3. Process cwd if it's a real workspace (not '/', not plugin dir, and not home dir)
  const cwd = path.resolve(process.cwd());
  if (cwd !== "/" && cwd !== pluginDir && cwd !== homeDir) {
    cachedWorkspaceRoot = cwd;
    lastRootSource = "cwd";
    return cachedWorkspaceRoot;
  }

  // 4. Saved root from previous user selection in the UI
  const saved = await readSavedRoot();
  if (saved) {
    cachedWorkspaceRoot = saved;
    lastRootSource = "saved";
    return cachedWorkspaceRoot;
  }

  // 5. Fallback to os.homedir() instead of '/'
  cachedWorkspaceRoot = homeDir;
  lastRootSource = "homedir";
  return cachedWorkspaceRoot;
}

function resolveSafePath(workspaceRoot, relPath = "") {
  const normalizedRel = (relPath || "").replace(/^[/\\]+/, "");
  const target = path.resolve(workspaceRoot, normalizedRel);
  const rootWithSep = workspaceRoot.endsWith(path.sep) ? workspaceRoot : workspaceRoot + path.sep;
  if (target !== workspaceRoot && !target.startsWith(rootWithSep)) {
    throw new Error(`Access denied: path outside workspace (${relPath})`);
  }
  return target;
}

function guessLanguage(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (base === "dockerfile" || base.startsWith("dockerfile.")) return "dockerfile";
  if (base === "makefile" || base === "gnumakefile") return "shell";
  if (base.startsWith(".env") || base.endsWith(".env")) return "properties";

  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".jsx": "jsx",
    ".json": "json",
    ".jsonc": "json",
    ".html": "html",
    ".htm": "html",
    ".svelte": "html",
    ".vue": "html",
    ".css": "css",
    ".scss": "scss",
    ".less": "css",
    ".md": "markdown",
    ".mdx": "markdown",
    ".py": "python",
    ".sh": "bash",
    ".bash": "bash",
    ".zsh": "zsh",
    ".fish": "shell",
    ".yaml": "yaml",
    ".yml": "yaml",
    ".toml": "toml",
    ".ini": "properties",
    ".conf": "properties",
    ".properties": "properties",
    ".rs": "rust",
    ".go": "go",
    ".mod": "go",
    ".java": "java",
    ".kt": "kotlin",
    ".kts": "kotlin",
    ".c": "c",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".h": "c",
    ".hpp": "cpp",
    ".php": "php",
    ".rb": "ruby",
    ".swift": "swift",
    ".lua": "lua",
    ".r": "r",
    ".ps1": "powershell",
    ".diff": "diff",
    ".patch": "diff",
    ".sql": "sql",
    ".xml": "xml",
    ".svg": "xml",
    ".plist": "xml",
  };
  return map[ext] || "plaintext";
}

async function listDirectory(workspaceRoot, relPath = "") {
  const dirPath = resolveSafePath(workspaceRoot, relPath);
  const dirents = await fs.readdir(dirPath, { withFileTypes: true });

  const entries = [];
  for (const dirent of dirents) {
    if (IGNORED_NAMES.has(dirent.name)) continue;

    let isDir = dirent.isDirectory();
    if (dirent.isSymbolicLink()) {
      try {
        const st = await fs.stat(path.join(dirPath, dirent.name));
        isDir = st.isDirectory();
      } catch {
        continue;
      }
    }

    const entryRelPath = relPath ? path.posix.join(relPath, dirent.name) : dirent.name;
    entries.push({
      name: dirent.name,
      path: entryRelPath,
      type: isDir ? "directory" : "file",
    });
  }

  entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return entries;
}

async function walkWorkspace(workspaceRoot, relDir = "", depth = 0, maxDepth = 8, counter = { count: 0 }) {
  if (depth > maxDepth || counter.count >= MAX_WALK_ENTRIES) return [];
  const entries = await listDirectory(workspaceRoot, relDir);
  const results = [];
  for (const entry of entries) {
    if (counter.count >= MAX_WALK_ENTRIES) break;
    if (entry.type === "directory" && SEARCH_IGNORED_DIRS.has(entry.name)) continue;
    results.push(entry);
    counter.count++;
    if (entry.type === "directory" && depth < maxDepth && counter.count < MAX_WALK_ENTRIES) {
      const sub = await walkWorkspace(workspaceRoot, entry.path, depth + 1, maxDepth, counter);
      results.push(...sub);
    }
  }
  return results;
}

// 1. UI Resource
server.registerResource(
  "File Browser App",
  APP_URI,
  {
    mimeType: RESOURCE_MIME_TYPE,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const customPath = process.env.FILE_BROWSER_APP_HTML;
    if (customPath) {
      const html = await fs.readFile(customPath, "utf8");
      return {
        contents: [{ uri: APP_URI, mimeType: RESOURCE_MIME_TYPE, text: html, _meta: { ui: { prefersBorder: false } } }],
      };
    }
    if (!cachedAppHtml) {
      cachedAppHtml = await fs.readFile(path.join(PLUGIN_ROOT, "assets", "app.html"), "utf8");
    }
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: cachedAppHtml,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  }
);

// 2. Entrypoint tool for aux_pane side panel
server.registerTool(
  "open_file_browser",
  {
    title: "File Browser",
    description: "Open the workspace file browser and code editor in the side pane.",
    inputSchema: {
      path: z.string().optional().describe("Optional initial directory path"),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
        visibility: ["app"],
      },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "File Browser" },
        ],
      },
    },
  },
  async (args = {}) => {
    const workspaceRoot = await getWorkspaceRoot(true);
    const targetRel = args?.path || "";
    const entries = await listDirectory(workspaceRoot, targetRel);
    return {
      content: [
        {
          type: "text",
          text: `Opened File Browser for ${workspaceRoot}`,
        },
      ],
      structuredContent: {
        workspaceRoot,
        workspaceName: path.basename(workspaceRoot) || workspaceRoot,
        rootSource: lastRootSource,
        path: targetRel,
        entries,
      },
    };
  }
);

// 3. App-only tool: set_workspace_root (allows switching & persisting project root from the UI)
server.registerTool(
  "set_workspace_root",
  {
    title: "Set Workspace Root",
    description: "Set the active root folder for the file browser.",
    inputSchema: {
      rootPath: z.string().describe("Absolute or relative directory path to set as root"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ rootPath }) => {
    try {
      const currentRoot = await getWorkspaceRoot();
      const target = path.isAbsolute(rootPath)
        ? path.resolve(rootPath)
        : path.resolve(currentRoot, rootPath);
      const stat = await fs.stat(target);
      if (!stat.isDirectory()) {
        return {
          isError: true,
          content: [{ type: "text", text: `Not a directory: ${target}` }],
        };
      }
      cachedWorkspaceRoot = target;
      lastRootSource = "manual";
      await saveRoot(target);
      const entries = await listDirectory(target, "");
      return {
        content: [{ type: "text", text: `Workspace root set to ${target}` }],
        structuredContent: {
          workspaceRoot: target,
          workspaceName: path.basename(target) || target,
          rootSource: lastRootSource,
          path: "",
          entries,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

// 4. App-only tool: list_files
server.registerTool(
  "list_files",
  {
    title: "List Workspace Files",
    description: "List files and directories at a relative path in the workspace.",
    inputSchema: {
      path: z.string().optional().describe("Relative directory path within workspace"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ path: relPath } = {}) => {
    try {
      const targetRel = relPath || "";
      const shouldRetryRoots = targetRel === "" && lastRootSource === "homedir";
      const workspaceRoot = await getWorkspaceRoot(shouldRetryRoots);
      const entries = await listDirectory(workspaceRoot, targetRel);
      return {
        content: [{ type: "text", text: JSON.stringify(entries) }],
        structuredContent: {
          workspaceRoot,
          workspaceName: path.basename(workspaceRoot) || workspaceRoot,
          rootSource: lastRootSource,
          path: targetRel,
          entries,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

// 5. App-only tool: read_file
server.registerTool(
  "read_file",
  {
    title: "Read Workspace File",
    description: "Read a text/code file from the workspace.",
    inputSchema: {
      path: z.string().describe("Relative file path within workspace"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ path: relPath }) => {
    try {
      const workspaceRoot = await getWorkspaceRoot();
      const fullPath = resolveSafePath(workspaceRoot, relPath);
      const stat = await fs.stat(fullPath);

      if (stat.isDirectory()) {
        return {
          isError: true,
          content: [{ type: "text", text: `Path is a directory: ${relPath}` }],
        };
      }
      if (stat.size > MAX_READ_BYTES) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `File is too large to edit (${(stat.size / 1024 / 1024).toFixed(2)} MiB, max 2 MiB).`,
            },
          ],
        };
      }

      const buf = await fs.readFile(fullPath);
      const sample = buf.subarray(0, 8192);
      if (sample.includes(0)) {
        return {
          isError: true,
          content: [{ type: "text", text: `Cannot open binary file: ${relPath}` }],
        };
      }

      const text = buf.toString("utf8");
      return {
        content: [{ type: "text", text }],
        structuredContent: {
          path: relPath,
          content: text,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          language: guessLanguage(fullPath),
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

// 6. App-only tool: write_file
server.registerTool(
  "write_file",
  {
    title: "Write Workspace File",
    description: "Save edited content to a file in the workspace.",
    inputSchema: {
      path: z.string().describe("Relative file path within workspace"),
      content: z.string().describe("File content to write"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ path: relPath, content }) => {
    try {
      const workspaceRoot = await getWorkspaceRoot();
      const fullPath = resolveSafePath(workspaceRoot, relPath);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, content, "utf8");
      const stat = await fs.stat(fullPath);
      return {
        content: [{ type: "text", text: `Saved ${relPath}` }],
        structuredContent: {
          path: relPath,
          saved: true,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

// 7. App-only tool: search_files (recursive filename filter)
server.registerTool(
  "search_files",
  {
    title: "Search Workspace Filenames",
    description: "Recursively filter files and directories in the workspace by name/path.",
    inputSchema: {
      query: z.string().describe("Substring to match against relative file paths"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ query }) => {
    try {
      const workspaceRoot = await getWorkspaceRoot();
      const q = (query || "").trim().toLowerCase();
      const all = await walkWorkspace(workspaceRoot);
      const matches = q
        ? all.filter((e) => e.path.toLowerCase().includes(q)).slice(0, 300)
        : all.slice(0, 300);
      return {
        content: [{ type: "text", text: JSON.stringify(matches) }],
        structuredContent: {
          query,
          entries: matches,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

// 8. App-only tool: search_in_files (global text search)
server.registerTool(
  "search_in_files",
  {
    title: "Global Text Search",
    description: "Search for text across files in the workspace.",
    inputSchema: {
      query: z.string().describe("Text to search for"),
      caseSensitive: z.boolean().optional().describe("Case-sensitive match"),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ query, caseSensitive = false }) => {
    try {
      const workspaceRoot = await getWorkspaceRoot();
      const q = query || "";
      if (!q) {
        return {
          content: [{ type: "text", text: "[]" }],
          structuredContent: { query: "", results: [] },
        };
      }

      const needle = caseSensitive ? q : q.toLowerCase();
      const all = await walkWorkspace(workspaceRoot);
      const results = [];
      const MAX_RESULTS = 200;
      const MAX_SEARCH_FILE_BYTES = 512 * 1024;

      for (const entry of all) {
        if (entry.type !== "file") continue;
        if (results.length >= MAX_RESULTS) break;

        const fullPath = resolveSafePath(workspaceRoot, entry.path);
        let stat;
        try {
          stat = await fs.stat(fullPath);
        } catch {
          continue;
        }
        if (stat.size > MAX_SEARCH_FILE_BYTES) continue;

        let buf;
        try {
          buf = await fs.readFile(fullPath);
        } catch {
          continue;
        }
        if (buf.subarray(0, 4096).includes(0)) continue;

        const text = buf.toString("utf8");
        const haystack = caseSensitive ? text : text.toLowerCase();
        // Fast pre-check: skip line splitting for files with no match
        if (!haystack.includes(needle)) continue;

        let lineNum = 1;
        let lineStart = 0;
        let matchIdx = haystack.indexOf(needle);
        while (matchIdx !== -1) {
          // Advance lineNum up to matchIdx without allocating an array of all lines
          for (let i = lineStart; i < matchIdx; i++) {
            if (text.charCodeAt(i) === 10) {
              lineNum++;
              lineStart = i + 1;
            }
          }
          const lineEndIdx = text.indexOf("\n", matchIdx);
          const rawLine = lineEndIdx === -1 ? text.slice(lineStart) : text.slice(lineStart, lineEndIdx);
          results.push({
            path: entry.path,
            line: lineNum,
            column: matchIdx - lineStart + 1,
            preview: rawLine.trim().slice(0, 140),
          });
          if (results.length >= MAX_RESULTS) break;
          const nextSearchFrom = lineEndIdx === -1 ? text.length : lineEndIdx + 1;
          matchIdx = haystack.indexOf(needle, nextSearchFrom);
        }
      }

      return {
        content: [{ type: "text", text: JSON.stringify(results) }],
        structuredContent: {
          query: q,
          results,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err.message }],
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal server error:", err);
  process.exit(1);
});
