// 12/31 ロスの確定が 20 秒で切れて履歴に載らなかった分を DB から足す道具（scripts/loss/）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMissingEntries, planAppend, normalizeManifest, chunkKeyAt } from "../scripts/loss/loss-history-plan.mjs";

const row = (sourceId, inventoryItemId, delta, timestamp, extra = {}) => ({
  sourceId, inventoryItemId, delta, timestamp, variantId: null, sku: `SKU-${inventoryItemId}`,
  locationId: "gid://shopify/Location/1", locationName: "北千住店", date: "2026-12-31", ...extra,
});

test("履歴に無いロスだけを古い順に作る。取り消し（+）と履歴にある ID は作らない", () => {
  const rows = [
    row("loss_b", "i2", -3, "2026-12-31T06:34:22Z"),
    row("loss_a", "i1", -10, "2026-12-31T05:38:55Z"),
    row("loss_a", "i3", -1, "2026-12-31T05:38:56Z"),
    row("loss_have", "i1", -1, "2026-12-31T05:20:11Z"),
    row("loss_old", "i1", 1, "2026-12-31T05:08:58Z"),
  ];
  const titles = new Map([["i1", { productTitle: "シャツ", variantTitle: "白 / M", imageUrl: "u", barcode: "b" }]]);
  const out = buildMissingEntries(rows, ["loss_have"], titles);
  assert.deepEqual(out.map((e) => e.id), ["loss_a", "loss_b"]);
  assert.equal(out[0].items.length, 2);
  assert.deepEqual(out[0].items.map((it) => it.quantity), [10, 1]);
  assert.equal(out[0].items[0].title, "シャツ / 白 / M");
  assert.equal(out[0].items[1].title, "SKU-i3");
  assert.equal(out[0].status, "active");
  assert.equal(out[0].createdAt, "2026-12-31T05:38:55.000Z");
  assert.equal(out[0].backfilledFrom, "InventoryChangeLog");
});

test("足し方はタイルの addLossEntry と同じ：空きがあれば先頭へ、いっぱいなら新しいキーを目次の先頭に", () => {
  const m = normalizeManifest({ chunkSize: 2, chunkCount: 2, order: [1, 0], totalCount: 3 });
  const p1 = planAppend(m, [{ id: "x" }], { id: "n1" }, 3);
  assert.equal(p1.chunkKey, "loss_entries_v2_1");
  assert.deepEqual(p1.chunkValue.map((e) => e.id), ["n1", "x"]);
  assert.equal(p1.saved.lossName, "#L0004");
  assert.deepEqual(p1.manifest, { chunkSize: 2, chunkCount: 2, order: [1, 0], totalCount: 4 });
  const p2 = planAppend(normalizeManifest(p1.manifest), p1.chunkValue, { id: "n2" }, 4);
  assert.equal(p2.chunkKey, "loss_entries_v2_2");
  assert.deepEqual(p2.manifest, { chunkSize: 2, chunkCount: 3, order: [2, 1, 0], totalCount: 5 });
  assert.equal(chunkKeyAt({}, 3), "loss_entries_v2_3");
});

test("道具は既定で読むだけ。書くのは --apply のときだけ", () => {
  const src = readFileSync(new URL("../scripts/loss/backfill-missing-history.mjs", import.meta.url), "utf8");
  const applyAt = src.indexOf("} else {\n    for (const entry of missing)");
  assert.ok(applyAt > 0);
  const firstMutation = src.indexOf("mutation ");
  assert.ok(firstMutation > applyAt, "mutation が --apply の外にある");
  assert.equal((src.match(/mutation /g) ?? []).length, 1);
  assert.doesNotMatch(src, /prisma\.\w+\.(create|update|upsert|delete)/);
  assert.match(src, /const apply = args\.includes\("--apply"\)/);
});
