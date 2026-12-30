/* eslint-env node, es2020 */
// i18n ②-6: 取置の権限の部品（ReservationScopeAccess.tsx）の文を辞書に移した。日本語は 1 文字も変えない。
// あわせて #211 見直しの P3（取置の期限の知らないコード・英語の単位）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

const ja = createTranslate("ja");
const en = createTranslate("en");
const jaDict = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
const enDict = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));

test("移す前の日本語と同じ（ReservationScopeAccess.tsx）", () => {
  const before = {
    checkFailed: "取置に必要な権限を確認できません。「再確認」を押してもう一度お試しください",
    notGranted: "権限が許可されませんでした。ストア管理者が顧客・注文の読み取りを許可してください",
    updateFailed: "権限を更新できませんでした。アプリの承認状況を確認してください",
    phoneNotGranted: "顧客情報への登録は許可されませんでした。取置の連絡先への保存は引き続き利用できます。",
    phoneUpdateFailed: "顧客情報への登録権限を更新できませんでした。ストア管理者が承認状況を確認してください。",
    readTitle: "取置の読み取り権限",
    checking: "権限を確認しています。",
    readCheckFailed: "読み取り権限を確認できませんでした。",
    readMissing: "初回は、ストア管理者が顧客と決済済み注文の読み取りを許可してください。",
    readGranted: "顧客・注文の読み取りは許可されています。",
    recheck: "再確認",
    busy: "確認中…",
    allow: "権限を許可",
    readNote: "承認後はPOSの取置タイルから受付できます。",
    phoneTitle: "顧客情報への電話番号登録",
    phoneGranted: "顧客情報への登録は許可されています。",
    phoneDescription: "未登録の電話番号を、取置の連絡先だけでなくShopifyの顧客情報にも登録できます。利用する場合はストア管理者が許可してください。",
    phoneAllow: "顧客情報への登録を許可",
    phoneNote: "受付時に「顧客情報にも登録する」を選んだ場合だけ保存します。許可しなくても、取置の連絡先は入力できます。公開版ではShopifyの顧客データ利用承認も必要です。",
  };
  for (const [k, v] of Object.entries(before)) assert.equal(ja(`reservationScope.${k}`), v, k);
  for (const k of Object.keys(before)) assert.ok(enDict[`reservationScope.${k}`], `en: ${k}`);
});

test("部品に日本語の文が残っていない・t を依存に入れている", () => {
  const src = readFileSync("app/components/ReservationScopeAccess.tsx", "utf8");
  assert.deepEqual(findJapaneseText(src), []);
  assert.match(src, /\}, \[bridge, onError, t\]\);/);
});

test("取置の期限: 知らないコードはキーの名前でなく保存の失敗の文（#211 見直し P3）", () => {
  const src = readFileSync("app/routes/app.reservations_.settings.tsx", "utf8");
  assert.match(src, /t\(settingsErrorKey\(result\.error\)\)/);
  assert.match(src, /: "reservationSettings\.error\.saveFailed";/);
  // 返しうるコードはすべて ja・en の辞書にある
  const codes = [...src.matchAll(/error: "(\w+)" as SettingsError/g)].map((m) => m[1]);
  assert.deepEqual(codes.sort(), ["invalidDays", "saveFailed"]);
  for (const c of codes) {
    assert.ok(jaDict[`reservationSettings.error.${c}`] && enDict[`reservationSettings.error.${c}`], c);
    assert.match(src, new RegExp(`${c}: "reservationSettings\\.error\\.${c}"`));
  }
});

test("取置の期限の英語の単位は 1 でも読める形", () => {
  assert.equal(en("reservationSettings.daysUnit"), "day(s)");
  assert.equal(en("reservationSettings.daysLabel"), "Default hold period (days)");
  assert.equal(ja("reservationSettings.daysUnit"), "日", "日本語は前のまま");
});
