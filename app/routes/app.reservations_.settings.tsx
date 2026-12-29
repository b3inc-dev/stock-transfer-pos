import { useState } from "react";
import { ReservationNav } from "../components/ReservationNav";
import { ReservationScopeAccess } from "../components/ReservationScopeAccess";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Form, data, useActionData, useLoaderData, useNavigation } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { adminPlanRedirect } from "../utils/plan-gate.server";
import { reservationsEnabled } from "../utils/reservations.server";
import { AdminBlock, BackAction, SaveBar, StatusBanner, UnitInput } from "../components/admin-ui";
import { useI18n } from "../i18n/I18nProvider";

// 失敗は文でなく理由のコードで返し、画面で言語に合わせて出す（i18n ②-5）
type SettingsError = "" | "invalidDays" | "saveFailed";
// コードを足したらここにも足さないと型で止まる（#212 見直し P3）
const SETTINGS_ERROR_KEYS: Record<Exclude<SettingsError, "">, string> = {
  invalidDays: "reservationSettings.error.invalidDays",
  saveFailed: "reservationSettings.error.saveFailed",
};
const settingsErrorKey = (code: string) =>
  Object.hasOwn(SETTINGS_ERROR_KEYS, code) ? SETTINGS_ERROR_KEYS[code as keyof typeof SETTINGS_ERROR_KEYS] : "reservationSettings.error.saveFailed";

export async function loader({ request }: LoaderFunctionArgs) {
  if (!reservationsEnabled()) throw new Response("Not found", { status: 404 });
  const { session } = await authenticate.admin(request);
  const settings = await db.stockReservationSettings.findUnique({ where: { shop: session.shop } });
  return data({ days: settings?.days ?? 7 }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function action({ request }: ActionFunctionArgs) {
  if (!reservationsEnabled()) throw new Response("Not found", { status: 404 });
  const { admin, session } = await authenticate.admin(request);
  const blocked = await adminPlanRedirect(request, admin, session.shop, "reservation");
  if (blocked) return blocked;
  const form = await request.formData();
  const days = Number(form.get("days"));
  if (!Number.isInteger(days) || days < 1 || days > 365) return data({ ok: false, error: "invalidDays" as SettingsError, saved: 0 }, { status: 400 });
  try {
    await db.stockReservationSettings.upsert({ where: { shop: session.shop }, create: { shop: session.shop, days }, update: { days } });
    return data({ ok: true, error: "" as SettingsError, saved: Date.now() });
  } catch { return data({ ok: false, error: "saveFailed" as SettingsError, saved: 0 }, { status: 500 }); }
}
export default function ReservationSettings() {
  const { days } = useLoaderData<typeof loader>();
  const [scopeError, setScopeError] = useState("");
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const { t } = useI18n();
  // 知らないコードは保存の失敗の文にする（キーの名前を出さない・#211 見直し P3）
  const resultError = result?.error ? t(settingsErrorKey(result.error)) : "";
  return <s-page heading={t("reservationSettings.heading")}><BackAction to="/app/reservations" label={t("reservationSettings.back")} parent={t("reservationSettings.backParent")} /><div className="Admin-body"><ReservationNav selected="settings" /><ReservationScopeAccess onError={setScopeError} />
    {resultError || scopeError ? <StatusBanner tone="critical" heading={t("reservationSettings.errorHeading")}>{resultError || scopeError}</StatusBanner> : null}
    <Form method="post"><SaveBar status={result?.ok ? result.saved : undefined} failed={result?.ok === false} />
      <AdminBlock title={t("reservationSettings.blockTitle")} description={t("reservationSettings.blockDescription")}>
        <UnitInput label={t("reservationSettings.daysLabel")} unit={t("reservationSettings.daysUnit")} name="days" type="number" min={1} max={365} step={1} defaultValue={days} required disabled={busy} />
      </AdminBlock>
    </Form>
  </div></s-page>;
}
