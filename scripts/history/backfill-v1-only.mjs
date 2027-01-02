#!/usr/bin/env node
/* eslint-env node, es2020 */
// v1 にしか無い記録を v2 に 1 件だけ足す（T さんの決定 #79 8303274770）。
// 既定は読むだけ（足す予定の記録と、入れる先のチャンクを出すだけ）。
// --apply --id <ID> のときだけ、その 1 件を書く。まとめて書く道はない。v1 は消さない。
// 書く直前に目次とチャンクを読み直し、読んだときから変わっていたら書かない（compareDigest も付ける）。
// 同じ ID が v2 にもうあれば何もしない（2 回動かしても同じ）。トークン・お客様の情報は出さない。
//
//   node scripts/history/backfill-v1-only.mjs <shop>.myshopify.com <loss|adjustment|order|purchase> [--id <ID>] [--apply]
import { PrismaClient } from "@prisma/client";
import { HISTORY_KINDS, chunkKeysFromManifest } from "./compare-plan.mjs";
import { buildBackfillWrite, nextNameChange, planBackfill, sameNameOthers } from "./backfill-plan.mjs";

const NS = "stock_transfer_pos";
const API_VERSION = "2026-01";
const args = process.argv.slice(2);
const shop = args[0];
const kind = args[1];
const apply = args.includes("--apply");
const id = args.includes("--id") ? String(args[args.indexOf("--id") + 1] ?? "").trim() : "";
if (!shop || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) || !HISTORY_KINDS[kind] || (args.includes("--id") && !id)) {
  console.error("使い方: node scripts/history/backfill-v1-only.mjs <shop>.myshopify.com <loss|adjustment|order|purchase> [--id <ID>] [--apply]");
  process.exit(1);
}
if (apply && !id) {
  console.error("--apply は --id <ID> と一緒のときだけ書きます（1 件ずつ）。書かずに終わります。");
  process.exit(1);
}
const { v1Key, metaKey, chunkPrefix } = HISTORY_KINDS[kind];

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
async function readCell(key) {
  const d = await gql(`query HistoryBackfillRead($key: String!) { currentAppInstallation { id metafield(namespace: "${NS}", key: $key) { value compareDigest } } }`, { key });
  const inst = d?.currentAppInstallation ?? {};
  return { ownerId: inst.id ?? null, value: inst.metafield?.value ?? null, digest: inst.metafield?.compareDigest ?? null };
}
function parseArr(raw, label) {
  if (raw == null) return [];
  const v = JSON.parse(raw);
  if (!Array.isArray(v)) throw new Error(`${label} が配列ではありません`);
  return v;
}
const brief = (e) => `${e.id}  ${e.status ?? "-"}  ${e.createdAt ?? e.date ?? ""}  ${e.lossName ?? e.adjustmentName ?? e.orderName ?? e.purchaseName ?? ""}  ${e.locationName ?? ""}`;

async function readAll() {
  const v1 = parseArr((await readCell(v1Key)).value, v1Key);
  const meta = await readCell(metaKey);
  const keys = chunkKeysFromManifest(meta.value, chunkPrefix);
  if (!keys) throw new Error(`${metaKey}（目次）が読めません`);
  const chunks = [];
  for (const key of keys) {
    const cell = await readCell(key);
    if (cell.value == null) throw new Error(`チャンク ${key} が読めません（止めます）`);
    chunks.push({ key, entries: parseArr(cell.value, key), value: cell.value, digest: cell.digest });
  }
  return { v1, meta, chunks, ownerId: meta.ownerId };
}

const prisma = new PrismaClient();
try {
  const session = await prisma.session.findFirst({ where: { shop, isOnline: false }, select: { accessToken: true } });
  if (!session?.accessToken) throw new Error(`オフラインのセッションが見つかりません: ${shop}`);
  token = session.accessToken;

  const first = await readAll();
  const v2Ids = new Set(first.chunks.flatMap((c) => c.entries.map((e) => String(e?.id ?? "").trim())));
  const v1Only = first.v1.filter((e) => e?.id != null && !v2Ids.has(String(e.id).trim()));
  console.log(`[${kind}] v1 ${first.v1.length} 件 / v2 ${v2Ids.size} 件（${first.chunks.length} チャンク）/ v1 にしか無い ${v1Only.length} 件`);
  for (const e of v1Only) console.log(`  v1 だけ: ${brief(e)}`);
  if (!id) {
    console.log("\n読むだけで終わりました。1 件の計画を見るには --id <ID> を付けてください。");
    process.exit(0);
  }

  const plan = planBackfill({ manifest: first.meta.value, chunkPrefix, v1Entries: first.v1, v2Chunks: first.chunks, id });
  if (plan.status === "not-in-v1") throw new Error(`v1 に ${id} がありません（書きません）`);
  if (plan.status === "already") {
    console.log(`\n${id} は v2 にもうあります。何もしません。`);
    process.exit(0);
  }
  console.log(`\n足す予定: ${brief(plan.entry)}`);
  console.log(`入れる先: ${plan.chunkKey}（${plan.isNewChunk ? "新しいチャンク" : `今 ${plan.chunkValue.length - 1} 件 → ${plan.chunkValue.length} 件`}）`);
  console.log(`目次: ${JSON.stringify({ chunkCount: plan.nextManifest.chunkCount, totalCount: plan.nextManifest.totalCount, orderHead: plan.nextManifest.order.slice(0, 3) })}`);
  const names = nextNameChange(kind, plan, first.chunks, first.meta.value);
  console.log(`件数（totalCount）: 今 ${names.totalBefore} → 足したあと ${names.totalAfter}`);
  if (names.nextNameBefore) console.log(`POS の次の番号: 足さなければ ${names.nextNameBefore} → 足したあと ${names.nextNameAfter}（1 つ進みます）`);
  const clash = sameNameOthers(kind, plan.entry, first.chunks);
  if (clash.length) {
    console.log(`\n注意: v2 に同じ名前で ID がちがう記録が ${clash.length} 件あります（書きません。連絡帳へ）`);
    for (const e of clash) console.log(`  同じ名前: ${brief(e)}`);
    process.exit(2);
  }
  console.log("同じ名前で ID がちがう記録: v2 にはありません");
  if (!apply) {
    console.log("\n読むだけで終わりました（書き込みはしていません）。書くときは T さんの承認のあと、--apply を付けてもう一度。");
    process.exit(0);
  }

  // 書く直前に読み直す。目次・入れる先のチャンクが読んだときから変わっていたら書かない（backfill-plan.mjs の buildBackfillWrite）
  const metaNow = await readCell(metaKey);
  const chunkNow = await readCell(plan.chunkKey);
  const chunkBefore = first.chunks.find((c) => c.key === plan.chunkKey);
  const write = buildBackfillWrite({
    plan,
    ownerId: first.ownerId,
    namespace: NS,
    metaKey,
    first: { metaValue: first.meta.value, chunkValue: plan.isNewChunk ? null : chunkBefore?.value ?? null },
    now: { metaValue: metaNow.value, metaDigest: metaNow.digest, chunkValue: chunkNow.value, chunkDigest: chunkNow.digest },
  });
  if (!write.ok) throw new Error(write.reason);
  const d = await gql(
    `mutation HistoryBackfillSet($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { key } userErrors { field message code } } }`,
    { metafields: write.metafields },
  );
  const errs = d?.metafieldsSet?.userErrors ?? [];
  if (errs.length) throw new Error(`書けませんでした（何も変わっていません）: ${errs.map((x) => `${x.code ?? ""} ${x.message}`).join(" / ")}`);
  const after = await readAll();
  const found = after.chunks.some((c) => c.entries.some((e) => String(e?.id ?? "").trim() === id));
  console.log(`\n書きました: ${id} → ${plan.chunkKey}。読み直し: v2 に ${found ? "あります" : "ありません（連絡帳へ）"}。v1 は消していません。`);
} finally {
  await prisma.$disconnect();
}
