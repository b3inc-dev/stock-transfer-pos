import test from "node:test";
import assert from "node:assert/strict";
import { listPosModules, measurePosModule, POS_SCRIPT_LIMIT_BYTES } from "../scripts/pos-bundle-size.mjs";

// Shopify は POS のスクリプトが圧縮して 64 KB をこえると dev も deploy も断る（12/22 に出庫タイルで起きた）。
// CLI と同じ形でバンドルして測り、こえる変更を PR の試験で止める（docs/POS_BUNDLE_SIZE.md）。

// esbuild は devDependencies に入れてある。無いときに飛ばして「通った」に見せないよう、読めなければ落とす。
import * as esbuild from "esbuild";

test("finds the POS modules to measure", () => {
  assert.ok(listPosModules().length >= 10);
});

for (const entry of listPosModules()) {
  test(`POS script stays under 64 KB (brotli): ${entry.extension}/${entry.module}`, async () => {
    const size = await measurePosModule(esbuild, entry);
    assert.ok(
      size.brotli < POS_SCRIPT_LIMIT_BYTES,
      `${entry.extension}/${entry.module} is ${(size.brotli / 1024).toFixed(1)} KB (limit 64 KB)`,
    );
  });
}

test("preactMemo skips re-render only when props are shallow-equal", async () => {
  const { propsDiffer } = await import("../extensions/common/preactMemo.js");
  const fn = () => {};
  assert.equal(propsDiffer({ a: 1, f: fn }, { a: 1, f: fn }), false);
  assert.equal(propsDiffer({ a: 1 }, { a: 2 }), true);
  assert.equal(propsDiffer({ a: 1 }, { a: 1, b: 1 }), true);
  assert.equal(propsDiffer({ a: 1, b: 1 }, { a: 1 }), true);
});
