/* eslint-env node, es2020 */
// #203 見直し P1-b・T さんの決定（12/27 22:58）・P2-a・P2-b の試験
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import {
  clearedSavedRow,
  isConfirmedGroup,
  itemsOf,
  mergeSavedRows,
  planConfirmAll,
  removeGroups,
  savedMapOf,
  savedQuantity,
  setGroup,
} from "../app/utils/stocktake-saved-items.ts";
import { resolveStoredUnentered } from "../app/utils/stocktake-unentered.ts";
import { mergePendingCompleteIntoCounts } from "../app/utils/stocktake-pending-complete-merge.ts";
import { applyUnenteredModeToLines, summarizeUnenteredLines } from "../extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeUnentered.js";

const src = readFileSync(new URL("../app/routes/app.inventory-count.tsx", import.meta.url), "utf8");
const block = (action) => {
  const start = src.indexOf(`if (actionTypeNorm === "${action}") {`);
  return src.slice(start, src.indexOf("if (actionTypeNorm ===", start + 10));
};

describe("保存した記録（savedGroupItems）の小さな道具", () => {
  it("キーの形（GID と数字）が違っても同じグループとして扱う", () => {
    const m = { "gid://shopify/Collection/10": [{ inventoryItemId: "1", actualQuantity: 3 }] };
    assert.equal(itemsOf(m, "10").length, 1);
    assert.equal(isConfirmedGroup(m, "10"), true);
    assert.equal(isConfirmedGroup(m, "11"), false);
    const next = setGroup(m, "10", [{ inventoryItemId: "2", actualQuantity: 1 }]);
    assert.deepEqual(Object.keys(next), ["gid://shopify/Collection/10"], "前と同じキーに書く");
    assert.deepEqual(removeGroups(next, ["10"]), {});
    assert.equal(m["gid://shopify/Collection/10"][0].inventoryItemId, "1", "元は変えない");
  });
  it("保存した数を引く（未入力・壊れた値は null）", () => {
    const saved = { A: [{ inventoryItemId: "1", actualQuantity: 4 }, { inventoryItemId: "2", actualQuantity: null }, { inventoryItemId: "3", actualQuantity: "x" }] };
    assert.equal(savedQuantity(saved, "A", "1"), 4);
    assert.equal(savedQuantity(saved, "A", "2"), null);
    assert.equal(savedQuantity(saved, "A", "3"), null);
    assert.equal(savedQuantity(saved, "B", "1"), null);
    assert.deepEqual(savedMapOf(null), {});
    assert.deepEqual(savedMapOf({ savedGroupItems: [] }), {});
  });
});

describe("保存した数がある行を空にしたか（clearedSavedRow・#203 見直し 5 回目 P3）", () => {
  const saved = { "gid://shopify/Collection/10": [{ inventoryItemId: "1", actualQuantity: 4 }, { inventoryItemId: "2", actualQuantity: null }] };
  it("保存した数がある行を空にした → true", () => {
    assert.equal(clearedSavedRow(saved, "10", { 1: null }), true);
  });
  it("打ってから消しただけの行（保存した数が無い・保存の行も無い）→ false", () => {
    assert.equal(clearedSavedRow(saved, "10", { 2: null }), false, "保存した記録が未入力の行");
    assert.equal(clearedSavedRow(saved, "10", { 99: null }), false, "保存した記録に無い行（今のリストと合わないとき）");
  });
  it("数を入れた行・触っていない → false", () => {
    assert.equal(clearedSavedRow(saved, "10", { 1: 3 }), false);
    assert.equal(clearedSavedRow(saved, "10", {}), false);
    assert.equal(clearedSavedRow(saved, "10", undefined), false);
    assert.equal(clearedSavedRow({}, "10", { 1: null }), false, "保存した記録が無いグループ");
  });
});

describe("送られた行だけを保存に重ねる（mergeSavedRows・#207 見直し P3）", () => {
  const prev = [
    { inventoryItemId: "A", actualQuantity: 4 },
    { inventoryItemId: "B", actualQuantity: 7 }, // 今の商品リストに無い行
  ];
  it("行 A を空にしても、送られていない行 B の保存は残る", () => {
    const out = mergeSavedRows(prev, [{ inventoryItemId: "A", actualQuantity: null }]);
    assert.deepEqual(out.map((r) => [r.inventoryItemId, r.actualQuantity]), [["B", 7], ["A", null]]);
  });
  it("送られた行は新しい値に置きかえ、新しい行は足す", () => {
    const out = mergeSavedRows(prev, [{ inventoryItemId: "A", actualQuantity: 2 }, { inventoryItemId: "C", actualQuantity: 0 }]);
    assert.deepEqual(out.map((r) => [r.inventoryItemId, r.actualQuantity]), [["B", 7], ["A", 2], ["C", 0]], "0 は数として残す");
  });
  it("数の入った行が 1 つも残らなければ空（グループの保存を消す）", () => {
    assert.deepEqual(mergeSavedRows([{ inventoryItemId: "A", actualQuantity: 4 }], [{ inventoryItemId: "A", actualQuantity: null }]), []);
    assert.deepEqual(mergeSavedRows([], [{ inventoryItemId: "A", actualQuantity: null }]), []);
  });
  it("前の記録を変えない", () => {
    mergeSavedRows(prev, [{ inventoryItemId: "A", actualQuantity: null }]);
    assert.equal(prev[0].actualQuantity, 4);
  });
});

describe("一括確定で書くグループ（planConfirmAll）", () => {
  const resolveSaved = (list) => resolveStoredUnentered(list, "keep");
  it("確定済みのグループは書き直さない（前の保存で 0 が入った記録も）・キャンセルしたグループも書かない", () => {
    const plan = planConfirmAll({
      allIds: ["A", "B", "C", "D"],
      groupItems: { A: [{ inventoryItemId: "1", currentQuantity: 30, actualQuantity: 0 }] },
      saved: { B: [{ inventoryItemId: "2", currentQuantity: 5, actualQuantity: null }, { inventoryItemId: "3", currentQuantity: 5, actualQuantity: 2 }] },
      cancelledIds: ["D"],
      payload: { C: [{ inventoryItemId: "4", currentQuantity: 1, actualQuantity: 1 }], D: [{ inventoryItemId: "5", currentQuantity: 1, actualQuantity: 0 }] },
      resolveSaved,
    });
    assert.deepEqual(plan.map((p) => [p.groupId, p.from]), [["B", "saved"], ["C", "payload"]]);
    const b = plan[0].items;
    assert.deepEqual([b[0].actualQuantity, b[0].unentered], [5, true], "保存の未入力は選んだ扱い（keep）");
    assert.equal(b[1].actualQuantity, 2, "保存した数はそのまま");
  });
  it("画面から送られた明細があれば、保存した記録より先に使う", () => {
    const plan = planConfirmAll({
      allIds: ["B"],
      groupItems: {},
      saved: { B: [{ inventoryItemId: "2", currentQuantity: 5, actualQuantity: 1 }] },
      cancelledIds: [],
      payload: { B: [{ inventoryItemId: "2", currentQuantity: 5, actualQuantity: 3 }] },
      resolveSaved,
    });
    assert.equal(plan[0].from, "payload");
    assert.equal(plan[0].items[0].actualQuantity, 3);
  });
});

describe("管理画面の action（app.inventory-count.tsx）", () => {
  it("保存は、まだ確定していないグループを savedGroupItems に書く（groupItems には書かない）", () => {
    const b = block("update_stocktake_quantity");
    assert.match(b, /if \(!isConfirmedGroup\(groupItemsMap as Record<string, unknown\[\]>, gId\)\) \{[\s\S]{0,900}setSavedGroup\(savedMap, gId, mergedRows\)/);
    assert.match(b, /\{ \.\.\.c, groupItems: groupItemsMap, savedGroupItems: savedMap \}/);
    assert.match(b, /return \{ ok: true, savedCountId: String\(count\.id\), groupItems: groupItemsMap, savedGroupItems: savedMap \};/);
  });
  it("このグループを確定・取り消し・全部の取り消しで、保存した記録を消す", () => {
    assert.match(block("confirm_stocktake_group"), /savedGroupItems: savedAfter/);
    assert.match(block("reset_stocktake_group"), /savedGroupItems: savedAfter/);
    assert.match(block("reset_stocktake_all"), /savedGroupItems: \{\}/);
  });
  it("一括確定は planConfirmAll で書くグループを決め、読み直した棚卸で確定済みのグループも上書きしない", () => {
    const b = block("confirm_stocktake_all");
    assert.match(b, /const plan = planConfirmAll\(/);
    assert.match(b, /for \(const \{ groupId, items \} of plan\)/);
    assert.match(b, /if \(isConfirmedGroup\(map as Record<string, unknown\[\]>, groupId\)\) continue;/);
    assert.match(b, /savedGroupItems: savedAfter/);
    assert.ok(!/existing\.length > 0 \? existing : \(incompletePayload/.test(b), "確定済みの記録で書き直す古い形が残っていない");
  });
  it("完了の数え方は groupItems だけ（保存した記録では完了にしない）", () => {
    for (const a of ["confirm_stocktake_group", "confirm_stocktake_all", "cancel_stocktake_group", "cancel_stocktake"]) {
      assert.ok(!/getGroupItemsByKey\([^)]*savedGroupItems/.test(block(a)), a);
    }
  });
});

describe("管理画面の窓（保存した数の表示と送り方）", () => {
  it("入力が無い行は保存した数を使い、空にした行は未入力（null）にする", () => {
    const fn = src.slice(src.indexOf("const enteredActualForIncomplete = "), src.indexOf("const revalidator = useRevalidator();"));
    assert.match(fn, /Object\.prototype\.hasOwnProperty\.call\(edited, id\)/);
    assert.match(fn, /return savedQuantity\(savedMapOf\(modalCount/);
    assert.equal((src.match(/\[String\(it\.inventoryItemId\)\]: null \}/g) || []).length, 2, "空にしたら null を入れる（2 つの表）");
    assert.ok(!src.includes("delete nextGroup[String(it.inventoryItemId)];"));
  });
  it("保存した数を入力欄・差分・確定前の表に出す", () => {
    assert.equal((src.match(/value=\{enteredActualForIncomplete\(String\((groupId|singleGroupId)\), it as InventoryCountEntryLike\) \?\? ""\}/g) || []).length, 2);
    assert.equal((src.match(/enteredActualForIncomplete\(String\((groupId|singleGroupId)\), it as InventoryCountEntryLike\) \?\? "-"/g) || []).length, 2);
  });
  it("保存の答えで、窓の棚卸に 2 つの記録をすぐ入れる", () => {
    assert.match(src, /savedGroupItems: d\.savedGroupItems \}/);
  });
  it("見直し P2-1: 保存した記録があるグループは全部を空にしても送り、サーバーは保存した記録を消す", () => {
    assert.match(src, /enteredActualForIncomplete\(groupId, it\) != null\) && !hasExplicitClear\(groupId\)\) continue;/);
    // 触っていないだけでは送らない（保存した記録の商品が今のリストと合わなくても消さない・4 回目 P3）
    assert.match(src, /clearedSavedRow\(savedMapOf\(modalCount as \{ savedGroupItems\?: unknown \} \| null\), groupId, modalEditedQuantities\[groupId\]\)/);
    const b = block("update_stocktake_quantity");
    assert.match(b, /const mergedRows = mergeSavedRows\(itemsOf\(savedMap, gId\), sentRows\);\s*savedMap = mergedRows\.length > 0 \? setSavedGroup\(savedMap, gId, mergedRows\) : removeGroups\(savedMap, \[gId\]\);/);
  });
  it("見直し 4 回目 P3: 保存にも版を送る", () => {
    const i = src.indexOf('fd.set("action", "update_stocktake_quantity");');
    assert.match(src.slice(i, i + 300), /fd\.set\("inventoryCountsVersion", String\(inventoryCountsVersion\)\);/);
  });
  it("見直し P3: このグループを確定は、確定済み・キャンセル済み・終わった棚卸では在庫を書かない", () => {
    const b = block("confirm_stocktake_group");
    const guard = b.indexOf("このグループはもう確定されています");
    assert.ok(guard > 0 && guard < b.indexOf("adjustInventoryQuantitiesServer("));
    assert.ok(b.indexOf("このグループはキャンセルされています") < b.indexOf("adjustInventoryQuantitiesServer("));
    assert.ok(b.indexOf("この棚卸は終わっています") < b.indexOf("adjustInventoryQuantitiesServer("));
  });
  it("見直し P3: 一括キャンセルは、保存した数が在庫に書かれないことを窓で知らせる（保存が無いときの文は前のまま）", () => {
    assert.match(src, /保存した数があるグループが \$\{savedGroupCount\} 件あります。キャンセルすると、保存した数は在庫に書かれません。/);
    assert.match(src, /if \(!confirm\(msg \+ savedNote\)\) return;/);
    assert.match(src, /"棚卸全体をキャンセルしますか？在庫は変更されません。"/);
  });
  it("見直し P2-b: 同じ答えを 2 回扱わない（revalidator を依存に入れない）", () => {
    assert.match(src, /if \(!d \|\| handledHistoryActionDataRef\.current === d\) return;/);
    assert.ok(!src.includes("}, [historyActionFetcher.data, revalidator]);"));
  });
});

describe("POS で確定したら、そのグループの保存した記録を消す", () => {
  it("mergePendingCompleteIntoCounts", () => {
    const counts = [{ id: "c1", productGroupIds: ["A", "B"], groupItems: {}, savedGroupItems: { A: [{ inventoryItemId: "1", actualQuantity: 2 }], B: [{ inventoryItemId: "2", actualQuantity: 1 }] } }];
    const r = mergePendingCompleteIntoCounts({
      inventoryCounts: counts,
      countId: "c1",
      completedGroups: [{ groupId: "gid://shopify/Collection/A", items: [{ inventoryItemId: "1", currentQuantity: 3, actualQuantity: 2 }] }],
    });
    const c = r.updatedCounts[0];
    assert.deepEqual(Object.keys(c.savedGroupItems), ["B"]);
  });
});

describe("見直し P2-a: POS のまとめて表示はグループごとに未入力を見る", () => {
  const lines = [
    { productGroupId: "A", inventoryItemId: "1", currentQuantity: 5, actualQuantity: 2, counted: true },
    { productGroupId: "B", inventoryItemId: "1", currentQuantity: 5, actualQuantity: 0 },
  ];
  it("まとめて表示では、A で触っても B の同じ商品は未入力", () => {
    assert.equal(summarizeUnenteredLines(lines, 3, { scopeByGroup: true }).count, 1);
    const out = applyUnenteredModeToLines(lines, "keep", { scopeByGroup: true });
    assert.deepEqual([out[1].actualQuantity, out[1].unentered], [5, true]);
  });
  it("1 つのグループの表示（前の形）では、同じ商品の行は触った方に合わせる", () => {
    assert.equal(summarizeUnenteredLines(lines).count, 0);
  });
});

describe("保存した記録もパートに分けて書く（1 パート 32 KB を超えない）", () => {
  const posSrc = readFileSync(new URL("../extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js", import.meta.url), "utf8");
  const fnText = (src, name) => {
    const start = src.indexOf(`function ${name}(`);
    const end = src.indexOf("\n}\n", start);
    return src.slice(start, end + 2);
  };
  // POS の split / merge をそのまま取り出して動かす（管理画面も同じ形・下の試験で確かめる）
  const { split, merge } = new Function(
    `const INVENTORY_COUNTS_CHUNK_BYTES = 32000;\n${fnText(posSrc, "splitCountIntoParts")}\n${fnText(posSrc, "mergeCountParts")}\nreturn { split: splitCountIntoParts, merge: mergeCountParts };`
  )();
  const row = (i) => ({ inventoryItemId: `gid://shopify/InventoryItem/${100000 + i}`, variantId: `gid://shopify/ProductVariant/${200000 + i}`, sku: `SKU-${i}`, title: `商品 ${i} / サイズ M`, currentQuantity: 10, actualQuantity: i % 3 === 0 ? null : 4 });
  it("大きな保存（800 行）でも各パートは 32 KB 以下で、読み直すと元どおり", () => {
    const count = {
      id: "c1", status: "in_progress", productGroupIds: ["A", "B"],
      groupItems: { A: Array.from({ length: 300 }, (_, i) => row(i)) },
      savedGroupItems: { B: Array.from({ length: 800 }, (_, i) => row(1000 + i)) },
    };
    const parts = split(count);
    assert.ok(parts.length > 2);
    for (const p of parts) assert.ok(JSON.stringify(p).length <= 32000, `part ${p.partIndex}`);
    assert.equal(parts[0].countMeta.savedGroupItems, undefined, "メタには入れない");
    const back = merge(JSON.parse(JSON.stringify(parts)));
    assert.deepEqual(back.groupItems, count.groupItems);
    assert.deepEqual(back.savedGroupItems, count.savedGroupItems);
  });
  it("保存した記録が無い棚卸は、前と同じ形（savedGroupItems を付けない）", () => {
    const parts = split({ id: "c2", groupItems: { A: [row(1)] } });
    assert.equal("savedGroupItems" in parts[0], false);
    assert.equal("savedGroupItems" in merge(parts), false);
  });
  it("管理画面の split / merge も保存した記録を同じように扱う", () => {
    const s = readFileSync(new URL("../app/routes/app.inventory-count.tsx", import.meta.url), "utf8");
    const sp = fnText(s, "splitCountIntoParts");
    const mg = fnText(s, "mergeCountParts");
    assert.match(sp, /delete countMeta\.savedGroupItems;/);
    assert.match(sp, /entries\.push\(\{ g, item, saved: true \}\)/);
    assert.match(sp, /savedGroupItems: \{ \.\.\.current\.savedGroupItems \}/);
    assert.match(mg, /if \(Object\.keys\(saved\)\.length > 0\) base\.savedGroupItems = saved;/);
  });
});

describe("本番で途中の棚卸を読むだけで見分ける（scripts/stocktake）", async () => {
  const { buildReport, mergeChunks } = await import("../scripts/stocktake/in-progress-report.mjs");
  const r = (id, cur, act) => ({ inventoryItemId: `gid://shopify/InventoryItem/${id}`, currentQuantity: cur, actualQuantity: act });
  it("前の「保存」で入った 0（履歴なし）と、確定で書いた記録（履歴あり）を分ける", () => {
    const counts = [
      { id: "count_1", status: "in_progress", productGroupIds: ["A", "B", "C", "D", "E"], cancelledGroupIds: ["E"],
        groupItems: { A: [r(1, 30, 0), r(2, 5, 0)], B: [r(3, 4, 2)], C: [r(4, 3, 3)], E: [r(9, 9, 0)] } },
      { id: "count_2", status: "completed", productGroupIds: ["A"], groupItems: { A: [r(1, 1, 0)] } },
    ];
    const rep = buildReport(counts, [{ sourceId: "count_1", inventoryItemId: "gid://shopify/InventoryItem/3", quantityAfter: 2, timestamp: "2026-12-01T00:00:00Z" }]);
    assert.equal(rep.length, 1, "確定済みの棚卸は出さない");
    const st = Object.fromEntries(rep[0].groups.map((g) => [g.groupId, g.state]));
    assert.deepEqual(st, { A: "saveOnly", B: "written", C: "noDiff", D: "unconfirmed", E: "saveOnly" });
    assert.equal(rep[0].groups[0].zeroRows, 2);
    assert.equal(rep[0].needsLook, true);
  });
  it("取り消して帳簿に戻したのに記録が残ったグループを reverted と出す（#203 見直し P2-2）", () => {
    const counts = [{ id: "count_9", status: "in_progress", productGroupIds: ["A", "B"], groupItems: { A: [r(1, 30, 0), r(2, 5, 3)], B: [r(3, 4, 2), r(4, 6, 1)] } }];
    const logs = [
      // A: 確定（0・3）→ 取り消し（30・5）。いちばん新しい行は帳簿の数
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/1", quantityAfter: 0, timestamp: "2026-12-01T01:00:00Z" },
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/1", quantityAfter: 30, timestamp: "2026-12-01T02:00:00Z" },
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/2", quantityAfter: 5, timestamp: "2026-12-01T02:00:00Z" },
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/2", quantityAfter: 3, timestamp: "2026-12-01T01:00:00Z" },
      // B: 1 行は確定・1 行は戻した → 混ざっている
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/3", quantityAfter: 2, timestamp: "2026-12-01T01:00:00Z" },
      { sourceId: "count_9", inventoryItemId: "gid://shopify/InventoryItem/4", quantityAfter: 6, timestamp: "2026-12-01T01:00:00Z" },
    ];
    const g = buildReport(counts, logs)[0].groups;
    assert.deepEqual(g.map((x) => [x.groupId, x.state, x.revertedRows]), [["A", "reverted", 2], ["B", "partial", 1]]);
    assert.equal(buildReport(counts, logs)[0].needsLook, true);
  });
  it("chunk のパートを結合する（保存した記録も）", () => {
    const merged = mergeChunks([[{ _part: true, countId: "c", partIndex: 1, groupItems: { A: [r(2, 1, 1)] }, savedGroupItems: { B: [r(5, 1, null)] } }],
      [{ _part: true, countId: "c", partIndex: 0, countMeta: { id: "c", status: "in_progress" }, groupItems: { A: [r(1, 1, 1)] } }]]);
    assert.equal(merged[0].groupItems.A.length, 2);
    assert.equal(merged[0].savedGroupItems.B.length, 1);
  });
  it("確かめの道具は書き込みを 1 つもしない", () => {
    for (const f of ["inspect-in-progress.mjs", "in-progress-report.mjs"]) {
      const s = readFileSync(new URL(`../scripts/stocktake/${f}`, import.meta.url), "utf8");
      assert.ok(!/\bmutation\b|metafieldsSet|metafieldsDelete|\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$execute|\$transaction/.test(s), f);
    }
  });
});
