import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 12/26 T さんの開発ストア: 調整の一覧が「0件・合計0」（明細は正しい）。
// 一覧では軽くするため明細（items）を外すが、外す前に件数と合計を数えて残す。ロスも同じ作り。
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

for (const p of [
  "extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentHistoryList.jsx",
  "extensions/stock-transfer-loss/src/screens/loss/LossHistoryList.jsx",
]) {
  test(`list rows keep item count and total after items are stripped: ${p}`, () => {
    const src = read(p);
    const start = src.indexOf("function stripEntryForList(entry) {");
    assert.ok(start >= 0);
    const body = src.slice(start, src.indexOf("\n}\n", start) + 3);
    const stripEntryForList = new Function(`${body}; return stripEntryForList;`)();
    const row = stripEntryForList({ id: "a", items: [{ quantity: 26 }, { quantity: "4" }, {}] });
    assert.deepEqual(row.items, []);
    assert.equal(row.listItemCount, 3);
    assert.equal(row.listTotalQty, 30);
    assert.match(src, /const itemCount = e\.listItemCount \?\? /);
    assert.match(src, /const totalQty = e\.listTotalQty \?\? /);
  });
}
