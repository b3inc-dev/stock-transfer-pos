/* eslint-env node, es2020 */
// i18n ②-3: 共通の部品（app/components/admin-ui.tsx）の文を辞書に移した。日本語の表示は 1 文字も変えない。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";

const ja = createTranslate("ja");
const en = createTranslate("en");

test("移す前の日本語と同じ（admin-ui.tsx）", () => {
  const before = {
    "common.noPermission": "権限がありません",
    "common.plan": "プラン",
    "common.usage": "利用枠",
    "common.cancel": "キャンセル",
    "common.moreActions": "その他の操作",
    "common.edit": "編集",
    "common.noChoices": "選べる項目がありません。",
    "common.saved": "保存しました",
    "common.save": "保存",
    "common.discard": "破棄",
    "common.appNavLabel": "アプリ",
  };
  for (const [k, v] of Object.entries(before)) assert.equal(ja(k), v, k);
  // T さんの決定（#79 8174188738・12/29 13:18）: 1 文目だけ「この店舗のポイント画面」→「この画面」に直す（Shop Point の名残り）。2 文目は前のまま
  assert.equal(ja("common.noPermissionBody"), "この画面を開く権限がありません。設定の保存と履歴の照会は表示しません。");
  // 前は `${label}を絞り込む`
  assert.equal(ja("common.filterBy", { label: "ロケーション" }), "ロケーションを絞り込む");
  // 前は 「{query}」に合うものはありません。 と {value.length} 件を選択中
  assert.equal(ja("common.noMatch", { query: "シャツ" }), "「シャツ」に合うものはありません。");
  assert.equal(ja("common.selectedCount", { count: 3 }), "3 件を選択中");
});

test("英語がある", () => {
  assert.equal(en("common.filterBy", { label: "Locations" }), "Filter Locations");
  assert.equal(en("common.discard"), "Discard");
  assert.equal(en("common.noPermission"), "No permission");
});

test("admin-ui.tsx に日本語の文が残っていない（コメントは除く・改行をはさんだ JSX の文も見る）", () => {
  const code = readFileSync("app/components/admin-ui.tsx", "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    // BADGE_TONES は表示の文でなく、画面が渡すラベルから色を引く表（キーで決める形への直しは画面ごとの PR の前に別で・#209 見直し P3）
    .replace(/const BADGE_TONES[\s\S]*?\n\};\n/, "");
  const JA = /[\u3040-\u30ff\u4e00-\u9fff]/;
  // 文字列（"…"・'…'・`…`）
  const strings = code.match(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? [];
  // JSX の文（> と < のあいだ。改行をはさんでもよい。コードの記号 { } ( ) ; = を含むものは文ではない）
  const texts = code.match(/>[^<>{}();=]*</g) ?? [];
  const left = [...strings, ...texts].filter((x) => JA.test(x));
  assert.deepEqual(left, []);
});

test("試験の見つけ方が改行をはさんだ JSX の文を見落とさない", () => {
  const sample = "<span>\n          この画面を開く権限がありません。\n        </span>";
  assert.ok((sample.match(/>[^<>{}();=]*</g) ?? []).some((x) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(x)));
});

test("呼ぶ側が渡す文（label・emptyText）は今までどおり優先する", () => {
  const code = readFileSync("app/components/admin-ui.tsx", "utf8");
  assert.match(code, /const label = labelProp \?\? t\("common\.moreActions"\);/);
  assert.match(code, /const emptyText = emptyTextProp \?\? t\("common\.noChoices"\);/);
});
