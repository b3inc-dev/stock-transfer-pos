/* eslint-env node, es2020 */
// 管理画面の棚卸の「取り消し」（このグループ・すべて）は、終わった棚卸（完了・キャンセル）なら在庫を書かずに止める。
// 画面では出さないが、古い画面や直接の送信でも、在庫を帳簿の数で書き戻さないため（#219 見直し P3）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const src = readFileSync("app/routes/app.inventory-count.tsx", "utf8");
const block = (action) => {
  const start = src.indexOf(`if (actionTypeNorm === "${action}")`);
  assert.ok(start > 0, action);
  return src.slice(start, start + 4000);
};

for (const action of ["reset_stocktake_group", "reset_stocktake_all"]) {
  test(`${action}: 終わった棚卸は在庫を書く前に止める`, () => {
    const body = block(action);
    const guard = body.indexOf('if (count.status === "completed" || count.status === "cancelled") return { ok: false, error: "この棚卸は終わっています。画面を読み直してください" as const };');
    assert.ok(guard > 0, "止める行がある");
    assert.ok(guard < body.indexOf("precheckVersionBeforeInventory()"), "版を比べる前");
    assert.ok(guard < body.indexOf("adjustInventoryQuantitiesServer"), "在庫を書く前");
  });
}

test("止める文は確定のときと同じ", () => {
  const n = src.split('error: "この棚卸は終わっています。画面を読み直してください"').length - 1;
  assert.equal(n, 3, "確定 1・取り消し 2");
});
