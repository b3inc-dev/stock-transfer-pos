// v1 にしか無い記録を v2 に 1 件だけ足す計画（T さんの決定 #79 8303274770）
import { test } from "node:test";
import assert from "node:assert/strict";
import { planBackfill, normalizeManifest } from "../scripts/history/backfill-plan.mjs";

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
