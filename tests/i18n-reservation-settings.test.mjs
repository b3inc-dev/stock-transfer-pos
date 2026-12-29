/* eslint-env node, es2020 */
// i18n ②-5: 取置の期限（app.reservations_.settings.tsx）の文を辞書に移した。日本語の表示は 1 文字も変えない。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

const ja = createTranslate("ja");
const en = createTranslate("en");
const src = readFileSync("app/routes/app.reservations_.settings.tsx", "utf8");

test("移す前の日本語と同じ", () => {
  const before = {
    "reservationSettings.heading": "取置の期限",
    "reservationSettings.back": "取置へ戻る",
    "reservationSettings.errorHeading": "設定・権限を確認してください",
    "reservationSettings.blockTitle": "受取期限",
    "reservationSettings.blockDescription": "登録日の何日後まで取り置くかを全店舗共通で設定します。変更は新しい取置に適用されます。",
    "reservationSettings.daysLabel": "標準取置日数",
    "reservationSettings.daysUnit": "日",
    "reservationSettings.error.invalidDays": "標準取置日数は1〜365日の整数で入力してください",
    "reservationSettings.error.saveFailed": "設定を保存できませんでした。もう一度お試しください",
  };
  for (const [k, v] of Object.entries(before)) assert.equal(ja(k), v, k);
  assert.equal(ja("reservationSettings.backParent"), ja("reservationSettings.back").replace(/へ戻る$/, ""), "パンくずも前と同じ");
});

test("サーバーは失敗を理由のコードで返し、画面で辞書の文にする", () => {
  assert.match(src, /error: "invalidDays" as SettingsError/);
  assert.match(src, /error: "saveFailed" as SettingsError/);
  // ②-6 で知らないコードは saveFailed の文にした（tests/i18n-reservation-scope.test.mjs）
  assert.match(src, /const resultError = result\?\.error \? t\(SETTINGS_ERROR_KEYS\[result\.error\] \?\? "reservationSettings\.error\.saveFailed"\) : "";/);
});

test("英語がある", () => {
  assert.equal(en("reservationSettings.heading"), "Reservation period");
  assert.equal(en("reservationSettings.error.invalidDays"), "Enter a whole number of days from 1 to 365");
  assert.equal(en("reservationSettings.backParent"), "Reservations");
});

test("画面に日本語の文が残っていない", () => {
  assert.deepEqual(findJapaneseText(src), []);
});
