// 英語の切り替え ②（メニュー）: 日本語の表示が 1 文字も変わらないことを固定する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJaStrings } from "../scripts/i18n/find-ja-strings.mjs";

// 移す前の日本語（AppNavBar.tsx・app.tsx の s-app-nav・ReservationNav.tsx にあった文）
const JA_BEFORE = {
  "nav.home": "ホーム",
  "nav.settings": "設定",
  "nav.inventoryInfo": "在庫情報",
  "nav.history": "入出庫",
  "nav.outboundRequests": "出庫依頼",
  "nav.purchase": "仕入",
  "nav.order": "発注",
  "nav.loss": "ロス",
  "nav.stocktake": "棚卸",
  "nav.adjustment": "調整",
  "nav.reservations": "取置",
  "nav.receipts": "レシート編集",
  "nav.plan": "料金プラン",
  "reservationNav.settings": "設定",
  "reservationNav.customers": "顧客データ",
  "reservationNav.history": "履歴",
  "reservationNav.label": "取置のメニュー",
};

test("メニューの日本語は移す前と同じ", () => {
  const t = createTranslate("ja");
  for (const [k, v] of Object.entries(JA_BEFORE)) assert.equal(t(k), v, k);
});

test("メニューの英語がある（キーのままではない）", () => {
  const t = createTranslate("en");
  for (const k of Object.keys(JA_BEFORE)) {
    assert.notEqual(t(k), k, k);
    assert.ok(!/[\u3040-\u30ff\u4e00-\u9fff]/.test(t(k)), `${k} が日本語のまま`);
  }
});

test("メニューのファイルに日本語の文が残っていない（コメントは除く）", () => {
  for (const f of ["app/components/AppNavBar.tsx", "app/components/ReservationNav.tsx"]) {
    assert.deepEqual(findJaStrings(readFileSync(f, "utf8")), [], f);
  }
  const app = readFileSync("app/routes/app.tsx", "utf8");
  assert.ok(!app.includes("<s-app-nav>"), "s-app-nav は AppSideNav に移した");
  assert.match(app, /<AppSideNav /);
});

test("左のメニューの並びは前と同じ（取置が調整の前）・上のメニューは調整が取置の前", () => {
  const src = readFileSync("app/components/AppNavBar.tsx", "utf8");
  const side = src.slice(src.indexOf("export function AppSideNav"));
  const order = [...side.matchAll(/t\("(nav\.\w+)"\)/g)].map((m) => m[1]);
  assert.deepEqual(order, ["nav.home", "nav.settings", "nav.inventoryInfo", "nav.history", "nav.outboundRequests", "nav.purchase", "nav.order", "nav.loss", "nav.stocktake", "nav.reservations", "nav.adjustment", "nav.receipts", "nav.plan"]);
  const bar = src.slice(src.indexOf("export function AppNavBar"), src.indexOf("export function AppSideNav"));
  const barOrder = [...bar.matchAll(/t\("(nav\.\w+)"\)/g)].map((m) => m[1]);
  assert.deepEqual(barOrder, ["nav.home", "nav.settings", "nav.inventoryInfo", "nav.history", "nav.outboundRequests", "nav.purchase", "nav.order", "nav.loss", "nav.stocktake", "nav.adjustment", "nav.reservations", "nav.receipts", "nav.plan"]);
});
