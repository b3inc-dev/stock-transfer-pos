import { AppProvider as PolarisAppProvider } from "@shopify/polaris";
import ja from "@shopify/polaris/locales/ja.json";
import en from "@shopify/polaris/locales/en.json";
import { useEffect, useRef, useState } from "react";
import { Form, data, useActionData, useLoaderData, useNavigation } from "react-router";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { receiptEditorContext, loadReceiptEditor, saveReceiptEditor } from "../utils/receipt-editor.server";
import { ReceiptLayoutEditor } from "../components/ReceiptLayoutEditor";
import { PRINTER_PROFILE_OPTIONS, type ReceiptPrinterProfile } from "../services/receiptPrinterProfile";
import { reservationSampleData } from "../services/reservationReceiptLayout";
import { sampleTemplateData } from "../services/receiptLayoutData";
import { AdminBlock, SaveBar, StatusBanner, SectionTabs } from "../components/admin-ui";
import { useI18n } from "../i18n/I18nProvider";

// i18n ②-10: 画面の文は辞書へ。帳票の中身の検査（サーバーの日本語の案内）は理由のコードに変える別 PR まで日本語のまま出す。
type ReceiptsError = "" | "tooLong" | "saveFailed";
export async function loader({ request }: LoaderFunctionArgs) {
  const context = await receiptEditorContext(request), settings = await loadReceiptEditor(context);
  const tabs = [...(settings.reservation ? [{ key: "customer", labelKey: "receipts.tab.customer" }, { key: "store", labelKey: "receipts.tab.store" }] : []), ...(settings.outbound ? [{ key: "outbound_request", labelKey: "receipts.tab.outboundRequest" }] : [])];
  const requested = new URL(request.url).searchParams.get("tab");
  return data({ settings, tabs, selected: tabs.some(tab => tab.key === requested) ? requested! : tabs[0].key }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function action({ request }: ActionFunctionArgs) {
  const context = await receiptEditorContext(request);
  try {
    const form = await request.formData(), raw = String(form.get("settings") || "");
    if (raw.length > 1000000) return data({ ok: false as const, error: "", errorCode: "tooLong" as ReceiptsError, saved: 0 }, { status: 409 });
    const settings = await saveReceiptEditor(context, JSON.parse(raw));
    return data({ ok: true as const, error: "", errorCode: "" as ReceiptsError, saved: Date.now(), settings });
  } catch (error) {
    // 帳票の検査の日本語の案内はそのまま（あとでコードに変える）。それ以外は保存の失敗のコード。
    const message = error instanceof Error && /[\u3040-\u30ff\u4e00-\u9fff]/.test(error.message) ? error.message : "";
    return data({ ok: false as const, error: message, errorCode: (message ? "" : "saveFailed") as ReceiptsError, saved: 0 }, { status: 409 });
  }
}
export default function Receipts() {
  const loaded = useLoaderData<typeof loader>();
  const { locale } = useI18n();
  return <PolarisAppProvider i18n={locale === "ja" ? ja : en}><ReceiptEditor initial={loaded} /></PolarisAppProvider>;
}
export function ReceiptEditor({ initial }: { initial: ReturnType<typeof useLoaderData<typeof loader>> }) {
  const [settings, setSettings] = useState(initial.settings), [editorInitial, setEditorInitial] = useState(initial.settings), [tab, setTab] = useState(initial.selected);
  const baseline = useRef(initial.settings), result = useActionData<typeof action>(), busy = useNavigation().state !== "idle";
  useEffect(() => { if (result?.ok) { baseline.current = result.settings; setSettings(result.settings); } }, [result]);
  const { t } = useI18n();
  const tabs = initial.tabs.map(item => ({ key: item.key, label: t(item.labelKey) }));
  const printerOptions = PRINTER_PROFILE_OPTIONS.map(option => <option key={option.value} value={option.value}>{t(`receipts.printer.${option.value}`)}</option>);
  const discard = () => { const restored = structuredClone(baseline.current); setSettings(restored); setEditorInitial(restored); };
  return <s-page heading={t("receipts.heading")}><div className="Admin-body">
    {result?.error ? <StatusBanner tone="critical" heading={t("receipts.saveFailedHeading")}>{result.errorCode ? t(`receipts.error.${result.errorCode}`) : result.error}</StatusBanner> : null}
    <Form method="post"><input type="hidden" name="settings" value={JSON.stringify(settings)} />
      <SaveBar status={result?.ok ? result.saved : undefined} failed={!busy && result?.ok === false} onDiscard={discard} />
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <SectionTabs label={t("receipts.tabsLabel")} items={tabs} selected={tab} onSelect={setTab} disabled={busy} />
        <p className="Admin-note">{t("receipts.editNote")}</p>
        {settings.reservation && (tab === "customer" || tab === "store") ? <AdminBlock title={t("receipts.reservationTitle")} description={t("receipts.reservationDescription")}>
          <label className="Admin-control"><input type="checkbox" checked={settings.reservation.customerCopy} onChange={event => setSettings(previous => ({ ...previous, reservation: { ...previous.reservation!, customerCopy: event.target.checked } }))} />{t("receipts.customerCopy")}</label>
          <label className="Admin-control"><input type="checkbox" checked={settings.reservation.storeCopy} onChange={event => setSettings(previous => ({ ...previous, reservation: { ...previous.reservation!, storeCopy: event.target.checked } }))} />{t("receipts.storeCopy")}</label>
          <label className="Admin-control">{t("receipts.printerLabel")}<select className="Admin-select" value={settings.reservation.printerProfile} onChange={event => setSettings(previous => ({ ...previous, reservation: { ...previous.reservation!, printerProfile: event.target.value as ReceiptPrinterProfile } }))}>{printerOptions}</select></label>
        </AdminBlock> : null}
        {settings.outbound && tab === "outbound_request" ? <AdminBlock title={t("receipts.outboundTitle")} description={t("receipts.outboundDescription")}>
          <label className="Admin-control">{t("receipts.printerLabel")}<select className="Admin-select" value={settings.outbound.printerProfile} onChange={event => setSettings(previous => ({ ...previous, outbound: { ...previous.outbound!, printerProfile: event.target.value as ReceiptPrinterProfile } }))}>{printerOptions}</select></label>
        </AdminBlock> : null}
        <p className="Admin-note">{t("receipts.paperNote")}</p>
        {settings.reservation && editorInitial.reservation ? (["customer", "store"] as const).map(copy => <div key={copy} hidden={tab !== copy}>
          <ReceiptLayoutEditor kind="reservation" initial={editorInitial.reservation![copy]} active={tab === copy} printerProfile={settings.reservation!.printerProfile} sampleData={reservationSampleData(copy)} onLayoutChange={layout => setSettings(previous => ({ ...previous, reservation: { ...previous.reservation!, [copy]: layout } }))} />
        </div>) : null}
        {settings.outbound && editorInitial.outbound ? <div hidden={tab !== "outbound_request"}>
          <ReceiptLayoutEditor kind="outbound_request" initial={editorInitial.outbound.layout} active={tab === "outbound_request"} printerProfile={settings.outbound.printerProfile} sampleData={sampleTemplateData("outbound_request")} onLayoutChange={layout => setSettings(previous => ({ ...previous, outbound: { ...previous.outbound!, layout } }))} />
        </div> : null}
      </fieldset>
    </Form>
  </div></s-page>;
}
