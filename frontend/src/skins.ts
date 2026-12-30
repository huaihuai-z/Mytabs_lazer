import { reactive } from "vue";

export type SkinKind = "browse" | "score";
export type SkinMotif = "plain" | "stars" | "snow" | "grid";

export interface SkinPalette {
  bg: string;
  surface: string;
  raised: string;
  text: string;
  muted: string;
  accent: string;
  accentAlt: string;
  border: string;
  highlight: string;
  paper: string;
  ink: string;
  subInk: string;
  staffLine: string;
}

export interface SkinDefinition {
  schemaVersion: 1;
  kind: SkinKind;
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  motif: SkinMotif;
  tokens: Partial<SkinPalette>;
}

export const SKIN_KIND_LABEL: Record<SkinKind, string> = { browse: "浏览皮肤", score: "谱面皮肤" };
export const SKIN_DEFAULT_ID: Record<SkinKind, string> = { browse: "aqua-lazer", score: "sea-breeze" };

const PALETTE_KEYS: (keyof SkinPalette)[] = [
  "bg", "surface", "raised", "text", "muted", "accent", "accentAlt", "border",
  "highlight", "paper", "ink", "subInk", "staffLine",
];
const MOTIFS: SkinMotif[] = ["plain", "stars", "snow", "grid"];
const CSS_VAR: Record<keyof SkinPalette, string> = {
  bg: "--sk-bg", surface: "--sk-surface", raised: "--sk-raised", text: "--sk-text",
  muted: "--sk-muted", accent: "--sk-accent", accentAlt: "--sk-accent-alt", border: "--sk-border",
  highlight: "--sk-highlight", paper: "--sk-paper", ink: "--sk-ink", subInk: "--sk-sub-ink", staffLine: "--sk-staff-line",
};

const BROWSE_FALLBACK: SkinPalette = {
  bg: "#0c101b", surface: "#151c2c", raised: "#1d283d", text: "#f4f8ff", muted: "#91a1bf",
  accent: "#ff69b1", accentAlt: "#65d9ff", border: "#2d3c58", highlight: "#ffd166",
  paper: "#131c2d", ink: "#e6efff", subInk: "#a4b5d3", staffLine: "#475b7a",
};
const SCORE_FALLBACK: SkinPalette = {
  bg: "#061713", surface: "#0d2a22", raised: "#153c31", text: "#f6f2e7", muted: "#a8c3b5",
  accent: "#e9bd6c", accentAlt: "#ef6b73", border: "#315a4c", highlight: "#ffd37a",
  paper: "#0b211b", ink: "#e9f0e9", subInk: "#a2bdb1", staffLine: "#49685b",
};

const builtin = (
  kind: SkinKind, id: string, name: string, author: string, description: string,
  motif: SkinMotif, tokens: Partial<SkinPalette>,
): SkinDefinition => ({
  schemaVersion: 1, kind, id, name, author, description, version: "1.0.0", motif,
  tokens: { ...(kind === "browse" ? BROWSE_FALLBACK : SCORE_FALLBACK), ...tokens },
});

export const BUILTIN_SKINS: Record<SkinKind, SkinDefinition[]> = {
  browse: [
    builtin("browse", "aqua-lazer", "碧蓝 · 赛场", "MyTabs", "清透的竞技场蓝黑底色，配以樱粉与冰蓝强调色。", "grid", {
      bg: "#0a1120", surface: "#111c30", raised: "#192a46", text: "#f4f9ff", muted: "#8ea6c7",
      accent: "#ff69b1", accentAlt: "#53d8ff", border: "#2a4267", highlight: "#ffe08a",
      paper: "#101c31", ink: "#e8f2ff", subInk: "#a4b9d8", staffLine: "#46628d",
    }),
    builtin("browse", "rose-quartz", "绯红 · 玫瑰", "MyTabs", "炭黑面板配高饱和玫红，清晰、直接、不抢谱面。", "stars", {
      bg: "#100d16", surface: "#1a1422", raised: "#271b34", text: "#fff5fb", muted: "#b7a5c2",
      accent: "#ff4fa3", accentAlt: "#ffbd59", border: "#453257", highlight: "#ffd166",
      paper: "#191323", ink: "#fff2fa", subInk: "#c4b0d2", staffLine: "#5b456f",
    }),
    builtin("browse", "polar-night", "极夜 · 冬夜", "MyTabs", "低眩光的冬夜蓝，适合长时间浏览与选曲。", "snow", {
      bg: "#09111a", surface: "#101d2a", raised: "#172b3d", text: "#f0f8ff", muted: "#8ca9bd",
      accent: "#8ed8ff", accentAlt: "#ffcd78", border: "#29465e", highlight: "#ffe2a1",
      paper: "#0f1d2b", ink: "#e7f5ff", subInk: "#a1bdcf", staffLine: "#45657c",
    }),
  ],
  score: [
    builtin("score", "sea-breeze", "晴屿 · 海风", "MyTabs", "碧海与远山映着一叶白帆。浅白谱纸配深蓝墨色，青绿色光标标出每一拍。", "plain", {
      bg: "#ECF6F6", surface: "#F7FCFC", raised: "#FFFFFF", text: "#14374A", muted: "#496879",
      accent: "#00776F", accentAlt: "#216791", border: "#C5DCDF", highlight: "#AC4C2F",
      paper: "#FCFEFF", ink: "#132F44", subInk: "#415E72", staffLine: "#8BA9B3",
    }),
    builtin("score", "noel", "初雪 · 圣诞纸谱", "MyTabs", "松纹暖纸、深墨与莓红，页边点缀手绘雪景与冬青。节日只在谱外，六线谱始终清楚。", "plain", {
      bg: "#EDE7DB", surface: "#F4EFE5", raised: "#FFFDF8", text: "#25312C", muted: "#5E6860",
      accent: "#A6382E", accentAlt: "#2F6B54", border: "#D8D1C3", highlight: "#9C6210",
      paper: "#FBF7EE", ink: "#202A26", subInk: "#59665F", staffLine: "#A6AA9E",
    }),
    builtin("score", "classic", "经典 · 深灰", "MyTabs", "克制的中性深灰，绿色节拍指示；适合专注练习。", "plain", {
      bg: "#0e1115", surface: "#161b21", raised: "#20272f", text: "#edf1f5", muted: "#94a1ad",
      accent: "#66e09a", accentAlt: "#8bb8ff", border: "#303b46", highlight: "#22d37a",
      paper: "#11161b", ink: "#d6d6d6", subInk: "#9ca4aa", staffLine: "#626b73",
    }),
  ],
};

const storageKey = (kind: SkinKind, slot: string) => `mytabs.skin.v1.${kind}.${slot}`;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private mode: session-only skin. */ }
}

function normaliseSkin(value: unknown, expectedKind?: SkinKind): SkinDefinition {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("文件内容不是皮肤对象");
  const v = value as Record<string, unknown>;
  if (Number(v.schemaVersion) !== 1) throw new Error("不支持的皮肤版本（需要 schemaVersion: 1）");
  if (v.kind !== "browse" && v.kind !== "score") throw new Error("kind 必须是 browse 或 score");
  if (expectedKind && v.kind !== expectedKind) throw new Error(`这是「${SKIN_KIND_LABEL[v.kind]}」，不能用于「${SKIN_KIND_LABEL[expectedKind]}」`);
  const kind = v.kind;
  const name = typeof v.name === "string" ? v.name.trim() : "";
  if (!name) throw new Error("皮肤缺少名称 name");
  if (name.length > 48) throw new Error("皮肤名称最多 48 个字符");
  const id = typeof v.id === "string" && /^[a-z0-9][a-z0-9_-]{1,47}$/i.test(v.id) ? v.id.toLowerCase() : `custom-${Date.now().toString(36)}`;
  if (BUILTIN_SKINS[kind].some((s) => s.id === id)) throw new Error("内置皮肤受到保护，请给导入的皮肤换一个 id");
  const motif = MOTIFS.includes(v.motif as SkinMotif) ? v.motif as SkinMotif : "plain";
  const tokensIn = v.tokens && typeof v.tokens === "object" && !Array.isArray(v.tokens) ? v.tokens as Record<string, unknown> : {};
  const fallback = kind === "browse" ? BROWSE_FALLBACK : SCORE_FALLBACK;
  const tokens: Partial<SkinPalette> = {};
  for (const key of PALETTE_KEYS) {
    const raw = tokensIn[key];
    if (raw === undefined) continue;
    if (typeof raw !== "string" || !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(raw.trim())) {
      throw new Error(`颜色 tokens.${key} 必须是 #RGB 或 #RRGGBB 十六进制色值`);
    }
    tokens[key] = raw.trim().toUpperCase();
  }
  // Readability guard for score skins: accept a clear dark sheet OR a clear
  // light sheet, never the ambiguous midtones where neither ink direction works.
  if (kind === "score") {
    const merged = { ...fallback, ...tokens };
    const paperLuminance = luminance(merged.paper);
    if (paperLuminance > 0.13 && paperLuminance < 0.55) {
      throw new Error("为保证读谱，谱面 paper 需要是深色（相对亮度 ≤ 0.13）或浅色（≥ 0.55）");
    }
    if (contrast(merged.paper, merged.ink) < 7) throw new Error("为保证读谱，ink 与 paper 的对比度需不低于 7:1");
    if (contrast(merged.paper, merged.staffLine) < 1.6) throw new Error("staffLine 与 paper 对比度过低，六线谱将难以辨认");
  }
  return {
    schemaVersion: 1, kind, id, name,
    author: typeof v.author === "string" && v.author.trim() ? v.author.trim().slice(0, 48) : "匿名制谱师",
    description: typeof v.description === "string" ? v.description.trim().slice(0, 180) : "",
    version: typeof v.version === "string" && v.version.trim() ? v.version.trim().slice(0, 20) : "1.0.0",
    motif, tokens,
  };
}

function loadKind(kind: SkinKind) {
  const raw = readStorage<unknown[]>(storageKey(kind, "custom"), []);
  const custom: SkinDefinition[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      try {
        const skin = normaliseSkin(item, kind);
        if (!custom.some((s) => s.id === skin.id)) custom.push(skin);
      } catch { /* Ignore a single corrupt saved entry. */ }
    }
  }
  const wanted = readStorage<string>(storageKey(kind, "active"), SKIN_DEFAULT_ID[kind]);
  const activeId = [...BUILTIN_SKINS[kind], ...custom].some((s) => s.id === wanted) ? wanted : SKIN_DEFAULT_ID[kind];
  return { custom, activeId };
}

const initialBrowse = typeof window !== "undefined" ? loadKind("browse") : { custom: [], activeId: SKIN_DEFAULT_ID.browse };
const initialScore = typeof window !== "undefined" ? loadKind("score") : { custom: [], activeId: SKIN_DEFAULT_ID.score };

export const skinState = reactive({
  browse: { custom: initialBrowse.custom, activeId: initialBrowse.activeId },
  score: { custom: initialScore.custom, activeId: initialScore.activeId },
});

export function skinsFor(kind: SkinKind): SkinDefinition[] {
  return [...BUILTIN_SKINS[kind], ...skinState[kind].custom];
}

export function activeSkin(kind: SkinKind): SkinDefinition {
  const all = skinsFor(kind);
  return all.find((s) => s.id === skinState[kind].activeId) || all[0];
}

export function fullPalette(skin: SkinDefinition): SkinPalette {
  return { ...(skin.kind === "browse" ? BROWSE_FALLBACK : SCORE_FALLBACK), ...skin.tokens };
}

/** Used by the renderer to choose dark print inks instead of the pastel palette. */
export function isLightPalette(palette: SkinPalette) {
  return luminance(palette.paper) >= 0.55;
}

export function applySkinToDocument(kind: SkinKind, skin = activeSkin(kind)) {
  if (typeof document === "undefined") return;
  const palette = fullPalette(skin);
  for (const key of PALETTE_KEYS) document.documentElement.style.setProperty(CSS_VAR[key], palette[key]);
  document.documentElement.dataset[`mySkin${kind[0].toUpperCase()}${kind.slice(1)}`] = skin.id;
  if (kind === "browse") document.documentElement.dataset.mySkinMotifBrowse = skin.motif;
  else document.documentElement.dataset.mySkinMotifScore = skin.motif;
}

export function setActiveSkin(kind: SkinKind, id: string) {
  if (!skinsFor(kind).some((s) => s.id === id)) return false;
  skinState[kind].activeId = id;
  writeStorage(storageKey(kind, "active"), id);
  applySkinToDocument(kind);
  return true;
}

export function importSkinFile(text: string, expectedKind: SkinKind): { skin: SkinDefinition; replaced: boolean } {
  if (text.length > 131072) throw new Error("皮肤文件过大（上限 128 KB）");
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error("无法解析 JSON，请确认文件是有效的 .mytabskin 或 .json"); }
  const skin = normaliseSkin(parsed, expectedKind);
  const custom = skinState[expectedKind].custom;
  const oldIndex = custom.findIndex((s) => s.id === skin.id);
  const replaced = oldIndex >= 0;
  if (replaced) custom.splice(oldIndex, 1, skin); else custom.push(skin);
  writeStorage(storageKey(expectedKind, "custom"), custom);
  return { skin, replaced };
}

export function removeCustomSkin(kind: SkinKind, id: string) {
  const custom = skinState[kind].custom;
  const index = custom.findIndex((s) => s.id === id);
  if (index < 0) return false;
  custom.splice(index, 1);
  writeStorage(storageKey(kind, "custom"), custom);
  if (skinState[kind].activeId === id) setActiveSkin(kind, SKIN_DEFAULT_ID[kind]);
  return true;
}

export function exportSkinText(skin: SkinDefinition) {
  const { schemaVersion, kind, id, name, author, description, version, motif, tokens } = skin;
  const all = fullPalette(skin);
  const completeTokens: Partial<SkinPalette> = {};
  for (const key of PALETTE_KEYS) completeTokens[key] = all[key];
  return JSON.stringify({ schemaVersion, kind, id, name, author, description, version, motif, tokens: completeTokens }, null, 2);
}

function luminance(hex: string) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const rgb = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

applySkinToDocument("browse");
applySkinToDocument("score");
