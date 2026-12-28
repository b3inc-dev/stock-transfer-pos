/* eslint-env es2020 */
// POS のタイルの言語の切り替え（仕組みだけ。#79 2026-12-27 T の決定）。
// POS UI extension の i18n を使う: 各タイルの locales/ja.json・en.default.json に文を置き、
// shopify.i18n.translate で引く（POS の言語に合わせて自動）。
// 文を辞書に移す途中でも日本語の表示が 1 文字も変わらないように、
// 訳が引けないとき（キーが無い・translate が無い・試験の中）は、渡された日本語の文を出す。

function interpolate(template, vars) {
  if (!vars) return template;
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/**
 * @param {string} key       locales のキー（例: "loss.confirm.heading"）
 * @param {string} jaText    今の日本語の文（訳が引けないときに出す）
 * @param {Record<string, string|number>} [vars]  {{count}} などの置きかえ（locales と同じ {{名前}} の書き方）
 */
export function tr(key, jaText, vars) {
  let out = null;
  try {
    const translate = globalThis.shopify?.i18n?.translate;
    if (typeof translate === "function") {
      const r = translate(key, vars);
      if (typeof r === "string" && r && r !== key) out = r;
    }
  } catch {
    out = null;
  }
  return out ?? interpolate(jaText, vars);
}

export { interpolate as interpolateText };
