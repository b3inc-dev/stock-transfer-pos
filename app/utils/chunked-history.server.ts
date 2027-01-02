// POS のタイルが書く履歴（ロス・調整）を、管理画面で読むための共通の処理。
//
// POS は 2026-02 から履歴を v2 の形（目次 `*_entries_v2_meta` ＋ `*_entries_v2_N`）に書いている。
// v1 の 1 つのキー（`*_entries_v1`）は移したときのまま残り、そのあと更新されない
// （docs/METAFIELD_CHUNKED_READ_DESIGN.md §2「v1 は上書きしない」）。
// 管理画面が v1 だけを読むと、移したあとのロス・調整が一覧に出ない。
// ここでは目次があれば v2 を全部読み、無ければ前と同じく v1 を読む。
//
// 目次の order は「新しい順の何番目のチャンクが、どのキー番号か」（12/31 #224）。
// order が無い目次は 0, 1, 2… の順（extensions/common/chunkedHistory.js と同じ読み方）。

type AdminGraphql = {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;
};

export type HistoryManifest = { chunkSize: number; chunkCount: number; order?: number[] };

export type ChunkedHistoryKeys = {
  namespace: string;
  /** 前の形の 1 つのキー（例: loss_entries_v1） */
  v1Key: string;
  /** v2 の目次のキー（例: loss_entries_v2_meta） */
  metaKey: string;
  /** v2 のチャンクのキーの頭（例: loss_entries_v2_） */
  chunkPrefix: string;
};

export type ChunkedHistoryRead<T> = {
  entries: T[];
  /** v2 を読んだか、前の v1 を読んだか。v2 のときは管理画面から v1 に書き戻さない */
  source: "v1" | "v2";
  appInstallationId: string | null;
};

/** 1 回の問い合わせで読むチャンクの数（1 チャンクは最大 250 件。重さと回数の間をとる） */
export const CHUNKS_PER_QUERY = 10;

const KEY_RE = /^[A-Za-z0-9_-]+$/;

export function parseHistoryManifest(raw: unknown): HistoryManifest | null {
  if (typeof raw !== "string" || raw === "") return null;
  let o: { chunkSize?: unknown; chunkCount?: unknown; order?: unknown } | null;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!o || typeof o.chunkSize !== "number" || typeof o.chunkCount !== "number") return null;
  const chunkCount = Math.max(0, Math.floor(Number(o.chunkCount) || 0));
  const out: HistoryManifest = { chunkSize: o.chunkSize, chunkCount };
  const order = Array.isArray(o.order) ? o.order : null;
  if (
    order &&
    order.length === chunkCount &&
    order.every((n: unknown) => Number.isInteger(n) && (n as number) >= 0) &&
    new Set(order).size === order.length
  ) {
    out.order = order as number[];
  }
  return out;
}

/** 新しい順のチャンクのキー */
export function historyChunkKeys(manifest: HistoryManifest, chunkPrefix: string): string[] {
  const keys: string[] = [];
  for (let i = 0; i < manifest.chunkCount; i++) {
    const n = manifest.order ? manifest.order[i] : i;
    keys.push(`${chunkPrefix}${n}`);
  }
  return keys;
}

export function parseEntryArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string" || raw === "") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** チャンクを新しい順につなぐ。同じ ID は先に出た方（新しい方）だけ残す */
export function mergeHistoryChunks<T>(chunks: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const chunk of chunks) {
    for (const e of chunk) {
      const id = String((e as { id?: unknown } | null)?.id ?? "").trim();
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      out.push(e);
    }
  }
  return out;
}

function assertKey(key: string) {
  if (!KEY_RE.test(key)) throw new Error(`invalid metafield key: ${key}`);
}

type MetafieldValue = { value?: string | null } | null | undefined;
type InstallationData = { currentAppInstallation?: { id?: string | null } & Record<string, MetafieldValue | string | null | undefined> };

async function gqlData(admin: AdminGraphql, query: string): Promise<InstallationData | undefined> {
  const resp = await admin.graphql(query);
  const json = (await resp.json()) as { data?: InstallationData; errors?: { message?: string }[] };
  if (Array.isArray(json?.errors) && json.errors.length > 0) {
    throw new Error(json.errors.map((e) => e?.message ?? String(e)).join("; "));
  }
  return json?.data;
}

function metafieldValue(v: MetafieldValue | string | null | undefined): unknown {
  return v && typeof v === "object" ? v.value : undefined;
}

export async function readChunkedHistory<T>(
  admin: AdminGraphql,
  keys: ChunkedHistoryKeys,
): Promise<ChunkedHistoryRead<T>> {
  const { namespace, v1Key, metaKey, chunkPrefix } = keys;
  [namespace, v1Key, metaKey].forEach(assertKey);

  const head = await gqlData(
    admin,
    `query HistoryHead {
      currentAppInstallation {
        id
        meta: metafield(namespace: "${namespace}", key: "${metaKey}") { value }
        v1: metafield(namespace: "${namespace}", key: "${v1Key}") { value }
      }
    }`,
  );
  const app = head?.currentAppInstallation ?? {};
  const appInstallationId = typeof app.id === "string" ? app.id : null;
  const manifest = parseHistoryManifest(metafieldValue(app.meta));

  if (!manifest) {
    return { entries: parseEntryArray<T>(metafieldValue(app.v1)), source: "v1", appInstallationId };
  }

  const chunkKeys = historyChunkKeys(manifest, chunkPrefix);
  chunkKeys.forEach(assertKey);
  const chunks: T[][] = [];
  for (let start = 0; start < chunkKeys.length; start += CHUNKS_PER_QUERY) {
    const part = chunkKeys.slice(start, start + CHUNKS_PER_QUERY);
    const fields = part
      .map((key, j) => `c${j}: metafield(namespace: "${namespace}", key: "${key}") { value }`)
      .join("\n        ");
    const d = await gqlData(admin, `query HistoryChunks {\n      currentAppInstallation {\n        ${fields}\n      }\n    }`);
    const inst = d?.currentAppInstallation ?? {};
    part.forEach((_, j) => chunks.push(parseEntryArray<T>(metafieldValue(inst[`c${j}`]))));
  }
  return { entries: mergeHistoryChunks(chunks), source: "v2", appInstallationId };
}

export const LOSS_HISTORY_KEYS: ChunkedHistoryKeys = {
  namespace: "stock_transfer_pos",
  v1Key: "loss_entries_v1",
  metaKey: "loss_entries_v2_meta",
  chunkPrefix: "loss_entries_v2_",
};

export const ADJUSTMENT_HISTORY_KEYS: ChunkedHistoryKeys = {
  namespace: "stock_transfer_pos",
  v1Key: "adjustment_entries_v1",
  metaKey: "adjustment_entries_v2_meta",
  chunkPrefix: "adjustment_entries_v2_",
};

export const ORDER_HISTORY_KEYS: ChunkedHistoryKeys = {
  namespace: "stock_transfer_pos",
  v1Key: "order_request_entries_v1",
  metaKey: "order_request_entries_v2_meta",
  chunkPrefix: "order_request_entries_v2_",
};

export const PURCHASE_HISTORY_KEYS: ChunkedHistoryKeys = {
  namespace: "stock_transfer_pos",
  v1Key: "purchase_entries_v1",
  metaKey: "purchase_entries_v2_meta",
  chunkPrefix: "purchase_entries_v2_",
};

// ---- 管理画面から書く（発注の承認・取り消しなど）----
//
// POS が v2 に書いている店では、管理画面も v2 の「その ID の記録が入っているチャンク」だけを書きかえる。
// 前は v1 の配列を丸ごと書いていたので、POS から見えなかった（POS は v1 を移すときにしか読まない）。
// 書くときは読んだときの印（compareDigest）を渡し、ほかの端末とぶつかったら（STALE_OBJECT）読み直す。

export const HISTORY_WRITE_RETRIES = 3;

type WriteResult = { error: string | null };

type MetafieldInput = {
  ownerId: string;
  namespace: string;
  key: string;
  type: "json";
  value: string;
  compareDigest?: string;
};

class StaleHistoryError extends Error {}

/** 読んだときから、その記録がほかの端末で変わっていた（読み直しても置きかえない） */
export const HISTORY_CHANGED_MESSAGE = "ほかの端末でこの記録が変わりました。画面を読み込み直してから、もう一度お試しください";
class ChangedHistoryError extends Error {}

// 1 回の metafieldsSet は 25 件まで。25 件を超えると分けて送るので、あとの回で失敗すると前の回の分だけが書かれる
// （印でぶつかりを止められるのも、それぞれの回の中だけ）。全部を書き直すのはチャンクが 24 を超えるとき
// （仕入で 2,400 件ほど）だけなので、今は残す（#232 見直し P3）。
async function setMetafieldsChecked(admin: AdminGraphql, metafields: MetafieldInput[]): Promise<void> {
  for (let off = 0; off < metafields.length; off += 25) {
    const resp = await admin.graphql(
      `mutation SetHistory($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id } userErrors { field message code } } }`,
      { variables: { metafields: metafields.slice(off, off + 25) } },
    );
    const json = (await resp.json()) as {
      data?: { metafieldsSet?: { userErrors?: { message?: string; code?: string }[] } | null };
      errors?: { message?: string }[];
    };
    if (Array.isArray(json?.errors) && json.errors.length > 0) {
      throw new Error(json.errors.map((e) => e?.message ?? "").join("; "));
    }
    const errs = json?.data?.metafieldsSet?.userErrors ?? [];
    if (errs.some((e) => e?.code === "STALE_OBJECT")) throw new StaleHistoryError(errs.map((e) => e.message).join(" / "));
    if (errs.length > 0) throw new Error(errs.map((e) => e?.message ?? "").join(" / "));
    if (!json?.data?.metafieldsSet) throw new Error("記録の保存の答えがありません");
  }
}

function digestOf(v: MetafieldValue | string | null | undefined): string | undefined {
  return v && typeof v === "object" && typeof (v as { compareDigest?: unknown }).compareDigest === "string"
    ? ((v as { compareDigest: string }).compareDigest)
    : undefined;
}

function withDigest(input: Omit<MetafieldInput, "compareDigest">, digest: string | undefined): MetafieldInput {
  return digest ? { ...input, compareDigest: digest } : input;
}

async function withRetry(run: () => Promise<void>): Promise<WriteResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      await run();
      return { error: null };
    } catch (e) {
      if (e instanceof StaleHistoryError && attempt < HISTORY_WRITE_RETRIES) continue;
      if (e instanceof StaleHistoryError) return { error: "ほかの端末の保存と重なり続けて、記録を保存できませんでした" };
      if (e instanceof ChangedHistoryError) return { error: HISTORY_CHANGED_MESSAGE };
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
}

/**
 * ID ごとに記録を置きかえる（replacements: ID → 新しい記録）。
 * - v2（目次がある）: 全部のチャンクを 10 個ずつ読み、その ID が入っていたチャンクだけを書く（同じ ID は全部）。
 * - v1（目次が無い）: 前と同じく v1 の配列を書く（ID の所だけ置きかえる）。
 * - expected（ID → 画面が読んだときの記録）を渡すと、書く前に今の記録と比べ、ちがえば書かずに
 *   HISTORY_CHANGED_MESSAGE を返す。ぶつかって（STALE）読み直したときも同じ（#232 見直し P2：
 *   POS が取り消した直後の管理画面の承認で、黙って「承認」に戻さない）。
 * 返す error は、保存できなかったときの文（できたら null）。
 */
export async function replaceChunkedHistoryEntries<T extends { id?: unknown }>(
  admin: AdminGraphql,
  keys: ChunkedHistoryKeys,
  replacements: Record<string, T>,
  expected?: Record<string, T | undefined>,
): Promise<WriteResult> {
  const { namespace, v1Key, metaKey, chunkPrefix } = keys;
  [namespace, v1Key, metaKey].forEach(assertKey);
  const ids = new Set(Object.keys(replacements).map((k) => k.trim()).filter(Boolean));
  if (ids.size === 0) return { error: null };
  const replace = (list: T[]) => {
    let changed = false;
    const next = list.map((e) => {
      const id = String(e?.id ?? "").trim();
      if (!id || !ids.has(id)) return e;
      const before = expected?.[id];
      if (before !== undefined && JSON.stringify(e) !== JSON.stringify(before)) throw new ChangedHistoryError(HISTORY_CHANGED_MESSAGE);
      changed = true;
      return replacements[id];
    });
    return { changed, next };
  };

  return withRetry(async () => {
    const head = await gqlData(
      admin,
      `query HistoryHeadForWrite {
        currentAppInstallation {
          id
          meta: metafield(namespace: "${namespace}", key: "${metaKey}") { value }
          v1: metafield(namespace: "${namespace}", key: "${v1Key}") { value compareDigest }
        }
      }`,
    );
    const app = head?.currentAppInstallation ?? {};
    const ownerId = typeof app.id === "string" ? app.id : null;
    if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
    const manifest = parseHistoryManifest(metafieldValue(app.meta));

    if (!manifest) {
      const { changed, next } = replace(parseEntryArray<T>(metafieldValue(app.v1)));
      if (!changed) throw new Error("記録が見つかりません");
      await setMetafieldsChecked(admin, [
        withDigest({ ownerId, namespace, key: v1Key, type: "json", value: JSON.stringify(next) }, digestOf(app.v1)),
      ]);
      return;
    }

    const chunkKeys = historyChunkKeys(manifest, chunkPrefix);
    chunkKeys.forEach(assertKey);
    const writes: MetafieldInput[] = [];
    for (let start = 0; start < chunkKeys.length; start += CHUNKS_PER_QUERY) {
      const part = chunkKeys.slice(start, start + CHUNKS_PER_QUERY);
      const fields = part
        .map((key, j) => `c${j}: metafield(namespace: "${namespace}", key: "${key}") { value compareDigest }`)
        .join("\n        ");
      const d = await gqlData(admin, `query HistoryChunksForWrite {\n      currentAppInstallation {\n        ${fields}\n      }\n    }`);
      const inst = d?.currentAppInstallation ?? {};
      part.forEach((key, j) => {
        const cell = inst[`c${j}`];
        const { changed, next } = replace(parseEntryArray<T>(metafieldValue(cell)));
        if (changed) writes.push(withDigest({ ownerId, namespace, key, type: "json", value: JSON.stringify(next) }, digestOf(cell)));
      });
    }
    if (writes.length === 0) throw new Error("記録が見つかりません");
    await setMetafieldsChecked(admin, writes);
  });
}

/**
 * 記録を 1 件足す（発注の承認で仕入予定を作るときなど）。
 * - v2: 全部を読み、新しい記録を先頭にして、目次（order なし）と全部のチャンクを書き直す
 *   （仕入のタイルの writePurchaseEntries と同じ形。仕入は件数が少ない）。目次の印でぶつかりを止める。
 * - v1: 前と同じく v1 の配列の最後に足す。
 */
export async function addChunkedHistoryEntryFull<T>(
  admin: AdminGraphql,
  keys: ChunkedHistoryKeys,
  entry: T,
  defaultChunkSize = 100,
): Promise<WriteResult> {
  const { namespace, v1Key, metaKey, chunkPrefix } = keys;
  [namespace, v1Key, metaKey].forEach(assertKey);
  return withRetry(async () => {
    const head = await gqlData(
      admin,
      `query HistoryHeadForAdd {
        currentAppInstallation {
          id
          meta: metafield(namespace: "${namespace}", key: "${metaKey}") { value compareDigest }
          v1: metafield(namespace: "${namespace}", key: "${v1Key}") { value compareDigest }
        }
      }`,
    );
    const app = head?.currentAppInstallation ?? {};
    const ownerId = typeof app.id === "string" ? app.id : null;
    if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
    const manifest = parseHistoryManifest(metafieldValue(app.meta));
    if (!manifest) {
      const list = parseEntryArray<T>(metafieldValue(app.v1));
      await setMetafieldsChecked(admin, [
        withDigest({ ownerId, namespace, key: v1Key, type: "json", value: JSON.stringify([...list, entry]) }, digestOf(app.v1)),
      ]);
      return;
    }
    // 全部のチャンクを印つきで読む（書き直すとき、今あるキーには印を付ける。#232 見直し P2：
    // POS が件数を変えずにチャンクだけ書きかえても、目次の印だけでは気づけない）
    const oldKeys = historyChunkKeys(manifest, chunkPrefix);
    oldKeys.forEach(assertKey);
    const digests = new Map<string, string | undefined>();
    const oldChunks: T[][] = [];
    for (let start = 0; start < oldKeys.length; start += CHUNKS_PER_QUERY) {
      const part = oldKeys.slice(start, start + CHUNKS_PER_QUERY);
      const fields = part
        .map((key, j) => `c${j}: metafield(namespace: "${namespace}", key: "${key}") { value compareDigest }`)
        .join("\n        ");
      const d = await gqlData(admin, `query HistoryChunksForAdd {\n      currentAppInstallation {\n        ${fields}\n      }\n    }`);
      const inst = d?.currentAppInstallation ?? {};
      part.forEach((key, j) => {
        digests.set(key, digestOf(inst[`c${j}`]));
        oldChunks.push(parseEntryArray<T>(metafieldValue(inst[`c${j}`])));
      });
    }
    const all = [entry, ...mergeHistoryChunks(oldChunks)];
    const chunkSize = Math.max(1, Math.floor(Number(manifest.chunkSize) || defaultChunkSize));
    const chunks: T[][] = [];
    for (let i = 0; i < all.length; i += chunkSize) chunks.push(all.slice(i, i + chunkSize));
    // 目次を先頭に置き、印を付ける（ぶつかったら、どのチャンクも書かれない：1 回の metafieldsSet に収まる数のとき）
    const metafields: MetafieldInput[] = [
      withDigest(
        { ownerId, namespace, key: metaKey, type: "json", value: JSON.stringify({ chunkSize, chunkCount: chunks.length, totalCount: all.length }) },
        digestOf(app.meta),
      ),
      ...chunks.map((chunk, i) =>
        withDigest({ ownerId, namespace, key: `${chunkPrefix}${i}`, type: "json", value: JSON.stringify(chunk) }, digests.get(`${chunkPrefix}${i}`)),
      ),
    ];
    await setMetafieldsChecked(admin, metafields);
  });
}
