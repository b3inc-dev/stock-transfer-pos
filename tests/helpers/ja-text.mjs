/* eslint-env node, es2020 */
// i18n の試験で「画面に日本語の文が残っていないか」を見る共通の道具（i18n ②-4）。
// - コメントを外す
// - 文字列（"…"・'…'・`…`）と、JSX の文（> と < のあいだ）を見る
// - JSX の文は改行をはさんでも、{式} とつながっていても見る（例: 合計 {n} 件・「{query}」に合うもの）
// - > と < のあいだでも、{ } の外に ( ) ; = を含むものはコード（型の <…> や => など）として見ない
const JA = /[\u3040-\u30ff\u4e00-\u9fff]/;

export function stripComments(code) {
  return code
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

/** 残っている日本語の文（文字列と JSX の文）を返す。exclude の正規表現に当たる部分は先に外す */
export function findJapaneseText(source, { exclude = [] } = {}) {
  let code = stripComments(source);
  for (const re of exclude) code = code.replace(re, "");
  const strings = code.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? [];
  const texts = code.match(/>(?:[^<>{}();=]|\{[^{}]*\})*</g) ?? [];
  return [...strings, ...texts].filter((x) => JA.test(x));
}
