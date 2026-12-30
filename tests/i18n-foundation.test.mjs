/* eslint-env node, es2020 */
// 英語の切り替え ①（仕組み）の試験。日本語の表示が変わらないことを固定する。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createTranslate, interpolate, resolveAppLocale, dictionaryKeys, pickAppLocale, chooseClientLocale } from "../app/i18n/translate.ts";
import { tr } from "../extensions/common/i18n.js";
import { findJaStrings } from "../scripts/i18n/find-ja-strings.mjs";

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;
const names = (s) => [...String(s).matchAll(PLACEHOLDER)].map((m) => m[1]).sort();

test("locale が無い・空・読めないときは日本語（今の表示のまま）", () => {
  for (const raw of [undefined, null, "", "  "]) assert.equal(resolveAppLocale(raw), "ja");
  for (const raw of ["ja", "JA", "ja-JP", "ja_JP"]) assert.equal(resolveAppLocale(raw), "ja");
  // 言語の形でない値は読めない（英語にしない・#205 見直し P3）
  for (const raw of ["!!!", "123", "e", "ja JP", "<script>", "english-language-please"]) assert.equal(resolveAppLocale(raw), "ja", raw);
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

test("言語は URL の locale → セッションのスタッフの言語の順。どちらも無ければ決めない", () => {
  assert.deepEqual(pickAppLocale("en-US", "ja"), { locale: "en", source: "url" });
  assert.deepEqual(pickAppLocale("ja", "en"), { locale: "ja", source: "url" });
  assert.deepEqual(pickAppLocale(null, "en"), { locale: "en", source: "session" });
  assert.deepEqual(pickAppLocale("", "ja-JP"), { locale: "ja", source: "session" });
  assert.deepEqual(pickAppLocale(null, undefined), { locale: null, source: null });
  assert.deepEqual(pickAppLocale("  ", ""), { locale: null, source: null });
  // 読めない値は無いのと同じ：次の出どころへ。どれも読めなければ今の言語を保つ
  assert.deepEqual(pickAppLocale("???", "en-US"), { locale: "en", source: "session" });
  assert.deepEqual(pickAppLocale("???", "%%"), { locale: null, source: null });
});

test("画面側: サーバーが言語を知らない読み込みでは今の言語を保つ（最初は日本語）", () => {
  assert.equal(chooseClientLocale(null, null), "ja");
  assert.equal(chooseClientLocale("en", null), "en");
  assert.equal(chooseClientLocale("en", "ja"), "ja");
  assert.equal(chooseClientLocale(null, "en"), "en");
});

// 全アプリ共通の決め方 ⑥（#79 8121077936）: App Bridge の言語は既定値が en-US なので使わない。cookie にも残さない。
test("⑥ App Bridge の shopify.config.locale・cookie・sessionStorage を言語に使わない", () => {
  for (const f of ["app/i18n/I18nProvider.tsx", "app/i18n/translate.ts", "app/routes/app.tsx"]) {
    const code = readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/config\??\.locale/.test(code), `${f}: shopify.config.locale を読んでいる`);
    assert.ok(!/pos_stock_locale|Set-Cookie|sessionStorage/.test(code), `${f}: 言語を cookie・sessionStorage に残している`);
  }
  const app = readFileSync("app/routes/app.tsx", "utf8");
  assert.match(app, /pickAppLocale\(url\.searchParams\.get\("locale"\), session\.onlineAccessInfo\?\.associated_user\?\.locale\)/);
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
