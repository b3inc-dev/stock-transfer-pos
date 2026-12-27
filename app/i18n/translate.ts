// 管理画面の言語の切り替え（仕組みだけ。#79 2026-12-27 T の決定）。
// - ボタンは作らない。スタッフの言語（埋め込みで渡される locale）に合わせて ja / en を自動で選ぶ。
// - locale が無い・読めないときは今までどおり日本語。ja 以外の言語は英語にする。
// - 新しいライブラリは入れない。辞書は app/i18n/ja.json・en.json。キーが英語の辞書に無いときは日本語を出す。
import ja from "./ja.json" with { type: "json" };
import en from "./en.json" with { type: "json" };

export type AppLocale = "ja" | "en";
export type TranslationVars = Record<string, string | number>;
export type Translate = (key: string, vars?: TranslationVars) => string;

const DICTIONARIES: Record<AppLocale, Record<string, string>> = { ja, en };

/** "ja" / "ja-JP" → ja、"en-US" や "fr" → en、空や不明 → ja（今の表示を変えない） */
export function resolveAppLocale(raw: string | null | undefined): AppLocale {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "ja";
  if (s === "ja" || s.startsWith("ja-") || s.startsWith("ja_")) return "ja";
  return "en";
}

/** "{{count}} 件" の {{count}} を vars で置きかえる（Shopify の locales と同じ書き方）。vars に無い名前はそのまま残す。 */
export function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

export function createTranslate(locale: AppLocale): Translate {
  const dict = DICTIONARIES[locale] ?? ja;
  return (key, vars) => {
    const template = dict[key] ?? (ja as Record<string, string>)[key] ?? key;
    return interpolate(template, vars);
  };
}

export function dictionaryKeys(locale: AppLocale): string[] {
  return Object.keys(DICTIONARIES[locale]);
}

// 一度分かった言語は画面を移っても保つ（全アプリ共通の決め方 ⑤・#79 2026-12-27）。
// 埋め込みの最初の読み込みの URL にだけ locale が付くので、分かったら cookie に残し、
// URL に無い読み込み（再読み込み・別の画面を直接開く）では cookie を使う。
export const LOCALE_COOKIE = "pos_stock_locale";

/** Cookie ヘッダーから残した言語を読む。無ければ null。 */
export function localeFromCookieHeader(header: string | null | undefined): AppLocale | null {
  for (const part of String(header ?? "").split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === LOCALE_COOKIE) {
      const v = decodeURIComponent(rest.join("=")).trim();
      return v === "ja" || v === "en" ? v : null;
    }
  }
  return null;
}

/**
 * 言語を決める。URL の locale があればそれ（cookie に残す）、無ければ残した言語、どちらも無ければ日本語。
 * 埋め込みの iframe なので cookie は SameSite=None; Secure。言語だけで、お店やスタッフの情報は入れない。
 */
export function pickAppLocale(urlLocale: string | null | undefined, cookieHeader: string | null | undefined): {
  locale: AppLocale;
  setCookie: string | null;
} {
  if (String(urlLocale ?? "").trim()) {
    const locale = resolveAppLocale(urlLocale);
    return { locale, setCookie: `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=None; Secure` };
  }
  return { locale: localeFromCookieHeader(cookieHeader) ?? "ja", setCookie: null };
}
