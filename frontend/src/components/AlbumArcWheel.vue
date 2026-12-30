<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { difficultyLabel, difficultyToStars, starColour } from "../difficulty.js";

/**
 * A dense, band-first picker inspired by osu!'s song wheel.
 *
 * A band is one row in the wheel. The selected band opens into a compact
 * (1–5 column) difficulty grid; all other bands stay visible as tight rows
 * around it. Clicking a difficulty selects it, and double-clicking / clicking
 * its play button starts the chart.
 */
type BandTab = {
    id: string;
    title?: string;
    baseTitle?: string;
    artist?: string;
    part?: string;
    levelLabel?: string;
    difficulty?: number | null;
    rated?: boolean;
    zhTitle?: string;
    bpm?: number | null;
    setRef?: AlbumSet;
};
type AlbumSet = {
    key: string;
    title: string;
    artist: string;
    label?: string;
    avatar?: string;
    zhArtist?: string;
    cover?: string;
    rows?: BandTab[];
    tabs: BandTab[];
    rated: boolean;
    maxDiff: number;
    minDiff: number;
};

const props = defineProps<{
    sets: AlbumSet[];
    activeKey: string;
    activeTrackId?: string | number | null;
}>();
const emit = defineEmits<{
    (event: "select", set: AlbumSet, index: number): void;
    (event: "play", set: AlbumSet): void;
    (event: "track-select", tab: BandTab): void;
    (event: "track-play", tab: BandTab): void;
    (event: "beat-preview", tab: BandTab | null, set: AlbumSet | null): void;
}>();

const root = ref<HTMLElement | null>(null);
const layout = reactive({ w: 0, h: 0 });
let resizeObserver: ResizeObserver | null = null;

function measure() {
    const el = root.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    layout.w = Math.round(rect.width);
    layout.h = Math.round(rect.height);
}

const count = computed(() => props.sets.length);
const activeIndex = computed(() => {
    const i = props.sets.findIndex((set) => set.key === props.activeKey);
    return i >= 0 ? i : 0;
});
const activeSet = computed(() => props.sets[activeIndex.value] || null);

/**
 * Fit the maximum number of bands into the actual pane. The rows keep an
 * almost constant height, so a library with one-tab bands shows 13 cards on a
 * 1440×900 window, and even a band with a dozen sheets still leaves ten or
 * more surrounding bands visible. Additional difficulties scroll inside the
 * active grid instead of pushing the wheel off-screen.
 */
const geometry = computed(() => {
    const w = Math.max(1, layout.w);
    const h = Math.max(1, layout.h);
    const compact = w < 480 || h < 470;
    const maxCols = w >= 760 ? 5 : w >= 580 ? 4 : w >= 430 ? 3 : w >= 300 ? 2 : 1;
    const sideH = h >= 620 ? 42 : h >= 500 ? 40 : h >= 380 ? 34 : 30;
    const gap = h >= 620 ? 3 : h >= 480 ? 2.5 : 2;
    const activeH = h >= 620 ? 58 : h >= 480 ? 54 : 46;
    const rowH = h >= 620 ? 31 : 28;
    const rowGap = 3;
    const rowsTop = 4;
    const activeBottom = 5;
    const maxLines = h >= 480 ? 3 : 2;
    const rows = activeSet.value?.rows || activeSet.value?.tabs || [];
    // A band with only one or two charts should not squeeze them into narrow
    // columns just because the pane is wide: let those few titles breathe.
    const cols = Math.min(maxCols, Math.max(1, rows.length));
    const totalLines = rows.length ? Math.ceil(rows.length / cols) : 0;
    const visibleLines = Math.min(totalLines, maxLines);
    const rowsHeight = visibleLines
        ? visibleLines * rowH + Math.max(0, visibleLines - 1) * rowGap
        : 0;
    const activeGroupH = activeH + rowsTop + rowsHeight + activeBottom;
    const capacity = Math.max(0, Math.floor((h - 8 - activeGroupH) / (sideH + gap)));
    const want = Math.min(16, Math.max(0, count.value - 1));
    const sides = Math.min(want, capacity);
    const up = Math.ceil(sides / 2);
    const down = sides - up;
    return {
        w, h, compact, cols, sideH, gap, activeH, rowH, rowGap, rowsTop, activeBottom,
        maxLines, visibleLines, capacity, sides, up, down,
        rowsMaxH: visibleLines ? visibleLines * rowH + Math.max(0, visibleLines - 1) * rowGap : 0,
    };
});

type RingItem = { set: AlbumSet; index: number; k: number };

const ring = computed<RingItem[]>(() => {
    const total = count.value;
    if (!total || !layout.w || !layout.h) return [];
    const g = geometry.value;
    const start = activeIndex.value - g.up;
    const out: RingItem[] = [];
    for (let k = -g.up; k <= g.down; k += 1) {
        const index = ((start + (k + g.up)) % total + total) % total;
        out.push({ set: props.sets[index], index, k });
    }
    return out;
});

function hueOf(set: AlbumSet) {
    let n = 0;
    const text = (set.label || set.artist || set.title || "").toLowerCase();
    for (let i = 0; i < text.length; i += 1) n = (n * 31 + text.charCodeAt(i)) % 360;
    return n;
}
function initialOf(set: AlbumSet) {
    return (set.label || set.artist || set.title || "♪").trim().charAt(0).toUpperCase();
}
function starOf(set: AlbumSet) {
    return set.rated ? difficultyToStars(set.maxDiff).toFixed(2) : "未评级";
}
function rowStars(row: BandTab) {
    return row.rated && Number.isFinite(Number(row.difficulty)) ? difficultyToStars(Number(row.difficulty)).toFixed(2) : "—";
}
function rowColour(row: BandTab) {
    return row.rated && Number.isFinite(Number(row.difficulty)) ? starColour(Number(row.difficulty)) : "#8b9bb2";
}
function rowTitle(row: BandTab) {
    return row.setRef?.title || row.title || "未命名谱面";
}
function rowPart(row: BandTab) {
    return row.part || row.setRef?.tabs?.find((t) => t.id === row.id)?.part || "原谱";
}
function rowLevel(row: BandTab) {
    if (!row.rated) return "未评级";
    return difficultyLabel(Number(row.difficulty));
}
function rowFullTitle(row: BandTab) {
    return `${rowTitle(row)} · ${rowPart(row)} · ★ ${rowStars(row)} · Lv.${Number(row.difficulty || 0).toFixed(2)}`;
}
function isCurrent(row: BandTab) {
    return props.activeTrackId != null && String(props.activeTrackId) === String(row.id);
}
function defaultRow(set: AlbumSet) {
    const rows = set.rows || set.tabs || [];
    return rows.find((row) => isCurrent(row)) || rows[rows.length - 1] || null;
}
function onImgError(e: Event) {
    const img = e.target as HTMLElement | null;
    if (img) img.style.display = "none";
}

function sideStyle(k: number): Record<string, string | number> {
    const g = geometry.value;
    const abs = Math.abs(k);
    const inset = Math.min(Math.round(g.w * 0.075), 12 + (abs - 1) * 4.5);
    return {
        height: `${g.sideH}px`,
        width: `calc(100% - ${inset}px)`,
        opacity: Math.max(0.75, 1 - Math.max(0, abs - 1) * 0.045),
        zIndex: Math.max(1, 30 - abs),
    };
}

function go(delta: number) {
    const total = count.value;
    if (total < 2) return;
    const next = ((activeIndex.value + delta) % total + total) % total;
    emit("select", props.sets[next], next);
}

function chooseBand(item: RingItem) {
    if (suppressClickUntil > performance.now()) return;
    if (item.k !== 0) emit("select", item.set, item.index);
    previewBand(item.set);
}
function previewBand(set: AlbumSet) {
    const row = defaultRow(set);
    if (row) emit("beat-preview", row, set);
}
function previewRow(row: BandTab) {
    emit("beat-preview", row, row.setRef || activeSet.value);
}
function leaveWheel() {
    emit("beat-preview", null, null);
}

// ---- wheel / drag / keyboard -------------------------------------------------
let wheelAcc = 0;
let wheelLast = 0;
let wheelCooldown = 0;
function onWheel(e: WheelEvent) {
    const now = performance.now();
    if (now < wheelCooldown) { wheelAcc = 0; return; }
    const raw = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (now - wheelLast > 220) wheelAcc = 0;
    wheelLast = now;
    wheelAcc += raw;
    if (Math.abs(wheelAcc) >= 28) {
        const dir = wheelAcc > 0 ? 1 : -1;
        wheelAcc = 0;
        wheelCooldown = now + 115;
        go(dir);
    }
}

let drag: { y: number; step: number; pointerId: number } | null = null;
let suppressClickUntil = 0;
function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || !root.value) return;
    // The difficulty buttons keep their normal click / double-click behaviour.
    if ((e.target as Element | null)?.closest(".track-chip, .arc-band.active .band-card")) return;
    drag = { y: e.clientY, step: 0, pointerId: e.pointerId };
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
}
function onPointerMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dy = e.clientY - drag.y;
    const step = Math.trunc(dy / 34);
    if (Math.abs(step) < 1) return;
    if (e.cancelable) e.preventDefault();
    while (drag.step !== step) {
        go(step > drag.step ? 1 : -1);
        drag.step += step > drag.step ? 1 : -1;
    }
    suppressClickUntil = performance.now() + 110;
}
function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.step !== 0) suppressClickUntil = performance.now() + 130;
    drag = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
}
function onKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); go(-1); }
    else if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); go(1); }
    else if (e.key === "Home") { e.preventDefault(); if (count.value && activeIndex.value > 0) emit("select", props.sets[0], 0); }
    else if (e.key === "End") { e.preventDefault(); if (count.value && activeIndex.value < count.value - 1) emit("select", props.sets[count.value - 1], count.value - 1); }
    else if (e.key === "Enter" && activeSet.value) { e.preventDefault(); emit("play", activeSet.value); }
}

onMounted(() => {
    measure();
    resizeObserver = new ResizeObserver(measure);
    if (root.value) resizeObserver.observe(root.value);
});
onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
});
</script>

<template>
    <div
        ref="root"
        class="arc-stage"
        :class="{ compact: geometry.compact }"
        :style="{ '--arc-row-h': geometry.rowH + 'px' }"
        tabindex="0"
        role="listbox"
        aria-label="按乐队浏览谱面。上下滚轮或拖动切换乐队，回车开始当前谱面。"
        @wheel.prevent="onWheel"
        @pointerdown="onPointerDown"
        @keydown="onKeydown"
        @mouseleave="leaveWheel"
    >
        <div class="arc-ambient" aria-hidden="true">
            <i></i><i></i><i></i>
        </div>

        <div class="arc-deck" :style="{ gap: geometry.gap + 'px' }">
            <template v-for="item in ring" :key="item.set.key">
                <!-- 当前乐队：一条紧凑乐队栏 + 下方所有的谱面难度 -->
                <section
                    v-if="item.k === 0"
                    class="arc-band active"
                    role="option"
                    :aria-selected="true"
                    :data-band-key="item.set.key"
                    :style="{
                        '--band-h': hueOf(item.set),
                        '--arc-active-h': geometry.activeH + 'px',
                    }"
                >
                    <button
                        type="button"
                        class="band-card active-card"
                        :title="`${item.set.label || item.set.artist} · ${item.set.tabs.length} 张谱面（当前乐队）`"
                        @click="chooseBand(item)"
                        @dblclick.stop="emit('play', item.set)"
                        @mouseenter="previewBand(item.set)"
                    >
                        <span class="band-cover">
                            <img v-if="item.set.cover" :src="item.set.cover" alt="" draggable="false" @error="onImgError" />
                            <b>{{ initialOf(item.set) }}</b>
                            <i class="band-eq" aria-hidden="true"><em></em><em></em><em></em></i>
                        </span>
                        <span class="band-copy">
                            <span class="band-kicker">BAND <i>·</i> {{ item.set.tabs.length }} 张谱面</span>
                            <strong class="band-name">{{ item.set.label || item.set.artist }}</strong>
                        </span>
                        <span class="band-best active-best">
                            <small>最高星级</small>
                            <b>★ {{ starOf(item.set) }}</b>
                        </span>
                        <span class="band-live"><i></i>正在浏览</span>
                        <span class="band-chevron" aria-hidden="true">⌄</span>
                    </button>

                    <div
                        class="track-grid"
                        role="group"
                        :aria-label="`${item.set.label || item.set.artist} 的全部谱面`"
                        :style="{
                            gridTemplateColumns: `repeat(${geometry.cols}, minmax(0, 1fr))`,
                            maxHeight: geometry.rowsMaxH + 'px',
                        }"
                    >
                        <button
                            v-for="row in (item.set.rows || item.set.tabs)"
                            :key="row.id"
                            type="button"
                            class="track-chip"
                            :class="{ current: isCurrent(row), unrated: !row.rated }"
                            :style="{ '--tc': rowColour(row) }"
                            :title="rowFullTitle(row) + ' · 单击选中，双击演奏'"
                            :aria-label="rowFullTitle(row)"
                            :aria-current="isCurrent(row) ? 'true' : undefined"
                            :data-row-id="row.id"
                            @click.stop="emit('track-select', row); previewRow(row)"
                            @dblclick.stop="emit('track-play', row)"
                            @mouseenter="previewRow(row)"
                        >
                            <span class="tc-dot" aria-hidden="true"></span>
                            <span class="tc-copy">
                                <b class="tc-title">{{ rowTitle(row) }}</b>
                                <small><i v-if="row.part">{{ row.part }} · </i>{{ rowLevel(row) }}</small>
                            </span>
                            <span class="tc-star">{{ row.rated ? "★ " + rowStars(row) : "NEW" }}</span>
                            <span
                                class="tc-play"
                                role="button"
                                tabindex="0"
                                :aria-label="`演奏 ${rowTitle(row)}`"
                                title="直接演奏"
                                @click.stop="emit('track-play', row)"
                                @keydown.enter.stop.prevent="emit('track-play', row)"
                                @keydown.space.stop.prevent="emit('track-play', row)"
                            >▶</span>
                        </button>
                    </div>
                </section>

                <!-- 周围乐队：等高、等高信息的密集索引条 -->
                <button
                    v-else
                    type="button"
                    class="arc-band ghost band-card"
                    role="option"
                    :aria-selected="false"
                    :data-band-key="item.set.key"
                    :style="{ ...sideStyle(item.k), '--band-h': hueOf(item.set) }"
                    :title="`${item.set.label || item.set.artist} · ${item.set.tabs.length} 张谱面`"
                    @click="chooseBand(item)"
                    @dblclick.stop="emit('play', item.set)"
                    @mouseenter="previewBand(item.set)"
                >
                    <span class="band-cover">
                        <img v-if="item.set.cover" :src="item.set.cover" alt="" draggable="false" loading="lazy" @error="onImgError" />
                        <b>{{ initialOf(item.set) }}</b>
                    </span>
                    <span class="band-copy">
                        <strong class="band-name">{{ item.set.label || item.set.artist }}</strong>
                        <small class="band-sub">{{ item.set.tabs.length }} 张谱面<i v-if="item.set.zhArtist"> · {{ item.set.zhArtist }}</i></small>
                    </span>
                    <span class="band-best">★ {{ starOf(item.set) }}</span>
                    <span class="band-arrow" aria-hidden="true">›</span>
                </button>
            </template>
        </div>

        <div v-if="!ring.length" class="arc-empty">当前筛选下没有可浏览的乐队</div>
    </div>
</template>

<style scoped lang="scss">
.arc-stage {
    position: relative;
    flex: 1 1 auto;
    align-self: stretch;
    width: 100%;
    min-width: 0;
    min-height: 300px;
    margin-top: 4px;
    overflow: hidden;
    border-radius: 20px;
    outline: none;
    isolation: isolate;
    user-select: none;
    touch-action: none;
    color: #f6f4ff;
    font-family: inherit;
    &:focus-visible { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--sk-accent, #b287ff) 72%, transparent); }
}
.arc-stage::before {
    content: "";
    position: absolute;
    inset: 4px 0 3px 0;
    border-radius: 19px;
    pointer-events: none;
    background:
        radial-gradient(ellipse 70% 58% at 52% 50%, rgba(128, 101, 218, 0.13), transparent 69%),
        linear-gradient(180deg, rgba(12, 18, 31, 0.27), rgba(10, 15, 28, 0.12) 35%, rgba(10, 15, 28, 0.24));
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 7%, #000 93%, transparent 100%);
    mask-image: linear-gradient(to bottom, transparent 0, #000 7%, #000 93%, transparent 100%);
    z-index: 0;
}

.arc-ambient { position: absolute; inset: 0; pointer-events: none; z-index: 0; overflow: hidden; border-radius: inherit; opacity: .78;
    i { position: absolute; display: block; border-radius: 50%; }
    i:nth-child(1) { width: 430px; height: 430px; right: -5%; top: 27%; border: 1px solid rgba(188, 164, 255, .13); box-shadow: 0 0 0 38px rgba(188, 164, 255, .025), inset 0 0 46px rgba(157, 125, 255, .06); }
    i:nth-child(2) { width: 280px; height: 280px; right: 14%; top: 39%; border: 1px dashed rgba(132, 222, 243, .12); }
    i:nth-child(3) { left: 8%; top: 21%; width: 3px; height: 3px; background: #fff; box-shadow: 0 0 14px 4px #b896ff, 184px -46px 0 0 #74e0ff, 530px 362px 0 0 #ffc9e6, 18px 310px 0 0 #b696ff; opacity: .65; }
}

.arc-deck {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    padding: 3px 7px 5px;
    overflow: hidden;
}

.arc-band {
    flex: 0 0 auto;
    min-width: 0;
    padding: 0;
    border: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
}

.band-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    margin: 0 auto;
    padding: 0 11px 0 9px;
    overflow: hidden;
    border-radius: 10px;
    border: 1px solid hsla(var(--band-h, 252), 52%, 78%, .19);
    background:
        linear-gradient(92deg, hsla(var(--band-h, 252), 54%, 48%, .31) 0%, hsla(var(--band-h, 252), 43%, 32%, .17) 31%, rgba(19, 23, 38, .79) 69%, rgba(15, 19, 32, .73) 100%);
    box-shadow: 0 3px 10px rgba(3, 5, 13, .25), inset 0 1px 0 rgba(255, 255, 255, .055);
    backdrop-filter: blur(12px) saturate(1.12);
    transition: transform .18s cubic-bezier(.2, .8, .2, 1), border-color .18s, filter .18s, box-shadow .18s, background .18s;
    &::before {
        content: "";
        position: absolute; left: 0; top: 9px; bottom: 9px; width: 2px; border-radius: 2px;
        background: hsla(var(--band-h, 252), 73%, 76%, .68);
        opacity: .55;
    }
    &:hover, &:focus-visible {
        outline: none;
        z-index: 40;
        transform: translateX(3px);
        filter: brightness(1.14);
        border-color: hsla(var(--band-h, 252), 78%, 82%, .5);
        box-shadow: 0 5px 17px rgba(3, 5, 13, .4), 0 0 18px hsla(var(--band-h, 252), 80%, 63%, .12), inset 0 1px 0 rgba(255, 255, 255, .12);
    }
    &:active { transform: translateX(1px) scale(.995); }
}

.band-cover {
    position: relative;
    flex: 0 0 32px;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(145deg, hsl(var(--band-h, 252) 62% 52%), hsl(var(--band-h, 252) 58% 27%));
    box-shadow: 0 2px 7px rgba(0, 0, 0, .35), 0 0 0 1px rgba(255, 255, 255, .26);
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }
    b { font-size: 15px; line-height: 1; font-weight: 850; color: rgba(255, 255, 255, .92); text-shadow: 0 1px 4px rgba(0, 0, 0, .3); }
}
.band-copy { display: flex; flex-direction: column; justify-content: center; gap: 2px; flex: 1 1 auto; min-width: 0; }
.band-kicker {
    font-size: 8.5px; line-height: 1; font-weight: 800; letter-spacing: .115em; text-transform: uppercase;
    color: hsla(var(--band-h, 252), 78%, 83%, .85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    i { font-style: normal; opacity: .7; }
    &::before { content: "●"; font-size: 6px; margin-right: 3px; vertical-align: 1px; color: var(--sk-accent, #d0afff); }
}
.band-name { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 750; line-height: 1.12; color: rgba(255, 255, 255, .94); letter-spacing: -.005em; }
.ghost .band-name { font-size: 13.5px; text-shadow: 0 1px 3px rgba(0, 0, 0, .42); }
.band-sub { display: block; margin-top: 1px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 9.5px; font-weight: 500; line-height: 1.05; color: rgba(213, 218, 239, .57); font-style: normal; i { font-style: normal; opacity: .8; } }
.band-best { flex: 0 0 auto; margin-left: auto; font-size: 10.5px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: .01em; color: hsl(var(--band-h, 252) 45% 88%); opacity: .9; white-space: nowrap; }
.band-arrow { flex: 0 0 auto; width: 9px; font-size: 18px; line-height: 1; font-weight: 400; color: rgba(255, 255, 255, .47); transform: translateY(-1px); }

.arc-band.active { position: relative; z-index: 45; pointer-events: auto; }
.band-card.active-card {
    height: var(--arc-active-h, 58px);
    flex: 0 0 var(--arc-active-h, 58px);
    gap: 11px;
    padding: 0 14px 0 10px;
    cursor: pointer;
    text-align: left;
    border-radius: 13px;
    border-color: color-mix(in srgb, var(--sk-accent, #b68bff) 56%, rgba(255,255,255,.36));
    background:
        linear-gradient(96deg, color-mix(in srgb, var(--sk-accent, #a476ff) 35%, rgba(26, 27, 53, .96)) 0%, color-mix(in srgb, hsl(var(--band-h, 252) 60% 42%) 42%, rgba(18, 22, 43, .95)) 38%, rgba(22, 26, 47, .96) 100%);
    box-shadow: 0 0 0 1px rgba(255, 255, 255, .12), 0 8px 25px rgba(4, 5, 17, .47), 0 0 28px color-mix(in srgb, var(--sk-accent, #a476ff) 25%, transparent), inset 0 1px 0 rgba(255, 255, 255, .22);
    backdrop-filter: blur(15px) saturate(1.18);
    &::before { left: 0; top: 0; bottom: 0; width: 4px; border-radius: 13px 0 0 13px; opacity: .95; background: linear-gradient(180deg, #e4d5ff, var(--sk-accent, #a97bff), #69e5ff); box-shadow: 0 0 12px var(--sk-accent, #a97bff); }
    &::after { content: ""; position: absolute; left: 4px; right: 0; bottom: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(198, 222, 255, .30), transparent); }
    &:hover { transform: translateY(-1px); border-color: color-mix(in srgb, var(--sk-accent, #b68bff) 68%, white); filter: none; }
    .band-cover { flex-basis: 42px; width: 42px; height: 42px; border-radius: 11px; box-shadow: 0 3px 10px rgba(0, 0, 0, .42), 0 0 0 1.5px rgba(255, 255, 255, .43), 0 0 16px color-mix(in srgb, var(--sk-accent, #9d77ff) 35%, transparent); b { font-size: 20px; } }
    .band-kicker { font-size: 9px; color: color-mix(in srgb, var(--sk-accent, #cfb5ff) 58%, white); }
    .band-name { margin-top: 1px; font-size: 18px; font-weight: 820; letter-spacing: -.012em; color: #fff; text-shadow: 0 1px 8px rgba(0, 0, 0, .25); }
    .band-live { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border-radius: 999px; font-size: 9px; font-weight: 700; line-height: 1; white-space: nowrap; color: #fff1fb; background: rgba(255, 111, 198, .16); border: 1px solid rgba(255, 160, 222, .31); i { width: 5px; height: 5px; border-radius: 50%; background: #ff8cd2; box-shadow: 0 0 7px #ff65c7; animation: arc-live 1.4s ease-in-out infinite; } }
    .band-best.active-best { margin-left: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; padding-left: 4px; opacity: 1; small { font-size: 8.5px; line-height: 1; color: rgba(228, 226, 255, .6); font-weight: 600; letter-spacing: .03em; } b { font-size: 12px; font-weight: 850; color: #ffe3b2; padding: 3px 7px; border-radius: 6px; background: rgba(255, 189, 89, .13); border: 1px solid rgba(255, 207, 131, .21); line-height: 1; } }
    .band-chevron { flex: 0 0 auto; font-size: 16px; color: rgba(255, 255, 255, .56); transform: translateY(-2px); }
}
.band-eq { position: absolute; right: 2px; bottom: 2px; z-index: 2; display: flex; align-items: flex-end; gap: 1.5px; height: 10px; padding: 2px 3px; border-radius: 4px; background: rgba(12, 9, 29, .69);
    em { display: block; width: 2px; border-radius: 1px; background: #fff; animation: arc-eq .82s ease-in-out infinite alternate; }
    em:nth-child(1) { height: 4px; animation-delay: -.2s; } em:nth-child(2) { height: 7px; animation-delay: -.48s; } em:nth-child(3) { height: 3px; animation-delay: -.05s; }
}
@keyframes arc-eq { from { transform: scaleY(.35); } to { transform: scaleY(1); } }
@keyframes arc-live { 0%,100% { opacity: .5; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.14); } }

.track-grid {
    display: grid;
    gap: 3px 5px;
    margin: 4px 2px 0 9px;
    padding: 0 4px 1px 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--sk-accent, #a97bff) 55%, transparent) transparent;
    animation: arc-open .22s cubic-bezier(.2, .8, .2, 1) both;
    &::-webkit-scrollbar { width: 4px; }
    &::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--sk-accent, #a97bff) 55%, transparent); border-radius: 4px; }
}
@keyframes arc-open { from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: none; } }

.track-chip {
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    height: var(--arc-row-h, 30px);
    min-width: 0;
    padding: 0 4px 0 7px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--tc) 35%, rgba(255,255,255,.08));
    background: linear-gradient(96deg, color-mix(in srgb, var(--tc) 23%, rgba(18, 22, 38, .97)) 0%, rgba(25, 29, 48, .9) 68%, rgba(20, 24, 42, .86) 100%);
    box-shadow: inset 2px 0 color-mix(in srgb, var(--tc) 76%, transparent), 0 2px 6px rgba(2, 4, 12, .18);
    color: #fff;
    font: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    transition: transform .14s, filter .14s, border-color .14s, background .14s, box-shadow .14s;
    &:hover, &:focus-visible {
        outline: none;
        z-index: 2;
        filter: brightness(1.18);
        transform: translateY(-1px);
        border-color: color-mix(in srgb, var(--tc) 64%, white);
        background: linear-gradient(96deg, color-mix(in srgb, var(--tc) 35%, rgba(24, 27, 49, .97)) 0%, rgba(42, 44, 72, .96) 100%);
        box-shadow: inset 2px 0 var(--tc), 0 4px 12px rgba(2, 4, 12, .32), 0 0 14px color-mix(in srgb, var(--tc) 22%, transparent);
    }
    &.current {
        border-color: color-mix(in srgb, var(--sk-accent, #a97bff) 72%, white);
        background: linear-gradient(96deg, color-mix(in srgb, var(--sk-accent, #9a72ff) 50%, rgba(29, 31, 63, .96)) 0%, color-mix(in srgb, var(--tc) 24%, rgba(27, 31, 57, .96)) 66%, rgba(35, 41, 68, .96) 100%);
        box-shadow: inset 2px 0 #eadcff, 0 0 0 1px color-mix(in srgb, var(--sk-accent, #a97bff) 32%, transparent), 0 4px 14px rgba(2, 4, 12, .33), 0 0 19px color-mix(in srgb, var(--sk-accent, #a97bff) 24%, transparent);
        &::after { content: ""; position: absolute; right: 0; top: 5px; bottom: 5px; width: 1px; border-radius: 1px; background: color-mix(in srgb, var(--sk-accent, #bda8ff) 75%, white); opacity: .8; }
    }
    &.unrated { --tc: #8b9bb5; }
    .compact & { padding-right: 2px; }
}
.tc-dot { flex: 0 0 5px; width: 5px; height: 5px; border-radius: 50%; background: var(--tc); box-shadow: 0 0 7px color-mix(in srgb, var(--tc) 58%, transparent); }
.tc-copy { display: flex; flex-direction: column; justify-content: center; gap: 1px; flex: 1 1 auto; min-width: 0; line-height: 1; }
.tc-title { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10.5px; line-height: 12px; font-weight: 750; color: rgba(255, 255, 255, .96); letter-spacing: -.008em; }
.tc-copy small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 8px; line-height: 9px; color: color-mix(in srgb, var(--tc) 55%, #ced3ec); font-weight: 600; font-style: normal; letter-spacing: .008em; i { font-style: normal; opacity: .9; } }
.tc-star { flex: 0 0 auto; align-self: center; padding: 2px 4px; border-radius: 4px; font-size: 8px; line-height: 10px; font-weight: 820; font-variant-numeric: tabular-nums; color: #111420; background: var(--tc); box-shadow: 0 1px 5px rgba(0, 0, 0, .24); white-space: nowrap; }
.tc-play { flex: 0 0 auto; display: none; align-items: center; justify-content: center; width: 21px; height: 21px; border-radius: 6px; font-size: 8px; color: #171025; background: #f5eaff; box-shadow: 0 0 11px rgba(209, 175, 255, .45); transition: transform .12s, background .12s; &:hover { transform: scale(1.08); background: #fff; } }
.track-chip.current .tc-play, .track-chip:hover .tc-play, .track-chip:focus-within .tc-play { display: inline-flex; }
.track-chip.current .tc-star { background: color-mix(in srgb, var(--tc) 82%, white); }
.track-chip.current .tc-copy small { color: rgba(238, 231, 255, .88); }

.arc-empty { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 650; color: rgba(230, 230, 247, .65); }

.compact {
    .band-sub, .band-best:not(.active-best) { display: none; }
    .band-card.active-card { .band-live { display: none; } .band-name { font-size: 16px; } }
    .track-grid { margin-left: 4px; gap: 2px; }
    .tc-dot { display: none; }
    .arc-deck { padding-left: 4px; padding-right: 4px; }
}

@media (max-width: 760px) {
    .arc-stage { flex: 0 0 auto; height: 478px; min-height: 478px; margin-top: 8px; touch-action: pan-y; }
}
@media (prefers-reduced-motion: reduce) {
    .track-grid, .band-eq em, .band-live i { animation: none; }
    .band-card, .track-chip { transition: none; }
}
</style>
