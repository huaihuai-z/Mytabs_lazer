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
export const SKIN_DEFAULT_ID: Record<SkinKind, string> = { browse: "pulse-violet", score: "pulse-violet" };
export const LIGHT_SKIN_ID = "pulse-light";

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

const pulsePalette: SkinPalette = {
  bg: "#161529", surface: "#24233D", raised: "#333150", text: "#F6F5FF", muted: "#BEBAD9",
  accent: "#B5A5FF", accentAlt: "#8CA9FF", border: "#464365", highlight: "#FFCE98",
  paper: "#1D1D33", ink: "#F4F3FF", subInk: "#CBC8E7", staffLine: "#767595",
};
const pulseSkin = (kind: SkinKind): SkinDefinition => ({
  schemaVersion: 1, kind, id: SKIN_DEFAULT_ID[kind], name: "暗", author: "MyTabs",
  description: "柔和的紫色光晕，深靛底色与清晰的浅色谱线。", version: "1.0.0",
  motif: "plain", tokens: { ...pulsePalette },
});
const lightPalette: SkinPalette = {
  bg:"#F4F0FC", surface:"#FCFAFF", raised:"#E9E1F6", text:"#2B2343", muted:"#625777",
  accent:"#6945BD", accentAlt:"#475CA8", border:"#CEC3E5", highlight:"#80459B",
  paper:"#FFFDFF", ink:"#251F3C", subInk:"#5B5073", staffLine:"#8A80A4",
};
const lightSkin=(kind:SkinKind):SkinDefinition=>({
  schemaVersion:1,kind,id:LIGHT_SKIN_ID,name:"亮",author:"MyTabs",version:"1.0.0",
  description:"柔白纸面、淡紫玻璃与清晰的深紫墨色。",motif:"plain",tokens:{...lightPalette},
});
export const BUILTIN_SKINS: Record<SkinKind, SkinDefinition[]> = {
  browse: [pulseSkin("browse"),lightSkin("browse")], score: [pulseSkin("score"),lightSkin("score")],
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
  const fallback = pulsePalette;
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
  return { ...(pulsePalette), ...skin.tokens };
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
  document.documentElement.dataset.currentSkin = skin.id;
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
/** The two built-in themes are paired. Imported browse/score skins can still
 * be selected independently; choosing a built-in pair is an explicit action. */
export function setBuiltinTheme(id:string,current:SkinKind="browse"){
  if(id!==LIGHT_SKIN_ID&&id!==SKIN_DEFAULT_ID.browse)return false;
  setActiveSkin(current==="browse"?"score":"browse",id);
  return setActiveSkin(current,id);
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
