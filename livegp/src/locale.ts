// Stable BCP 47 values, native names even when the rest of the UI is unfamiliar.
export const languages = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
  fr: "Français",
  de: "Deutsch",
  ru: "Русский",
  ja: "日本語",
  ko: "한국어",
  id: "Bahasa Indonesia",
  it: "Italiano",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  ar: "العربية",
  ur: "اردو",
} as const;
export type Locale = keyof typeof languages;
export type Preference = Locale | "auto";

export function preference(value: unknown): Preference {
  return typeof value === "string" && Object.hasOwn(languages, value)
    ? (value as Locale)
    : "auto";
}

function matchLocale(tag: string): Locale | undefined {
  const [base, ...parts] = tag.trim().toLowerCase().split(/[-_]/);
  if (base === "zh") {
    if (parts.includes("hans")) return "zh-CN";
    return parts.some((p) => ["hant", "hk", "mo", "tw"].includes(p))
      ? "zh-TW"
      : "zh-CN";
  }
  if (base === "pt") return "pt-BR";
  if (base === "in") return "id"; // Legacy Android locale.
  if (Object.hasOwn(languages, base)) return base as Locale;
}

export function detectLocale(
  browser: Pick<Navigator, "languages" | "language" | "userAgent">,
): Locale {
  // Embedded browsers can specify a host locale in a WebView UA. Avoid
  // interpreting arbitrary product names or device IDs as language codes.
  const ua = browser.userAgent || "";
  const explicit =
    /\b(?:locale|language|lang)[=/: ]+([a-z]{2}(?:[-_][a-z]{2,4})*)\b/gi;
  const region =
    /(?:^|[;,(\s])([a-z]{2}[-_](?:[a-z]{2}|Hans|Hant)(?:[-_][a-z]{2})?)(?=[;,)\s]|$)/gi;
  const standalone = /(?:^|[;(])\s*([a-z]{2})\s*(?=[;)])/gi;
  for (const pattern of [explicit, region, standalone]) {
    for (const [, tag] of ua.matchAll(pattern)) {
      const match = matchLocale(tag);
      if (match) return match;
    }
  }
  for (const tag of [...(browser.languages ?? []), browser.language]) {
    const match = tag && matchLocale(tag);
    if (match) return match;
  }
  return "en";
}

