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
    ["p_0", JSON.stringify([{ id: "y", s: "ok" }])],
    ["p_1", JSON.stringify([{ id: "z", s: "ok" }, { id: "x", s: "ok" }])],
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
  assert.deepEqual(writes.sort(), ["p_1", "p_2"]);
  // 先頭 2 つ（p_0・p_1）→ 最後の p_1 で見つかったので隣の p_2 を 1 つ読む。見つかったチャンクはそのバッチのあとすぐ書く
  assert.equal(reads.length, 2);
  assert.equal(JSON.parse(store.get("p_2"))[0].s, "cancelled");
  assert.equal(JSON.parse(store.get("p_1"))[0].s, "ok");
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

function fakeStore(n, idsAt) {
  const store = new Map();
  for (let i = 0; i < n; i++) store.set(`p_${i}`, JSON.stringify((idsAt[i] ?? [`f${i}`]).map((id) => ({ id, s: "ok" }))));
  const log = [];
  const graphql = async (query, vars) => {
    if (/metafieldsSet/.test(query)) {
      log.push(["write", vars.metafields.map((m) => m.key)]);
      for (const m of vars.metafields) store.set(m.key, m.value);
      return { metafieldsSet: { metafields: [], userErrors: [] } };
    }
    const inst = { id: "gid://shopify/AppInstallation/1" };
    const keys = [];
    for (const m of query.matchAll(/(\w+): metafield\(namespace: "ns", key: "([^"]+)"\)/g)) {
      inst[m[1]] = { value: store.get(m[2]) };
      keys.push(m[2]);
    }
    log.push(["read", keys]);
    return { currentAppInstallation: inst };
  };
  const run = (id) =>
    updateHistoryEntryById({ graphql, ns: "ns", chunkPrefix: "p_", readManifest: async () => ({ chunkSize: 1, chunkCount: n }), id, patch: (e) => ({ ...e, s: "cancelled" }) });
  return { store, log, run };
}

test("ふだんの取り消し（新しい記録）は先頭 2 つを読むだけで、書いたら止まる", async () => {
  const { log, run } = fakeStore(28, { 0: ["x"] });
  await run("x");
  assert.deepEqual(log, [["read", ["p_0", "p_1"]], ["write", ["p_0"]]]);
});

test("古い記録は 10 個ずつ探し、見つかったバッチを書いたら止まる（残りは読まない）", async () => {
  const { log, run } = fakeStore(28, { 5: ["x"] });
  await run("x");
  assert.deepEqual(log.map(([k, v]) => [k, v.length]), [["read", 2], ["read", 10], ["write", 1]]);
});

test("バッチの最後のチャンクで見つかったら、隣のチャンクを 1 つだけ読む（またいだ同じ ID も取り消す）", async () => {
  const { store, log, run } = fakeStore(28, { 1: ["x"], 2: ["x"] });
  await run("x");
  assert.deepEqual(log, [["read", ["p_0", "p_1"]], ["write", ["p_1"]], ["read", ["p_2"]], ["write", ["p_2"]], ["read", ["p_3"]]]);
  assert.equal(JSON.parse(store.get("p_2"))[0].s, "cancelled");
});

test("見つからなければ全部読んで何も書かずに null", async () => {
  const { log, run } = fakeStore(13, {});
  assert.equal(await run("nope"), null);
  assert.deepEqual(log.map(([k, v]) => [k, v.length]), [["read", 2], ["read", 10], ["read", 1]]);
});
