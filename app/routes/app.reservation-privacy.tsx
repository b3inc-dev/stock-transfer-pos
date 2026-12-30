import { ReservationNav } from "../components/ReservationNav";
import { Suspense } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Await, Form, data, useActionData, useLoaderData, useNavigation } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { AdminBlock, BackAction, ConfirmAction, StatusBanner, SuccessToast } from "../components/admin-ui";
import { useI18n } from "../i18n/I18nProvider";

// サーバーは理由のコードを返し、画面で辞書の文にする（②-7）。知らないコードは削除の失敗の文。
type PrivacyError = "" | "stale" | "deleteFailed";
const PRIVACY_ERROR_KEYS: Record<Exclude<PrivacyError, "">, string> = {
  stale: "reservationPrivacy.error.stale",
  deleteFailed: "reservationPrivacy.error.deleteFailed",
};
const privacyErrorKey = (code: string) =>
  Object.hasOwn(PRIVACY_ERROR_KEYS, code) ? PRIVACY_ERROR_KEYS[code as keyof typeof PRIVACY_ERROR_KEYS] : "reservationPrivacy.error.deleteFailed";

// Mandatory privacy controls remain accessible without Pro or the reservation feature flag.
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const requests = db.stockReservationPrivacyRequest.findMany({ where: { shop: session.shop }, select: { id: true, createdAt: true }, orderBy: { createdAt: "desc" } });
  const ended = db.stockReservation.findMany({ where: { shop: session.shop, status: { in: ["sold", "cancelled", "failed"] }, anonymizedAt: null },
    select: { id: true, version: true, locationName: true }, orderBy: { createdAt: "asc" }, take: 25 });
  return data({ content: Promise.all([requests, ended]) }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  try {
    const result = await db.stockReservation.updateMany({ where: { shop: session.shop, id: String(form.get("id")), version: Number(form.get("version")),
      status: { in: ["sold", "cancelled", "failed"] }, anonymizedAt: null }, data: { customerId: null, guestName: null, contactPhone: null, requestHash: null, anonymizedAt: new Date(), version: { increment: 1 } } });
    if (!result.count) return data({ ok: false, error: "stale" as PrivacyError }, { status: 409 });
    return data({ ok: true, error: "" as PrivacyError, saved: Date.now() });
  } catch { return data({ ok: false, error: "deleteFailed" as PrivacyError }, { status: 500 }); }
}
export default function ReservationPrivacy() {
  const { content } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const { t, locale } = useI18n();
  return <s-page heading={t("reservationPrivacy.heading")}><BackAction to="/app/reservations" label={t("reservationSettings.back")} parent={t("reservationSettings.backParent")} /><div className="Admin-body"><ReservationNav selected="customers" />
    <SuccessToast message={result?.ok ? t("reservationPrivacy.deleted") : null} trigger={result} />
    <Suspense fallback={<p role="status">{t("reservationPrivacy.loading")}</p>}><Await resolve={content} errorElement={<StatusBanner tone="critical" heading={t("reservationPrivacy.loadFailed")}>{t("reservationPrivacy.loadFailedBody")}</StatusBanner>}>{([requests, ended]) => <>
      {result?.error ? <StatusBanner tone="critical" heading={t("reservationPrivacy.deleteFailedHeading")}>{t(privacyErrorKey(result.error))}</StatusBanner> : null}
      <AdminBlock wide title={t("reservationPrivacy.requestsTitle")} description={t("reservationPrivacy.requestsDescription")}>
        {!requests.length ? <p className="Admin-note">{t("reservationPrivacy.noRequests")}</p> : requests.map(entry => <Form reloadDocument method="post" action="/app/reservations/privacy" key={entry.id}><input type="hidden" name="id" value={entry.id} /><button type="submit" className="Admin-secondary">{t("reservationPrivacy.exportRequest", { date: new Date(entry.createdAt).toLocaleDateString(locale === "ja" ? "ja-JP" : "en-US") })}</button></Form>)}
      </AdminBlock>
      <AdminBlock wide title={t("reservationPrivacy.endedTitle")} description={t("reservationPrivacy.endedDescription")}>
        {!ended.length ? <p className="Admin-note">{t("reservationPrivacy.noEnded")}</p> : ended.map(row => <div key={row.id} className="Admin-control"><p>{t("reservationPrivacy.row", { id: row.id, location: row.locationName })}</p><ConfirmAction label={t("reservationPrivacy.delete")} heading={t("reservationPrivacy.deleteConfirm")} message={t("reservationPrivacy.deleteMessage")} fields={{ id: row.id, version: String(row.version) }} disabled={busy} /></div>)}
      </AdminBlock>
    </>}</Await></Suspense>
  </div></s-page>;
}
