// #226 見直し P2: チャンクが足された直後は先頭のチャンクが 1 件だけになり、一覧の最初のページがほぼ空に見えた。
// P3①: 同じ ID がチャンクをまたいで 2 つあると、片方しか取り消されなかった。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildHistoryFirstPage,
  historyFirstPageFields,
  updateHistoryEntryById,
  normalizeHistoryManifest,
} from "../extensions/common/chunkedHistory.js";

const ids = (r) => r.entries.map((e) => e.id);

test("先頭のチャンクが表示件数より少なく、チャンクが 2 つ以上なら 2 番目もつなぐ", () => {
  const c1 = Array.from({ length: 100 }, (_, i) => ({ id: `b${i}` }));
  const r = buildHistoryFirstPage([{ id: "a0" }], c1, 100, 3);
  assert.equal(r.entries.length, 101);
  assert.equal(r.loadedChunks, 2);
  assert.equal(r.hasMore, true);
  const r2 = buildHistoryFirstPage([{ id: "a0" }], [{ id: "b0" }], 100, 2);
  assert.deepEqual(ids(r2), ["a0", "b0"]);
  assert.equal(r2.hasMore, false);
});

test("先頭が足りているときは先頭だけ。表示件数より多くても切らない（切ると次のページにも出ない）", () => {
  const c0 = Array.from({ length: 120 }, (_, i) => ({ id: `a${i}` }));
  const r = buildHistoryFirstPage(c0, [{ id: "b0" }], 100, 2);
  assert.equal(r.entries.length, 120);
  assert.equal(r.loadedChunks, 1);
  assert.equal(r.hasMore, true);
  const one = buildHistoryFirstPage([{ id: "a0" }], null, 100, 1);
  assert.deepEqual(ids(one), ["a0"]);
  assert.equal(one.hasMore, false);
  assert.equal(one.loadedChunks, 1);
});

test("問い合わせは order に従い、チャンクが 1 つなら chunk1 を読まない", () => {
  const m = normalizeHistoryManifest({ chunkSize: 100, chunkCount: 3, order: [2, 0, 1] });
  const f = historyFirstPageFields("ns", "p_", m);
  assert.match(f, /chunk0: metafield\(namespace: "ns", key: "p_2"\)/);
  assert.match(f, /chunk1: metafield\(namespace: "ns", key: "p_0"\)/);
  assert.doesNotMatch(historyFirstPageFields("ns", "p_", { chunkSize: 100, chunkCount: 1 }), /chunk1/);
});

test("同じ ID がチャンクをまたいでいても全部書きかえ、入っていたチャンクだけ書く", async () => {
  const store = new Map([
    ["p_0", JSON.stringify([{ id: "x", s: "ok" }, { id: "y", s: "ok" }])],
    ["p_1", JSON.stringify([{ id: "z", s: "ok" }])],
    ["p_2", JSON.stringify([{ id: "x", s: "ok" }])],
  ]);
  const writes = [];
  const reads = [];
  const graphql = async (query, vars) => {
    if (/metafieldsSet/.test(query)) {
      for (const m of vars.metafields) {
        writes.push(m.key);
        store.set(m.key, m.value);
      }
      return { metafieldsSet: { metafields: [], userErrors: [] } };
    }
    reads.push(query);
    const inst = { id: "gid://shopify/AppInstallation/1" };
    for (const m of query.matchAll(/(\w+): metafield\(namespace: "ns", key: "([^"]+)"\)/g)) inst[m[1]] = { value: store.get(m[2]) };
    return { currentAppInstallation: inst };
  };
  const updated = await updateHistoryEntryById({
    graphql,
    ns: "ns",
    chunkPrefix: "p_",
    readManifest: async () => ({ chunkSize: 2, chunkCount: 3 }),
    id: "x",
    patch: (e) => ({ ...e, s: "cancelled" }),
  });
  assert.equal(updated.s, "cancelled");
  assert.deepEqual(writes.sort(), ["p_0", "p_2"]);
  assert.equal(reads.length, 1); // 3 チャンクを 1 回で読む
  assert.equal(JSON.parse(store.get("p_2"))[0].s, "cancelled");
  assert.equal(JSON.parse(store.get("p_0"))[1].s, "ok");
});

test("3 つの一覧は最初のページで読んだチャンクの数を使う", () => {
  for (const f of [
    "extensions/stock-transfer-adjustment/src/screens/loss/AdjustmentHistoryList.jsx",
    "extensions/stock-transfer-loss/src/screens/loss/LossHistoryList.jsx",
    "extensions/stock-transfer-order/src/screens/order/OrderHistoryList.jsx",
  ]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.equal((src.match(/setLoadedChunkCount\(result\?\.loadedChunks \?\? 1\)/g) ?? []).length, 2, f);
    assert.doesNotMatch(src, /setLoadedChunkCount\(1\)/, f);
  }
});
