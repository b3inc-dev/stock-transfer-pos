/* eslint-env node, es2020 */
// i18n ②-3: 共通の部品（app/components/admin-ui.tsx）の文を辞書に移した。日本語の表示は 1 文字も変えない。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createTranslate } from "../app/i18n/translate.ts";
import { findJapaneseText } from "./helpers/ja-text.mjs";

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

test("admin-ui.tsx に日本語の文が残っていない（コメントは除く・改行や {式} をはさんだ JSX の文も見る）", () => {
  const left = findJapaneseText(readFileSync("app/components/admin-ui.tsx", "utf8"), {
    // 前からの呼び方のための対応表（キーは表示の文でない）と、parent を渡さない画面のための「へ戻る」の外し方
    exclude: [/const JA_LABEL_TO_STATE[\s\S]*?\n\};\n/, /label\.replace\(\/へ戻る\$\/, ""\)/],
  });
  assert.deepEqual(left, []);
});

test("見つける道具が、改行や {式} をはさんだ JSX の文を見落とさない", () => {
  for (const sample of [
    "<span>\n          この画面を開く権限がありません。\n        </span>",
    "<p>合計 {n} 件</p>",
    "<p>「{query}」に合うものはありません。</p>",
    "<p>{count}件</p>",
  ]) assert.notDeepEqual(findJapaneseText(sample), [], sample);
  // コード（型の <…> や => ）は文として見ない
  assert.deepEqual(findJapaneseText("const a: Record<string, number> = { x: 1 };\nconst f = () => <div>{t(\"k\")}</div>;"), []);
});

test("状態のバッジは表示の文でなくキーで色を決め、前の呼び方（日本語のラベルだけ）も同じ色", () => {
  const code = readFileSync("app/components/admin-ui.tsx", "utf8");
  assert.match(code, /export function StateBadge\(\{ label, tone, state \}/);
  assert.match(code, /const key = state \?\? JA_LABEL_TO_STATE\[label\];/);
  // 前の表と同じ色（日本語のラベル → 色）
  const before = { 適用中: "success", 有効: "success", 完了: "success", 付与済み: "success", 開始前: "info", 受付: "info", 処理中: "info", 実行中: "info", 停止中: "neutral", 終了: "neutral", 無効: "neutral", 下書き: "neutral", 未設定: "warning", 要確認: "warning", 一部失敗: "warning", 失敗: "critical", エラー: "critical" };
  const byState = Object.fromEntries([...code.matchAll(/^ {2}(\w+): "(success|info|neutral|warning|critical|caution)",$/gm)].map((m) => [m[1], m[2]]));
  const jaToState = Object.fromEntries([...code.matchAll(/^ {2}([\u3040-\u30ff\u4e00-\u9fff]+): "(\w+)",$/gm)].map((m) => [m[1], m[2]]));
  for (const [label, tone] of Object.entries(before)) assert.equal(byState[jaToState[label]], tone, label);
});

test("戻るボタンのパンくずは parent を渡せばそれ（英語でも働く）・渡さなければ前と同じ", () => {
  const code = readFileSync("app/components/admin-ui.tsx", "utf8");
  assert.match(code, /const parent = parentProp \?\? label\.replace\(\/へ戻る\$\/, ""\);/);
  assert.equal(ja("historyDetail.backParent"), ja("historyDetail.back").replace(/へ戻る$/, ""), "履歴の詳細のパンくずの日本語は前と同じ");
  assert.equal(en("historyDetail.backParent"), "Transfers");
  assert.match(readFileSync("app/routes/app.history.$id.tsx", "utf8"), /parent=\{t\("historyDetail\.backParent"\)\}/);
});

test("呼ぶ側が渡す文（label・emptyText）は今までどおり優先する", () => {
  const code = readFileSync("app/components/admin-ui.tsx", "utf8");
  assert.match(code, /const label = labelProp \?\? t\("common\.moreActions"\);/);
  assert.match(code, /const emptyText = emptyTextProp \?\? t\("common\.noChoices"\);/);
});
