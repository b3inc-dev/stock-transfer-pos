import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 12/26 本番（小倉店）: 前回の確定の結果が分からないまま残り、ロスの明細が消えない・足せない。
// トーストだけでは店に分からないので、リセットできない間は画面の上に案内を出し続ける。
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

for (const p of [
  "extensions/stock-transfer-loss/src/screens/loss/LossProductList.jsx",
  "extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentProductList.jsx",
  "extensions/stock-transfer-purchase/src/screens/purchase/PurchaseProductList.jsx",
]) {
  test(`pending confirm banner follows every pendingOpRef change: ${p}`, () => {
    const src = read(p);
    assert.match(src, /<PendingConfirmBanner operation=\{pendingOpView\} submitting=\{submitting\}( showTotal=\{false\})? \/>/);
    const assigns = [...src.matchAll(/pendingOpRef\.current = [^;\n]+;\n(.*)\n/g)];
    assert.ok(assigns.length >= 5);
    for (const m of assigns) assert.match(m[1], /^\s*setPendingOpView\(pendingOpRef\.current\);$/, m[0]);
  });
}

test("banner shows only while the pending operation cannot be discarded", () => {
  const src = read("extensions/common/PendingConfirmBanner.jsx");
  assert.match(src, /if \(submitting \|\| !operation \|\| canDiscardPendingOperation\(operation\)\) return null;/);
  assert.match(read("extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentProductList.jsx"), /showTotal=\{false\}/);
  assert.match(src, /<s-banner tone="warning" heading="前回の確定がまだ終わっていません">/);
});
