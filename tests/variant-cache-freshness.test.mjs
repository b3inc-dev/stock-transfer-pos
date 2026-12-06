/* global globalThis */
/**
 * POS 端末の「バーコード → 商品 ID」のメモ（VariantCache）を古いまま使わない（連絡帳 #79・12/6 14:49 のロス）。
 * - 商品をまとめると在庫アイテムの番号が変わる。メモが前の番号を返すと、ロス・棚卸などが
 *   「在庫アイテムが見つかりません」で止まり、スキャンし直しても同じ番号のまま。
 * - 直し: メモに期限（24 時間）を付ける・サーバーに断られた番号はメモから消す。
 * Run: node --test tests/variant-cache-freshness.test.mjs
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  VARIANT_CACHE_MAX_AGE_MS,
  forgetCachedVariantsForInventoryItems,
  inventoryItemNumericId,
  isFreshVariantCacheEntry,
  registerVariantCacheForgetter,
  removeInventoryItemsFromCacheMap,
  staleInventoryItemIdsFromApplyResponse,
} from "../extensions/common/variantCacheFreshness.js";

const OLD_ITEM = "gid://shopify/InventoryItem/46334389321974";
const NEW_ITEM = "gid://shopify/InventoryItem/53147295056118";

describe("isFreshVariantCacheEntry", () => {
  const now = 1_800_000_000_000;
  const entry = (updatedAt) => ({ variantId: "v", inventoryItemId: "i", updatedAt });

  it("uses a memo saved within the max age", () => {
    assert.equal(isFreshVariantCacheEntry(entry(now - 60_000), now), true);
    assert.equal(isFreshVariantCacheEntry(entry(now - VARIANT_CACHE_MAX_AGE_MS), now), true);
  });

  it("does not use an expired memo, a memo without time, or one from the future", () => {
    assert.equal(isFreshVariantCacheEntry(entry(now - VARIANT_CACHE_MAX_AGE_MS - 1), now), false);
    assert.equal(isFreshVariantCacheEntry(entry(undefined), now), false);
    assert.equal(isFreshVariantCacheEntry(entry(now + 60 * 60 * 1000), now), false);
  });

  it("does not use a memo missing ids", () => {
    assert.equal(isFreshVariantCacheEntry({ variantId: "v", updatedAt: now }, now), false);
    assert.equal(isFreshVariantCacheEntry(null, now), false);
  });
});

describe("removeInventoryItemsFromCacheMap", () => {
  it("removes every code that points at the item, gid or numeric", () => {
    const map = {
      "4900000000001": { inventoryItemId: OLD_ITEM },
      "CI05064101-50-S-F": { inventoryItemId: "46334389321974" },
      "4900000000002": { inventoryItemId: NEW_ITEM },
    };
    assert.equal(removeInventoryItemsFromCacheMap(map, ["46334389321974"]), 2);
    assert.deepEqual(Object.keys(map), ["4900000000002"]);
  });

  it("does nothing for empty input", () => {
    const map = { a: { inventoryItemId: OLD_ITEM } };
    assert.equal(removeInventoryItemsFromCacheMap(map, []), 0);
    assert.equal(removeInventoryItemsFromCacheMap(null, [OLD_ITEM]), 0);
    assert.equal(inventoryItemNumericId("gid://shopify/InventoryItem/12"), "12");
  });
});

describe("staleInventoryItemIdsFromApplyResponse", () => {
  const entries = [{ inventoryItemId: OLD_ITEM }, { inventoryItemId: NEW_ITEM }];
  it("returns the id the server named", () => {
    assert.deepEqual(
      staleInventoryItemIdsFromApplyResponse({ errorCode: "inventory_item_not_found", inventoryItemId: OLD_ITEM }, entries),
      [OLD_ITEM]
    );
  });
  it("returns every sent id when the server did not name one", () => {
    assert.deepEqual(staleInventoryItemIdsFromApplyResponse({ errorCode: "inventory_item_not_found" }, entries), [
      OLD_ITEM,
      NEW_ITEM,
    ]);
  });
  it("ignores other failures", () => {
    assert.deepEqual(staleInventoryItemIdsFromApplyResponse({ errorCode: "current_quantity_unreadable" }, entries), []);
    assert.deepEqual(staleInventoryItemIdsFromApplyResponse(null, entries), []);
  });
});

describe("forgetCachedVariantsForInventoryItems", () => {
  it("calls every registered memo and survives a failing one", async () => {
    const seen = [];
    const off1 = registerVariantCacheForgetter(async (ids) => {
      seen.push(ids);
      return 1;
    });
    const off2 = registerVariantCacheForgetter(async () => {
      throw new Error("storage broken");
    });
    try {
      assert.equal(await forgetCachedVariantsForInventoryItems([OLD_ITEM]), 1);
      assert.deepEqual(seen, [[OLD_ITEM]]);
      assert.equal(await forgetCachedVariantsForInventoryItems([]), 0);
    } finally {
      off1();
      off2();
    }
  });
});

/**
 * 14:49 のロスと同じ流れを、ロスの画面のメモ（lossApi.js）と apply-change の呼び出しで再現する。
 */
describe("loss screen: a merged product's old id is dropped and re-read", () => {
  const storageData = {};
  const net = { itemId: OLD_ITEM, variantId: "gid://shopify/ProductVariant/1", searches: 0 };
  const realNow = Date.now;
  let lossApi;
  let applyInventoryChangeToApi;

  before(async () => {
    globalThis.shopify = {
      session: { getSessionToken: async () => "tok" },
      storage: {
        async get(k) {
          return storageData[k] ?? null;
        },
        async set(k, v) {
          storageData[k] = JSON.parse(JSON.stringify(v));
        },
        async delete(k) {
          delete storageData[k];
        },
      },
    };
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      if (String(url).startsWith("shopify:admin")) {
        net.searches += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              productVariants: {
                nodes: [
                  {
                    id: net.variantId,
                    title: "S",
                    sku: "ci05064101-50-S-F",
                    barcode: "4900000000001",
                    inventoryItem: { id: net.itemId },
                    product: { title: "case" },
                  },
                ],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
          }),
        };
      }
      // apply-change: 前の番号は Shopify に無い（サーバーの 400 と同じ形）
      const bad = body.entries.find((e) => inventoryItemNumericId(e.inventoryItemId) === inventoryItemNumericId(OLD_ITEM));
      if (bad) {
        return {
          ok: false,
          status: 400,
          statusText: "",
          json: async () => ({
            ok: false,
            error: "在庫アイテムが Shopify で見つからなかったため、在庫は変えていません。商品を確かめてください。（在庫アイテムが見つかりません）",
            errorCode: "inventory_item_not_found",
            appEventId: body.appEventId,
            inventoryItemId: bad.inventoryItemId,
          }),
        };
      }
      return { ok: true, status: 200, statusText: "", json: async () => ({ ok: true, status: "completed" }) };
    };
    lossApi = await import("../extensions/stock-transfer-loss/src/screens/loss/lossApi.js");
    ({ applyInventoryChangeToApi } = await import("../extensions/common/applyInventoryChange.js"));
  });

  after(() => {
    Date.now = realNow;
  });

  it("keeps using the memo until the server says the item is gone, then reads the new id", async () => {
    const first = await lossApi.resolveVariantByCode("4900000000001");
    assert.equal(first.inventoryItemId, OLD_ITEM);

    // 商品をまとめて番号が変わった。メモはまだ前の番号を返す（今までと同じ・ここまでは速さのため）
    net.itemId = NEW_ITEM;
    net.variantId = "gid://shopify/ProductVariant/2";
    const cachedHit = await lossApi.resolveVariantByCode("4900000000001");
    assert.equal(cachedHit.inventoryItemId, OLD_ITEM);

    await assert.rejects(
      applyInventoryChangeToApi({
        appEventId: "evt_loss_entry_loss_1",
        activity: "loss_entry",
        locationId: "gid://shopify/Location/1",
        entries: [{ inventoryItemId: OLD_ITEM, sku: "ci05064101-50-S-F", delta: -1 }],
        retryDelayMs: 0,
      }),
      (err) => {
        assert.equal(err.code, "inventory_item_not_found");
        assert.equal(err.finalRejection, true);
        assert.deepEqual(err.staleInventoryItemIds, [OLD_ITEM]);
        assert.match(err.message, /SKU: ci05064101-50-S-F/);
        assert.match(err.message, /もう一度スキャン/);
        return true;
      }
    );

    // バーコードでも SKU でも、もう前の番号は出てこない
    const searchesBefore = net.searches;
    const byBarcode = await lossApi.resolveVariantByCode("4900000000001");
    assert.equal(byBarcode.inventoryItemId, NEW_ITEM);
    assert.equal(net.searches, searchesBefore + 1);
    const bySku = await lossApi.resolveVariantByCode("ci05064101-50-S-F");
    assert.equal(bySku.inventoryItemId, NEW_ITEM);
  });

  it("re-reads from Shopify once the memo is older than the max age", async () => {
    const code = "4900000000099";
    net.itemId = "gid://shopify/InventoryItem/111";
    const a = await lossApi.resolveVariantByCode(code);
    assert.equal(a.inventoryItemId, net.itemId);

    net.itemId = "gid://shopify/InventoryItem/222";
    const sameDay = await lossApi.resolveVariantByCode(code);
    assert.equal(sameDay.inventoryItemId, "gid://shopify/InventoryItem/111");

    const base = realNow();
    Date.now = () => base + VARIANT_CACHE_MAX_AGE_MS + 60_000;
    const nextDay = await lossApi.resolveVariantByCode(code);
    assert.equal(nextDay.inventoryItemId, "gid://shopify/InventoryItem/222");
    Date.now = realNow;
  });
});

describe("every screen with a barcode memo uses the expiry and the forget hook", () => {
  const files = [
    "extensions/stock-transfer-loss/src/screens/loss/lossApi.js",
    "extensions/stock-transfer-adjustment/src/screens/loss/adjustmentApi.js",
    "extensions/stock-transfer-stocktake/src/screens/stocktake/stocktakeApi.js",
    "extensions/stock-transfer-order/src/screens/order/orderApi.js",
    "extensions/stock-transfer-inbound/src/inboundApi.js",
    "extensions/stock-transfer-tile/src/ModalOutbound.jsx",
  ];
  for (const f of files) {
    it(f, () => {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      assert.match(src, /variantCacheFreshness\.js"/);
      assert.match(src, /if \(isFreshVariantCacheEntry\(cached\)\)/);
      assert.match(src, /registerVariantCacheForgetter\(\(ids\) => VariantCache\.forgetInventoryItems\(ids\)\)/);
      assert.doesNotMatch(src, /if \(cached\?\.variantId && cached\?\.inventoryItemId\) return cached;/);
    });
  }
});
