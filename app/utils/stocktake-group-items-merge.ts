/**
 * 棚卸の記録を書く直前に、確定したグループ（groupItems）を前の記録とどう混ぜるか。
 * app.inventory-count.tsx の mergeExistingNonBlank から使う（あちらは import が多く試験で読めないので分けた）。
 *
 * いつも「前の groupItems ＋ 送った groupItems」を混ぜる。一覧から来た軽い記録、1 グループだけ送ったとき、
 * 読み取りで一時的にチャンクが欠けたとき（書く直前に読み直した記録で補う）に、確定済みのグループを消さないため。
 *
 * ただし「取り消し」は混ぜると消したグループが戻った（在庫は取り消し前の数に戻ったのに、記録は確定のまま）。
 * そこで取り消しの保存だけ「消すグループの ID」を渡し、混ぜたあとでその ID だけ消す（#219・見直し P2）。
 * 記録を丸ごと置きかえないので、読み取りの欠けや、同じころの POS の確定（別のグループ）も消さない。
 */
type GroupItems = Record<string, unknown>;

const hasGroups = (value: unknown): value is GroupItems =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) && Object.keys(value as GroupItems).length > 0;

/** ID を比べる形（"gid://…/123" と "123" を同じに見る） */
export function idKey(id: unknown): string {
  const s = String(id ?? "").trim();
  return s.split("/").pop() || s;
}

export function mergeGroupItemsForWrite(sent: unknown, previous: unknown, removedGroupIds: readonly string[] = []): unknown {
  let merged: unknown = sent;
  if (!hasGroups(sent) && hasGroups(previous)) merged = previous;
  else if (hasGroups(sent) && hasGroups(previous)) merged = { ...previous, ...sent };
  if (removedGroupIds.length === 0 || !merged || typeof merged !== "object" || Array.isArray(merged)) return merged;
  const removed = new Set(removedGroupIds.map(idKey));
  return Object.fromEntries(Object.entries(merged as GroupItems).filter(([key]) => !removed.has(idKey(key))));
}
