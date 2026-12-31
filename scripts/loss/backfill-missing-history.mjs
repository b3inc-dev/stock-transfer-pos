#!/usr/bin/env node
/* eslint-env node, es2020 */
// 12/31 ロスの確定が 20 秒で切れ、在庫は動いた（DB にある）のにタイルの履歴に載らなかった分を探して足す。
// 既定は読むだけ（Shopify には query、DB には findMany / findFirst だけ）。--apply を付けたときだけ書く（T さんの承認のあと）。
// トークンは画面に出さない。
//
//   node scripts/loss/backfill-missing-history.mjs <shop>.myshopify.com [--since 2026-12-31T05:00:00Z] [--apply]
import { PrismaClient } from "@prisma/client";
import { LOSS_V2_META_KEY, buildMissingEntries, chunkKeyAt, normalizeManifest, planAppend } from "./loss-history-plan.mjs";

const NS = "stock_transfer_pos";
const API_VERSION = "2026-01";
const args = process.argv.slice(2);
const shop = args[0];
const apply = args.includes("--apply");
const sinceArg = args.includes("--since") ? args[args.indexOf("--since") + 1] : "2026-12-31T05:00:00Z";
const since = new Date(sinceArg);
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) || Number.isNaN(since.getTime())) {
  console.error("使い方: node scripts/loss/backfill-missing-history.mjs <shop>.myshopify.com [--since ISO] [--apply]");
  process.exit(1);
}

let token = "";
async function gql(query, variables = {}) {
  const res = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`Shopify errors: ${JSON.stringify(json.errors).slice(0, 200)}`);
  return json.data;
}
const META_QUERY = `query LossBackfillMeta($key: String!) { currentAppInstallation { id metafield(namespace: "${NS}", key: $key) { value } } }`;
async function readMeta(key) {
  const d = await gql(META_QUERY, { key });
  return { ownerId: d?.currentAppInstallation?.id ?? null, value: d?.currentAppInstallation?.metafield?.value ?? null };
}
const parseArr = (raw) => {
  const v = JSON.parse(raw ?? "[]");
  if (!Array.isArray(v)) throw new Error("チャンクが配列ではありません");
  return v;
};

const prisma = new PrismaClient();
try {
  const session = await prisma.session.findFirst({ where: { shop, isOnline: false }, select: { accessToken: true } });
  if (!session?.accessToken) throw new Error(`オフラインのセッションが見つかりません: ${shop}`);
  token = session.accessToken;

  const metaRaw = (await readMeta(LOSS_V2_META_KEY)).value;
  const manifest = normalizeManifest(metaRaw ? JSON.parse(metaRaw) : null);
  if (!manifest) throw new Error("ロスの履歴の目次（loss_entries_v2_meta）が読めません");
  const existingIds = [];
  let total = 0;
  for (let i = 0; i < manifest.chunkCount; i++) {
    const { value } = await readMeta(chunkKeyAt(manifest, i));
    if (value == null) throw new Error(`チャンク ${i} が読めません（止めます）`);
    const arr = parseArr(value);
    total += arr.length;
    for (const e of arr) if (e?.id) existingIds.push(String(e.id));
  }

  const rows = await prisma.inventoryChangeLog.findMany({
    where: { shop, activity: "loss_entry", timestamp: { gte: since } },
    select: { sourceId: true, inventoryItemId: true, variantId: true, sku: true, locationId: true, locationName: true, delta: true, date: true, timestamp: true },
    orderBy: { timestamp: "asc" },
  });

  const itemIds = [...new Set(rows.map((r) => r.inventoryItemId))];
  const titles = new Map();
  for (let i = 0; i < itemIds.length; i += 100) {
    const d = await gql(
      `query LossBackfillItems($ids: [ID!]!) { nodes(ids: $ids) { ... on InventoryItem { id variant { title barcode image { url } product { title featuredImage { url } } } } } }`,
      { ids: itemIds.slice(i, i + 100) },
    );
    for (const n of d?.nodes ?? []) {
      if (!n?.id) continue;
      const v = n.variant ?? {};
      titles.set(n.id, {
        productTitle: v.product?.title ?? "",
        variantTitle: v.title && v.title !== "Default Title" ? v.title : "",
        imageUrl: v.image?.url ?? v.product?.featuredImage?.url ?? "",
        barcode: v.barcode ?? "",
      });
    }
  }

  const missing = buildMissingEntries(rows, existingIds, titles);
  console.log(`履歴 ${total} 件（目次 ${manifest.chunkCount} チャンク）/ ${since.toISOString()} 以後の DB のロス ${new Set(rows.map((r) => r.sourceId)).size} 件 / 履歴に無い ${missing.length} 件`);
  for (const e of missing) {
    console.log(`  ${e.createdAt}  ${e.locationName}  ${e.id}  ${e.items.length} 行  ${e.items.map((it) => `${it.sku || it.title}×${it.quantity}`).join(", ")}`);
  }
  if (!apply) {
    console.log("\n読むだけで終わりました（書き込みはしていません）。足すときは --apply を付けて、もう一度。");
  } else {
    for (const entry of missing) {
      // 1 件ずつ、目次と先頭のチャンクを読み直してから書く（その間に POS が足しても壊さない）
      const metaNow = normalizeManifest(JSON.parse((await readMeta(LOSS_V2_META_KEY)).value ?? "null"));
      if (!metaNow) throw new Error("目次が読めません（止めます）");
      const head = await readMeta(chunkKeyAt(metaNow, 0));
      const newest = parseArr(head.value);
      if (newest.some((x) => String(x?.id) === entry.id)) continue;
      const totalNow = Number.isInteger(metaNow.totalCount) ? metaNow.totalCount : total;
      const plan = planAppend(metaNow, newest, entry, totalNow);
      const d = await gql(
        `mutation LossBackfillSet($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { userErrors { field message } } }`,
        {
          metafields: [
            { ownerId: head.ownerId, namespace: NS, key: plan.chunkKey, type: "json", value: JSON.stringify(plan.chunkValue) },
            { ownerId: head.ownerId, namespace: NS, key: LOSS_V2_META_KEY, type: "json", value: JSON.stringify(plan.manifest) },
          ],
        },
      );
      const errs = d?.metafieldsSet?.userErrors ?? [];
      if (errs.length) throw new Error(errs.map((x) => x.message).join(" / "));
      total = plan.manifest.totalCount;
      console.log(`  足した: ${plan.saved.lossName} ${entry.id}`);
    }
  }
} catch (e) {
  console.error("止めました:", e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
