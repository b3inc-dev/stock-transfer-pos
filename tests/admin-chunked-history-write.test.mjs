// 管理画面の発注・仕入は v1 だけを読み書きしていた（POS は 2026-02 から v2）。
// v2 の店では、その ID の記録が入っているチャンクだけを書き、compareDigest でほかの端末とのぶつかりを止める。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  replaceChunkedHistoryEntries,
  addChunkedHistoryEntryFull,
  readChunkedHistory,
  ORDER_HISTORY_KEYS,
  PURCHASE_HISTORY_KEYS,
  HISTORY_CHANGED_MESSAGE,
} from "../app/utils/chunked-history.server.ts";

function fakeAdmin(initial) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, { value: JSON.stringify(v), ver: 1 }]));
  const hooks = { beforeSet: null };
  const writes = [];
  const put = (key, value) => store.set(key, { value, ver: (store.get(key)?.ver ?? 0) + 1 });
  const admin = {
    async graphql(query, options) {
      const vars = options?.variables;
      if (/metafieldsSet/.test(query)) {
        if (hooks.beforeSet) {
          const h = hooks.beforeSet;
          hooks.beforeSet = null;
          h(put);
        }
        for (const m of vars.metafields) {
          if (m.compareDigest !== undefined && String(store.get(m.key)?.ver) !== m.compareDigest) {
            return new Response(JSON.stringify({ data: { metafieldsSet: { metafields: [], userErrors: [{ message: "stale", code: "STALE_OBJECT" }] } } }));
          }
        }
        for (const m of vars.metafields) {
          put(m.key, m.value);
          writes.push(m.key);
        }
        return new Response(JSON.stringify({ data: { metafieldsSet: { metafields: [], userErrors: [] } } }));
      }
      const inst = { id: "gid://shopify/AppInstallation/1" };
      for (const m of query.matchAll(/(\w+): metafield\(namespace: "[^"]+", key: "([^"]+)"\)/g)) {
        const cur = store.get(m[2]);
        inst[m[1]] = cur ? { value: cur.value, compareDigest: String(cur.ver) } : null;
      }
      return new Response(JSON.stringify({ data: { currentAppInstallation: inst } }));
    },
  };
  return { admin, hooks, writes, read: (k) => JSON.parse(store.get(k).value), put };
}

test("v2 の店では、その ID のチャンクだけを書く（v1 は書かない）", async () => {
  const f = fakeAdmin({
    order_request_entries_v1: [{ id: "old", status: "pending" }],
    order_request_entries_v2_meta: { chunkSize: 2, chunkCount: 2, order: [1, 0] },
    order_request_entries_v2_1: [{ id: "new", status: "pending" }],
    order_request_entries_v2_0: [{ id: "b" }, { id: "a", status: "pending" }],
  });
  const r = await replaceChunkedHistoryEntries(f.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } });
  assert.equal(r.error, null);
  assert.deepEqual(f.writes, ["order_request_entries_v2_0"]);
  assert.equal(f.read("order_request_entries_v2_0")[1].status, "shipped");
  assert.equal(f.read("order_request_entries_v1")[0].status, "pending");
});

test("目次が無い店では前と同じく v1 を書く", async () => {
  const f = fakeAdmin({ order_request_entries_v1: [{ id: "a", status: "pending" }, { id: "b" }] });
  const r = await replaceChunkedHistoryEntries(f.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } });
  assert.equal(r.error, null);
  assert.deepEqual(f.read("order_request_entries_v1"), [{ id: "a", status: "shipped" }, { id: "b" }]);
});

test("書く前に POS が同じチャンクへ足したら、読み直してその記録も残す", async () => {
  const f = fakeAdmin({
    order_request_entries_v2_meta: { chunkSize: 10, chunkCount: 1 },
    order_request_entries_v2_0: [{ id: "a", status: "pending" }],
  });
  f.hooks.beforeSet = (put) => put("order_request_entries_v2_0", JSON.stringify([{ id: "pos" }, { id: "a", status: "pending" }]));
  const r = await replaceChunkedHistoryEntries(f.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } });
  assert.equal(r.error, null);
  assert.deepEqual(f.read("order_request_entries_v2_0"), [{ id: "pos" }, { id: "a", status: "shipped" }]);
});

test("見つからないときは書かずに文を返す", async () => {
  const f = fakeAdmin({ order_request_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, order_request_entries_v2_0: [{ id: "x" }] });
  const r = await replaceChunkedHistoryEntries(f.admin, ORDER_HISTORY_KEYS, { a: { id: "a" } });
  assert.match(r.error, /見つかりません/);
  assert.deepEqual(f.writes, []);
});

test("仕入予定を足す: v2 なら先頭に足して全部を書き直す・v1 なら最後に足す", async () => {
  const f = fakeAdmin({
    purchase_entries_v2_meta: { chunkSize: 2, chunkCount: 2 },
    purchase_entries_v2_0: [{ id: "p3" }, { id: "p2" }],
    purchase_entries_v2_1: [{ id: "p1" }],
  });
  assert.equal((await addChunkedHistoryEntryFull(f.admin, PURCHASE_HISTORY_KEYS, { id: "p4" })).error, null);
  const all = (await readChunkedHistory(f.admin, PURCHASE_HISTORY_KEYS)).entries.map((e) => e.id);
  assert.deepEqual(all, ["p4", "p3", "p2", "p1"]);
  assert.deepEqual(f.read("purchase_entries_v2_meta"), { chunkSize: 2, chunkCount: 2, totalCount: 4 });

  const g = fakeAdmin({ purchase_entries_v1: [{ id: "p1" }] });
  assert.equal((await addChunkedHistoryEntryFull(g.admin, PURCHASE_HISTORY_KEYS, { id: "p2" })).error, null);
  assert.deepEqual(g.read("purchase_entries_v1").map((e) => e.id), ["p1", "p2"]);
});

test("仕入予定を足す: 書く前に POS が仕入を書いたら、読み直して両方残す", async () => {
  const f = fakeAdmin({ purchase_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, purchase_entries_v2_0: [{ id: "p1" }] });
  f.hooks.beforeSet = (put) => {
    put("purchase_entries_v2_0", JSON.stringify([{ id: "pos" }, { id: "p1" }]));
    put("purchase_entries_v2_meta", JSON.stringify({ chunkSize: 10, chunkCount: 1 }));
  };
  assert.equal((await addChunkedHistoryEntryFull(f.admin, PURCHASE_HISTORY_KEYS, { id: "adm" })).error, null);
  assert.deepEqual(f.read("purchase_entries_v2_0").map((e) => e.id), ["adm", "pos", "p1"]);
});

test("管理画面の発注は v2 を読み、承認・取り消し・発注先・明細の保存は ID で書く。仕入予定も共通の部品で足す", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/routes/app.order.tsx", import.meta.url), "utf8");
  assert.equal((src.match(/readChunkedHistory<OrderRequestEntry>\(admin, ORDER_HISTORY_KEYS\)/g) ?? []).length, 2);
  assert.equal((src.match(/await saveOrderEntry\(updatedEntries\)/g) ?? []).length, 5);
  assert.match(src, /addChunkedHistoryEntryFull<PurchaseEntry>\(admin, PURCHASE_HISTORY_KEYS, newPurchase\)/);
  // v1 の配列を直接書く所はもう無い（名前を付けるときも ID ごと。#232 見直し P3）
  assert.doesNotMatch(src, /key: ORDER_KEY/);
  assert.doesNotMatch(src, /purchase_entries_v1/);
});

test("仕入の管理画面も v1 を直接読み書きしない（一覧・確定・取り消し・新規登録）", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/routes/app.purchase.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /purchase_entries_v1/);
  assert.equal((src.match(/readChunkedHistory<PurchaseEntry>\(admin, PURCHASE_HISTORY_KEYS\)/g) ?? []).length, 2);
  assert.match(src, /addChunkedHistoryEntryFull<PurchaseEntry>\(admin, PURCHASE_HISTORY_KEYS, newEntry\)/);
  assert.equal((src.match(/const mfError = await savePurchaseEntry\(updated\);/g) ?? []).length, 2);
});

// #232 見直し P2
test("仕入予定を足す: POS がチャンクだけを書きかえても（目次はそのまま）、読み直して両方残す", async () => {
  const f = fakeAdmin({ purchase_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, purchase_entries_v2_0: [{ id: "p1", status: "pending" }] });
  f.hooks.beforeSet = (put) => put("purchase_entries_v2_0", JSON.stringify([{ id: "p1", status: "received" }]));
  assert.equal((await addChunkedHistoryEntryFull(f.admin, PURCHASE_HISTORY_KEYS, { id: "adm" })).error, null);
  assert.deepEqual(f.read("purchase_entries_v2_0"), [{ id: "adm" }, { id: "p1", status: "received" }]);
});

test("置きかえ: 読んだときから記録が変わっていたら書かずに文を返す（読み直したときも）", async () => {
  const asRead = { id: "a", status: "pending" };
  const f = fakeAdmin({ order_request_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, order_request_entries_v2_0: [{ id: "a", status: "cancelled" }] });
  const r = await replaceChunkedHistoryEntries(f.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } }, { a: asRead });
  assert.equal(r.error, HISTORY_CHANGED_MESSAGE);
  assert.deepEqual(f.writes, []);

  // 読んだときは同じ → 書く直前に POS が取り消した（STALE）→ 読み直すと変わっているので、黙って「承認」に戻さない
  const g = fakeAdmin({ order_request_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, order_request_entries_v2_0: [asRead] });
  g.hooks.beforeSet = (put) => put("order_request_entries_v2_0", JSON.stringify([{ id: "a", status: "cancelled" }]));
  const r2 = await replaceChunkedHistoryEntries(g.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } }, { a: asRead });
  assert.equal(r2.error, HISTORY_CHANGED_MESSAGE);
  assert.deepEqual(g.read("order_request_entries_v2_0"), [{ id: "a", status: "cancelled" }]);

  // 変わっていなければ前と同じく書く
  const h = fakeAdmin({ order_request_entries_v2_meta: { chunkSize: 10, chunkCount: 1 }, order_request_entries_v2_0: [asRead] });
  assert.equal((await replaceChunkedHistoryEntries(h.admin, ORDER_HISTORY_KEYS, { a: { id: "a", status: "shipped" } }, { a: asRead })).error, null);
  assert.equal(h.read("order_request_entries_v2_0")[0].status, "shipped");
});

test("画面は読んだときの記録を渡して書く（発注・仕入）", async () => {
  const { readFileSync } = await import("node:fs");
  for (const [file, keys] of [["app.order.tsx", "ORDER_HISTORY_KEYS"], ["app.purchase.tsx", "PURCHASE_HISTORY_KEYS"]]) {
    const src = readFileSync(new URL(`../app/routes/${file}`, import.meta.url), "utf8");
    assert.match(src, new RegExp(`replaceChunkedHistoryEntries\\(admin, ${keys}, \\{ \\[entryId\\]: next \\}, \\{ \\[entryId\\]: asRead \\}\\)`));
  }
});

test("発注の #P の名前は v2 の店でも、名前を付けた記録だけを書く・原価の保存の答えを見る（#232 見直し P3）", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/routes/app.order.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /needsUpdate && history\.source === "v1"/);
  assert.match(src, /replaceChunkedHistoryEntries\(admin, ORDER_HISTORY_KEYS, named, asRead\)/);
  assert.doesNotMatch(src, /order_request_entries_v1/);
  assert.match(src, /const costSaveError = await saveOrderEntry\(updatedEntries\);/);
});

test("名前だけを足す置きかえ: 複数の ID を 1 回で、入っていたチャンクだけ", async () => {
  const f = fakeAdmin({
    order_request_entries_v2_meta: { chunkSize: 2, chunkCount: 2 },
    order_request_entries_v2_0: [{ id: "c" }, { id: "b" }],
    order_request_entries_v2_1: [{ id: "a", orderName: "#P0001" }],
  });
  const r = await replaceChunkedHistoryEntries(
    f.admin,
    ORDER_HISTORY_KEYS,
    { b: { id: "b", orderName: "#P0002" }, c: { id: "c", orderName: "#P0003" } },
    { b: { id: "b" }, c: { id: "c" } },
  );
  assert.equal(r.error, null);
  assert.deepEqual(f.writes, ["order_request_entries_v2_0"]);
  assert.deepEqual(f.read("order_request_entries_v2_0").map((e) => e.orderName), ["#P0003", "#P0002"]);
});
