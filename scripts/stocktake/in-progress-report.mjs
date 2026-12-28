/* eslint-env node, es2020 */
// 本番で途中のまま残っている棚卸を「読むだけ」で見分けるための判定（入出力なし・試験あり）。
// 使い方は docs/STOCKTAKE_SAVED_RECORDS.md。#203 見直し P1-b・T さんの決定（12/27 22:58）

const lastId = (v) => {
  const s = String(v ?? "").trim();
  return s.split("/").pop() || s;
};
const isNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

/** 途中の棚卸（確定・キャンセル以外） */
export function isInProgressCount(c) {
  return !!c && c.status !== "completed" && c.status !== "cancelled";
}

/**
 * 1 件の棚卸の groupItems（確定の記録）を、在庫の履歴（inventory_count・sourceId＝棚卸 ID）と比べて分ける。
 * 差のある行ごとに、この棚卸の履歴のいちばん新しい行の quantityAfter を見る:
 *   記録の実数と同じ → 確定で在庫に書いた / 帳簿の数（currentQuantity）と同じ → 取り消しで帳簿に戻した / 履歴なし
 * - written: 差のある行がすべて「確定で書いた」
 * - reverted: 差のある行がすべて「取り消しで戻した」のに記録が残っている（取り消したグループが記録に戻る前からの不具合 #203 見直し P2-2）
 * - saveOnly: 差のある行が 1 つも履歴に無い（前の「保存」で入った記録の疑い。在庫には書かれていない）
 * - partial: 上のどれでもない（混ざっている・quantityAfter が読めない。1 件ずつ見る）
 * - noDiff: 差のある行が無い（確定しても在庫は動かないので、どちらでも結果は同じ）
 * @param {object} count 棚卸 1 件（パートを結合したもの）
 * @param {Map<string, {quantityAfter: number|null}>} latestByItem この棚卸の履歴の、商品ごとのいちばん新しい行（キーは inventoryItemId の末尾）
 */
export function classifyCount(count, latestByItem) {
  const groupItems = count?.groupItems && typeof count.groupItems === "object" ? count.groupItems : {};
  const saved = count?.savedGroupItems && typeof count.savedGroupItems === "object" ? count.savedGroupItems : {};
  const cancelled = new Set((Array.isArray(count?.cancelledGroupIds) ? count.cancelledGroupIds : []).map(lastId));
  const allIds = Array.isArray(count?.productGroupIds) && count.productGroupIds.length > 0 ? count.productGroupIds : count?.productGroupId ? [count.productGroupId] : [];
  const groups = [];
  for (const gid of allIds) {
    const g = lastId(gid);
    const key = Object.keys(groupItems).find((k) => lastId(k) === g);
    const savedKey = Object.keys(saved).find((k) => lastId(k) === g);
    const base = { groupId: g, cancelled: cancelled.has(g), savedRows: savedKey ? (saved[savedKey] || []).length : 0 };
    const rows = key && Array.isArray(groupItems[key]) ? groupItems[key] : [];
    if (rows.length === 0) {
      groups.push({ ...base, state: "unconfirmed", rows: 0, diffRows: 0, loggedDiffRows: 0, zeroRows: 0 });
      continue;
    }
    const diff = rows.filter((r) => r && !r.isExtra && isNum(r.actualQuantity) && isNum(r.currentQuantity) && Number(r.actualQuantity) !== Number(r.currentQuantity));
    let written = 0, reverted = 0, logged = 0;
    for (const r of diff) {
      const last = latestByItem.get(lastId(r.inventoryItemId));
      if (!last) continue;
      logged++;
      if (isNum(last.quantityAfter) && Number(last.quantityAfter) === Number(r.actualQuantity)) written++;
      else if (isNum(last.quantityAfter) && Number(last.quantityAfter) === Number(r.currentQuantity)) reverted++;
    }
    const zeroRows = rows.filter((r) => r && isNum(r.actualQuantity) && Number(r.actualQuantity) === 0 && Number(r.currentQuantity) > 0).length;
    const state =
      diff.length === 0 ? "noDiff"
      : logged === 0 ? "saveOnly"
      : written === diff.length ? "written"
      : reverted === diff.length ? "reverted"
      : "partial";
    groups.push({ ...base, state, rows: rows.length, diffRows: diff.length, loggedDiffRows: logged, revertedRows: reverted, zeroRows });
  }
  return {
    countId: count?.id,
    countName: count?.countName ?? "",
    status: count?.status ?? "",
    locationId: count?.locationId ?? "",
    createdAt: count?.createdAt ?? "",
    needsLook: groups.some((x) => !x.cancelled && (x.state === "saveOnly" || x.state === "partial" || x.state === "reverted")),
    groups,
  };
}

/** 棚卸の一覧（メタフィールドの chunk を結合したもの）と履歴の行から、途中の棚卸の表を作る */
export function buildReport(counts, logRows) {
  // 棚卸ごと・商品ごとに、いちばん新しい履歴の行（timestamp → 無ければ並びの後ろ）
  const byCount = new Map();
  (logRows || []).forEach((r, i) => {
    const k = lastId(r.sourceId);
    if (!byCount.has(k)) byCount.set(k, new Map());
    const m = byCount.get(k);
    const item = lastId(r.inventoryItemId);
    const t = r.timestamp ? new Date(r.timestamp).getTime() : i;
    const prev = m.get(item);
    if (!prev || t >= prev.t) m.set(item, { t, quantityAfter: r.quantityAfter ?? null });
  });
  return (counts || []).filter(isInProgressCount).map((c) => classifyCount(c, byCount.get(lastId(c.id)) ?? new Map()));
}

/** パート形式（_part）の chunk を棚卸 1 件ずつに結合する（管理画面の mergeCountParts と同じ。読むだけ） */
export function mergeChunks(chunks) {
  const whole = [];
  const parts = new Map();
  for (const chunk of chunks) {
    if (!Array.isArray(chunk)) continue;
    for (const el of chunk) {
      if (el && typeof el === "object" && el._part === true) {
        const list = parts.get(el.countId) ?? [];
        list.push(el);
        parts.set(el.countId, list);
      } else if (el) whole.push(el);
    }
  }
  for (const list of parts.values()) {
    const sorted = [...list].sort((a, b) => (a.partIndex || 0) - (b.partIndex || 0));
    const base = sorted[0]?.countMeta ? { ...sorted[0].countMeta } : {};
    if (!base.id) base.id = sorted[0]?.countId;
    const groupItems = {};
    const saved = {};
    for (const p of sorted) {
      for (const [src, dst] of [[p.groupItems, groupItems], [p.savedGroupItems, saved]]) {
        if (!src || typeof src !== "object") continue;
        for (const [k, arr] of Object.entries(src)) if (Array.isArray(arr)) (dst[k] ??= []).push(...arr);
      }
    }
    base.groupItems = groupItems;
    if (Object.keys(saved).length > 0) base.savedGroupItems = saved;
    whole.push(base);
  }
  return whole;
}
