// 吉他难度：0.00–15.99（整数部分为等级 0–15；小数部分按同一等级内谱面实测特征排序）
// 科学定级依据：谱面实测（最快音符时值、单音线条密度、推弦/滑音/击勾弦/泛音/倚音计数、
// 变拍次数、把位跨度、和弦密度）+ 多方资料（Guitar World 百大 solo 榜、中文「十大最难电吉他独奏」、
// Ultimate Guitar 难度标签、聚谱网星级方法论），并综合整首歌各声部（含 solo）的实际演奏门槛。
export const MAX_DIFFICULTY = 15;

export interface DifficultyLevel {
    level: number;
    label: string;
    summary: string;
}

export const DIFFICULTY_LEVELS: DifficultyLevel[] = [
    { level: 0, label: "零基础", summary: "单音旋律，无和弦与节奏型" },
    { level: 1, label: "入门", summary: "开放和弦 + 简单扫弦/分解" },
    { level: 2, label: "初级", summary: "开放和弦 + 切分扫弦、小横按 F、变调夹" },
    { level: 3, label: "初级+", summary: "大横按/强力和弦闷音，慢速单音与推弦" },
    { level: 4, label: "初中级", summary: "完整简单摇滚曲，power chord 八分 + 入门 solo" },
    { level: 5, label: "中级", summary: "推弦、滑音、击勾弦完整曲与中速 solo" },
    { level: 6, label: "中高级", summary: "经典摇滚完整曲：双吉他和声、中速主音与稳定换把" },
    { level: 7, label: "高级", summary: "16 分 riff、完整 solo、变拍入门（7/8、5/4）" },
    { level: 8, label: "高级+", summary: "交替拨弦主音、跨把位 solo、切分与三弦扫拨入门" },
    { level: 9, label: "专家入门", summary: "双吉他和声主音、odd meter、击勾弦连奏句" },
    { level: 10, label: "专家", summary: "thrash 下拨、高速 solo、复合拍" },
    { level: 11, label: "专家+", summary: "sweep + legato、fusion 句法、速弹" },
    { level: 12, label: "大师入门", summary: "prog/fusion 主音、全指板跨度、长曲多段" },
    { level: 13, label: "大师", summary: "顶尖技巧型曲目（高速琶音/点弦/变速）" },
    { level: 14, label: "传奇", summary: "Holdsworth / Vai / Yngwie 级技巧与音乐语言" },
    { level: 15, label: "巅峰", summary: "技术顶点：Donna Lee / 恰空 / Birds of Fire" },
];

export type DifficultyTier = "beginner" | "intermediate" | "advanced" | "expert" | "master";

export function isValidDifficulty(n: unknown): boolean {
    return typeof n === "number" && Number.isFinite(n) && n >= 0 && n < MAX_DIFFICULTY + 1;
}

/** 小数难度取整到等级（如 7.42 → 7） */
export function difficultyLevel(n: number): number {
    return Math.max(0, Math.min(MAX_DIFFICULTY, Math.floor(n)));
}

/** 两位小数显示 */
export function formatDifficulty(n: number): string {
    return Number.isFinite(n) ? Number(n).toFixed(2) : "0.00";
}

export function difficultyTier(n: number): DifficultyTier {
    const lv = difficultyLevel(n);
    if (lv <= 2) return "beginner";
    if (lv <= 6) return "intermediate";
    if (lv <= 9) return "advanced";
    if (lv <= 12) return "expert";
    return "master";
}

export function difficultyLabel(n: number): string {
    const meta = DIFFICULTY_LEVELS[difficultyLevel(n)];
    return meta ? meta.label : "";
}

export function difficultySummary(n: number): string {
    const meta = DIFFICULTY_LEVELS[difficultyLevel(n)];
    return meta ? meta.summary : "";
}

export function difficultyTitle(n: number): string {
    if (!isValidDifficulty(n)) return "未评级";
    return `吉他难度 ${formatDifficulty(n)} · ${difficultyLabel(n)}：${difficultySummary(n)}`;
}

export const TIER_LABELS: Record<DifficultyTier, string> = {
    beginner: "入门区（0–2）",
    intermediate: "中级区（3–6）",
    advanced: "高级区（7–9）",
    expert: "专家区（10–12）",
    master: "大师区（13–15）",
};

// osu! 星数难度配色光谱（ppy/osu OsuColour.Color4ForStarDifficulty，见 GitHub discussion #32335）
export const OSU_STAR_SPECTRUM: [number, string][] = [
    [0.1, "#aaaaaa"], [0.1, "#4290fb"], [1.25, "#4fc0ff"], [2.0, "#4fffd5"],
    [2.5, "#7cff4f"], [3.3, "#f6f05c"], [4.2, "#ff8068"], [4.9, "#ff4e6f"],
    [5.8, "#c645b8"], [6.7, "#6563de"], [7.7, "#18158e"], [9.0, "#000000"],
];
function hexToRgb(h: string): [number, number, number] {
    const v = parseInt(h.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function sampleOsuSpectrum(star: number): string {
    const stops = OSU_STAR_SPECTRUM;
    if (star <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        if (star <= stops[i][0]) {
            const [s0, c0] = stops[i - 1]; const [s1, c1] = stops[i];
            const t = s0 === s1 ? 0 : (star - s0) / (s1 - s0);
            const a = hexToRgb(c0); const b = hexToRgb(c1);
            return "#" + a.map((x, k) => Math.round(x + (b[k] - x) * t).toString(16).padStart(2, "0")).join("");
        }
    }
    return stops[stops.length - 1][1];
}
export function levelStar(n: number): number {
    return 0.1 + (difficultyLevel(n) / MAX_DIFFICULTY) * 7.6;
}
export function levelColour(n: number): string { return sampleOsuSpectrum(levelStar(n)); }
function luminance(hex: string): number {
    const [r, g, b] = hexToRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function levelOnColour(n: number): string { return luminance(levelColour(n)) > 0.42 ? "#14181d" : "#ffffff"; }

// ---- osu!lazer 选歌页用的「星级」换算：Lv.0 → 0.00★，Lv.16.0 → 9.00★，线性映射，保留两位小数 ----
export function difficultyToStars(n: number): number {
    const v = Number.isFinite(n) ? Math.max(0, Math.min(16, n)) : 0;
    return Math.round(((v * 9) / 16) * 100) / 100;
}
/** 星数对应 osu! 星数光谱色（0.1–9.0★；上限略收一点，避免极深色在黑底上看不见） */
export function starColour(n: number): string {
    return sampleOsuSpectrum(Math.max(0.1, Math.min(8.3, difficultyToStars(n))));
}
export function starOnColour(n: number): string {
    return luminance(starColour(n)) > 0.42 ? "#14181d" : "#ffffff";
}
