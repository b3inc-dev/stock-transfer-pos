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

const SESSION_KEY = "pos_stock_locale";

/** cookie が使えない（iframe で止められた）ときの予備。このタブの間だけ残す。 */
function rememberedLocale(): AppLocale | null {
  try {
    const v = window.sessionStorage.getItem(SESSION_KEY);
    return v === "ja" || v === "en" ? v : null;
  } catch {
    return null;
  }
}

function remember(locale: AppLocale) {
  try {
    window.sessionStorage.setItem(SESSION_KEY, locale);
  } catch {
    // 残せなくても表示はそのまま
  }
}

export function I18nProvider({ initialLocale, children }: { initialLocale: AppLocale; children: ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>(initialLocale);
  useEffect(() => {
    // App Bridge が言語を知っていればそれ（今のスタッフの言語）。知らなければ、このタブで前に分かった言語。
    const fromBridge = appBridgeLocale();
    const next = fromBridge ? resolveAppLocale(fromBridge) : rememberedLocale();
    if (next) setLocale(next);
    if (fromBridge && next) remember(next);
  }, []);
  const value = useMemo(() => ({ locale, t: createTranslate(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
