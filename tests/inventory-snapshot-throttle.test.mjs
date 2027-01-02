// 1/2 0:00 の日次の写しが「Throttled」（GraphQL の errors・HTTP は 200）で止まり、1/1 の写しが欠けた。
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAllInventoryItems, isThrottledGraphqlResponse, throttleWaitMs, SNAPSHOT_THROTTLE_RETRIES } from "../app/utils/inventory-snapshot.ts";

const throttled = {
  errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
  extensions: { cost: { requestedQueryCost: 1002, throttleStatus: { currentlyAvailable: 2, restoreRate: 100 } } },
};
const page = (ids, next) => ({ data: { inventoryItems: { edges: ids.map((id) => ({ node: { id } })), pageInfo: { hasNextPage: !!next, endCursor: next ?? null } } } });

function fakeAdmin(answers) {
  const calls = [];
  return {
    calls,
    request: async (opts) => {
      calls.push(opts.variables);
      const a = answers.shift();
      return { json: async () => a };
    },
  };
}

test("THROTTLED は待って同じページを送り直し、残りのページも読む", async () => {
  const admin = fakeAdmin([page(["a"], "c1"), throttled, throttled, page(["b"], null)]);
  const waits = [];
  const items = await fetchAllInventoryItems(admin, 250, async (ms) => waits.push(ms));
  assert.deepEqual(items.map((i) => i.id), ["a", "b"]);
  assert.deepEqual(admin.calls.map((v) => v.after), [null, "c1", "c1", "c1"]);
  assert.deepEqual(waits, [10_500, 10_500]); // (1002 − 2) / 100 秒 ＋ 0.5 秒
});

test("送り直しても THROTTLED のままなら、前と同じく投げる", async () => {
  const admin = fakeAdmin(Array.from({ length: SNAPSHOT_THROTTLE_RETRIES + 1 }, () => throttled));
  await assert.rejects(fetchAllInventoryItems(admin, 250, async () => {}), /Throttled/);
  assert.equal(admin.calls.length, SNAPSHOT_THROTTLE_RETRIES + 1);
});

test("ほかのエラーは送り直さずに投げる", async () => {
  const admin = fakeAdmin([{ errors: [{ message: "Access denied" }] }]);
  await assert.rejects(fetchAllInventoryItems(admin, 250, async () => { throw new Error("待たない"); }), /Access denied/);
});

test("待つ時間: cost が無ければ 2・4・8 秒…（最大 30 秒）。THROTTLED の見分け", () => {
  assert.equal(throttleWaitMs({}, 1), 2_000);
  assert.equal(throttleWaitMs({}, 3), 8_000);
  assert.equal(throttleWaitMs({}, 9), 30_000);
  assert.equal(isThrottledGraphqlResponse(throttled), true);
  assert.equal(isThrottledGraphqlResponse({ errors: [{ message: "Throttled" }] }), true);
  assert.equal(isThrottledGraphqlResponse({ errors: [{ message: "x" }] }), false);
  assert.equal(isThrottledGraphqlResponse(page([], null)), false);
});

// #233 の見直し P2: 最後の保存は userErrors しか見ていなかった（errors で保存されていないのに「Auto-saved」と残りえた）
import { saveSnapshotsForDate } from "../app/utils/inventory-snapshot.ts";
const saved = { data: { metafieldsSet: { metafields: [{ id: "m" }], userErrors: [] } } };
const snap = (date) => ({ date, locationId: "L1", locationName: "店", totalQuantity: 1, totalRetailValue: 1, totalCompareAtPriceValue: 1, totalCostValue: 1 });

test("保存: THROTTLED は待って送り直し、その日付だけを入れかえて保存する", async () => {
  const admin = fakeAdmin([throttled, saved]);
  const waits = [];
  const r = await saveSnapshotsForDate(admin, "gid://shopify/Shop/1", { version: 1, snapshots: [snap("2027-01-01"), snap("2027-01-02")] }, [snap("2027-01-02")], "2027-01-02", async (ms) => waits.push(ms));
  assert.deepEqual(r.userErrors, []);
  assert.equal(admin.calls.length, 2);
  assert.deepEqual(waits, [10_500]);
  const value = JSON.parse(admin.calls[1].metafields[0].value);
  assert.deepEqual(value.snapshots.map((s) => s.date), ["2027-01-01", "2027-01-02"]);
});

test("保存: 送り直しても THROTTLED・ほかの errors は投げる（「保存した」と残さない）", async () => {
  const stuck = fakeAdmin(Array.from({ length: SNAPSHOT_THROTTLE_RETRIES + 1 }, () => throttled));
  await assert.rejects(saveSnapshotsForDate(stuck, "s", { version: 1, snapshots: [] }, [], "2027-01-02", async () => {}), /Throttled/);
  assert.equal(stuck.calls.length, SNAPSHOT_THROTTLE_RETRIES + 1);
  const denied = fakeAdmin([{ errors: [{ message: "Internal error" }] }]);
  await assert.rejects(saveSnapshotsForDate(denied, "s", { version: 1, snapshots: [] }, [], "2027-01-02", async () => { throw new Error("待たない"); }), /Internal error/);
});

test("保存: userErrors は前と同じく返す", async () => {
  const admin = fakeAdmin([{ data: { metafieldsSet: { userErrors: [{ message: "too big" }] } } }]);
  const r = await saveSnapshotsForDate(admin, "s", { version: 1, snapshots: [] }, [], "2027-01-02", async () => {});
  assert.deepEqual(r.userErrors.map((e) => e.message), ["too big"]);
});
