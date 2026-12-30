/* eslint-env node, es2020 */
// i18n ②-7: 取置の顧客データ（app.reservation-privacy.tsx）の文を辞書に移した。日本語は 1 文字も変えない。
// サーバーは理由のコードを返し、画面で辞書の文にする。あわせて #212 見直しの P3（コードの表を型で止める）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

const ja = createTranslate("ja");
const en = createTranslate("en");
const enDict = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));
const jaDict = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
const src = readFileSync("app/routes/app.reservation-privacy.tsx", "utf8");

test("移す前の日本語と同じ（app.reservation-privacy.tsx）", () => {
  const before = {
    heading: "取置",
    deleted: "連絡先を削除しました",
    loading: "読み込んでいます。",
    loadFailed: "顧客データを取得できませんでした",
    loadFailedBody: "画面を更新してもう一度お試しください。",
    deleteFailedHeading: "連絡先を削除できませんでした",
    "error.stale": "この取置は更新されています。画面を更新してもう一度お試しください",
    "error.deleteFailed": "連絡先を削除できませんでした。もう一度お試しください",
    requestsTitle: "顧客データの開示依頼",
    requestsDescription: "ダウンロードしたデータは、本人確認のうえストアの手順で提供してください。",
    noRequests: "開示依頼はありません。",
    endedTitle: "終了した取置の連絡先",
    endedDescription: "氏名・電話番号・顧客との紐付けを削除できます。古い順に25件ずつ表示します。",
    noEnded: "削除できる連絡先はありません。",
    delete: "連絡先を削除",
    deleteConfirm: "連絡先を削除しますか",
    deleteMessage: "この取置の氏名・電話番号・顧客との紐付けを削除します。在庫と終了履歴は残ります。",
  };
  for (const [k, v] of Object.entries(before)) {
    assert.equal(ja(`reservationPrivacy.${k}`), v, k);
    assert.ok(enDict[`reservationPrivacy.${k}`], `en: ${k}`);
  }
  assert.equal(ja("reservationPrivacy.exportRequest", { date: "2026/12/29" }), "2026/12/29 の依頼を書き出す");
  assert.equal(ja("reservationPrivacy.row", { id: "r1", location: "小倉店" }), "r1・小倉店");
  assert.equal(en("reservationPrivacy.row", { id: "r1", location: "Kokura" }), "r1 · Kokura");
  // 戻る・見出しは取置の期限の画面と同じキー
  assert.equal(ja("reservationSettings.back"), "取置へ戻る");
});

test("画面に日本語の文が残っていない・日付は日本語のとき ja-JP のまま", () => {
  assert.deepEqual(findJapaneseText(src), []);
  assert.match(src, /toLocaleDateString\(locale === "ja" \? "ja-JP" : "en-US"\)/);
});

test("サーバーは理由のコード・知らないコードは削除の失敗の文", () => {
  const codes = [...src.matchAll(/error: "(\w+)" as PrivacyError/g)].map((m) => m[1]).sort();
  assert.deepEqual(codes, ["deleteFailed", "stale"]);
  assert.match(src, /Record<Exclude<PrivacyError, "">, string>/);
  assert.match(src, /: "reservationPrivacy\.error\.deleteFailed";/);
  for (const c of codes) assert.ok(jaDict[`reservationPrivacy.error.${c}`] && enDict[`reservationPrivacy.error.${c}`], c);
});

test("取置の期限のコードの表も型で止める（#212 見直し P3）", () => {
  const settings = readFileSync("app/routes/app.reservations_.settings.tsx", "utf8");
  assert.match(settings, /Record<Exclude<SettingsError, "">, string>/);
  assert.match(settings, /t\(settingsErrorKey\(result\.error\)\)/);
});

test("読み込み中の英語は共通の部品と同じ（#213 見直し P3）", () => {
  assert.equal(en("reservationPrivacy.loading"), en("common.loading"));
});
