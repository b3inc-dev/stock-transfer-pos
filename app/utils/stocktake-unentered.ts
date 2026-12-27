/**
 * 棚卸で実数が入っていない行（未入力）の扱い（T さんの決定 #79 2026-12-26 18:13）。
 *
 * 確定の前に確認の窓を出し、次のどれかを選ぶ:
 * - keep（おすすめ・既定）: 未入力の行は在庫を変えずに確定する。記録にも 0 で残さない
 *   （記録は「実数 = 在庫・差分 0・unentered: true」。取り消しても在庫は動かない）
 * - zero: 未入力を 0 として確定する（本当に 0 個のとき）
 * - 戻って入力する（送らない）
 *
 * 画面は未入力の行を actualQuantity: null で送る。前の画面（null を送らない）からの送信は今までどおり。
 * null が来て mode が無いときは、安全な keep として扱う（在庫を 0 にしない）。
 *
 * ※ サーバー（app.inventory-count.tsx の action）と画面の両方から使う。React も Prisma も import しない。
 */

export type UnenteredMode = "keep" | "zero";

export const UNENTERED_MODE_FIELD = "unenteredMode";

export type StocktakeItemInput = {
  inventoryItemId: string;
  currentQuantity?: number | string | null;
  actualQuantity?: number | string | null;
  variantId?: string;
  sku?: string;
  title?: string;
  [key: string]: unknown;
};

export type StocktakeItemNormalized = {
  inventoryItemId: string;
  currentQuantity: number;
  actualQuantity: number;
  variantId?: string;
  sku?: string;
  title?: string;
  /** 未入力のまま「在庫を変えずに確定」した行（在庫は書かない） */
  unentered?: true;
};

/** 実数が入っていない（null・undefined・空文字・数でない） */
export function isUnenteredQuantity(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "string" && v.trim() === "") return true;
  return !Number.isFinite(Number(v));
}

/** 送られてきた mode を読む。知らない値・無いときは keep（在庫を 0 にしない側） */
export function readUnenteredMode(raw: unknown): UnenteredMode {
  return raw === "zero" ? "zero" : "keep";
}

/** 未入力の行の数と、窓に見せる数件 */
export function summarizeUnentered<T extends { actualQuantity?: unknown }>(
  items: T[],
  previewLimit = 5
): { count: number; preview: T[] } {
  const unentered = items.filter((it) => isUnenteredQuantity(it?.actualQuantity));
  return { count: unentered.length, preview: unentered.slice(0, previewLimit) };
}

/**
 * サーバー：確定する行を mode で決める。
 * - 入っている行: そのまま（数にする）
 * - 未入力 × keep: 実数 = 在庫・unentered（在庫に書かない）
 * - 未入力 × zero: 実数 0
 */
export function normalizeStocktakeItems(items: StocktakeItemInput[], mode: UnenteredMode): StocktakeItemNormalized[] {
  return (items ?? []).map((it) => {
    const currentQuantity = Number(it?.currentQuantity ?? 0) || 0;
    const out = { ...it, inventoryItemId: it.inventoryItemId, currentQuantity } as StocktakeItemNormalized;
    // 画面から送られた unentered はそのまま信じない（ここで決め直す）
    delete out.unentered;
    if (!isUnenteredQuantity(it?.actualQuantity)) return { ...out, actualQuantity: Number(it.actualQuantity) };
    if (mode === "zero") return { ...out, actualQuantity: 0 };
    return { ...out, actualQuantity: currentQuantity, unentered: true };
  });
}

/** 在庫を書く行（未入力のまま残した行・差の無い行は書かない） */
export function itemsToWriteInventory<T extends { currentQuantity: number; actualQuantity: number; unentered?: true }>(items: T[]): T[] {
  return items.filter((i) => !i.unentered && Number(i.actualQuantity) !== Number(i.currentQuantity));
}

/**
 * サーバー：記録に保存済みの行（「保存」で未入力を null のまま残した行）を mode で決める。
 * 数の入っている行・前に「在庫を変えずに確定」した行（unentered）はそのまま。null の行だけ決める。
 */
export function resolveStoredUnentered<T extends { currentQuantity?: unknown; actualQuantity?: unknown }>(
  items: T[],
  mode: UnenteredMode
): Array<T & { currentQuantity: number; actualQuantity: number; delta: number; unentered?: true }> {
  return (items ?? []).map((it) => {
    const current = Number(it?.currentQuantity ?? 0) || 0;
    if (!isUnenteredQuantity(it?.actualQuantity)) {
      const actual = Number(it.actualQuantity);
      return { ...it, currentQuantity: current, actualQuantity: actual, delta: actual - current };
    }
    if (mode === "zero") return { ...it, currentQuantity: current, actualQuantity: 0, delta: -current };
    return { ...it, currentQuantity: current, actualQuantity: current, delta: 0, unentered: true as const };
  });
}
