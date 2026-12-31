import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 12/23 T さんの開発ストア: 確定のあとに下書きが読み戻された（出庫）・仕入先の「その他」の入力で枠が閉じた（仕入）。
// 確定できたら、画面を移る（空にする）前に下書きを消し終えること、ピッカーの初期表示は復元の終わりで決めることを守る。
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("outbound: drafts are cleared before the list is emptied after a successful create", () => {
  const src = read("extensions/stock-transfer-tile/src/ModalOutbound.jsx");
  const marks = [...src.matchAll(/await clearOutboundDraftsAfterSuccess_\(\);\n(?:.*\n){0,2}?\s*try \{ setLines\(\[\]\); \} catch/g)];
  assert.equal(marks.length, 2, "submitTransferCore と配送準備完了の 2 か所");
  assert.match(src, /const clearOutboundDraftsAfterSuccess_ = async \(\) => \{\n\s*outboundDraftLoadedRef\.current = true;/);
  assert.doesNotMatch(src, /Promise\.all\(\[\n\s*clearOutboundDraft\?\.\(\)\.catch/, "確定のあとに裏で消す形を残さない");
});

// 12/26 T さんの開発ストア: 出庫の確定のあと、空の商品リストに残り「戻る」も押せなかった。
// 履歴の記録（7〜12 秒・送り直しあり）を待つ間 submitting のままだったため。記録は待たず、失敗しても「確定に失敗」にしない。
test("outbound: the history log after a create does not hold the screen or turn a created transfer into a failure", () => {
  const src = read("extensions/stock-transfer-tile/src/ModalOutbound.jsx");
  assert.doesNotMatch(src, /await logInventoryChangeToApi\(/, "出庫を作ったあとの記録を待たない");
  assert.match(src, /logInventoryChangeToApi\(\{[\s\S]{0,600}?\}\)\.catch\(\(logErr\) => \{\n\s*toast\(`出庫はできました。/);
});

for (const [p, done] of [
  ["extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentProductList.jsx", /await Promise\.all\(\[\n\s*clearLocationDraft\(SHOPIFY\.storage, ADJUSTMENT_DRAFT_KEY[\s\S]{0,400}?onAfterConfirm\?\.\(\);/],
  ["extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx", /await clearInboundDraft\([^)]*\)\.catch\(\(\) => \{\}\);\n\s*toast\(finalize/],
]) {
  test(`drafts are cleared before leaving the screen: ${p}`, () => {
    assert.match(read(p), done);
  });
}

test("stocktake: confirmed drafts are cleared before onAfterConfirm", () => {
  const src = read("extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx");
  assert.equal([...src.matchAll(/await clearConfirmedInventoryCountDrafts\(/g)].length, 3);
  assert.doesNotMatch(src, /onAfterConfirm\?\.\([^)]*\);\n(?:\s*\}\n)?\s*clearConfirmedInventoryCountDrafts\(/);
});

for (const [p, eff] of [
  ["extensions/stock-transfer-purchase/src/screens/purchase/PurchaseConditions.jsx", "supplierPickerInitializedRef"],
  ["extensions/stock-transfer-order/src/screens/order/OrderConditions.jsx", "destinationPickerInitializedRef"],
]) {
  test(`picker initial state waits for draft restore (state, not only ref): ${p}`, () => {
    const src = read(p);
    assert.match(src, new RegExp(`if \\(!draftRestored\\) return;\\n\\s*if \\(${eff}\\.current\\) return;`));
    assert.match(src, /\}, \[draftRestored, final\w+\]\);/);
    assert.equal([...src.matchAll(/draftRestoredRef\.current = true;/g)].length, 1, "復元の終わりは markDraftRestored() だけで知らせる");
  });
}

// 12/26 T さんの開発ストア: 入庫の「確定中…」が約 1 分。全部入ったときは履歴の記録を待たない（一部だけのときは待つ）。
test("inbound: the history log is awaited only after a partial receive", () => {
  const src = read("extensions/stock-transfer-inbound/src/screens/InboundListScreen.jsx");
  assert.doesNotMatch(src, /await logInventoryChangeToApi\(/);
  for (const v of ["partialReceiveError", "partialReceiveErrorMulti"]) {
    assert.match(src, new RegExp(`if \\(${v}\\) await logPromise;\\n\\s*else logPromise\\.catch\\(\\(e\\) => toast\\(\`入庫はできました。`));
  }
});
