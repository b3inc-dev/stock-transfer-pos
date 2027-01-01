/**
 * 管理画面の棚卸の確定・取り消し（app.inventory-count.tsx）で、在庫を書いた「あと」に棚卸の記録を保存する。
 *
 * 前の作り: 在庫を書く → 記録を「画面を開いたときの版」で保存 → 版が合わないと保存だけ止まる。
 * そのため、在庫は実数に書かれたのに棚卸は下書き（途中）のまま残った（2026-12-26 開発ストア #C0009）。
 *
 * この作り:
 * 1. 在庫を書く前に版を比べる（precheckCountsVersion）。合わなければ在庫に触らずに止める。
 * 2. 在庫を書いたあとで版が合わなかったとき（比べてから書くまでの間に POS などが保存した）は、
 *    最新の記録を読み直し、この棚卸の分だけ載せ直して最新の版で保存し直す（saveCountAfterInventoryWrite）。
 *    在庫はもう書いたので、ここで止めると「在庫だけ動いて下書きのまま」になるため。
 *
 * ※ app.inventory-count を import しない（テストのため）。
 */

export const COUNT_VERSION_CONFLICT_MESSAGE =
  "他の操作でデータが更新されています。画面を再読み込みしてから再度お試しください。";

export type CountsWriteResult = { userErrors: Array<{ message?: string }> };

type CountLike = { id?: string | number | null; [key: string]: unknown };

/** 版がぶつかったときの答えかどうか（writeInventoryCountsChunked の userErrors） */
export function isCountVersionConflict(userErrors: Array<{ message?: string }> | null | undefined): boolean {
  return Array.isArray(userErrors) && userErrors.some((e) => e?.message === COUNT_VERSION_CONFLICT_MESSAGE);
}

function sameCountId(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => {
    const s = String(v ?? "").trim();
    return s.split("/").pop() || s;
  };
  return String(a) === String(b) || norm(a) === norm(b);
}

/**
 * 在庫を書く前の版の確かめ。画面から版が来ていないとき（expectedVersion が無い）は今までどおり確かめない。
 * 合わなければ在庫に触らずに止めるための答えを返す。
 */
export async function precheckCountsVersion(
  expectedVersion: number | undefined,
  readVersion: () => Promise<number>
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (expectedVersion == null) return { ok: true };
  let current: number;
  try {
    current = await readVersion();
  } catch (e) {
    // 版を読めないときは、在庫に触らずに止める（1 とみなさない。stocktake-version.ts）
    return { ok: false, error: e instanceof Error && e.message ? e.message : "棚卸の記録の版を読めませんでした。在庫と記録は変えていません。" };
  }
  if (current !== expectedVersion) return { ok: false, error: COUNT_VERSION_CONFLICT_MESSAGE };
  return { ok: true };
}

/**
 * 在庫を書いたあとに棚卸の記録を保存する。
 * - まず画面の版（expectedVersion）で保存する。
 * - 版がぶつかったら、最新の記録と版を読み直して、この棚卸に apply をかけ直して保存し直す（maxRebase 回まで）。
 * - 読み直した記録にこの棚卸が無いときは止める（消された・読めない。勝手に足さない）。
 */
export async function saveCountAfterInventoryWrite<C extends CountLike>(args: {
  countId: string;
  /** 画面を開いたときの記録（在庫を書く前に読んだもの） */
  counts: C[];
  expectedVersion: number | undefined;
  /** この棚卸だけを書き換える（確定したグループを載せる・状態を決める など）。読み直した棚卸にもかけ直すので、中で外の値を書き換えないこと */
  apply: (count: C) => C;
  write: (counts: C[], expectedVersion: number | undefined) => Promise<CountsWriteResult>;
  /** 最新の版と記録。版を先に読む（読んでから記録を読むまでに変わっても、次の保存で版がぶつかって読み直しになる） */
  reread: () => Promise<{ version: number; counts: C[] }>;
  maxRebase?: number;
}): Promise<CountsWriteResult & { rebased: number }> {
  const { countId, apply, write, reread } = args;
  const maxRebase = args.maxRebase ?? 2;
  const applyTo = (counts: C[]) => counts.map((c) => (sameCountId(c?.id, countId) ? apply(c) : c));

  let result = await write(applyTo(args.counts), args.expectedVersion);
  let rebased = 0;
  while (isCountVersionConflict(result.userErrors) && rebased < maxRebase) {
    rebased++;
    let fresh: { version: number; counts: C[] };
    try {
      fresh = await reread();
    } catch (e) {
      return {
        userErrors: [{ message: `在庫は反映しましたが、棚卸の記録を読み直せませんでした（${e instanceof Error ? e.message : String(e)}）。画面を再読み込みして状態を確かめてください。` }],
        rebased,
      };
    }
    if (!fresh.counts.some((c) => sameCountId(c?.id, countId))) {
      return {
        userErrors: [{ message: "在庫は反映しましたが、棚卸の記録が見つからず保存できませんでした。画面を再読み込みして状態を確かめてください。" }],
        rebased,
      };
    }
    result = await write(applyTo(fresh.counts), fresh.version);
  }
  if (isCountVersionConflict(result.userErrors)) {
    return {
      userErrors: [{ message: "在庫は反映しましたが、ほかの保存とぶつかり続けて棚卸の記録を保存できませんでした。画面を再読み込みして状態を確かめてください。" }],
      rebased,
    };
  }
  return { ...result, rebased };
}
