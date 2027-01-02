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

/** 種類ごとの名前の項目と、POS が次の記録に付ける名前の頭（#L0001 など。totalCount＋1 で付ける） */
export const NAME_RULES = {
  loss: { field: "lossName", prefix: "#L" },
  adjustment: { field: "adjustmentName", prefix: "#A" },
  order: { field: "orderName", prefix: null },
  purchase: { field: "purchaseName", prefix: null },
};

/**
 * 足したら POS の次の番号がどう変わるか（#236 見直し P3①）。
 * POS は次の記録に「totalCount＋1」の番号を付けるので、1 件足すと次の番号が 1 つ進む（1 つ飛ぶように見える）。
 */
export function nextNameChange(kind, plan, v2Chunks, manifest) {
  const rule = NAME_RULES[kind];
  const m = normalizeManifest(manifest);
  const before = m && Number.isInteger(m.totalCount) ? m.totalCount : v2Chunks.reduce((n, c) => n + c.entries.length, 0);
  const after = plan?.nextManifest?.totalCount ?? before;
  const fmt = (total) => (rule?.prefix ? `${rule.prefix}${String(total + 1).padStart(4, "0")}` : null);
  return { totalBefore: before, totalAfter: after, nextNameBefore: fmt(before), nextNameAfter: fmt(after) };
}

/** v2 に、同じ名前（#L0016 など）で ID がちがう記録があるか（#236 見直し P3②。あれば書く前に止める） */
export function sameNameOthers(kind, entry, v2Chunks) {
  const field = NAME_RULES[kind]?.field;
  const name = String(entry?.[field] ?? "").trim();
  if (!field || !name) return [];
  const id = String(entry?.id ?? "").trim();
  return v2Chunks.flatMap((c) => c.entries.filter((e) => String(e?.[field] ?? "").trim() === name && String(e?.id ?? "").trim() !== id));
}

/**
 * 書く直前に読み直した目次・入れる先のチャンクを、最初に読んだときと比べ、書く中身を組み立てる（#236 見直し P2）。
 * - 目次が変わっていた → 書かない
 * - 入れる先が今あるチャンク: 中身が変わっていた → 書かない
 * - 入れる先が新しいチャンク: そのキーにもう値がある → 書かない
 * 書けるときは metafields（チャンクと目次。今あるものには compareDigest を付ける）を返す。
 * first: { metaValue, chunkValue }（最初に読んだ値。新しいチャンクなら chunkValue は null）
 * now: { metaValue, metaDigest, chunkValue, chunkDigest }（書く直前に読んだ値と印）
 */
export function buildBackfillWrite({ plan, ownerId, namespace, metaKey, first, now }) {
  if (now.metaValue !== first.metaValue) return { ok: false, reason: "目次が読んだときから変わりました（書きません。もう一度、読むだけから）" };
  if (plan.isNewChunk) {
    if (now.chunkValue != null) return { ok: false, reason: `新しいチャンクのキー ${plan.chunkKey} にもう値があります（書きません）` };
  } else if (now.chunkValue !== first.chunkValue) {
    return { ok: false, reason: "入れる先のチャンクが読んだときから変わりました（書きません。もう一度、読むだけから）" };
  }
  const withDigest = (m, digest) => (digest ? { ...m, compareDigest: digest } : m);
  return {
    ok: true,
    metafields: [
      withDigest({ ownerId, namespace, key: plan.chunkKey, type: "json", value: JSON.stringify(plan.chunkValue) }, plan.isNewChunk ? null : now.chunkDigest),
      withDigest({ ownerId, namespace, key: metaKey, type: "json", value: JSON.stringify(plan.nextManifest) }, now.metaDigest),
    ],
  };
}
