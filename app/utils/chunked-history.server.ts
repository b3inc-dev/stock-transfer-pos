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
