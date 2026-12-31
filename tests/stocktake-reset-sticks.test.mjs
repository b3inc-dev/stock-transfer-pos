/* eslint-env node, es2020 */
// 管理画面の棚卸の「取り消し」が記録に残るか（mergeExistingNonBlank で消したグループが戻っていた）。
// #219 見直し P2: 丸ごと置きかえず、前の記録と混ぜたあとで「消すグループの ID」だけ消す。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { idKey, mergeGroupItemsForWrite } from "../app/utils/stocktake-group-items-merge.ts";

const previous = { "gid://shopify/G/1": [{ q: 1 }], "gid://shopify/G/2": [{ q: 2 }] };

test("このグループの取り消し: 消したグループは戻らない・ほかは残る", () => {
  const sent = { "gid://shopify/G/2": [{ q: 2 }] };
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite(sent, previous, ["gid://shopify/G/1"])), ["gid://shopify/G/2"]);
  // ID の形がちがっても（数字だけ）消せる
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite(sent, previous, ["1"])), ["gid://shopify/G/2"]);
});

test("すべての取り消し（{} を送る）: 始めに確定済みだったグループだけ消す", () => {
  assert.deepEqual(mergeGroupItemsForWrite({}, previous, Object.keys(previous)), {});
  // その間に POS が確定したグループ（書く直前の記録にだけある）は残る
  const withPos = { ...previous, "gid://shopify/G/3": [{ q: 3 }] };
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite({}, withPos, Object.keys(previous))), ["gid://shopify/G/3"]);
});

test("読み取りが欠けた記録で取り消しても、欠けたグループは書く直前の記録で補われる", () => {
  // 操作の始めの読み取りで G/2 が欠けていた（チャンクを飛ばした）→ 送る記録に G/2 が無い
  const latest = { ...previous, "gid://shopify/G/4": [{ q: 4 }] };
  const sent = {};
  assert.deepEqual(Object.keys(mergeGroupItemsForWrite(sent, latest, ["gid://shopify/G/1"])).sort(), ["gid://shopify/G/2", "gid://shopify/G/4"]);
});

test("ほかの書き込みは前のとおり混ぜる（消す ID なし）", () => {
  const out = mergeGroupItemsForWrite({ "gid://shopify/G/2": [{ q: 9 }] }, previous);
  assert.deepEqual(Object.keys(out).sort(), Object.keys(previous).sort());
  assert.deepEqual(out["gid://shopify/G/2"], [{ q: 9 }]);
  assert.equal(mergeGroupItemsForWrite(undefined, previous), previous);
  assert.equal(mergeGroupItemsForWrite({}, previous), previous);
  assert.equal(mergeGroupItemsForWrite(true, previous), previous);
});

test("ID は gid と数字を同じに見る", () => {
  assert.equal(idKey("gid://shopify/X/123"), "123");
  assert.equal(idKey("123"), "123");
});

test("取り消し 2 つだけが消す ID を渡す・確定は渡さない", () => {
  const src = readFileSync("app/routes/app.inventory-count.tsx", "utf8");
  assert.match(src, /saveCountAfterInventory\(countId, applyReset, \[groupId\]\)/);
  assert.match(src, /saveCountAfterInventory\(countId, applyResetAll, Object\.keys\(groupItemsMap\)\)/);
  assert.match(src, /saveCountAfterInventory\(countId, applyConfirm\);/);
  assert.match(src, /saveCountAfterInventory\(countId, applyConfirmAll\);/);
  assert.match(src, /removedGroupIds\.length > 0 \? \{ removedGroupIdsByCount: \{ \[idKey\(countId\)\]: removedGroupIds \} \} : null/);
  assert.match(src, /mergeGroupItemsForWrite\(out\.groupItems, ex\.groupItems, removedGroupIdsByCount\[idKey\(id\)\] \?\? \[\]\)/);
  assert.ok(!src.includes("authoritativeCountIds"), "丸ごと置きかえはやめた");
  // 完了・キャンセルの記録を守る決まりは前のまま
  assert.match(src, /if \(ex\.status === "completed" \|\| ex\.status === "cancelled"\) \{\n\s+if \(out\.status !== "completed" && out\.status !== "cancelled"\) \{/);
});
