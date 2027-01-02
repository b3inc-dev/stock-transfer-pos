#!/usr/bin/env node
/* eslint-env node, es2020 */
// 発注・仕入・ロス・調整の記録で、v1 にしか無い記録・v1 と v2 でちがう記録を探す（#232 見直し P1）。
// 読むだけ（Shopify には query、DB にはオフラインのトークンを読む findFirst だけ）。トークンは画面に出さない。
//
//   node scripts/history/compare-v1-v2.mjs <shop>.myshopify.com [order,purchase,loss,adjustment] [--ids]
import { PrismaClient } from "@prisma/client";
import { HISTORY_KINDS, chunkKeysFromManifest, compareHistories } from "./compare-plan.mjs";

const NS = "stock_transfer_pos";
const API_VERSION = "2026-01";
const args = process.argv.slice(2);
const shop = args[0];
const kinds = (args[1] && !args[1].startsWith("--") ? args[1] : "order,purchase,loss,adjustment").split(",");
const showIds = args.includes("--ids");
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) || kinds.some((k) => !HISTORY_KINDS[k])) {
  console.error("使い方: node scripts/history/compare-v1-v2.mjs <shop>.myshopify.com [order,purchase,loss,adjustment] [--ids]");
  process.exit(1);
}

let token = "";
async function gql(query, variables = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`Shopify ${res.status}`);
    const json = await res.json();
    const throttled = Array.isArray(json.errors) && json.errors.some((e) => e?.extensions?.code === "THROTTLED");
    if (throttled && attempt < 5) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    if (json.errors) throw new Error(`Shopify errors: ${JSON.stringify(json.errors).slice(0, 200)}`);
    return json.data;
  }
}
async function readValue(key) {
  const d = await gql(`query HistoryCompare($key: String!) { currentAppInstallation { metafield(namespace: "${NS}", key: $key) { value } } }`, { key });
  return d?.currentAppInstallation?.metafield?.value ?? null;
}
function parseArr(raw, label) {
  if (raw == null) return [];
  const v = JSON.parse(raw);
  if (!Array.isArray(v)) throw new Error(`${label} が配列ではありません`);
  return v;
}
const brief = (e) => `${e.id}  ${e.status ?? "-"}  ${e.createdAt ?? ""}  ${e.orderName ?? e.purchaseName ?? e.lossName ?? e.adjustmentName ?? ""}  ${e.locationName ?? ""}`;

const prisma = new PrismaClient();
try {
  const session = await prisma.session.findFirst({ where: { shop, isOnline: false }, select: { accessToken: true } });
  if (!session?.accessToken) throw new Error(`オフラインのセッションが見つかりません: ${shop}`);
  token = session.accessToken;

  for (const kind of kinds) {
    const k = HISTORY_KINDS[kind];
    const v1 = parseArr(await readValue(k.v1Key), k.v1Key);
    const metaRaw = await readValue(k.metaKey);
    const chunkKeys = chunkKeysFromManifest(metaRaw, k.chunkPrefix);
    if (!chunkKeys) {
      console.log(`\n[${kind}] v2 の目次が無い（v1 ${v1.length} 件だけ）→ 管理画面は前と同じく v1 を読み書きする。問題なし`);
      continue;
    }
    const v2 = [];
    for (const key of chunkKeys) {
      const raw = await readValue(key);
      if (raw == null) throw new Error(`[${kind}] チャンク ${key} が読めません（止めます）`);
      v2.push(...parseArr(raw, key));
    }
    const r = compareHistories(v1, v2);
    console.log(`\n[${kind}] v1 ${r.v1Count} 件 / v2 ${r.v2Count} 件（${chunkKeys.length} チャンク）/ v1 にしか無い ${r.v1Only.length} 件 / 中身がちがう ${r.differing.length} 件（うち v1 の方が新しい ${r.differing.filter((d) => d.v1Newer).length} 件）`);
    if (showIds) {
      for (const e of r.v1Only) console.log(`  v1 だけ: ${brief(e)}`);
      for (const d of r.differing) console.log(`  ちがう: ${d.id}  v1=${d.v1Status ?? "-"} v2=${d.v2Status ?? "-"}  ${d.v1Newer ? "v1 が新しい" : "v2 が新しい／同じ"}  項目: ${d.changedKeys.join(",")}`);
    }
  }
  console.log("\n読むだけで終わりました（書き込みはしていません）。");
} finally {
  await prisma.$disconnect();
}
