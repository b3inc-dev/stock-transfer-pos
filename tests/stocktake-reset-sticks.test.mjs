/* eslint-env node, es2020 */
// 管理画面の棚卸の「取り消し」が記録に残るか（mergeExistingNonBlank で消したグループが戻っていた）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { countIdKey, mergeGroupItemsForWrite } from "../app/utils/stocktake-group-items-merge.ts";

const previous = { g1: [{ q: 1 }], g2: [{ q: 2 }] };

test("取り消し（そのまま正しい記録）: 1 グループ消したら戻らない", () => {
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite({ g2: [{ q: 2 }] }, previous, true)), ["g2"]);
});

test("全部の取り消し（groupItems: {}）も戻らない", () => {
  assert.deepEqual(mergeGroupItemsForWrite({}, previous, true), {});
});

test("ほかの書き込みは前のとおり混ぜる（一覧の軽い記録・1 グループだけ送る）", () => {
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite({ g2: [{ q: 9 }] }, previous, false)).sort(), ["g1", "g2"]);
  assert.deepEqual(mergeGroupItemsForWrite({ g2: [{ q: 9 }] }, previous, false).g2, [{ q: 9 }]);
  assert.equal(mergeGroupItemsForWrite(undefined, previous, false), previous);
  assert.equal(mergeGroupItemsForWrite({}, previous, false), previous);
  // そのまま正しい記録でも、groupItems が無い・形が違うときは前を残す
  assert.equal(mergeGroupItemsForWrite(undefined, previous, true), previous);
  assert.equal(mergeGroupItemsForWrite(true, previous, true), previous);
});

test("確定（そのまま正しい記録にグループを足す）は送った形のまま", () => {
  const sent = { ...previous, g3: [{ q: 3 }] };
  assert.deepEqual(mergeGroupItemsForWrite(sent, previous, true), sent);
});

test("ID は gid と数字を同じに見る", () => {
  assert.equal(countIdKey("gid://shopify/X/123"), "123");
  assert.equal(countIdKey("123"), "123");
});

test("確定・取り消しの保存（saveCountAfterInventory）だけがそのまま正しい記録として書く", () => {
  const src = readFileSync("app/routes/app.inventory-count.tsx", "utf8");
  assert.match(src, /write: \(counts, version\) => writeInventoryCountsChunked\(admin, counts, ownerId, version, \{ authoritativeCountIds: \[countId\] \}\)/);
  assert.equal((src.match(/authoritativeCountIds: \[/g) || []).length, 1);
  assert.match(src, /mergeExistingNonBlank\(Array\.isArray\(counts\) \? counts : \[\], existing, new Set\(\(options\?\.authoritativeCountIds \?\? \[\]\)\.map\(countIdKey\)\)\)/);
  assert.match(src, /mergeGroupItemsForWrite\(out\.groupItems, ex\.groupItems, authoritativeIds\.has\(countIdKey\(id\)\)\)/);
  // 完了・キャンセルの記録を守る決まりは前のまま
  assert.match(src, /if \(ex\.status === "completed" \|\| ex\.status === "cancelled"\) \{\n\s+if \(out\.status !== "completed" && out\.status !== "cancelled"\) \{/);
});
