// 棚卸の記録の版（inventory_counts_version）の読み取り。
//
// 前は読み取りに失敗しても「版 1」として返していた。すると
// - 在庫を書く前の確かめで、正しい画面の版でも「重なった」と止まる（12/31 開発ストア 2-1）
// - 保存で版を 2 に書き、ほかの端末の版を巻き戻す
// ことが起きうる。ここでは「版のメタフィールドがまだ無い（初めて）」だけを 1 とし、
// 読めなかったとき（通信・JSON・GraphQL のエラー、答えの形が違う、値が数でない）は投げる。

export const COUNT_VERSION_READ_FAILED_MESSAGE =
  "棚卸の記録の版を読めませんでした。在庫と記録は変えていません。しばらくしてから、もう一度お試しください。";

export class CountVersionReadError extends Error {
  constructor(detail: string) {
    super(`${COUNT_VERSION_READ_FAILED_MESSAGE}（${detail}）`);
    this.name = "CountVersionReadError";
  }
}

type VersionResponse = {
  data?: { currentAppInstallation?: { metafield?: { value?: unknown } | null } | null } | null;
  errors?: Array<{ message?: string }> | unknown;
};

/** GraphQL の答え（JSON）から版を取り出す。版がまだ無いときは 1。読めないときは CountVersionReadError */
export function parseInventoryCountsVersion(json: unknown): number {
  const j = (json ?? {}) as VersionResponse;
  if (Array.isArray(j.errors) && j.errors.length > 0) {
    throw new CountVersionReadError(j.errors.map((e) => (e as { message?: string })?.message ?? String(e)).join("; "));
  }
  const inst = j.data?.currentAppInstallation;
  if (!inst || typeof inst !== "object") {
    throw new CountVersionReadError("答えに currentAppInstallation がありません");
  }
  const mf = inst.metafield;
  if (mf == null) return 1;
  const v = mf.value;
  if (v == null || v === "") return 1;
  const s = String(v).trim();
  const n = /^\d+$/.test(s) ? parseInt(s, 10) : NaN;
  if (!Number.isInteger(n) || n < 1) {
    throw new CountVersionReadError(`版の値が数ではありません: ${s.slice(0, 20)}`);
  }
  return n;
}
