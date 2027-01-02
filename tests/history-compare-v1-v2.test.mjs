// #232 見直し P1: 前の管理画面は POS が v2 に移ったあとも v1 に書いていた。v1 にしか無い記録・v1 の方が新しい記録を探す（読むだけ）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareHistories, chunkKeysFromManifest, latestTime } from "../scripts/history/compare-plan.mjs";

test("v1 にしか無い記録と、v1 の方が新しい記録を分ける", () => {
  const v2 = [
    { id: "a", status: "pending", createdAt: "2026-03-01T00:00:00Z" },
    { id: "b", status: "pending", createdAt: "2026-03-02T00:00:00Z" },
    { id: "c", status: "cancelled", createdAt: "2026-03-03T00:00:00Z", cancelledAt: "2026-04-01T00:00:00Z" },
  ];
  const v1 = [
    { id: "a", status: "pending", createdAt: "2026-03-01T00:00:00Z" },
    { id: "b", status: "shipped", createdAt: "2026-03-02T00:00:00Z", approvedAt: "2026-03-05T00:00:00Z" },
    { id: "c", status: "pending", createdAt: "2026-03-03T00:00:00Z" },
    { id: "p", status: "pending", createdAt: "2026-03-10T00:00:00Z" },
    { id: "p", status: "pending", createdAt: "2026-03-10T00:00:00Z" },
  ];
  const r = compareHistories(v1, v2);
  assert.deepEqual(r.v1Only.map((e) => e.id), ["p"]);
  assert.deepEqual(r.differing.map((d) => [d.id, d.v1Newer]), [["b", true], ["c", false]]);
  assert.deepEqual(r.differing[0].changedKeys, ["approvedAt", "status"]);
});

test("目次から新しい順のキー（order があればその順）", () => {
  assert.deepEqual(chunkKeysFromManifest('{"chunkSize":100,"chunkCount":2}', "x_"), ["x_0", "x_1"]);
  assert.deepEqual(chunkKeysFromManifest('{"chunkSize":100,"chunkCount":2,"order":[1,0]}', "x_"), ["x_1", "x_0"]);
  assert.equal(chunkKeysFromManifest(null, "x_"), null);
  assert.equal(chunkKeysFromManifest("{bad", "x_"), null);
});

test("いちばん新しい時刻", () => {
  assert.equal(latestTime({}), 0);
  assert.equal(latestTime({ createdAt: "2026-01-01T00:00:00Z", receivedAt: "2026-02-01T00:00:00Z" }), Date.parse("2026-02-01T00:00:00Z"));
});
