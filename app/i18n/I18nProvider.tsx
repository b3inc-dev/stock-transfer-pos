// 管理画面で t() を使うための入れ物。app.tsx が、サーバーで分かった言語（無ければ null）を渡す。
// 画面では `const { t } = useI18n();` → `t("common.cancel")`。
// 言語の決め方は translate.ts の pickAppLocale（URL の locale → セッションのスタッフの言語）。
// どちらも無い読み込みでは今の言語を保つ。App Bridge の言語・cookie・sessionStorage は使わない（全アプリ共通の決め方 ⑥）。
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { chooseClientLocale, createTranslate, type AppLocale, type Translate } from "./translate";

type I18nValue = { locale: AppLocale; t: Translate };

const I18nContext = createContext<I18nValue>({ locale: "ja", t: createTranslate("ja") });

export function I18nProvider({ serverLocale, children }: { serverLocale: AppLocale | null; children: ReactNode }) {
  const [locale, setLocale] = useState<AppLocale>(() => chooseClientLocale(null, serverLocale));
  useEffect(() => {
    // 画面を移るたびにローダーが動く。サーバーが言語を知っているときだけ合わせ、知らないときは今のまま。
    setLocale((current) => chooseClientLocale(current, serverLocale));
  }, [serverLocale]);
  const value = useMemo(() => ({ locale, t: createTranslate(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
