import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { basicSetup } from "codemirror";
import { EditorState, Compartment, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { python } from "@codemirror/lang-python";
import { markdown } from "@codemirror/lang-markdown";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import { go } from "@codemirror/lang-go";
import { rust } from "@codemirror/lang-rust";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { php } from "@codemirror/lang-php";
import { StreamLanguage } from "@codemirror/language";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { kotlin } from "@codemirror/legacy-modes/mode/clike";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { r } from "@codemirror/legacy-modes/mode/r";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { oneDark } from "@codemirror/theme-one-dark";

interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory";
}

interface ListResult {
  workspaceRoot?: string;
  workspaceName?: string;
  rootSource?: string;
  path?: string;
  entries?: FileEntry[];
}

interface ReadResult {
  path: string;
  content: string;
  size: number;
  mtimeMs: number;
  language: string;
}

interface SearchHit {
  path: string;
  line: number;
  column: number;
  preview: string;
}

interface TabState {
  path: string;
  name: string;
  language: string;
  savedContent: string;
  editorState: EditorState;
  scrollTop: number;
  scrollLeft: number;
}

const app = new App({ name: "File Browser", version: "1.0.0" }, {});

// State
let workspaceName = "Workspace";
let workspaceRoot = "";
let lastRootSource = "";
const rootEntries: FileEntry[] = [];
const childrenByPath = new Map<string, FileEntry[]>();
const expandedDirs = new Set<string>();
const loadingDirs = new Set<string>();

let sidebarMode: "files" | "search" = "files";
let filterQuery = "";
let filteredEntries: FileEntry[] = [];
let globalSearchQuery = "";
let globalCaseSensitive = false;
let globalSearchHits: SearchHit[] = [];
let searchDebounce: number | null = null;
let searchSeq = 0;

const openTabs: TabState[] = [];
let activeFilePath: string | null = null;
let lastRenderedDirty: boolean | null = null;
let isSaving = false;
let isDarkTheme = false;
let treeCollapsed = false;

// DOM elements
const sidebarEl = document.getElementById("sidebar") as HTMLElement;
const toggleSidebarBtn = document.getElementById("toggleSidebarBtn") as HTMLButtonElement;
const workspaceTitleEl = document.getElementById("workspaceTitle") as HTMLElement;
const rootPathInputEl = document.getElementById("rootPathInput") as HTMLInputElement;
const rootPathGoBtn = document.getElementById("rootPathGoBtn") as HTMLButtonElement;
const upDirBtn = document.getElementById("upDirBtn") as HTMLButtonElement;
const refreshBtn = document.getElementById("refreshBtn") as HTMLButtonElement;
const tabFilesBtn = document.getElementById("tabFilesBtn") as HTMLButtonElement;
const tabSearchBtn = document.getElementById("tabSearchBtn") as HTMLButtonElement;
const sidebarSearchInput = document.getElementById("sidebarSearchInput") as HTMLInputElement;
const caseBtn = document.getElementById("caseBtn") as HTMLButtonElement;
const clearSearchBtn = document.getElementById("clearSearchBtn") as HTMLButtonElement;
const treeContainerEl = document.getElementById("treeContainer") as HTMLElement;

const tabsBarEl = document.getElementById("tabsBar") as HTMLElement;
const filePathEl = document.getElementById("filePath") as HTMLElement;
const dirtyDotEl = document.getElementById("dirtyDot") as HTMLElement;
const langBadgeEl = document.getElementById("langBadge") as HTMLElement;
const findToggleBtn = document.getElementById("findToggleBtn") as HTMLButtonElement;
const saveBtn = document.getElementById("saveBtn") as HTMLButtonElement;
const editorHostEl = document.getElementById("editorHost") as HTMLElement;
const statusEl = document.getElementById("status") as HTMLElement;
const cursorPosEl = document.getElementById("cursorPos") as HTMLElement;

// CodeMirror 6 setup
const languageCompartment = new Compartment();
const themeCompartment = new Compartment();
const editableCompartment = new Compartment();

function getLanguageExtension(lang: string): Extension {
  switch (lang) {
    case "javascript":
      return javascript({ jsx: true });
    case "typescript":
    case "tsx":
      return javascript({ typescript: true, jsx: lang === "tsx" });
    case "jsx":
      return javascript({ jsx: true });
    case "json":
      return json();
    case "html":
      return html();
    case "css":
    case "scss":
      return css();
    case "python":
      return python();
    case "markdown":
      return markdown();
    case "sql":
      return sql();
    case "xml":
      return xml();
    case "yaml":
      return yaml();
    case "go":
      return go();
    case "rust":
      return rust();
    case "c":
    case "cpp":
      return cpp();
    case "java":
      return java();
    case "php":
      return php();
    case "bash":
    case "zsh":
    case "shell":
      return StreamLanguage.define(shell);
    case "toml":
      return StreamLanguage.define(toml);
    case "dockerfile":
      return StreamLanguage.define(dockerFile);
    case "ruby":
      return StreamLanguage.define(ruby);
    case "kotlin":
      return StreamLanguage.define(kotlin);
    case "swift":
      return StreamLanguage.define(swift);
    case "lua":
      return StreamLanguage.define(lua);
    case "r":
      return StreamLanguage.define(r);
    case "powershell":
      return StreamLanguage.define(powerShell);
    case "diff":
      return StreamLanguage.define(diff);
    case "properties":
      return StreamLanguage.define(properties);
    default:
      return [];
  }
}

const hostEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--color-background-primary, #ffffff)",
    color: "var(--color-text-primary, #1f2328)",
  },
  ".cm-content": {
    caretColor: "var(--color-text-primary, #1f2328)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--color-text-primary, #1f2328)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--color-background-secondary, #f8f9fa)",
    color: "var(--color-text-tertiary, #8c959f)",
    borderRight: "1px solid var(--color-border-primary, #e1e4e8)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--color-background-tertiary, #eef1f4)",
    color: "var(--color-text-primary, #1f2328)",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in srgb, var(--color-background-tertiary, #eef1f4) 45%, transparent)",
  },
});

function getEditorThemeExtension(): Extension {
  return isDarkTheme ? [oneDark, hostEditorTheme] : hostEditorTheme;
}

function buildEditorExtensions(language: string, editable: boolean): Extension[] {
  return [
    basicSetup,
    keymap.of([
      {
        key: "Mod-s",
        run: () => {
          void saveCurrentFile();
          return true;
        },
      },
      indentWithTab,
    ]),
    languageCompartment.of(getLanguageExtension(language)),
    themeCompartment.of(getEditorThemeExtension()),
    editableCompartment.of(EditorView.editable.of(editable)),
    EditorView.updateListener.of((update) => {
      const activeTab = getActiveTab();
      if (activeTab) {
        activeTab.editorState = update.state;
      }
      if (update.docChanged) {
        updateDirtyState();
      }
      if (update.selectionSet || update.docChanged) {
        updateCursorPos();
      }
    }),
  ];
}

const emptyEditorState = EditorState.create({
  doc: "Select a file from the folder tree on the right...",
  extensions: buildEditorExtensions("plaintext", false),
});

const editorView = new EditorView({
  state: emptyEditorState,
  parent: editorHostEl,
});

function getActiveTab(): TabState | undefined {
  return openTabs.find((t) => t.path === activeFilePath);
}

// Antigravity-style clean outline SVG icons matching the file viewer
function getFolderIconSvg(name: string, isOpen: boolean): string {
  const lower = name.toLowerCase();
  const basePath = isOpen
    ? `<path d="M1.5 3.75A1.25 1.25 0 012.75 2.5h2.9l1.2 1.25h6.4a1.25 1.25 0 011.25 1.25v1.25H2.4a1 1 0 00-.96.73L1.5 6.8V3.75z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M1.5 6.5h12.8l-1.15 5.75a1 1 0 01-.98.8H2.45a1 1 0 01-.98-1.2l.03-5.35z" fill="none" stroke="currentColor" stroke-width="1.2"/>`
    : `<path d="M1.75 3A1.25 1.25 0 013 1.75h2.9l1.2 1.5h6.15A1.25 1.25 0 0114.5 4.5v7.75a1.25 1.25 0 01-1.25 1.25H3A1.25 1.25 0 011.75 12.25V3z" fill="none" stroke="currentColor" stroke-width="1.2"/>`;

  let badge = "";
  if (lower === ".git") {
    badge = `<circle cx="12.5" cy="11.5" r="2.5" fill="#e05d44"/>`;
  } else if (lower === "node_modules") {
    badge = `<circle cx="12.5" cy="11.5" r="2.5" fill="#3fb950"/>`;
  } else if (lower === "public") {
    badge = `<circle cx="12.5" cy="11.5" r="2.3" fill="#ffffff" stroke="#8957e5" stroke-width="1.3"/>`;
  } else if (lower === "scripts" || lower === "tests" || lower === "test" || lower === "src") {
    badge = `<rect x="8.5" y="8" width="7" height="6" rx="1" fill="#ffffff" stroke="currentColor" stroke-width="0.9"/><text x="12" y="12.3" text-anchor="middle" font-size="4.4" font-family="ui-monospace,monospace" fill="#6e7781">&lt;/&gt;</text>`;
  }

  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${basePath}${badge}</svg>`;
}

function getFileIconSvg(fileName: string): string {
  const lower = fileName.toLowerCase();
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".")) : "";

  if (lower === ".gitignore" || lower === ".gitattributes" || lower === ".gitmodules") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 1.5L14.5 8 8 14.5 1.5 8 8 1.5z" fill="#e06c59"/><circle cx="8" cy="5.5" r="1.1" fill="#fff"/><circle cx="8" cy="10.5" r="1.1" fill="#fff"/><circle cx="10.5" cy="8" r="1.1" fill="#fff"/><path d="M8 5.5v5M8 6.5l2.5 1.5" stroke="#fff" stroke-width="1.1"/></svg>`;
  }

  if (lower === "package.json" || lower === "package-lock.json" || ext === ".js" || ext === ".mjs" || ext === ".cjs" || ext === ".jsx") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 1.5L13.5 4.7v6.6L8 14.5l-5.5-3.2V4.7L8 1.5z" fill="none" stroke="#39a594" stroke-width="1.3"/><text x="8" y="10.2" text-anchor="middle" font-size="6" font-weight="700" font-family="system-ui,sans-serif" fill="#39a594">JS</text></svg>`;
  }

  if (ext === ".ts" || ext === ".tsx" || lower.startsWith("tsconfig")) {
    const gear = lower.startsWith("tsconfig")
      ? `<circle cx="12.5" cy="12" r="2.2" fill="#57606a"/><circle cx="12.5" cy="12" r="0.8" fill="#fff"/>`
      : "";
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="6.5" y="11.5" text-anchor="middle" font-size="8.2" font-weight="700" font-family="system-ui,sans-serif" fill="#3178c6">TS</text>${gear}</svg>`;
  }

  if (ext === ".md" || ext === ".mdx") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="6.2" y="11" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif" fill="#519aba">M</text><path d="M12 5.5v5m0 0l-1.8-1.8M12 10.5l1.8-1.8" stroke="#519aba" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
  }

  if (ext === ".sql") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><ellipse cx="8" cy="4.2" rx="4.5" ry="1.8" fill="none" stroke="#d16998" stroke-width="1.2"/><path d="M3.5 4.2v7.6c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8V4.2" fill="none" stroke="#d16998" stroke-width="1.2"/><path d="M3.5 8c0 1 2 1.8 4.5 1.8s4.5-.8 4.5-1.8" fill="none" stroke="#d16998" stroke-width="1.1"/></svg>`;
  }

  if (ext === ".toml" || ext === ".yaml" || ext === ".yml" || ext === ".ini" || ext === ".conf") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6.8 2h2.4l.4 1.6c.4.1.8.3 1.1.5l1.5-.8 1.7 1.7-.8 1.5c.2.3.4.7.5 1.1L15 8v2.4l-1.6.4c-.1.4-.3.8-.5 1.1l.8 1.5-1.7 1.7-1.5-.8c-.3.2-.7.4-1.1.5L9.2 15H6.8l-.4-1.6c-.4-.1-.8-.3-1.1-.5l-1.5.8-1.7-1.7.8-1.5c-.2-.3-.4-.7-.5-1.1L1 10.4V8l1.6-.4c.1-.4.3-.8.5-1.1l-.8-1.5L4 3.3l1.5.8c.3-.2.7-.4 1.1-.5L6.8 2z" fill="#6e7781" transform="scale(0.88) translate(1.1 0.5)"/><circle cx="8" cy="8" r="2" fill="#fff"/></svg>`;
  }

  if (ext === ".json") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="8" y="11.5" text-anchor="middle" font-size="9" font-weight="700" font-family="ui-monospace,monospace" fill="#cb8742">{}</text></svg>`;
  }

  if (ext === ".py") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="8" y="11.2" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif" fill="#3572a5">PY</text></svg>`;
  }

  if (ext === ".html" || ext === ".htm") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="8" y="11" text-anchor="middle" font-size="7.5" font-weight="700" font-family="ui-monospace,monospace" fill="#e37933">&lt;/&gt;</text></svg>`;
  }

  if (ext === ".css" || ext === ".scss") {
    return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><text x="8" y="11.5" text-anchor="middle" font-size="9.5" font-weight="700" font-family="ui-monospace,monospace" fill="#563d7c">#</text></svg>`;
  }

  return `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M3.5 2h5.75L12.5 5.25v8.75a.75.75 0 01-.75.75h-8.25a.75.75 0 01-.75-.75V2.75A.75.75 0 013.5 2z"/><path d="M9 2v3.5h3.5"/><path d="M5.2 8.2h5.6M5.2 10.7h4" stroke-linecap="round"/></svg>`;
}

function setStatus(text: string, kind: "normal" | "error" | "success" = "normal") {
  statusEl.textContent = text;
  statusEl.dataset.kind = kind;
}

function updateCursorPos() {
  if (!activeFilePath) {
    cursorPosEl.textContent = "";
    return;
  }
  const head = editorView.state.selection.main.head;
  const line = editorView.state.doc.lineAt(head);
  cursorPosEl.textContent = `Ln ${line.number}, Col ${head - line.from + 1}`;
}

function isTabDirty(tab: TabState): boolean {
  return tab.editorState.doc.toString() !== tab.savedContent;
}

function updateDirtyState(forceTabRender = false) {
  const activeTab = getActiveTab();
  const dirty = activeTab ? isTabDirty(activeTab) : false;
  dirtyDotEl.hidden = !dirty;
  saveBtn.disabled = !activeTab || isSaving || !dirty;
  if (forceTabRender || dirty !== lastRenderedDirty) {
    lastRenderedDirty = dirty;
    renderTabs();
  }
}

function renderTabs() {
  tabsBarEl.innerHTML = "";
  tabsBarEl.hidden = openTabs.length === 0;
  if (openTabs.length === 0) return;

  const fragment = document.createDocumentFragment();
  for (const tab of openTabs) {
    const tabEl = document.createElement("div");
    tabEl.className = "editor-tab";
    if (tab.path === activeFilePath) {
      tabEl.classList.add("active");
    }
    tabEl.title = tab.path;
    tabEl.setAttribute("role", "tab");
    tabEl.setAttribute("aria-selected", String(tab.path === activeFilePath));

    const icon = document.createElement("span");
    icon.className = "tab-icon";
    icon.innerHTML = getFileIconSvg(tab.name);

    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.name;

    tabEl.append(icon, title);

    if (isTabDirty(tab)) {
      const dot = document.createElement("span");
      dot.className = "tab-dirty";
      dot.textContent = "●";
      dot.title = "Unsaved changes";
      tabEl.appendChild(dot);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tab-close";
    closeBtn.textContent = "×";
    closeBtn.title = `Close ${tab.name}`;
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeTab(tab.path);
    });
    tabEl.appendChild(closeBtn);

    tabEl.addEventListener("click", () => {
      switchToTab(tab.path);
    });
    tabEl.addEventListener("auxclick", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        closeTab(tab.path);
      }
    });

    fragment.appendChild(tabEl);
  }
  tabsBarEl.appendChild(fragment);
}

function saveCurrentScroll() {
  const activeTab = getActiveTab();
  if (activeTab) {
    activeTab.scrollTop = editorView.scrollDOM.scrollTop;
    activeTab.scrollLeft = editorView.scrollDOM.scrollLeft;
  }
}

function switchToTab(filePath: string) {
  const target = openTabs.find((t) => t.path === filePath);
  if (!target) return;

  if (activeFilePath !== filePath) {
    saveCurrentScroll();
    activeFilePath = target.path;
    editorView.setState(target.editorState);
    editorView.dispatch({
      effects: themeCompartment.reconfigure(getEditorThemeExtension()),
    });
    requestAnimationFrame(() => {
      editorView.scrollDOM.scrollTop = target.scrollTop;
      editorView.scrollDOM.scrollLeft = target.scrollLeft;
    });
  }

  filePathEl.textContent = target.path;
  langBadgeEl.textContent = target.language;
  langBadgeEl.hidden = false;
  updateCursorPos();
  updateDirtyState(true);
  renderSidebarContent();
}

function closeTab(filePath: string) {
  const idx = openTabs.findIndex((t) => t.path === filePath);
  if (idx === -1) return;

  const wasActive = activeFilePath === filePath;
  openTabs.splice(idx, 1);

  if (!wasActive) {
    renderTabs();
    return;
  }

  if (openTabs.length > 0) {
    const nextTab = openTabs[Math.min(idx, openTabs.length - 1)];
    activeFilePath = null;
    switchToTab(nextTab.path);
  } else {
    activeFilePath = null;
    filePathEl.textContent = "Select a file to edit";
    langBadgeEl.hidden = true;
    editorView.setState(emptyEditorState);
    editorView.dispatch({
      effects: themeCompartment.reconfigure(getEditorThemeExtension()),
    });
    updateCursorPos();
    updateDirtyState(true);
    renderSidebarContent();
  }
}

function applyThemeContext(ctx: ReturnType<App["getHostContext"]>) {
  if (!ctx) return;
  if (ctx.theme) {
    isDarkTheme = ctx.theme === "dark";
    applyDocumentTheme(ctx.theme);
    document.documentElement.style.colorScheme = ctx.theme;
    editorView.dispatch({
      effects: themeCompartment.reconfigure(getEditorThemeExtension()),
    });
  }
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

function renderSidebarContent() {
  treeContainerEl.innerHTML = "";

  if (sidebarMode === "search") {
    renderGlobalSearchResults();
    return;
  }

  if (filterQuery.trim()) {
    renderFilteredEntries();
    return;
  }

  if (rootEntries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.textContent = workspaceRoot ? `Empty folder (${workspaceRoot})` : "No files found";
    treeContainerEl.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  appendEntries(rootEntries, 0, fragment);
  treeContainerEl.appendChild(fragment);
}

function renderFilteredEntries() {
  if (filteredEntries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.textContent = `No files matching "${filterQuery}"`;
    treeContainerEl.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const entry of filteredEntries) {
    const rowWrap = document.createElement("div");
    rowWrap.className = "tree-row-wrap";

    const row = document.createElement("button");
    row.type = "button";
    row.className = "tree-row";
    if (entry.type === "file" && entry.path === activeFilePath) {
      row.classList.add("active");
    }
    row.title = entry.path;

    const icon = document.createElement("span");
    icon.className = "tree-icon";
    icon.innerHTML = entry.type === "directory" ? getFolderIconSvg(entry.name, false) : getFileIconSvg(entry.name);

    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = entry.name;

    const subpath = document.createElement("span");
    subpath.className = "tree-subpath";
    const dirPart = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : "";
    subpath.textContent = dirPart;

    row.append(icon, label, subpath);
    row.addEventListener("click", () => {
      if (entry.type === "directory") {
        void setWorkspaceRoot(entry.path);
      } else {
        void openFile(entry.path);
      }
    });

    rowWrap.appendChild(row);
    fragment.appendChild(rowWrap);
  }
  treeContainerEl.appendChild(fragment);
}

function renderGlobalSearchResults() {
  if (!globalSearchQuery.trim()) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.textContent = "Type to search across all workspace files...";
    treeContainerEl.appendChild(empty);
    return;
  }

  if (globalSearchHits.length === 0) {
    const empty = document.createElement("div");
    empty.className = "tree-empty";
    empty.textContent = `No matches for "${globalSearchQuery}"`;
    treeContainerEl.appendChild(empty);
    return;
  }

  const byFile = new Map<string, SearchHit[]>();
  for (const hit of globalSearchHits) {
    const list = byFile.get(hit.path) || [];
    list.push(hit);
    byFile.set(hit.path, list);
  }

  const fragment = document.createDocumentFragment();
  for (const [filePath, hits] of byFile.entries()) {
    const group = document.createElement("div");
    group.className = "search-result-group";

    const header = document.createElement("div");
    header.className = "search-result-file";
    const icon = document.createElement("span");
    icon.className = "tree-icon";
    icon.innerHTML = getFileIconSvg(filePath.split("/").pop() || filePath);
    const nameSpan = document.createElement("span");
    nameSpan.className = "tree-label";
    nameSpan.textContent = `${filePath} (${hits.length})`;
    nameSpan.title = filePath;
    header.append(icon, nameSpan);
    group.appendChild(header);

    for (const hit of hits) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-result-hit";
      const lineSpan = document.createElement("span");
      lineSpan.className = "hit-line";
      lineSpan.textContent = String(hit.line);
      const prevSpan = document.createElement("span");
      prevSpan.className = "hit-preview";
      prevSpan.textContent = hit.preview;
      btn.append(lineSpan, prevSpan);
      btn.addEventListener("click", () => {
        void openFileAtLine(hit.path, hit.line);
      });
      group.appendChild(btn);
    }

    fragment.appendChild(group);
  }

  treeContainerEl.appendChild(fragment);
}

function appendEntries(entries: FileEntry[], depth: number, container: DocumentFragment | HTMLElement) {
  for (const entry of entries) {
    const rowWrap = document.createElement("div");
    rowWrap.className = "tree-row-wrap";

    const row = document.createElement("button");
    row.type = "button";
    row.className = "tree-row";
    if (entry.type === "file" && entry.path === activeFilePath) {
      row.classList.add("active");
    }
    row.style.paddingLeft = `${10 + depth * 14}px`;
    row.title = entry.path;

    const icon = document.createElement("span");
    icon.className = "tree-icon";
    if (entry.type === "directory") {
      icon.innerHTML = getFolderIconSvg(entry.name, expandedDirs.has(entry.path));
    } else {
      icon.innerHTML = getFileIconSvg(entry.name);
    }

    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = loadingDirs.has(entry.path) ? `${entry.name} …` : entry.name;

    row.append(icon, label);
    row.addEventListener("click", () => {
      if (entry.type === "directory") {
        void toggleDirectory(entry.path);
      } else {
        void openFile(entry.path);
      }
    });

    rowWrap.appendChild(row);

    if (entry.type === "directory") {
      const setRootBtn = document.createElement("button");
      setRootBtn.type = "button";
      setRootBtn.className = "set-root-btn";
      setRootBtn.textContent = "↗";
      setRootBtn.title = `Open ${entry.name} as root folder`;
      setRootBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        void setWorkspaceRoot(entry.path);
      });
      rowWrap.appendChild(setRootBtn);
    }

    container.appendChild(rowWrap);

    if (entry.type === "directory" && expandedDirs.has(entry.path)) {
      const children = childrenByPath.get(entry.path) || [];
      appendEntries(children, depth + 1, container);
    }
  }
}

const LOCAL_ROOT_KEY = "mcp-file-browser:root";

function readRootFromLocalStorage(): string | null {
  try {
    return window.localStorage?.getItem(LOCAL_ROOT_KEY) || null;
  } catch {
    return null;
  }
}

function saveRootToLocalStorage(rootPath: string) {
  try {
    window.localStorage?.setItem(LOCAL_ROOT_KEY, rootPath);
  } catch {
    // Isolated iframe origin may disallow localStorage; server state.json still persists it
  }
}

function updateWorkspaceHeader(data: ListResult) {
  if (data.rootSource) {
    lastRootSource = data.rootSource;
  }
  if (data.workspaceRoot) {
    workspaceRoot = data.workspaceRoot;
    rootPathInputEl.value = workspaceRoot;
    if (data.rootSource === "manual" || data.rootSource === "saved") {
      saveRootToLocalStorage(workspaceRoot);
    }
  }
  if (data.workspaceName) {
    workspaceName = data.workspaceName;
    workspaceTitleEl.textContent = workspaceName;
    workspaceTitleEl.title = workspaceRoot || workspaceName;
  }
}

async function setWorkspaceRoot(rootPath: string) {
  setStatus(`Opening ${rootPath}...`);
  const result = await app.callServerTool({
    name: "set_workspace_root",
    arguments: { rootPath },
  });

  if (result.isError) {
    const msg = result.content?.[0]?.type === "text" ? result.content[0].text : "Failed to switch folder";
    setStatus(msg, "error");
    return;
  }

  const data = (result.structuredContent || {}) as ListResult;
  updateWorkspaceHeader(data);
  expandedDirs.clear();
  childrenByPath.clear();
  rootEntries.splice(0, rootEntries.length, ...(data.entries || []));
  renderSidebarContent();
  setStatus(`Root: ${workspaceRoot}`);
}

async function loadDirectory(dirPath: string) {
  const result = await app.callServerTool({
    name: "list_files",
    arguments: { path: dirPath },
  });

  if (result.isError) {
    const msg = result.content?.[0]?.type === "text" ? result.content[0].text : "Failed to list files";
    setStatus(msg, "error");
    return;
  }

  const data = (result.structuredContent || {}) as ListResult;
  updateWorkspaceHeader(data);

  const entries = data.entries || [];
  if (dirPath === "") {
    rootEntries.splice(0, rootEntries.length, ...entries);
  } else {
    childrenByPath.set(dirPath, entries);
  }
}

async function toggleDirectory(dirPath: string) {
  if (expandedDirs.has(dirPath)) {
    expandedDirs.delete(dirPath);
    renderSidebarContent();
    return;
  }

  expandedDirs.add(dirPath);
  if (!childrenByPath.has(dirPath)) {
    loadingDirs.add(dirPath);
    renderSidebarContent();
    try {
      await loadDirectory(dirPath);
    } finally {
      loadingDirs.delete(dirPath);
    }
  }
  renderSidebarContent();
}

async function openFile(filePath: string) {
  const existing = openTabs.find((t) => t.path === filePath);
  if (existing) {
    switchToTab(filePath);
    setStatus(`Switched to ${filePath}`);
    return;
  }

  setStatus(`Loading ${filePath}...`);
  const result = await app.callServerTool({
    name: "read_file",
    arguments: { path: filePath },
  });

  if (result.isError) {
    const msg = result.content?.[0]?.type === "text" ? result.content[0].text : "Failed to read file";
    setStatus(msg, "error");
    return;
  }

  const data = result.structuredContent as ReadResult | undefined;
  const content = data?.content ?? (result.content?.[0]?.type === "text" ? result.content[0].text : "");
  const language = data?.language || "plaintext";
  const name = filePath.split("/").pop() || filePath;

  const tab: TabState = {
    path: filePath,
    name,
    language,
    savedContent: content,
    editorState: EditorState.create({
      doc: content,
      extensions: buildEditorExtensions(language, true),
    }),
    scrollTop: 0,
    scrollLeft: 0,
  };

  openTabs.push(tab);
  switchToTab(filePath);
  setStatus(`Opened ${filePath}`);
}

async function openFileAtLine(filePath: string, lineNumber: number) {
  await openFile(filePath);
  const targetLine = Math.max(1, Math.min(lineNumber, editorView.state.doc.lines));
  const line = editorView.state.doc.line(targetLine);
  editorView.dispatch({
    selection: { anchor: line.from, head: line.to },
    effects: EditorView.scrollIntoView(line.from, { y: "center" }),
  });
  editorView.focus();
  updateCursorPos();
}

async function runFilterSearch(query: string) {
  const seq = ++searchSeq;
  if (!query.trim()) {
    filteredEntries = [];
    renderSidebarContent();
    return;
  }
  const result = await app.callServerTool({
    name: "search_files",
    arguments: { query },
  });
  if (seq !== searchSeq) return;
  if (!result.isError) {
    const data = result.structuredContent as { entries?: FileEntry[] } | undefined;
    filteredEntries = data?.entries || [];
    renderSidebarContent();
  }
}

async function runGlobalSearch(query: string) {
  const seq = ++searchSeq;
  if (!query.trim()) {
    globalSearchHits = [];
    renderSidebarContent();
    return;
  }
  setStatus(`Searching "${query}"...`);
  const result = await app.callServerTool({
    name: "search_in_files",
    arguments: { query, caseSensitive: globalCaseSensitive },
  });
  if (seq !== searchSeq) return;
  if (!result.isError) {
    const data = result.structuredContent as { results?: SearchHit[] } | undefined;
    globalSearchHits = data?.results || [];
    renderSidebarContent();
    setStatus(`${globalSearchHits.length} matches for "${query}"`);
  }
}

async function saveCurrentFile() {
  const activeTab = getActiveTab();
  if (!activeTab || isSaving) return;

  isSaving = true;
  saveBtn.disabled = true;
  setStatus(`Saving ${activeTab.path}...`);

  try {
    const content = editorView.state.doc.toString();
    const result = await app.callServerTool({
      name: "write_file",
      arguments: { path: activeTab.path, content },
    });

    if (result.isError) {
      const msg = result.content?.[0]?.type === "text" ? result.content[0].text : "Save failed";
      setStatus(msg, "error");
      return;
    }

    activeTab.savedContent = content;
    setStatus(`Saved ${activeTab.path}`, "success");
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "Save failed", "error");
  } finally {
    isSaving = false;
    updateDirtyState();
  }
}

async function refreshTree() {
  setStatus("Refreshing...");
  try {
    await loadDirectory("");
    for (const dirPath of Array.from(expandedDirs)) {
      await loadDirectory(dirPath);
    }
    renderSidebarContent();
    setStatus("Ready");
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "Refresh failed", "error");
  }
}

function switchSidebarMode(mode: "files" | "search") {
  sidebarMode = mode;
  tabFilesBtn.classList.toggle("active", mode === "files");
  tabSearchBtn.classList.toggle("active", mode === "search");
  caseBtn.hidden = mode !== "search";
  sidebarSearchInput.placeholder = mode === "files" ? "Filter files..." : "Search in files...";
  sidebarSearchInput.value = mode === "files" ? filterQuery : globalSearchQuery;
  clearSearchBtn.hidden = !sidebarSearchInput.value;
  renderSidebarContent();
  sidebarSearchInput.focus();
}

// Event listeners
toggleSidebarBtn.addEventListener("click", () => {
  treeCollapsed = !treeCollapsed;
  sidebarEl.classList.toggle("collapsed", treeCollapsed);
  toggleSidebarBtn.innerHTML = treeCollapsed
    ? `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M10 4L6 8l4 4V4z"/></svg>`
    : `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M6 4l4 4-4 4V4z"/></svg>`;
  toggleSidebarBtn.title = treeCollapsed ? "Show file tree" : "Hide file tree";
});

upDirBtn.addEventListener("click", () => {
  if (!workspaceRoot || workspaceRoot === "/") return;
  const parent = workspaceRoot.replace(/\/+$/, "").split("/").slice(0, -1).join("/") || "/";
  void setWorkspaceRoot(parent);
});

rootPathGoBtn.addEventListener("click", () => {
  const val = rootPathInputEl.value.trim();
  if (val) void setWorkspaceRoot(val);
});

rootPathInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    const val = rootPathInputEl.value.trim();
    if (val) void setWorkspaceRoot(val);
  }
});

refreshBtn.addEventListener("click", () => {
  void refreshTree();
});

tabFilesBtn.addEventListener("click", () => switchSidebarMode("files"));
tabSearchBtn.addEventListener("click", () => switchSidebarMode("search"));

sidebarSearchInput.addEventListener("input", () => {
  const val = sidebarSearchInput.value;
  clearSearchBtn.hidden = !val;
  if (sidebarMode === "files") {
    filterQuery = val;
  } else {
    globalSearchQuery = val;
  }

  if (searchDebounce !== null) {
    window.clearTimeout(searchDebounce);
  }
  searchDebounce = window.setTimeout(() => {
    if (sidebarMode === "files") {
      void runFilterSearch(filterQuery);
    } else {
      void runGlobalSearch(globalSearchQuery);
    }
  }, 180);
});

caseBtn.addEventListener("click", () => {
  globalCaseSensitive = !globalCaseSensitive;
  caseBtn.classList.toggle("active", globalCaseSensitive);
  if (globalSearchQuery.trim()) {
    void runGlobalSearch(globalSearchQuery);
  }
});

clearSearchBtn.addEventListener("click", () => {
  sidebarSearchInput.value = "";
  clearSearchBtn.hidden = true;
  if (sidebarMode === "files") {
    filterQuery = "";
    filteredEntries = [];
  } else {
    globalSearchQuery = "";
    globalSearchHits = [];
  }
  renderSidebarContent();
  sidebarSearchInput.focus();
});

findToggleBtn.addEventListener("click", () => {
  openSearchPanel(editorView);
});

saveBtn.addEventListener("click", () => {
  void saveCurrentFile();
});

// Register MCP App handlers BEFORE connect()
app.ontoolinput = () => {
  setStatus("Loading workspace...");
};

app.ontoolresult = (result) => {
  const data = result?.structuredContent as ListResult | undefined;
  if (data?.entries) {
    updateWorkspaceHeader(data);
    rootEntries.splice(0, rootEntries.length, ...data.entries);
    renderSidebarContent();
    setStatus("Ready");
  }
};

app.onhostcontextchanged = (ctx) => {
  applyThemeContext(ctx);
};

async function init() {
  await app.connect();
  applyThemeContext(app.getHostContext());

  if (rootEntries.length === 0) {
    await refreshTree();
  }

  const localSavedRoot = readRootFromLocalStorage();
  if (localSavedRoot && localSavedRoot !== workspaceRoot && lastRootSource !== "roots") {
    await setWorkspaceRoot(localSavedRoot);
  }
}

init().catch((err) => {
  setStatus(err instanceof Error ? err.message : "Failed to connect", "error");
});
