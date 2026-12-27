/* eslint-env node, es2020 */
// 英語の切り替え ①（仕組み）の試験。日本語の表示が変わらないことを固定する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createTranslate, interpolate, resolveAppLocale, dictionaryKeys } from "../app/i18n/translate.ts";
import { tr } from "../extensions/common/i18n.js";
import { findJaStrings } from "../scripts/i18n/find-ja-strings.mjs";

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;
const names = (s) => [...String(s).matchAll(PLACEHOLDER)].map((m) => m[1]).sort();

test("locale が無い・空・読めないときは日本語（今の表示のまま）", () => {
  for (const raw of [undefined, null, "", "  "]) assert.equal(resolveAppLocale(raw), "ja");
  for (const raw of ["ja", "JA", "ja-JP", "ja_JP"]) assert.equal(resolveAppLocale(raw), "ja");
});

test("ja 以外のスタッフの言語は英語", () => {
  for (const raw of ["en", "en-US", "fr", "zh-CN", "pt-BR"]) assert.equal(resolveAppLocale(raw), "en");
});

test("日本語の t() は ja.json の文をそのまま返す（1 文字も変えない）", () => {
  const t = createTranslate("ja");
  const ja = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
  for (const [k, v] of Object.entries(ja)) {
    if (names(v).length) continue;
    assert.equal(t(k), v, k);
  }
  assert.equal(t("common.cancel"), "キャンセル");
  assert.equal(t("common.itemsTotal", { count: 3, total: 12 }), "3 件・合計 12");
});

test("英語の t() と、英語に無いキーは日本語に戻る", () => {
  const t = createTranslate("en");
  assert.equal(t("common.cancel"), "Cancel");
  assert.equal(t("common.itemsTotal", { count: 3, total: 12 }), "3 items · total 12");
  assert.equal(t("no.such.key"), "no.such.key");
});

test("置きかえ: vars に無い名前はそのまま残す", () => {
  assert.equal(interpolate("{{a}} と {{ b }} と {{c}}", { a: 1, b: "x" }), "1 と x と {{c}}");
  assert.equal(interpolate("そのまま"), "そのまま");
});

test("管理画面の辞書: ja と en のキーと {{名前}} がそろっている", () => {
  const ja = JSON.parse(readFileSync("app/i18n/ja.json", "utf8"));
  const en = JSON.parse(readFileSync("app/i18n/en.json", "utf8"));
  assert.deepEqual(dictionaryKeys("en").sort(), dictionaryKeys("ja").sort());
  for (const k of Object.keys(ja)) {
    assert.deepEqual(names(en[k]), names(ja[k]), `${k} の {{名前}}`);
    assert.ok(String(en[k]).trim(), `${k} の英語が空`);
  }
});

test("POS のタイルの locales: ja.json と en.default.json のキーと {{名前}} がそろっている", () => {
  for (const ext of readdirSync("extensions")) {
    const dir = join("extensions", ext, "locales");
    // 発注のタイルの locales は雛形の残り（en.default.json・fr.json。使っていない）なので、ja.json がある所だけ見る
    if (!existsSync(join(dir, "ja.json"))) continue;
    const ja = JSON.parse(readFileSync(join(dir, "ja.json"), "utf8"));
    const en = JSON.parse(readFileSync(join(dir, "en.default.json"), "utf8"));
    const flat = (o, p = "") =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
    const jf = Object.fromEntries(flat(ja));
    const ef = Object.fromEntries(flat(en));
    assert.deepEqual(Object.keys(ef).sort(), Object.keys(jf).sort(), ext);
    for (const k of Object.keys(jf)) assert.deepEqual(names(ef[k]), names(jf[k]), `${ext} ${k}`);
  }
});

test("POS の tr(): translate が無いときは渡した日本語を出す", () => {
  const saved = globalThis.shopify;
  try {
    delete globalThis.shopify;
    assert.equal(tr("loss.heading", "ロス登録"), "ロス登録");
    assert.equal(tr("loss.count", "{{count}} 件", { count: 2 }), "2 件");
  } finally {
    globalThis.shopify = saved;
  }
});

test("POS の tr(): translate が訳を返せばそれを、キーのまま・空・エラーなら日本語を出す", () => {
  const saved = globalThis.shopify;
  try {
    globalThis.shopify = { i18n: { translate: (k, v) => (k === "a" ? `A ${v?.n ?? ""}`.trim() : k === "empty" ? "" : k) } };
    assert.equal(tr("a", "あ", { n: 1 }), "A 1");
    assert.equal(tr("missing", "無い"), "無い");
    assert.equal(tr("empty", "空"), "空");
    globalThis.shopify = { i18n: { translate: () => { throw new Error("x"); } } };
    assert.equal(tr("a", "あ"), "あ");
  } finally {
    globalThis.shopify = saved;
  }
});

test("日本語の文を探す道具: コメントは数えず、文と行を返す", () => {
  const src = [
    '// コメント "数えない"',
    'const a = "出庫";',
    "/* 複数行の",
    '   "コメント" */',
    'const b = <s-text>入庫</s-text>;',
    "const c = 'abc';",
  ].join("\n");
  assert.deepEqual(findJaStrings(src), [
    { line: 2, text: '"出庫"' },
    { line: 5, text: ">入庫<" },
  ]);
});
