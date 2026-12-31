#!/usr/bin/env node
/* eslint-env node, es2020 */
// 本番で途中のまま残っている棚卸を読むだけで一覧にする（#203 のリリース前の確認）。
// 書き込みは 1 つもしない：Shopify には query だけ、DB には findFirst / findMany だけ。試験で固定（tests/stocktake-saved-items.test.mjs）。
// 使い方・読み方は docs/STOCKTAKE_SAVED_RECORDS.md。トークンは画面にも出さない。
//
//   node scripts/stocktake/inspect-in-progress.mjs <shop>.myshopify.com [--json]
import { PrismaClient } from "@prisma/client";
import { buildReport, mergeChunks } from "./in-progress-report.mjs";

const NS = "stock_transfer_pos";
const API_VERSION = "2026-01";
const shop = process.argv[2];
const asJson = process.argv.includes("--json");
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
  console.error("使い方: node scripts/stocktake/inspect-in-progress.mjs <shop>.myshopify.com [--json]");
  process.exit(1);
}

const READ_QUERY = `query ReadOnlyCountMeta($key: String!) { currentAppInstallation { metafield(namespace: "${NS}", key: $key) { value } } }`;

async function readMeta(token, key) {
  const res = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query: READ_QUERY, variables: { key } }),
  });
  if (!res.ok) throw new Error(`Shopify ${res.status} (${key})`);
  const json = await res.json();
  if (json.errors) throw new Error(`Shopify errors (${key}): ${JSON.stringify(json.errors).slice(0, 200)}`);
  return json?.data?.currentAppInstallation?.metafield?.value ?? null;
}

const prisma = new PrismaClient();
try {
  const session = await prisma.session.findFirst({ where: { shop, isOnline: false }, select: { accessToken: true } });
  if (!session?.accessToken) throw new Error(`オフラインのセッションが見つかりません: ${shop}`);
  const token = session.accessToken;

  const mainRaw = await readMeta(token, "inventory_counts_v1");
  let counts = [];
  if (mainRaw) {
    const main = JSON.parse(mainRaw);
    if (Array.isArray(main)) counts = main;
    else if (main?._chunked && Number(main.totalChunks) > 0) {
      const chunks = [];
      for (let i = 0; i < Number(main.totalChunks); i++) {
        const raw = await readMeta(token, `inventory_counts_v1_c${i}`);
        if (raw == null) throw new Error(`chunk ${i} が読めません（途中で止めます。書き込みはしていません）`);
        chunks.push(JSON.parse(raw));
      }
      counts = mergeChunks(chunks);
    }
  }
  const inProgress = counts.filter((c) => c && c.status !== "completed" && c.status !== "cancelled");
  const ids = inProgress.map((c) => String(c.id));
  const logRows = ids.length === 0 ? [] : await prisma.inventoryChangeLog.findMany({
    where: { shop, activity: "inventory_count", sourceId: { in: ids } },
    select: { sourceId: true, inventoryItemId: true, quantityAfter: true, timestamp: true },
  });
  const report = buildReport(inProgress, logRows);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`棚卸 全 ${counts.length} 件 / 途中 ${report.length} 件 / 見る必要あり ${report.filter((r) => r.needsLook).length} 件`);
    for (const r of report) {
      console.log(`\n${r.needsLook ? "★" : " "} ${r.countName || r.countId}  status=${r.status}  location=${r.locationId}  created=${r.createdAt}`);
      for (const g of r.groups) {
        console.log(`    group ${g.groupId}: ${g.cancelled ? "キャンセル " : ""}${g.state}  行=${g.rows} 差=${g.diffRows} 履歴あり=${g.loggedDiffRows} 戻した=${g.revertedRows ?? 0} 0の行=${g.zeroRows} 保存=${g.savedRows}`);
      }
    }
  }
} catch (e) {
  console.error("止めました（書き込みはしていません）:", e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
