/* eslint-env node, es2020 */
// i18n ②-10: レシート編集（app.receipts.tsx）の画面の文を辞書に移した。日本語は 1 文字も変えない。
// 帳票の検査のサーバーの日本語の案内は、理由のコードに変える別 PR まで今のまま出す。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { PRINTER_PROFILE_OPTIONS } from "../app/services/receiptPrinterProfile.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

const ja = createTranslate("ja");
const enDict = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));
const src = readFileSync("app/routes/app.receipts.tsx", "utf8");

test("移す前の日本語と同じ（レシート編集）", () => {
  const before = {
    heading: "レシート編集",
    "tab.customer": "取置・お客様控え",
    "tab.store": "取置・店舗控え",
    "tab.outboundRequest": "出庫依頼書",
    tabsLabel: "編集するレシート",
    saveFailedHeading: "レシート設定を保存できませんでした",
    "error.tooLong": "設定の入力文字数を確認してください",
    "error.saveFailed": "保存できませんでした。入力を確認してください",
    editNote: "左で編集すると、右のプレビュー（印字と同じ作り）にすぐ出ます。タブを切り替えても、保存前の変更は残ります。",
    reservationTitle: "取置の発行設定",
    reservationDescription: "お客様控えは店頭での登録後、店舗控えは詳細画面から印刷します。",
    customerCopy: "お客様控えを発行",
    storeCopy: "店舗控えを発行",
    printerLabel: "プリンター補正",
    outboundTitle: "出庫依頼書の印刷設定",
    outboundDescription: "保存済みの依頼内容を、POSの詳細画面から印刷します。",
    paperNote: "58mm と 80mm で別々の書式を保存できます。商品・数量と伝票の情報は、いつも印字されます。",
  };
  for (const [k, v] of Object.entries(before)) {
    assert.equal(ja(`receipts.${k}`), v, k);
    assert.ok(enDict[`receipts.${k}`], `en: ${k}`);
  }
});

test("プリンター補正の選択肢は今のラベルと同じ日本語・英語もある", () => {
  for (const option of PRINTER_PROFILE_OPTIONS) {
    assert.equal(ja(`receipts.printer.${option.value}`), option.label, option.value);
    assert.ok(enDict[`receipts.printer.${option.value}`], `en: ${option.value}`);
  }
});

test("画面に日本語の文が残っていない・Polaris の言語も合わせる", () => {
  assert.deepEqual(findJapaneseText(src), []);
  assert.match(src, /i18n=\{locale === "ja" \? ja : en\}/);
  assert.match(src, /result\.errorCode \? t\(`receipts\.error\.\$\{result\.errorCode\}`\) : result\.error/);
  const codes = [...src.matchAll(/"(\w+)" as ReceiptsError|\? "" : "(\w+)"\) as ReceiptsError/g)].map((m) => m[1] || m[2]).sort();
  assert.deepEqual(codes, ["saveFailed", "tooLong"]);
});
