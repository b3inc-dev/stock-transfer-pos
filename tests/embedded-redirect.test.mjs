/* global globalThis */
// 料金プランの導線で shop・host が落ちて /auth/login の行き止まりにならないこと（App Store 審査 1.2.2 の差し戻し）。
// 1. 行き先を作る関数（appPathKeepingEmbeddedParams）
// 2. 親のレイアウトの門番: ページの読み込みで回すときも shop・host が残る
// 3. 公開用・未契約の店がアプリを開いたら、Shopify の料金プランの承認へ枠の外（_top）で送る
// 4. 管理画面のコードに、アプリ内へ行く素の <a href="/app..."> が無い
import assert from "node:assert/strict";
import process from "node:process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";
import { createServer } from "vite";
import { appPathKeepingEmbeddedParams, isDataRequestUrl } from "../app/utils/embedded-redirect.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOP = "review-store.myshopify.com";
const HOST = "YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUvcmV2aWV3LXN0b3Jl";
const EMBEDDED_QUERY = `?embedded=1&shop=${SHOP}&host=${HOST}&locale=ja&id_token=expired.jwt.value&hmac=abc&timestamp=1`;

describe("appPathKeepingEmbeddedParams", () => {
  test("shop・host・embedded・locale を引き継ぎ、id_token・hmac は引き継がない", () => {
    const out = new URL(appPathKeepingEmbeddedParams("/app/plan?required=settings", `https://pos-stock.example/app/settings${EMBEDDED_QUERY}`), "https://x.invalid");
    assert.equal(out.pathname, "/app/plan");
    assert.equal(out.searchParams.get("required"), "settings");
    assert.equal(out.searchParams.get("shop"), SHOP);
    assert.equal(out.searchParams.get("host"), HOST);
    assert.equal(out.searchParams.get("embedded"), "1");
    assert.equal(out.searchParams.get("locale"), "ja");
    assert.equal(out.searchParams.has("id_token"), false);
    assert.equal(out.searchParams.has("hmac"), false);
  });
  test("行き先がすでに持つ値は上書きしない", () => {
    const out = appPathKeepingEmbeddedParams("/app/plan?shop=other.myshopify.com", `https://pos-stock.example/app${EMBEDDED_QUERY}`);
    assert.match(out, /shop=other\.myshopify\.com/);
    assert.doesNotMatch(out, /review-store/);
  });
  test("検索条件の無いリクエストなら行き先そのまま", () => {
    assert.equal(appPathKeepingEmbeddedParams("/app/plan?mismatch=1", "https://pos-stock.example/app/settings"), "/app/plan?mismatch=1");
    assert.equal(appPathKeepingEmbeddedParams("/app/plan", "https://pos-stock.example/app/settings"), "/app/plan");
  });
  test("アプリの外（絶対 URL・// 始まり）は触らない", () => {
    assert.equal(appPathKeepingEmbeddedParams("https://admin.shopify.com/x", `https://pos-stock.example/app${EMBEDDED_QUERY}`), "https://admin.shopify.com/x");
    assert.equal(appPathKeepingEmbeddedParams("//evil.example/app", `https://pos-stock.example/app${EMBEDDED_QUERY}`), "//evil.example/app");
  });
  test("isDataRequestUrl は .data だけ true", () => {
    assert.equal(isDataRequestUrl("https://pos-stock.example/app.data?shop=x"), true);
    assert.equal(isDataRequestUrl("https://pos-stock.example/app?shop=x"), false);
  });
});

let vite, fixture, layout;
const savedEnv = {};
before(async () => {
  for (const k of ["APP_DISTRIBUTION", "CUSTOM_APP_STORE_IDS", "SHOPIFY_APP_HANDLE", "RESERVATIONS_ENABLED"]) savedEnv[k] = process.env[k];
  fixture = { subscriptions: [], graphqlMode: "ok", redirects: [] };
  fixture.admin = {
    async graphql() {
      if (fixture.graphqlMode === "throw") throw new Error("GraphQL network failure");
      return Response.json({ data: { shop: { plan: { partnerDevelopment: true } }, locations: { nodes: [{ id: "gid://shopify/Location/1" }] }, currentAppInstallation: { activeSubscriptions: fixture.subscriptions } } });
    },
  };
  // authenticate.admin の redirect の代わり。埋め込みのページの読み込みでは、ライブラリは App Bridge のページを投げる
  fixture.authRedirect = (url, init) => {
    fixture.redirects.push({ url, target: init?.target });
    throw new Response(null, { status: 200, headers: { "X-Test-Top-Redirect": url, "X-Test-Target": init?.target ?? "" } });
  };
  fixture.db = { stockReservationPrivacyRequest: { async count() { return 0; } }, stockReservation: { async count() { return 0; } } };
  globalThis.embeddedRedirectFixture = fixture;
  vite = await createServer({
    configFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
    plugins: [{
      name: "embedded-redirect-fixture",
      enforce: "pre",
      resolveId(id) {
        if (id === "../shopify.server") return "\0er-auth";
        if (id === "../db.server") return "\0er-db";
        if (/\.css$/.test(id)) return "\0er-css";
      },
      load(id) {
        if (id === "\0er-css") return "export default ''";
        if (id === "\0er-db") return "export default globalThis.embeddedRedirectFixture.db";
        if (id === "\0er-auth") return `export const authenticate = { admin: async () => ({ session: { shop: "${SHOP}" }, admin: globalThis.embeddedRedirectFixture.admin, redirect: (...a) => globalThis.embeddedRedirectFixture.authRedirect(...a) }) };`;
      },
    }],
  });
  layout = await vite.ssrLoadModule("/app/routes/app.tsx");
});
after(async () => {
  delete globalThis.embeddedRedirectFixture;
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await vite?.close();
});
beforeEach(() => {
  Object.assign(fixture, { subscriptions: [], graphqlMode: "ok", redirects: [] });
  process.env.APP_DISTRIBUTION = "public";
  delete process.env.CUSTOM_APP_STORE_IDS;
  delete process.env.SHOPIFY_APP_HANDLE;
  delete process.env.RESERVATIONS_ENABLED;
});

async function runLoader(pathAndQuery) {
  try {
    return await layout.loader({ request: new Request(`https://pos-stock.example${pathAndQuery}`) });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}
const LITE = [{ id: "gid://shopify/AppSubscription/1", name: "Lite - 3 locations", status: "ACTIVE", lineItems: [] }];

describe("親のレイアウトの門番: shop・host を落とさない", () => {
  test("未契約で設定をページの読み込みで開く → 料金プランへ回し、shop・host が残る", async () => {
    const res = await runLoader(`/app/settings${EMBEDDED_QUERY}`);
    assert.equal(res.status, 302);
    const loc = new URL(res.headers.get("Location"), "https://x.invalid");
    assert.equal(loc.pathname, "/app/plan");
    assert.equal(loc.searchParams.get("required"), "settings");
    assert.equal(loc.searchParams.get("shop"), SHOP);
    assert.equal(loc.searchParams.get("host"), HOST);
  });
  test("ロケーション数とプランが合わない → 料金プランへ回し、shop・host が残る", async () => {
    fixture.subscriptions = LITE;
    const original = fixture.admin.graphql;
    fixture.admin.graphql = async () => Response.json({ data: { shop: { plan: { partnerDevelopment: true } }, locations: { nodes: [1, 2, 3, 4].map((n) => ({ id: `gid://shopify/Location/${n}` })) }, currentAppInstallation: { activeSubscriptions: fixture.subscriptions } } });
    try {
      const res = await runLoader(`/app/settings${EMBEDDED_QUERY}`);
      assert.equal(res.status, 302);
      const loc = new URL(res.headers.get("Location"), "https://x.invalid");
      assert.equal(loc.searchParams.get("mismatch"), "1");
      assert.equal(loc.searchParams.get("shop"), SHOP);
    } finally {
      fixture.admin.graphql = original;
    }
  });
});

describe("公開用・未契約の店がアプリを開いたら Shopify の承認へ送る（入れ直したあとも）", () => {
  test("ホームのページの読み込み → admin.shopify.com の pricing_plans へ _top で送る", async () => {
    const res = await runLoader(`/app${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 1);
    assert.equal(fixture.redirects[0].target, "_top");
    assert.match(fixture.redirects[0].url, /^https:\/\/admin\.shopify\.com\/store\/review-store\/charges\/[^/]+\/pricing_plans$/);
    assert.equal(res.headers.get("X-Test-Target"), "_top");
  });
  test("画面の中の移動（.data）では送らない（ホームを開ける）", async () => {
    const res = await runLoader(`/app.data${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 0);
    assert.equal(res.data.shopPlan.plan, null);
  });
  test("料金プランの画面そのものは送らない", async () => {
    const res = await runLoader(`/app/plan${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 0);
    assert.equal(res.data.shopPlan.plan, null);
  });
  test("契約がある店は送らない", async () => {
    fixture.subscriptions = LITE;
    const res = await runLoader(`/app${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 0);
    assert.equal(res.data.shopPlan.plan, "lite");
  });
  test("契約を読めなかったとき（未契約と言えない）は送らない", async () => {
    fixture.graphqlMode = "throw";
    const res = await runLoader(`/app${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 0);
    assert.equal(res.data.shopPlan.planCheckFailed, true);
  });
  test("自社用は送らない", async () => {
    process.env.APP_DISTRIBUTION = "inhouse";
    const res = await runLoader(`/app${EMBEDDED_QUERY}`);
    assert.equal(fixture.redirects.length, 0);
    assert.equal(res.data.shopPlan.distribution, "inhouse");
  });
});

describe("管理画面のコードに、アプリ内へ行く素の <a> が無い", () => {
  test("app/ の .tsx に <a href=\"/app...\"> が無い（Link を使う）", () => {
    const hits = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".tsx")) {
          const src = readFileSync(p, "utf8");
          for (const m of src.matchAll(/<a\b[^>]*\bhref=(?:"\/app|\{`\/app|\{"\/app)/g)) hits.push(`${path.relative(root, p)}: ${m[0]}`);
        }
      }
    };
    walk(path.join(root, "app"));
    assert.deepEqual(hits, []);
  });
});
