import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { detectLocale, languages, preference } from "../src/locale.ts";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const translations = Object.keys(languages).filter(
  (locale) => locale !== "zh-CN",
);
const dictionaries = Object.fromEntries(
  translations.map((locale) => [
    locale,
    JSON.parse(read("src/locales/" + locale + ".json")),
  ]),
);

test("WebView language tags, browser preferences and saved choices", () => {
  const detect = (userAgent, langs = ["en-US"], language = "en") =>
    detectLocale({ userAgent, languages: langs, language });
  assert.equal(Object.keys(languages).length, 14);
  for (const key of Object.keys(languages)) {
    assert.equal(preference(key), key);
    assert.equal(detect("Mozilla/5.0", [key]), key);
  }
  for (const key of ["bad", null, 1, "constructor", "__proto__", "auto"]) {
    assert.equal(preference(key), "auto");
  }
  assert.equal(
    detect("Mozilla/5.0 (Android; zh_CN; wv) locale/zh_Hant_HK"),
    "zh-TW",
  );
  assert.equal(detect("App/2.0 (Linux; Android; ja-JP) lang=ur_PK"), "ur");
  assert.equal(detect("Mozilla/5.0 (Android; nl-NL; ar-SA; wv)"), "ar");
  assert.equal(detect("App/2.0 (Linux; ur; wv)"), "ur");
  assert.equal(
    detect("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", ["nl", "fr-CA"]),
    "fr",
  );
  assert.equal(detect("", ["zh-Hans-HK"]), "zh-CN");
  assert.equal(detect("", ["zh-HK"]), "zh-TW");
  assert.equal(detect("", ["zh-MO"]), "zh-TW");
  assert.equal(detect("", ["in-ID"]), "id");
  assert.equal(detect("", ["pt-PT"]), "pt-BR");
  assert.equal(detect("", [], "ko-KR"), "ko");
  assert.equal(detect("", ["nl-NL"], "nl"), "en");
});

test("Every interface message has translations with the same parameters", () => {
  const all = new Set(Object.keys(dictionaries.en));
  // Scan plain UI labels, including option arrays, not user data or original
  // music. Internal parser errors and raw playback labels have a UI wrapper.
  const han = /\p{Script=Han}/u;
  const keys = new Set();
  for (const name of readdirSync(new URL("../src/", import.meta.url))) {
    if (
      !name.endsWith(".ts") ||
      ["locale.ts", "presets.ts", "performance.ts"].includes(name)
    )
      continue;
    const source = ts.createSourceFile(
      name,
      read("src/" + name),
      ts.ScriptTarget.Latest,
    );
    function visit(node) {
      if (
        (ts.isStringLiteralLike(node) || ts.isIdentifier(node)) &&
        han.test(node.text) &&
        !/[<"\n]/.test(node.text)
      )
        keys.add(node.text);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  const shell = read("index.html").split("<body>")[1].split("<script")[0];
  const crop = read("src/paper.ts")
    .split("editor.innerHTML = `")[1]
    .split("`")[0];
  for (const html of [shell, crop]) {
    for (const [, txt, attr] of html.matchAll(
      />([^<>]+)(?=<)|(?:title|aria-label|placeholder)="([^"]*)"/g,
    )) {
      const key = (txt ?? attr).trim();
      if (han.test(key)) keys.add(key);
    }
  }
  assert.deepEqual(
    [...keys].filter((k) => !all.has(k)),
    [],
    "Untranslated messages",
  );
  const params = (text) => (text.match(/\{\d+\}/g) || []).sort();
  for (const [locale, dict] of Object.entries(dictionaries)) {
    assert.deepEqual(new Set(Object.keys(dict)), all, locale);
    assert.doesNotMatch(dict["跟随浏览器"], /·/);
    for (const [key, value] of Object.entries(dict)) {
      assert.ok(value.trim() && !/[<>"]/.test(value), locale + " " + key);
      assert.deepEqual(params(value), params(key), locale + " " + key);
    }
  }
});

