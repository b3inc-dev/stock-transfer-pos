// 12/31 開発ストア 2-1：`#graphql query …` を 1 行で書いた文を admin.graphql() にそのまま渡すと、
// 全部が「#」の注釈になって空の問い合わせ（syntax error, unexpected end of file）になる。
// 棚卸の版が読めず 1 とみなされ、管理画面の保存が毎回「重なった」になった。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ONE_LINE_TAG = /`#graphql[ \t]+\S/g;
const STRIP = /replace\(\/\^(?:\\s\*)?#graphql/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

test("棚卸の管理画面と pending-complete は 1 行の #graphql を使わない（admin.graphql にそのまま渡すため）", () => {
  for (const f of ["app/routes/app.inventory-count.tsx", "app/utils/stocktake-pending-complete.server.ts"]) {
    const hits = readFileSync(f, "utf8").match(ONE_LINE_TAG) ?? [];
    assert.deepEqual(hits, [], `${f} に 1 行の #graphql が残っている`);
  }
});

test("1 行の #graphql を書くファイルは、送る前に #graphql を外す", () => {
  const viaHelper = { "app/routes/api.reservations.tsx": "app/utils/reservations.server.ts" };
  for (const f of walk("app")) {
    const src = readFileSync(f, "utf8");
    if (!ONE_LINE_TAG.test(src)) continue;
    ONE_LINE_TAG.lastIndex = 0;
    const stripper = viaHelper[f] ? readFileSync(viaHelper[f], "utf8") : src;
    assert.match(stripper, STRIP, `${f} は 1 行の #graphql をそのまま送っている（改行を入れるか #graphql を外す）`);
  }
});
