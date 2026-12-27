/**
 * POS の棚卸で実数が入っていない行（未入力）の扱い（T さんの決定 #79 2026-12-26 18:13）。
 * 管理画面の app/utils/stocktake-unentered.ts と同じ決まり。
 *
 * POS の行は実数 0 から始まる（スキャンで積み上げる）ので、0 と未入力を分けるため、
 * スキャン・＋−・直接入力・全数量反映で触った行に counted: true を付ける。
 * 未入力 = 確定済みでない・counted でない・実数 0 の行（前の下書きの行は counted が無いので、0 の行は未入力として尋ねる）。
 *
 * 確定の前に窓で選ぶ:
 * - keep（おすすめ・既定）: 未入力の行は在庫を変えずに確定。記録も 0 にしない（実数 = 在庫・unentered: true）
 * - zero: 未入力を 0 として確定（本当に 0 個のとき）
 */

/** @param {any} l */
export function isLineUnentered(l) {
  if (!l || l.isReadOnly || l.counted) return false;
  const v = Number(l.actualQuantity ?? 0);
  return !Number.isFinite(v) || v === 0;
}

/** 未入力の行の数と、窓に見せる数件 */
export function summarizeUnenteredLines(lines, previewLimit = 3) {
  const list = (Array.isArray(lines) ? lines : []).filter(isLineUnentered);
  return { count: list.length, preview: list.slice(0, previewLimit) };
}

/**
 * 確定に使う行を mode で決める。
 * - keep: 未入力の行は実数 = 在庫・unentered: true（在庫は書かない・差分 0）
 * - zero: そのまま（未入力の行は実数 0）
 * @param {any[]} lines
 * @param {"keep" | "zero"} mode
 */
export function applyUnenteredModeToLines(lines, mode) {
  const src = Array.isArray(lines) ? lines : [];
  if (mode === "zero") return src.map((l) => (l && l.unentered ? { ...l, unentered: undefined } : l));
  return src.map((l) => {
    if (!isLineUnentered(l)) return l;
    const cur = Number(l.currentQuantity ?? 0);
    return { ...l, actualQuantity: Number.isFinite(cur) ? cur : 0, unentered: true };
  });
}
