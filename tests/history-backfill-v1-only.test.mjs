// v1 にしか無い記録を v2 に 1 件だけ足す計画（T さんの決定 #79 8303274770）
import { test } from "node:test";
import assert from "node:assert/strict";
import { planBackfill, normalizeManifest, buildBackfillWrite, nextNameChange, sameNameOthers } from "../scripts/history/backfill-plan.mjs";

const P = "loss_entries_v2_";
const target = { id: "loss_old", status: "active", lossName: "#L0016" };

test("空の v2（チャンク 0）: 新しいチャンク 0 を作る", () => {
  const r = planBackfill({ manifest: { chunkSize: 100, chunkCount: 0 }, chunkPrefix: P, v1Entries: [target], v2Chunks: [], id: "loss_old" });
  assert.equal(r.status, "ok");
  assert.equal(r.chunkKey, "loss_entries_v2_0");
  assert.equal(r.isNewChunk, true);
  assert.deepEqual(r.nextManifest, { chunkSize: 100, chunkCount: 1, order: [0], totalCount: 1 });
});

test("もう v2 にある: 何もしない（2 回動かしても同じ）", () => {
  const r = planBackfill({
    manifest: { chunkSize: 2, chunkCount: 2, order: [1, 0] },
    chunkPrefix: P,
    v1Entries: [target],
    v2Chunks: [{ key: "loss_entries_v2_1", entries: [{ id: "n" }] }, { key: "loss_entries_v2_0", entries: [{ id: "x" }, { id: "loss_old" }] }],
    id: "loss_old",
  });
  assert.equal(r.status, "already");
});

test("いちばん新しいチャンクに空きがある: その先頭に足し、目次の件数を 1 増やす", () => {
  const r = planBackfill({
    manifest: '{"chunkSize":3,"chunkCount":2,"order":[1,0],"totalCount":4}',
    chunkPrefix: P,
    v1Entries: [{ id: "other" }, target],
    v2Chunks: [{ key: "loss_entries_v2_1", entries: [{ id: "n" }] }, { key: "loss_entries_v2_0", entries: [{ id: "a" }, { id: "b" }, { id: "c" }] }],
    id: "loss_old",
  });
  assert.equal(r.status, "ok");
  assert.equal(r.chunkKey, "loss_entries_v2_1");
  assert.deepEqual(r.chunkValue.map((e) => e.id), ["loss_old", "n"]);
  assert.deepEqual(r.nextManifest, { chunkSize: 3, chunkCount: 2, order: [1, 0], totalCount: 5 });
});

test("チャンクがいっぱい: 新しいキー（最大＋1）を目次の先頭に足す・件数が無い目次は数えて入れる", () => {
  const r = planBackfill({
    manifest: { chunkSize: 2, chunkCount: 2, order: [1, 0] },
    chunkPrefix: P,
    v1Entries: [target],
    v2Chunks: [{ key: "loss_entries_v2_1", entries: [{ id: "n" }, { id: "m" }] }, { key: "loss_entries_v2_0", entries: [{ id: "a" }, { id: "b" }] }],
    id: "loss_old",
  });
  assert.equal(r.chunkKey, "loss_entries_v2_2");
  assert.deepEqual(r.chunkValue, [target]);
  assert.deepEqual(r.nextManifest, { chunkSize: 2, chunkCount: 3, order: [2, 1, 0], totalCount: 5 });
});

test("ID が空・v1 に無い・目次とチャンクの数が合わない", () => {
  assert.equal(planBackfill({ manifest: null, chunkPrefix: P, v1Entries: [target], v2Chunks: [], id: " " }).status, "no-id");
  assert.equal(planBackfill({ manifest: null, chunkPrefix: P, v1Entries: [target], v2Chunks: [], id: "nope" }).status, "not-in-v1");
  assert.throws(() => planBackfill({ manifest: { chunkSize: 2, chunkCount: 2 }, chunkPrefix: P, v1Entries: [target], v2Chunks: [], id: "loss_old" }), /数が合いません/);
  assert.equal(normalizeManifest("{bad"), null);
});

// #236 見直し P2: 書く直前の読み直し
const okPlan = planBackfill({
  manifest: '{"chunkSize":3,"chunkCount":1,"totalCount":1}',
  chunkPrefix: P,
  v1Entries: [target],
  v2Chunks: [{ key: "loss_entries_v2_0", entries: [{ id: "n" }] }],
  id: "loss_old",
});
const metaV = '{"chunkSize":3,"chunkCount":1,"totalCount":1}';
const chunkV = '[{"id":"n"}]';
const args = (now, plan = okPlan, firstChunk = chunkV) => ({ plan, ownerId: "gid://o", namespace: "ns", metaKey: "loss_entries_v2_meta", first: { metaValue: metaV, chunkValue: firstChunk }, now });

test("書く直前: 変わっていなければ、チャンクと目次に印を付けて書く", () => {
  const r = buildBackfillWrite(args({ metaValue: metaV, metaDigest: "dm", chunkValue: chunkV, chunkDigest: "dc" }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.metafields.map((m) => [m.key, m.compareDigest]), [["loss_entries_v2_0", "dc"], ["loss_entries_v2_meta", "dm"]]);
  assert.deepEqual(JSON.parse(r.metafields[0].value).map((e) => e.id), ["loss_old", "n"]);
});

test("書く直前: 目次が変わった → 書かない", () => {
  const r = buildBackfillWrite(args({ metaValue: '{"chunkSize":3,"chunkCount":1,"totalCount":2}', metaDigest: "dm2", chunkValue: chunkV, chunkDigest: "dc" }));
  assert.equal(r.ok, false);
  assert.match(r.reason, /目次が読んだときから変わりました/);
});

test("書く直前: 入れる先のチャンクが変わった → 書かない", () => {
  const r = buildBackfillWrite(args({ metaValue: metaV, metaDigest: "dm", chunkValue: '[{"id":"n","status":"cancelled"}]', chunkDigest: "dc2" }));
  assert.equal(r.ok, false);
  assert.match(r.reason, /チャンクが読んだときから変わりました/);
});

test("書く直前: 新しいチャンクのキーにもう値がある → 書かない・無ければ印なしで書く", () => {
  const full = planBackfill({
    manifest: { chunkSize: 1, chunkCount: 1 },
    chunkPrefix: P,
    v1Entries: [target],
    v2Chunks: [{ key: "loss_entries_v2_0", entries: [{ id: "n" }] }],
    id: "loss_old",
  });
  assert.equal(full.isNewChunk, true);
  const taken = buildBackfillWrite(args({ metaValue: metaV, metaDigest: "dm", chunkValue: '[{"id":"pos"}]', chunkDigest: "dx" }, full, null));
  assert.equal(taken.ok, false);
  assert.match(taken.reason, /もう値があります/);
  const free = buildBackfillWrite(args({ metaValue: metaV, metaDigest: "dm", chunkValue: null, chunkDigest: null }, full, null));
  assert.equal(free.ok, true);
  assert.equal(free.metafields[0].compareDigest, undefined);
  assert.equal(free.metafields[1].compareDigest, "dm");
});

// #236 見直し P3
test("POS の次の番号が 1 つ進むことを出す（#L は totalCount＋1）", () => {
  const r = nextNameChange("loss", okPlan, [{ key: "loss_entries_v2_0", entries: [{ id: "n" }] }], metaV);
  assert.deepEqual(r, { totalBefore: 1, totalAfter: 2, nextNameBefore: "#L0002", nextNameAfter: "#L0003" });
  assert.equal(nextNameChange("order", okPlan, [], metaV).nextNameBefore, null);
});

test("v2 に同じ名前で ID がちがう記録があれば見つける", () => {
  const chunks = [{ key: "k0", entries: [{ id: "x", lossName: "#L0016" }, { id: "loss_old", lossName: "#L0016" }, { id: "y", lossName: "#L0017" }] }];
  assert.deepEqual(sameNameOthers("loss", target, chunks).map((e) => e.id), ["x"]);
  assert.deepEqual(sameNameOthers("loss", { id: "z" }, chunks), []);
});
