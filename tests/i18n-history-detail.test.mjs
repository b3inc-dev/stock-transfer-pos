// 英語の切り替え ②-2（入出庫の履歴の詳細）: 日本語の表示が 1 文字も変わらないことを固定する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";

// 移す前の画面に出ていた日本語（app.history.$id.tsx）。差し込みは例の値で組み立てたもの。
const ja = createTranslate("ja");
const en = createTranslate("en");

test("履歴の詳細の日本語は移す前と同じ", () => {
  assert.equal(ja("historyDetail.headingOutbound"), "出庫履歴詳細");
  assert.equal(ja("historyDetail.headingInbound"), "入庫履歴詳細");
  assert.equal(ja("historyDetail.back"), "入出庫へ戻る");
  assert.equal(ja("historyDetail.info"), "履歴情報");
  assert.equal(ja("historyDetail.origin", { name: "本店" }), "出庫元: 本店");
  assert.equal(ja("historyDetail.destination", { name: "小倉店" }), "入庫先: 小倉店");
  assert.equal(ja("historyDetail.date", { date: "2026-12-28" }), "日付: 2026-12-28");
  assert.equal(ja("historyDetail.items"), "商品明細");
  assert.equal(ja("historyDetail.noItems"), "商品明細がありません");
  assert.equal(ja("historyDetail.noTitle"), "(商品名なし)");
  assert.equal(ja("historyDetail.barcode", { barcode: "4901234567890" }), "JAN: 4901234567890");
  assert.equal(ja("historyDetail.sku", { sku: "AB-1" }), "SKU: AB-1", "移す前の「SKU: {item.sku}」と同じ");
  assert.equal(ja("historyDetail.options", { options: "赤 / M" }), "オプション: 赤 / M");
  assert.equal(ja("historyDetail.quantity", { quantity: 3 }), "数量: 3");
  // 値が無いときも、前（JSX で空になった）と同じく空で出す
  assert.equal(ja("historyDetail.origin", { name: "" }), "出庫元: ");
  assert.equal(ja("historyDetail.quantity", { quantity: "" }), "数量: ");
});

test("履歴の詳細の英語がある", () => {
  assert.equal(en("historyDetail.headingOutbound"), "Outbound transfer details");
  assert.equal(en("historyDetail.quantity", { quantity: 3 }), "Quantity: 3");
  assert.equal(en("historyDetail.origin", { name: "Main" }), "Origin: Main");
  assert.equal(en("historyDetail.destination", { name: "Shop" }), "Destination: Shop");
  assert.equal(en("historyDetail.options", { options: "M / Red" }), "Variant: M / Red");
  assert.equal(en("historyDetail.sku", { sku: "AB-1" }), "SKU: AB-1");
});

test("履歴の詳細の画面に日本語の文が残っていない（コメントは除く）", () => {
  const code = readFileSync("app/routes/app.history.$id.tsx", "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const left = code.split("\n").filter((l) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(l));
  assert.deepEqual(left, []);
});
