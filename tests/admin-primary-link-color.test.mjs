// 黒い主ボタン（.Admin-primary）がリンク <a> のときも文字を白にする（UI ルール 13 章「主ボタン（黒）」・T 12/1）。
// 「.Admin-form a { color: 青 }」のような a の色の決まりは .Admin-primary より強いので、
// 主ボタンを置ける入れ物（.Admin-body・.Admin-form・.Admin-card など）の中の a の色の決まりで、
// 主ボタン・白いボタンを外していないものがあれば止める。
// ナビ・区切りボタン（.Admin-nav・.Report-seg など）は主ボタンを置かない部品なので見ない。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/components/admin-ui.tsx", import.meta.url), "utf8");
const CONTAINERS = [".Admin-body", ".Admin-form", ".Admin-card", ".Admin-stack", ".Admin-setting"];
const css = src.slice(src.indexOf("export const adminCss = `"), src.indexOf("`;", src.indexOf("export const adminCss = `")));

test("a の色を決める行は、主ボタン・白いボタンを外している", () => {
  const bad = [];
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of noComments.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const [selectorText, body] = [rule[1], rule[2]];
    if (!/(^|[^-])color\s*:/.test(body)) continue;
    for (const sel of selectorText.split(",").map((s) => s.trim())) {
      // 最後の部品が素の a（a / a:hover / a:not(...) など。a.クラス名 は自分の部品なので見ない）
      const last = sel.split(/\s+|>/).filter(Boolean).pop() ?? "";
      if (!/^a(?![\w.-])/.test(last)) continue;
      if (/\.Admin-(primary|secondary)/.test(last)) continue;
      const parts = sel.split(/\s+|>/).filter(Boolean);
      if (parts.length !== 2 || !CONTAINERS.includes(parts[0])) continue;
      if (sel.includes(":not(.Admin-primary)")) continue;
      bad.push(sel);
    }
  }
  assert.deepEqual(bad, [], `主ボタンの文字を青などにしてしまう a の色の決まり: ${bad.join(" / ")}`);
});
