// 棚卸の「保存」した記録を、確定した記録（groupItems）と分けて持つ（#203 見直し P1-b・2026-12-28）。
// - 前は「保存」も確定と同じ groupItems に書いていたので、管理画面も POS も保存しただけのグループを「完了」と数え、
//   確定ボタンが消える・リセットが古い在庫数で上書きする・別の確定やキャンセルで在庫に書かないまま完了する、が起きた。
// - 今は、まだ確定していないグループの「保存」は savedGroupItems に書く。groupItems は確定した記録だけ。
//   完了の数え方・取り消し・リセットは groupItems だけを見るので、保存しただけのグループは未完了のまま・在庫も書かない。
// - そのグループの確定（このグループを確定・一括確定）で、保存した数を使って在庫に書き、savedGroupItems から消す。
// - T さんの決定（#79 2026-12-27 22:58）: 一括確定では確定済みのグループを書き直さない。
// 試験（node --experimental-strip-types）からそのまま読めるよう、ほかのファイルを import しない。
// 未入力の扱い（stocktake-unentered.ts の resolveStoredUnentered）は呼ぶ側から渡す

/** POS と同じ正規化（GID の末尾） */
function normalizeIdForMatch(id: string | number | undefined | null): string {
  const s = String(id ?? "").trim();
  return s.split("/").pop() || s;
}

export type GroupItemsMap = Record<string, unknown[]>;

function findKey(map: GroupItemsMap, groupId: string): string | undefined {
  if (Object.prototype.hasOwnProperty.call(map, groupId)) return groupId;
  const n = normalizeIdForMatch(groupId);
  return Object.keys(map).find((k) => normalizeIdForMatch(k) === n);
}

export function itemsOf(map: GroupItemsMap | undefined | null, groupId: string): unknown[] {
  if (!map || typeof map !== "object") return [];
  const key = findKey(map, String(groupId));
  const v = key != null ? map[key] : undefined;
  return Array.isArray(v) ? v : [];
}

/** 棚卸の保存した記録（無ければ空） */
export function savedMapOf(count: { savedGroupItems?: unknown } | null | undefined): GroupItemsMap {
  const m = count?.savedGroupItems;
  return m && typeof m === "object" && !Array.isArray(m) ? { ...(m as GroupItemsMap) } : {};
}

/** グループの保存した記録を置きかえる（キーは前と同じ形を使う） */
export function setGroup(map: GroupItemsMap, groupId: string, items: unknown[]): GroupItemsMap {
  const next = { ...map };
  next[findKey(next, groupId) ?? groupId] = items;
  return next;
}

/**
 * 「保存」で送られた行だけを、前に保存した記録に重ねる（#207 見直し P3・とりまとめ側の判断＝黙って消さない）。
 * - 送られた行は送られた値に置きかえる（null は「空にした」= 未入力）。
 * - 送られなかった行（今の商品リストに無い行など）は前の記録のまま残す。
 * - 重ねた結果に数の入った行が 1 つも無ければ、空の配列を返す（呼ぶ側がそのグループの保存した記録を消す）。
 */
export function mergeSavedRows<T extends { inventoryItemId?: unknown; actualQuantity?: unknown }>(previous: unknown[], sent: T[]): Array<T | SavedItem> {
  const sentIds = new Set(sent.map((r) => String(r?.inventoryItemId ?? "").trim()));
  const kept = (previous as SavedItem[]).filter((r) => r && !sentIds.has(String(r.inventoryItemId ?? "").trim()));
  const merged: Array<T | SavedItem> = [...kept, ...sent];
  const hasNumber = merged.some((r) => {
    const v = (r as { actualQuantity?: unknown })?.actualQuantity;
    return v != null && v !== "" && Number.isFinite(Number(v));
  });
  return hasNumber ? merged : [];
}

/** グループの保存した記録を消す（確定・リセットのあと） */
export function removeGroups(map: GroupItemsMap, groupIds: string[]): GroupItemsMap {
  const next = { ...map };
  for (const gid of groupIds) {
    const key = findKey(next, String(gid));
    if (key != null) delete next[key];
  }
  return next;
}

/** 確定した記録があるグループか（完了と数えるのはこれだけ） */
export function isConfirmedGroup(groupItems: GroupItemsMap | undefined | null, groupId: string): boolean {
  return itemsOf(groupItems, groupId).length > 0;
}

type SavedItem = { inventoryItemId?: unknown; actualQuantity?: unknown; currentQuantity?: unknown };

/** 保存した数をグループごとに引く（キーの形の違いも見る） */
export function savedQuantity(saved: GroupItemsMap, groupId: string, inventoryItemId: string): number | null {
  const id = String(inventoryItemId ?? "").trim();
  const hit = (itemsOf(saved, groupId) as SavedItem[]).find((it) => String(it?.inventoryItemId ?? "").trim() === id);
  const v = hit?.actualQuantity;
  return v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
}

/**
 * 保存した数がある行を、入力欄で空にしたか（#203 見直し 5 回目 P3）。
 * 打ってから消しただけの行（保存した数が無い行）は数えない。true のときだけ、全部が未入力でも「保存」で送り、
 * サーバーがそのグループの保存した記録を消す。
 */
export function clearedSavedRow(saved: GroupItemsMap, groupId: string, edited: Record<string, number | null> | undefined): boolean {
  if (!edited) return false;
  return Object.entries(edited).some(([itemId, v]) => v == null && savedQuantity(saved, groupId, itemId) != null);
}

/**
 * 一括確定で在庫に書くグループと明細を決める。
 * - 確定済みのグループ（groupItems にある）は書き直さない（T さんの決定）。
 * - キャンセルしたグループは書かない。
 * - 画面から送られた明細があればそれ、無ければ保存した記録（未入力は選んだ扱いで決める）。
 */
export function planConfirmAll<P, S>(input: {
  allIds: string[];
  groupItems: GroupItemsMap;
  saved: GroupItemsMap;
  cancelledIds: string[];
  payload: Record<string, P[]>;
  /** 保存した記録の未入力を、窓で選んだ扱いで決める（stocktake-unentered.ts の resolveStoredUnentered） */
  resolveSaved: (items: Array<{ currentQuantity?: unknown; actualQuantity?: unknown }>) => S[];
}): Array<{ groupId: string; items: Array<P | S>; from: "payload" | "saved" }> {
  const cancelled = new Set((input.cancelledIds ?? []).map((id) => normalizeIdForMatch(id)));
  const payloadMap = input.payload ?? {};
  const out: Array<{ groupId: string; items: Array<P | S>; from: "payload" | "saved" }> = [];
  for (const groupId of input.allIds ?? []) {
    if (isConfirmedGroup(input.groupItems, groupId)) continue;
    if (cancelled.has(normalizeIdForMatch(groupId))) continue;
    const fromPayload = itemsOf(payloadMap as unknown as GroupItemsMap, groupId) as P[];
    if (fromPayload.length > 0) {
      out.push({ groupId, items: fromPayload, from: "payload" });
      continue;
    }
    const fromSaved = itemsOf(input.saved, groupId) as SavedItem[];
    if (fromSaved.length > 0) out.push({ groupId, items: input.resolveSaved(fromSaved), from: "saved" });
  }
  return out;
}
