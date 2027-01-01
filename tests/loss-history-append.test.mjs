/* global globalThis */
// 12/31 ロスの確定が 20 秒で切れた件：確定のたびに履歴を全部読んで全部書き直していた（Ciara 2,729 件）。
// addLossEntry は目次と 1 チャンクだけを読み書きする。取り消しもそのチャンク 1 つだけを書き直す。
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
  const keyVar = variables?.key;
  const app = { id: "gid://shopify/AppInstallation/1" };
  const re = /(\w+):\s*metafield\(namespace: "([^"]+)", key: "([^"]+)"\)|metafield\(namespace: "([^"]+)", key: (\$key|"[^"]+")\)/g;
  let m;
  while ((m = re.exec(query))) {
    if (m[1]) app[m[1]] = store.has(m[3]) ? { value: store.get(m[3]) } : null;
    else {
      const key = m[5] === "$key" ? keyVar : m[5].slice(1, -1);
      app.metafield = store.has(key) ? { value: store.get(key) } : null;
    }
  }
  return { currentAppInstallation: app };
}

globalThis.fetch = async (url, init) => {
  assert.equal(url, "shopify:admin/api/graphql.json");
  const { query, variables } = JSON.parse(init.body);
  const data = handle(query, variables ?? {});
  return { ok: true, status: 200, text: async () => JSON.stringify({ data }) };
};

const api = await import("../extensions/stock-transfer-loss/src/screens/loss/lossApi.js");

function seedLinear(total, chunkSize) {
  const all = Array.from({ length: total }, (_, i) => ({ id: `e${total - i}`, lossName: `#L${String(total - i).padStart(4, "0")}`, status: "active" }));
  const chunks = [];
  for (let i = 0; i < all.length; i += chunkSize) chunks.push(all.slice(i, i + chunkSize));
  store.set("loss_entries_v2_meta", JSON.stringify({ chunkSize, chunkCount: chunks.length }));
  chunks.forEach((c, i) => store.set(`loss_entries_v2_${i}`, JSON.stringify(c)));
}
const writes = () => calls.filter((c) => /metafieldsSet/.test(c.query)).flatMap((c) => c.variables.metafields.map((m) => m.key));

beforeEach(() => {
  store = new Map();
  calls = [];
});

test("前の形（250 件・100 件ずつ）に足す：最後のチャンクで件数を数え、目次と 1 チャンクだけ書く", async () => {
  seedLinear(250, 100);
  const { entry, added } = await api.addLossEntry({ id: "new1", status: "active" });
  assert.equal(added, true);
  assert.equal(entry.lossName, "#L0251");
  // 先頭のチャンクはいっぱい → 新しいキー 3 を作り、前の 0〜2 は書かない
  assert.deepEqual(writes().sort(), ["loss_entries_v2_3", "loss_entries_v2_meta"]);
  assert.deepEqual(JSON.parse(store.get("loss_entries_v2_meta")), { chunkSize: 100, chunkCount: 4, order: [3, 0, 1, 2], totalCount: 251 });
  const all = await api.readLossEntriesFull();
  assert.equal(all.length, 251);
  assert.deepEqual(all.slice(0, 2).map((e) => e.id), ["new1", "e250"]);
  assert.equal(all.at(-1).id, "e1");
});

test("先頭のチャンクに空きがあればそこに足す。読むのは目次と先頭だけ（全部は読まない）", async () => {
  seedLinear(250, 100);
  await api.addLossEntry({ id: "new1" });
  calls = [];
  const { entry } = await api.addLossEntry({ id: "new2" });
  assert.equal(entry.lossName, "#L0252");
  assert.deepEqual(writes().sort(), ["loss_entries_v2_3", "loss_entries_v2_meta"]);
  // 読むのは目次（readManifest）と、目次＋先頭のチャンクを印（compareDigest）つきで 1 回の 2 回だけ
  const reads = calls.filter((c) => !/metafieldsSet/.test(c.query));
  assert.equal(reads.length, 2);
  assert.match(reads[1].query, /key: "loss_entries_v2_meta"\) \{ value compareDigest \}/);
  assert.match(reads[1].query, /key: "loss_entries_v2_3"\) \{ value compareDigest \}/);
  const first = await api.readLossEntriesFirstPage();
  // 先頭が 2 件だけなので 2 番目のチャンクもつなぐ（#226 見直し P2）
  assert.deepEqual(first.entries.slice(0, 3).map((e) => e.id), ["new2", "new1", "e250"]);
  assert.equal(first.loadedChunks, 2);
  assert.equal(first.hasMore, true);
  assert.equal(first.chunkCount, 4);
});

test("同じ ID がもうあれば書かない（20 秒で切れたあとの押し直し）", async () => {
  seedLinear(5, 100);
  const a = await api.addLossEntry({ id: "dup" });
  calls = [];
  const b = await api.addLossEntry({ id: "dup" });
  assert.equal(b.added, false);
  assert.equal(b.entry.lossName, a.entry.lossName);
  assert.deepEqual(writes(), []);
  assert.equal((await api.readLossEntriesFull()).length, 6);
});

test("一覧のページ・ID で読む・取り消しは目次の並びに従う。取り消しはそのチャンク 1 つだけ書く", async () => {
  seedLinear(200, 100);
  await api.addLossEntry({ id: "new1", status: "active" });
  assert.deepEqual((await api.readLossEntriesPage(0)).entries.map((e) => e.id), ["new1"]);
  assert.equal((await api.readLossEntriesPage(1)).entries[0].id, "e200");
  assert.equal((await api.readLossEntriesPage(2)).entries.at(-1).id, "e1");
  assert.equal((await api.readLossEntryById("e5")).id, "e5");
  calls = [];
  const u = await api.updateLossEntryById("e5", (e) => ({ ...e, status: "cancelled" }));
  assert.equal(u.status, "cancelled");
  assert.deepEqual(writes(), ["loss_entries_v2_1"]);
  assert.equal((await api.readLossEntryById("e5")).status, "cancelled");
  assert.equal(await api.updateLossEntryById("nope", (e) => e), null);
});

test("全部の書き直し（前からの writeLossEntries）のあとも読めて、件数を目次に残す", async () => {
  seedLinear(3, 100);
  await api.addLossEntry({ id: "x" });
  const all = await api.readLossEntriesFull();
  await api.writeLossEntries(all);
  const meta = JSON.parse(store.get("loss_entries_v2_meta"));
  assert.equal(meta.totalCount, 4);
  assert.equal(meta.order, undefined);
  assert.equal((await api.addLossEntry({ id: "y" })).entry.lossName, "#L0005");
});

test("目次の order が壊れていたら前の形（0, 1, 2…）として読む", () => {
  assert.equal(api.normalizeLossManifest({ chunkSize: 100, chunkCount: 2, order: [1, 1] }).order, undefined);
  assert.equal(api.normalizeLossManifest({ chunkSize: 100, chunkCount: 2, order: [1] }).order, undefined);
  assert.deepEqual(api.normalizeLossManifest({ chunkSize: 100, chunkCount: 2, order: [1, 0] }).order, [1, 0]);
  assert.equal(api.lossChunkKeyAt({ order: [2, 0, 1] }, 0), "loss_entries_v2_2");
  assert.equal(api.lossChunkKeyAt({}, 1), "loss_entries_v2_1");
});
