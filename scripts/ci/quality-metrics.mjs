#!/usr/bin/env node
// PR の自動の試験で使う。指定したフォルダ（PR の先頭か、比べる main）で
// lint・型・試験を走らせ、「数」と「失敗した試験の名前」を JSON で出す。
// アプリの動きには関わらない（CI でだけ使う）。
//
// 使い方: node scripts/ci/quality-metrics.mjs <フォルダ> <出力の JSON>
import { spawnSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] || ".");
const out = process.argv[3];
if (!out) {
  console.error("usage: quality-metrics.mjs <dir> <out.json>");
  process.exit(2);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

// lint: eslint の JSON から error の数だけ数える（warning は数えない）。
function lintErrors() {
  const r = run("npx", [
    "eslint",
    "--ignore-path",
    ".gitignore",
    "--format",
    "json",
    ".",
  ]);
  try {
    const results = JSON.parse(r.stdout);
    return results.reduce((n, f) => n + (f.errorCount || 0), 0);
  } catch {
    console.error(r.stderr.slice(-4000));
    return null; // 走らなかった
  }
}

// 型: `react-router typegen && tsc --noEmit` の "error TS" の行を数える。
function typeErrors() {
  const gen = run("npx", ["react-router", "typegen"]);
  if (gen.status !== 0) {
    console.error(gen.stderr.slice(-4000));
    return null;
  }
  const r = run("npx", ["tsc", "--noEmit"]);
  const text = r.stdout + r.stderr;
  const n = (text.match(/error TS\d+/g) || []).length;
  if (r.status !== 0 && n === 0) {
    console.error(text.slice(-4000));
    return null;
  }
  return n;
}

// 試験: tests/*.test.mjs を node --test（TAP）で。TODO・SKIP は失敗に数えない。
function testFailures() {
  const testsDir = path.join(dir, "tests");
  let files = [];
  try {
    files = readdirSync(testsDir)
      .filter((f) => f.endsWith(".test.mjs"))
      .sort()
      .map((f) => path.join("tests", f));
  } catch {
    return { ran: false, failed: [], total: 0 };
  }
  if (!files.length) return { ran: false, failed: [], total: 0 };
  const r = run(process.execPath, [
    "--experimental-strip-types",
    "--test",
    "--test-reporter=tap",
    ...files,
  ]);
  const lines = r.stdout.split("\n");
  const failed = new Set();
  for (const line of lines) {
    const m = line.match(/^\s*not ok \d+ - (.*)$/);
    if (!m) continue;
    const name = m[1];
    if (/#\s*(TODO|SKIP)\b/i.test(name)) continue;
    failed.add(name.trim());
  }
  const total = Number((r.stdout.match(/^# tests (\d+)/m) || [])[1] || 0);
  // 試験そのものが動かなかった（構文の誤りなど）ときは数が 0 になる
  return { ran: total > 0, failed: [...failed].sort(), total };
}

const result = {
  dir,
  lintErrors: lintErrors(),
  typeErrors: typeErrors(),
  tests: testFailures(),
};
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, tests: { ...result.tests, failed: result.tests.failed.length } }));
