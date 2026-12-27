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

// どこから言語を決めるか（全アプリ共通の決め方 ①〜⑥・#79 2026-12-27）。
// - 使ってよいのは ①埋め込みの URL の locale ②サーバーのセッションのスタッフの言語（オンラインのトークンの associated_user.locale）だけ。
// - ⑥ App Bridge の shopify.config.locale は使わない（既定値が en-US で、日本語のスタッフでも英語になることがある）。cookie にも残さない。
// - どちらも無い読み込み（画面の移動）では、今の言語を保つ（画面側の入れ物が覚えている）。
export type AppLocaleSource = "url" | "session";

export function pickAppLocale(
  urlLocale: string | null | undefined,
  sessionLocale: string | null | undefined,
): { locale: AppLocale | null; source: AppLocaleSource | null } {
  if (String(urlLocale ?? "").trim()) return { locale: resolveAppLocale(urlLocale), source: "url" };
  if (String(sessionLocale ?? "").trim()) return { locale: resolveAppLocale(sessionLocale), source: "session" };
  return { locale: null, source: null };
}

/** 画面側: サーバーが言語を知っていればそれ、知らなければ今の言語のまま（最初は日本語）。 */
export function chooseClientLocale(current: AppLocale | null, fromServer: AppLocale | null): AppLocale {
  return fromServer ?? current ?? "ja";
}
