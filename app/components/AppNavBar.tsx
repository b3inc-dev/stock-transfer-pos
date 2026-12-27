/**
 * 管理画面用の常時表示ナビゲーション（POS Receipt と同様）。
 * s-app-nav が表示されない環境でもメニューを提供する。
 * 見た目は共通の部品（admin-ui.tsx の AppNavBarView）。選択中は灰色の角丸、スマホは1行の横スライド（UI ルール v1.1 3章）。
 * 共通の CSS（AdminStyle）は、レイアウトで1回だけ描かれるこのメニューと一緒に描く（13章）。
 */
import { useLocation } from "react-router";
import { AdminStyle, AppNavBarView } from "./admin-ui";
import type { ShopPlan } from "../utils/shop-plan.server";
import { useI18n } from "../i18n/I18nProvider";

type AppNavBarProps = {
  shopPlan: ShopPlan;
  showReservations?: boolean;
  showOutboundRequests?: boolean;
  showReservationPrivacy?: boolean;
};

export function AppNavBar({ shopPlan, showReservations, showReservationPrivacy, showOutboundRequests }: AppNavBarProps) {
  const location = useLocation();
  const { t } = useI18n();
  const search = location.search || "";
  const { features, distribution } = shopPlan;

  const items: { path: string; label: string; match?: string[] }[] = [{ path: "/app", label: t("nav.home") }];
  if (features.settings) {
    items.push({ path: "/app/settings", label: t("nav.settings") });
  }
  if (features.inventoryInfo) {
    items.push({ path: "/app/inventory-info", label: t("nav.inventoryInfo") });
  }
  if (features.history) {
    items.push({ path: "/app/history", label: t("nav.history") });
  }
  if (showOutboundRequests && features.outboundRequest) items.push({ path: "/app/outbound-requests", label: t("nav.outboundRequests") });
  if (features.purchase) {
    items.push({ path: "/app/purchase", label: t("nav.purchase") });
  }
  if (features.order) {
    items.push({ path: "/app/order", label: t("nav.order") });
  }
  if (features.loss) {
    items.push({ path: "/app/loss", label: t("nav.loss") });
  }
  if (features.stocktake) {
    items.push({ path: "/app/inventory-count", label: t("nav.stocktake") });
  }
  if (features.adjustment) {
    items.push({ path: "/app/adjustment", label: t("nav.adjustment") });
  }
  if ((showReservations && features.reservation) || showReservationPrivacy) items.push({ path: showReservations && features.reservation ? "/app/reservations" : "/app/reservations/customer-data", label: t("nav.reservations"), match: ["/app/reservations", "/app/reservation-privacy"] });
  if ((showReservations && features.reservation) || (showOutboundRequests && features.outboundRequest)) items.push({ path: "/app/receipts", label: t("nav.receipts") });
  if (distribution === "public") {
    items.push({ path: "/app/plan", label: t("nav.plan") });
  }

  return (
    <>
      <AdminStyle />
      <AppNavBarView items={items} pathname={location.pathname} search={search} />
    </>
  );
}

/**
 * Shopify 管理画面の左のメニュー（App Bridge の s-app-nav）。言語の入れ物の中で t() を使えるよう、app.tsx から移した。
 * 並びは前と同じ（ここでは「取置」が「調整」の前）。
 */
export function AppSideNav({ shopPlan, showReservations, showReservationPrivacy, showOutboundRequests }: AppNavBarProps) {
  const { t } = useI18n();
  const { features, distribution } = shopPlan;
  return (
    <s-app-nav>
      {/* @ts-expect-error s-link の rel は型に無い（App Bridge ではホームの印） */}
      <s-link href="/app" rel="home">{t("nav.home")}</s-link>
      {features.settings && <s-link href="/app/settings">{t("nav.settings")}</s-link>}
      {features.inventoryInfo && <s-link href="/app/inventory-info">{t("nav.inventoryInfo")}</s-link>}
      {features.history && <s-link href="/app/history">{t("nav.history")}</s-link>}
      {showOutboundRequests && features.outboundRequest && <s-link href="/app/outbound-requests">{t("nav.outboundRequests")}</s-link>}
      {features.purchase && <s-link href="/app/purchase">{t("nav.purchase")}</s-link>}
      {features.order && <s-link href="/app/order">{t("nav.order")}</s-link>}
      {features.loss && <s-link href="/app/loss">{t("nav.loss")}</s-link>}
      {features.stocktake && <s-link href="/app/inventory-count">{t("nav.stocktake")}</s-link>}
      {((showReservations && features.reservation) || showReservationPrivacy) && <s-link href={showReservations && features.reservation ? "/app/reservations" : "/app/reservations/customer-data"}>{t("nav.reservations")}</s-link>}
      {features.adjustment && <s-link href="/app/adjustment">{t("nav.adjustment")}</s-link>}
      {((showReservations && features.reservation) || (showOutboundRequests && features.outboundRequest)) && <s-link href="/app/receipts">{t("nav.receipts")}</s-link>}
      {distribution === "public" && <s-link href="/app/plan">{t("nav.plan")}</s-link>}
    </s-app-nav>
  );
}
