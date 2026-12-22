// POS 拡張のスクリプトの大きさを、Shopify CLI と同じ形でバンドルして測る。
// Shopify は 1 つのスクリプトが圧縮（brotli）して 64 KB（65,536 バイト）をこえると
// `shopify app dev` も deploy も断る（"Your script size is NN KB which exceeds the 64 KB limit"）。
// 使い方: node scripts/pos-bundle-size.mjs   （くわしくは docs/POS_BUNDLE_SIZE.md）
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import process from "node:process";

export const POS_SCRIPT_LIMIT_BYTES = 64 * 1024;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function listPosModules() {
  const extensionsDir = path.join(root, "extensions");
  return readdirSync(extensionsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("stock-transfer-"))
    .flatMap((d) => {
      const dir = path.join(extensionsDir, d.name);
      let toml = "";
      try {
        toml = readFileSync(path.join(dir, "shopify.extension.toml"), "utf8");
      } catch {
        return [];
      }
      return [...toml.matchAll(/module\s*=\s*"([^"]+)"/g)].map((m) => ({ extension: d.name, dir, module: m[1] }));
    });
}

// Shopify CLI（@shopify/cli 5.x）の UI 拡張のバンドルと同じ指定: bundle・minify・target es6・
// jsx automatic・legalComments none・.js は jsx。各 target の module を 1 本ずつ。
export async function measurePosModule(esbuild, { dir, module }) {
  const result = await esbuild.build({
    stdin: { contents: `import t from ${JSON.stringify(module)}; globalThis.__posTarget = t;`, resolveDir: dir, loader: "tsx" },
    bundle: true,
    write: false,
    minify: true,
    jsx: "automatic",
    jsxImportSource: "preact",
    target: "es6",
    legalComments: "none",
    loader: { ".js": "jsx", ".esnext": "ts" },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    logLevel: "silent",
  });
  const bytes = result.outputFiles[0].contents;
  // Node の brotli は既定で最も強い圧縮（11）。Shopify がどの強さで測るかは公開されていない。
  // 12/22 の出庫タイル（66,137 バイト）は Shopify の表示「64 KB」と合ったが、Shopify の方が少し大きく出る
  // かもしれないので、残りが少ないときは `shopify app dev` で大きさのエラーが出ないことも確かめる。
  return { minified: bytes.length, brotli: zlib.brotliCompressSync(bytes).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const esbuild = await import("esbuild");
  let over = false;
  for (const entry of listPosModules()) {
    const size = await measurePosModule(esbuild, entry);
    const kb = (size.brotli / 1024).toFixed(1);
    const left = ((POS_SCRIPT_LIMIT_BYTES - size.brotli) / 1024).toFixed(1);
    if (size.brotli >= POS_SCRIPT_LIMIT_BYTES) over = true;
    console.log(`${entry.extension}/${entry.module}\t${kb} KB\t残り ${left} KB`);
  }
  if (over) process.exitCode = 1;
}
