// POS のタイルの履歴（*_entries_v2_meta ＋ *_entries_v2_0, 1, …）を、確定のたびに全部読み書きしないための部品。
// 12/31 ロスの確定が全部の読み書きで 20 秒を超えた件（PR #224）と同じ形を、調整・発注でも使う。
//
// 目次（manifest）: { chunkSize, chunkCount, order?, totalCount? }
// - order は「新しい順で何番目のチャンクが、どのキー番号か」。無い目次は前の形（0, 1, 2…）。
// - 足すときは、いちばん新しいチャンクに空きがあればそこへ、いっぱいなら新しいキー番号（最大 + 1）を order の先頭に。
// - キー番号はいつも 0〜(chunkCount − 1) なので、前の版のタイル（order を知らない）も全部読める。
// - totalCount は全部の件数。無い前の形では最後のチャンクを 1 つ読んで数える（全部書き直しで詰めてあるため）。

export function normalizeHistoryManifest(o) {
  if (!o || typeof o.chunkSize !== "number" || typeof o.chunkCount !== "number") return null;
  const chunkCount = Math.max(0, Math.floor(Number(o.chunkCount) || 0));
  const out = { chunkSize: o.chunkSize, chunkCount };
  const order = Array.isArray(o.order) ? o.order : null;
  if (
    order &&
    order.length === chunkCount &&
    order.every((n) => Number.isInteger(n) && n >= 0) &&
    new Set(order).size === order.length
  ) {
    out.order = order;
  }
  if (Number.isInteger(o.totalCount) && o.totalCount >= 0) out.totalCount = o.totalCount;
  return out;
}

/** 新しい順で i 番目のチャンクのキー */
export function historyChunkKeyAt(chunkPrefix, manifest, i) {
  const order = manifest?.order;
  const n = Array.isArray(order) && Number.isInteger(order[i]) ? order[i] : i;
  return `${chunkPrefix}${n}`;
}

function parseChunk(raw) {
  try {
    const arr = JSON.parse(raw ?? "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/**
 * 一覧の最初のページ（#226 見直し P2）。
 * 先頭のチャンクは、いっぱいになって新しいチャンクが足された直後だと 1〜数件しかない。
 * 先頭が表示件数より少なくチャンクが 2 つ以上あるときは、2 番目のチャンクもつないで返す。
 * どちらのチャンクも切らずに全部返す（次のページは次のチャンクから読むので、切ると抜けが出る）。
 * 返す loadedChunks を、一覧は「読んだチャンクの数」にする。
 */
export function buildHistoryFirstPage(chunk0, chunk1, limit, chunkCount) {
  const first = Array.isArray(chunk0) ? chunk0 : [];
  const count = Math.max(0, Math.floor(Number(chunkCount) || 0));
  const lim = Math.max(1, Math.floor(Number(limit) || 1));
  if (first.length < lim && count >= 2 && Array.isArray(chunk1)) {
    return { entries: first.concat(chunk1), hasMore: count > 2, chunkCount: count, loadedChunks: 2 };
  }
  // 先頭のチャンクも切らない（1/1 見直し P3①）。表示件数を目次の chunkSize より小さくしたとき、
  // 切った残りは次のページ（2 番目のチャンクから）にも出ず、一覧から抜けていた。
  return { entries: first, hasMore: count > 1, chunkCount: count, loadedChunks: 1 };
}

/** 最初のページ用の問い合わせの alias（chunk0・chunk1）。チャンクが 1 つなら chunk1 は読まない */
export function historyFirstPageFields(ns, chunkPrefix, manifest) {
  const k0 = historyChunkKeyAt(chunkPrefix, manifest, 0);
  let f = `chunk0: metafield(namespace: "${ns}", key: "${k0}") { value }`;
  if ((manifest?.chunkCount ?? 0) >= 2) {
    const k1 = historyChunkKeyAt(chunkPrefix, manifest, 1);
    f += ` chunk1: metafield(namespace: "${ns}", key: "${k1}") { value }`;
  }
  return f;
}

export function parseHistoryChunkValue(raw) {
  return parseChunk(raw);
}

function chunkQuery(ns) {
  return `query HistoryChunk($key: String!) { currentAppInstallation { id metafield(namespace: "${ns}", key: $key) { value } } }`;
}
const SET_MUTATION = `mutation SetHistoryPart($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id } userErrors { field message code } } }`;

async function readChunk(graphql, ns, key) {
  const d = await graphql(chunkQuery(ns), { key });
  return { ownerId: d?.currentAppInstallation?.id ?? null, entries: parseChunk(d?.currentAppInstallation?.metafield?.value) };
}

/** 読んでから書くまでに、ほかの端末が同じ目次・チャンクを書きかえた（compareDigest が合わない） */
export class HistoryStaleError extends Error {
  constructor(message) {
    super(message || "履歴がほかの端末で書きかえられました");
    this.name = "HistoryStaleError";
  }
}

async function setMetafields(graphql, metafields) {
  const res = await graphql(SET_MUTATION, { metafields });
  const errs = res?.metafieldsSet?.userErrors ?? [];
  if (errs.length) {
    const msg = errs.map((e) => e.message).join(" / ");
    if (errs.some((e) => e?.code === "STALE_OBJECT")) throw new HistoryStaleError(msg);
    throw new Error(msg);
  }
}

/** ぶつかったとき（STALE_OBJECT）に読み直してやり直す回数 */
export const HISTORY_STALE_RETRIES = 3;

/** 書く行に compareDigest を付ける（読んだときにあったものだけ。無いキーは付けない） */
function withDigest(input, digest) {
  return typeof digest === "string" && digest ? { ...input, compareDigest: digest } : input;
}

async function countWithoutTotal(graphql, ns, chunkPrefix, manifest, newest) {
  const n = manifest.chunkCount;
  if (n <= 0) return 0;
  if (n === 1) return newest.length;
  if (!manifest.order) {
    const { entries } = await readChunk(graphql, ns, historyChunkKeyAt(chunkPrefix, manifest, n - 1));
    return (n - 1) * manifest.chunkSize + entries.length;
  }
  let total = newest.length;
  for (let i = 1; i < n; i++) total += (await readChunk(graphql, ns, historyChunkKeyAt(chunkPrefix, manifest, i))).entries.length;
  return total;
}

/**
 * 履歴に 1 件足す。読むのは目次・いちばん新しいチャンク（とき々最後のチャンク）、書くのは目次とチャンク 1 つだけ。
 * 同じ ID がいちばん新しいチャンクにあれば書かない（押し直し）。
 * opts: { graphql, ns, metaKey, chunkPrefix, readManifest, migrate?, entry, defaultChunkSize?, nameFor?(total) }
 * nameFor は全部の件数を受けて、記録に足す項目（例: { adjustmentName: "#A0001" }）を返す。
 */
export async function appendHistoryEntry(opts) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await appendHistoryEntryOnce(opts);
    } catch (e) {
      if (e instanceof HistoryStaleError && attempt < HISTORY_STALE_RETRIES) continue;
      throw e;
    }
  }
}

async function appendHistoryEntryOnce(opts) {
  const { graphql, ns, metaKey, chunkPrefix, readManifest, migrate, entry, nameFor } = opts;
  const id = String(entry?.id ?? "").trim();
  let manifest = await readManifest();
  if (!manifest && migrate) {
    await migrate();
    manifest = await readManifest();
  }
  if (!manifest) throw new Error("履歴の目次が読めません");
  const chunkSize = Math.max(1, Math.floor(Number(manifest.chunkSize) || opts.defaultChunkSize || 100));
  const chunkCount = manifest.chunkCount;
  const order = Array.from({ length: chunkCount }, (_, i) => (manifest.order ? manifest.order[i] : i));
  const newestKey = chunkCount > 0 ? historyChunkKeyAt(chunkPrefix, manifest, 0) : `${chunkPrefix}0`;
  // 目次といちばん新しいチャンクを、書きかえの印（compareDigest）と一緒に 1 回で読む（#230 見直し P3①）。
  // 書くときにこの印を渡すので、その間にほかの端末が足した・取り消したときは書かずに STALE_OBJECT → 読み直す。
  const head = await graphql(
    `query HistoryAppendHead { currentAppInstallation { id meta: metafield(namespace: "${ns}", key: "${metaKey}") { value compareDigest } chunk: metafield(namespace: "${ns}", key: "${newestKey}") { value compareDigest } } }`
  );
  const inst = head?.currentAppInstallation ?? {};
  const ownerId = inst.id ?? null;
  if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
  let freshManifest = null;
  try {
    freshManifest = normalizeHistoryManifest(JSON.parse(inst.meta?.value ?? "null"));
  } catch {
    freshManifest = null;
  }
  // readManifest のあとで目次が変わっていたら、最初から読み直す
  if (JSON.stringify(freshManifest) !== JSON.stringify(normalizeHistoryManifest(manifest))) throw new HistoryStaleError();
  const newest = parseChunk(inst.chunk?.value);
  if (id) {
    const already = newest.find((e) => String(e?.id ?? "").trim() === id);
    if (already) return { entry: already, added: false };
  }
  const total = Number.isInteger(manifest.totalCount)
    ? manifest.totalCount
    : await countWithoutTotal(graphql, ns, chunkPrefix, manifest, newest);
  const saved = { ...entry, ...(nameFor ? nameFor(total) : {}) };
  let nextManifest;
  let chunkKey;
  let chunkValue;
  let chunkDigest = null;
  if (chunkCount > 0 && newest.length < chunkSize) {
    nextManifest = { chunkSize, chunkCount, order, totalCount: total + 1 };
    chunkKey = newestKey;
    chunkValue = [saved, ...newest];
    chunkDigest = inst.chunk?.compareDigest ?? null;
  } else {
    const nextNo = order.length ? Math.max(...order) + 1 : 0;
    nextManifest = { chunkSize, chunkCount: chunkCount + 1, order: [nextNo, ...order], totalCount: total + 1 };
    chunkKey = `${chunkPrefix}${nextNo}`;
    chunkValue = [saved];
  }
  // チャンクと目次を 1 回で書く。目次の印が合わなければ、どちらも書かれない（新しいキーの取り合いもここで止まる）
  await setMetafields(graphql, [
    withDigest({ ownerId, namespace: ns, key: chunkKey, type: "json", value: JSON.stringify(chunkValue) }, chunkDigest),
    withDigest({ ownerId, namespace: ns, key: metaKey, type: "json", value: JSON.stringify(nextManifest) }, inst.meta?.compareDigest),
  ]);
  return { entry: saved, added: true };
}

/** 取り消しで探すとき、1 回目に読むチャンクの数（ふだんの取り消しは新しい記録なので先頭の 2 つで見つかる） */
export const UPDATE_SCAN_FIRST_BATCH = 2;
/** 2 回目からの 1 回で読むチャンクの数 */
export const UPDATE_SCAN_CHUNKS_PER_QUERY = 10;

async function readChunksBatch(graphql, ns, keys) {
  const fields = keys.map((k, j) => `c${j}: metafield(namespace: "${ns}", key: "${k}") { value compareDigest }`).join(" ");
  const d = await graphql(`query HistoryChunks { currentAppInstallation { id ${fields} } }`);
  const inst = d?.currentAppInstallation ?? {};
  return {
    ownerId: inst.id ?? null,
    chunks: keys.map((key, j) => ({ key, entries: parseChunk(inst[`c${j}`]?.value), digest: inst[`c${j}`]?.compareDigest ?? null })),
  };
}

/**
 * ID の記録を書きかえる。同じ ID がチャンクをまたいで 2 つあっても全部書きかえる（#226 見直し P3①）。
 * - 先頭の 2 チャンク → 10 チャンクずつ、の順に 1 回の問い合わせで読む（1 つずつ読むと遅い）。
 * - 見つかったチャンクは、そのバッチを読んだらすぐ書く。全部を読み終えてから書くと、その間に
 *   別の端末が先頭へ足した記録を古い中身で書き戻して消しうる（#230 見直し P2）。
 * - 見つかったら読むのをやめる。同じ ID が 2 つになるのは隣のチャンクだけと見ている（推測：押し直しは
 *   先頭のチャンクにしか足さないので、2 つ目ができるのは先頭がいっぱいになって次のチャンクができたときだけ）。そこで
 *   バッチの最後のチャンクで見つかったときだけ、次のチャンクを 1 つ読む。
 * 見つからなければ null。最初に見つかった分を返す。
 * opts: { graphql, ns, chunkPrefix, readManifest, id, patch(entry) }
 */
export async function updateHistoryEntryById(opts) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await updateHistoryEntryByIdOnce(opts);
    } catch (e) {
      // 読んでから書くまでに、ほかの端末が同じチャンクに足した（STALE_OBJECT）→ 読み直してやり直す。
      // すでに書けたチャンクは、読み直すと取り消し済みで見つかり、patch をもう一度かけるだけ（同じ結果）。
      if (e instanceof HistoryStaleError && attempt < HISTORY_STALE_RETRIES) continue;
      throw e;
    }
  }
}

async function updateHistoryEntryByIdOnce(opts) {
  const { graphql, ns, chunkPrefix, readManifest, patch } = opts;
  const id = String(opts.id ?? "").trim();
  if (!id) return null;
  const manifest = await readManifest();
  if (!manifest) return null;
  const keys = Array.from({ length: manifest.chunkCount }, (_, i) => historyChunkKeyAt(chunkPrefix, manifest, i));
  let firstUpdated = null;
  let start = 0;
  let size = UPDATE_SCAN_FIRST_BATCH;
  while (start < keys.length) {
    const batch = await readChunksBatch(graphql, ns, keys.slice(start, start + size));
    const writes = [];
    let foundInLast = false;
    batch.chunks.forEach(({ key, entries, digest }, j) => {
      let changed = false;
      const next = entries.map((e) => {
        if (String(e?.id ?? "").trim() !== id) return e;
        changed = true;
        const updated = patch(e);
        if (firstUpdated == null) firstUpdated = updated;
        return updated;
      });
      if (changed) {
        writes.push({ key, next, digest });
        if (j === batch.chunks.length - 1) foundInLast = true;
      }
    });
    if (writes.length > 0) {
      if (!batch.ownerId) throw new Error("currentAppInstallation.id が取得できません");
      await setMetafields(
        graphql,
        writes.map(({ key, next, digest }) =>
          withDigest({ ownerId: batch.ownerId, namespace: ns, key, type: "json", value: JSON.stringify(next) }, digest)
        )
      );
    }
    start += batch.chunks.length;
    if (firstUpdated != null) {
      if (!foundInLast) break;
      size = 1;
    } else {
      size = UPDATE_SCAN_CHUNKS_PER_QUERY;
    }
  }
  return firstUpdated;
}
