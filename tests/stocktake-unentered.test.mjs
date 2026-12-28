/**
 * 棚卸で実数が未入力の行の扱い（T さんの決定 #79 2026-12-26 18:13）。
 * Run: node --experimental-strip-types --test tests/stocktake-unentered.test.mjs
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isUnenteredQuantity, readUnenteredMode, summarizeUnentered, normalizeStocktakeItems, itemsToWriteInventory, resolveStoredUnentered, UNENTERED_MODE_FIELD } =
  await import("../app/utils/stocktake-unentered.ts");

describe("isUnenteredQuantity", () => {
  it("null・undefined・空文字・数でないものは未入力", () => {
    for (const v of [null, undefined, "", "  ", "abc", NaN]) assert.equal(isUnenteredQuantity(v), true, String(v));
  });
  it("0 は入力済み（本当に 0 個）", () => {
    for (const v of [0, "0", 3, "12"]) assert.equal(isUnenteredQuantity(v), false, String(v));
  });
});

describe("readUnenteredMode", () => {
  it("zero のときだけ zero。それ以外・無いときは keep（在庫を 0 にしない側）", () => {
    assert.equal(readUnenteredMode("zero"), "zero");
    assert.equal(readUnenteredMode("keep"), "keep");
    assert.equal(readUnenteredMode(null), "keep");
    assert.equal(readUnenteredMode("ZERO"), "keep");
  });
});

describe("summarizeUnentered", () => {
  it("未入力の数と、窓に見せる数件", () => {
    const items = [{ actualQuantity: null, sku: "a" }, { actualQuantity: 0, sku: "b" }, { actualQuantity: null, sku: "c" }, { sku: "d" }];
    const s = summarizeUnentered(items, 2);
    assert.equal(s.count, 3);
    assert.deepEqual(s.preview.map((i) => i.sku), ["a", "c"]);
  });
});

describe("normalizeStocktakeItems", () => {
  const items = [
    { inventoryItemId: "1", currentQuantity: 30, actualQuantity: null },
    { inventoryItemId: "2", currentQuantity: 5, actualQuantity: 4 },
    { inventoryItemId: "3", currentQuantity: 7, actualQuantity: 0 },
  ];
  it("keep: 未入力の行は実数 = 在庫・unentered（在庫に書かない。記録も 0 にしない）", () => {
    const n = normalizeStocktakeItems(items, "keep");
    assert.deepEqual(n[0], { inventoryItemId: "1", currentQuantity: 30, actualQuantity: 30, unentered: true });
    assert.equal(n[1].actualQuantity, 4);
    assert.equal(n[1].unentered, undefined);
    assert.equal(n[2].actualQuantity, 0, "入力した 0 は 0 のまま");
    assert.deepEqual(itemsToWriteInventory(n).map((i) => i.inventoryItemId), ["2", "3"]);
  });
  it("zero: 未入力を 0 として書く", () => {
    const n = normalizeStocktakeItems(items, "zero");
    assert.equal(n[0].actualQuantity, 0);
    assert.equal(n[0].unentered, undefined);
    assert.deepEqual(itemsToWriteInventory(n).map((i) => i.inventoryItemId), ["1", "2", "3"]);
  });
  it("画面から送られた unentered はそのまま信じない", () => {
    const n = normalizeStocktakeItems([{ inventoryItemId: "9", currentQuantity: 2, actualQuantity: 8, unentered: true }], "keep");
    assert.equal(n[0].unentered, undefined);
    assert.equal(n[0].actualQuantity, 8);
  });
  it("前の画面（null を送らない）からの送信は今までどおり", () => {
    const n = normalizeStocktakeItems([{ inventoryItemId: "1", currentQuantity: 30, actualQuantity: 0 }], "keep");
    assert.equal(n[0].actualQuantity, 0);
  });
});

describe("app.inventory-count.tsx", () => {
  const src = readFileSync(new URL("../app/routes/app.inventory-count.tsx", import.meta.url), "utf8");
  const block = (action) => {
    const start = src.indexOf(`if (actionTypeNorm === "${action}") {`);
    return src.slice(start, src.indexOf("if (actionTypeNorm ===", start + 10));
  };
  it("グループの確定は mode で行を決め、在庫は itemsToWriteInventory の行だけ書く", () => {
    const b = block("confirm_stocktake_group");
    assert.match(b, /normalizeStocktakeItems\(JSON\.parse\(itemsJson\), readUnenteredMode\(formData\.get\(UNENTERED_MODE_FIELD\)\)\)/);
    assert.match(b, /const toAdjust = itemsToWriteInventory\(items\)/);
    assert.match(b, /i\.unentered \? \{ unentered: true as const \}/);
  });
  it("一括確定は未完了のグループの行を mode で決め、unentered の行は在庫に書かない", () => {
    const b = block("confirm_stocktake_all");
    assert.match(b, /normalizeStocktakeItems\(list, unenteredMode\)/);
    assert.match(b, /unentered\) continue;/);
  });
  it("確定のボタンは window.confirm でなく確認の窓を開き、mode を送る", () => {
    assert.ok(!src.includes('confirm("このグループを確定しますか？'));
    assert.ok(!src.includes('confirm("未完了のグループを一括で確定しますか？'));
    assert.equal((src.match(/openStocktakeConfirm\(\{/g) ?? []).length, 3);
    assert.equal((src.match(new RegExp(`fd\\.set\\(${UNENTERED_MODE_FIELD === "unenteredMode" ? "UNENTERED_MODE_FIELD" : "x"}, mode\\)`, "g")) ?? []).length, 3);
  });
  it("未完了のグループの実数は入力した数だけ（読み込みの仮の 0 を送らない）", () => {
    for (const marker of ['fd.set("action", "confirm_stocktake_group");', 'fd.set("action", "confirm_stocktake_all");']) {
      let at = src.indexOf(marker);
      while (at >= 0) {
        const before = src.slice(Math.max(0, at - 2500), at);
        assert.ok(!/\?\? it\?\.actualQuantity \?\? 0\)/.test(before.slice(before.lastIndexOf("onClick"))), marker);
        at = src.indexOf(marker, at + 1);
      }
    }
    assert.equal((src.match(/actualQuantity: enteredActualForIncomplete\(/g) ?? []).length, 3);
  });
  it("確定・取り消しの失敗は alert でなくお知らせ枠", () => {
    const i = src.indexOf("// ✅ 履歴モーダルでの確定・リセット・キャンセル・数量保存成功時に一覧を再取得");
    const effect = src.slice(i, src.indexOf("}, [historyActionFetcher.data]);", i));
    assert.ok(!effect.includes("alert("));
    assert.match(effect, /setHistoryActionError\(/);
    assert.match(src, /historyActionErrorKind === "conflict"/);
    assert.match(src, /\{historyActionError && !modalOpen \? historyActionErrorBanner : null\}/, "窓を閉じても画面の上に出す");
    assert.match(src, /if \(modalOpen\) setHistoryActionError\(null\);/, "消すのは窓を開いたとき");
  });
});

describe("POS の完了報告（mergePendingCompleteIntoCounts）", async () => {
  const { mergePendingCompleteIntoCounts } = await import("../app/utils/stocktake-pending-complete-merge.ts");
  it("unentered は差分 0 のときだけ記録に残す", () => {
    const r = mergePendingCompleteIntoCounts({
      inventoryCounts: [{ id: "c1", productGroupIds: ["g1"], groupItems: {} }],
      countId: "c1",
      completedGroups: [{ groupId: "g1", items: [
        { inventoryItemId: "1", currentQuantity: 30, actualQuantity: 30, unentered: true },
        { inventoryItemId: "2", currentQuantity: 5, actualQuantity: 0, unentered: true },
      ] }],
      nowIso: "2026-12-27T00:00:00Z",
    });
    const items = r.savedCount.groupItems.g1;
    assert.equal(items[0].unentered, true);
    assert.equal(items[1].unentered, undefined, "差分がある行に unentered は付けない");
  });
});

describe("見直し P1（12/27）：「保存」のあとの一括確定で未入力を 0 で書かない", () => {
  const src = readFileSync(new URL("../app/routes/app.inventory-count.tsx", import.meta.url), "utf8");
  it("resolveStoredUnentered: 記録の null の行だけ mode で決め、数の行・前の unentered はそのまま", () => {
    const rows = [
      { inventoryItemId: "1", currentQuantity: 30, actualQuantity: null },
      { inventoryItemId: "2", currentQuantity: 5, actualQuantity: 4 },
      { inventoryItemId: "3", currentQuantity: 7, actualQuantity: 7, unentered: true },
    ];
    const keep = resolveStoredUnentered(rows, "keep");
    assert.deepEqual([keep[0].actualQuantity, keep[0].unentered, keep[0].delta], [30, true, 0]);
    assert.equal(keep[1].actualQuantity, 4);
    assert.equal(keep[2].unentered, true, "前に在庫を変えずに確定した行の印は消さない");
    const zero = resolveStoredUnentered(rows, "zero");
    assert.deepEqual([zero[0].actualQuantity, zero[0].unentered], [0, undefined]);
  });
  const block = (action) => {
    const start = src.indexOf(`if (actionTypeNorm === "${action}") {`);
    return src.slice(start, src.indexOf("if (actionTypeNorm ===", start + 10));
  };
  it("保存（update_stocktake_quantity）は未入力を null のまま残す", () => {
    const b = block("update_stocktake_quantity");
    assert.match(b, /isUnenteredQuantity\(i\.actualQuantity\)\) return \{ \.\.\.i, currentQuantity: current, actualQuantity: null, delta: null \}/);
    assert.match(b, /!isUnenteredQuantity\(edited\.actualQuantity\)/);
  });
  it("保存の画面は未完了のグループの未入力を null で送り、1 行も無いグループは送らない", () => {
    const i = src.indexOf('fd.set("action", "update_stocktake_quantity");');
    const before = src.slice(src.lastIndexOf("onClick={() => {", i), i);
    assert.match(before, /: enteredActualForIncomplete\(groupId, it\)/);
    assert.match(before, /enteredActualForIncomplete\(groupId, it\) != null\) && !\(itemsOfSaved\(groupId\)\.length > 0 && hasExplicitClear\(groupId\)\)\) continue;/);
    assert.ok(!/\?\? it\?\.actualQuantity \?\? 0\)/.test(before));
  });
  it("一括確定は保存した記録の null の行も mode で決める（確定済みのグループは書き直さない・#203 見直し P1-b）", () => {
    const b = block("confirm_stocktake_all");
    assert.match(b, /resolveSaved: \(list\) => resolveStoredUnentered\(list, unenteredMode\)/);
    assert.ok(b.indexOf("planConfirmAll(") < b.indexOf("adjustInventoryQuantitiesServer("), "在庫を書く前に決める");
    // 確定済みのグループの記録（前の「保存」の 0 を含む）は、窓でも数えない
    assert.ok(!/\.filter\(\(it\) => it && !it\.isExtra && it\.actualQuantity == null\)/.test(src));
  });
  it("取り消しは null（保存だけの未入力）の行を戻さない", () => {
    for (const a of ["reset_stocktake_group", "reset_stocktake_all"]) {
      assert.match(block(a), /\.filter\(\(it\) => !isUnenteredQuantity\(\(it as InventoryCountEntryLike\)\?\.actualQuantity\)\)/, a);
    }
  });
  it("確認の窓は一度 idle 以外を見てから閉じる（見直し P2）", () => {
    assert.match(src, /stocktakeConfirmSawBusyRef\.current = true;/);
    assert.match(src, /if \(stocktakeConfirmSawBusyRef\.current\) \{/);
  });
});
