/**
 * POS 端末の「バーコード / SKU → 商品 ID」のメモ（VariantCache）を古いまま使わないための共通処理。
 *
 * 2026-12-06 14:49 JST のロス登録の失敗（在庫アイテムが見つかりません）は、商品をまとめたあとで
 * 在庫アイテムの番号が変わったのに、端末のメモが前の番号を返し続けたのが原因（連絡帳 #79）。
 * - メモに期限を付ける（期限を過ぎたら Shopify に聞き直す）
 * - サーバーに「その在庫アイテムは無い」と断られたら、その番号のメモを消す
 *
 * メモの本体（チャンクの読み書き）は各拡張のファイルにあり、ここは判断と登録だけを持つ。
 * 外の import を持たない（テストからそのまま読み込めるようにするため）。
 */

/** メモを信じてよい長さ。過ぎたら次のスキャンで Shopify に聞き直す（その 1 回だけ少し遅くなる）。 */
export const VARIANT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** 端末の時計のずれを少しだけ許す（未来の時刻のメモは疑う） */
const FUTURE_SKEW_MS = 5 * 60 * 1000;

/** サーバーが「在庫アイテムが無い」と返すときの errorCode（app/routes/api.inventory.apply-change.tsx） */
export const INVENTORY_ITEM_NOT_FOUND_CODE = "inventory_item_not_found";

/**
 * メモの 1 件をそのまま使ってよいか。
 * 番号が欠けている・保存した時刻が無い（期限の仕組みより前の古いメモ）・期限切れ・未来の時刻 → 使わない。
 */
export function isFreshVariantCacheEntry(entry, now = Date.now(), maxAgeMs = VARIANT_CACHE_MAX_AGE_MS) {
  if (!entry || typeof entry !== "object") return false;
  if (!entry.variantId || !entry.inventoryItemId) return false;
  const savedAt = Number(entry.updatedAt);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return false;
  if (savedAt > now + FUTURE_SKEW_MS) return false;
  return now - savedAt <= maxAgeMs;
}

/** gid://shopify/InventoryItem/123 と 123 を同じに扱うための数字の部分 */
export function inventoryItemNumericId(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  const m = s.match(/(\d+)\s*$/);
  return m ? m[1] : "";
}

/**
 * チャンク 1 つ（コード → メモ）から、指定の在庫アイテムを指すメモをすべて消す。
 * 同じ商品はバーコード・SKU・スキャンしたままの文字の 3 つで入っていることがあるので、値で探す。
 * @returns 消した件数
 */
export function removeInventoryItemsFromCacheMap(map, inventoryItemIds) {
  if (!map || typeof map !== "object") return 0;
  const targets = new Set((inventoryItemIds || []).map(inventoryItemNumericId).filter(Boolean));
  if (targets.size === 0) return 0;
  let removed = 0;
  for (const code of Object.keys(map)) {
    const id = inventoryItemNumericId(map[code]?.inventoryItemId);
    if (id && targets.has(id)) {
      delete map[code];
      removed++;
    }
  }
  return removed;
}

/**
 * apply-change の応答が「在庫アイテムが無い」なら、メモから消す在庫アイテムの番号を返す（無ければ空）。
 * サーバーが番号を返さない道（書く直前の読み取り）では、送った明細の番号をすべて返す
 * （消しすぎても次のスキャンで聞き直すだけなので安全）。
 */
export function staleInventoryItemIdsFromApplyResponse(data, entries) {
  if (!data || typeof data !== "object" || data.errorCode !== INVENTORY_ITEM_NOT_FOUND_CODE) return [];
  const one = inventoryItemNumericId(data.inventoryItemId);
  if (one) return [String(data.inventoryItemId)];
  return (entries || []).map((e) => e?.inventoryItemId).filter((id) => inventoryItemNumericId(id));
}

/** 断られた商品を店の人が見分けられるよう、送った明細から SKU を引く */
export function skuForInventoryItem(entries, inventoryItemId) {
  const target = inventoryItemNumericId(inventoryItemId);
  if (!target) return "";
  const hit = (entries || []).find((e) => inventoryItemNumericId(e?.inventoryItemId) === target);
  return String(hit?.sku ?? "").trim();
}

/** 店の人へのひとこと（サーバーの文のあとに付ける） */
export function staleItemHint(sku) {
  const who = sku ? `（SKU: ${sku}）` : "";
  return `商品がまとめられたなどで番号が変わった可能性があります${who}。この商品の行を消して、もう一度スキャンするか検索から選び直してください。`;
}

// 各拡張の VariantCache が「この番号を忘れる」関数をここに登録する。
// 拡張ごとに別のバンドルなので、登録はその拡張の中だけで効く。
const forgetters = new Set();

export function registerVariantCacheForgetter(fn) {
  if (typeof fn !== "function") return () => {};
  forgetters.add(fn);
  return () => forgetters.delete(fn);
}

/** 登録されたすべてのメモから、指定の在庫アイテムを消す。失敗しても投げない（本来のエラー表示を邪魔しない）。 */
export async function forgetCachedVariantsForInventoryItems(inventoryItemIds) {
  const ids = (inventoryItemIds || []).filter((id) => inventoryItemNumericId(id));
  if (ids.length === 0) return 0;
  let removed = 0;
  for (const fn of Array.from(forgetters)) {
    try {
      removed += Number(await fn(ids)) || 0;
    } catch (e) {
      console.warn("[variantCache] forget failed:", e?.message ?? e);
    }
  }
  return removed;
}
