import {
  detectLocale,
  languages,
  type Locale,
  type Preference,
} from "./locale";

// The source messages are Simplified Chinese. Load one other dictionary at
// a time. All chunks are local and included in the PWA's offline manifest.
const files = import.meta.glob<Record<string, string>>("./locales/*.json", {
  import: "default",
});
let messages: Record<string, string> = {};
export let locale: Locale = "zh-CN";
let selection = 0;
export async function setLocale(choice: Preference) {
  const ticket = ++selection;
  const next = choice === "auto" ? detectLocale(navigator) : choice;
  const load = files["./locales/" + next + ".json"];
  let dictionary = {};
  try {
    if (load) dictionary = await load();
  } catch (error) {
    if (ticket !== selection) return false;
    throw error;
  }
  if (ticket !== selection) return false;
  locale = next;
  messages = dictionary;
  document.documentElement.lang = locale;
  document.documentElement.dir =
    locale === "ar" || locale === "ur" ? "rtl" : "ltr";
  return true;
}

// Keep a Latin chord, number or file name from reordering adjacent Arabic text.
export function isolate(value: unknown) {
  return locale === "ar" || locale === "ur"
    ? "\u2068" + value + "\u2069"
    : String(value);
}
export function msg(key: string, ...args: unknown[]) {
  const text = Object.hasOwn(messages, key) ? messages[key] : key;
  return args.length
    ? text.replace(/\{(\d+)\}/g, (_, n) => isolate(args[+n]))
    : text;
}

export function languagePicker(choice: Preference) {
  const options = [["auto", msg("跟随浏览器")], ...Object.entries(languages)];
  return (
    '<select id="language" data-field="g.language">' +
    options
      .map(
        ([key, name]) =>
          `<option value="${key}" lang="${key === "auto" ? locale : key}" dir="auto"${key === choice ? " selected" : ""}>${name}</option>`,
      )
      .join("") +
    "</select>"
  );
}

// Capture only the original, static shell before any scores or files load.
// Never scan a rendered score or translate arbitrary user content.
export function bindShell() {
  const bindings: (() => void)[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const original = node.textContent;
    if (
      !/\p{Script=Han}/u.test(original) ||
      node.parentElement.closest("script, style")
    )
      continue;
    const target = node,
      key = original.trim();
    bindings.push(() => {
      if (target.isConnected)
        target.textContent = original.replace(key, () => msg(key));
    });
  }
  for (const el of document.querySelectorAll(
    "[aria-label], [title], [placeholder]",
  )) {
    for (const attr of ["aria-label", "title", "placeholder"]) {
      const key = el.getAttribute(attr);
      if (key && /\p{Script=Han}/u.test(key)) {
        bindings.push(() =>
          el.setAttribute(
            attr,
            msg(key === "关闭" && locale !== "zh-CN" ? "关闭窗口" : key),
          ),
        );
      }
    }
  }
  return () => {
    document.title = "LiveGP · " + msg("乐谱演奏");
    for (const apply of bindings) apply();
  };
}

