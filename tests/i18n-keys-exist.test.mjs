/* eslint-env node, es2020 */
// 管理画面で使うキーが辞書にあるかを確かめる。キーの打ち間違いは画面にキーの名前が出るか、
// 英語の画面で日本語が出る（③ 無いキーは日本語）ので、ここで止める。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ja = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
const en = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : /\.(tsx?|jsx?)$/.test(entry.name) ? [path.join(dir, entry.name)] : [],
  );
const sources = walk("app").map((file) => [file, readFileSync(file, "utf8")]);

test("t(\"…\") と k=\"…\" のキーはすべて ja・en の辞書にある", () => {
  const missing = [];
  let count = 0;
  for (const [file, src] of sources) {
    for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z][\w.]*)"|\bk="([a-zA-Z][\w.]*)"/g)) {
      const key = m[1] || m[2];
      count += 1;
      if (!(key in ja)) missing.push(`${file}: ${key}（ja）`);
      if (!(key in en)) missing.push(`${file}: ${key}（en）`);
    }
  }
  assert.ok(count > 50, `キーを拾えている（${count}）`);
  assert.deepEqual(missing, []);
});

test("t(`前.${…}`) の形は、その前で始まるキーが辞書にある", () => {
  const missing = [];
  for (const [file, src] of sources) {
    for (const m of src.matchAll(/\bt\(\s*`([a-zA-Z][\w.]*\.)\$\{/g)) {
      const prefix = m[1];
      if (!Object.keys(ja).some((key) => key.startsWith(prefix))) missing.push(`${file}: ${prefix}`);
    }
  }
  assert.deepEqual(missing, []);
});
