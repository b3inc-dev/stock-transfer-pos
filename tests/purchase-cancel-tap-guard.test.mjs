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
  assert.match(dialog, /isConfirmTapTooSoon\(confirmOpenedAtRef\.current, Date\.now\(\)\)\) return;/);
  // 窓を開くときに時刻を残す
  assert.match(src, /confirmOpenedAtRef\.current = Date\.now\(\);\s*setConfirmModalOpen\(true\);/);
  // 窓の形（全アプリの決まり: 見出し「◯◯の取り消し」・赤い「取り消す」）
  assert.match(src, />\s*仕入の取り消し\s*</);
  assert.match(src, />\s*取り消す\s*<\/button>/);
});
