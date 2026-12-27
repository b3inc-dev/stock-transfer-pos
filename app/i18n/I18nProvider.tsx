// 管理画面で t() を使うための入れ物。app.tsx が locale を渡す。
// 画面では `const { t } = useI18n();` → `t("common.cancel")`。
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createTranslate, resolveAppLocale, type AppLocale, type Translate } from "./translate";

type I18nValue = { locale: AppLocale; t: Translate };

const I18nContext = createContext<I18nValue>({ locale: "ja", t: createTranslate("ja") });

/** App Bridge の shopify.config.locale（スタッフの言語）。読めなければ null。 */
function appBridgeLocale(): string | null {
  if (typeof window === "undefined") return null;
  const cfg = (window as unknown as { shopify?: { config?: { locale?: string } } }).shopify?.config;
  return cfg?.locale ?? null;
}

export function I18nProvider({ initialLocale, children }: { initialLocale: AppLocale; children: ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>(initialLocale);
  useEffect(() => {
    // 最初の読み込みの URL に locale が無かったときの分。App Bridge が言語を知っていればそちらに合わせる。
    const fromBridge = appBridgeLocale();
    if (fromBridge) setLocale(resolveAppLocale(fromBridge));
  }, []);
  const value = useMemo(() => ({ locale, t: createTranslate(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
