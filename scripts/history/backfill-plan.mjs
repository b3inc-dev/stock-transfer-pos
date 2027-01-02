/* eslint-env node, es2020 */
// v1 にしか無い記録を 1 件だけ v2 に足す計画（純粋な関数）。T さんの決定 #79 8303274770。
// 足す先は POS の appendHistoryEntry（extensions/common/chunkedHistory.js）と同じ決まり:
// いちばん新しいチャンク（目次の order の先頭）の前に足す。いっぱいなら新しいキー（今の最大＋1）を order の先頭に足す。
// 一覧（POS・管理画面）は日付で並べ直すので、古い日付の記録でも正しい位置に出る。

/** 目次を読みやすい形に（order が無ければ 0…n−1）。読めなければ null */
export function normalizeManifest(raw) {
  let o = raw;
  if (typeof raw === "string") {
    try {
      o = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!o || typeof o.chunkSize !== "number" || typeof o.chunkCount !== "number") return null;
  const chunkCount = Math.max(0, Math.floor(o.chunkCount));
  const order =
    Array.isArray(o.order) && o.order.length === chunkCount && o.order.every((n) => Number.isInteger(n) && n >= 0) && new Set(o.order).size === chunkCount
      ? o.order.slice()
      : Array.from({ length: chunkCount }, (_, i) => i);
  const out = { chunkSize: Math.max(1, Math.floor(o.chunkSize) || 100), chunkCount, order };
  if (Number.isInteger(o.totalCount)) out.totalCount = o.totalCount;
  return out;
}

/**
 * 計画を立てる。
 * - v1Entries: v1 の配列
 * - v2Chunks: 目次の順（新しい順）に [{ key, entries }]
 * 返すもの: { status, entry?, chunkKey?, chunkValue?, nextManifest?, isNewChunk? }
 *   status: "no-id"（ID が空）/ "not-in-v1"（v1 に無い）/ "already"（v2 にもうある：何もしない）/ "ok"
 */
export function planBackfill({ manifest, chunkPrefix, v1Entries, v2Chunks, id }) {
  const want = String(id ?? "").trim();
  if (!want) return { status: "no-id" };
  const entry = v1Entries.find((e) => String(e?.id ?? "").trim() === want);
  if (!entry) return { status: "not-in-v1" };
  if (v2Chunks.some((c) => c.entries.some((e) => String(e?.id ?? "").trim() === want))) return { status: "already", entry };
  const m = normalizeManifest(manifest);
  if (!m) throw new Error("目次が読めません");
  if (v2Chunks.length !== m.chunkCount) throw new Error("目次とチャンクの数が合いません");
  const total = Number.isInteger(m.totalCount) ? m.totalCount : v2Chunks.reduce((n, c) => n + c.entries.length, 0);
  const newest = v2Chunks[0];
  if (newest && newest.entries.length < m.chunkSize) {
    return {
      status: "ok",
      entry,
      chunkKey: newest.key,
      chunkValue: [entry, ...newest.entries],
      isNewChunk: false,
      nextManifest: { chunkSize: m.chunkSize, chunkCount: m.chunkCount, order: m.order, totalCount: total + 1 },
    };
  }
  const nextNo = m.order.length ? Math.max(...m.order) + 1 : 0;
  return {
    status: "ok",
    entry,
    chunkKey: `${chunkPrefix}${nextNo}`,
    chunkValue: [entry],
    isNewChunk: true,
    nextManifest: { chunkSize: m.chunkSize, chunkCount: m.chunkCount + 1, order: [nextNo, ...m.order], totalCount: total + 1 },
  };
}
