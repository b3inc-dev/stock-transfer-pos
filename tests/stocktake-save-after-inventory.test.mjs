/**
 * 管理画面の棚卸の確定・取り消しで、在庫を書いたのに棚卸が下書き（途中）のまま残らないこと（2026-12-26 開発ストア #C0009）。
 * - 在庫を書く前に版を比べ、合わなければ在庫に触らない
 * - 在庫を書いたあとで版がぶつかったら、最新の記録を読み直してこの棚卸の分だけ載せ直して保存し直す
 * Run: node --experimental-strip-types --test tests/stocktake-save-after-inventory.test.mjs
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  COUNT_VERSION_CONFLICT_MESSAGE,
  isCountVersionConflict,
  precheckCountsVersion,
  saveCountAfterInventoryWrite,
} = await import("../app/utils/stocktake-save-after-inventory.ts");

/** metafield のふり: 版つきで保存する（writeInventoryCountsChunked と同じ比べ方） */
function fakeStore(initialCounts, initialVersion = 5) {
  const store = { counts: structuredClone(initialCounts), version: initialVersion, writes: [] };
  store.write = async (counts, expectedVersion) => {
    store.writes.push({ expectedVersion });
    if (expectedVersion != null && expectedVersion !== store.version) {
      return { userErrors: [{ message: COUNT_VERSION_CONFLICT_MESSAGE }] };
    }
    store.counts = structuredClone(counts);
    store.version += 1;
    return { userErrors: [] };
  };
  store.reread = async () => ({ version: store.version, counts: structuredClone(store.counts) });
  return store;
}

const markDone = (c) => ({ ...c, status: "completed", groupItems: { ...(c.groupItems ?? {}), g1: [{ actualQuantity: 0 }] } });

describe("isCountVersionConflict", () => {
  it("版のぶつかりの文だけ true", () => {
    assert.equal(isCountVersionConflict([{ message: COUNT_VERSION_CONFLICT_MESSAGE }]), true);
    assert.equal(isCountVersionConflict([{ message: "保存に失敗しました" }]), false);
    assert.equal(isCountVersionConflict([]), false);
    assert.equal(isCountVersionConflict(undefined), false);
  });
});

describe("precheckCountsVersion（在庫を書く前）", () => {
  it("版が合えば進む", async () => {
    assert.deepEqual(await precheckCountsVersion(5, async () => 5), { ok: true });
  });
  it("版が合わなければ止める（在庫に触らない）", async () => {
    const r = await precheckCountsVersion(5, async () => 6);
    assert.equal(r.ok, false);
    assert.equal(r.error, COUNT_VERSION_CONFLICT_MESSAGE);
  });
  it("画面から版が来ていないときは今までどおり確かめない", async () => {
    let read = 0;
    assert.deepEqual(await precheckCountsVersion(undefined, async () => { read++; return 9; }), { ok: true });
    assert.equal(read, 0);
  });
});

describe("saveCountAfterInventoryWrite（在庫を書いたあと）", () => {
  it("版が合えば 1 回で保存する", async () => {
    const s = fakeStore([{ id: "count_1", status: "in_progress" }]);
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: s.counts, expectedVersion: 5, apply: markDone, write: s.write, reread: s.reread });
    assert.deepEqual(r.userErrors, []);
    assert.equal(r.rebased, 0);
    assert.equal(s.counts[0].status, "completed");
  });

  it("在庫を書いたあとに版がぶつかっても、読み直して保存し直す（下書きのまま残さない）", async () => {
    const s = fakeStore([{ id: "count_1", status: "in_progress" }, { id: "count_2", status: "in_progress" }]);
    const stale = structuredClone(s.counts);
    // 画面を開いたあとに POS が別の棚卸（count_2）を保存した → 版が 6 になった
    s.counts[1] = { ...s.counts[1], status: "completed", fromPos: true };
    s.version = 6;
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: stale, expectedVersion: 5, apply: markDone, write: s.write, reread: s.reread });
    assert.deepEqual(r.userErrors, []);
    assert.equal(r.rebased, 1);
    assert.equal(s.counts[0].status, "completed", "確定した棚卸は完了になる");
    assert.equal(s.counts[1].fromPos, true, "POS が保存した別の棚卸は消さない（古い画面の記録で上書きしない）");
    assert.deepEqual(s.writes.map((w) => w.expectedVersion), [5, 6]);
  });

  it("読み直した最新の棚卸に apply をかけ直す（同じ棚卸の新しい中身を残す）", async () => {
    const s = fakeStore([{ id: "count_1", status: "in_progress", groupItems: {} }]);
    const stale = structuredClone(s.counts);
    s.counts[0] = { ...s.counts[0], groupItems: { g2: [{ actualQuantity: 3 }] } };
    s.version = 6;
    await saveCountAfterInventoryWrite({ countId: "count_1", counts: stale, expectedVersion: 5, apply: markDone, write: s.write, reread: s.reread });
    assert.ok(s.counts[0].groupItems.g1, "今回のグループが載る");
    assert.ok(s.counts[0].groupItems.g2, "あとから保存されたグループも残る");
  });

  it("ID は gid でも数字だけでも同じ棚卸とみなす", async () => {
    const s = fakeStore([{ id: "gid://x/Count/count_1", status: "in_progress" }]);
    s.version = 6;
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: [], expectedVersion: 5, apply: markDone, write: s.write, reread: s.reread });
    assert.deepEqual(r.userErrors, []);
    assert.equal(s.counts[0].status, "completed");
  });

  it("読み直した記録にその棚卸が無ければ勝手に足さずに止め、在庫は反映済みと伝える", async () => {
    const s = fakeStore([{ id: "count_9" }]);
    s.version = 6;
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: [{ id: "count_1" }], expectedVersion: 5, apply: markDone, write: s.write, reread: s.reread });
    assert.equal(r.userErrors.length, 1);
    assert.match(r.userErrors[0].message, /在庫は反映しました/);
    assert.equal(s.counts.length, 1);
  });

  it("ぶつかり続けたら回数で止め、在庫は反映済みと伝える", async () => {
    const s = fakeStore([{ id: "count_1" }]);
    const alwaysConflict = async () => ({ userErrors: [{ message: COUNT_VERSION_CONFLICT_MESSAGE }] });
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: s.counts, expectedVersion: 5, apply: markDone, write: alwaysConflict, reread: s.reread, maxRebase: 2 });
    assert.equal(r.rebased, 2);
    assert.match(r.userErrors[0].message, /在庫は反映しました/);
  });

  it("読み直しに失敗したら止め、在庫は反映済みと伝える", async () => {
    const s = fakeStore([{ id: "count_1" }]);
    s.version = 6;
    const r = await saveCountAfterInventoryWrite({ countId: "count_1", counts: s.counts, expectedVersion: 5, apply: markDone, write: s.write, reread: async () => { throw new Error("timeout"); } });
    assert.match(r.userErrors[0].message, /在庫は反映しました.*timeout/);
  });

  it("版のぶつかり以外の失敗はそのまま返す（読み直さない）", async () => {
    let rereads = 0;
    const r = await saveCountAfterInventoryWrite({
      countId: "count_1", counts: [{ id: "count_1" }], expectedVersion: 5, apply: markDone,
      write: async () => ({ userErrors: [{ message: "保存に失敗しました（x）" }] }),
      reread: async () => { rereads++; return { version: 1, counts: [] }; },
    });
    assert.equal(rereads, 0);
    assert.equal(r.userErrors[0].message, "保存に失敗しました（x）");
  });
});

describe("app.inventory-count.tsx: 在庫を書く 4 つの操作の順番", () => {
  const src = readFileSync(new URL("../app/routes/app.inventory-count.tsx", import.meta.url), "utf8");
  for (const action of ["confirm_stocktake_group", "reset_stocktake_group", "confirm_stocktake_all", "reset_stocktake_all"]) {
    it(`${action}: 版を比べてから在庫を書き、記録は saveCountAfterInventory で保存する`, () => {
      const start = src.indexOf(`if (actionTypeNorm === "${action}") {`);
      assert.ok(start > 0);
      const end = src.indexOf("if (actionTypeNorm ===", start + 10);
      const block = src.slice(start, end);
      const pre = block.indexOf("precheckVersionBeforeInventory()");
      const inv = block.indexOf("adjustInventoryQuantitiesServer(");
      const save = block.indexOf("saveCountAfterInventory(countId");
      assert.ok(pre > 0, "版の確かめがある");
      assert.ok(inv > 0, "在庫の書き込みがある");
      assert.ok(pre < inv, "版の確かめが在庫の書き込みより前");
      assert.ok(save > inv, "記録の保存は在庫のあと");
      assert.ok(!/writeInventoryCountsChunked\(admin, updatedCounts/.test(block), "古い画面の版でそのまま保存する書き方が残っていない");
    });
  }
});
