/* eslint-env node, es2020 */
// i18n の試験で「画面に日本語の文が残っていないか」を見る共通の道具（i18n ②-4）。
// - コメントを外す
// - 文字列（"…"・'…'・`…`）と、JSX の文（> と < のあいだ）を見る
// - JSX の文は改行をはさんでも、{式} とつながっていても見る（例: 合計 {n} 件・「{query}」に合うもの）
// - > と < のあいだでも、{ } の外に ( ) ; = を含むものはコード（型の <…> や => など）として見ない
// 限り（#210 見直し P3）: 半角の ( ) ; = を含む JSX の文（例: 「数量(個)」）・{…} の入れ子（{a ? {b} : c} など）は見落とすことがある。
//   日本語の文字を含まない記号だけの文も見ない。画面ごとの試験では「移す前の日本語」を辞書の値と比べる試験も合わせて使う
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
