// 管理画面のロス・調整の一覧は v1 のキーだけを読んでいた。POS は 2026-02 から v2（目次＋チャンク）に書き、
// v1 は移したときのまま残るので、移したあとの履歴が管理画面に出なかった。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readChunkedHistory,
  parseHistoryManifest,
  historyChunkKeys,
  mergeHistoryChunks,
  LOSS_HISTORY_KEYS,
  CHUNKS_PER_QUERY,
} from "../app/utils/chunked-history.server.ts";

function fakeAdmin(store) {
  const queries = [];
  return {
    queries,
    async graphql(query) {
      queries.push(query);
      const inst = { id: "gid://shopify/AppInstallation/1" };
      const re = /(\w+):\s*metafield\(namespace: "[^"]+", key: "([^"]+)"\)/g;
      let m;
      while ((m = re.exec(query))) {
        const v = store.get(m[2]);
        inst[m[1]] = v == null ? null : { value: v };
      }
      return new Response(JSON.stringify({ data: { currentAppInstallation: inst } }));
    },
  };
}

test("目次が無いときは前と同じく v1 を読む", async () => {
  const store = new Map([["loss_entries_v1", JSON.stringify([{ id: "a" }])]]);
  const r = await readChunkedHistory(fakeAdmin(store), LOSS_HISTORY_KEYS);
  assert.equal(r.source, "v1");
  assert.deepEqual(r.entries, [{ id: "a" }]);
  assert.equal(r.appInstallationId, "gid://shopify/AppInstallation/1");
});

test("目次があれば v1 は使わず、order の順に全部のチャンクを読む", async () => {
  const store = new Map([
    ["loss_entries_v1", JSON.stringify([{ id: "old" }])],
    ["loss_entries_v2_meta", JSON.stringify({ chunkSize: 2, chunkCount: 3, order: [2, 0, 1] })],
    ["loss_entries_v2_2", JSON.stringify([{ id: "e5" }])],
    ["loss_entries_v2_0", JSON.stringify([{ id: "e4" }, { id: "e3" }])],
    ["loss_entries_v2_1", JSON.stringify([{ id: "e2" }, { id: "e1" }])],
  ]);
  const r = await readChunkedHistory(fakeAdmin(store), LOSS_HISTORY_KEYS);
  assert.equal(r.source, "v2");
  assert.deepEqual(r.entries.map((e) => e.id), ["e5", "e4", "e3", "e2", "e1"]);
});

test("チャンクが多いときは分けて読む（Ciara は 28 チャンク）", async () => {
  const store = new Map([["loss_entries_v2_meta", JSON.stringify({ chunkSize: 1, chunkCount: 25 })]]);
  for (let i = 0; i < 25; i++) store.set(`loss_entries_v2_${i}`, JSON.stringify([{ id: `e${i}` }]));
  const admin = fakeAdmin(store);
  const r = await readChunkedHistory(admin, LOSS_HISTORY_KEYS);
  assert.equal(r.entries.length, 25);
  assert.equal(admin.queries.length, 1 + Math.ceil(25 / CHUNKS_PER_QUERY));
});

test("目次の形が違うときと order がおかしいとき", () => {
  assert.equal(parseHistoryManifest("x"), null);
  assert.equal(parseHistoryManifest(JSON.stringify({ chunkCount: 1 })), null);
  const m = parseHistoryManifest(JSON.stringify({ chunkSize: 100, chunkCount: 2, order: [0, 0] }));
  assert.deepEqual(historyChunkKeys(m, "p_"), ["p_0", "p_1"]);
});

test("同じ ID は新しい方だけ残す・ID の無い行は残す", () => {
  const out = mergeHistoryChunks([[{ id: "a", v: 2 }, {}], [{ id: "a", v: 1 }, {}]]);
  assert.deepEqual(out, [{ id: "a", v: 2 }, {}, {}]);
});

test("管理画面のロス・調整は共通の読み方を使い、v2 のときは v1 に書き戻さない", () => {
  for (const f of ["app/routes/app.loss.tsx", "app/routes/app.adjustment.tsx"]) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.equal((src.match(/readChunkedHistory</g) ?? []).length, 2, f);
    assert.match(src, /needsUpdate && history\.source === "v1"/, f);
    assert.doesNotMatch(src, /key: "\$\{(LOSS|ADJUSTMENT)_KEY\}"/, f);
  }
});
