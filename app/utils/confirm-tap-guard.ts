// 確認の窓が開いた直後のタップを無視する（仕入の取り消し・#79 2026-12-26 ③）。
// 「取り消し」を 2 回続けて押すと、2 回目が開いたばかりの窓の「取り消す」や背景に当たり、
// 確かめる前に在庫の戻しが始まったり、窓がすぐ閉じたりする。開いてから少しの間は、窓のボタンも背景も反応させない。
// 無視したときは窓を開いたままにする（押し直せば進む）。
export const CONFIRM_TAP_GUARD_MS = 500;

export function isConfirmTapTooSoon(openedAt: number | null, now: number, guardMs = CONFIRM_TAP_GUARD_MS): boolean {
  if (openedAt == null) return false;
  return now - openedAt < guardMs;
}
