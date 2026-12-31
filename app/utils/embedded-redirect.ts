// 埋め込みアプリの中で、アプリ内の別の画面へ回すときの行き先を作る（純粋関数）。
//
// なぜ要るか: react-router の redirect("/app/plan") は URL の検索条件を捨てる。ページの読み込み
// （再読み込み・管理画面から直に開いた・入れ直した直後に前の画面が開く）でこれを返すと、次の読み込みに
// shop・host が無く、ライブラリが /auth/login へ回して行き止まりになる（App Store 審査 1.2.2 の差し戻し）。
// shop・host・embedded・locale だけを引き継ぐ。id_token は 1 分で切れるので引き継がない
// （無ければライブラリが bounce ページで新しいものを取り直す）。
// 試験: tests/embedded-redirect.test.mjs

const KEEP_PARAMS = ["shop", "host", "embedded", "locale"] as const;

/**
 * target（"/app/plan?required=settings" のようなアプリ内のパス）に、今のリクエストの shop・host などを足した文字列を返す。
 * target がすでに持っている値は上書きしない。target がアプリ内のパス（"/" 始まり・"//" 始まりでない）でなければそのまま返す。
 */
export function appPathKeepingEmbeddedParams(target: string, requestUrl: string): string {
  if (!target.startsWith("/") || target.startsWith("//")) return target;
  let from: URL;
  try {
    from = new URL(requestUrl);
  } catch {
    return target;
  }
  const to = new URL(target, "https://app.invalid");
  for (const key of KEEP_PARAMS) {
    const value = from.searchParams.get(key);
    if (value && !to.searchParams.has(key)) to.searchParams.set(key, value);
  }
  const search = to.searchParams.toString();
  return `${to.pathname}${search ? `?${search}` : ""}${to.hash}`;
}

/** react-router の single fetch の読み込み（.data）か。画面の中の移動で、ページの読み込みではない */
export function isDataRequestUrl(requestUrl: string): boolean {
  try {
    return new URL(requestUrl).pathname.endsWith(".data");
  } catch {
    return false;
  }
}
