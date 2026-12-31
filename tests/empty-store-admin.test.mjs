/* global globalThis */
// 初めて入れたばかりの空の店（審査の店と同じ形）で、管理画面の設定・料金プラン・親のレイアウトが 500 にならないことを確かめる。
// App Store 審査 2.1.1（設定を開くと 500）の再発を防ぐための試験。Shopify と DB は偽物にし、loader と画面の描画（SSR）を通す。
import assert from "node:assert/strict";
import process from "node:process";
import { after, before, beforeEach, describe, test } from "node:test";
import { createServer } from "vite";

const SHOP = "empty-review.myshopify.com";
const ONE_LOCATION = [{ id: "gid://shopify/Location/1", name: "Shop location" }];
let vite, fixture, settingsPage, planPage, layout, render;
const savedEnv = {};

function resetFixture() {
  Object.assign(fixture, {
    locations: ONE_LOCATION,
    metafield: null,
    subscriptions: [],
    graphqlMode: "ok", // ok | errors | throw | empty
    queries: [],
  });
}

before(async () => {
  for (const k of ["APP_DISTRIBUTION", "CUSTOM_APP_STORE_IDS", "ENABLE_PLAN_DEBUG", "SHOPIFY_API_KEY", "SHOPIFY_APP_HANDLE", "RESERVATIONS_ENABLED"]) savedEnv[k] = process.env[k];
  fixture = {};
  resetFixture();
  fixture.admin = {
    async graphql(query) {
      fixture.queries.push(query);
      if (fixture.graphqlMode === "throw") throw new Error("GraphQL network failure");
      if (fixture.graphqlMode === "errors") return Response.json({ errors: [{ message: "Access denied" }] });
      if (fixture.graphqlMode === "empty") return new Response("");
      return Response.json({
        data: {
          shop: { plan: { partnerDevelopment: true } },
          locations: { nodes: fixture.locations },
          currentAppInstallation: { id: "gid://shopify/AppInstallation/1", metafield: fixture.metafield, activeSubscriptions: fixture.subscriptions },
        },
      });
    },
  };
  fixture.db = {
    stockReservationPrivacyRequest: { async count() { return 0; } },
    stockReservation: { async count() { return 0; } },
  };
  globalThis.emptyStoreFixture = fixture;
  vite = await createServer({
    configFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
    plugins: [{
      name: "empty-store-fixture",
      enforce: "pre",
      resolveId(id) {
        if (id === "../shopify.server") return "\0empty-auth";
        if (id === "../db.server") return "\0empty-db";
        if (id === "virtual:empty-store-render") return "\0empty-render";
        if (/\.css$/.test(id)) return "\0empty-css";
      },
      load(id) {
        if (id === "\0empty-css") return "export default ''";
        if (id === "\0empty-db") return "export default globalThis.emptyStoreFixture.db";
        if (id === "\0empty-auth") {
          return "export const authenticate = { admin: async () => ({ session: { shop: '" + SHOP + "' }, admin: globalThis.emptyStoreFixture.admin, redirect: (url, init) => new Response(null, { status: 302, headers: { Location: url, 'X-Target': init?.target ?? '' } }) }) };";
        }
        if (id === "\0empty-render") {
          return `import React from "react"; import { renderToString } from "react-dom/server"; import * as RR from "react-router";
export async function render(Component, path, loaderData) {
  const routes = [{ id: "page", path: new URL(path, "https://app.invalid").pathname, Component, loader: () => loaderData }];
  const handler = RR.createStaticHandler(routes);
  const context = await handler.query(new Request(new URL(path, "https://app.invalid")));
  const router = RR.createStaticRouter(handler.dataRoutes, context);
  return { errors: context.errors, html: renderToString(React.createElement(RR.StaticRouterProvider, { router, context })) };
}`;
        }
      },
    }],
  });
  settingsPage = await vite.ssrLoadModule("/app/routes/app.settings.tsx");
  planPage = await vite.ssrLoadModule("/app/routes/app.plan.tsx");
  layout = await vite.ssrLoadModule("/app/routes/app.tsx");
  ({ render } = await vite.ssrLoadModule("virtual:empty-store-render"));
});

after(async () => {
  delete globalThis.emptyStoreFixture;
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await vite?.close();
});

beforeEach(() => {
  resetFixture();
  process.env.APP_DISTRIBUTION = "public";
  delete process.env.CUSTOM_APP_STORE_IDS;
  delete process.env.ENABLE_PLAN_DEBUG;
  delete process.env.SHOPIFY_APP_HANDLE;
  delete process.env.RESERVATIONS_ENABLED;
});

const request = (path) => new Request(`https://pos-stock.example${path}`);

async function renderOk(Component, path, loaderData) {
  const { errors, html } = await render(Component, path, loaderData);
  assert.equal(errors, null, JSON.stringify(errors));
  assert.ok(html.length > 200, "画面が描画される");
  return html;
}

describe("設定（/app/settings）: 空の店でも 500 にならない", () => {
  const cases = [
    ["ロケーション 1 つ・設定がまだ無い（入れた直後）", () => {}],
    ["ロケーション 0 個", () => { fixture.locations = []; }],
    ["保存された設定が壊れている", () => { fixture.metafield = { value: "{broken" }; }],
    ["保存された設定がほぼ空（version だけ）", () => { fixture.metafield = { value: '{"version":1}' }; }],
    ["GraphQL がエラーを返す", () => { fixture.graphqlMode = "errors"; }],
    ["GraphQL の通信が失敗する", () => { fixture.graphqlMode = "throw"; }],
    ["GraphQL の応答が空", () => { fixture.graphqlMode = "empty"; }],
  ];
  for (const [name, setup] of cases) {
    test(name, async () => {
      setup();
      const result = await settingsPage.loader({ request: request("/app/settings") });
      assert.ok(result?.data?.settings, "既定の設定が返る");
      assert.ok(Array.isArray(result.data.locations));
      await renderOk(settingsPage.default, "/app/settings", result.data);
    });
  }
});

describe("料金プラン（/app/plan）: 未契約・読めないときでも 500 にならない", () => {
  test("未契約の空の店: 画面が開き、プラン選択は admin.shopify.com の料金ページへ枠の外で開く", async () => {
    const result = await planPage.loader({ request: request("/app/plan") });
    assert.equal(result.data.shopPlan.plan, null);
    assert.equal(result.data.shopPlan.planCheckFailed, undefined);
    assert.match(result.data.pricingPlansUrl, /^https:\/\/admin\.shopify\.com\/store\/empty-review\/charges\/[^/]+\/pricing_plans$/);
    const html = await renderOk(planPage.default, "/app/plan", result.data);
    assert.match(html, /target="_top"/);
    assert.doesNotMatch(html, /myshopify\.com\/admin|accounts\.shopify\.com/);
  });
  for (const mode of ["throw", "errors", "empty"]) {
    test(`契約を読めない（GraphQL: ${mode}）: 「確認できませんでした」を出して開く`, async () => {
      fixture.graphqlMode = mode;
      const result = await planPage.loader({ request: request("/app/plan") });
      assert.equal(result.data.shopPlan.planCheckFailed, true);
      const html = await renderOk(planPage.default, "/app/plan", result.data);
      assert.match(html, /契約の状態を確認できませんでした/);
    });
  }
});

describe("親のレイアウト（/app）: 空の店でも 500 にならない", () => {
  test("未契約の店のホームは開ける", async () => {
    const result = await layout.loader({ request: request("/app") });
    assert.equal(result.data.shopPlan.plan, null);
  });
  test("未契約の店で設定を開くと、500 ではなく料金プランへ回す", async () => {
    const result = await layout.loader({ request: request("/app/settings") });
    assert.ok(result instanceof Response);
    assert.equal(result.status, 302);
    assert.match(result.headers.get("Location"), /\/app\/plan\?required=settings/);
  });
  test("契約を読めない（GraphQL の通信失敗）ときも、500 ではなく料金プランへ回す", async () => {
    fixture.graphqlMode = "throw";
    const result = await layout.loader({ request: request("/app/settings") });
    assert.ok(result instanceof Response);
    assert.equal(result.status, 302);
  });
  test("Lite 契約・ロケーション 0 個でも設定は開ける", async () => {
    fixture.locations = [];
    fixture.subscriptions = [{ id: "gid://shopify/AppSubscription/1", name: "Lite - 3 locations", status: "ACTIVE", lineItems: [] }];
    const result = await layout.loader({ request: request("/app/settings") });
    assert.ok(!(result instanceof Response), "回されない");
    assert.equal(result.data.shopPlan.plan, "lite");
    assert.equal(result.data.shopPlan.features.settings, true);
  });
});
