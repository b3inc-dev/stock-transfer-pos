/* eslint-env node, es2020 */
// v1（*_entries_v1）と v2（目次＋チャンク）の記録を比べる。読むだけ（#232 見直し P1）。
// 前の管理画面は POS が v2 に移ったあとも v1 に書いていた（承認・取り消し・仕入予定の登録・名前）。
// v1 にしか無い記録と、v1 と v2 で中身がちがう記録を一覧にする。

export const HISTORY_KINDS = {
  loss: { v1Key: "loss_entries_v1", metaKey: "loss_entries_v2_meta", chunkPrefix: "loss_entries_v2_" },
  adjustment: { v1Key: "adjustment_entries_v1", metaKey: "adjustment_entries_v2_meta", chunkPrefix: "adjustment_entries_v2_" },
  order: { v1Key: "order_request_entries_v1", metaKey: "order_request_entries_v2_meta", chunkPrefix: "order_request_entries_v2_" },
  purchase: { v1Key: "purchase_entries_v1", metaKey: "purchase_entries_v2_meta", chunkPrefix: "purchase_entries_v2_" },
};

const TIME_FIELDS = ["createdAt", "updatedAt", "approvedAt", "shippedAt", "receivedAt", "cancelledAt", "cancelApprovedAt"];

/** 記録の中でいちばん新しい時刻（ミリ秒）。無ければ 0 */
export function latestTime(entry) {
  let max = 0;
  for (const f of TIME_FIELDS) {
    const t = Date.parse(entry?.[f] ?? "");
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

/** 目次からチャンクのキー（新しい順）。目次が読めなければ null */
export function chunkKeysFromManifest(rawMeta, chunkPrefix) {
  let o;
  try {
    o = JSON.parse(rawMeta ?? "null");
  } catch {
    return null;
  }
  if (!o || typeof o.chunkCount !== "number") return null;
  const n = Math.max(0, Math.floor(o.chunkCount));
  const order = Array.isArray(o.order) && o.order.length === n ? o.order : null;
  return Array.from({ length: n }, (_, i) => `${chunkPrefix}${order ? order[i] : i}`);
}

const stable = (v) => JSON.stringify(v, Object.keys(v ?? {}).sort());

/**
 * v1 と v2 の記録を ID で比べる。
 * - v1Only: v1 にしか無い（v2 だけを読むと一覧から消える）
 * - differing: 両方にあるが中身がちがう。changedKeys はちがう項目、v1Newer は v1 の方が新しい時刻を持つか
 */
export function compareHistories(v1Entries, v2Entries) {
  const v2ById = new Map();
  for (const e of v2Entries) if (e?.id != null) v2ById.set(String(e.id), e);
  const v1Only = [];
  const differing = [];
  const seen = new Set();
  for (const e of v1Entries) {
    if (e?.id == null) continue;
    const id = String(e.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const other = v2ById.get(id);
    if (!other) {
      v1Only.push(e);
      continue;
    }
    const keys = new Set([...Object.keys(e), ...Object.keys(other)]);
    const changedKeys = [...keys].filter((k) => stable({ v: e[k] }) !== stable({ v: other[k] })).sort();
    if (changedKeys.length === 0) continue;
    differing.push({ id, changedKeys, v1Status: e.status, v2Status: other.status, v1Newer: latestTime(e) > latestTime(other), v1: e, v2: other });
  }
  return { v1Count: v1Entries.length, v2Count: v2Entries.length, v1Only, differing };
}
