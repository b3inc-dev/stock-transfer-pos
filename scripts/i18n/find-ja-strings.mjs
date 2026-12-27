#!/usr/bin/env node
/* eslint-env node */
// 日本語を含む文字列を数える・一覧にする（英語の切り替え ② で、辞書に移す文を探すための道具）。
// 使い方: node scripts/i18n/find-ja-strings.mjs [--list] [path ...]
//   path を省くと、管理画面・サーバーの案内・POS のタイルの 3 つに分けて数だけ出す。
//   --list を付けると「ファイル:行  文」を全部出す（1 画面ずつ移すとき用）。
// 注意: コメントは除く。複数行にまたがる JSX の文は取りこぼすので、数は 1〜2 割少なめに出る。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const JA = /[\u3040-\u30ff\u4e00-\u9fff]/;
const STR = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|>[^<>{}\n]*</g;
const CODE = /\.(tsx?|jsx?|mjs)$/;

export function stripComments(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => "\n".repeat(m.split("\n").length - 1))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => "\n".repeat(m.split("\n").length - 1))
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

export function findJaStrings(src) {
  const s = stripComments(src);
  const out = [];
  for (const m of s.matchAll(STR)) {
    if (!JA.test(m[0])) continue;
    const line = s.slice(0, m.index).split("\n").length;
    out.push({ line, text: m[0] });
  }
  return out;
}

function walk(p, acc = []) {
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return acc;
  if (st.isDirectory()) {
    for (const n of readdirSync(p)) if (n !== "node_modules" && n !== "dist") walk(join(p, n), acc);
  } else if (CODE.test(p)) acc.push(p);
  return acc;
}

const GROUPS = {
  "管理画面（app/routes の app.*・app/components）": (f) =>
    (/^app\/routes\/app[^/]*$/.test(f) || f.startsWith("app/components/")) && !f.includes(".server."),
  "サーバーの案内（api.*・webhooks.*・utils・*.server.ts）": (f) =>
    /^app\/routes\/(api|webhooks)/.test(f) || f.startsWith("app/utils/") || (f.startsWith("app/") && f.includes(".server.")),
  "POS のタイル（extensions/*/src・extensions/common）": (f) => /^extensions\/[^/]+\/src\//.test(f) || f.startsWith("extensions/common/"),
};

function main(argv) {
  const list = argv.includes("--list");
  const paths = argv.filter((a) => a !== "--list");
  const root = process.cwd();
  const files = (paths.length ? paths : ["app", "extensions"]).flatMap((p) => walk(p)).map((f) => relative(root, f));
  if (list) {
    for (const f of files) for (const h of findJaStrings(readFileSync(f, "utf8"))) console.log(`${f}:${h.line}\t${h.text}`);
    return;
  }
  const groups = paths.length ? { 指定した場所: () => true } : GROUPS;
  for (const [name, match] of Object.entries(groups)) {
    let total = 0;
    const uniq = new Set();
    let withJa = 0;
    for (const f of files.filter(match)) {
      const hits = findJaStrings(readFileSync(f, "utf8"));
      if (hits.length) withJa++;
      total += hits.length;
      for (const h of hits) uniq.add(h.text);
    }
    console.log(`${name}: 出てくる回数 ${total}・ちがう文 ${uniq.size}・ファイル ${withJa}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
