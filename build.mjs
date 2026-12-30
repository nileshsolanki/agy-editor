import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 1. Bundle client UI into self-contained assets/app.html
const clientResult = await esbuild.build({
  entryPoints: [path.join(__dirname, "src", "client.ts")],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  write: false,
});

const bundledJs = clientResult.outputFiles[0].text;
const template = await fs.readFile(path.join(__dirname, "src", "app.template.html"), "utf8");
const finalHtml = template.replace("/* __INLINED_SCRIPT__ */", () => bundledJs);

await fs.mkdir(path.join(__dirname, "assets"), { recursive: true });
await fs.writeFile(path.join(__dirname, "assets", "app.html"), finalHtml, "utf8");
console.log(`Built assets/app.html (${Buffer.byteLength(finalHtml, "utf8")} bytes)`);

// 2. Bundle MCP server into zero-dependency dist/server.mjs
await fs.mkdir(path.join(__dirname, "dist"), { recursive: true });
await esbuild.build({
  entryPoints: [path.join(__dirname, "src", "server.mjs")],
  bundle: true,
  minify: true,
  platform: "node",
  format: "esm",
  target: "node18",
  outfile: path.join(__dirname, "dist", "server.mjs"),
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
});
const serverStat = await fs.stat(path.join(__dirname, "dist", "server.mjs"));
console.log(`Built dist/server.mjs (${serverStat.size} bytes)`);
