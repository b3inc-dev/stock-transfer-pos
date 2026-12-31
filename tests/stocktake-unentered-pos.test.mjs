/**
 * POS の棚卸：確定の前に未入力の行の扱いを選ぶ（T さんの決定 #79 2026-12-26 18:13）。
 * Run: node --test tests/stocktake-unentered-pos.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isLineUnentered,
  summarizeUnenteredLines,
  applyUnenteredModeToLines,
} from "../extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeUnentered.js";
import { dedupeLinesByIdentity } from "../extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeLineIdentity.js";

const line = (n, extra = {}) => ({ id: `r${n}`, inventoryItemId: `gid://shopify/InventoryItem/${n}`, currentQuantity: 30, actualQuantity: 0, ...extra });

test("未入力 = 触っていない・実数 0・確定済みでない", () => {
  assert.equal(isLineUnentered(line(1)), true);
  assert.equal(isLineUnentered(line(2, { counted: true })), false, "0 と入れた（触った）行は入力済み");
  assert.equal(isLineUnentered(line(3, { actualQuantity: 4 })), false, "前の下書きの 0 でない行は入力済み");
  assert.equal(isLineUnentered(line(4, { isReadOnly: true })), false, "確定済みの行は数えない");
});

test("summarizeUnenteredLines: 数と数件", () => {
  const s = summarizeUnenteredLines([line(1), line(2, { counted: true }), line(3), line(4), line(5)], 2);
  assert.equal(s.count, 4);
  assert.deepEqual(s.preview.map((l) => l.id), ["r1", "r3"]);
});

test("keep: 未入力の行は実数 = 在庫・unentered（差分 0 なので在庫を書かない）", () => {
  const out = applyUnenteredModeToLines([line(1), line(2, { counted: true }), line(3, { actualQuantity: 7, counted: true })], "keep");
  assert.equal(out[0].actualQuantity, 30);
  assert.equal(out[0].unentered, true);
  assert.equal(out[1].actualQuantity, 0, "入力した 0 は 0 のまま");
  assert.equal(out[1].unentered, undefined);
  assert.equal(out[2].actualQuantity, 7);
});

test("zero: 未入力の行は 0 のまま（今までどおり 0 を書く）", () => {
  const out = applyUnenteredModeToLines([line(1)], "zero");
  assert.equal(out[0].actualQuantity, 0);
  assert.ok(!out[0].unentered);
});

test("重なった行をまとめても「触った」は残る", () => {
  const { lines } = dedupeLinesByIdentity([line(1), line(1, { id: "dup", counted: true })]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].counted, true);
});

test("InventoryCountList.jsx: 窓で選んだ扱いで確定し、触った行に counted を付ける", () => {
  const src = readFileSync(new URL("../extensions/stock-transfer-stocktake/src/screens/stocktake/InventoryCountList.jsx", import.meta.url), "utf8");
  assert.match(src, /const handleComplete = useCallback\(async \(unenteredMode = "keep"\) =>/);
  assert.match(src, /const confirmLines = applyUnenteredModeToLines\(lines, unenteredMode, \{ scopeByGroup: !!isMultipleMode \}\);/);
  const body = src.slice(src.indexOf("const confirmLines = applyUnenteredModeToLines"), src.indexOf("}, [\n", src.indexOf("const confirmLines = applyUnenteredModeToLines")));
  assert.ok(!/buildUpdatedCountFromLocalState\(count, lines,/.test(body), "確定は選んだ扱いで決めた行で組み立てる");
  assert.ok(!/buildAdjustEntries\(lines\)/.test(body));
  assert.equal((src.match(/handleComplete\(unenteredMode\)/g) ?? []).length, 2);
  for (const pat of [/actualQuantity: newActual, counted: true/g, /actualQuantity: num, counted: true/]) assert.ok(pat.test(src), String(pat));
  assert.match(src, /counted: Boolean\(l\?\.counted\)/, "下書きにも残す");
  assert.match(src, /\.\.\.\(i\.unentered \? \{ unentered: true \} : \{\}\)/, "サーバーへの完了報告に unentered を渡す");
});

test("見直し P2（12/27）：同じ商品の行が 2 つあり片方に入れたとき、入れた数が消えない", () => {
  const typed = line(1, { id: "a", actualQuantity: 2, counted: true, currentQuantity: 5 });
  const untouched = line(1, { id: "b", actualQuantity: 0, currentQuantity: 5 });
  // 窓では数えない
  assert.equal(summarizeUnenteredLines([typed, untouched]).count, 0);
  // keep をかけても触っていない方を在庫の数に変えない
  const applied = applyUnenteredModeToLines([untouched, typed], "keep");
  assert.equal(applied[0].actualQuantity, 0);
  assert.ok(!applied[0].unentered);
  // まとめると触った行の数（2）になる（大きい方の 5 にしない）
  const { lines } = dedupeLinesByIdentity(applied);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].actualQuantity, 2);
  // 逆の順でも同じ
  const r2 = dedupeLinesByIdentity(applyUnenteredModeToLines([typed, untouched], "keep")).lines;
  assert.equal(r2[0].actualQuantity, 2);
});

test("触った 0 の行と、在庫の数に変えた未入力の行が重なっても 0 のまま", () => {
  const zeroTyped = line(1, { id: "a", actualQuantity: 0, counted: true, currentQuantity: 5 });
  const other = line(1, { id: "b", actualQuantity: 5, currentQuantity: 5 }); // 前の下書きの 5
  const { lines } = dedupeLinesByIdentity([other, zeroTyped]);
  assert.equal(lines[0].actualQuantity, 0, "触った行の数を使う");
});
