/**
 * 棚卸の記録を書く直前に、確定したグループ（groupItems）を前の記録とどう混ぜるか。
 * app.inventory-count.tsx の mergeExistingNonBlank から使う（あちらは import が多く試験で読めないので分けた）。
 *
 * 前の作り: いつも「前の groupItems ＋ 送った groupItems」を混ぜていた。一覧から来た軽い記録や、
 * 1 グループだけ送ったときに他のグループを消さないため。
 * ところが「取り消し」は、最新の記録を読んでからそのグループを消して送るので、混ぜると消したグループが戻った
 * （在庫は取り消し前の数に戻ったのに、記録は確定のまま。全部の取り消しも同じ）。
 *
 * この作り: 最新の記録を読み直してこの棚卸だけ書き換えた記録（saveCountAfterInventoryWrite の確定・取り消し）は
 * 「そのまま正しい」として、送った groupItems をそのまま使う（空の {} でも）。ほかは前のとおり混ぜる。
 */
type GroupItems = Record<string, unknown>;

const hasGroups = (value: unknown): value is GroupItems =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) && Object.keys(value as GroupItems).length > 0;

export function mergeGroupItemsForWrite(sent: unknown, previous: unknown, authoritative: boolean): unknown {
  if (authoritative && sent && typeof sent === "object" && !Array.isArray(sent)) return sent;
  if (!hasGroups(sent) && hasGroups(previous)) return previous;
  if (hasGroups(sent) && hasGroups(previous)) return { ...previous, ...sent };
  return sent;
}

/** 棚卸の ID を比べる形（"gid://…/123" と "123" を同じに見る） */
export function countIdKey(id: unknown): string {
  const s = String(id ?? "").trim();
  return s.split("/").pop() || s;
}
