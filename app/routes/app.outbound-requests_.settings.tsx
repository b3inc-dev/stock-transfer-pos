import { useEffect, useState } from "react";
import { Form, data, useActionData, useLoaderData, useNavigation } from "react-router";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { outboundAdmin } from "../utils/outbound-request-admin.server";
import { getRequestPolicy, saveRequestPolicy } from "../utils/outbound-requests.server";
import { AdminBlock, BackAction, SaveBar, StatusBanner, SuccessToast, SecondaryLink } from "../components/admin-ui";
import { OutboundRequestNav } from "../components/outbound-request-ui";
import { requestReturnTo } from "../utils/outbound-request-view";
import { useI18n } from "../i18n/I18nProvider";

// サーバーは理由のコードを返し、画面で辞書の文にする（i18n ②-9）。知らないコードは保存の失敗の文。
type PolicyError = "" | "stale" | "invalid" | "saveFailed";
const POLICY_ERROR_KEYS: Record<Exclude<PolicyError, "">, string> = {
  stale: "outboundRequestSettings.error.stale",
  invalid: "outboundRequestSettings.error.invalid",
  saveFailed: "outboundRequestSettings.error.saveFailed",
};
const policyErrorKey = (code: string) =>
  Object.hasOwn(POLICY_ERROR_KEYS, code) ? POLICY_ERROR_KEYS[code as keyof typeof POLICY_ERROR_KEYS] : "outboundRequestSettings.error.saveFailed";
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await outboundAdmin(request);
  return { ...await getRequestPolicy(session.shop), returnTo: requestReturnTo(new URL(request.url).searchParams.get("returnTo")) };
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await outboundAdmin(request), form = await request.formData();
  try {
    const current = await getRequestPolicy(session.shop);
    await saveRequestPolicy(session.shop, Number(form.get("version")), { ...current.policy, allowUnder: form.get("allowUnder") === "1", allowOver: form.get("allowOver") === "1", allowExtra: form.get("allowExtra") === "1", underReason: form.get("underReason"), overReason: form.get("overReason"), extraReason: form.get("extraReason") });
    return data({ ok: true, error: "" as PolicyError, saved: Date.now() });
  } catch (error) {
    // 版がずれたとき（saveRequestPolicy の 409）は「読み直して」、形のおかしい入力（normalizeOutboundRequestPolicy）は
    // 「理由の設定を確認」、ほかは保存の失敗の文（#215 見直し P3）。この画面が送る形で起きうる検査は理由の選択だけ。
    const detail = error instanceof Error ? (error as Error & { status?: number; code?: string }) : null;
    const code: PolicyError = detail?.status === 409 ? "stale" : detail?.code === "OUTBOUND_VALIDATION" ? "invalid" : "saveFailed";
    return data({ ok: false, error: code, saved: 0 }, { status: 409 });
  }
}
export default function RequestSettings() {
  const loaded = useLoaderData<typeof loader>(), result = useActionData<typeof action>(), busy = useNavigation().state !== "idle";
  const [{ policy, version }, setSaved] = useState(loaded);
  const { t } = useI18n();
  useEffect(() => { if (result?.ok) setSaved(loaded); }, [loaded, result]);
  return <s-page heading={t("outboundRequestSettings.heading")}><BackAction to={loaded.returnTo} label={t("outboundRequestSettings.back")} parent={t("outboundRequestSettings.backParent")} /><div className="Admin-body">
    <OutboundRequestNav selected="settings" returnTo={loaded.returnTo} />
    <SuccessToast message={result?.ok ? t("outboundRequestSettings.saved") : null} trigger={result} />
    {result?.error ? <StatusBanner tone="critical" heading={t("outboundRequestSettings.saveFailedHeading")}>{t(policyErrorKey(result.error))}</StatusBanner> : null}
    <Form method="post"><input type="hidden" name="version" value={version} />
      <fieldset className="Outreq-form-fieldset" disabled={busy}>
        {([ ["allowUnder", "underReason", t("outboundRequestSettings.under")], ["allowOver", "overReason", t("outboundRequestSettings.over")], ["allowExtra", "extraReason", t("outboundRequestSettings.extra")] ] as const).map(([allowed, reason, label]) => <AdminBlock key={allowed} title={label} description={t("outboundRequestSettings.ruleDescription")}>
          <label><input name={allowed} type="checkbox" value="1" defaultChecked={policy[allowed]} />{t("outboundRequestSettings.allow")}</label>
          <label>{t("outboundRequestSettings.reason")}<select name={reason} defaultValue={policy[reason]}><option value="none">{t("outboundRequestSettings.reasonNone")}</option><option value="optional">{t("outboundRequestSettings.reasonOptional")}</option><option value="required">{t("outboundRequestSettings.reasonRequired")}</option></select></label>
        </AdminBlock>)}
        <AdminBlock title={t("outboundRequestSettings.slipTitle")} description={t("outboundRequestSettings.slipDescription")}><SecondaryLink to="/app/receipts?tab=outbound_request">{t("outboundRequestSettings.slipEdit")}</SecondaryLink></AdminBlock>
      </fieldset>
      <SaveBar status={result?.saved} failed={Boolean(result?.error) && !busy} />
    </Form>
  </div></s-page>;
}
