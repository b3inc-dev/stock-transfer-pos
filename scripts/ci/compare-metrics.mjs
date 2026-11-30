#!/usr/bin/env node
// PR の先頭と main（比べる元）の数を比べる。main にもう失敗や誤りがある間は、
// 「PR で増えたか」だけを見る（前からある失敗では落とさない・新しい失敗は落とす）。
// main の失敗が 0 になれば、そのまま「全部通る」の確かめになる。
//
// 使い方: node scripts/ci/compare-metrics.mjs <base.json> <head.json>
// GITHUB_STEP_SUMMARY があれば、表をそこにも書く。
import { appendFileSync, readFileSync } from "node:fs";

const [basePath, headPath] = process.argv.slice(2);
const base = JSON.parse(readFileSync(basePath, "utf8"));
const head = JSON.parse(readFileSync(headPath, "utf8"));

const problems = [];
const rows = [];

function countRow(label, b, h) {
  let verdict = "OK";
  if (h === null) {
    verdict = "NG（PR で走らなかった）";
    problems.push(`${label}: PR の先頭で走らなかった`);
  } else if (b === null) {
    verdict = "OK（main で走らなかったので PR の数だけ）";
  } else if (h > b) {
    verdict = `NG（${h - b} 増えた）`;
    problems.push(`${label}: main ${b} → PR ${h}（${h - b} 増えた）`);
  } else if (h < b) {
    verdict = `OK（${b - h} 減った）`;
  }
  rows.push(`| ${label} | ${b ?? "—"} | ${h ?? "—"} | ${verdict} |`);
}

countRow("lint の error", base.lintErrors, head.lintErrors);
countRow("型の error", base.typeErrors, head.typeErrors);

const baseFailed = new Set(base.tests?.failed || []);
const headFailed = head.tests?.failed || [];
const newFailures = headFailed.filter((n) => !baseFailed.has(n));
const fixed = [...baseFailed].filter((n) => !headFailed.includes(n));
if (!head.tests?.ran) {
  problems.push("試験: PR の先頭で試験が動かなかった（読み込みの誤りなど）");
  rows.push(`| 試験の失敗 | ${baseFailed.size} | — | NG（動かなかった） |`);
} else {
  if (newFailures.length) problems.push(`試験: 新しい失敗 ${newFailures.length} 件`);
  rows.push(
    `| 試験の失敗（全 ${head.tests.total} 件中） | ${baseFailed.size} | ${headFailed.length} | ${newFailures.length ? `NG（新しい失敗 ${newFailures.length}）` : "OK"} |`,
  );
}

const lines = [
  "## PR の自動の試験（main と比べた数）",
  "",
  "| 見るもの | main | この PR | 判定 |",
  "|---|---|---|---|",
  ...rows,
  "",
];
if (newFailures.length) {
  lines.push("### 新しく失敗した試験", "", ...newFailures.map((n) => `- ${n}`), "");
}
if (fixed.length) {
  lines.push("### main で失敗していて、この PR で通った試験", "", ...fixed.map((n) => `- ${n}`), "");
}
if (baseFailed.size) {
  lines.push(
    "<details><summary>main で前から失敗している試験（この PR では落とさない）</summary>",
    "",
    ...[...baseFailed].map((n) => `- ${n}`),
    "",
    "</details>",
    "",
  );
}

const text = lines.join("\n");
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");

if (problems.length) {
  console.error("\n失敗:\n- " + problems.join("\n- "));
  process.exit(1);
}
