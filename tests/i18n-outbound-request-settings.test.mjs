/* eslint-env node, es2020 */
// i18n ②-9: 出庫依頼の設定（app.outbound-requests_.settings.tsx）の文を辞書に移した。日本語は 1 文字も変えない。
// サーバーは理由のコードを返し、画面で辞書の文にする。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

const ja = createTranslate("ja");
const enDict = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));
const jaDict = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
const src = readFileSync("app/routes/app.outbound-requests_.settings.tsx", "utf8");
const server = readFileSync("app/utils/outbound-requests.server.ts", "utf8");

test("移す前の日本語と同じ（出庫依頼の設定）", () => {
  const before = {
    heading: "出庫依頼の設定",
    back: "出庫依頼へ戻る",
    backParent: "出庫依頼",
    saved: "保存しました",
    saveFailedHeading: "保存できませんでした",
    "error.stale": "設定が変更されました。読み直してください",
    // 見出しと同じ文にならないよう本文は「もう一度お試しください。」（#215 見直し P3）
    "error.saveFailed": "もう一度お試しください。",
    "error.invalid": "理由の設定を確認してください",
    under: "過少出庫",
    over: "過剰出庫",
    extra: "依頼にないSKUの追加",
    ruleDescription: "出庫依頼にのみ適用します。確定時には最新の設定で再確認します。",
    allow: "許可する",
    reason: "理由入力",
    reasonNone: "不要",
    reasonOptional: "任意",
    reasonRequired: "必須",
    slipTitle: "依頼書の編集",
    slipDescription: "用紙幅・書式・コード・プレビューはレシート編集へ移動しました。",
    slipEdit: "出庫依頼書を編集",
  };
  for (const [k, v] of Object.entries(before)) {
    assert.equal(ja(`outboundRequestSettings.${k}`), v, k);
    assert.ok(enDict[`outboundRequestSettings.${k}`], `en: ${k}`);
  }
  // 「読み直して」の文はサーバーの 409 と同じ
  assert.ok(server.includes(`"${before["error.stale"]}", 409`));
  assert.notEqual(ja("outboundRequestSettings.error.saveFailed"), ja("outboundRequestSettings.saveFailedHeading"), "見出しと本文がちがう");
  assert.equal(enDict["outboundRequestSettings.backParent"], enDict["nav.outboundRequests"], "メニューと同じ英語");
});

test("画面に日本語の文が残っていない", () => {
  assert.deepEqual(findJapaneseText(src), []);
});

test("サーバーは理由のコード・409 だけ stale・知らないコードは保存の失敗の文", () => {
  const line = src.split("\n").find((l) => l.includes("const code: PolicyError ="));
  const codes = [...line.matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((c) => c !== "OUTBOUND_VALIDATION").sort();
  assert.deepEqual(codes, ["invalid", "saveFailed", "stale"]);
  assert.match(src, /detail\?\.status === 409 \? "stale" : detail\?\.code === "OUTBOUND_VALIDATION" \? "invalid" : "saveFailed"/);
  // 「理由の設定を確認」は共通の検査の文と同じ
  assert.ok(readFileSync("extensions/common/outboundRequests.js", "utf8").includes('throw invalid("理由の設定を確認してください")'));
  assert.match(src, /Record<Exclude<PolicyError, "">, string>/);
  assert.match(src, /: "outboundRequestSettings\.error\.saveFailed";/);
  assert.match(src, /\{t\(policyErrorKey\(result\.error\)\)\}/);
  for (const c of codes) assert.ok(jaDict[`outboundRequestSettings.error.${c}`] && enDict[`outboundRequestSettings.error.${c}`], c);
});
