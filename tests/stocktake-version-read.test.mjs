// 棚卸の版を読めないときに「版 1」とみなしていた（P3）。版が無いときだけ 1、読めないときは止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInventoryCountsVersion, CountVersionReadError } from "../app/utils/stocktake-version.ts";
import { precheckCountsVersion } from "../app/utils/stocktake-save-after-inventory.ts";

const ok = (value) => ({ data: { currentAppInstallation: { metafield: value == null ? null : { value } } } });

test("版のメタフィールドが無いときは 1（初めて）", () => {
  assert.equal(parseInventoryCountsVersion(ok(null)), 1);
  assert.equal(parseInventoryCountsVersion(ok("")), 1);
  assert.equal(parseInventoryCountsVersion(ok(" 7 ")), 7);
});

test("読めないときは 1 とみなさず投げる", () => {
  for (const bad of [
    {},
    { errors: [{ message: "syntax error, unexpected end of file" }] },
    { data: { currentAppInstallation: null } },
    ok("abc"),
    ok("0"),
    ok("3.5"),
  ]) {
    assert.throws(() => parseInventoryCountsVersion(bad), CountVersionReadError, JSON.stringify(bad));
  }
});

test("在庫を書く前の確かめは、版を読めないと在庫に触らず止める", async () => {
  const r = await precheckCountsVersion(3, async () => {
    throw new CountVersionReadError("x");
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /版を読めませんでした/);
  assert.deepEqual(await precheckCountsVersion(undefined, async () => { throw new Error("x"); }), { ok: true });
});

test("getInventoryCountsVersion に 1 を返す逃げ道が残っていない", () => {
  const src = readFileSync("app/routes/app.inventory-count.tsx", "utf8");
  const start = src.indexOf("export async function getInventoryCountsVersion(");
  const body = src.slice(start, src.indexOf("const CHUNK_QUERY_VAR =", start));
  assert.doesNotMatch(body, /return 1;/);
  assert.match(body, /parseInventoryCountsVersion/);
  const pending = readFileSync("app/utils/stocktake-pending-complete.server.ts", "utf8");
  assert.match(pending, /expectedVersion = await getInventoryCountsVersion\(admin\);\n\s+\} catch/);
});
