/* global globalThis */
/**
 * POS の配送の受け取り（inventoryShipmentReceive）。入庫（stock-transfer-inbound）と
 * 出庫の「全部拒否で戻す」（stock-transfer-tile の ModalOutbound）で同じものを使う。
 * 設計: docs/IDEMPOTENT_MIGRATION.md 4.4（G・H）・3.3。3 段目。
 *
 * - `@idempotent(key: $idempotencyKey)` を付ける。キーの材料:
 *   - 操作の種類: 入庫 `inbound_receive`・出庫の全部拒否 `outbound_reject_all`
 *   - 操作の ID: 配送の ID + **伝票を読んだときの各明細の受け取り済み・拒否済みの数の指紋**
 *   - 段: `receive_v2`（reason 付き）・`receive_v2b`（reason なしで送り直す）・`receive_capped`（予定を超えた分を外して送り直す）・
 *     `reject`（不足分の拒否）。reason なしで送り直すときは `<段>_b`（`receive_v2` だけは `receive_v2b`）
 *   - チャンク: 250 件ずつ `i/n`
 *   - 回: 呼び出し側の回（`main`、在庫が無いと断られて有効化したあとは `ns1`）+（はっきり断られたあとは `.rejN`）+ `.` + **送る明細の指紋**
 * - 前は毎回まず `inventoryShipmentReceiveItems` を試していた（2026-01 に無い mutation で、毎回エラーになってから
 *   `inventoryShipmentReceive` に進んでいた）。その道は消した。
 * - 守りは足すだけ: 送る数は「受け取りたい数 − もう受け取った数」の差分（呼び出し側）、確定のあとの伝票の読み直しが
 *   終わるまでロックを外さない（receiveReloadGate.js）、履歴の appEventId（buildInboundReceiveLogAppEventId）はそのまま。
 *   キーは 24 時間しか効かない。
 *
 * 返事の扱い（3.3）:
 * - IDEMPOTENCY_CONCURRENT_REQUEST: 1 秒・2 秒・4 秒待って同じキーで送り直す（全部で 20 秒まで）。間に合わなければ
 *   ShipmentReceiveIdempotencyError（issue: "concurrent"）
 * - IDEMPOTENCY_KEY_PARAMETER_MISMATCH: 送り直さない。ShipmentReceiveIdempotencyError（issue: "mismatch"）
 *   どちらも「結果が分からない」。呼び出し側の「在庫が無い」「数が多すぎる」の見分けの文に当たらない文にしてある
 *
 * 250 件を超えるとき（チャンクが 2 つ以上）:
 * - 分ける前に明細を shipmentLineItemId の順に並べる。読んだ順が変わっても、チャンクの中身とキーが同じになる。
 * - 2 つ目以降のチャンクで失敗したら（断り・@idempotent の返事・例外のどれでも）、ShipmentReceivePartialError を投げる。
 *   前のチャンクはもう Shopify に入っているので、呼び出し側は「在庫が無い」「数が多すぎる」の代わりの道へ進んではいけない
 *   （段か回が違う新しいキーで 1 つ目のチャンクをもう一度送り、一部入庫だと二重に受け取られる）。
 *   文はその見分けの文に当たらない日本語だけにしてあり、元の失敗は cause に入れる。
 *   呼び出し側は、入った分（receivedItems）を履歴に残し、投げ直して伝票を読み直させる（receiveReloadGate.js）。
 *   docs/STATE_MACHINE.md §7「入庫の受け取りの 250 分割の途中失敗」。
 */
import { buildIdempotencyKey, formatIdempotencyChunk, uuidV5 } from "./idempotencyKey.js";

export const SHIPMENT_RECEIVE_LINE_ITEMS_MAX = 250;
export const INBOUND_RECEIVE_KIND = "inbound_receive";
export const OUTBOUND_REJECT_ALL_KIND = "outbound_reject_all";

export const SHIPMENT_RECEIVE_MUTATION = `#graphql
  mutation Receive($id: ID!, $lineItems: [InventoryShipmentReceiveItemInput!]!, $idempotencyKey: String!) {
    inventoryShipmentReceive(id: $id, lineItems: $lineItems) @idempotent(key: $idempotencyKey) {
      inventoryShipment { id status }
      userErrors { field message code }
    }
  }`;

const toInt = (v) => Math.max(0, Math.floor(Number(v || 0)));
const clip = (s) => String(s ?? "").trim().replace(/\|/g, "%7C");

/**
 * 伝票を読んだときの指紋。明細ごとに「ID:受け取り済み:拒否済み」を並べる（順番によらない）。
 * Shopify の明細（`acceptedQuantity`・`rejectedQuantity`）と画面の行（`alreadyAcceptedQty`・`alreadyRejectedQty`）の両方を読む。
 */
export function buildShipmentReadFingerprint(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((l) => {
      const id = clip(l?.shipmentLineItemId || l?.id || l?.lineItemId);
      if (!id) return null;
      const accepted = toInt(l?.alreadyAcceptedQty ?? l?.acceptedQuantity);
      const rejected = toInt(l?.alreadyRejectedQty ?? l?.rejectedQuantity);
      return `${id}:${accepted}:${rejected}`;
    })
    .filter(Boolean)
    .sort()
    .join(",");
}

/** 送る明細の指紋（ID:数:reason） */
export function buildReceiveItemsFingerprint(items) {
  return (Array.isArray(items) ? items : [])
    .map((x) => `${clip(x.shipmentLineItemId)}:${toInt(x.quantity)}:${clip(x.reason || "-")}`)
    .sort()
    .join(",");
}

/** 呼び出し元が操作を渡さなかったときの ID（呼ぶたびに違う。今と同じ動きで守りは増えない） */
export function newAdhocOperationId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return `adhoc-${c.randomUUID()}`;
  return `adhoc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** POS の今のストアの domain（無ければ unknown-shop） */
export function currentShopDomain() {
  try {
    // eslint-disable-next-line no-undef
    const s = typeof SHOPIFY !== "undefined" ? SHOPIFY : globalThis.shopify;
    const d = String(s?.session?.currentSession?.shopDomain || "").trim();
    return d || "unknown-shop";
  } catch {
    return "unknown-shop";
  }
}

/**
 * 1 回の受け取りの操作（キーの材料のうち、段・チャンク・回より前）。
 * @param {{ kind: string, shipmentId: string, readLines: Array<object>, shop?: string }} p
 */
export function buildShipmentReceiveOperation({ kind, shipmentId, readLines, shop }) {
  const fp = buildShipmentReadFingerprint(readLines);
  return {
    shop: clip(shop) || currentShopDomain(),
    kind,
    operationId: `${clip(shipmentId)}#${fp || "-"}`,
  };
}

/** キー（UUID v5） */
export function buildShipmentReceiveKey(op, { stage, chunk = "1/1", items, round = "main", rejections = 0 }) {
  const n = Math.max(0, Math.floor(Number(rejections) || 0));
  const base = `${clip(round) || "main"}${n > 0 ? `.rej${n}` : ""}`;
  return buildIdempotencyKey({
    shop: op.shop,
    kind: op.kind,
    operationId: op.operationId,
    stage,
    chunk,
    round: `${base}.${buildReceiveItemsFingerprint(items) || "-"}`,
  });
}

/**
 * はっきり断られた回数（同じ操作・段・チャンク・回・明細ごと）。#187 の見直しの P2・P3。
 * 同じキーで送り直すと Shopify が前の断りをそのまま返すことがあるので（設計 3 章）、断られるたびに回に `.rejN` を足す
 * （有効化の activateIdempotency.js と同じ）。はっきりした断りは何も書かれていないので、新しいキーで送っても二重にならない。
 * 通信の失敗・処理中・中身の違いでは増やさない（結果が分からないので同じキーのまま）。
 * 回数は POS の `SHOPIFY.storage`（＋ localStorage）にも保存し、拡張を開き直しても続きから数える（出庫のチェックポイントと同じ）。
 * 枠は材料の UUID v5（36 文字）で持つので、1 件は 80 バイトほど・500 件でも 40 KB ほど（POS の保存の 1 つの値の上限より十分小さい）。
 * キーは 24 時間しか効かないが、最後の断りのあとに送った `.rejN` のキーもしばらく効くので、48 時間より古い数えだけ捨てる。
 * 多くても 500 件まで（古いものから消す）。保存の読み書きが 2 秒で返らなければ待たずに進む（確定を止めない）。
 */
export const RECEIVE_REJECTIONS_STORAGE_KEY = "pos_stock_receive_rejections_v1";
const MAX_REMEMBERED_REJECTIONS = 500;
const REJECTION_TTL_MS = 48 * 60 * 60 * 1000;
const REJECTION_STORAGE_TIMEOUT_MS = 2000;

/** 保存の読み書きが返らないときに確定を止めない */
function withStorageTimeout(promise) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), REJECTION_STORAGE_TIMEOUT_MS);
    }),
  ]);
}
/** slot → { n, at } */
let receiveRejections = null;

async function rejectionStorageGet() {
  const SHOPIFY = globalThis?.shopify;
  try {
    if (SHOPIFY?.storage?.get) {
      const v = await withStorageTimeout(SHOPIFY.storage.get(RECEIVE_REJECTIONS_STORAGE_KEY));
      if (v != null && v !== "") return v;
    }
  } catch (_) {
    // 読めなければ localStorage を見る
  }
  try {
    const raw = globalThis?.localStorage?.getItem?.(RECEIVE_REJECTIONS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function rejectionStorageSet(value) {
  const SHOPIFY = globalThis?.shopify;
  try {
    if (SHOPIFY?.storage?.set) await withStorageTimeout(SHOPIFY.storage.set(RECEIVE_REJECTIONS_STORAGE_KEY, value));
  } catch (_) {
    // 保存できなくても、画面にいる間は覚えている
  }
  try {
    globalThis?.localStorage?.setItem?.(RECEIVE_REJECTIONS_STORAGE_KEY, JSON.stringify(value));
  } catch (_) {
    // 同上
  }
}

async function loadRejections() {
  if (receiveRejections) return receiveRejections;
  const map = new Map();
  const saved = await rejectionStorageGet();
  const now = Date.now();
  const entries = Array.isArray(saved?.entries) ? saved.entries : [];
  for (const e of entries) {
    const slot = typeof e?.[0] === "string" ? e[0] : null;
    const n = Math.floor(Number(e?.[1]?.n) || 0);
    const at = Number(e?.[1]?.at) || 0;
    if (slot && n > 0 && now - at < REJECTION_TTL_MS) map.set(slot, { n, at });
  }
  // 読んでいる間にほかの呼び出しが入れていたら、そちらを残す
  if (!receiveRejections) receiveRejections = map;
  return receiveRejections;
}

/** 枠: 材料（shop・種類・操作・段・チャンク・回・明細の指紋）の UUID v5。保存の大きさを明細の数によらず一定にする */
export function buildReceiveRejectionSlot(op, { stage, chunk, items, round }) {
  return uuidV5(["rej1", op.shop, op.kind, op.operationId, stage, chunk, clip(round) || "main", buildReceiveItemsFingerprint(items) || "-"].join("|"));
}
const rejectionSlot = buildReceiveRejectionSlot;

async function rejectionsFor(op, parts) {
  const map = await loadRejections();
  const e = map.get(rejectionSlot(op, parts));
  if (!e) return 0;
  if (Date.now() - e.at >= REJECTION_TTL_MS) return 0;
  return e.n;
}

async function noteRejection(op, parts) {
  const map = await loadRejections();
  const slot = rejectionSlot(op, parts);
  const prev = map.get(slot);
  const n = (prev && Date.now() - prev.at < REJECTION_TTL_MS ? prev.n : 0) + 1;
  map.delete(slot); // 新しい順に並べ直す（古いものから消す）
  map.set(slot, { n, at: Date.now() });
  while (map.size > MAX_REMEMBERED_REJECTIONS) map.delete(map.keys().next().value);
  // 店員が押し直す前に保存し終える
  await rejectionStorageSet({ v: 1, entries: [...map.entries()] });
}

/** 試験用: 覚えている断りの回数を消す */
export function resetShipmentReceiveRejectionsForTest() {
  receiveRejections = null;
}

/** はっきりした断り（userErrors）で投げられたか。sendOne が印を付ける */
export function isShipmentReceiveRejection(e) {
  return Boolean(e && e.shipmentReceiveRejected === true);
}

export class ShipmentReceiveIdempotencyError extends Error {
  constructor(issue, detail) {
    super(
      issue === "mismatch"
        ? `入庫の結果を確かめられませんでした（IDEMPOTENCY_KEY_PARAMETER_MISMATCH）。Shopify の管理画面で、この配送の受け取った数を確かめてください。${detail ? ` ${detail}` : ""}`
        : `前の確定がまだ処理中です（IDEMPOTENCY_CONCURRENT_REQUEST）。少し待ってから伝票を読み直してください。${detail ? ` ${detail}` : ""}`
    );
    this.name = "ShipmentReceiveIdempotencyError";
    this.idempotencyIssue = issue;
  }
}

/**
 * 250 件ずつのうち、2 つ目以降のチャンクで失敗した（前のチャンクはもう入っている）。
 * message は入庫の画面の見分けの文（「在庫が無い」「数が多すぎる」）に当たらない日本語だけにする。元の失敗は cause。
 */
export class ShipmentReceivePartialError extends Error {
  /**
   * @param {{ completedChunks: number, totalChunks: number, receivedItems: Array<{shipmentLineItemId: string, quantity: number, reason?: string}>, cause?: unknown }} p
   */
  constructor({ completedChunks, totalChunks, receivedItems, cause }) {
    super(
      `入庫の一部だけが入りました（${totalChunks} 回に分けて送るうち ${completedChunks} 回目まで）。` +
        "残りは入っていません。二重にならないよう伝票を読み直してから、受け取った数を確かめて、もう一度確定してください。"
    );
    this.name = "ShipmentReceivePartialError";
    this.completedChunks = completedChunks;
    this.totalChunks = totalChunks;
    this.receivedItems = Array.isArray(receivedItems) ? receivedItems : [];
    this.cause = cause;
    this.causeMessage = String(cause?.message ?? cause ?? "");
    if (cause instanceof ShipmentReceiveIdempotencyError) this.idempotencyIssue = cause.idempotencyIssue;
  }
}

/** 拡張ごとに別に束ねられても見分けられるよう、名前でも見る */
export function isShipmentReceivePartialError(e) {
  return e instanceof ShipmentReceivePartialError || e?.name === "ShipmentReceivePartialError";
}

/** userErrors（と、投げられた文）に @idempotent の返事があるか。中身の違いを先に見る */
export function classifyReceiveIdempotencyIssue(userErrors, thrownMessage) {
  const texts = [
    ...(Array.isArray(userErrors) ? userErrors : []).map((e) => `${e?.code ?? ""} ${e?.message ?? ""}`),
    String(thrownMessage ?? ""),
  ].join("\n");
  if (/IDEMPOTENCY_KEY_PARAMETER_MISMATCH|same idempotency key (cannot be|was) used with different/i.test(texts)) return "mismatch";
  if (/IDEMPOTENCY_CONCURRENT_REQUEST|request is currently in progress|another request with the same idempotency key/i.test(texts)) {
    return "concurrent";
  }
  return null;
}

function defaultAssertNoUserErrors(payload, label) {
  const errs = payload?.userErrors ?? [];
  if (!Array.isArray(errs) || errs.length === 0) return;
  const msg = errs.map((e) => e?.message).filter(Boolean).join(" / ");
  throw new Error(`${label} failed: ${msg || JSON.stringify(errs)}`);
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 1 チャンクを送る（処理中なら待って同じキーで送り直す）。
 * 投げる: はっきりした断り（userErrors）は今までと同じ形の Error、@idempotent の返事は ShipmentReceiveIdempotencyError。
 */
async function sendOne({ adminGraphql, assertNoUserErrors, shipmentId, lineItems, key, delaysMs, budgetMs, startedAt }) {
  for (let attempt = 0; ; attempt++) {
    let payload;
    try {
      const d = await adminGraphql(SHIPMENT_RECEIVE_MUTATION, { id: shipmentId, lineItems, idempotencyKey: key });
      payload = d?.inventoryShipmentReceive;
    } catch (e) {
      const issue = classifyReceiveIdempotencyIssue(null, e?.message ?? e);
      if (issue === "mismatch") throw new ShipmentReceiveIdempotencyError("mismatch");
      if (issue !== "concurrent") throw e;
      payload = { userErrors: [{ code: "IDEMPOTENCY_CONCURRENT_REQUEST", message: String(e?.message ?? e) }] };
    }
    const issue = classifyReceiveIdempotencyIssue(payload?.userErrors, "");
    if (issue === "mismatch") throw new ShipmentReceiveIdempotencyError("mismatch");
    if (issue === "concurrent") {
      const waitMs = delaysMs[attempt];
      if (waitMs == null || Date.now() - startedAt + waitMs > budgetMs) throw new ShipmentReceiveIdempotencyError("concurrent");
      await delay(waitMs);
      continue;
    }
    const hasUserErrors = Array.isArray(payload?.userErrors) && payload.userErrors.length > 0;
    try {
      assertNoUserErrors(payload, "inventoryShipmentReceive");
    } catch (e) {
      if (hasUserErrors && e && typeof e === "object") e.shipmentReceiveRejected = true;
      throw e;
    }
    return payload?.inventoryShipment ?? null;
  }
}

function noReasonStage(stage) {
  return stage === "receive_v2" ? "receive_v2b" : `${stage}_b`;
}

/**
 * 配送の受け取り（@idempotent 付き）。
 * @param {object} p
 * @param {Function} p.adminGraphql (query, variables) => data。userErrors は data に入って返り、トップの errors は投げる
 * @param {Function} [p.assertNoUserErrors]
 * @param {string} p.shipmentId
 * @param {Array<{shipmentLineItemId?: string, id?: string, lineItemId?: string, quantity: number, reason?: string}>} p.items
 * @param {{ shop: string, kind: string, operationId: string }} [p.op] buildShipmentReceiveOperation の結果。無ければ呼ぶたびに新しい ID
 * @param {string} [p.stage] 既定 `receive_v2`
 * @param {string} [p.round] 既定 `main`。在庫が無いと断られて有効化したあとは `ns1`
 */
export async function receiveShipmentIdempotent({
  adminGraphql,
  assertNoUserErrors = defaultAssertNoUserErrors,
  shipmentId,
  items,
  op,
  stage = "receive_v2",
  round = "main",
  concurrentDelaysMs = [1000, 2000, 4000],
  budgetMs = 20000,
}) {
  const clean = (items || [])
    .map((x) => ({
      shipmentLineItemId: x.shipmentLineItemId || x.id || x.lineItemId || null,
      quantity: Number(x.quantity || 0),
      // 新しめのスキーマでは reason が必須になる場合があるため保険（ACCEPTED / REJECTED）
      reason: String(x.reason || "ACCEPTED").trim().toUpperCase(),
    }))
    .filter((x) => x.shipmentLineItemId && x.quantity > 0)
    // チャンクに分ける前に並べる（読んだ順が変わっても、チャンクの中身とキーが同じになる）
    .sort((a, b) => compareText(a.shipmentLineItemId, b.shipmentLineItemId) || compareText(a.reason, b.reason) || a.quantity - b.quantity);
  if (clean.length === 0) return null;

  const operation = op ?? { shop: currentShopDomain(), kind: INBOUND_RECEIVE_KIND, operationId: newAdhocOperationId() };
  const total = Math.ceil(clean.length / SHIPMENT_RECEIVE_LINE_ITEMS_MAX);
  const startedAt = Date.now();
  let last = null;
  /** もう入ったチャンクの明細（2 つ目以降で失敗したとき、呼び出し側が履歴に残す） */
  const received = [];
  for (let ci = 0; ci < total; ci++) {
    const slice = clean.slice(ci * SHIPMENT_RECEIVE_LINE_ITEMS_MAX, (ci + 1) * SHIPMENT_RECEIVE_LINE_ITEMS_MAX);
    const chunk = formatIdempotencyChunk(ci, total);
    const common = { adminGraphql, assertNoUserErrors, shipmentId, delaysMs: concurrentDelaysMs, budgetMs, startedAt };
    try {
      const mainParts = { stage, chunk, items: slice, round };
      try {
        last = await sendOneCounting(operation, mainParts, { ...common, lineItems: slice });
      } catch (e) {
        // reason が未対応の API の版なら、reason 無しで送り直す（中身が違うので段を分ける）
        const msg = String(e?.message ?? e);
        if (!(e instanceof ShipmentReceiveIdempotencyError) && /reason/i.test(msg) && /(not defined by type|Unknown field|invalid)/i.test(msg)) {
          const noReason = slice.map(({ shipmentLineItemId, quantity }) => ({ shipmentLineItemId, quantity }));
          last = await sendOneCounting(operation, { stage: noReasonStage(stage), chunk, items: noReason, round }, { ...common, lineItems: noReason });
        } else {
          throw e;
        }
      }
    } catch (e) {
      // 1 つ目のチャンクの失敗は今までどおり（まだ何も入っていないので、呼び出し側の代わりの道へ進んでよい）
      if (ci === 0) throw e;
      // 2 つ目以降: 前のチャンクはもう入っている。代わりの道へ進ませない別のエラーにする
      throw new ShipmentReceivePartialError({ completedChunks: ci, totalChunks: total, receivedItems: received.slice(), cause: e });
    }
    for (const x of slice) received.push({ ...x });
  }
  return last;
}

/** 断られた回数を回に足して送り、はっきり断られたら回数を増やす */
async function sendOneCounting(operation, parts, args) {
  const key = buildShipmentReceiveKey(operation, { ...parts, rejections: await rejectionsFor(operation, parts) });
  try {
    return await sendOne({ ...args, key });
  } catch (e) {
    if (isShipmentReceiveRejection(e)) await noteRejection(operation, parts);
    throw e;
  }
}

function compareText(a, b) {
  const x = String(a ?? "");
  const y = String(b ?? "");
  return x < y ? -1 : x > y ? 1 : 0;
}
