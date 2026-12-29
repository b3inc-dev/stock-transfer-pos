import { useCallback, useEffect, useState } from "react";
import { useAppBridge } from "@shopify/app-bridge-react";
import { AdminBlock } from "./admin-ui";
import { useI18n } from "../i18n/I18nProvider";
const required = ["read_orders", "read_customers"];
const missingFrom = (granted: string[]) => required.filter(scope => !granted.includes(scope) && !granted.includes(scope.replace("read_", "write_")));
export function ReservationScopeAccess({ onError }: { onError: (message: string) => void }) {
  const bridge = useAppBridge();
  const { t } = useI18n();
  const [missingScopes, setMissingScopes] = useState<string[]>([]);
  const [status, setStatus] = useState<"checking" | "ready" | "failed">("checking");
  const [phoneWriteGranted, setPhoneWriteGranted] = useState(false);
  const [phoneScopeBusy, setPhoneScopeBusy] = useState(false);
  const [scopeBusy, setScopeBusy] = useState(false);
  const checkScopes = useCallback(async () => {
    setStatus("checking"); onError("");
    try { const detail = await bridge.scopes.query(); setMissingScopes(missingFrom(detail.granted)); setPhoneWriteGranted(detail.granted.includes("write_customers")); setStatus("ready"); }
    catch { setStatus("failed"); onError(t("reservationScope.checkFailed")); }
  }, [bridge, onError, t]);
  useEffect(() => { void checkScopes(); }, [checkScopes]);
  const requestScopes = async () => {
    setScopeBusy(true); onError("");
    try {
      const response = await bridge.scopes.request(missingScopes);
      const missing = missingFrom(response.detail.granted);
      setMissingScopes(missing);
      if (missing.length) onError(t("reservationScope.notGranted"));
    } catch { onError(t("reservationScope.updateFailed")); }
    finally { setScopeBusy(false); }
  };
  const requestPhoneScope = async () => {
    setPhoneScopeBusy(true); onError("");
    try {
      await bridge.scopes.request(["write_customers"]);
      const detail = await bridge.scopes.query();
      setPhoneWriteGranted(detail.granted.includes("write_customers")); setMissingScopes(missingFrom(detail.granted));
      if (!detail.granted.includes("write_customers")) onError(t("reservationScope.phoneNotGranted"));
    } catch { onError(t("reservationScope.phoneUpdateFailed")); }
    finally { setPhoneScopeBusy(false); }
  };
  return <><AdminBlock wide title={t("reservationScope.readTitle")}
    description={status === "checking" ? t("reservationScope.checking") : status === "failed" ? t("reservationScope.readCheckFailed") : missingScopes.length ? t("reservationScope.readMissing") : t("reservationScope.readGranted")}
    action={status === "failed" ? <button type="button" className="Admin-secondary" onClick={() => void checkScopes()}>{t("reservationScope.recheck")}</button> : status === "ready" && missingScopes.length ? <button type="button" className="Admin-secondary" disabled={scopeBusy} onClick={requestScopes}>{scopeBusy ? t("reservationScope.busy") : t("reservationScope.allow")}</button> : undefined}>
    <p className="Admin-note">{t("reservationScope.readNote")}</p>
  </AdminBlock>
    <AdminBlock wide title={t("reservationScope.phoneTitle")}
      description={status === "checking" ? t("reservationScope.checking") : phoneWriteGranted ? t("reservationScope.phoneGranted") : t("reservationScope.phoneDescription")}
      action={status === "ready" && !phoneWriteGranted ? <button type="button" className="Admin-secondary" disabled={phoneScopeBusy} onClick={requestPhoneScope}>{phoneScopeBusy ? t("reservationScope.busy") : t("reservationScope.phoneAllow")}</button> : undefined}>
      <p className="Admin-note">{t("reservationScope.phoneNote")}</p>
    </AdminBlock></>;
}
