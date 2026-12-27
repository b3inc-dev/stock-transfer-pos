// 仕入の取り消しの確認の窓: 開いた直後の 2 回目のタップで取り消しが始まらない（#79 2026-12-26 ③）
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { CONFIRM_TAP_GUARD_MS, isConfirmTapTooSoon } from "../app/utils/confirm-tap-guard.ts";

test("開いてから 500ms 未満のタップは無視・それ以後は通す", () => {
  assert.equal(CONFIRM_TAP_GUARD_MS, 500);
  assert.equal(isConfirmTapTooSoon(1000, 1000), true);
  assert.equal(isConfirmTapTooSoon(1000, 1499), true);
  assert.equal(isConfirmTapTooSoon(1000, 1500), false);
  assert.equal(isConfirmTapTooSoon(null, 1000), false);
});

test("管理画面の仕入: 「取り消す」と背景の両方で、開いた直後のタップを無視する", () => {
  const src = readFileSync("app/routes/app.purchase.tsx", "utf8");
  const ok = src.slice(src.indexOf("const handleConfirmOk = () => {"), src.indexOf("const exportModalCSV"));
  assert.match(ok, /if \(isConfirmTapTooSoon\(confirmOpenedAtRef\.current, Date\.now\(\)\)\) return;/);
  // 無視の判定は送る前
  assert.ok(ok.indexOf("isConfirmTapTooSoon") < ok.indexOf("fetcher.submit"));
  const dialog = src.slice(src.indexOf('aria-labelledby="purchase-confirm-title"'), src.indexOf('id="purchase-confirm-title"'));
  assert.match(dialog, /closeConfirmIfArmed\(\);/);
  // 窓を開くときに時刻を残す
  assert.match(src, /confirmOpenedAtRef\.current = Date\.now\(\);\s*setConfirmArmed\(false\);\s*setConfirmModalOpen\(true\);/);
  // 窓の形（全アプリの決まり: 見出し「◯◯の取り消し」・赤い「取り消す」）
  assert.match(src, />\s*仕入の取り消し\s*</);
  assert.match(src, />\s*取り消す\s*<\/button>/);
});

test("見直し P3: キーボードでも取り消せる・窓の「キャンセル」も 0.5 秒守る・その間は薄く・何が戻るかを文に", () => {
  const src = readFileSync("app/routes/app.purchase.tsx", "utf8");
  const start = src.indexOf('id="purchase-confirm-title"');
  const dialog = src.slice(start, src.indexOf("コレクション「商品を選ぶ」モーダル", start));
  // キーボード（click の detail が 0）のときだけ onClick で送る（マウスは mousedown で送るので二重にならない）
  assert.match(dialog, /if \(e\.detail === 0\) handleConfirmOk\(\);/);
  // 窓の「キャンセル」も開いた直後は閉じない
  const cancelBtn = dialog.slice(dialog.indexOf("取り消す"));
  assert.match(cancelBtn, /closeConfirmIfArmed\(\);/);
  // 0.5 秒の間は 2 つのボタンを薄く
  assert.equal((dialog.match(/opacity: confirmArmed \? 1 : 0\.5/g) || []).length, 2);
  assert.match(src, /setTimeout\(\(\) => setConfirmArmed\(true\), CONFIRM_TAP_GUARD_MS\);/);
  // 入庫済みか未入庫かで、在庫がどうなるかを書く
  assert.match(src, /入庫した数を、入庫したロケーションの在庫から減らします。/);
  assert.match(src, /まだ入庫していないので、在庫は変わりません。/);
});

test("見直し P3: 押せるようになったら「キャンセル」に focus・Esc で閉じる（0.5 秒の守りつき）・タイマーを止める", () => {
  const src = readFileSync("app/routes/app.purchase.tsx", "utf8");
  assert.match(src, /if \(confirmModalOpen && confirmArmed\) confirmCancelButtonRef\.current\?\.focus\(\);/);
  assert.match(src, /ref=\{confirmCancelButtonRef\}/);
  assert.match(src, /if \(e\.key === "Escape"\) \{\s*e\.stopPropagation\(\);\s*closeConfirmIfArmed\(\);/);
  const close = src.slice(src.indexOf("const closeConfirmIfArmed = () => {"), src.indexOf("const handleConfirmOk"));
  assert.ok(close.indexOf("isConfirmTapTooSoon") < close.indexOf("setConfirmModalOpen(false)"));
  assert.match(src, /confirmArmTimerRef\.current = setTimeout\(\(\) => setConfirmArmed\(true\), CONFIRM_TAP_GUARD_MS\);/);
  assert.match(src, /if \(confirmArmTimerRef\.current\) clearTimeout\(confirmArmTimerRef\.current\);/);
});
