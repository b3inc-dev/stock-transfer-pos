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
import { lineIdentityKey } from "./stocktakeLineIdentity.js";

/** @param {any} l */
export function isLineUnentered(l) {
  if (!l || l.isReadOnly || l.counted) return false;
  const v = Number(l.actualQuantity ?? 0);
  return !Number.isFinite(v) || v === 0;
}

/**
 * 同じ商品の行が 2 つ以上あり、どれかを触っていれば、その商品は未入力ではない（見直し P2 12/27）。
 * 確定のときに重なった行は 1 つにまとめられるので、触っていない方を在庫の数に変えると、入れた数が消える。
 */
function countedKeySet(lines, scopeByGroup) {
  const set = new Set();
  for (const l of lines) {
    if (l && l.counted) {
      const k = lineIdentityKey(l, { scopeByGroup });
      if (k) set.add(k);
    }
  }
  return set;
}

// scopeByGroup: まとめて表示では、別のグループの同じ商品は別の行（A で触っても B は未入力のまま。#203 見直し P2-a）
function unenteredFilter(lines, scopeByGroup = false) {
  const counted = countedKeySet(lines, scopeByGroup);
  return (l) => {
    if (!isLineUnentered(l)) return false;
    const k = lineIdentityKey(l, { scopeByGroup });
    return !(k && counted.has(k));
  };
}

/** 未入力の行の数と、窓に見せる数件 */
export function summarizeUnenteredLines(lines, previewLimit = 3, { scopeByGroup = false } = {}) {
  const src = Array.isArray(lines) ? lines : [];
  const list = src.filter(unenteredFilter(src, scopeByGroup));
  return { count: list.length, preview: list.slice(0, previewLimit) };
}

/**
 * 確定に使う行を mode で決める。
 * - keep: 未入力の行は実数 = 在庫・unentered: true（在庫は書かない・差分 0）
 * - zero: そのまま（未入力の行は実数 0）
 * 同じ商品で触った行があるときは、触っていない行はそのまま（まとめるときに触った行の数が使われる）。
 * @param {any[]} lines
 * @param {"keep" | "zero"} mode
 * @param {{ scopeByGroup?: boolean }} [opts] まとめて表示のときは true（グループごとに見る）
 */
export function applyUnenteredModeToLines(lines, mode, { scopeByGroup = false } = {}) {
  const src = Array.isArray(lines) ? lines : [];
  if (mode === "zero") return src.map((l) => (l && l.unentered ? { ...l, unentered: undefined } : l));
  const isUnentered = unenteredFilter(src, scopeByGroup);
  return src.map((l) => {
    if (!isUnentered(l)) return l;
    const cur = Number(l.currentQuantity ?? 0);
    return { ...l, actualQuantity: Number.isFinite(cur) ? cur : 0, unentered: true };
  });
}
