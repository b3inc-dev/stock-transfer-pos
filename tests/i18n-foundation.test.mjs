/* eslint-env node, es2020 */
// 英語の切り替え ①（仕組み）の試験。日本語の表示が変わらないことを固定する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createTranslate, interpolate, resolveAppLocale, dictionaryKeys, pickAppLocale, localeFromCookieHeader, chooseClientLocale } from "../app/i18n/translate.ts";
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

test("一度分かった言語は画面を移っても保つ: URL の locale を cookie に残し、URL に無いときは cookie を使う", () => {
  const first = pickAppLocale("en-US", null);
  assert.equal(first.locale, "en");
  assert.equal(first.source, "url");
  assert.match(first.setCookie, /^pos_stock_locale=en; Path=\/; .*SameSite=None; Secure; Partitioned$/);
  const cookie = first.setCookie.split(";")[0];
  assert.deepEqual(pickAppLocale(null, `a=1; ${cookie}; b=2`), { locale: "en", source: "cookie", setCookie: null });
  assert.deepEqual(pickAppLocale("", null), { locale: "ja", source: "default", setCookie: null });
  assert.equal(pickAppLocale("ja-JP", "pos_stock_locale=en").locale, "ja");
  assert.equal(localeFromCookieHeader("pos_stock_locale=fr"), null);
  assert.equal(localeFromCookieHeader(undefined), null);
  // 壊れた cookie で例外にしない（見直し P3）
  assert.equal(localeFromCookieHeader("pos_stock_locale=%E3"), null);
  assert.deepEqual(pickAppLocale(null, "pos_stock_locale=%E3"), { locale: "ja", source: "default", setCookie: null });
});

test("画面側の言語: URL の新しい言語はタブに残した古い言語に勝つ・App Bridge が一番", () => {
  // 見直し P3: タブに en が残っていても、新しく開いた URL が ja なら ja
  assert.deepEqual(chooseClientLocale(null, "ja", "url", "en"), { locale: "ja", remember: true });
  assert.deepEqual(chooseClientLocale("en-US", "ja", "url", "ja"), { locale: "en", remember: true });
  // URL に無い読み込みでは、タブで前に分かった言語 → cookie → 日本語
  assert.deepEqual(chooseClientLocale(null, "ja", "default", "en"), { locale: "en", remember: false });
  assert.deepEqual(chooseClientLocale(null, "en", "cookie", null), { locale: "en", remember: true });
  assert.deepEqual(chooseClientLocale(null, "ja", "default", null), { locale: "ja", remember: false });
});

// 見直し P3（#79 8108153229）: POS が日本語のときは locales/ja.json の文が出るので、
// tr("キー", "日本語") の日本語と ja.json の文が同じでなければならない（日本語の表示を 1 文字も変えない）。
test("POS: tr() に渡した日本語と、そのタイルの locales/ja.json の文が同じ", () => {
  const TR_CALL = /\btr\(\s*"([^"]+)"\s*,\s*"((?:[^"\\]|\\.)*)"/g;
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [join(d, e.name)] : []);
  const get = (o, k) => k.split(".").reduce((v, p) => (v && typeof v === "object" ? v[p] : undefined), o);
  for (const ext of readdirSync("extensions")) {
    const src = join("extensions", ext, "src");
    if (!existsSync(src)) continue;
    const jaPath = join("extensions", ext, "locales", "ja.json");
    for (const f of walk(src)) {
      const code = readFileSync(f, "utf8");
      // 見直し P3: 二重引用符の文字列で書かれていない tr(（'…'・`…`・変数）は、下の照合から漏れるので許さない
      const calls = [...code.matchAll(/\btr\(/g)].length;
      const checked = [...code.matchAll(TR_CALL)].length;
      assert.equal(checked, calls, `${f}: tr( は tr("キー", "日本語" …) の形（二重引用符）で書く`);
      for (const m of code.matchAll(TR_CALL)) {
        assert.ok(existsSync(jaPath), `${f}: tr("${m[1]}") を使うなら ${jaPath} が要る`);
        const ja = JSON.parse(readFileSync(jaPath, "utf8"));
        assert.equal(get(ja, m[1]), JSON.parse(`"${m[2]}"`), `${f}: ${m[1]}`);
      }
    }
  }
});
