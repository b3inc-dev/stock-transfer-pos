// 履歴の一覧の「次を読む」で同じ記録を二重に出さない（#224 の見直し P3）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appendUniqueById } from "../extensions/common/appendUniqueById.js";

test("もう出ている ID は足さず、順番はそのまま", () => {
  const out = appendUniqueById([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }, { id: "c" }]);
  assert.deepEqual(out.map((e) => e.id), ["a", "b", "c"]);
  assert.deepEqual(appendUniqueById(null, [{ id: "x" }]).map((e) => e.id), ["x"]);
  assert.deepEqual(appendUniqueById([{ id: "x" }], null).map((e) => e.id), ["x"]);
});

test("ロス・調整・発注の一覧の「次を読む」で使う", () => {
  for (const p of [
    "extensions/stock-transfer-loss/src/screens/loss/LossHistoryList.jsx",
    "extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentHistoryList.jsx",
    "extensions/stock-transfer-order/src/screens/order/OrderHistoryList.jsx",
  ]) {
    const src = readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    assert.match(src, /setEntries\(\(prev\) => appendUniqueById\(prev, next\.map\(stripEntryForList\)\)\)/, p);
    assert.doesNotMatch(src, /\[\.\.\.prev, \.\.\.next\.map\(stripEntryForList\)\]/, p);
  }
});
