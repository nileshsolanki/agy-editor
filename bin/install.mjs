#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const targetDir = path.join(os.homedir(), ".gemini", "config", "plugins", "mcp-file-browser");

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function main() {
  console.log(`Installing agy-editor plugin into ${targetDir}...`);
  await fs.mkdir(targetDir, { recursive: true });

  for (const file of ["plugin.json", "mcp_config.json", "package.json"]) {
    await fs.copyFile(path.join(repoRoot, file), path.join(targetDir, file));
  }

  await copyDir(path.join(repoRoot, "assets"), path.join(targetDir, "assets"));
  await copyDir(path.join(repoRoot, "dist"), path.join(targetDir, "dist"));
  await fs.mkdir(path.join(targetDir, "bin"), { recursive: true });
  await fs.copyFile(
    path.join(repoRoot, "bin", "tasks-server"),
    path.join(targetDir, "bin", "tasks-server")
  );
  await fs.chmod(path.join(targetDir, "bin", "tasks-server"), 0o755);

  console.log("\n✓ Installed agy-editor!");
  console.log("Next steps:");
  console.log("  1. Restart Antigravity (or refresh MCP servers in MCP Servers settings)");
  console.log('  2. Click "+" in the side pane and open "File Browser"\n');
}

main().catch((err) => {
  console.error("Failed to install agy-editor:", err);
  process.exit(1);
});
