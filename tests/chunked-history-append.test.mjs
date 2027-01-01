/* global globalThis */
// 調整・発注のタイルの履歴も、ロス（#224）と同じく目次と 1 チャンクだけを読み書きする（common/chunkedHistory.js）。
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

let store;
let calls;
function handle(query, variables) {
  calls.push({ query, variables });
  if (/metafieldsSet/.test(query)) {
    for (const m of variables.metafields) store.set(m.key, m.value);
    return { metafieldsSet: { metafields: [], userErrors: [] } };
  }
  const app = { id: "gid://shopify/AppInstallation/1" };
  const re = /(\w+):\s*metafield\(namespace: "([^"]+)", key: "([^"]+)"\)|metafield\(namespace: "([^"]+)", key: (\$key|"[^"]+")\)/g;
  let m;
  while ((m = re.exec(query))) {
    if (m[1]) app[m[1]] = store.has(m[3]) ? { value: store.get(m[3]) } : null;
    else {
      const key = m[5] === "$key" ? variables?.key : m[5].slice(1, -1);
      app.metafield = store.has(key) ? { value: store.get(key) } : null;
    }
  }
  return { currentAppInstallation: app };
}
globalThis.fetch = async (url, init) => {
  const { query, variables } = JSON.parse(init.body);
  const data = handle(query.replace(/^#graphql\s*/m, ""), variables ?? {});
  return { ok: true, status: 200, json: async () => ({ data }), text: async () => JSON.stringify({ data }) };
};

const adj = await import("../extensions/stock-transfer-adjustment/src/screens/loss/adjustmentApi.js");
const ord = await import("../extensions/stock-transfer-order/src/screens/order/orderApi.js");
const common = await import("../extensions/common/chunkedHistory.js");

function seedLinear(prefix, total, chunkSize, nameKey) {
  const all = Array.from({ length: total }, (_, i) => ({ id: `e${total - i}`, ...(nameKey ? { [nameKey]: `x${total - i}` } : {}), status: "active" }));
  const chunks = [];
  for (let i = 0; i < all.length; i += chunkSize) chunks.push(all.slice(i, i + chunkSize));
  store.set(`${prefix}meta`, JSON.stringify({ chunkSize, chunkCount: chunks.length }));
  chunks.forEach((c, i) => store.set(`${prefix}${i}`, JSON.stringify(c)));
}
const writes = () => calls.filter((c) => /metafieldsSet/.test(c.query)).flatMap((c) => c.variables.metafields.map((m) => m.key)).sort();

beforeEach(() => {
  store = new Map();
  calls = [];
});

test("調整：前の形の 150 件に足すと #A0151、書くのは新しいチャンクと目次だけ。同じ ID は書かない", async () => {
  seedLinear("adjustment_entries_v2_", 150, 100, "adjustmentName");
  const { entry, added } = await adj.addAdjustmentEntry({ id: "a1", status: "active" });
  assert.equal(added, true);
  assert.equal(entry.adjustmentName, "#A0151");
  // 先頭（新しい順の 1 番目）は 100 件でいっぱい → 新しいキー 2。件数は最後のチャンク（50 件）で数える
  assert.deepEqual(writes(), ["adjustment_entries_v2_2", "adjustment_entries_v2_meta"].sort());
  assert.deepEqual(JSON.parse(store.get("adjustment_entries_v2_meta")), { chunkSize: 100, chunkCount: 3, order: [2, 0, 1], totalCount: 151 });
  calls = [];
  assert.equal((await adj.addAdjustmentEntry({ id: "a1" })).added, false);
  assert.deepEqual(writes(), []);
  assert.equal((await adj.readAdjustmentEntriesFull()).length, 151);
});

test("調整：先頭がいっぱいなら新しいキーを目次の先頭に。一覧・ID・取り消しは目次の並びに従う", async () => {
  seedLinear("adjustment_entries_v2_", 200, 100, "adjustmentName");
  await adj.addAdjustmentEntry({ id: "a1", status: "active" });
  assert.deepEqual(JSON.parse(store.get("adjustment_entries_v2_meta")).order, [2, 0, 1]);
  assert.deepEqual((await adj.readAdjustmentEntriesPage(0)).entries.map((e) => e.id), ["a1"]);
  assert.equal((await adj.readAdjustmentEntriesPage(1)).entries[0].id, "e200");
  const first = await adj.readAdjustmentEntriesFirstPage();
  // 先頭が 1 件だけなので 2 番目のチャンクもつなぐ（#226 見直し P2）
  assert.equal(first.entries.length, 101);
  assert.deepEqual(first.entries.slice(0, 3).map((e) => e.id), ["a1", "e200", "e199"]);
  assert.equal(first.loadedChunks, 2);
  assert.equal((await adj.readAdjustmentEntryById("e3")).id, "e3");
  calls = [];
  const u = await adj.updateAdjustmentEntryById("e3", (e) => ({ ...e, status: "cancelled" }));
  assert.equal(u.status, "cancelled");
  assert.deepEqual(writes(), ["adjustment_entries_v2_1"]);
});

test("発注：名前は付けず、目次と 1 チャンクだけ。取り消しも 1 チャンク", async () => {
  seedLinear("order_request_entries_v2_", 30, 100);
  const { entry } = await ord.addOrderEntry({ id: "o1", status: "pending" });
  assert.equal(entry.id, "o1");
  assert.deepEqual(writes(), ["order_request_entries_v2_0", "order_request_entries_v2_meta"].sort());
  assert.equal(JSON.parse(store.get("order_request_entries_v2_meta")).totalCount, 31);
  assert.equal((await ord.readOrderEntriesFull())[0].id, "o1");
  calls = [];
  assert.equal((await ord.updateOrderEntryById("e1", (e) => ({ ...e, status: "cancelled" }))).status, "cancelled");
  assert.deepEqual(writes(), ["order_request_entries_v2_0"]);
  assert.equal(await ord.updateOrderEntryById("nope", (e) => e), null);
});

test("目次の order が壊れていたら前の形として読む", () => {
  assert.equal(common.normalizeHistoryManifest({ chunkSize: 1, chunkCount: 2, order: [0, 0] }).order, undefined);
  assert.deepEqual(common.normalizeHistoryManifest({ chunkSize: 1, chunkCount: 2, order: [1, 0], totalCount: 3 }), { chunkSize: 1, chunkCount: 2, order: [1, 0], totalCount: 3 });
  assert.equal(common.historyChunkKeyAt("p_", { order: [4, 2] }, 1), "p_2");
  assert.equal(common.normalizeHistoryManifest(null), null);
});
