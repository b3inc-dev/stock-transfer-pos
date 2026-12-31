/* eslint-env node, es2020 */
// ロスの履歴（loss_entries_v2_*）に足りない記録を、DB の在庫の記録から作る計画（書き込みはしない・試験で固定）。
// 12/31 ロスの確定が 20 秒で切れ、在庫は動いたのにタイルの履歴に載らなかった分を足すため（docs は PR #224・#79）。
// 足し方は lossApi.js の addLossEntry と同じ：目次と、いちばん新しいチャンクだけを書く。

export const LOSS_V2_META_KEY = "loss_entries_v2_meta";
export const LOSS_V2_CHUNK_PREFIX = "loss_entries_v2_";

export function normalizeManifest(o) {
  if (!o || typeof o.chunkSize !== "number" || typeof o.chunkCount !== "number") return null;
  const chunkCount = Math.max(0, Math.floor(o.chunkCount));
  const out = { chunkSize: o.chunkSize, chunkCount };
  const order = Array.isArray(o.order) ? o.order : null;
  if (order && order.length === chunkCount && order.every((n) => Number.isInteger(n) && n >= 0) && new Set(order).size === order.length) {
    out.order = order;
  }
  if (Number.isInteger(o.totalCount) && o.totalCount >= 0) out.totalCount = o.totalCount;
  return out;
}

export function chunkKeyAt(manifest, i) {
  const n = Array.isArray(manifest?.order) && Number.isInteger(manifest.order[i]) ? manifest.order[i] : i;
  return `${LOSS_V2_CHUNK_PREFIX}${n}`;
}

/**
 * DB の行（activity=loss_entry）から、履歴に無いロスの記録を作る。
 * 取り消し（delta > 0）は数えない。履歴にもう同じ ID があれば作らない。古い順に返す。
 * titles は inventoryItemId → { productTitle, variantTitle, imageUrl, barcode }。
 */
export function buildMissingEntries(rows, existingIds, titles = new Map()) {
  const have = new Set([...existingIds].map((id) => String(id).trim()));
  const bySource = new Map();
  for (const r of rows) {
    const id = String(r.sourceId ?? "").trim();
    if (!id || have.has(id) || !(Number(r.delta) < 0)) continue;
    if (!bySource.has(id)) bySource.set(id, []);
    bySource.get(id).push(r);
  }
  const out = [];
  for (const [id, list] of bySource) {
    list.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const first = list[0];
    out.push({
      id,
      locationId: first.locationId,
      locationName: first.locationName ?? "",
      date: first.date ?? "",
      reason: "",
      staffMemberId: null,
      staffName: null,
      items: list.map((r) => {
        const t = titles.get(r.inventoryItemId) ?? {};
        return {
          inventoryItemId: r.inventoryItemId,
          variantId: r.variantId ?? null,
          sku: r.sku ?? "",
          barcode: t.barcode ?? "",
          imageUrl: t.imageUrl ?? "",
          productTitle: t.productTitle ?? "",
          variantTitle: t.variantTitle ?? "",
          title: [t.productTitle, t.variantTitle].filter(Boolean).join(" / ") || r.sku || "-",
          option1: "",
          option2: "",
          option3: "",
          quantity: Math.abs(Number(r.delta) || 0),
        };
      }),
      status: "active",
      createdAt: new Date(first.timestamp).toISOString(),
      adjustmentGroupId: null,
      backfilledFrom: "InventoryChangeLog",
    });
  }
  return out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

/**
 * 1 件足すときに書く 2 つ（チャンクと目次）を決める。addLossEntry と同じ決め方。
 * totalCount が無い前の形の目次では、呼ぶ側が数えた total を渡す。
 */
export function planAppend(manifest, newest, entry, total) {
  const chunkSize = Math.max(1, Math.floor(Number(manifest.chunkSize) || 100));
  const chunkCount = manifest.chunkCount;
  const order = Array.from({ length: chunkCount }, (_, i) => (manifest.order ? manifest.order[i] : i));
  const saved = { ...entry, lossName: `#L${String(total + 1).padStart(4, "0")}` };
  if (chunkCount > 0 && newest.length < chunkSize) {
    return {
      saved,
      chunkKey: chunkKeyAt(manifest, 0),
      chunkValue: [saved, ...newest],
      manifest: { chunkSize, chunkCount, order, totalCount: total + 1 },
    };
  }
  const nextNo = order.length ? Math.max(...order) + 1 : 0;
  return {
    saved,
    chunkKey: `${LOSS_V2_CHUNK_PREFIX}${nextNo}`,
    chunkValue: [saved],
    manifest: { chunkSize, chunkCount: chunkCount + 1, order: [nextNo, ...order], totalCount: total + 1 },
  };
}
