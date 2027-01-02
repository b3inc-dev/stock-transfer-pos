// #230 見直し P3: 読んでから書くまでの間に別の端末が同じ目次・チャンクを書くと、その記録を消していた。
// compareDigest を渡し、STALE_OBJECT なら読み直してやり直す。P3③: 隣のチャンクの 2 回目の書き込みが落ちたときの形。
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendHistoryEntry, updateHistoryEntryById, HistoryStaleError } from "../extensions/common/chunkedHistory.js";

function fake(initial) {
  const store = new Map(Object.entries(initial).map(([k, v]) => [k, { value: JSON.stringify(v), ver: 1 }]));
  const hooks = { beforeSet: null, failSetAt: null };
  let setCount = 0;
  const put = (key, value) => {
    const cur = store.get(key);
    store.set(key, { value, ver: (cur?.ver ?? 0) + 1 });
  };
  const graphql = async (query, vars) => {
    if (/metafieldsSet/.test(query)) {
      setCount++;
      if (hooks.beforeSet) {
        const h = hooks.beforeSet;
        hooks.beforeSet = null;
        h(put, store);
      }
      if (hooks.failSetAt === setCount) throw new Error("network");
      for (const m of vars.metafields) {
        if (m.compareDigest !== undefined && String(store.get(m.key)?.ver) !== m.compareDigest) {
          return { metafieldsSet: { metafields: [], userErrors: [{ field: ["metafields"], message: "stale", code: "STALE_OBJECT" }] } };
        }
      }
      for (const m of vars.metafields) put(m.key, m.value);
      return { metafieldsSet: { metafields: [], userErrors: [] } };
    }
    const inst = { id: "gid://shopify/AppInstallation/1" };
    for (const m of query.matchAll(/(\w+): metafield\(namespace: "ns", key: "([^"]+)"\)/g)) {
      const cur = store.get(m[2]);
      inst[m[1]] = cur ? { value: cur.value, compareDigest: String(cur.ver) } : null;
    }
    if (vars?.key) {
      const cur = store.get(vars.key);
      inst.metafield = cur ? { value: cur.value, compareDigest: String(cur.ver) } : null;
    }
    return { currentAppInstallation: inst };
  };
  const read = (k) => JSON.parse(store.get(k).value);
  return { graphql, hooks, read, put };
}

const readManifestOf = (f) => async () => f.read("m");
const appendOpts = (f, entry) => ({ graphql: f.graphql, ns: "ns", metaKey: "m", chunkPrefix: "p_", readManifest: readManifestOf(f), entry });

test("足す: 書く前に別の端末が同じチャンクへ足したら、読み直して両方残す", async () => {
  const f = fake({ m: { chunkSize: 10, chunkCount: 1, totalCount: 1 }, p_0: [{ id: "a" }] });
  f.hooks.beforeSet = (put) => {
    put("p_0", JSON.stringify([{ id: "other" }, { id: "a" }]));
    put("m", JSON.stringify({ chunkSize: 10, chunkCount: 1, totalCount: 2 }));
  };
  const r = await appendHistoryEntry(appendOpts(f, { id: "mine" }));
  assert.equal(r.added, true);
  assert.deepEqual(f.read("p_0").map((e) => e.id), ["mine", "other", "a"]);
  assert.equal(f.read("m").totalCount, 3);
});

test("足す: 2 つの端末が同時に新しいキーを作ろうとしても、あとの方は読み直して次のキーへ", async () => {
  const f = fake({ m: { chunkSize: 1, chunkCount: 1, order: [0], totalCount: 1 }, p_0: [{ id: "a" }] });
  f.hooks.beforeSet = (put) => {
    put("p_1", JSON.stringify([{ id: "other" }]));
    put("m", JSON.stringify({ chunkSize: 1, chunkCount: 2, order: [1, 0], totalCount: 2 }));
  };
  await appendHistoryEntry(appendOpts(f, { id: "mine" }));
  assert.deepEqual(f.read("m").order, [2, 1, 0]);
  assert.deepEqual(f.read("p_1").map((e) => e.id), ["other"]);
  assert.deepEqual(f.read("p_2").map((e) => e.id), ["mine"]);
});

test("取り消し: 書く前に別の端末が同じチャンクへ足したら、読み直してその記録も残す", async () => {
  const f = fake({ m: { chunkSize: 10, chunkCount: 1 }, p_0: [{ id: "x", s: "ok" }] });
  f.hooks.beforeSet = (put) => put("p_0", JSON.stringify([{ id: "new" }, { id: "x", s: "ok" }]));
  const u = await updateHistoryEntryById({ graphql: f.graphql, ns: "ns", chunkPrefix: "p_", readManifest: readManifestOf(f), id: "x", patch: (e) => ({ ...e, s: "cancelled" }) });
  assert.equal(u.s, "cancelled");
  assert.deepEqual(f.read("p_0"), [{ id: "new" }, { id: "x", s: "cancelled" }]);
});

test("ぶつかり続けたら HistoryStaleError で止める（書かない）", async () => {
  const f = fake({ m: { chunkSize: 10, chunkCount: 1 }, p_0: [{ id: "x", s: "ok" }] });
  const orig = f.graphql;
  let n = 0;
  const graphql = async (q, v) => {
    if (/metafieldsSet/.test(q)) f.put("p_0", JSON.stringify([{ id: `n${n++}` }, { id: "x", s: "ok" }]));
    return orig(q, v);
  };
  await assert.rejects(
    updateHistoryEntryById({ graphql, ns: "ns", chunkPrefix: "p_", readManifest: readManifestOf(f), id: "x", patch: (e) => ({ ...e, s: "cancelled" }) }),
    HistoryStaleError
  );
  assert.equal(f.read("p_0").find((e) => e.id === "x").s, "ok");
});

test("隣のチャンクの 2 回目の書き込みが落ちても、押し直しで残りも取り消せる（P3③）", async () => {
  const f = fake({ m: { chunkSize: 1, chunkCount: 3 }, p_0: [{ id: "y" }], p_1: [{ id: "x", s: "ok" }], p_2: [{ id: "x", s: "ok" }] });
  const opts = { graphql: f.graphql, ns: "ns", chunkPrefix: "p_", readManifest: readManifestOf(f), id: "x", patch: (e) => ({ ...e, s: "cancelled" }) };
  f.hooks.failSetAt = 2; // p_1 は書けて、p_2 の書き込みで落ちる
  await assert.rejects(updateHistoryEntryById(opts), /network/);
  assert.equal(f.read("p_1")[0].s, "cancelled");
  assert.equal(f.read("p_2")[0].s, "ok");
  f.hooks.failSetAt = null;
  const u = await updateHistoryEntryById(opts);
  assert.equal(u.s, "cancelled");
  assert.equal(f.read("p_2")[0].s, "cancelled");
});
