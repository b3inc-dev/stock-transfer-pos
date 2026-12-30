/* eslint-env node, es2020 */
// i18n ②-8: 管理画面の殻（app.tsx）の読み込み中とロケーション数の案内を辞書に移した。日本語は 1 文字も変えない。
// 開発用のプランの表示（planDebug）は店の人に出ないので日本語のまま。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";

const ja = createTranslate("ja");
const en = createTranslate("en");
const src = readFileSync("app/routes/app.tsx", "utf8");

test("移す前の日本語と同じ（app.tsx の殻）", () => {
  // 読み込み中は共通の文を使う（#214 見直し P3）
  assert.equal(ja("common.loading"), "読み込み中…");
  assert.match(src, /<ShellText k="common\.loading" \/>/);
  assert.equal(ja("shell.locationMismatch.heading"), "ロケーション数がプランと一致していません。");
  assert.equal(
    ja("shell.locationMismatch.body", { max: 3, count: 5 }),
    "現在のプランは3ロケーションまでです。ストアのロケーション数（5）に合ったプランに変更するまで、設定・在庫・入出庫などの機能をご利用いただけません。",
  );
  assert.equal(ja("shell.locationMismatch.action"), "料金プランで変更する");
  assert.match(en("shell.locationMismatch.body", { max: 3, count: 5 }), /up to 3 locations.*\(5\)/);
});

test("殻の文は I18nProvider の中の部品で出す", () => {
  assert.ok(!src.includes(">\n          読み込み中…"));
  assert.ok(!src.includes("ロケーション数がプランと一致していません"));
  assert.ok(!src.includes(">料金プランで変更する<"));
  assert.match(src, /function ShellText\(\{ k, vars \}/);
  // ShellText は import の行のあいだに置かない
  assert.ok(src.indexOf("function ShellText") > src.lastIndexOf("\nimport "));
  const provider = src.indexOf("<I18nProvider");
  const close = src.indexOf("</I18nProvider>");
  for (const m of src.matchAll(/<ShellText /g)) assert.ok(m.index > provider && m.index < close, "Provider の中");
});
