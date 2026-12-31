import {
  isFreshVariantCacheEntry,
  registerVariantCacheForgetter,
  removeInventoryItemsFromCacheMap,
} from "../../../../common/variantCacheFreshness.js";
import { buildVariantSearchQuery } from "../../../../common/variantSearch.js";
const LOSS_NS = "stock_transfer_pos";
const LOSS_KEY = "loss_entries_v1";
const SHOPIFY = globalThis?.shopify ?? {};

async function graphql(query, variables, opts = {}) {
  // #graphqlコメントを削除（GraphQLクエリから除外）
  const cleanQuery = String(query || "").replace(/^#graphql\s*/m, "").trim();
  
  const timeoutMs = Number.isFinite(Number(opts?.timeoutMs)) ? Number(opts.timeoutMs) : 20000;
  const controller = new AbortController();
  let done = false;
  let iv = null;
  const timeoutPromise = new Promise((_, reject) => {
    const start = Date.now();
    iv = setInterval(() => {
      if (done) return;
      if (Date.now() - start >= timeoutMs) {
        try { controller.abort(); } catch {}
        reject(new Error(`timeout ${timeoutMs}ms`));
      }
    }, 200);
  });
  const fetchPromise = (async () => {
    const res = await fetch("shopify:admin/api/graphql.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: cleanQuery, variables }),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      // エラーメッセージを改善
      let errorMsg = `HTTP ${res.status}: ${text || res.statusText}`;
      try {
        const errorJson = text ? JSON.parse(text) : {};
        if (errorJson.error) {
          errorMsg = `HTTP ${res.status}: ${JSON.stringify(errorJson.error)}`;
        } else if (errorJson.errors) {
          errorMsg = `HTTP ${res.status}: ${JSON.stringify(errorJson.errors)}`;
        }
      } catch {}
      throw new Error(errorMsg);
    }
    const json = text ? JSON.parse(text) : {};
    if (json.errors?.length) throw new Error(JSON.stringify(json.errors));
    return json.data;
  })();
  try {
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    done = true;
    if (iv) clearInterval(iv);
  }
}

// ✅ 戻り値: { nodes, pageInfo }（pageInfo: { hasNextPage, endCursor }）。従来の配列を期待する呼び出しは result.nodes を使用すること
export async function searchVariants(q, opts = {}) {
  const includeImages = opts?.includeImages !== false;
  const after = opts?.after ?? null;

  const firstRaw = Number(opts?.first ?? opts?.limit ?? 50);
  const first = Math.max(10, Math.min(250, Number.isFinite(firstRaw) ? firstRaw : 50));

  const query = buildVariantSearchQuery(q);
  if (!query) return { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } };

  const mapNode = (n, withImg) => ({
    variantId: n.id,
    inventoryItemId: n.inventoryItem?.id,
    productTitle: n.product?.title ?? "",
    variantTitle: n.title ?? "",
    sku: n.sku ?? "",
    barcode: n.barcode ?? "",
    imageUrl: withImg ? (n.image?.url ?? n.product?.featuredImage?.url ?? "") : "",
  });

  const variables = { first, query };
  if (after) variables.after = after;

  // 画像不要なら最初から軽量クエリへ
  if (!includeImages) {
    const requestBody = {
      query: `#graphql
        query GetVariants($first: Int!, $query: String!, $after: String) {
          productVariants(first: $first, query: $query, after: $after) {
            nodes {
              id
              title
              sku
              barcode
              inventoryItem { id }
              product { title }
            }
            pageInfo { hasNextPage endCursor }
          }
        }`,
      variables,
    };

    const res = await fetch("shopify:admin/api/graphql.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });

    const json = await res.json();
    if (json.errors?.length) throw new Error(JSON.stringify(json.errors));
    const conn = json?.data?.productVariants ?? {};
    const nodes = (conn.nodes ?? []).map((n) => mapNode(n, false));
    const pageInfo = conn.pageInfo ?? { hasNextPage: false, endCursor: null };
    return { nodes, pageInfo };
  }

  // 画像あり
  try {
    const requestBody = {
      query: `#graphql
        query GetVariants($first: Int!, $query: String!, $after: String) {
          productVariants(first: $first, query: $query, after: $after) {
            nodes {
              id
              title
              sku
              barcode
              image { url }
              inventoryItem { id }
              product {
                title
                featuredImage { url }
              }
            }
            pageInfo { hasNextPage endCursor }
          }
        }`,
      variables,
    };

    const res = await fetch("shopify:admin/api/graphql.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });

    const json = await res.json();
    if (json.errors?.length) throw new Error(JSON.stringify(json.errors));
    const conn = json?.data?.productVariants ?? {};
    const nodes = (conn.nodes ?? []).map((n) => mapNode(n, true));
    const pageInfo = conn.pageInfo ?? { hasNextPage: false, endCursor: null };
    return { nodes, pageInfo };
  } catch (e) {
    throw e;
  }
}

// コード正規化（JAN/SKU 共通）
function normalizeScanCode_(code) {
  const s = String(code ?? "").trim();
  if (!s) return "";
  // 改行や空白は落とす、英字は大文字
  // SKUにハイフン等がある想定で「英数+._-」は残す
  return s
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/[^0-9A-Z._-]/g, "");
}

// =========================
// VariantCache（出庫/入庫と同じ実装）
// =========================

const VARIANT_CACHE_NS = "stock_transfer_pos_variant_cache_v1";
const VARIANT_CACHE_META_KEY = `${VARIANT_CACHE_NS}:meta`;
const VARIANT_CACHE_CHUNK_PREFIX = `${VARIANT_CACHE_NS}:chunk:`;

// 6000SKU想定なら 32〜48 くらいが扱いやすい（1チャンク 125〜190件目安）
const VARIANT_CACHE_CHUNKS = 32;

// flush（永続書き込み）を頻繁にやらない
const VARIANT_CACHE_FLUSH_MS = 2500;

// ざっくりハッシュ（チャンク振り分け用）
function hashString_(s) {
  // djb2
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return Math.abs(h) >>> 0;
}

function chunkIndexForCode_(code) {
  const n = hashString_(code);
  return n % VARIANT_CACHE_CHUNKS;
}

function chunkKey_(idx) {
  return `${VARIANT_CACHE_CHUNK_PREFIX}${String(idx).padStart(2, "0")}`;
}

/**
 * VariantCache: lazy-load chunk, batched flush
 */
const VariantCache = (() => {
  let inited = false;
  let initPromise = null;

  // chunkIdx -> object map
  const chunks = new Map();
  const loadingChunkPromises = new Map();

  const dirtyChunks = new Set();
  let flushTimer = null;

  async function ensureStorage_() {
    if (!SHOPIFY?.storage?.get || !SHOPIFY?.storage?.set) return false;
    return true;
  }

  async function init_() {
    if (inited) return true;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const ok = await ensureStorage_();
      if (!ok) {
        inited = true; // storage無しでも inited 扱い（メモリのみ動作）
        return false;
      }
      try {
        // metaは今はほぼ使わない（将来のバージョン用）
        const meta = await SHOPIFY.storage.get(VARIANT_CACHE_META_KEY);
        if (!meta || typeof meta !== "object") {
          await SHOPIFY.storage.set(VARIANT_CACHE_META_KEY, {
            v: 1,
            chunks: VARIANT_CACHE_CHUNKS,
            savedAt: Date.now(),
          });
        }
      } catch (_) {
        // metaが取れなくても運用はできる
      }
      inited = true;
      return true;
    })();

    return initPromise;
  }

  async function loadChunk_(idx) {
    await init_();
    const key = chunkKey_(idx);

    if (chunks.has(idx)) return chunks.get(idx);

    if (loadingChunkPromises.has(idx)) return loadingChunkPromises.get(idx);

    const p = (async () => {
      const hasStorage = await ensureStorage_();
      if (!hasStorage) {
        const empty = {};
        chunks.set(idx, empty);
        return empty;
      }

      try {
        const obj = await SHOPIFY.storage.get(key);
        const map = obj && typeof obj === "object" ? obj : {};
        chunks.set(idx, map);
        return map;
      } catch {
        const empty = {};
        chunks.set(idx, empty);
        return empty;
      } finally {
        loadingChunkPromises.delete(idx);
      }
    })();

    loadingChunkPromises.set(idx, p);
    return p;
  }

  function scheduleFlush_() {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush_().catch(() => {});
    }, VARIANT_CACHE_FLUSH_MS);
  }

  async function flush_() {
    const hasStorage = await ensureStorage_();
    if (!hasStorage) {
      dirtyChunks.clear();
      return;
    }

    const idxs = Array.from(dirtyChunks.values());
    if (idxs.length === 0) return;

    try {
      for (const idx of idxs) {
        const key = chunkKey_(idx);
        const map = chunks.get(idx) || {};
        await SHOPIFY.storage.set(key, map);
      }
      dirtyChunks.clear();

      try {
        await SHOPIFY.storage.set(VARIANT_CACHE_META_KEY, {
          v: 1,
          chunks: VARIANT_CACHE_CHUNKS,
          savedAt: Date.now(),
          dirtyFlushedAt: Date.now(),
        });
      } catch (_) {}
    } catch (_) {
      // flush失敗時は dirty を保持（次回flushに回る）
    }
  }

  async function get(codeRaw) {
    const code = normalizeScanCode_(codeRaw);
    if (!code) return null;

    const idx = chunkIndexForCode_(code);
    const map = await loadChunk_(idx);
    const v = map?.[code] ?? null;
    return v && typeof v === "object" ? v : null;
  }

  async function put(codeRaw, valueObj) {
    const code = normalizeScanCode_(codeRaw);
    if (!code) return;

    const idx = chunkIndexForCode_(code);
    const map = await loadChunk_(idx);

    map[code] = {
      // 最小限（重くしない）
      variantId: valueObj?.variantId ?? null,
      inventoryItemId: valueObj?.inventoryItemId ?? null,
      sku: valueObj?.sku ?? "",
      barcode: valueObj?.barcode ?? "",
      productTitle: valueObj?.productTitle ?? "",
      variantTitle: valueObj?.variantTitle ?? "",
      // 画像は任意（liteMode/画像OFF時は空にしてOK）
      imageUrl: valueObj?.imageUrl ?? "",
      updatedAt: Date.now(),
    };

    chunks.set(idx, map);
    dirtyChunks.add(idx);
    scheduleFlush_();
  }

  async function clearAll() {
    const hasStorage = await ensureStorage_();
    chunks.clear();
    dirtyChunks.clear();
    if (!hasStorage) return;

    try {
      await SHOPIFY.storage.delete(VARIANT_CACHE_META_KEY);
    } catch (_) {}
    for (let i = 0; i < VARIANT_CACHE_CHUNKS; i++) {
      try {
        await SHOPIFY.storage.delete(chunkKey_(i));
      } catch (_) {}
    }
  }

  // 指定の在庫アイテムを指すメモを全チャンクから消す（サーバーに「その商品は無い」と断られたとき）
  async function forgetInventoryItems(inventoryItemIds) {
    let removed = 0;
    for (let idx = 0; idx < VARIANT_CACHE_CHUNKS; idx++) {
      const map = await loadChunk_(idx);
      const n = removeInventoryItemsFromCacheMap(map, inventoryItemIds);
      if (n > 0) {
        removed += n;
        chunks.set(idx, map);
        dirtyChunks.add(idx);
      }
    }
    if (removed > 0) await flush_();
    return removed;
  }

  return {
    init: init_,
    get,
    put,
    flush: flush_,
    clearAll,
    forgetInventoryItems,
  };
})();
// サーバーに断られた番号を、この拡張のメモから消せるようにする（common/applyInventoryChange.js から呼ばれる）
registerVariantCacheForgetter((ids) => VariantCache.forgetInventoryItems(ids));

/**
 * searchVariants の結果から「一番それっぽい1件」を選ぶ
 * - バーコード完全一致 > SKU完全一致 > 先頭
 */
function pickBestVariant_(codeRaw, list) {
  const code = normalizeScanCode_(codeRaw);
  if (!code) return null;
  const arr = Array.isArray(list) ? list : [];
  if (arr.length === 0) return null;

  // barcode exact
  const byBarcode = arr.find((x) => normalizeScanCode_(x?.barcode) === code);
  if (byBarcode) return byBarcode;

  // sku exact
  const bySku = arr.find((x) => normalizeScanCode_(x?.sku) === code);
  if (bySku) return bySku;

  return arr[0];
}

/**
 * JAN/SKU -> variant 解決（キャッシュ優先）
 * - includeImages は "候補検索" の負荷に関わるので必要時だけtrue
 */
export async function resolveVariantByCode(codeRaw, { includeImages = false } = {}) {
  const code = normalizeScanCode_(codeRaw);
  if (!code) return null;

  // 1) cache hit
  const cached = await VariantCache.get(code);
  // 期限切れ・保存時刻の無い古いメモは使わず、Shopify に聞き直す（商品をまとめると番号が変わるため）
  if (isFreshVariantCacheEntry(cached)) return cached;

  // 2) network (searchVariants)
  const { nodes } = await searchVariants(code, { includeImages });
  const v = pickBestVariant_(code, nodes);
  if (!v?.variantId || !v?.inventoryItemId) return null;

  const resolved = {
    variantId: v.variantId,
    inventoryItemId: v.inventoryItemId,
    sku: v.sku || "",
    barcode: v.barcode || "",
    productTitle: v.productTitle || "",
    variantTitle: v.variantTitle || "",
    imageUrl: v.imageUrl || "",
  };

  // 3) write-through cache（次回からネット0）
  await VariantCache.put(code, resolved);

  // ついでに SKU / barcode でも引けるように別名で入れる（効きが良い）
  if (resolved.sku) await VariantCache.put(resolved.sku, resolved);
  if (resolved.barcode) await VariantCache.put(resolved.barcode, resolved);

  return resolved;
}

// variantIdから画像URLを取得する関数
export async function fetchVariantImage(variantId) {
  if (!variantId) return "";
  const gql = `#graphql
    query GetVariantImage($id: ID!) {
      productVariant(id: $id) {
        id
        image { url }
        product { featuredImage { url } }
      }
    }`;
  try {
    const data = await graphql(gql, { id: variantId });
    return data?.productVariant?.image?.url || data?.productVariant?.product?.featuredImage?.url || "";
  } catch {
    return "";
  }
}

// ---------- ロスエントリ v2: チャンク分割取得 ----------
const LOSS_V2_META_KEY = "loss_entries_v2_meta";
const LOSS_V2_CHUNK_PREFIX = "loss_entries_v2_";
const LOSS_CHUNK_SIZE_DEFAULT = 100;
const LOSS_METAFIELDS_SET_MAX = 25;

async function getLossChunkSize() {
  const settings = await fetchSettings();
  const n = Number(settings?.outbound?.historyInitialLimit ?? LOSS_CHUNK_SIZE_DEFAULT);
  return Math.max(1, Math.min(250, n));
}

async function readLossManifest() {
  const gql = `#graphql query LossMeta { currentAppInstallation { metafield(namespace: "${LOSS_NS}", key: "${LOSS_V2_META_KEY}") { value } } }`;
  const d = await graphql(gql);
  const raw = d?.currentAppInstallation?.metafield?.value;
  if (raw == null || raw === "") return null;
  try {
    const o = JSON.parse(raw);
    if (o && typeof o.chunkSize === "number" && typeof o.chunkCount === "number") return normalizeLossManifest(o);
  } catch {}
  return null;
}

/**
 * 目次（manifest）の order は「新しい順の何番目のチャンクが、どのキー番号か」（12/31 ロスの確定が 20 秒で切れた件）。
 * 確定のたびに全部を書き直さず、いっぱいになったら新しいキー番号のチャンクを作って order の先頭に足す。
 * order が無い・形が違う目次は前の形（0, 1, 2…の順）として読む。totalCount は全部の件数（#L の連番に使う）。
 */
export function normalizeLossManifest(o) {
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
export function lossChunkKeyAt(manifest, i) {
  const order = manifest?.order;
  const n = Array.isArray(order) && Number.isInteger(order[i]) ? order[i] : i;
  return `${LOSS_V2_CHUNK_PREFIX}${n}`;
}

async function migrateLossV1ToV2() {
  const gqlV1 = `#graphql query LossV1 { currentAppInstallation { id metafield(namespace: "${LOSS_NS}", key: "${LOSS_KEY}") { id value type } } }`;
  const d = await graphql(gqlV1);
  const raw = d?.currentAppInstallation?.metafield?.value ?? "[]";
  let arr = [];
  try {
    const parsed = JSON.parse(raw);
    arr = Array.isArray(parsed) ? parsed : [];
  } catch {
    arr = [];
  }
  const chunkSize = await getLossChunkSize();
  const chunks = [];
  for (let i = 0; i < arr.length; i += chunkSize) {
    chunks.push(arr.slice(i, i + chunkSize));
  }
  if (chunks.length === 0) chunks.push([]);
  const ownerId = d?.currentAppInstallation?.id;
  if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
  const mutation = `#graphql mutation SetLossChunks($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id namespace key } userErrors { field message } } }`;
  const metaValue = JSON.stringify({ chunkSize, chunkCount: chunks.length });
  const metafields = [
    { ownerId, namespace: LOSS_NS, key: LOSS_V2_META_KEY, type: "json", value: metaValue },
    ...chunks.map((chunk, i) => ({ ownerId, namespace: LOSS_NS, key: `${LOSS_V2_CHUNK_PREFIX}${i}`, type: "json", value: JSON.stringify(chunk) })),
  ];
  for (let off = 0; off < metafields.length; off += LOSS_METAFIELDS_SET_MAX) {
    const batch = metafields.slice(off, off + LOSS_METAFIELDS_SET_MAX);
    const res = await graphql(mutation, { metafields: batch });
    const errs = res?.metafieldsSet?.userErrors ?? [];
    if (errs.length) throw new Error(errs.map((e) => e.message).join(" / "));
  }
}

/** 初回表示件数（設定の historyInitialLimit） */
async function getLossInitialDisplayLimit() {
  const n = await getLossChunkSize();
  return Math.max(1, Math.min(250, n));
}

export async function readLossEntriesFirstPage() {
  let manifest = await readLossManifest();
  if (!manifest) {
    await migrateLossV1ToV2();
    manifest = await readLossManifest();
  }
  if (!manifest || manifest.chunkCount === 0) return { entries: [], hasMore: false, chunkCount: 0 };
  const chunkKey0 = lossChunkKeyAt(manifest, 0);
  const gql = `#graphql query LossFirstPage { currentAppInstallation { meta: metafield(namespace: "${LOSS_NS}", key: "${LOSS_V2_META_KEY}") { value } chunk0: metafield(namespace: "${LOSS_NS}", key: "${chunkKey0}") { value } } }`;
  const data = await graphql(gql);
  const chunkRaw = data?.currentAppInstallation?.chunk0?.value ?? "[]";
  try {
    const list = JSON.parse(chunkRaw);
    const fullList = Array.isArray(list) ? list : [];
    const limit = await getLossInitialDisplayLimit();
    const entries = fullList.slice(0, limit);
    const hasMore = fullList.length > limit || manifest.chunkCount > 1;
    return { entries, hasMore, chunkCount: manifest.chunkCount };
  } catch {
    return { entries: [], hasMore: false, chunkCount: manifest.chunkCount };
  }
}

/** 指定IDのエントリを1件取得（一覧タップ後の詳細用。チャンクを順に読んで該当を探す） */
export async function readLossEntryById(entryId) {
  if (!entryId) return null;
  const id = String(entryId).trim();
  let manifest = await readLossManifest();
  if (!manifest) {
    await migrateLossV1ToV2();
    manifest = await readLossManifest();
  }
  if (!manifest || manifest.chunkCount === 0) return null;
  for (let i = 0; i < manifest.chunkCount; i++) {
    const key = lossChunkKeyAt(manifest, i);
    const gql = `#graphql query LossChunk($key: String!) { currentAppInstallation { metafield(namespace: "${LOSS_NS}", key: $key) { value } } }`;
    const d = await graphql(gql, { key });
    const raw = d?.currentAppInstallation?.metafield?.value ?? "[]";
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const found = arr.find((e) => String(e?.id ?? "").trim() === id);
        if (found) return found;
      }
    } catch {}
  }
  return null;
}

export async function readLossEntriesPage(pageIndex) {
  const manifest = await readLossManifest();
  if (!manifest || pageIndex < 0 || pageIndex >= manifest.chunkCount) return { entries: [] };
  const key = lossChunkKeyAt(manifest, pageIndex);
  const gql = `#graphql query LossChunk($key: String!) { currentAppInstallation { metafield(namespace: "${LOSS_NS}", key: $key) { value } } }`;
  const d = await graphql(gql, { key });
  const raw = d?.currentAppInstallation?.metafield?.value ?? "[]";
  try {
    const arr = JSON.parse(raw);
    return { entries: Array.isArray(arr) ? arr : [] };
  } catch {
    return { entries: [] };
  }
}

export async function readLossEntriesFull() {
  let manifest = await readLossManifest();
  if (!manifest) {
    await migrateLossV1ToV2();
    manifest = await readLossManifest();
  }
  if (!manifest || manifest.chunkCount === 0) return [];
  const all = [];
  for (let i = 0; i < manifest.chunkCount; i++) {
    const key = lossChunkKeyAt(manifest, i);
    const gql = `#graphql query LossChunk($key: String!) { currentAppInstallation { metafield(namespace: "${LOSS_NS}", key: $key) { value } } }`;
    const d = await graphql(gql, { key });
    const raw = d?.currentAppInstallation?.metafield?.value ?? "[]";
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) all.push(...arr);
    } catch {}
  }
  return all;
}

export async function readLossEntries() {
  return readLossEntriesFull();
}

export async function writeLossEntries(entries) {
  const arr = Array.isArray(entries) ? entries : [];
  const chunkSize = await getLossChunkSize();
  const chunks = [];
  for (let i = 0; i < arr.length; i += chunkSize) {
    chunks.push(arr.slice(i, i + chunkSize));
  }
  if (chunks.length === 0) chunks.push([]);
  const gqlApp = `#graphql query AppId { currentAppInstallation { id } }`;
  const d = await graphql(gqlApp);
  const ownerId = d?.currentAppInstallation?.id;
  if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
  const mutation = `#graphql mutation SetLoss($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id namespace key } userErrors { field message } } }`;
  const metaValue = JSON.stringify({ chunkSize, chunkCount: chunks.length, totalCount: arr.length });
  const metafields = [
    { ownerId, namespace: LOSS_NS, key: LOSS_V2_META_KEY, type: "json", value: metaValue },
    ...chunks.map((chunk, i) => ({ ownerId, namespace: LOSS_NS, key: `${LOSS_V2_CHUNK_PREFIX}${i}`, type: "json", value: JSON.stringify(chunk) })),
  ];
  for (let off = 0; off < metafields.length; off += LOSS_METAFIELDS_SET_MAX) {
    const batch = metafields.slice(off, off + LOSS_METAFIELDS_SET_MAX);
    const res = await graphql(mutation, { metafields: batch });
    const errs = res?.metafieldsSet?.userErrors ?? [];
    if (errs.length) throw new Error(errs.map((e) => e.message).join(" / "));
  }
}

const LOSS_CHUNK_QUERY = `query LossChunkWithOwner($key: String!) { currentAppInstallation { id metafield(namespace: "${LOSS_NS}", key: $key) { value } } }`;
const LOSS_SET_MUTATION = `mutation SetLossPart($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id } userErrors { field message } } }`;

function parseLossChunk(raw) {
  try {
    const arr = JSON.parse(raw ?? "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function readLossChunkWithOwner(key) {
  const d = await graphql(LOSS_CHUNK_QUERY, { key });
  return { ownerId: d?.currentAppInstallation?.id ?? null, entries: parseLossChunk(d?.currentAppInstallation?.metafield?.value) };
}

async function setLossMetafields(metafields) {
  const res = await graphql(LOSS_SET_MUTATION, { metafields });
  const errs = res?.metafieldsSet?.userErrors ?? [];
  if (errs.length) throw new Error(errs.map((e) => e.message).join(" / "));
}

/** 目次に totalCount が無い前の形の件数：全部書き直しで詰めてあるので、最後のチャンク以外は chunkSize ずつ */
async function countLossEntriesWithoutTotal(manifest, newestEntries) {
  const n = manifest.chunkCount;
  if (n <= 0) return 0;
  if (n === 1) return newestEntries.length;
  if (!manifest.order) {
    const { entries: last } = await readLossChunkWithOwner(lossChunkKeyAt(manifest, n - 1));
    return (n - 1) * manifest.chunkSize + last.length;
  }
  // order があるのに totalCount が無い目次は作らないが、念のため全部数える
  let total = newestEntries.length;
  for (let i = 1; i < n; i++) total += (await readLossChunkWithOwner(lossChunkKeyAt(manifest, i))).entries.length;
  return total;
}

/**
 * ロスの記録を 1 件足す。読むのは目次・いちばん新しいチャンク（とき々最後のチャンク）、書くのは目次とチャンク 1 つだけ
 * （12/31 まで確定のたびに全部を読んで全部を書き直し、件数が増えて 20 秒で切れていた）。
 * 同じ ID の記録がもうあれば書かない（20 秒で切れたあとの押し直しで、在庫は already・記録だけ足す）。
 * lossName（#L0001）は付けて返す。
 */
export async function addLossEntry(entry) {
  const id = String(entry?.id ?? "").trim();
  let manifest = await readLossManifest();
  if (!manifest) {
    await migrateLossV1ToV2();
    manifest = await readLossManifest();
  }
  if (!manifest) throw new Error("ロスの履歴の目次が読めません");
  const chunkSize = Math.max(1, Math.floor(Number(manifest.chunkSize) || LOSS_CHUNK_SIZE_DEFAULT));
  const chunkCount = manifest.chunkCount;
  const order = Array.from({ length: chunkCount }, (_, i) => (manifest.order ? manifest.order[i] : i));
  const newestKey = chunkCount > 0 ? lossChunkKeyAt(manifest, 0) : `${LOSS_V2_CHUNK_PREFIX}0`;
  const { ownerId, entries: newest } = await readLossChunkWithOwner(newestKey);
  if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
  if (id) {
    const already = newest.find((e) => String(e?.id ?? "").trim() === id);
    if (already) return { entry: already, added: false };
  }
  const total = Number.isInteger(manifest.totalCount) ? manifest.totalCount : await countLossEntriesWithoutTotal(manifest, newest);
  const saved = { ...entry, lossName: `#L${String(total + 1).padStart(4, "0")}` };
  let nextManifest;
  let chunkKey;
  let chunkValue;
  if (chunkCount > 0 && newest.length < chunkSize) {
    nextManifest = { chunkSize, chunkCount, order, totalCount: total + 1 };
    chunkKey = newestKey;
    chunkValue = [saved, ...newest];
  } else {
    // いっぱい（または空の目次）：新しいキー番号のチャンクを作って先頭に置く。前のチャンクは書き直さない
    const nextNo = order.length ? Math.max(...order) + 1 : 0;
    nextManifest = { chunkSize, chunkCount: chunkCount + 1, order: [nextNo, ...order], totalCount: total + 1 };
    chunkKey = `${LOSS_V2_CHUNK_PREFIX}${nextNo}`;
    chunkValue = [saved];
  }
  // 1 回の metafieldsSet でチャンクと目次をいっしょに書く
  await setLossMetafields([
    { ownerId, namespace: LOSS_NS, key: chunkKey, type: "json", value: JSON.stringify(chunkValue) },
    { ownerId, namespace: LOSS_NS, key: LOSS_V2_META_KEY, type: "json", value: JSON.stringify(nextManifest) },
  ]);
  return { entry: saved, added: true };
}

/**
 * ID の記録を書きかえる（取り消し）。その記録が入っているチャンク 1 つだけを書き直す。見つからなければ null。
 * patch は記録を受けて新しい記録を返す関数。
 */
export async function updateLossEntryById(entryId, patch) {
  const id = String(entryId ?? "").trim();
  if (!id) return null;
  const manifest = await readLossManifest();
  if (!manifest) return null;
  for (let i = 0; i < manifest.chunkCount; i++) {
    const key = lossChunkKeyAt(manifest, i);
    const { ownerId, entries } = await readLossChunkWithOwner(key);
    const idx = entries.findIndex((e) => String(e?.id ?? "").trim() === id);
    if (idx < 0) continue;
    if (!ownerId) throw new Error("currentAppInstallation.id が取得できません");
    const updated = patch(entries[idx]);
    const next = entries.slice();
    next[idx] = updated;
    await setLossMetafields([{ ownerId, namespace: LOSS_NS, key, type: "json", value: JSON.stringify(next) }]);
    return updated;
  }
  return null;
}

export async function fetchLocations() {
  const gql = `#graphql
    query Locations($first: Int!) {
      locations(first: $first) { nodes { id name } }
    }`;
  const d = await graphql(gql, { first: 250 });
  return d?.locations?.nodes ?? [];
}

export function getSessionStaffMemberId() {
  try {
    return SHOPIFY?.session?.currentSession?.staffMemberId ?? null;
  } catch {
    return null;
  }
}

// バリアントの在庫数を取得（OutboundListと同じ処理）
export async function fetchVariantAvailable({ variantGid, locationGid }) {
  const query = `#graphql
    query VariantInv($variantId: ID!, $locationId: ID!) {
      productVariant(id: $variantId) {
        inventoryItem {
          id
          inventoryLevel(locationId: $locationId) {
            quantities(names: ["available"]) { name quantity }
          }
        }
      }
    }`;
  const data = await graphql(query, { variantId: variantGid, locationId: locationGid });
  const level = data?.productVariant?.inventoryItem?.inventoryLevel;
  const available = level?.quantities?.find((x) => x.name === "available")?.quantity ?? null;
  return { inventoryItemId: data?.productVariant?.inventoryItem?.id, available };
}

// スタッフ一覧を取得（バックエンドAPI経由）
export async function fetchStaffMembers() {
  try {
    // POS UI Extensionからセッショントークンを取得
    const session = SHOPIFY?.session;
    if (!session?.getSessionToken) {
      console.warn("[fetchStaffMembers] Session API not available");
      return [];
    }

    const token = await session.getSessionToken();
    if (!token) {
      console.warn("[fetchStaffMembers] Failed to get session token");
      return [];
    }

    // アプリURLを取得（共通設定から読み込み）
    const currentSession = session?.currentSession;
    const shopDomain = currentSession?.shopDomain;
    
    // 公開アプリ本番: getAppUrl() → https://pos-stock.onrender.com
    const { getAppUrl } = await import("../../../../common/appUrl.js");
    const appUrl = getAppUrl();
    
    const apiUrl = `${appUrl}/api/staff-members`;

    const res = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
    }

    const json = await res.json();

    if (!json.ok) {
      throw new Error(json.error || "Failed to fetch staff members");
    }

    const staffList = Array.isArray(json.staffMembers) ? json.staffMembers : [];
    return staffList;
  } catch {
    return [];
  }
}

/** onInput/onChange から値を取得（Outbound readValue と同様） */
export function readValue(eOrValue) {
  if (typeof eOrValue === "string" || typeof eOrValue === "number") return String(eOrValue);
  const v = eOrValue?.currentTarget?.value ?? eOrValue?.target?.value ?? eOrValue?.currentValue?.value ?? "";
  return String(v ?? "");
}

// 設定を読み込む（出庫/入庫と同じ実装）
const SETTINGS_NS = "stock_transfer_pos";
const SETTINGS_KEY = "settings_v1";

function safeParseJson(raw, defaultVal) {
  if (typeof raw !== "string" || !raw) return defaultVal;
  try {
    return JSON.parse(raw);
  } catch {
    return defaultVal;
  }
}

export async function fetchSettings() {
  const gql = `#graphql
    query Settings {
      currentAppInstallation {
        metafield(namespace: "${SETTINGS_NS}", key: "${SETTINGS_KEY}") { value type }
      }
    }`;
  try {
    const data = await graphql(gql);
    const raw = data?.currentAppInstallation?.metafield?.value ?? null;
    const parsed = safeParseJson(raw, null);
    const base = parsed && parsed.version === 1 ? parsed : {};

    // ✅ デフォルトのロス区分（破損・紛失）
    const defaultLossReasons = [
      { id: "damage", label: "破損", sortOrder: 1 },
      { id: "lost", label: "紛失", sortOrder: 2 },
    ];

    const lossReasonsRaw = Array.isArray(base.lossReasons) ? base.lossReasons : [];
    const lossReasons =
      lossReasonsRaw.length > 0
        ? lossReasonsRaw
        : defaultLossReasons;

    const allowCustomReason =
      base.loss && typeof base.loss.allowCustomReason === "boolean"
        ? !!base.loss.allowCustomReason
        : true;

    return {
      version: 1,
      carriers: Array.isArray(base.carriers) ? base.carriers : [],
      lossReasons,
      loss: {
        allowCustomReason,
      },
    };
  } catch (e) {
    console.error("[fetchSettings] error:", e);
    // エラー時も、ロス区分と「その他」許可フラグはデフォルトを返す
    return {
      version: 1,
      carriers: [],
      lossReasons: [
        { id: "damage", label: "破損", sortOrder: 1 },
        { id: "lost", label: "紛失", sortOrder: 2 },
      ],
      loss: {
        allowCustomReason: true,
      },
    };
  }
}
