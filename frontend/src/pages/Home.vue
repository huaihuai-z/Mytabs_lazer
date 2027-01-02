<script>
// 与 backend/scoreAnalyzer.ts 的 ANALYTICS_VERSION 保持一致；不一致的旧缓存会被重新扫描。
const ANALYTICS_VERSION = 8;
// Layered vector glass. Only the two crossfade slots hold rendered artwork.
function glassArtwork(tone, variant, drift) {
    const n=parseInt(tone.slice(1),16);
    const [r,g,b]=[n>>16,(n>>8)&255,n&255].map(x=>x/255);
    const mx=Math.max(r,g,b),d=mx-Math.min(r,g,b);
    const h=d<.04 ? 218 : (360+60*(mx===r?(g-b)/d:mx===g?2+(b-r)/d:4+(r-g)/d))%360;
    const c=(deg,s,l)=>"hsl("+Math.round((h+deg+360)%360)+","+s+"%,"+l+"%)";
    let pieces="";
    const ring=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
    if(variant===0){
        for(const [x,y,r] of [[970,505,320],[595,255,154],[584,714,225],[1128,156,93],[772,536,56],[840,172,33],[368,426,84],[1152,736,130],[748,828,44]]){
            pieces+='<g fill="url(#bubble)">'+ring(x,y,r)+'</g><path d="M'+(x-r*.86)+' '+(y-r*.32)+'a'+r*.92+' '+r*.92+' 0 0 1 '+r*.54+' '+(-r*.54)+'" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="2.5"/>';
        }
    }else if(variant===1){
        pieces='<g transform="rotate(-24 800 450)">';
        for(let i=-3;i<=4;i++){
            pieces+='<rect x="'+(744+i*151)+'" y="'+(i%2?-145:128)+'" width="229" height="980" rx="114" fill="url(#pane)" opacity="'+(.92-Math.abs(i)*.11)+'"/>';
        }
        pieces+='</g>';
    }else if(variant===2){
        for(const [x,y,s,a] of [[880,450,480,14],[543,654,292,-28],[1040,307,262,48],[642,204,196,7],[843,678,130,44],[767,384,74,32],[1178,756,336,8]]){
            pieces+='<path transform="translate('+x+' '+y+') rotate('+a+') scale('+s/300+')" d="M-32 -250 Q0 -306 32 -250 L260 143 Q291 199 225 199 H-225 Q-291 199 -260 143Z" fill="url(#pane)"/>';
        }
    }else{
        for(let i=0;i<6;i++){
            pieces+='<path transform="translate(0 '+(i*98-236)+')" d="M-60 638 C460 877 626 132 920 295 S1340 492 1660 80 V1200 H-60Z" fill="url(#wave)" stroke-width="1.8"/>';
        }
    }
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs>'+
        '<linearGradient id="base" x2="1" y2=".72"><stop stop-color="'+c(22,38,13)+'"/><stop offset=".52" stop-color="'+c(1,55,36)+'"/><stop offset="1" stop-color="'+c(-34,45,16)+'"/></linearGradient>'+
        '<radialGradient id="aura"><stop stop-color="'+c(-9,91,78)+'" stop-opacity=".93"/><stop offset="1" stop-color="'+c(7,90,59)+'" stop-opacity="0"/></radialGradient>'+
        '<radialGradient id="mist"><stop stop-color="'+c(42,86,72)+'" stop-opacity=".83"/><stop offset="1" stop-color="'+c(34,72,58)+'" stop-opacity="0"/></radialGradient>'+
        '<linearGradient id="pane" x1="0" x2=".94" y2=".35"><stop stop-color="white" stop-opacity=".41"/><stop offset=".14" stop-color="white" stop-opacity=".14"/><stop offset=".73" stop-color="'+c(-20,76,72)+'" stop-opacity=".08"/><stop offset="1" stop-color="'+c(22,63,29)+'" stop-opacity=".39"/></linearGradient>'+
        '<linearGradient id="wave" x1=".5" y1="0" x2=".54" y2=".57"><stop stop-color="white" stop-opacity=".27"/><stop offset=".25" stop-color="'+c(-18,70,67)+'" stop-opacity=".17"/><stop offset="1" stop-color="'+c(22,62,18)+'" stop-opacity=".32"/></linearGradient>'+
        '<radialGradient id="bubble" fx=".26" fy=".19"><stop stop-color="white" stop-opacity=".34"/><stop offset=".56" stop-color="white" stop-opacity=".05"/><stop offset=".94" stop-color="'+c(31,80,54)+'" stop-opacity=".18"/><stop offset="1" stop-color="white" stop-opacity=".32"/></radialGradient>'+
        '<linearGradient id="edge" x2=".78" y2="1"><stop stop-color="white" stop-opacity=".81"/><stop offset=".42" stop-color="white" stop-opacity=".08"/><stop offset="1" stop-color="white" stop-opacity=".44"/></linearGradient></defs>'+
        '<rect width="1600" height="900" fill="url(#base)"/><ellipse cx="915" cy="351" rx="643" ry="550" fill="url(#aura)"/><ellipse cx="574" cy="775" rx="540" ry="407" fill="url(#mist)"/>'+
        '<g transform="translate('+drift+' 0)" stroke="url(#edge)" stroke-width="1.4">'+pieces+'</g><ellipse cx="1030" cy="59" rx="475" ry="310" fill="url(#mist)" opacity=".53"/></svg>';
    return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
}

import { beginEntry, endEntry } from "./scoreEntry.ts";
import { defineComponent } from "vue";
import { notify } from "@kyvg/vue3-notification";
import { baseURL } from "../app.js";
import PulseHeader from "./PulseHeader.vue";
import { prefs, status, playerModule } from "./pulse.ts";
import {
    DIFFICULTY_LEVELS,
    OSU_STAR_SPECTRUM,
    sampleOsuSpectrum,
    difficultyLabel,
    difficultySummary,
    difficultyLevel,
    difficultyToStars,
    starColour,
    starOnColour,
} from "../difficulty.js";
import { coverUrl, placeholderGradient, songZh, artistZh, artistUrl } from "../media.js";
import SkinManager from "../components/SkinManager.vue";
import AlbumArcWheel from "../components/AlbumArcWheel.vue";
import { activeSkin, applySkinToDocument } from "../skins.js";


// Star Rating 滑块直接使用「星级」单位：Lv.0 → 0.00★，Lv.16 → 9.00★
const SS_MIN = 0;
const SS_MAX = 9;

const BANDS = [
    { lo: 0, hi: 2, name: "入门" },
    { lo: 2, hi: 4, name: "初级" },
    { lo: 4, hi: 6, name: "中级" },
    { lo: 6, hi: 8, name: "中高级" },
    { lo: 8, hi: 10, name: "高级" },
    { lo: 10, hi: 12, name: "专业" },
    { lo: 12, hi: 14, name: "大师" },
    { lo: 14, hi: 16, name: "传奇" },
];

function cleanBaseTitle(title) {
    let b = (title || "").trim();
    if (!b) return "Untitled";
    const re = /\s*[（(\[][^（()）\[\]]*[）)\]]\s*$/;
    for (let i = 0; i < 4; i++) {
        const nb = b.replace(re, "").trim();
        if (!nb || nb === b) break;
        b = nb;
    }
    return b || (title || "Untitled").trim();
}

function partLabelOf(title, base) {
    const t = (title || "").trim();
    const idx = t.toLowerCase().indexOf(base.toLowerCase());
    if (idx >= 0) {
        let rest = t.slice(idx + base.length).trim();
        rest = rest.replace(/^[（(\[]\s*/, "").replace(/\s*[）)\]]\s*$/, "").trim();
        if (rest) return rest;
    }
    const m = t.match(/[（(\[]([^（()）\[\]]+)[）)\]]/);
    return m ? m[1].trim() : "原谱";
}

function normArtist(a) {
    const s = (a || "").replace(/\s+/g, " ").trim();
    return s || "Unknown Artist";
}

function fmt2(n) {
    return Number(n || 0).toFixed(2);
}

function fmtClock(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
}

let openedLibrary = false;
export default defineComponent({
    name: "PulseHome",
    components: { SkinManager, AlbumArcWheel, PulseHeader },
    data() {
        return {
            tabList: [],
            ready: false,
            coldStart: !openedLibrary,
            scene: "boot",
            status, prefs, refreshing:false, refreshError:"",
            loadError: "",

            // ---- osu!lazer song select v2 state ----
            // osu 层级：乐队 = 一级分组面板（PanelGroup），曲目 = 二级，难度低→高 = 三级
            searchQuery: "",
            sortMode: "title",
            groupMode: "artist",
            browseView: "arc",
            collection: "all",
            starMin: SS_MIN,
            starMax: SS_MAX,
            showConverts: true,
            statTrack:"", techFilter:"", scanning:false, analyticsMax:null,
            labels:{bends:"推弦",slides:"滑音",whammy:"摇把",hammerPulls:"击勾弦",taps:"点弦",harmonics:"泛音",palmMutes:"闷音",deadNotes:"制音",vibrato:"颤音",letRing:"延音",tremolo:"轮指",rasgueado:"弗拉门戈扫弦",strums:"扫弦"},

            selectedSetKey: "",
            expandedKey: "",
            openBandKey: "",
            selectedTabId: "",
            tabChoice: {},
            bandChoice: {},

            menuHost: "filters",
            menuOpen: null,
            modsOpen: false,
            optionsOpen: false,
            playMenuOpen: false,
            skinPanelOpen: false,
            preview: {
                state: "idle", filename: "", time: 0, start: 0, end: 18, progress: 0,
                message: "正在查找原曲录音…", source: "",
            },

            ctx: { show: false, x: 0, y: 0, type: "", key: "", tabId: "" },

            bgLayers: [
                { url: "", seed: "mytabs" },
                { url: "", seed: "mytabs" },
            ],
            bgActive: 0,
            flashKey: "",

            // prefs
            soundOn: true,
            bgMotion: true,
            compactCards: false,

            // star slider drag
            starDrag: "",

            // clock
            clockText: "",
            runningText: "00:00:00",

            // toast
            toastOn: false,
            toastText: "",

            // PlayerLoader 加载序列
            loaderOn: false,
            cookieSpin: false,
            // BPM audition: beatSerial flips every beat to retrigger the orb's
            // hop without swapping the button node (keeps hover/focus intact).
            beatSerial: 0,
            beatPreviewBpm: 0,
            beatPreviewName: "",

            // ui helpers
            searchFocused: false,
            dragging: false,
            hoverTick: 0,

            sortOptions: [
                { v: "title", label: "标题", zh: "按歌曲名称排序" },
                { v: "stars", label: "难度", zh: "从简单到困难" },
                { v: "artist", label: "艺人", zh: "按歌手或乐队排序" },
                { v: "added", label: "添加日期", zh: "最新收录在前" },
            ],
            groupOptions: [
                { v: "none", label: "不分组", zh: "平铺显示全部曲目" },
                { v: "artist", label: "艺人", zh: "按乐队与歌手归组" },
                { v: "difficulty", label: "难度", zh: "按难度档位归组" },
            ],
            collectionOptions: [
                { v: "all", label: "全部谱面", zh: "浏览整个曲库" },
                { v: "fav", label: "我的收藏", zh: "只显示收藏的谱面" },
                { v: "rated", label: "已评级", zh: "已评定吉他难度" },
                { v: "unrated", label: "未评级", zh: "本地或尚未评定的谱面" },
            ],
        };
    },

    computed: {
        browseSkin() {
            return activeSkin("browse");
        },
        // lazer 圣诞季换装：右下角 logo 戴圣诞帽（12/15 – 1/7，与 lazer 季节性换装窗口一致）
        isXmas() {
            const d = new Date();
            return (d.getMonth() === 11 && d.getDate() >= 15) || (d.getMonth() === 0 && d.getDate() <= 7);
        },
        // 当前谱面难度色（驱动左区胶囊/统计条/版本名，清单 §0.2）
        diffColour() {
            const t = this.activeTab;
            return t && t.rated ? starColour(t.difficulty) : "#8a94a3";
        },
        metrics(){return this.activeTab?.raw.analytics?.schemaVersion===ANALYTICS_VERSION?this.activeTab.raw.analytics:null},
        stats(){return this.scopeStats(this.activeTab)},
        summaryStats(){
            const s=this.stats
            const scope=this.statTrack==="all"?"score":"track"
            const mx=this.analyticsMax?.max?.[scope]||{}
            const defs=[
                ["singleNotes","单音","同一时刻只弹一个音，且不带推弦符号。"],
                ["chords","和弦","同一时刻弹两个及以上音；扫弦也算和弦，带推弦符号的时刻不算。"],
                ["bendHits","推弦","带有推弦符号的时刻，优先于单音与和弦计数。"],
                ["palmMutes","闷音","谱面上的 x 记号；同一时刻任意多个 x 只记 1 个。"],
            ]
            return defs.map(([k,label,tip])=>{
                const value=s?Number(s[k]??0):null
                const max=Number(mx[k]||0)
                const tier=value>0&&max>0?Math.max(1,Math.min(10,Math.ceil((value/max)*10))):0
                return {k,label,tip,value:value??"—",max,tier,pct:tier*10}
            })
        },
        previewTimeText() {
            const s = Math.max(0, Math.floor(this.preview.state === "ready" || this.preview.state === "playing" || this.preview.state === "paused" ? this.preview.time : 0));
            return `0:${String(s).padStart(2, "0")}`;
        },
        // ---------- data enrichment ----------
        enrichedTabs() {
            const out = [];
            for (const t of this.tabList) {
                const base = cleanBaseTitle(t.title);
                const artist = normArtist(t.artist);
                const setKey = (base + " ‖ " + artist).toLowerCase();
                const src = t.originalFilename || "";
                const bpmM = src.match(/(\d+(?:\.\d+)?)\s*BPM/i);
                const barM = src.match(/(\d+)\s*小节/);
                // The original filename carries BPM for many imports. For the
                // remaining tabs, use the actual initial tempo parsed from the
                // score itself (so every local chart drives the same tempo as playback).
                const scoreBpm = Number(t.analytics?.bpm);
                const bpm = bpmM ? Number(bpmM[1]) : Number.isFinite(scoreBpm) && scoreBpm > 0 ? scoreBpm : null;
                const bars = barM ? Number(barM[1]) : null;
                const durSec = bpm && bars ? Math.round((bars * 4 * 60) / bpm) : null;
                const rated = typeof t.difficulty === "number" && Number.isFinite(t.difficulty);
                const part = partLabelOf(t.title, base);
                const ext = (t.filename || "").split(".").pop().toUpperCase();
                out.push({
                    id: String(t.id),
                    raw: t,
                    title: t.title,
                    baseTitle: base,
                    artist,
                    setKey,
                    part,
                    rated,
                    difficulty: rated ? t.difficulty : null,
                    levelLabel: rated ? difficultyLabel(t.difficulty) : "未评级",
                    zhTitle: songZh(base) || "",
                    zhArtist: artistZh(artist) || "",
                    fav: !!t.fav,
                    createdAt: t.createdAt || "",
                    added: t.createdAt ? Date.parse(t.createdAt) : 0,
                    lastAccess: t.lastAccessAt ? Date.parse(t.lastAccessAt) : 0,
                    bpm,
                    bars,
                    durSec,
                    ext,
                });
            }
            return out;
        },

        allSets() {
            const map = new Map();
            for (const t of this.enrichedTabs) {
                let s = map.get(t.setKey);
                if (!s) {
                    s = {
                        key: t.setKey,
                        title: t.baseTitle,
                        artist: t.artist,
                        zhTitle: t.zhTitle,
                        zhArtist: t.zhArtist,
                        cover: coverUrl(t.title) || coverUrl(t.baseTitle) || artistUrl(t.artist) || "",
                        tabs: [],
                        rated: false,
                        added: 0,
                        maxDiff: -1,
                        minDiff: 99,
                        lastAccess: 0,
                    };
                    map.set(t.setKey, s);
                }
                s.tabs.push(t);
                if (t.rated) {
                    s.rated = true;
                    s.maxDiff = Math.max(s.maxDiff, t.difficulty);
                    s.minDiff = Math.min(s.minDiff, t.difficulty);
                }
                s.added = Math.max(s.added, t.added);
                s.lastAccess = Math.max(s.lastAccess, t.lastAccess);
                if (!s.cover) s.cover = coverUrl(t.title) || "";
            }
            for (const s of map.values()) {
                s.tabs.sort((a, b) => {
                    if (a.rated !== b.rated) return a.rated ? -1 : 1;
                    if (a.rated && b.rated && a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
                    return a.title.localeCompare(b.title, undefined, { numeric: true });
                });
            }
            return [...map.values()];
        },

        // tabs after search / star rating / collection / converts
        filteredSets() {
            const tokens = this.parseQuery(this.searchQuery);
            const fullRange = this.starMin <= SS_MIN && this.starMax >= SS_MAX;
            const allowed = [];
            for (const t of this.enrichedTabs) {
                if(this.techFilter&&!this.amount(t.raw.analytics?.score,this.techFilter))continue;
                if (!this.showConverts && !t.rated) continue;
                if (this.collection === "fav" && !t.fav) continue;
                if (this.collection === "rated" && !t.rated) continue;
                if (this.collection === "unrated" && t.rated) continue;
                if (t.rated) {
                    const st = difficultyToStars(t.difficulty);
                    if (st < this.starMin - 1e-6 || st > this.starMax + 1e-6) continue;
                } else if (!fullRange) {
                    continue;
                }
                if (!this.tabMatchesTokens(t, tokens)) continue;
                allowed.push(t);
            }
            const byId = new Map();
            for (const t of allowed) {
                const baseSet = this.allSets.find((s) => s.key === t.setKey);
                if (!baseSet) continue;
                let s = byId.get(t.setKey);
                if (!s) {
                    s = { ...baseSet, tabs: [] };
                    byId.set(t.setKey, s);
                }
                s.tabs.push(t);
            }
            for (const s of byId.values()) {
                s.rated = s.tabs.some((t) => t.rated);
                const ds = s.tabs.filter((t) => t.rated).map((t) => t.difficulty);
                s.maxDiff = ds.length ? Math.max(...ds) : -1;
                s.minDiff = ds.length ? Math.min(...ds) : 99;
                const firstCover = s.tabs.map((t) => coverUrl(t.title)).find(Boolean);
                if (firstCover) s.cover = firstCover;
            }
            return [...byId.values()];
        },

        searchMatches() {
            let n = 0;
            for (const s of this.filteredSets) n += s.tabs.length;
            return n;
        },

        // Bands are the primary browsing unit. Every tab keeps its parent set
        // reference so switching bands never loses the selected version.
        bandGroups() {
            const sets = [...this.filteredSets];
            const cmpTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }) || a.artist.localeCompare(b.artist);
            const cmpArtist = (a, b) => a.artist.localeCompare(b.artist, undefined, { sensitivity: "base" }) || cmpTitle(a, b);
            const g = new Map();
            sets.sort(cmpArtist);
            for (const s of sets) {
                const k = s.artist.toLowerCase();
                if (!g.has(k)) g.set(k, { key: k, label: s.artist, avatar: artistUrl(s.artist), rows: [], sets: [] });
                const grp = g.get(k);
                for (const t of s.tabs) grp.rows.push({ ...t, setRef: s });
                grp.sets.push(s);
            }
            const cmpRow = (a, b) => {
                if (a.rated !== b.rated) return a.rated ? -1 : 1;
                return (a.difficulty - b.difficulty) || String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" });
            };
            const out = [...g.values()];
            for (const x of out) x.rows.sort(cmpRow);
            return out.sort((a, b) => a.label.localeCompare(b.label));
        },

        viewGroups() {
            const sets = [...this.filteredSets];
            const cmpTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }) || a.artist.localeCompare(b.artist);
            const cmpArtist = (a, b) => a.artist.localeCompare(b.artist, undefined, { sensitivity: "base" }) || cmpTitle(a, b);
            const cmpStars = (a, b) => (a.rated === b.rated ? (a.maxDiff - b.maxDiff) || cmpTitle(a, b) : a.rated ? -1 : 1);
            const cmpAdded = (a, b) => b.added - a.added || cmpTitle(a, b);

            if (this.groupMode === "artist") {
                // 两层模型：乐队 = osu PanelBeatmapSet 卡片（封面图/标题/艺人/状态/色点）；
                // 展开后难度行 = 乐队内各谱面（同名拆散，难度低→高，行内样式同 PanelBeatmap）。
                return [{
                    key: "all",
                    label: "",
                    sets: this.bandGroups.map((g) => ({
                        key: "band:" + g.key,
                        title: g.label,
                        artist: `${g.rows.length} 张谱面`,
                        cover: g.avatar || (g.sets.find((s) => s.cover) || {}).cover || "",
                        tabs: g.rows,
                        rated: g.rows.some((t) => t.rated),
                        added: Math.max(0, ...g.rows.map((t) => t.added || 0)),
                        lastAccess: Math.max(0, ...g.rows.map((t) => t.lastAccess || 0)),
                    })),
                    count: this.bandGroups.reduce((n, g) => n + g.rows.length, 0),
                }];
            }
            if (this.groupMode === "difficulty") {
                const groups = BANDS.map((b, i) => ({ key: "b" + i, label: `${b.name} · ${b.lo.toFixed(1)}–${b.hi.toFixed(1)}`, lo: b.lo, hi: b.hi, sets: [] }));
                groups.push({ key: "unrated", label: "未评级 / 本地", sets: [] });
                for (const s of sets) {
                    const idx = s.rated ? BANDS.findIndex((b) => s.maxDiff >= b.lo && s.maxDiff < b.hi) : -1;
                    groups[idx >= 0 ? idx : groups.length - 1].sets.push(s);
                }
                for (const g of groups) {
                    if (g.key === "unrated") g.sets.sort(cmpTitle);
                    else g.sets.sort(cmpStars);
                }
                return groups
                    .filter((g) => g.sets.length)
                    .map((g) => ({ key: g.key, label: g.label, sets: g.sets, count: g.sets.reduce((n, s) => n + s.tabs.length, 0) }));
            }
            // none
            let sorted;
            if (this.sortMode === "artist") sorted = sets.sort(cmpArtist);
            else if (this.sortMode === "stars") sorted = sets.sort(cmpStars);
            else if (this.sortMode === "added") sorted = sets.sort(cmpAdded);
            else sorted = sets.sort(cmpTitle);
            return [{ key: "all", label: "", sets: sorted, count: sorted.reduce((n, s) => n + s.tabs.length, 0) }];
        },

        flatSets() {
            const out = [];
            for (const g of this.viewGroups) out.push(...g.sets);
            return out;
        },

        // lazer BeatmapCarousel 的面板展开模型：谱面集头部 + 展开的难度条。
        // 间距/位移全部取自 ppy/osu 源码常量（SPACING=3，GetSpacingBetweenPanels，
        // Panel.updateXOffset：PanelXOffset+CORNER_RADIUS，折叠谱集 +25*4，难度 +25*2）。
        carouselItems() {
            const items = [];
            const showGroups = this.groupMode === "difficulty"; // 仅难度分组模式有 PanelGroup 条
            const isArtist = this.groupMode === "artist";
            for (const g of this.viewGroups) {
                // osu 模型：点击一次性聚焦；一次只展开一个（乐队/谱集），滚轮不改变焦点
                if (showGroups) {
                    const prevG = items[items.length - 1];
                    items.push({
                        key: "g:" + g.key, type: "group", g, open: this.openBandKey === g.key,
                        count: g.sets.reduce((n, s) => n + s.tabs.length, 0),
                        spread: this.bandSpread(g),
                        gap: prevG ? 6 : 0,
                    });
                }
                for (const s of g.sets) {
                    // artist：s = 乐队卡（PanelBeatmapSet）；none/difficulty：s = 曲集卡
                    const expanded = this.expandedKey === s.key;
                    const selected = this.selectedSetKey === s.key;
                    const prev = items[items.length - 1];
                    let gap = 0;
                    if (prev) gap = prev.type === "group" ? 3 : (selected || expanded || prev.type === "diff" || prev.type === "solo") ? 6 : -3;
                    items.push({ key: "s:" + s.key, type: "set", set: s, band: g.key, selected, expanded, gap });
                    if (expanded) {
                        const tabs = this.osuSortedTabs(s);
                        for (let i = 0; i < tabs.length; i++) {
                            const t = tabs[i];
                            const sel = t.id === this.activeTabId;
                            if (isArtist) {
                                // 乐队展开后的子行 = 各张谱面（样式同难度行；同名拆散，难度低→高）
                                items.push({
                                    key: "d:" + t.id, type: "solo",
                                    set: { key: "tab:" + t.id, title: t.title, artist: s.title },
                                    tab: t, selected: sel, gap: i === 0 ? 3 : sel ? 6 : 3,
                                });
                            } else {
                                items.push({ key: "d:" + t.id, type: "diff", set: s, tab: t, selected: sel, gap: i === 0 ? 3 : sel ? 6 : 3 });
                            }
                        }
                    }
                }
            }
            // osu Panel.updateXOffset 模型（ppy/osu Panel.cs）：
            //   x = CORNER(10) + 未展开/未选中层级（难度 +25*2=50，曲集/分组 +25*4=100）+ 非键盘焦点 +25
            // 选中难度行 10 < 展开曲集 35 < 未选难度行 85 < 未展开曲集 135。
            // 光标/选中在难度之间移动时，各行按该规则互换缩进位置（400ms OutQuint 过渡）。
            const CORNER = 10, ACTIVE_X = 25;
            for (const it of items) {
                if (it.type === "set") {
                    it.xOff = it.selected || it.expanded ? CORNER + ACTIVE_X : CORNER + ACTIVE_X * 4 + ACTIVE_X;
                } else if (it.type === "group") {
                    it.xOff = it.open ? CORNER + ACTIVE_X : CORNER + ACTIVE_X * 4 + ACTIVE_X;
                } else {
                    it.xOff = it.selected ? CORNER : CORNER + ACTIVE_X * 2 + ACTIVE_X;
                }
                it.gap = it.type === "set" ? 4 : 3;
            }
            return items;
        },

        // The arc is the band carousel: one card per artist. Opening a band
        // reveals the individual sheets inside the same card, while every
        // other band stays compact and folded around it.
        arcSets() {
            return this.bandGroups.map((group) => {
                const diffs = group.rows.filter((row) => row.rated).map((row) => row.difficulty);
                const rated = diffs.length > 0;
                return {
                    ...group,
                    kind: "band",
                    title: group.label,
                    artist: group.label,
                    cover: group.avatar || group.sets.find((set) => set.cover)?.cover || "",
                    tabs: group.rows,
                    zhArtist: group.rows.find((row) => row.zhArtist)?.zhArtist || "",
                    rated,
                    maxDiff: rated ? Math.max(...diffs) : -1,
                    minDiff: rated ? Math.min(...diffs) : -1,
                };
            });
        },

        // artist 平铺模式下的全部谱面行（难度升序）
        flatRows() {
            const out = [];
            for (const g of this.viewGroups) if (g.rows) out.push(...g.rows);
            return out;
        },

        viewSignature() {
            return this.viewGroups.map((g) => g.key + ":" + g.sets.map((s) => s.key + "[" + s.tabs.map((t) => t.id).join(",") + "]").join(";")).join("|");
        },

        activeSet() {
            const found = this.flatSets.find((s) => s.key === this.selectedSetKey);
            return found || this.flatSets[0] || null;
        },

        // 左区展示用曲集信息：artist 模式下 activeSet 是乐队卡，取当前谱面的真实曲集（歌名/艺人/封面）
        activeInfoSet() {
            const t = this.activeTab;
            if (t && t.setKey) {
                const songSet = this.allSets.find((s) => s.key === t.setKey);
                if (songSet) return songSet;
            }
            return this.activeSet;
        },

        activeBandKey() {
            return this.activeSet ? this.activeSet.artist.toLowerCase() : "";
        },

        activeTab() {
            if (!this.activeSet) return null;
            const s = this.activeSet;
            const picked = s.tabs.find((t) => t.id === this.selectedTabId);
            if (picked) return picked;
            // default: hardest tab in this filtered set
            const rated = s.tabs.filter((t) => t.rated);
            return rated.length ? rated[rated.length - 1] : s.tabs[0];
        },

        activeTabId() {
            return this.activeTab ? this.activeTab.id : "";
        },

        activeMeta() {
            const t = this.activeTab;
            if (!t) return { duration: "--:--", bpm: "—", bars: "—", stars: "—" };
            return {
                duration: this.metrics ? Math.round(this.metrics.score.durationSec) : null,
                bpm:this.metrics?.bpm||t.bpm||"—",
                bars: t.bars ? `${t.bars} 小节` : "—",
                stars: t.rated ? difficultyToStars(t.difficulty).toFixed(2) : "—",
                est:"按谱面拍号和速度计算，不展开反复",
            };
        },

        statCells() {
            const t = this.activeTab;
            if (!t) return [];
            return [
                { label: "星级", value: t.rated ? difficultyToStars(t.difficulty).toFixed(2) : "—" },
                { label: "难度", value: t.rated ? "Lv." + fmt2(t.difficulty) : "—" },
                { label: "等级", value: t.rated ? `${difficultyLevel(t.difficulty)} · ${t.levelLabel}` : t.levelLabel },
                { label: "序号", value: "#" + t.id },
                { label: "声部", value: t.part },
                { label: "格式", value: t.ext || "—" },
            ];
        },

        detailRows() {
            const t = this.activeTab;
            if (!t) return [];
            const rows = [];
            rows.push(["等级说明", t.rated ? `${difficultyLabel(t.difficulty)}：${difficultySummary(t.difficulty)}` : "未评级（非吉他谱或未评定）"]);
            if (t.rated) rows.push(["星级换算", `★ ${difficultyToStars(t.difficulty).toFixed(2)}（Lv.${fmt2(t.difficulty)} × 9 / 16 = ${difficultyToStars(t.difficulty).toFixed(2)}★）`]);
            if (t.zhTitle || t.zhArtist) rows.push(["中文译名", [t.zhTitle, t.zhArtist].filter(Boolean).join(" · ")]);
            rows.push(["原始来源", (t.raw.originalFilename || "—").trim()]);
            rows.push(["添加时间", t.createdAt ? new Date(t.createdAt).toLocaleDateString("zh-CN") : "—"]);
            if (t.raw.lastAccessAt) rows.push(["最近打开", new Date(t.raw.lastAccessAt).toLocaleString("zh-CN", { hour12: false })]);
            return rows;
        },

        // ---------- tiny control labels ----------
        sortLabel() {
            return (this.sortOptions.find((o) => o.v === this.sortMode) || this.sortOptions[0]).label;
        },
        groupLabel() {
            return (this.groupOptions.find((o) => o.v === this.groupMode) || this.groupOptions[0]).label;
        },
        collectionLabel() {
            return (this.collectionOptions.find((o) => o.v === this.collection) || this.collectionOptions[0]).label;
        },

        activeFiltersHint() {
            const bits = [];
            if (this.starMin > SS_MIN || this.starMax < SS_MAX) bits.push(`★ ${this.starHandleLo}–${this.starHandleHi}`);
            if (this.collection !== "all") bits.push(this.collectionLabel);
            if (!this.showConverts) bits.push("不含未评级");
            if (this.groupMode !== "none") bits.push("按" + this.groupLabel);
            return bits.join(" · ");
        },

        // ---------- star slider ----------
        starLoPct() {
            return ((this.starMin - SS_MIN) / (SS_MAX - SS_MIN)) * 100;
        },
        starHiPct() {
            return ((this.starMax - SS_MIN) / (SS_MAX - SS_MIN)) * 100;
        },
        starHandleLo() {
            return this.starMin <= 0.001 ? "0.0" : this.starMin.toFixed(2);
        },
        starHandleHi() {
            return this.starMax >= SS_MAX - 0.001 ? "∞" : this.starMax.toFixed(2);
        },
        starSelStyle() {
            return {
                left: this.starLoPct + "%",
                width: Math.max(0, this.starHiPct - this.starLoPct) + "%",
            };
        },

        ctxTab() {
            if (this.ctx.type !== "tab") return null;
            return this.enrichedTabs.find((t) => t.id === this.ctx.tabId) || null;
        },
        ctxSet() {
            if (this.ctx.type !== "set") return null;
            return this.flatSets.find((s) => s.key === this.ctx.key) || this.allSets.find((s) => s.key === this.ctx.key) || null;
        },

        /** Tempo shown on the lower-right orb. While a card/difficulty is
         * hovered its own BPM takes over; otherwise the selected tab drives it. */
        beatBpm() {
            const raw = Number(this.beatPreviewBpm || this.activeTab?.bpm || 120);
            return Math.min(280, Math.max(36, Number.isFinite(raw) ? raw : 120));
        },
        beatRound() {
            return Math.round(this.beatBpm);
        },
        beatStyle() {
            return { "--beat-duration": `${(60 / this.beatBpm).toFixed(4)}s` };
        },
    },

    watch: {
        expandedKey(){this.animateFold()},
        openBandKey(){this.animateFold()},
        "status.refresh"(){
            if(!this._disposed && this.ready)this.reloadLibrary();
        },
        diffColour(){this.applyBackground(this.activeInfoSet || this.activeSet)},
        activeTabId(id) {
            this.applyBackground(this.activeInfoSet || this.activeSet);
            this.statTrack="";this.queueStats();
            if(this._disposed || !this.ready)return;
            this.loadPreview(id, this._audioUnlocked === true);
            this.$nextTick(() => this.frameDifficulty(id));
        },
        beatBpm() {
            this.restartBeatClock(false);
        },
        viewSignature() {
            this.ensureSelection(false);
        },
        activeSet: {
            immediate: false,
            handler(set) {
                if (set && set.key !== this._lastBgKey) {
                    this._lastBgKey = set.key;
                    this.applyBackground(this.activeInfoSet || set);
                }
            },
        },
    },

    activated() {
        this._disposed = false;
        this._bootAt = performance.now();
        this._motionPref = window.matchMedia("(prefers-reduced-motion: reduce)");
        this.mountOrbit();
        this._exitOff = window.myTabsNav?.onClosing?.(() => this.exitLibrary());
        this._audioUnlocked = false;
        applySkinToDocument("browse");
        this._sessionStart = Date.now();
        this._onMove = (e) => this.onWindowPointerMove(e);
        this._onUp = (e) => this.onWindowPointerUp(e);
        this._onKey = (e) => this.onGlobalKey(e);
        this._onClick = (e) => this.onGlobalClick(e);
        this._onGesture = () => {
            this._audioUnlocked = true;
            if (this._audio?.state === "suspended") this._audio.resume().catch(() => {});
        };
        window.addEventListener("pointermove", this._onMove, { passive: true });
        window.addEventListener("pointerdown", this._onGesture, { passive: true });
        window.addEventListener("keydown", this._onGesture, { passive: true });
        window.addEventListener("pointerup", this._onUp, { passive: true });
        window.addEventListener("keydown", this._onKey);
        window.addEventListener("mousedown", this._onClick, true);

        if(!this.ready)this.loadPrefs();
        this._maxPoll=0;
        this.loadAnalyticsMax();
        this.tickClock();
        this._clockTimer = setInterval(() => this.tickClock(), 1000);
        // Native pointer; no idle cursor animation loop.
        this.restartBeatClock(false);
        document.documentElement.classList.add("ss-home-active");

        if(!this.ready){
            this.reloadLibrary();
        }else{
            this.scene="browse";
            this.coldStart=false;
            if(this.activeTabId)this.loadPreview(this.activeTabId,false);
            if(this._loadedVersion!==status.refresh || Date.now()-this._loadedAt>120000 || (status.focusTab && !this.tabList.some(t=>String(t.id)===status.focusTab)))this.reloadLibrary();
            else this.restorePlayedTab();
        }
    },
    deactivated(){clearTimeout(this._maxTimer);this.suspendLibrary()},
    beforeUnmount(){this._feedbackContext?.close();clearTimeout(this._maxTimer);this.suspendLibrary()},
    methods:{
animateFold() {
            const list=this.$refs.carousel;
            if (!list || this._foldQueued || this._disposed || this.scene!=="browse" ||
                this._motionPref?.matches || !list.animate) return;
            this._foldQueued=true;
            const box=list.getBoundingClientRect();
            const zoom=box.height/list.offsetHeight || 1;
            const visible=()=>{
                const rows=new Map();
                // Only inspect the visible slice plus the travel of an unfolding row.
                const nodes=list.children;
                let lo=0,hi=nodes.length;
                while(lo<hi){
                    const mid=(lo+hi)>>>1;
                    if(nodes[mid].getBoundingClientRect().bottom<box.top-140*zoom)lo=mid+1;
                    else hi=mid;
                }
                for(let i=lo;i<nodes.length;i++){
                    const node=nodes[i];
                    if(!node.dataset.fold)continue;
                    const rect=node.getBoundingClientRect();
                    if(rect.bottom<box.top-80*zoom)continue;
                    if(rect.top>box.bottom+80*zoom)break;
                    rows.set(node.dataset.fold,{node,rect});
                }
                return rows;
            };
            const before=visible();
            this._foldGhost?.remove();
            this._foldGhost=null;
            this.$nextTick(()=>{
                this._foldQueued=false;
                if(this._disposed || list!==this.$refs.carousel)return;
                for(const anim of this._foldMoves||[])anim.cancel();
                const moves=this._foldMoves=[];
                const after=visible();
                let index=0;
                for(const [key,{node,rect}] of after){
                    const old=before.get(key);
                    if(old){
                        const dy=(old.rect.top-rect.top)/zoom;
                        if(Math.abs(dy)<.5)continue;
                        moves.push(node.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],
                          {composite:'add',duration:345,easing:'cubic-bezier(.22,.82,.22,1)'}));
                    }else if(node.matches('.diff-panel,.bm-row')){
                        moves.push(node.animate([
                            {opacity:0,transform:'translate(42px,-12px) scale(.97)'},
                            {opacity:1,transform:'translate(-2px,0) scale(1)',offset:.82},
                            {opacity:1,transform:'none'}
                        ],{composite:'add',duration:335,delay:Math.min(index++,6)*26,easing:'cubic-bezier(.23,.86,.32,1)',fill:'backwards'}));
                    }
                }
                // Keep exiting cards outside the scroll layout and out of hit testing.
                const layer=document.createElement('div');
                const root=this.$el.getBoundingClientRect();
                Object.assign(layer.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',zIndex:7,
                    left:(box.left-root.left)/zoom+'px',top:(box.top-root.top)/zoom+'px',
                    width:box.width/zoom+'px',height:box.height/zoom+'px'});
                layer.inert=true;
                for(const {node,rect} of before.values()){
                    if(node.isConnected || !node.matches('.diff-panel,.bm-row'))continue;
                    const copy=node.cloneNode(true);
                    copy.removeAttribute('data-row');
                    copy.removeAttribute('data-set');
                    copy.style.cssText+=';position:absolute;left:'+(rect.left-box.left)/zoom+'px;top:'+
                        (rect.top-box.top)/zoom+'px;width:'+rect.width/zoom+'px;height:'+rect.height/zoom+
                        'px;margin:0!important;translate:none!important;transform:none!important;animation:none!important;transition:none!important;overflow:hidden;border-radius:12px 0 0 12px';
                    layer.append(copy);
                }
                if(layer.childElementCount){
                    this._foldGhost=layer;
                    this.$el.append(layer);
                    const out=layer.animate([{opacity:.86},{opacity:0,transform:'translate(36px,-9px)'}],
                        {duration:155,easing:'ease-out',fill:'forwards'});
                    out.onfinish=()=>{layer.remove();if(this._foldGhost===layer)this._foldGhost=null};
                }
                Promise.allSettled(moves.map(a=>a.finished)).then(()=>{if(this._foldMoves===moves)this._foldMoves=null});
            });
        },


        async loadAnalyticsMax(){
            try{
                const r=await fetch(baseURL+"/api/analytics/max",{credentials:"include"})
                if(!r.ok)return
                const data=await r.json()
                if(this._disposed)return
                this.analyticsMax=data
                clearTimeout(this._maxTimer)
                this._maxPoll=(this._maxPoll||0)+1
                if(data&&data.scanned<data.total&&this._maxPoll<120)this._maxTimer=setTimeout(()=>this.loadAnalyticsMax(),1500)
            }catch{/* maxima 拉取失败时条长退化为 0 档，不影响其他功能 */}
        },
        amount(a,k){return a?.[k]??a?.techniques?.[k]},
        scopeStats(t){
            const a=t?.raw.analytics
            if(a?.schemaVersion!==ANALYTICS_VERSION||a.score?.version!==ANALYTICS_VERSION)return null
            if(this.statTrack==="all")return a.score
            const id=Number(this.statTrack||localStorage.getItem("tab-"+t.id+"-trackID")||a.defaultTrack)
            return a.tracks.find(x=>x.id===id)||a.tracks.find(x=>x.id===a.defaultTrack)
        },
        async scanOne(t){
            if(!t||this._disposed||t.analytics?.schemaVersion===ANALYTICS_VERSION&&t.analytics.score?.version===ANALYTICS_VERSION)return
            try{
                const r=await fetch(baseURL+"/api/tab/"+encodeURIComponent(t.id)+"/analytics",{method:"POST",credentials:"include"})
                if(!r.ok)throw Error()
                const data=await r.json()
                if(!data.analytics)throw Error()
                Object.assign(t,data,{scanFailed:false})
            }catch{t.scanFailed=true}
        },
        queueStats(){
            clearTimeout(this._statsTimer)
            this._statsTimer=setTimeout(async()=>{
                const t=this.activeTab
                if(!t||this._disposed)return
                await this.scanOne(t.raw)
                const family=this.allSets.find(x=>x.key===t.setKey)
                for(const item of family?.tabs||[]){
                    if(this.activeTabId!==t.id||this._disposed)return
                    if(item.id!==t.id)await this.scanOne(item.raw)
                }
            },95)
        },
        async filterTech(k){
            this.techFilter=k===this.techFilter?"":k
            if(!this.techFilter||this.scanning)return
            this.scanning=true
            try{
                for(const t of this.tabList){
                    if(!this.techFilter||this._disposed)return
                    if(t.analytics?.schemaVersion!==ANALYTICS_VERSION||t.analytics?.score?.version!==ANALYTICS_VERSION){await this.scanOne(t);await new Promise(r=>setTimeout(r,30))}
                }
            }finally{this.scanning=false}
        },
        suspendLibrary(){
            if(this._disposed)return;
            this._disposed=true;
            this._foldGhost?.remove();
            for(const a of this._foldMoves||[])a.cancel();
            this._nextCover=null;
            this._libraryRequest?.abort();
            this._libraryRequest=null;
            this._previewToken=(this._previewToken||0)+1;
            this._previewRequest?.abort();
            this.cancelPlayer(false);
            this.modsOpen=this.optionsOpen=this.playMenuOpen=this.skinPanelOpen=this.ctx.show=this.toastOn=false;
            this.menuOpen=null;this.starDrag="";this.flashKey="";
            this._exitOff?.();
            clearTimeout(this._bootTimer);
            clearTimeout(this._exitTimer);
            cancelAnimationFrame(this._orbitFrame);
            document.removeEventListener("visibilitychange",this._restartOrbit);
            this._motionPref?.removeEventListener("change",this._motionChange);
            this.detachMeter();
            this.stopGlide();
            cancelAnimationFrame(this._raf);
            cancelAnimationFrame(this._previewRaf);
            window.removeEventListener("pointerdown", this._onGesture);
            window.removeEventListener("keydown", this._onGesture);
            clearInterval(this._clockTimer);
            clearInterval(this._beatTimer);
            this._beatTimer = null;
            clearTimeout(this._toastTimer);
            clearTimeout(this._flashTimer);
            window.removeEventListener("pointermove", this._onMove);
            window.removeEventListener("pointerup", this._onUp);
            window.removeEventListener("keydown", this._onKey);
            window.removeEventListener("mousedown", this._onClick, true);
            document.documentElement.classList.remove("ss-home-active");
            if (this._audio) {
                try { this._audio.close(); } catch { /* ignore */ }
                this._audio=undefined;
            }
            if (this._previewAudio) {
                try { this._previewAudio.pause(); this._previewAudio.removeAttribute("src"); this._previewAudio.load(); } catch { /* ignore */ }
                this._previewAudio = null;
            }
        },

        async reloadLibrary(){
            this._libraryRequest?.abort();
            const request=this._libraryRequest=new AbortController();
            const timer=setTimeout(()=>request.abort(),15000);
            const version=status.refresh;
            this.refreshing=true;
            this.loadError=this.refreshError="";
            try{
                const response=await fetch(baseURL+"/api/tabs",{credentials:"include",signal:request.signal,cache:"no-store"});
                if(this._libraryRequest!==request)return;
                if([401,403].includes(response.status)){this.$router.replace("/login");return}
                if(!response.ok)throw Error("无法读取曲库（"+response.status+"）");
                const data=await response.json();
                if(this._libraryRequest!==request || this._disposed)return;
                if(!Array.isArray(data?.tabs))throw Error("曲库数据格式不正确");
                const restoring=this.ready;
                this.tabList=data.tabs;this.queueStats();
                this.ready=true;
                this._loadedAt=Date.now();this._loadedVersion=version;
                await this.$nextTick();
                if(this._disposed||this._libraryRequest!==request)return;
                if(!restoring)this.initSelection();
                else this.ensureSelection(false);
                this.restorePlayedTab();
                this.finishBoot();
            }catch(err){
                if(this._libraryRequest!==request || this._disposed)return;
                const message=request.signal.aborted?"读取曲库超时":"读取曲库失败，请检查本地服务";
                if(this.ready)this.refreshError=message+"，已保留原列表";
                else this.loadError=message;
            }finally{
                clearTimeout(timer);
                if(this._libraryRequest===request){this._libraryRequest=null;this.refreshing=false}
            }
        },
        // The ring uses a passive copy of the existing player output. Never route
        // playback through WebAudio, so a suspended context cannot mute the song.
        detachMeter() {
            this._meterInput?.disconnect();
            this._meter?.disconnect();
            this._meterStream?.getTracks().forEach(track => track.stop());
            this._meterStream = this._meterInput = this._meter = null;
        },
        attachMeter(file) {
            this.detachMeter();
            if (!file?.captureStream || this._motionPref.matches || this._disposed) return;
            try {
                const ctx = this.initAudio();
                if (!ctx) return;
                if (ctx.state === "suspended") ctx.resume().catch(() => {});
                this._meterStream = file.captureStream();
                if (!this._meterStream.getAudioTracks().length) { this.detachMeter(); return; }
                this._meter = ctx.createAnalyser();
                this._meter.fftSize = 1024;
                this._meter.smoothingTimeConstant = .65;
                this._meter.maxDecibels = -18;
                this._meterInput = ctx.createMediaStreamSource(this._meterStream);
                this._meterInput.connect(this._meter);
                this._bins = new Uint8Array(this._meter.frequencyBinCount);
            } catch { this.detachMeter(); }
        },
        mountOrbit() {
            const ring = this.$refs.ring;
            const surface = this.$refs.surface;
            if (!ring || !surface) return;
            const pen = ring.getContext("2d");
            const n = 208;
            const level = new Float32Array(n);
            const rays = Array.from({length:n}, (_, i) => {
                const a = 2*Math.PI*i/n;
                return [Math.cos(a), Math.sin(a), Math.floor(2+Math.pow(120,(i%52)/52))];
            });
            let last = 0, src, origin = performance.now(), lastBpm;
            const frame = now => {
                if (this._disposed || document.hidden || this.scene === "ended") return;
                const still = this._motionPref.matches;
                if (!still) this._orbitFrame = requestAnimationFrame(frame);
                if (!still && prefs.orbitLimit && now-last < 1000/prefs.orbitLimit-1) return;
                const dt = Math.max(1, Math.min(100, now-last));
                last = now;
                const file = this._previewAudio;
                const playing = file && !file.paused && file.readyState >= 2;
                const live = playing && this._meter && this._audio?.state === "running";
                const bpm = this.beatBpm;
                if (file !== src || bpm !== lastBpm) { origin=now; src=file; lastBpm=bpm; }
                const t = now/1000;
                const beat = (playing ? file.currentTime : (now-origin)/1000)*bpm/60;
                const phase = beat%1;
                if (live) this._meter.getByteFrequencyData(this._bins);
                let bass = 0;
                if (live) for (let j=1;j<=5;j++) bass += this._bins[j]/1275;
                const thump = Math.exp(-phase*6.8);
                const kick = still ? 0 : thump + .24*Math.exp(-Math.pow((phase-.28)*12,2));
                const pointer = this._orbHot ? 1 : 0;
                const scale = still ? 1 : .986 + .060*kick + .030*bass + .004*Math.sin(6.28*phase);
                surface.style.transform="scale("+scale.toFixed(4)+")";
                if (!pen) return;
                pen.setTransform(ring.width/260,0,0,ring.height/260,0,0);
                pen.clearRect(0,0,260,260);
                pen.translate(130,130);
                if (still) return;
                const radius=90;
                pen.lineWidth=1.56;
                pen.lineCap="round";
                pen.strokeStyle="rgba(255,255,255,.84)";
                pen.beginPath();
                const attack=-Math.expm1(-dt/19), release=-Math.expm1(-dt/104);
                for(let i=0;i<n;i++){
                    const [x,y,bin]=rays[i];
                    const wave = .5+.5*Math.sin(i*.223-t*3.7)*Math.cos(i*.092+2.6*t);
                    const noise=.5+.5*Math.sin(i*44.2+2.4*t+Math.sin(i*.32-t*3));
                    const energy=live ? this._bins[bin]/255 : 0;
                    const idle=(.35+.65*wave)*(.24+.76*noise);
                    const goal = 2.7+idle*(8+19*kick+6*pointer) + energy*(9+6*noise);
                    level[i] += (goal-level[i])*(goal>level[i]?attack:release);
                    const end=radius+Math.min(37,level[i]);
                    pen.moveTo(x*radius,y*radius);pen.lineTo(x*end,y*end);
                }
                pen.stroke();
                pen.lineWidth=1.5;
                pen.beginPath();pen.arc(0,0,94+phase*25,0,Math.PI*2);
                pen.strokeStyle="rgba(255,218,244," + (.58*(1-phase)**2) + ")";pen.stroke();
            };
            this._restartOrbit = () => {
                cancelAnimationFrame(this._orbitFrame);
                if (!document.hidden && !this._disposed) this._orbitFrame=requestAnimationFrame(frame);
            };
            this._motionChange = () => {
                if(this._motionPref.matches) this.detachMeter();
                else if(this._previewAudio && !this._previewAudio.paused) this.attachMeter(this._previewAudio);
                this._restartOrbit();
            };
            document.addEventListener("visibilitychange",this._restartOrbit);
            this._motionPref.addEventListener("change",this._motionChange);
            this._restartOrbit();
        },
        setOrbHover(active) {this._orbHot=active;},
        finishBoot() {
            if (this._disposed || this.scene !== "boot") return;
            const wait = this._motionPref.matches || !this.coldStart ? 0 :
                Math.max(0, 1080 - (performance.now()-this._bootAt));
            this._bootTimer = setTimeout(() => {
                if(this._disposed || this.scene !== "boot") return;
                openedLibrary = true;
                this.scene="browse";
                if(this.coldStart && !this._motionPref.matches) this.sfx("arrive");
            }, wait);
        },

        resumeLibrary() {
            this.playMenuOpen = false;
            this.scene = "browse";
            this._restartOrbit?.();
            this.sfx("arrive");
            if(this._resumeSong && this._previewAudio) this.startPreview();
            this._resumeSong = false;
        },
        exitLibrary() {
            if (this.scene === "leaving" || this.scene === "ended") return;
            clearTimeout(this._bootTimer);
            this.cancelPlayer(false);
            this.stopGlide();
            this.loaderOn=this.playMenuOpen=this.optionsOpen=this.modsOpen=this.skinPanelOpen=false;
            this.ctx.show=false;
            this.menuOpen=null;
            this.scene="leaving";
            this._resumeSong=!!this._previewAudio && !this._previewAudio.paused;
            if(this._previewAudio) this._previewAudio.pause();
            this.sfx("depart");
            this._exitTimer=setTimeout(()=>{
                if(this._disposed) return;
                this.scene="ended";
                window.myTabsNav?.finishExit?.();
            }, this._motionPref.matches ? 20 : 1160);
        },

        // ---------- original-recording preview ----------
        disposePreviewAudio() {
            this.detachMeter();
            cancelAnimationFrame(this._previewRaf);
            if (this._previewAudio) {
                try {
                    this._previewAudio.pause();
                    this._previewAudio.removeAttribute("src");
                    this._previewAudio.load();
                } catch { /* Audio may already be detached. */ }
                this._previewAudio = null;
            }
        },
        async loadPreview(id, autoplay = false) {
            const token = (this._previewToken = (this._previewToken || 0) + 1);
            this._previewRequest?.abort();
            this.disposePreviewAudio();
            this.preview = { state: "loading", filename: "", time: 0, start: 0, end: 18, progress: 0, message: "正在读取原曲录音…", source: "" };
            if (!id) {
                this.preview = { ...this.preview, state: "unavailable", message: "这张谱面还没有原曲录音" };
                return;
            }
            try {
                this._previewRequest=new AbortController();
                const res=await fetch(baseURL+"/api/tab/"+encodeURIComponent(id),{credentials:"include",signal:this._previewRequest.signal});
                if (!res.ok) throw new Error("detail " + res.status);
                const data = await res.json();
                if (token !== this._previewToken || this._disposed) return;
                const raw = data.audioList;
                const audio = Array.isArray(raw) ? raw : raw ? [raw] : [];
                const pick = audio.find((a) => /songsterr|original|mix/i.test(a.filename || "")) || audio[0];
                if (!pick || !pick.filename) {
                    this.preview = { ...this.preview, state: "unavailable", message: "这张谱面还没有原曲录音" };
                    return;
                }
                const file = new Audio(baseURL + `/api/tab/${encodeURIComponent(id)}/audio/${encodeURIComponent(pick.filename)}`);
                file.preload = "metadata";
                file.volume=prefs.previewVolume/100;
                this._previewAudio = file;
                this.preview.filename = pick.filename;
                if (autoplay) this.preview.message = "即将播放原曲片段…";
                file.addEventListener("loadedmetadata", () => {
                    if (token !== this._previewToken || this._previewAudio !== file) return;
                    const duration = Number.isFinite(file.duration) && file.duration > 1 ? file.duration : 30;
                    const start = Math.max(0, Math.min(22, duration * 0.12));
                    const end = Math.min(duration, start + 18);
                    this.preview.start = start;
                    this.preview.end = end;
                    this.preview.state = "ready";
                    this.preview.message = "原曲片段 · 18 秒循环";
                    try { file.currentTime = start; } catch { /* seek before ready is harmless */ }
                    if (autoplay) this.startPreview();
                });
                file.addEventListener("play", () => {
                    if (this._previewAudio !== file) return;
                    this.preview.state = "playing";
                    this.attachMeter(file);
                    this.tickPreview();
                });
                file.addEventListener("pause", () => {
                    if (this._previewAudio !== file || this.preview.state !== "playing") return;
                    this.detachMeter();
                    this.preview.state = "paused";
                    cancelAnimationFrame(this._previewRaf);
                });
                file.addEventListener("ended", () => {
                    if (this._previewAudio !== file) return;
                    try { file.currentTime = this.preview.start; this.startPreview(); } catch { /* ignore */ }
                });
                file.addEventListener("error", () => {
                    if (token !== this._previewToken) return;
                    this.preview.state = "unavailable";
                    this.preview.message = "原曲音频无法播放";
                });
                file.load();
            } catch {
                if (token !== this._previewToken) return;
                this.preview.state = "unavailable";
                this.preview.message = "暂时无法读取原曲音频";
            }
        },
        startPreview() {
            if(this._disposed || this.scene === "leaving" || this.scene === "ended" || this.loaderOn) return;
            const file = this._previewAudio;
            if (!file) return;
            if (file.currentTime < this.preview.start - 0.15 || file.currentTime >= this.preview.end - 0.15) {
                try { file.currentTime = this.preview.start; } catch { /* ignore */ }
            }
            const result = file.play();
            if (result && result.catch) {
                result.catch(() => {
                    if (this._previewAudio === file && this.preview.state !== "paused") {
                        this.preview.state = "ready";
                        this.preview.message = "点击圆形按钮，试听 18 秒原曲";
                    }
                });
            }
        },
        togglePreview() {
            const file = this._previewAudio;
            if (!file) return;
            if (!file.paused) { file.pause(); return; }
            if (this.preview.state === "unavailable" || this.preview.state === "loading") return;
            this.startPreview();
        },
        tickPreview() {
            cancelAnimationFrame(this._previewRaf);
            const step = () => {
                const file = this._previewAudio;
                if (!file || file.paused) return;
                const t = Number.isFinite(file.currentTime) ? file.currentTime : this.preview.start;
                if (t >= this.preview.end) {
                    try { file.currentTime = this.preview.start; } catch { /* ignore */ }
                } else if (t < this.preview.start - 0.35) {
                    try { file.currentTime = this.preview.start; } catch { /* ignore */ }
                }
                this.preview.time = Math.max(0, Math.min(this.preview.end - this.preview.start, t - this.preview.start));
                this.preview.progress = Math.min(100, Math.max(0, ((t - this.preview.start) / Math.max(0.1, this.preview.end - this.preview.start)) * 100));
                this._previewRaf = requestAnimationFrame(step);
            };
            this._previewRaf = requestAnimationFrame(step);
        },
        fmt(n) { return fmt2(n); },
        fmtStars(n) { return difficultyToStars(n).toFixed(2); },
        difficultySummary,
        difficultyToStars,
        starColour,
        starOnColour,
        onImgError(e) { e.target.style.display = "none"; },
        onCardMove(e) {
            const el = e.currentTarget;
            if (!el || !el.getBoundingClientRect) return;
            const r = el.getBoundingClientRect();
            el.style.setProperty("--mx", (((e.clientX - r.left) / Math.max(1, r.width)) * 100).toFixed(1) + "%");
            el.style.setProperty("--my", (((e.clientY - r.top) / Math.max(1, r.height)) * 100).toFixed(1) + "%");
        },
        onCarClickCapture(e) {
            if (this._suppressClick) {
                e.stopPropagation();
                e.preventDefault();
            }
        },

        // ---------- prefs ----------
        loadPrefs() {
            try {
                const p = JSON.parse(localStorage.getItem("mytabs_ss_prefs") || "{}");
                if (typeof p.soundOn === "boolean") this.soundOn = p.soundOn;
                if (typeof p.bgMotion === "boolean") this.bgMotion = p.bgMotion;
                if (typeof p.compactCards === "boolean") this.compactCards = p.compactCards;
                if (typeof p.showConverts === "boolean") this.showConverts = p.showConverts;
                if (["title", "stars", "artist", "added"].includes(p.sortMode)) this.sortMode = p.sortMode;
                if (["none", "artist", "difficulty"].includes(p.groupMode)) this.groupMode = p.groupMode;
                else this.groupMode = "artist"; // osu 层级默认：乐队为一级分组
                if (["arc", "list"].includes(p.browseView)) this.browseView = p.browseView;
                if (["all", "fav", "rated", "unrated"].includes(p.collection)) this.collection = p.collection;
            } catch { /* ignore */ }
            this._prefsLoaded = true;
        },
        savePrefs() {
            if (!this._prefsLoaded) return;
            try {
                localStorage.setItem("mytabs_ss_prefs", JSON.stringify({
                    soundOn: this.soundOn, bgMotion: this.bgMotion, compactCards: this.compactCards, showConverts: this.showConverts,
                    sortMode: this.sortMode, groupMode: this.groupMode, browseView: this.browseView, collection: this.collection,
                }));
            } catch { /* ignore */ }
        },

        // ---------- selection ----------
        restorePlayedTab() {
            const id=status.focusTab;
            if(!id || this._disposed)return;
            status.focusTab="";
            if(!this.tabList.some(t=>String(t.id)===id))return;
            const find=()=>this.flatSets.find(s=>s.tabs.some(t=>t.id===id));
            if(!find()){
                // An import or metadata change can move the song outside a filter.
                this.searchQuery=this.techFilter="";
                this.collection="all"; this.showConverts=true;
                this.starMin=SS_MIN; this.starMax=SS_MAX;
            }
            const set=find();
            if(!set)return;
            const tab=set.tabs.find(t=>t.id===id);
            this.stopGlide();
            this.selectedSetKey=this.expandedKey=set.key;
            this.selectedTabId=this.tabChoice[set.key]=this.bandChoice[tab.artist.toLowerCase()]=id;
            this.openBandKey=this.viewGroups.find(g=>g.sets.includes(set))?.key || "";
            this.persistLast(id);
            this.$nextTick(()=>requestAnimationFrame(()=>{
                if(this._disposed || this.selectedTabId!==id)return;
                const list=this.$refs.carousel;
                const row=list?.querySelector('[data-row="'+CSS.escape(id)+'"]');
                if(!row)return;
                this.stopGlide();
                let y=0, node=row;
                while(node && node!==list){y+=node.offsetTop;node=node.offsetParent}
                if(!node)y=row.offsetTop-list.offsetTop;
                list.scrollTo({top:Math.max(0,y-list.clientHeight*.38),behavior:"instant"});
            }));
        },
        initSelection() {
            let savedTab = "";
            try { savedTab = localStorage.getItem("mytabs_ss_last") || ""; } catch { /* ignore */ }
            // 1) saved tab if still visible
            let hit = this.flatSets.find((s) => s.tabs.some((t) => t.id === savedTab));
            let tab = hit ? hit.tabs.find((t) => t.id === savedTab) : null;
            // 2) else the most recently accessed tab in the library
            if (!hit) {
                let bestKey = "", bestTime = -1, bestTab = null;
                for (const s of this.flatSets) {
                    for (const t of s.tabs) {
                        if (t.lastAccess > bestTime) { bestTime = t.lastAccess; bestKey = s.key; bestTab = t; }
                    }
                }
                hit = bestKey ? this.flatSets.find((s) => s.key === bestKey) : this.flatSets[0];
                tab = bestTab || (hit ? hit.tabs[hit.tabs.length - 1] : null);
            }
            if (!hit) return;
            this.selectedSetKey = hit.key;
            this.expandedKey = hit.key;
            const g0 = this.viewGroups.find((g) => g.sets.some((s) => s.key === hit.key));
            if (g0) this.openBandKey = g0.key;
            this.selectedTabId = tab ? tab.id : hit.tabs[0].id;
            if (tab) this.tabChoice[hit.key] = tab.id;
            if (tab) this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            this.applyBackground(this.activeInfoSet || hit, true);
            this.$nextTick(() => {
                this.scrollToSet(hit.key, "auto");
                this.frameDifficulty(this.activeTabId, "auto");
            });
        },

        defaultTabOf(set) {
            const rated = set.tabs.filter((t) => t.rated);
            const pool = rated.length ? rated : set.tabs;
            return pool[pool.length - 1];
        },

        selectSet(set, expand = true, doScroll = true) {
            if (!set) return;
            const changed = this.selectedSetKey !== set.key;
            this.selectedSetKey = set.key;
            if (expand) this.expandedKey = set.key;
            // 点选曲集时一次性展开所属乐队（osu：分组随选中项展开，滚轮不改变焦点）
            const g = this.viewGroups.find((g) => g.sets.some((s) => s.key === set.key));
            if (g) this.openBandKey = g.key;
            const remembered = this.tabChoice[set.key];
            let tab = set.tabs.find((t) => t.id === remembered);
            if (!tab) tab = this.activeTab && set.tabs.find((t) => t.id === this.activeTabId);
            if (!tab) tab = this.defaultTabOf(set);
            this.selectedTabId = tab.id;
            this.tabChoice[set.key] = tab.id;
            this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            this.persistLast(tab.id);
            if (changed) {
                this.sfx("select");
                this.flash(set.key);
                this.applyBackground(this.activeInfoSet || set);
            }
            if (doScroll) this.$nextTick(() => this.centerSelected("smooth"));
        },

        clickSet(set, e) {
            if (this._suppressClick) return;
            if (this.selectedSetKey === set.key) {
                this.sfx("click");
                this.expandedKey = this.expandedKey === set.key ? "" : set.key;
                if (this.expandedKey) this.$nextTick(() => this.centerSelected("smooth"));
            } else {
                this.selectSet(set, true);
            }
        },

        // 分组面板（乐队）：点击展开/收起该乐队，聚焦头部保持在视觉中心附近
        clickGroup(g) {
            if (this._suppressClick) return;
            this.sfx("click");
            this.openBandKey = this.openBandKey === g.key ? "" : g.key;
            this.$nextTick(() => {
                const el = this.$refs.carousel;
                if (!el) return;
                const node = el.querySelector(`[data-group="${(window.CSS && CSS.escape ? CSS.escape(g.key) : g.key).replace(/"/g, '\\"')}"]`);
                if (!node) return;
                const target = Math.max(0, node.offsetTop - el.offsetTop - 6);
                if (Math.abs(el.scrollTop - target) < 2) return;
                try { el.scrollTo({ top: target, behavior: "smooth" }); } catch { el.scrollTop = target; }
            });
        },

        groupPanelStyle(it) {
            return {
                marginTop: it.gap + "px",
                "--inset": it.xOff + "px",
                "--xoff": "52px",
            };
        },

        selectTab(tab) {
            if (this._suppressClick) return;
            this.sfx("click");
            this.selectedTabId = tab.id;
            if (this.activeSet) {
                this.selectedSetKey = this.activeSet.key;
                this.expandedKey = this.activeSet.key;
                this.tabChoice[this.activeSet.key] = tab.id;
            }
            this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            this.persistLast(tab.id);
            this.$nextTick(() => this.centerSelected("smooth"));
        },

        // artist 列表：点击已展开乐队中的谱面行
        clickRow(row) {
            if (this._suppressClick) return;
            this.selectBandTrack(row);
        },

        selectBandTrack(tab) {
            if (!tab) return;
            const s = tab.setRef || this.filteredSets.find((set) => set.key === tab.setKey);
            if (!s) return;
            const changedSet = this.selectedSetKey !== s.key;
            const changedTab = this.selectedTabId !== tab.id;
            this.sfx(changedSet ? "select" : "click");
            this.selectedSetKey = s.key;
            this.expandedKey = s.key;
            this.selectedTabId = tab.id;
            this.tabChoice[s.key] = tab.id;
            this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            this.persistLast(tab.id);
            if (changedSet) {
                this.flash(s.key);
                this.applyBackground(s);
            } else if (changedTab && this.groupMode === "artist" && this.browseView === "list") {
                this.$nextTick(() => this.scrollToRow(tab.id));
            }
            this.$nextTick(() => this.centerSelected("smooth"));
        },

        // 弧廊 / 乐队列表共用：切换主浏览单元（乐队），再恢复该乐队上次的谱面。
        selectBand(group, options = {}) {
            if (!group || !group.rows || !group.rows.length) return;
            const position = options.position || "";
            const rows = group.rows;
            let tab = null;
            if (position === "first") tab = rows[0];
            else if (position === "last") tab = rows[rows.length - 1];
            else {
                const remembered = this.bandChoice[group.key];
                tab = rows.find((row) => row.id === remembered)
                    || (this.activeTab && this.activeTab.artist.toLowerCase() === group.key ? rows.find((row) => row.id === this.activeTabId) : null)
                    || rows[0];
            }
            if (!tab) return;
            this.selectBandTrack(tab);
        },

        clickBand(group) {
            if (this._suppressClick) return;
            if (group.key === this.activeBandKey) {
                this.sfx("click");
                if (this.selectedTabId) this.$nextTick(() => this.scrollToRow(this.selectedTabId));
                return;
            }
            this.selectBand(group);
            this.$nextTick(() => this.scrollToBand(group.key));
        },

        scrollToBand(key, behavior = "smooth") {
            const el = this.$refs.carousel;
            if (!el) return;
            const node = el.querySelector(`[data-band="${String(key).replace(/"/g, '\\"')}"]`);
            if (!node) return;
            const top = node.offsetTop;
            if (Math.abs(el.scrollTop - top) < 2) return;
            try { el.scrollTo({ top, behavior }); } catch { el.scrollTop = top; }
        },

        scrollToRow(id, behavior = "smooth") {
            const el = this.$refs.carousel;
            if (!el) return;
            const node = el.querySelector(`[data-row="${String(id).replace(/"/g, '\\"')}"]`);
            if (!node) return;
            const top = node.offsetTop - el.offsetTop;
            const target = Math.max(0, top - el.clientHeight * 0.38);
            if (Math.abs(el.scrollTop - target) < 2) return;
            try { el.scrollTo({ top: target, behavior }); } catch { el.scrollTop = target; }
        },

        persistLast(id) {
            try { localStorage.setItem("mytabs_ss_last", String(id)); } catch { /* ignore */ }
        },

        ensureSelection(doScroll = false) {
            const sets = this.flatSets;
            if (!sets.length) return;
            if (!sets.some((s) => s.key === this.selectedSetKey)) {
                this.selectSet(sets[0], true, doScroll);
                return;
            }
            const cur = sets.find((s) => s.key === this.selectedSetKey);
            // 焦点所在乐队保持展开（滚轮不改变焦点，分组随焦点）
            const g = this.viewGroups.find((g) => g.sets.some((s) => s.key === this.selectedSetKey));
            if (g) this.openBandKey = g.key;
            if (this.expandedKey && !sets.some((s) => s.key === this.expandedKey)) this.expandedKey = this.selectedSetKey;
            if (cur && !cur.tabs.some((t) => t.id === this.selectedTabId)) {
                const tab = this.defaultTabOf(cur);
                this.selectedTabId = tab.id;
                this.tabChoice[cur.key] = tab.id;
                this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            }
        },

        flash(key) {
            this.flashKey = "";
            clearTimeout(this._flashTimer);
            this.$nextTick(() => {
                this.flashKey = key;
                this._flashTimer = setTimeout(() => { if (this.flashKey === key) this.flashKey = ""; }, 420);
            });
        },

        // ---------- background ----------
        applyBackground(set, instant = false) {
            if (!set) return;
            this._lastBgKey = set.key;
            const tone=this.diffColour;
            const key=String(this.activeTabId || set.key)+"|"+tone;
            if(this.bgLayers[this.bgActive]?.key===key)return;
            const choices=this._glassChoices || (this._glassChoices=new Map());
            if(!choices.has(key))choices.set(key,[Math.floor(Math.random()*4),Math.round(Math.random()*142-71)]);
            const [variant,drift]=choices.get(key);
            const layer={key,art:glassArtwork(tone,variant,drift)};
            const next=instant ? 0 : 1-this.bgActive;
            this.bgLayers[next]=layer;
            this.bgActive=next;
        },
        bgStyle(i) {
            return {backgroundImage:this.bgLayers[i]?.art || "none"};
        },

        // ---------- scrolling ----------
        frameDifficulty(id, behavior = "smooth") {
            const el = this.$refs.carousel;
            if (!el || !id) return;
            const row = el.querySelector('[data-row="' + CSS.escape(String(id)) + '"]');
            if (!row) return;
            const y = row.offsetTop - el.offsetTop - el.scrollTop;
            if (y < 0 || y + row.offsetHeight > el.clientHeight - 12) {
                this.stopGlide();
                el.scrollTo({ top: Math.max(0, row.offsetTop - el.offsetTop - el.clientHeight * .42), behavior });
            }
        },
        stopGlide() {
            cancelAnimationFrame(this._glide);
            this._glide = 0;
        },
        glide(e) {
            if (e.ctrlKey || e.shiftKey || !e.deltaY || (e.deltaMode===0 && Math.abs(e.deltaY) < 45) ||
                matchMedia("(prefers-reduced-motion: reduce)").matches) {
                this.stopGlide();
                return;
            }
            const list = this.$refs.carousel;
            if (!list || list.scrollHeight <= list.clientHeight) return;
            e.preventDefault();
            const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? list.clientHeight : 1 / (parseFloat(getComputedStyle(this.$el).zoom) || 1));
            const start = list.scrollTop;
            const forward = this._glide && Math.sign(this._aim-start)===Math.sign(d);
            this._aim = Math.max(0,Math.min(list.scrollHeight-list.clientHeight,(forward?this._aim:start)+d));
            // Keep one frame clock across wheel bursts. The fractional position
            // avoids accumulating rounding errors at high refresh rates.
            if (forward) return;
            this.stopGlide();
            let pos=start, last=performance.now();
            const step=now=>{
                const dt=Math.max(0,now-last);
                last=Math.max(now,last);
                pos+=(this._aim-pos)*(-Math.expm1(-dt/49));
                const done=Math.abs(this._aim-pos)<.5;
                list.scrollTop=done?this._aim:pos;
                this._glide=done?0:requestAnimationFrame(step);
            };
            this._glide=requestAnimationFrame(step);
        },
        centerSelected(behavior = "smooth") {
            const el = this.$refs.carousel;
            if (!el) return;
            const node = el.querySelector(".diff-panel.selected, .bm-row.selected") || el.querySelector(".osu-panel.selected");
            if (!node) return;
            const er = el.getBoundingClientRect(), nr = node.getBoundingClientRect();
            const centerInContent = el.scrollTop + (nr.top - er.top) + nr.height / 2;
            const target = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, centerInContent - el.clientHeight / 2));
            if (Math.abs(el.scrollTop - target) < 2) return;
            try { el.scrollTo({ top: target, behavior }); } catch { el.scrollTop = target; }
        },
        scrollToSet(key, behavior = "smooth") {
            const el = this.$refs.carousel;
            if (!el) return;
            const node = el.querySelector(`[data-set="${(window.CSS && CSS.escape ? CSS.escape(key) : key).replace(/"/g, '\\"')}"]`);
            if (!node) return;
            let target = Math.max(0, node.offsetTop - el.offsetTop - 6);
            const selected = el.querySelector(".selected[data-row]");
            if (selected && selected.offsetTop - el.offsetTop - target + selected.offsetHeight > el.clientHeight - 8) {
                target = selected.offsetTop - el.offsetTop - el.clientHeight * .42;
            }
            if (Math.abs(el.scrollTop - target) < 2) return;
            try { el.scrollTo({ top: target, behavior }); } catch { el.scrollTop = target; }
        },

        // ---------- star slider ----------
        starValueFromEvent(e) {
            const track = this.$refs.starTrack;
            if (!track) return SS_MIN;
            const r = track.getBoundingClientRect();
            const pct = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
            const raw = SS_MIN + pct * (SS_MAX - SS_MIN);
            return Math.round(raw * 20) / 20;
        },
        onStarDown(e) {
            const v = this.starValueFromEvent(e);
            const which = Math.abs(v - this.starMin) <= Math.abs(v - this.starMax) ? "lo" : "hi";
            this.startStarDrag(which, e);
        },
        startStarDrag(which, e) {
            this.starDrag = which;
            if (e && e.preventDefault) e.preventDefault();
            this.sfx("click");
            this.applyStarDrag(e);
        },
        applyStarDrag(e) {
            if (!this.starDrag || !e) return;
            let v = this.starValueFromEvent(e);
            if (this.starDrag === "lo") {
                this.starMin = Math.min(v, Math.max(SS_MIN, this.starMax - 0.2));
                if (this.starMin < 0.05) this.starMin = SS_MIN;
            } else {
                this.starMax = Math.max(v, Math.min(SS_MAX, this.starMin + 0.2));
                if (this.starMax > SS_MAX - 0.2) this.starMax = SS_MAX;
            }
        },
        onWindowPointerMove(e) {
            // pointer glow / parallax
            this._tx = e.clientX;
            this._ty = e.clientY;
            if (this.cursorFine) {
                const root = this.$el;
                if (root) {
                    root.style.setProperty("--cx", e.clientX + "px");
                    root.style.setProperty("--cy", e.clientY + "px");
                    root.style.setProperty("--bgx", ((e.clientX / window.innerWidth - 0.5) * 2).toFixed(3));
                    root.style.setProperty("--bgy", ((e.clientY / window.innerHeight - 0.5) * 2).toFixed(3));
                }
            }
            // star drag
            if (this.starDrag) this.applyStarDrag(e);
            // carousel drag scroll
            if (this._drag && this._drag.pointerId === e.pointerId) {
                const dy = (e.clientY - this._drag.startY) / this.osuZoomScale();
                const dx = e.clientX - this._drag.startX;
                if (!this._drag.moved && Math.hypot(dx, dy) > 5) {
                    this._drag.moved = true;
                    this.dragging = true;
                }
                if (this._drag.moved) {
                    const el = this.$refs.carousel;
                    if (el) el.scrollTop = this._drag.startScroll - dy;
                }
            }
        },
        onWindowPointerUp(e) {
            if (this.starDrag) {
                this.starDrag = "";
            }
            if (this._drag && this._drag.pointerId === e.pointerId) {
                const moved = this._drag.moved;
                this._drag = null;
                this.dragging = false;
                if (moved) {
                    this._suppressClick = true;
                    setTimeout(() => { this._suppressClick = false; }, 60);
                }
            }
        },
        onCarDown(e) {
            if (e.button !== 0) return;
            if (e.target.closest("button, input, .sel-menu")) return;
            const el = this.$refs.carousel;
            this._drag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, startScroll: el ? el.scrollTop : 0, moved: false };
        },

        // ---------- search / filters ----------
        parseQuery(q) {
            return String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
        },
        tabMatchesTokens(t, tokens) {
            const hay = `${t.title} ${t.artist} ${t.zhTitle} ${t.zhArtist} ${t.part} ${t.id} ${t.raw.originalFilename || ""}`.toLowerCase();
            for (const tok of tokens) {
                const m = tok.match(/^stars?(>=|<=|>|<|=)(\d+(?:\.\d+)?)$/);
                if (m) {
                    if (!t.rated) return false;
                    const v = parseFloat(m[2]);
                    const d = difficultyToStars(t.difficulty);
                    if (m[1] === ">=" && !(d >= v)) return false;
                    if (m[1] === "<=" && !(d <= v)) return false;
                    if (m[1] === ">" && !(d > v)) return false;
                    if (m[1] === "<" && !(d < v)) return false;
                    if (m[1] === "=" && Math.abs(d - v) > 0.03) return false;
                    continue;
                }
                const lv = tok.match(/^(?:lv\.?|level|难度)(\d{1,2})$/);
                if (lv) {
                    if (!t.rated || Math.floor(t.difficulty) !== parseInt(lv[1], 10)) return false;
                    continue;
                }
                const idm = tok.match(/^#?id[:=]?(\d+)$/);
                if (idm) {
                    if (t.id !== idm[1]) return false;
                    continue;
                }
                if (tok === "fav" || tok === "fav:1") {
                    if (!t.fav) return false;
                    continue;
                }
                if (tok.startsWith("artist:")) {
                    if (!t.artist.toLowerCase().includes(tok.slice(7))) return false;
                    continue;
                }
                if (tok.startsWith("title:")) {
                    if (!t.title.toLowerCase().includes(tok.slice(6))) return false;
                    continue;
                }
                if (!hay.includes(tok)) return false;
            }
            return true;
        },
        focusSearch() {
            this.$nextTick(() => this.$refs.searchInput?.focus());
            this.sfx("click");
        },
        resetStars() {
            this.starMin = SS_MIN;
            this.starMax = SS_MAX;
            this.sfx("click");
        },
        clearSearchOrBlur() {
            if (this.searchQuery) {
                this.searchQuery = "";
            } else {
                this.$refs.searchInput?.blur();
            }
            this.sfx("back");
        },
        resetFilters() {
            this.searchQuery = "";
            this.starMin = SS_MIN;
            this.starMax = SS_MAX;
            this.collection = "all";
            this.showConverts = true;
            this.sortMode = "title";
            this.groupMode = "artist";
            this.savePrefs();
        },
        resetHome() {
            this.resetFilters();
            this.techFilter="";
            this.modsOpen = false;
            this.optionsOpen = false;
            this.menuOpen = null;
            this.toast("已重置排序与筛选");
        },
        toggleConverts() {
            this.showConverts = !this.showConverts;
            this.savePrefs();
            this.sfx("click");
        },

        // ---------- sort/group/collection menus ----------
        toggleMenu(which, host = "filters") {
            const closing = this.menuHost === host && this.menuOpen === which;
            this.sfx(closing ? "close" : "open");
            this.menuHost = host;
            this.menuOpen = closing ? null : which;
            this.modsOpen = false;
            this.optionsOpen = false;
        },
        setSort(v) { this.sortMode = v; this.menuOpen = null; this.savePrefs(); this.sfx("select"); },
        setGroup(v) { this.groupMode = v; this.menuOpen = null; this.savePrefs(); this.sfx("select"); },
        setCollection(v) { this.collection = v; this.menuOpen = null; this.savePrefs(); this.sfx("select"); },
        setBrowseView(v) {
            if (!["arc", "list"].includes(v) || this.browseView === v) return;
            this.browseView = v;
            this.menuOpen = null;
            this.savePrefs();
            this.sfx("click");
            if (v === "list") {
                this.$nextTick(() => {
                    if (this.groupMode === "artist" && this.selectedTabId) this.scrollToRow(this.selectedTabId, "auto");
                });
            }
        },
        onArcSelect(group) {
            this.selectBand(group);
        },
        onArcTrackSelect(tab) {
            this.selectBandTrack(tab);
        },
        onArcTrackPlay(tab) {
            if (!tab) return;
            this.selectBandTrack(tab);
            this.play(tab);
        },
        onArcPlay(group) {
            if (!group) return;
            this.selectBand(group);
            if (this.activeTab) this.play(this.activeTab);
        },

        // ---------- keyboard / global ----------
        onGlobalClick(e) {
            // close popovers/menus/context menu when clicking outside
            if (this.ctx.show && !e.target.closest(".ctx-menu")) this.ctx.show = false;
            if (this.menuOpen && !e.target.closest(".lh-chips, .rh-filters")) this.menuOpen = null;
            if (this.modsOpen && !e.target.closest(".mods-panel") && !e.target.closest(".ob-tile.mods")) this.modsOpen = false;
            if (this.optionsOpen && !e.target.closest(".options-panel") && !e.target.closest(".ob-tile.settings") && !e.target.closest(".ot-user")) this.optionsOpen = false;
        },
        onGlobalKey(e) {
            if (this.scene === "ended") {
                if (e.key === "Enter" || e.key === "Escape") {e.preventDefault(); this.resumeLibrary();}
                return;
            }
            if (this.scene === "boot" && this.ready && ["Enter","Escape"," "].includes(e.key)) {
                e.preventDefault(); this.resumeLibrary(); return;
            }
            if(this.loaderOn){
                if(e.key==="Escape"){e.preventDefault();this.cancelPlayer()}
                return;
            }
            if(this.skinPanelOpen)return;
            if (this.scene !== "browse" || !this.ready) return;
            if (e.key === "Enter" && e.target?.matches("button, a")) return;
            const tag = (e.target && e.target.tagName) || "";
            const typing = tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable);
            if (e.key === "Escape") {
                if (this.playMenuOpen) { this.resumeLibrary(); return; }
                if (this.ctx.show) { this.ctx.show = false; return; }
                if (this.menuOpen || this.modsOpen || this.optionsOpen) { this.menuOpen = null; this.modsOpen = false; this.optionsOpen = false; return; }
                if (typing) { this.$refs.searchInput?.blur(); return; }
                this.openPlayMenu();
                return;
            }
            if (typing) {
                if (e.key === "Enter" && this.$refs.searchInput === document.activeElement) {
                    e.preventDefault();
                    if (this.activeTab) this.play(this.activeTab);
                }
                return;
            }
            if (this.playMenuOpen) {
                if (["p", "P", "Enter"].includes(e.key)) { this.resumeLibrary(); }
                return;
            }
            if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "F")) { e.preventDefault(); this.focusSearch(); return; }
            if (e.key === "ArrowDown") { e.preventDefault(); this.moveSelection(1); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); this.moveSelection(-1); return; }
            if (e.key === "ArrowRight") { e.preventDefault(); this.moveDifficulty(1); return; }
            if (e.key === "ArrowLeft") { e.preventDefault(); this.moveDifficulty(-1); return; }
            if (e.key === "Enter") { e.preventDefault(); if (this.activeTab) this.play(this.activeTab); return; }
            if (e.key === "F2") { e.preventDefault(); this.randomPick(); return; }
            if (prefs.typeSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                // start typing anywhere -> focus search like osu! song select
                const input = this.$refs.searchInput;
                if (input) {
                    e.preventDefault();
                    input.focus();
                    this.searchQuery = (this.searchQuery || "") + e.key;
                }
            }
        },

        moveSelection(delta) {
            if (this.browseView === "arc") {
                const bands = this.arcSets;
                if (!bands.length) return;
                let i = bands.findIndex((band) => band.key === this.activeBandKey);
                if (i < 0) i = 0;
                const ni = (i + delta + bands.length) % bands.length;
                this.selectBand(bands[ni]);
                return;
            }
            if (this.groupMode === "artist") {
                const groups = this.viewGroups;
                if (!groups.length) return;
                let gi = groups.findIndex((group) => group.key === this.activeBandKey);
                if (gi < 0) gi = 0;
                const rows = groups[gi].rows;
                let i = rows.findIndex((row) => row.id === this.activeTabId);
                if (i < 0) i = 0;
                const ni = i + delta;
                if (ni >= 0 && ni < rows.length) {
                    this.selectBandTrack(rows[ni]);
                    this.$nextTick(() => this.scrollToRow(rows[ni].id));
                    return;
                }
                // 到乐队边界：滚到上一支 / 下一支乐队，并展开它的第一张 / 最后一张谱面。
                const ng = groups[(gi + (delta > 0 ? 1 : -1) + groups.length) % groups.length];
                const target = delta > 0 ? ng.rows[0] : ng.rows[ng.rows.length - 1];
                if (target) {
                    this.selectBand(ng, { position: delta > 0 ? "first" : "last" });
                    this.$nextTick(() => {
                        this.scrollToRow(target.id);
                    });
                }
                return;
            }
            const sets = this.flatSets;
            if (!sets.length) return;
            let i = sets.findIndex((s) => s.key === this.selectedSetKey);
            if (i < 0) i = 0;
            const ni = (i + delta + sets.length) % sets.length;
            this.selectSet(sets[ni], true);
        },
        moveDifficulty(delta) {
            const s = this.activeSet;
            if (!s || !s.tabs.length) return;
            let i = s.tabs.findIndex((t) => t.id === this.activeTabId);
            if (i < 0) i = 0;
            const ni = (i + delta + s.tabs.length) % s.tabs.length;
            this.selectTab(s.tabs[ni]);
            if (this.expandedKey !== s.key) this.expandedKey = s.key;
        },

        // ---------- actions ----------
        randomPick() {
            const pool = [];
            for (const s of this.filteredSets) for (const t of s.tabs) pool.push({ s, t });
            if (!pool.length) return;
            let pick = pool[Math.floor(Math.random() * pool.length)];
            if (pool.length > 1) {
                let guard = 0;
                while (pick.t.id === this.activeTabId && guard++ < 8) pick = pool[Math.floor(Math.random() * pool.length)];
            }
            this.sfx("select");
            this.selectedTabId = pick.t.id;
            this.selectSet(pick.s, true, this.browseView === "list");
            this.tabChoice[pick.s.key] = pick.t.id;
            this.bandChoice[pick.t.artist.toLowerCase()] = pick.t.id;
            this.selectedTabId = pick.t.id;
            this.flash(pick.s.key);
            if (this.browseView === "list" && this.groupMode === "artist") this.$nextTick(() => this.scrollToRow(pick.t.id));
        },

        cancelPlayer(resume=true){
            this._launch?.abort();
            this._launch=null;
            this.loaderOn=false;
            endEntry(this.cancelPlayer);
            if(resume && this._resumePreview)this.startPreview();
            this._resumePreview=false;
        },
        async play(tab) {
            if(!tab || this.loaderOn || this.scene!=="browse")return;
            this.sfx("cookie");
            this.spinCookie();
            this._resumePreview=this._previewAudio && !this._previewAudio.paused;
            this._previewAudio?.pause();
            this.persistLast(tab.id);
            const set=this.allSets.find(s=>s.key===tab.setKey)||{};
            beginEntry(tab.id,this.cancelPlayer,set.title||tab.title,set.artist||tab.artist,set.cover||"");
            this.loaderOn=true;
            const launch=this._launch=new AbortController();
            const timeout=setTimeout(()=>{
                if(this._launch===launch){this.cancelPlayer();this.toast("打开谱面超时，请重试")}
            },20000);
            try {
                await playerModule();
                if(this._launch!==launch || this._disposed)return;
                if(await this.$router.push({name:"tab",params:{id:tab.id}})) throw Error();
            }catch{
                if(this._launch===launch){this.cancelPlayer();this.toast("无法打开播放器，请重试")}
            }finally{clearTimeout(timeout)}
        },
        playActive() {
            if (this.activeTab) this.play(this.activeTab);
        },
        playSet(set) {
            if (!set) return;
            const tab = set.tabs.find((t) => t.id === this.selectedTabId) || this.defaultTabOf(set);
            this.play(tab);
        },
        spinCookie() {
            this.cookieSpin = true;
            setTimeout(() => { this.cookieSpin = false; }, 480);
        },

        async toggleFav(tab) {
            if (!tab) return;
            const raw = tab.raw;
            const newFav = !raw.fav;
            try {
                const res = await fetch(baseURL + `/api/tab/${raw.id}/fav`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ fav: newFav }),
                });
                if (res.status === 200) {
                    raw.fav = newFav;
                    this.sfx("select");
                    this.toast(newFav ? "已加入收藏" : "已取消收藏");
                } else {
                    const data = await res.json();
                    throw new Error(data.message || "Failed to update favorite status");
                }
            } catch (error) {
                notify({ text: error.message, type: "error" });
            }
        },

        async deleteTab(tab) {
            if (!tab) return;
            const raw = tab.raw;
            if (!confirm(`确定要删除谱面 ${raw.artist || ""} - ${raw.title || ""} 吗？谱面将移入回收站，不会立即永久删除。`)) return;
            try {
                const res = await fetch(baseURL + `/api/tab/${raw.id}`, { method: "DELETE", credentials: "include" });
                if (res.status === 200) {
                    this.tabList = this.tabList.filter((t) => String(t.id) !== String(raw.id));
                    this.toast("谱面已删除");
                    this.$nextTick(() => this.ensureSelection(true));
                } else {
                    const data = await res.json();
                    throw new Error(data.message || "Failed to delete tab");
                }
            } catch (error) {
                notify({ text: error.message, type: "error" });
            }
        },

        go(path) {
            this.sfx("click");
            this.$router.push(path);
        },

        // ---------- popovers ----------
        openPlayMenu() {
            this.modsOpen = false;
            this.optionsOpen = false;
            this.menuOpen = null;
            this.ctx.show = false;
            this.playMenuOpen = true;
            this.sfx("back");
        },
        toggleMods() {
            this.sfx("click");
            this.modsOpen = !this.modsOpen;
            this.optionsOpen = false;
            this.menuOpen = null;
        },
        openSkinPanel() {
            this.sfx("click");
            this.menuOpen = null;
            this.modsOpen = false;
            this.optionsOpen = false;
            this.skinPanelOpen = true;
        },
        toggleOptions() {
            this.sfx("click");
            this.optionsOpen = !this.optionsOpen;
            this.modsOpen = false;
            this.menuOpen = null;
        },
        toggleSound(fromTop) {
            this.soundOn = !this.soundOn;
            this.savePrefs();
            if (this.soundOn) this.sfx("click");
            if (fromTop) this.toast(this.soundOn ? "UI 音效：开" : "UI 音效：关");
        },
        toggleBgMotion() {
            this.bgMotion = !this.bgMotion;
            this.savePrefs();
            this.sfx("click");
        },
        toggleCompact() {
            this.compactCards = !this.compactCards;
            this.savePrefs();
            this.sfx("click");
        },
        toggleOnlyRated() {
            this.collection = this.collection === "rated" ? "all" : "rated";
            this.savePrefs();
            this.sfx("click");
        },
        fakeMode(name) {
            this.sfx("back");
            this.toast(`${name} 模式只是界面演示 —— MyTabs 曲库全是吉他/贝斯谱`);
        },

        // ---------- context menu ----------
        // zoom 缩放下 fixed 定位按 CSS 像素换算：物理坐标 / --pulse-zoom
        osuZoomScale() {
            const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pulse-zoom"));
            return Number.isFinite(v) && v > 0 ? v : 1;
        },
        openContext(e, type, payload) {
            const z = this.osuZoomScale();
            const x = Math.min(window.innerWidth / z - 190, Math.max(6, e.clientX / z));
            const y = Math.min(window.innerHeight / z - 190, Math.max(40, e.clientY / z));
            if (type === "tab") {
                this.ctx = { show: true, x, y, type: "tab", key: payload.setKey, tabId: payload.id };
                this.selectedTabId = payload.id;
                if (payload.setKey) this.selectedSetKey = payload.setKey;
            } else {
                this.ctx = { show: true, x, y, type: "set", key: payload.key, tabId: "" };
            }
            this.menuOpen = null;
            this.modsOpen = false;
            this.optionsOpen = false;
            this.sfx("click");
        },
        ctxDo(action) {
            const tab = this.ctxTab;
            const set = this.ctxSet;
            this.ctx.show = false;
            if (action === "play" && tab) this.play(tab);
            else if (action === "fav" && tab) this.toggleFav(tab);
            else if (action === "edit" && tab) this.go(`/tab/${tab.id}/edit/info`);
            else if (action === "copy" && tab) this.copy(tab.title);
            else if (action === "delete" && tab) this.deleteTab(tab);
            else if (action === "copySet" && set) this.copy(`${set.artist} - ${set.title}`);
            else if (action === "playSet" && set) this.playSet(set);
            else if (action === "expand" && set) {
                this.selectedSetKey = set.key;
                this.expandedKey = this.expandedKey === set.key ? "" : set.key;
                this.$nextTick(() => this.scrollToSet(set.key, "smooth"));
            }
        },
        async copy(text) {
            try {
                await navigator.clipboard.writeText(text);
                this.toast("已复制：" + text);
            } catch {
                this.toast("复制失败");
            }
        },

        // ---------- toast ----------
        toast(text) {
            this.toastText = text;
            this.toastOn = true;
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => { this.toastOn = false; }, 1900);
        },

        fmtNum(n) {
            return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        },
        fmtDuration(v) {
            if (v === null || v === undefined || v === "") return "--:--";
            if (typeof v === "number") {
                const m = Math.floor(v / 60);
                const s = Math.round(v % 60);
                return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
            }
            const parts = String(v).split(":").map((p) => parseInt(p, 10) || 0);
            while (parts.length < 2) parts.unshift(0);
            const [m, s] = parts.slice(-2);
            return String(m).padStart(2, "0") + ":" + String(Math.min(59, s)).padStart(2, "0");
        },
        // 清单 LH-A4：统计数值不带"小节"等单位
        statUnit(v) {
            return String(v ?? 0).replace(/\s*小节\s*$/, "");
        },

        // 单谱面独立卡：点击只选中（无展开层级），再次点击回中聚焦
        clickSolo(s) {
            if (this._suppressClick) return;
            if (this.selectedSetKey === s.key) {
                this.$nextTick(() => this.scrollToSet(s.key, "smooth"));
                return;
            }
            this.selectSet(s, false);
        },

        // 乐队内的谱面行（artist 两层模型的子行）：选中该谱面；左区/背景取所属曲集信息
        clickSheet(tab) {
            if (this._suppressClick || !tab) return;
            const bandSet = this.flatSets.find((s) => s.tabs && s.tabs.some((t) => t.id === tab.id));
            const songSet = this.allSets.find((s) => s.key === tab.setKey) || tab.setRef || null;
            const changed = this.activeTabId !== tab.id || this.selectedSetKey !== (bandSet && bandSet.key);
            this.selectedTabId = tab.id;
            if (bandSet) {
                this.selectedSetKey = bandSet.key;
                this.expandedKey = bandSet.key;
                this.tabChoice[bandSet.key] = tab.id;
            }
            this.bandChoice[tab.artist.toLowerCase()] = tab.id;
            this.persistLast(tab.id);
            if (changed) {
                this.sfx("select");
                this.applyBackground(songSet || bandSet);
            }
            this.$nextTick(() => this.centerSelected("smooth"));
        },

        soloPanelStyle(it) {
            return {
                marginTop: it.gap + "px",
                "--inset": this.panelXOffset(it) + "px",
            };
        },

        // 封面卡（展开乐队的谱集卡，清单 RL1）
        coverPanelStyle(it) {
            return {
                marginTop: it.gap + "px",
                "--inset": this.panelXOffset(it) + "px",
            };
        },
        coverImage(g) {
            const url = g.avatar || (g.sets && g.sets[0] && g.sets[0].cover) || "";
            return { backgroundImage: url ? `url("${url}")` : placeholderGradient(g.label || "mytabs") };
        },
        // 谱面行身：难度色半透明（0.5），选中行高饱和（0.85-1.0，清单 RL2）
        rowBodyBackground(it) {
            const c = this.diffBorderColour(it.tab);
            return this.withAlpha(c, it.selected ? 0.92 : 0.5);
        },

        // 细线框三角纹理（清单 RL3：1px 线框、白色低透明，替代实心三角）
        wireframeBg() {
            if (this._wireCache) return this._wireCache;
            let s = 11;
            const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
            const lines = [];
            for (let i = 0; i < 10; i++) {
                const x = (rnd() * 120).toFixed(1);
                const y = (rnd() * 120).toFixed(1);
                const w = (20 + rnd() * 34).toFixed(1);
                lines.push(`<path d="M${x} ${y} l${w} ${(w * 0.58).toFixed(1)} l${(-w * 0.5).toFixed(1)} ${(w * 0.29).toFixed(1)} Z" fill="none" stroke="rgba(255,255,255,0.11)" stroke-width="1"/>`);
            }
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">${lines.join("")}</svg>`;
            this._wireCache = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
            return this._wireCache;
        },

        // ---------- clock ----------
        tickClock() {
            const now = new Date();
            this.clockText = now.toLocaleTimeString("zh-CN", { hour12: false });
            const el = Math.max(0, (Date.now() - this._sessionStart) / 1000) + 16250; // osu-like "running" timer starts from some session length
            const h = Math.floor(el / 3600), m = Math.floor((el % 3600) / 60), s = Math.floor(el % 60);
            this.runningText = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        },

        // ---------- sounds ----------
        initAudio() {
            if (this._audio !== undefined) return this._audio;
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                this._audio = AC ? new AC() : null;
            } catch {
                this._audio = null;
            }
            return this._audio;
        },
        sfx(kind) {
            if(!this.soundOn || !prefs.effectVolume)return;
            try {
                const ctx=this._feedbackContext ||= new AudioContext();
                if(ctx.state!=="running")return;
                const osc=ctx.createOscillator(),env=ctx.createGain(),now=ctx.currentTime;
                osc.frequency.value=({hover:680,toolbar:740,back:290,close:310,select:590})[kind]||490;
                env.gain.setValueAtTime(.0001,now);
                env.gain.exponentialRampToValueAtTime(.035*prefs.effectVolume/100,now+.003);
                env.gain.exponentialRampToValueAtTime(.0001,now+.043);
                osc.connect(env).connect(ctx.destination);
                osc.start(now);osc.stop(now+.045);
            } catch { /* optional sound feedback */ }
        },
        uiHover(e) {
            if (e.pointerType === "touch" || e.buttons) return;
            const item = e.target?.closest?.("button, .ot-icon, .osu-panel, .star-handle");
            if (!item || item.disabled || item.contains(e.relatedTarget)) return;
            if (item === this._lastUiHover && performance.now() - this.hoverTick < 140) return;
            this._lastUiHover = item;
            this.hover(item.closest(".osu-topbar") ? "toolbar" : "diff");
        },
        hover(kind) {
            const now = performance.now();
            if (now - this.hoverTick < 55) return;
            this.hoverTick = now;
            this.sfx(kind === "toolbar" ? "toolbar" : "hover");
        },

        // ---------- BPM drive: orb bounce + beat audition on hover ----------
        restartBeatClock(clickNow = false) {
            clearInterval(this._beatTimer);
            this._beatTimer = null;
            if (this._disposed) return;
            this.beatSerial = (this.beatSerial + 1) & 1;
            if (clickNow) this.playBeatClick();
            const ms = Math.max(150, (60 / this.beatBpm) * 1000);
            this._beatTimer = setInterval(() => {
                this.beatSerial = (this.beatSerial + 1) & 1;
                // The clock always drives the orb's hop. The audible metronome
                // is only active while the mouse is snapped onto a band / chart.
                if (this.beatPreviewBpm) this.playBeatClick();
            }, ms);
        },
        playBeatClick() {
            if (!this.soundOn) return;
            const ctx = this.initAudio();
            if (!ctx) return;
            try {
                if (ctx.state === "suspended") ctx.resume();
                const t = ctx.currentTime + 0.004;
                // Short wooden metronome tick: a pitched knock with a tiny
                // transient, deliberately quiet enough to sit behind music.
                const knock = ctx.createOscillator();
                const gain = ctx.createGain();
                knock.type = "triangle";
                knock.frequency.setValueAtTime(1080, t);
                knock.frequency.exponentialRampToValueAtTime(390, t + 0.052);
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(0.065, t + 0.004);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
                knock.connect(gain).connect(ctx.destination);
                knock.start(t);
                knock.stop(t + 0.12);
                const noise = ctx.createBufferSource();
                const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.022)), ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
                const pop = ctx.createGain();
                pop.gain.setValueAtTime(0.028, t);
                pop.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
                noise.buffer = buffer;
                noise.connect(pop).connect(ctx.destination);
                noise.start(t);
            } catch { /* audio is best-effort; visual beat continues */ }
        },
        onArcBeatPreview(tab, set) {
            if (!tab) {
                if (!this.beatPreviewBpm) return;
                this.beatPreviewBpm = 0;
                this.beatPreviewName = "";
                this.restartBeatClock(false);
                return;
            }
            const bpm = Number(tab.bpm) || 120;
            this.beatPreviewName = tab.setRef?.artist || (set && set.label) || tab.artist || "";
            this.beatPreviewBpm = bpm;
            // Re-anchor on every new snapped row, even when the BPM matches.
            this.restartBeatClock(true);
        },

        // ---------- osu!lazer 1:1 显示辅助（仅从现有数据派生，不新增数据） ----------
        osuSortedTabs(set) {
            return [...(set?.tabs || [])].sort((a, b) => {
                if (a.rated !== b.rated) return a.rated ? -1 : 1;
                return (a.difficulty ?? 0) - (b.difficulty ?? 0);
            });
        },
        osuDiffGradient(tab) {
            const c = tab.rated ? starColour(tab.difficulty) : "#8a94a3";
            return `linear-gradient(90deg, ${c} 0%, ${c}cc 32%, rgba(0,0,0,0.28) 100%)`;
        },
        osuFavCount(set) {
            return (set && set.tabs ? set.tabs : []).filter((t) => t.fav).length;
        },

        // ---------- lazer 面板几何 / 配色（常量对照 ppy/osu SelectV2 源码） ----------
        // Panel.updateXOffset：x = PanelXOffset + CORNER_RADIUS(10) + 折叠补偿
        // 谱集 PanelXOffset=20；难度 PanelXOffset=60；折叠谱集 +25*4，未选难度 +25*2
        panelXOffset(it) {
            // 兜底（实际 xOff 已在 carouselItems 按 lazer updateXOffset 精确计算）
            return it.xOff ?? (it.type === "set"
                ? (it.selected || it.expanded ? 30 : 155)
                : it.selected ? 70 : 145);
        },
        setPanelStyle(it) {
            return {
                marginTop: it.gap + "px",
                "--inset": this.panelXOffset(it) + "px",
            };
        },
        diffPanelStyle(it) {
            const style = {
                marginTop: it.gap + "px",
                "--inset": this.panelXOffset(it) + "px",
            };
            if (it.selected) {
                // PanelEdgeEffect：AccentColour（难度色）Opacity(0.8)，Radius 2
                style.boxShadow = `0 0 2px 1px ${this.withAlpha(this.diffBorderColour(it.tab), 0.8)}`;
            }
            return style;
        },
        setCoverStyle(set) {
            if (set.cover) return { backgroundImage: `url("${set.cover}")` };
            return { backgroundImage: placeholderGradient(set.title || set.artist || "mytabs") };
        },
        lazerStatus(set) {
            // BeatmapSetOnlineStatusPill：上架=Ranked（绿），本地=未上架（灰蓝）
            return set.rated
                ? { label: "上架", bg: "rgba(114, 199, 74, 0.85)" }
                : { label: "本地", bg: "rgba(90, 104, 118, 0.85)" };
        },
        diffBorderColour(t) {
            // PanelBeatmap.backgroundBorder = ForStarDifficulty(星级)；未评级用中性灰
            return t.rated ? starColour(t.difficulty) : "#5c6570";
        },
        withAlpha(hex, a) {
            const v = parseInt(hex.slice(1), 16);
            return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
        },
        diffContentStyle(t) {
            const c = this.diffBorderColour(t);
            // PanelBeatmap：Background3→4 横向渐变 + 难度色 0.25→0 横向 tint + TrianglesV2 纵向 0.25→0
            return {
                backgroundImage: [
                    this.trianglesBg(c),
                    `linear-gradient(90deg, ${this.withAlpha(c, 0.25)}, ${this.withAlpha(c, 0)})`,
                    "linear-gradient(90deg, #3a4249 0%, #343c43 100%)",
                ].join(","),
            };
        },
        trianglesBg(colour) {
            // TrianglesV2 风格：向上三角形的确定性散布，纵向随难度色淡出
            this._triCache || (this._triCache = {});
            if (this._triCache[colour]) return this._triCache[colour];
            let s = 7;
            const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
            const tris = [];
            for (let i = 0; i < 24; i++) {
                const x = rnd() * 160, y = rnd() * 160;
                const w = 8 + rnd() * 24, h = w * 0.9;
                const o = 0.25 + rnd() * 0.6;
                tris.push(`<polygon points='${x.toFixed(1)},${(y + h).toFixed(1)} ${(x + w / 2).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + h).toFixed(1)}' fill='white' fill-opacity='${o.toFixed(2)}'/>`);
            }
            const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${colour}' stop-opacity='0.7'/><stop offset='1' stop-color='${colour}' stop-opacity='0.05'/></linearGradient></defs><g fill='url(#g)' opacity='0.26'>${tris.join("")}</g></svg>`;
            const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
            this._triCache[colour] = url;
            return url;
        },
        introTriangles() {
            // lazer Intro 的暗粉三角漂移层（确定性散布，无缝 240px 平铺）
            if (this._introTri) return this._introTri;
            let s = 23;
            const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
            const tris = [];
            for (let i = 0; i < 34; i++) {
                const x = rnd() * 240, y = rnd() * 240;
                const w = 14 + rnd() * 46, h = w * 0.9;
                const pink = rnd() > 0.45;
                const o = pink ? 0.05 + rnd() * 0.10 : 0.04 + rnd() * 0.07;
                const fill = pink ? "#6551cd" : "white";
                tris.push(`<polygon points='${x.toFixed(1)},${(y + h).toFixed(1)} ${(x + w / 2).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + h).toFixed(1)}' fill='${fill}' fill-opacity='${o.toFixed(3)}'/>`);
            }
            const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><g>${tris.join("")}</g></svg>`;
            this._introTri = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
            return this._introTri;
        },
        starPillStyle(t) {
            // StarRatingDisplay(Small)：背景=难度色，文字/星=ForStarDifficultyText
            const c = this.diffBorderColour(t);
            return { background: c, color: t.rated ? starOnColour(t.difficulty) : "#ffffff" };
        },
        miniStars(t) {
            // StarCounter(0.4)：10 颗小星，点亮数 = 星数四舍五入
            if (!t.rated) return 0;
            return Math.max(0, Math.min(10, Math.round(difficultyToStars(t.difficulty))));
        },
        spreadDots(set) {
            // PanelBeatmapSet.SpreadDisplay：7x12 圆条，色 = ForStarDifficulty
            return this.osuSortedTabs(set).map((t) => ({
                id: t.id,
                colour: t.rated ? starColour(t.difficulty) : "#5c6570",
            }));
        },

        // 分组面板的难度缩略色谱：乐队全部曲目按难度升序取色，超长时均匀抽样
        bandSpread(g) {
            const rows = [...(g.rows || [])].sort((a, b) => (a.rated === b.rated ? a.difficulty - b.difficulty : a.rated ? -1 : 1));
            const colours = rows.map((t) => (t.rated ? starColour(t.difficulty) : "#5c6570"));
            if (colours.length <= 22) return colours;
            const step = colours.length / 22;
            return Array.from({ length: 22 }, (_, i) => colours[Math.floor(i * step)]);
        },

        // ---------- cursor glow / trail ----------
        startCursorLoop() {
            this.cursorFine = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
            if (!this.cursorFine) return;
            this._tx = window.innerWidth * 0.5;
            this._ty = window.innerHeight * 0.5;
            this._gx = this._tx; this._gy = this._ty;
            this._tail = Array.from({ length: 5 }, () => ({ x: this._tx, y: this._ty }));
            const loop = () => {
                if (this._disposed) return;
                this._gx += (this._tx - this._gx) * 0.42;
                this._gy += (this._ty - this._gy) * 0.42;
                const glow = this.$refs.glow;
                if (glow) glow.style.transform = `translate3d(${this._gx - 26}px, ${this._gy - 26}px, 0)`;
                const nodes = this._tailNodes || (this._tailNodes = this.$el ? Array.from(this.$el.querySelectorAll(".cursor-tail i")) : []);
                for (let i = 0; i < this._tail.length; i++) {
                    const prev = i === 0 ? { x: this._gx, y: this._gy } : this._tail[i - 1];
                    const p = this._tail[i];
                    p.x += (prev.x - p.x) * 0.30;
                    p.y += (prev.y - p.y) * 0.30;
                    const n = nodes[i];
                    if (n) n.style.transform = `translate3d(${p.x - 5}px, ${p.y - 5}px, 0)`;
                }
                this._raf = requestAnimationFrame(loop);
            };
            this._raf = requestAnimationFrame(loop);
        },
    },
});
</script>

<template>
    <div class="osu-ui ss pulse" :data-skin="browseSkin.id" :style="beatStyle" :data-scene="scene" :data-menu="playMenuOpen" :data-cold="coldStart" :data-playing="loaderOn" :class="{ 'is-ready': ready, 'compact': compactCards, 'still': !bgMotion }" @pointerover="uiHover">
        <!-- fullscreen background (current set artwork) -->
        <div class="bg-wrap" aria-hidden="true">
            <div class="bg-layer" :class="{ on: bgActive === 0 }" :style="bgStyle(0)"></div>
            <div class="bg-layer" :class="{ on: bgActive === 1 }" :style="bgStyle(1)"></div>
        </div>
        <!-- G5：全屏连续暗化渐变遮罩（无横向硬边、无竖向斜缝） -->
        <div class="screen-shade" aria-hidden="true"></div>

        <PulseHeader @tune="_previewAudio?.pause()" :inert="scene !== 'browse' || playMenuOpen || loaderOn" />
        <div v-if="refreshError || (ready && refreshing)" class="refresh-bar" role="status">
            {{refreshError || '正在更新曲库…'}} <button v-if="refreshError" @click="reloadLibrary">重试</button>
        </div>

        <!-- main split -->
        <main class="osu-select" :inert="scene !== 'browse' || playMenuOpen || loaderOn" v-if="ready">
            <section class="left-pane">
                <div class="lh-head" :key="activeTabId" v-if="activeTab" :style="{ '--tone': diffColour }">
                    <div class="lh-badge" :class="{ local: !activeTab.rated }" :style="{ background: activeTab.rated ? '#C5F558' : 'rgba(150,163,173,0.85)' }">{{ activeTab.rated ? '上架' : '本地' }}</div>
                    <h1 class="lh-title" :title="activeInfoSet.title">{{ activeInfoSet.title }}</h1>
                    <div class="lh-artist">{{ activeInfoSet.artist }}</div>
                    <div class="lh-pills">
                        <span class="lh-pill"><font-awesome-icon icon="guitar" /><em>{{ activeTab.part }}</em></span>
                        <span class="lh-pill"><font-awesome-icon  :icon="['far', 'heart']" /><em>{{ osuFavCount(activeInfoSet) }}</em></span>
                        <span class="lh-pill" :title="activeMeta.est"><font-awesome-icon icon="clock" /><em>{{ fmtDuration(activeMeta.duration) }}</em></span>
                        <span class="lh-pill"><font-awesome-icon icon="pen-nib" /><em>{{ activeMeta.bpm || '--' }}</em></span>
                    </div>
                    <div class="lh-diffrow">
                        <span class="lh-star-capsule" :style="starPillStyle(activeTab)">
                            <font-awesome-icon icon="star" />
                            <b>{{ activeTab.rated ? fmtStars(activeTab.difficulty) : '—' }}</b>
                        </span>
                        <span class="lh-version">{{ activeTab.rated ? activeTab.levelLabel : '未评级' }}</span>
                        <span class="lh-mapper">来自 <b>MyTabs</b></span>
                    </div>
                    <div class="lh-stats">
                        <div class="lhb-item" v-for="st in summaryStats" :key="st.k" tabindex="0">
                            <div class="meter"><i :style="{width:st.pct+'%'}"></i></div>
                            <div class="lhb-label">{{st.label}}</div>
                            <div class="lhb-value">{{st.value}}</div>
                            <div class="stat-tip" role="tooltip">
                                <b>{{st.label}}<em>{{st.value}}</em></b>
                                <p>{{st.tip}}</p>
                                <small>第 {{st.tier}} / 10 档 · 全库最大 {{st.max}}</small>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="analysis-tools">
                    <strong class="analysis-title">谱面分析</strong>
                    <div class="lh-chips" @click.stop>
                        <button v-if="techFilter" class="lh-chip" @click="techFilter=''" >{{labels[techFilter]}} × {{ scanning?'分析中':'' }}</button>
                        <button class="lh-chip" @click="toggleMenu('collection', 'summary')"><b>筛选</b><i>{{ collectionLabel }}</i><font-awesome-icon icon="chevron-down" /></button>
                        <button class="lh-chip" @click="toggleMenu('sort', 'summary')"><b>排序</b><i>{{ sortLabel }}</i><font-awesome-icon icon="chevron-down" /></button>
                        <button class="lh-chip solid" @click="toggleMods">界面效果</button>
                        <div class="chip-menu" v-if="menuHost === 'summary' && menuOpen === 'collection'">
                            <button v-for="o in collectionOptions" :key="o.v" :class="{ on: collection === o.v }" @click="setCollection(o.v)">{{ o.label }}</button>
                        </div>
                        <div class="chip-menu" v-if="menuHost === 'summary' && menuOpen === 'sort'">
                            <button v-for="o in sortOptions" :key="o.v" :class="{ on: sortMode === o.v }" @click="setSort(o.v)">{{ o.label }}</button>
                        </div>
                    </div>
                </div>

                <div class="analysis-panel" v-if="activeTab">
                    <template v-if="stats">
                      <div class="measure-top">
                        <select v-model="statTrack" aria-label="统计范围" @keydown.stop>
                          <option value="">当前声部</option><option value="all">全谱合计</option>
                          <option v-for="tr in metrics.tracks" :key="tr.id" :value="String(tr.id)">{{tr.name}}</option>
                        </select>
                        <strong>★ {{fmtStars(stats.autoDifficulty)}} · 自动分析</strong>
                        <span title="按样本音符数与时长计算的覆盖度">置信度 {{Math.round(stats.confidence*100)}}%</span>
                      </div>
                      <div class="measure-meta">{{stats.name||'全部声部'}} · {{stats.totalNotes}} 音符 · {{stats.chords}} 和弦 · {{stats.rests}} 休止 · 峰值 {{stats.peakNps}} 音/秒</div>
                      <div class="dimensions">
                        <div v-for="(name,k) in {technique:'技法',speed:'速度',reading:'读谱',stamina:'耐力'}" :key="k">{{name}} <b>{{Math.round(stats.breakdown[k])}}</b><div class="meter"><i :style="{width:stats.breakdown[k]+'%'}"></i></div></div>
                      </div>
                      <div class="measure-meta">{{activeTab.raw.ratingSource==='manual'?'卡片采用人工评级':'卡片采用主声部自动评级'}} · 点击技法筛选全曲库</div>
                      <div class="techniques">
                        <button v-for="(name,k) in labels" :key="k" :aria-pressed="techFilter===k" @click="filterTech(k)">{{name}} <b>{{amount(stats,k)}}</b></button>
                      </div>
                    </template>
                    <button v-else-if="activeTab.raw.scanFailed" class="lh-chip" @click="queueStats">分析未完成 · 重试</button>
                    <span v-else>正在分析谱面…</span>
                </div>
            </section>

            <!-- RIGHT（清单 §6/§7：右栏左缘 52.9%；合并搜索容器；高饱和星级滑条；三组筛选；封面卡+谱面行） -->
            <section class="right-pane">
                <div class="rh-search">
                    <div class="rhs-line1">
                        <span class="rhs-cursor" aria-hidden="true"></span>
                        <input ref="searchInput" v-model="searchQuery" type="text" placeholder="搜索......" spellcheck="false" autocomplete="off" aria-label="搜索谱面" @keydown.esc.stop="clearSearchOrBlur" />
                    </div>
                    <div class="rhs-line2">{{ searchMatches }} 个匹配项</div>
                    <button class="rhs-go" type="button" title="搜索（Ctrl+F）" @click="focusSearch"><font-awesome-icon icon="magnifying-glass" /></button>
                </div>

                <div class="rh-starline">
                    <span class="rhs-label">难度星级</span>
                    <div class="star-slider" ref="starTrack" :class="{ crowded: starHiPct - starLoPct < 19 }" @pointerdown="onStarDown" @dblclick="resetStars" title="拖动两端筛选星级（0–9★ 对应 Lv.0–16，双击重置）">
                        <div class="star-grad"></div>
                        <div class="star-sel" :style="starSelStyle"></div>
                        <div class="star-handle lo" :class="{ active: starDrag === 'lo' }" :style="{ left: 'min(' + starLoPct + '%, calc(100% - 34px))' }" @pointerdown.stop="startStarDrag('lo', $event)"><span>{{ starHandleLo }}</span></div>
                        <div class="star-handle hi" :class="{ active: starDrag === 'hi' }" :style="{ left: 'max(' + starHiPct + '%, 32px)' }" @pointerdown.stop="startStarDrag('hi', $event)"><span>{{ starHandleHi }}</span></div>
                    </div>
                    <button class="converts-btn" :class="{ on: showConverts }" @click="toggleConverts">含未评级</button>
                </div>

                <div class="rh-filters" :data-open="menuHost === 'filters' ? menuOpen : null" @click.stop>
                    <button class="rf-group rf-1" @click="toggleMenu('sort')"><b>排序</b><i>{{ sortLabel }}</i><font-awesome-icon icon="chevron-down" /></button>
                    <button class="rf-group rf-2" @click="toggleMenu('group')"><b>分组</b><i>{{ groupLabel }}</i><font-awesome-icon icon="chevron-down" /></button>
                    <button class="rf-group rf-3" @click="toggleMenu('collection')"><b>收藏夹</b><i>{{ collectionLabel }}</i><font-awesome-icon icon="chevron-down" /></button>
                    <div class="sort-menu" v-if="menuHost === 'filters' && menuOpen === 'sort'">
                        <button v-for="o in sortOptions" :key="o.v" :class="{ on: sortMode === o.v }" @click="setSort(o.v)">{{ o.label }} <small>{{ o.zh }}</small></button>
                    </div>
                    <div class="sort-menu" v-if="menuHost === 'filters' && menuOpen === 'group'">
                        <button v-for="o in groupOptions" :key="o.v" :class="{ on: groupMode === o.v }" @click="setGroup(o.v)">{{ o.label }} <small>{{ o.zh }}</small></button>
                    </div>
                    <div class="sort-menu" v-if="menuHost === 'filters' && menuOpen === 'collection'">
                        <button v-for="o in collectionOptions" :key="o.v" :class="{ on: collection === o.v }" @click="setCollection(o.v)">{{ o.label }} <small>{{ o.zh }}</small></button>
                    </div>
                </div>

                <div class="beatmap-list" ref="carousel" @wheel="glide" @pointerdown="stopGlide">
                    <template v-for="it in carouselItems" :key="it.key">
                        <!-- 封面卡（展开乐队的谱集卡，清单 RL1：白托框 + > 箭头 + 高饱和封面 + 难度色胶囊串） -->
                        <div
                            v-if="it.type === 'cover'"
                            :data-fold="it.key" class="osu-panel band-cover"
                            :style="coverPanelStyle(it)"
                            :data-group="it.g.key"
                            @click="clickGroup(it.g)"
                            @contextmenu.prevent.stop="openContext($event, 'set', it.g.sets[0])"
                        >
                            <span class="bc-arrow"><font-awesome-icon icon="chevron-right" /></span>
                            <div class="bc-inner">
                                <div class="bc-img" :style="coverImage(it.g)" aria-hidden="true"></div>
                                <div class="bc-shade" aria-hidden="true"></div>
                                <div class="bc-panel">
                                    <div class="bc-title">{{ it.g.label }}</div>
                                    <div class="bc-sub">{{ it.count }} 张谱面</div>
                                    <div class="bc-foot">
                                        <span class="bc-status" :style="{ background: it.g.rated ? 'rgba(114,199,74,0.85)' : 'rgba(90,104,118,0.85)' }">{{ it.g.rated ? '上架' : '本地' }}</span>
                                        <span aria-hidden="true">♫</span>
                                        <span class="bc-pills"><i v-for="(c, i) in bandSpread(it.g)" :key="i" :style="{ background: c }"></i></span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <!-- 折叠乐队条（PanelGroup：54px，标题 + 数量胶囊钉在屏幕右缘） -->
                        <div
                            v-else-if="it.type === 'group'"
                            :data-fold="it.key" class="osu-panel group-panel"
                            :class="{ expanded: it.open }"
                            :style="groupPanelStyle(it)"
                            :data-group="it.g.key"
                            @click="clickGroup(it.g)"
                        >
                            <div class="gp-tri" :style="{ backgroundImage: trianglesBg('#242b31') }" aria-hidden="true"></div>
                            <div class="gp-glow" aria-hidden="true"></div>
                            <div class="gp-chev" aria-hidden="true"><font-awesome-icon icon="chevron-down" /></div>
                            <img class="gp-avatar" :src="it.g.avatar" alt="" draggable="false" @error="$event.target.style.visibility = 'hidden'" />
                            <div class="gp-title">{{ it.g.label }}</div>
                            <span class="gp-dots" aria-hidden="true"><i v-for="(c, i) in it.spread" :key="i" :style="{ background: c }"></i></span>
                            <span class="gp-count">{{ it.count }}</span>
                        </div>
                        <!-- 谱面行（清单 RL2-4：左实心难度色带 + ⓘ + 评级位；半透明难度色行身 + 细线框纹理；★胶囊 + 星级槽） -->
                        <div
                            v-else-if="it.type === 'solo'"
                            :data-fold="it.key" class="osu-panel bm-row" :data-row="it.tab.id"
                            :class="{ selected: it.selected }"
                            :style="[soloPanelStyle(it),{'--edge':it.selected?'#fff':diffBorderColour(it.tab)}]"
                            :data-set="it.set.key"
                            @click="clickSheet(it.tab)"
                            @dblclick="play(it.tab)"
                            @contextmenu.prevent.stop="openContext($event, 'tab', it.tab)"
                        >
                            <div class="bmr-band" :style="{ background: diffBorderColour(it.tab) }">
                                <font-awesome-icon class="bmr-info" icon="circle-info" />
                            </div>
                            <div class="bmr-body" :style="{ '--tone': diffBorderColour(it.tab) }">
                                <span class="bmr-wire" aria-hidden="true"></span>
                                <div class="bmr-text">
                                    <div class="bmr-l1">
                                        <b :title="it.set.title">{{ it.set.title }}</b>
                                        <span class="bmr-mapper">谱师：MyTabs</span>
                                    </div>
                                    <div class="bmr-l2">
                                        <span class="bmr-pill" :style="starPillStyle(it.tab)">
                                            <font-awesome-icon icon="star" />
                                            <b>{{ it.tab.rated ? fmtStars(it.tab.difficulty) : '--' }}</b>
                                        </span>
                                        <span class="bmr-stars" :style="{ '--ms-colour': diffBorderColour(it.tab) }">
                                            <b v-for="n in Math.ceil(it.tab.rated?difficultyToStars(it.tab.difficulty):0)" :key="n" :style="{opacity:Math.min(1,0.3+difficultyToStars(it.tab.difficulty)-n+1)}">★</b>
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <!-- 谱面集面板（none/难度分组模式：PanelBeatmapSet 72px） -->
                        <div
                            v-else-if="it.type === 'set'"
                            :data-fold="it.key" class="osu-panel set-panel"
                            :class="{ selected: it.selected, expanded: it.expanded }"
                            :style="setPanelStyle(it)"
                            :data-set="it.set.key"
                            @click="clickSet(it.set, $event)"
                            @dblclick="playSet(it.set)"
                            @contextmenu.prevent.stop="openContext($event, 'set', it.set)"
                        >
                            <div class="sp-cover" :style="setCoverStyle(it.set)" aria-hidden="true"></div>
                            <div class="sp-shade" aria-hidden="true"></div>
                            <div class="sp-chevron" aria-hidden="true"><font-awesome-icon icon="chevron-right" /></div>
                            <div class="sp-text">
                                <div class="sp-title" :title="it.set.title">{{ it.set.title }}</div>
                                <div class="sp-artist">{{ it.set.artist }}</div>
                                <div class="sp-foot">
                                    <span class="sp-status" :class="{ local: !it.set.rated }">{{ lazerStatus(it.set).label }}</span>
                                    <font-awesome-icon class="sp-ruleset" icon="wave-square" />
                                    <span class="sp-dots">
                                        <i v-for="d in spreadDots(it.set)" :key="d.id" :style="{ background: d.colour }"></i>
                                    </span>
                                </div>
                            </div>
                        </div>
                        <div
                            v-else
                            :data-fold="it.key" class="osu-panel diff-panel"
                            :class="{ selected: it.selected }"
                            :style="[diffPanelStyle(it),{'--edge':it.selected?'#fff':diffBorderColour(it.tab)}]"
                            :data-row="it.tab.id"
                            @click="selectTab(it.tab)"
                            @dblclick="play(it.tab)"
                            @contextmenu.prevent.stop="openContext($event, 'tab', it.tab)"
                        >
                            <div class="dp-border" :style="{ background: it.selected ? 'white' : diffBorderColour(it.tab) }"></div>
                            <div class="dp-content" :style="{ '--tone': diffBorderColour(it.tab) }">

                                <div class="dp-cols">
                                <div class="dp-line1">
                                    <span class="dp-variant" v-if="it.tab.part && it.tab.part !== '原谱'">[{{ it.tab.part }}]</span>
                                    <span class="dp-name">{{ it.tab.rated ? it.tab.levelLabel : '未评级' }}</span>
                                    <span class="dp-mapper">谱师：MyTabs</span>
                                </div>
                                <div class="dp-line2">
                                    <span class="dp-star-pill" :style="starPillStyle(it.tab)">
                                        <font-awesome-icon icon="star" />
                                        <b>{{ it.tab.rated ? fmtStars(it.tab.difficulty) : '--' }}</b>
                                    </span>
                                    <span class="dp-mini-stars" :style="{ '--ms-colour': diffBorderColour(it.tab) }">
                                        <b v-for="n in Math.ceil(it.tab.rated?difficultyToStars(it.tab.difficulty):0)" :key="n" :style="{opacity:Math.min(1,0.3+difficultyToStars(it.tab.difficulty)-n+1)}">★</b>
                                    </span>
                                </div>
                                </div>
                            </div>
                            <font-awesome-icon class="dp-icon" icon="circle-info" />
                        </div>
                    </template>
                    <div class="empty-results" v-if="flatSets.length === 0">
                        <div class="er-title">{{ tabList.length ? "没有找到符合条件的谱面" : "曲库还是空的" }}</div>
                        <button v-if="!tabList.length" class="er-btn" @click="go('/new-tab')">导入第一份谱面</button>
                        <button v-if="!tabList.length" class="er-btn" @click="go('/compose')">创作弹唱谱</button>
                        <button v-if="tabList.length" class="er-btn" @click="resetFilters">重置筛选</button>
                    </div>
                    <div class="car-bottom-space"></div>
                </div>
            </section>
        </main>

        <div class="mt-curtain" aria-hidden="true">
            <div class="motion-dust" :style="{backgroundImage:introTriangles()}"></div>
            <div class="motion-wave"></div>
        </div>
        <div v-if="scene === 'boot'" class="mt-boot" @click="ready && resumeLibrary()">
            <div v-if="loadError" class="mt-problem" role="alert">
                {{ loadError }} <button @click.stop="reloadLibrary">重新加载</button>
            </div>
            <div v-else class="mt-progress" role="status" aria-label="正在读取曲库"><i></i></div>
        </div>
        <div v-if="scene === 'ended'" class="mt-done">
            <span>已退出谱面浏览</span>
            <button @click="resumeLibrary">重新进入</button>
            <small>关闭启动命令窗口可停止本地服务</small>
        </div>

        <!-- bottom bar（清单 §8：实底横条 #211e36；返回 #6551cd 横排；模组/随机/设置主题色渐变） -->
        <footer class="osu-bottombar" :inert="scene !== 'browse' || playMenuOpen || loaderOn">
            <button class="ob-back" @click="openPlayMenu"><span><font-awesome-icon icon="chevron-left" /><em>返回</em></span></button>
            <button class="ob-tile mods" :class="{ on: modsOpen }" @click="toggleMods"><span class="osu-inner"><font-awesome-icon icon="right-left" /><span>界面效果</span></span></button>
            <button class="ob-tile random" @click="randomPick"><span class="osu-inner"><font-awesome-icon icon="shuffle" /><span>随机</span></span></button>
            <button class="ob-tile settings" :class="{ on: optionsOpen }" @click="toggleOptions"><span class="osu-inner"><font-awesome-icon icon="gear" /><span>设置</span></span></button>
        </footer>

        <!-- One continuous orb travels between boot, menu, library and exit. -->
        <button class="osu-cookie" aria-label="开始演奏 (Enter)" :disabled="!activeTab && scene === 'browse' && !playMenuOpen"
                :class="{spin:cookieSpin}" :inert="scene !== 'browse' || loaderOn"
                title="开始演奏 (Enter)" @click="playMenuOpen ? resumeLibrary() : playActive()"
                @pointerenter="setOrbHover(true)" @pointerleave="setOrbHover(false)">
            <span ref="surface" class="mt-surface">
                <canvas ref="ring" class="mt-spectrum" width="520" height="520" aria-hidden="true"></canvas>
                <span class="mt-disc"><b>MyTabs</b></span>
            </span>
        </button>

        <!-- main menu band (osu!lazer) -->

            <div class="play-overlay" :inert="!playMenuOpen" :aria-hidden="!playMenuOpen" @click.self="resumeLibrary">
                <div class="play-band">
                    <button class="play-item gray" @click="playMenuOpen = false; go('/settings')"><span aria-hidden="true">⚙</span><span>设置</span></button>
                    <button class="play-item purple active" @click="resumeLibrary"><font-awesome-icon icon="play" /><span>浏览谱面</span></button>
                    <button class="play-item mustard" :disabled="!activeTab" @click="playMenuOpen=false; go('/tab/'+activeTab.id+'/edit/info')"><span aria-hidden="true">✎</span><span>编辑信息</span></button>
                    <button class="play-item olive" @click="playMenuOpen = false; openSkinPanel()"><font-awesome-icon icon="palette" /><span>管理皮肤</span></button>
                    <button class="play-item mauve" @click="exitLibrary"><span aria-hidden="true">×</span><span>退出</span></button>
                </div>
            </div>


        <!-- Mods popover -->
        <div class="pop-panel mods-panel" v-if="modsOpen" @click.stop>
            <div class="pp-title">界面效果 <small>立即生效，自动记住</small></div>
            <div class="mod-grid">
                <button class="mod-card" :class="{ on: bgMotion }" @click="toggleBgMotion"><span class="mc-ico bg"><font-awesome-icon icon="eye" /></span><span class="mc-name">动态背景</span><span class="mc-zh">随选曲平滑切换封面与光影</span></button>
                <button class="mod-card" :class="{ on: compactCards }" @click="toggleCompact"><span class="mc-ico cp"><font-awesome-icon icon="layer-group" /></span><span class="mc-name">紧凑列表</span><span class="mc-zh">让单屏显示更多曲目</span></button>
                <button class="mod-card" :class="{ on: soundOn }" @click="toggleSound(false)"><span class="mc-ico sd"><font-awesome-icon :icon="soundOn ? 'volume-high' : 'volume-xmark'" /></span><span class="mc-name">界面音效</span><span class="mc-zh">选曲与确认时的轻量提示音</span></button>
                <button class="mod-card" :class="{ on: collection === 'rated' }" @click="toggleOnlyRated"><span class="mc-ico rt"><font-awesome-icon icon="star" /></span><span class="mc-name">仅看已评级</span><span class="mc-zh">隐藏未评定的本地谱面</span></button>
            </div>
        </div>

        <!-- Options popover -->
        <div class="pop-panel options-panel" v-if="optionsOpen" @click.stop>
            <button class="op-item" @click="go('/new-tab')"><font-awesome-icon icon="plus" /> 导入谱面</button>
                <button class="op-item" @click="go('/compose')">✎　创作谱面</button>
            <button class="op-item" @click="go('/settings')"><font-awesome-icon icon="gear" /> 设置</button>
            <button class="op-item" @click="resetFilters"><font-awesome-icon icon="rotate" /> 重置筛选与排序</button>
            <div class="op-sep"></div>
            <button class="op-item toggle" @click="toggleSound(false)"><span>界面音效</span><b>{{ soundOn ? '开' : '关' }}</b></button>
            <button class="op-item toggle" @click="toggleBgMotion"><span>动态背景</span><b>{{ bgMotion ? '开' : '关' }}</b></button>
            <button class="op-item toggle" @click="toggleCompact"><span>紧凑列表</span><b>{{ compactCards ? '开' : '关' }}</b></button>
            <div class="op-sep"></div>
            <button class="op-item" @click="openSkinPanel"><font-awesome-icon icon="palette" /> 皮肤</button>
        </div>

        <!-- context menu -->
        <div class="ctx-menu" v-if="ctx.show" :style="{ left: ctx.x + 'px', top: ctx.y + 'px' }" @click.stop @contextmenu.prevent>
            <template v-if="ctx.type === 'tab'">
                <button @click="ctxDo('play')"><font-awesome-icon icon="play" /><span>开始演奏</span></button>
                <button @click="ctxDo('fav')"><font-awesome-icon icon="star" /><span>{{ ctxTab && ctxTab.fav ? '取消收藏' : '收藏' }}</span></button>
                <button @click="ctxDo('edit')"><font-awesome-icon icon="pen" /><span>编辑信息</span></button>
                <button @click="ctxDo('copy')"><font-awesome-icon icon="copy" /><span>复制标题</span></button>
                <div class="ctx-sep"></div>
                <button class="danger" @click="ctxDo('delete')"><font-awesome-icon icon="trash" /><span>删除谱面</span></button>
            </template>
            <template v-else-if="ctx.type === 'set'">
                <button @click="ctxDo('expand')"><font-awesome-icon icon="chevron-right" /><span>{{ expandedKey === ctx.key ? '收起难度' : '展开难度' }}</span></button>
                <button @click="ctxDo('playSet')"><font-awesome-icon icon="play" /><span>演奏（当前/最难版本）</span></button>
                <button @click="ctxDo('copySet')"><font-awesome-icon icon="copy" /><span>复制曲名</span></button>
            </template>
        </div>

        <div class="osu-toast" v-if="toastOn">{{ toastText }}</div>

        <SkinManager v-if="skinPanelOpen" kind="browse" @close="skinPanelOpen = false" />
        <div class="cursor-glow" ref="glow" aria-hidden="true"></div>
        <div class="cursor-tail" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    </div>
</template>

<style scoped lang="scss">
// ======================================================================
// 完全重写版（清单 osu_ui_fidelity_diff.md v2；单位 = lazer 设计单位，
// 即清单 1920×1127 实测值 ÷1.467；zoom 体系见 main.ts / .ss）
// ======================================================================

// ---------- §2 全局/画布 ----------
.ss {
    position: relative;
    height: 768px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: #1c1931;
    zoom: var(--pulse-zoom, 1);
}
.osu-ui { ::-webkit-scrollbar { width: 7px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.55); border-radius: 4px; } }

.bg-wrap { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.bg-layer { position: absolute; inset: -24px; background-size: cover; background-position: center; opacity: 0; transition: opacity 0.65s ease; filter: saturate(0.85) brightness(0.7); &.on { opacity: 1; } }
// G5：全屏连续暗化渐变（左上最深 → 右下渐隐；无硬边）
.screen-shade { position: absolute; inset: 0; background: linear-gradient(120deg, rgba(15,20,23,0.88) 0%, rgba(15,20,23,0.72) 32%, rgba(15,20,23,0.35) 58%, rgba(15,20,23,0.15) 100%); }

// ---------- §3 顶栏 ----------
.osu-topbar {
    height: 40px;
    background: #1c1931;
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: relative;
    z-index: 100;
    user-select: none;
    flex-shrink: 0;
    padding: 0 14px 0 7px;
    .ot-left { display: flex; align-items: center; }
    .ot-right { display: flex; align-items: center; }
    .ot-icon {
        width: 40px; height: 40px;
        display: inline-flex; align-items: center; justify-content: center;
        background: transparent; border: 0; cursor: pointer; text-decoration: none;
        color: #fff; font-size: 14px;
        position: relative;
        transition: filter 0.1s ease;
        &:hover { filter: brightness(1.35); }
        img { width: 18px; height: 18px; object-fit: contain; filter: brightness(0) invert(1); opacity: 0.92; pointer-events: none; }
        // 模式图标：中心距 40；无方块底（T6）；激活 = 青绿图标 + 底部白短横线
        &.ruleset { margin-left: 0;
            &.active img { filter: brightness(0) saturate(100%) invert(76%) sepia(85%) saturate(1800%) hue-rotate(112deg) brightness(101%) contrast(101%); }
            &.active::after { content: ""; position: absolute; left: 6px; right: 6px; bottom: 0; height: 4px; border-radius: 2px; background: #ffffff; }
        }
    }
    // 齿轮中心 x≈27；主页 84（T1/T2：间距 57、无底框无下划线）；首个模式图标 132
    .ot-home { margin-left: 17px; }
    .ot-left .ot-icon.ruleset:first-of-type { margin-left: 8px; }
    // 右区（T4/R1-R8 + 账户区）
    .ot-note { font-size: 16px; line-height: 1; }
    .ot-stack { position: relative;
        .st-back { position: absolute; width: 11px; height: 11px; border: 1.5px solid rgba(255,255,255,0.75); border-radius: 2px; transform: translate(4px, 4px); }
        svg { position: relative; font-size: 11px; }
    }
    .ot-rule { width: 1.5px; height: 24px; background: rgba(255,255,255,0.35); margin: 0 10px; flex-shrink: 0; }
    // 用户名：纯白文字，无底框无边线（T-用户名）
    .ot-user { background: none; border: 0; color: #fff; font-size: 14px; font-weight: 500; font-family: inherit; cursor: pointer; padding: 0 4px; margin-left: 4px; letter-spacing: 0.3px; }
    // 头像：竖向白色圆角卡片 25×31（T-头像）
    .ot-avatar { width: 25px; height: 31px; border-radius: 4px; background: #f2f2f2; color: #b9c2c7; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
        svg { font-size: 13px; }
    }
    // 圆形描边上箭头 + 铃铛（T-账户后图标）
    .ot-up { width: 30px; height: 30px; margin-left: 8px;
        &::before { content: ""; position: absolute; width: 21px; height: 21px; border: 1.5px solid rgba(255,255,255,0.65); border-radius: 50%; }
        svg { font-size: 10px; color: #fff; }
    }
    .ot-bell { margin-left: 8px; svg { font-size: 13px; color: #fff; } }
}

// ---------- §4 左半区头部（LH） ----------
.left-pane { width: 52.9%; display: flex; flex-direction: column; min-height: 0; position: relative; z-index: 5; }
.lh-head { padding: 12px 30px 0 16px; flex-shrink: 0; }
.lh-badge { display: inline-block; height: 16px; line-height: 16px; padding: 0 9px; border-radius: 999px; font-size: 9px; font-weight: 600; color: #2b3a12; }
.lh-title { font-size: 27px; line-height: 30px; font-weight: 500; letter-spacing: 0.5px; color: #fff; margin: 6px 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 2px 10px rgba(0,0,0,0.35); }
.lh-artist { font-size: 15px; line-height: 16px; font-weight: 700; color: #fff; margin-top: 6px; }
.lh-pills { display: flex; gap: 11px; margin-top: 7px;
    .lh-pill { display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 8px; border-radius: 6px; background: rgba(0,0,0,0.28);
        svg { font-size: 8.5px; color: #fff; }
        em { font-style: normal; font-size: 11px; font-weight: 600; color: #fff; }
    }
}
.lh-diffrow { display: flex; align-items: center; gap: 9px; margin-top: 15px;
    .lh-star-capsule { display: inline-flex; align-items: center; gap: 3px; height: 17px; padding: 0 9px; border-radius: 999px; color: #17252c;
        svg { font-size: 6px; }
        b { font-size: 9.5px; font-weight: 700; }
    }
    .lh-version { font-size: 13.5px; font-weight: 500; }
    .lh-mapper { font-size: 10.5px; color: #fff; b { font-weight: 600; } }
}
// 5 根统计条：同一水平基线、厚 3、宽 62、左 2 右 3、近黑轨道（LH-A3，P0）
.lh-stats { display: flex; align-items: flex-start; margin-top: 9px; padding-left: 16px;
    .lhb-group { display: flex; gap: 7px; }
    .lhb-gap { width: 258px; flex-shrink: 0; }
    .lhb-item { width: 62px; flex-shrink: 0;
        .lhb-track { height: 3px; border-radius: 2px; background: rgba(0,0,0,0.65); position: relative; overflow: hidden;
            i { position: absolute; left: 0; top: 0; bottom: 0; }
        }
        .lhb-label { margin-top: 5px; font-size: 10px; font-weight: 500; color: #d8d8d8; }
        .lhb-value { margin-top: 3px; font-size: 12.5px; font-weight: 500; color: #fff; }
    }
}

.analysis-tools { display: flex; align-items: center; margin-top: 15px; padding: 0 24px 0 16px; flex-shrink: 0;
    .lh-chips { display: flex; gap: 9px; margin-left: auto;
        .lh-chip { display: inline-flex; align-items: stretch; height: 26px; transform: skewX(-8deg); border-radius: 6px; overflow: hidden; border: 0; cursor: pointer; padding: 0; font-family: inherit;
            b { background: #2f373a; color: #fff; font-size: 10px; font-weight: 500; padding: 0 10px; display: flex; align-items: center; transform: skewX(8deg); }
            i { background: #525d63; color: #fff; font-size: 10px; font-style: normal; padding: 0 10px; display: flex; align-items: center; gap: 5px; transform: skewX(8deg); }
            &.solid { background: #4f585c; padding: 0 12px; color: #fff; font-size: 10px; transform: skewX(-8deg);
                span, & { }
            }
            &:hover { filter: brightness(1.15); }
        }
    }
}
.chip-menu { position: absolute; margin-top: 6px; background: #2d3337; border: 1px solid rgba(255,255,255,0.12); border-radius: 7px; box-shadow: 0 8px 24px rgba(0,0,0,.45); padding: 4px; z-index: 60; min-width: 110px; transform: skewX(0deg);
    button { display: block; width: 100%; text-align: left; background: none; border: 0; color: #fff; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-family: inherit; font-size: 11px; &:hover, &.on { background: rgba(255,255,255,.14); } }
}
.analysis-panel { padding: 10px 16px; .dd-title { font-size: 12px; font-weight: 600; color: #fff; } .dd-text { font-size: 10.5px; line-height: 1.5; color: var(--osu-muted); margin-top: 4px; max-width: 420px; } }

// ---------- §6 右半区搜索/滑条/筛选（RH） ----------
.right-pane { width: 47.1%; margin-left: auto; display: flex; flex-direction: column; min-height: 0; position: relative; z-index: 5; }
.rh-search { position: relative; height: 50px; margin-top: 2px; background: rgba(38,46,50,0.85); border-radius: 8px; transform: skewX(-6deg); transform-origin: bottom left; display: flex; flex-direction: column; justify-content: center; padding: 0 60px 0 18px;
    .rhs-line1 { display: flex; align-items: center; gap: 9px; transform: skewX(6deg);
        .rhs-cursor { width: 1.5px; height: 18px; background: rgba(255,255,255,0.75); flex-shrink: 0; }
        input { flex: 1; background: transparent; border: 0; outline: none; color: #fff; font-size: 15.5px; font-family: inherit; &::placeholder { color: #c2cbce; } }
    }
    .rhs-line2 { margin-top: 3px; font-size: 10.5px; font-weight: 700; color: #EDEB19; transform: skewX(6deg); }
    .rhs-go { position: absolute; right: 0; top: 0; bottom: 0; width: 58px; background: #4f5a60; border: 0; color: #fff; font-size: 15px; cursor: pointer; clip-path: polygon(16px 0, 100% 0, 100% 100%, 0 100%); display: flex; align-items: center; justify-content: center;
        svg { transform: skewX(6deg); }
        &:hover { filter: brightness(1.15); }
    }
}
.rh-starline { display: flex; align-items: center; gap: 12px; margin: 9px 14px 0 4px; flex-shrink: 0;
    .rhs-label { font-size: 13.5px; font-weight: 500; color: #e5e5e5; flex-shrink: 0; }
    .star-slider { flex: 1; height: 26px; position: relative; border-radius: 7px; border: 1.5px solid #8CFCE0; overflow: hidden; cursor: pointer;
        .star-grad { position: absolute; inset: 0; background: linear-gradient(90deg, #46C4FE 0%, #76E2FE 12%, #8CFF9A 24%, #F4FD80 36%, #FFAA89 48%, #FF7495 60%, #D56DCC 72%, #8886EB 84%, #4F4DB2 94%, #3D3C66 100%); }
        .star-sel { position: absolute; top: 0; bottom: 0; background: rgba(0,0,0,0.35); pointer-events: none; }
        .star-handle { position: absolute; top: 0; bottom: 0; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 600; cursor: ew-resize; z-index: 3;
            &.lo { width: 34px; background: #51C0FF; color: #0d2b4a; }
            &.hi { width: 44px; background: rgba(20,26,30,0.6); color: #fff; transform: translateX(-100%); }
            &.active { filter: brightness(1.2); }
        }
    }
    .converts-btn { width: 75px; height: 26px; border-radius: 8px; background: #75FFFF; color: #062838; border: 0; font-size: 9.5px; font-weight: 700; cursor: pointer; font-family: inherit; flex-shrink: 0; &.on { filter: brightness(1.06); } }
}
.rh-filters { display: flex; gap: 8px; margin-top: 6px; position: relative; flex-shrink: 0;
    .rf-group { display: flex; align-items: stretch; height: 25px; background: #31363a; border-radius: 6px; transform: skewX(-6deg); border: 0; cursor: pointer; padding: 0; overflow: hidden; color: #fff; font-family: inherit;
        b { background: #4f5a60; color: #fff; font-size: 9.5px; font-weight: 500; padding: 0 9px; display: flex; align-items: center; }
        i { font-style: normal; font-size: 10px; padding: 0 9px; flex: 1; text-align: left; display: flex; align-items: center; transform: skewX(6deg); overflow: hidden; white-space: nowrap; }
        svg { margin: 0 8px 0 0; font-size: 8px; transform: skewX(6deg); }
        b { transform: skewX(6deg); }
        &.rf-1 { flex: 1.4; } &.rf-2 { flex: 1.8; } &.rf-3 { flex: 2.6; }
        &:hover { filter: brightness(1.15); }
    }
    .sort-menu { position: absolute; top: 30px; left: 0; background: #2d3337; border: 1px solid rgba(255,255,255,0.12); border-radius: 7px; box-shadow: 0 8px 24px rgba(0,0,0,.45); padding: 4px; z-index: 60; min-width: 130px;
        button { display: block; width: 100%; text-align: left; background: none; border: 0; color: #fff; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-family: inherit; font-size: 11px; &:hover, &.on { background: rgba(255,255,255,.14); } small { color: var(--osu-muted); margin-left: 6px; } }
    }
}

// ---------- §7 谱面列表（RL） ----------
.beatmap-list { flex: 1; overflow-y: auto; overflow-x: hidden; margin-top: 4px; padding-bottom: 52px; display: flex; flex-direction: column; align-items: stretch; }
.osu-panel { position: relative; flex-shrink: 0; border-radius: 10px; overflow: hidden; cursor: pointer; animation: osu-panel-in 400ms cubic-bezier(0.22, 1, 0.36, 1) both; transition: transform 400ms cubic-bezier(0.22, 1, 0.36, 1), margin-top 400ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 400ms cubic-bezier(0.22, 1, 0.36, 1);
    &::after { content: ""; position: absolute; inset: 0; background: rgba(66,144,251,0.14); opacity: 0; transition: opacity 100ms cubic-bezier(0.22,1,0.36,1); pointer-events: none; }
    &:hover::after { opacity: 1; }
    &.selected, &.expanded { z-index: 3; }
}
// 封面卡（RL1：白托框 + > 箭头 + 高饱和封面 + 左深右渐隐面板 + 徽章行）
.band-cover { height: 76px; margin-left: 27px; margin-right: 0; background: #ffffff; border-radius: 8px 0 0 8px; padding: 4px 0 6px 15px; box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    .bc-arrow { position: absolute; left: 1px; top: 50%; transform: translateY(-50%); color: #22282d; font-size: 11px; z-index: 2; }
    .bc-inner { position: relative; height: 100%; border-radius: 6px 0 0 6px; overflow: hidden; }
    .bc-img { position: absolute; inset: 0; background-size: cover; background-position: center; }
    .bc-shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(10,12,14,0.88) 0%, rgba(10,12,14,0.72) 30%, rgba(10,12,14,0.28) 60%, rgba(10,12,14,0.05) 100%); }
    .bc-panel { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: center; padding-left: 14px;
        .bc-title { font-size: 18.5px; line-height: 20px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bc-sub { font-size: 12px; line-height: 13px; font-weight: 600; color: rgba(255,255,255,0.9); margin-top: 2px; }
        .bc-foot { display: flex; align-items: center; gap: 6px; margin-top: 6px;
            .bc-status { font-size: 9px; font-weight: 600; color: #fff; padding: 0 6px; border-radius: 8px; height: 13px; line-height: 13px; white-space: nowrap; }
            .bc-ruleset { width: 11px; height: 11px; object-fit: contain; filter: brightness(0) invert(1); opacity: 0.9; }
            .bc-pills { display: flex; align-items: center; gap: 2px; padding: 0 4px; height: 13px; border-radius: 4px; background: rgba(0,0,0,0.3);
                i { width: 4.5px; height: 10px; border-radius: 3px; flex-shrink: 0; }
            }
        }
    }
}
// 折叠乐队条（PanelGroup）
.group-panel { height: 54px; background: #22282d;
    .gp-tri { position: absolute; inset: 0; background-size: 180px 180px; opacity: 0.5; }
    .gp-glow { position: absolute; inset: 0; width: 50%; background: linear-gradient(90deg, rgba(102,170,255,0.4) 0%, rgba(102,170,255,0) 100%); opacity: 0; transition: opacity 500ms cubic-bezier(0.22,1,0.36,1); }
    &.expanded .gp-glow { opacity: 1; }
    .gp-chev { position: absolute; left: 0; top: 0; bottom: 0; width: 0; color: #3a4249; font-size: 12px; display: flex; align-items: center; justify-content: center; overflow: hidden; transition: width 500ms cubic-bezier(0.22,1,0.36,1); }
    &.expanded .gp-chev { width: 20px; }
    .gp-avatar { position: absolute; left: 8px; top: 50%; transform: translateY(-50%); width: 38px; height: 38px; border-radius: 6px; object-fit: cover; z-index: 1; background: rgba(255,255,255,0.06); }
    .gp-title { position: relative; height: 100%; display: flex; align-items: center; padding: 0 10px 0 54px; margin-right: 130px; font-size: 18px; line-height: 18px; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gp-count { position: absolute; top: 50%; right: calc(30px + var(--xoff, 0px)); transform: translateY(-50%); min-width: 50px; height: 14px; padding: 0 7px; border-radius: 7px; background: rgba(0,0,0,0.7); color: #fff; font-size: 10.5px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
    .gp-dots { position: absolute; top: 50%; right: calc(78px + var(--xoff, 0px)); transform: translateY(-50%); display: flex; align-items: center; gap: 1px; padding: 0 4px; height: 14px; border-radius: 5px; background: rgba(0,0,0,0.35); overflow: hidden;
        i { width: 4px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    }
}
// 谱面行（RL2-4：左实心色带 + ⓘ + 评级位；半透明难度色身 + 细线框纹理；★胶囊 + 星级槽）
.bm-row { height: 45px; margin-left: 99px; display: flex;
    .bmr-band { width: 28px; flex-shrink: 0; position: relative; display: flex; flex-direction: column; align-items: center; padding-top: 7px;
        .bmr-info { font-style: normal; font-size: 8px; color: rgba(15,35,42,0.8); }
    }
    .bmr-body { flex: 1; position: relative; display: flex; align-items: center; min-width: 0; border-radius: 0 10px 10px 0;
        .bmr-wire { position: absolute; inset: 0; background-size: 62px 62px; pointer-events: none; }
        .bmr-text { position: relative; padding-left: 14px; min-width: 0;
            .bmr-l1 { display: flex; align-items: baseline; gap: 7px; white-space: nowrap; overflow: hidden;
                b { font-size: 12.5px; font-weight: 700; color: #fff; overflow: hidden; text-overflow: ellipsis; }
                .bmr-mapper { font-size: 10px; font-weight: 500; color: rgba(255,255,255,0.85); flex-shrink: 0; }
            }
            .bmr-l2 { display: flex; align-items: center; gap: 9px; margin-top: 3px;
                .bmr-pill { display: inline-flex; align-items: center; gap: 3px; height: 15px; padding: 0 7px; border-radius: 999px; color: #17252c;
                    svg { font-size: 5.5px; }
                    b { font-size: 8.6px; font-weight: 700; }
                }
                .bmr-stars { display: flex; align-items: center; gap: 2px;
                    i { font-style: normal; font-size: 0; line-height: 0; width: 3px; height: 3px; border-radius: 50%; background: rgba(0,0,0,0.35);
                        &.lit { width: auto; height: auto; font-size: 8px; line-height: 1; background: none; color: var(--ms-colour, #fff); text-shadow: 0 1px 2px rgba(0,0,0,0.3); }
                    }
                }
            }
        }
    }
    &.selected { filter: brightness(1.05); }
}
// 谱面集面板（none/难度分组模式）
.set-panel { height: 72px; background: linear-gradient(90deg, #3a4249 0%, #343c43 100%);
    &.selected, &.expanded { box-shadow: 0 0 0 1.5px rgba(78,191,255,0.65), 0 0 10px rgba(78,191,255,0.28); }
    .sp-cover { position: absolute; inset: 0; background-size: cover; background-position: center; }
    .sp-shade { position: absolute; inset: 0; background: linear-gradient(51deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.5) 36%, rgba(0,0,0,0.3) 58%, rgba(0,0,0,0.2) 100%); }
    .sp-chevron { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: #ffffff; color: #22282d; font-size: 11px; display: flex; align-items: center; justify-content: center; opacity: 0; overflow: hidden; transition: width 400ms cubic-bezier(0.34, 1.4, 0.64, 1), opacity 200ms cubic-bezier(0.22,1,0.36,1); }
    &.expanded .sp-chevron { width: 18px; opacity: 1; }
    .sp-text { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: center; padding: 5px 15px 11px 15px; transition: padding-left 400ms cubic-bezier(0.22, 1, 0.36, 1); min-width: 0; }
    &.expanded .sp-text { padding-left: 33px; }
    .sp-title { font-size: 22px; line-height: 22px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sp-artist { font-size: 16px; line-height: 16px; font-weight: 600; color: rgba(255,255,255,0.92); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sp-foot { display: flex; align-items: center; gap: 5px; margin-top: 4px; height: 15px; }
    .sp-status { font-size: 12px; font-weight: 600; color: #fff; padding: 0 7px; border-radius: 8px; line-height: 15px; height: 15px; white-space: nowrap; }
    .sp-ruleset { width: 14px; height: 14px; object-fit: contain; filter: brightness(0) invert(1); opacity: 0.85; }
    .sp-dots { display: flex; align-items: center; gap: 1px; padding: 0 5px; height: 12px; border-radius: 5px; overflow: hidden;
        i { width: 7px; height: 12px; border-radius: 5px; flex-shrink: 0; }
    }
}
// 难度面板（none/难度分组模式）
.diff-panel { height: 45px;
    .dp-border { position: absolute; inset: 0; }
    .dp-content { position: absolute; top: 0; bottom: 0; left: 13px; right: 0; border-radius: 10px; overflow: hidden; display: flex; flex-direction: row; align-items: center; gap: 5px; padding-left: 6.5px; }
    .dp-cols { display: flex; flex-direction: column; justify-content: center; padding-bottom: 3.5px; min-width: 0; flex: 1; }
    .dp-line1 { display: flex; align-items: baseline; padding-bottom: 4px; padding-right: 10px; white-space: nowrap; overflow: hidden;
        .dp-variant { font-size: 16px; line-height: 16px; font-weight: 600; color: #fff; margin-right: 3px; }
        .dp-name { font-size: 16px; line-height: 16px; font-weight: 600; color: #fff; margin-right: 3px; }
        .dp-mapper { font-size: 14px; line-height: 14px; font-weight: 600; color: rgba(214,232,247,0.9); overflow: hidden; text-overflow: ellipsis; }
    }
    .dp-line2 { display: flex; align-items: center; gap: 3px; height: 19px;
        .dp-star-pill { display: inline-flex; align-items: center; gap: 3px; height: 19px; padding: 0 7px; border-radius: 10px; font-size: 12.6px; font-weight: 700;
            svg { font-size: 7px; }
            b { font-weight: 700; min-width: 25px; }
        }
        .dp-mini-stars { display: flex; align-items: center; gap: 2px;
            i { width: 4px; height: 4px; border-radius: 50%; background: rgba(255,255,255,0.16); &.lit { background: var(--ms-colour, #fff); } }
        }
    }
    .dp-icon { position: absolute; left: 2.5px; top: 50%; transform: translateY(-50%); width: 9px; height: 9px; object-fit: contain; filter: brightness(0) opacity(0.85); }
    &.selected { filter: brightness(1.08); }
}
.empty-results { padding: 60px 20px; text-align: center; color: #fff; .er-title { font-size: 20px; margin-bottom: 14px; } .er-btn { background: var(--osu-pink); border: 0; color: #fff; padding: 8px 20px; border-radius: 6px; cursor: pointer; font-family: inherit; } }
.car-bottom-space { height: 80px; flex-shrink: 0; }

// ---------- §8 底栏（BF） ----------
.osu-bottombar { height: 46px; background: #211e36; display: flex; align-items: flex-end; gap: 7px; padding: 0 0 0 15px; flex-shrink: 0; position: relative; z-index: 20; flex-shrink: 0;
    .ob-back { min-width: 240px; height: 50px; margin-bottom: -4px; background: #6551cd; border: 0; color: #fff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; border-radius: 4px; transform: skewX(-11.31deg); transition: filter 0.1s ease;
        span { transform: skewX(11.31deg); display: inline-flex; align-items: center; gap: 13px; }
        em { font-style: normal; font-size: 15px; font-weight: 700; }
        svg { font-size: 12px; }
        &:hover { filter: brightness(1.12); }
    }
    .ob-tile { width: 102px; height: 50px; margin-bottom: -4px; border: 0; color: #fff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; position: relative; border-radius: 4px; transform: skewX(-11.31deg);
        .osu-inner { transform: skewX(11.31deg); display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
            svg { font-size: 13px; }
            span { font-size: 11px; font-weight: 500; }
        }
        &.mods { background: linear-gradient(180deg, rgba(110,155,95,0.65) 0%, rgba(45,65,45,0.85) 100%); }
        &.random { background: linear-gradient(180deg, rgba(60,150,175,0.65) 0%, rgba(30,65,80,0.85) 100%); }
        &.settings { background: linear-gradient(180deg, rgba(120,95,175,0.65) 0%, rgba(55,40,85,0.85) 100%);
            .osu-inner svg { color: #d9b8ff; } }
        &:hover { filter: brightness(1.18); }
    }
}
// ---------- §8.4 osu! cookie（矢量扁平桃粉圆 + 白边 + 斜体 osu! + ms/fps） ----------
.osu-cookie { position: fixed; right: -4px; bottom: -40px; width: 170px; height: 170px; background: transparent; border: 0; cursor: pointer; z-index: 30; transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1); border-radius: 50%;
    &:hover { transform: scale(1.04); }
    .cookie-face { position: absolute; inset: 0; filter: drop-shadow(0 4px 14px rgba(0,0,0,0.35)); }
    .cookie-word { font-family: var(--osu-font); font-weight: 800; font-style: italic; font-size: 54px; fill: #ffffff; }
    .cookie-perf { position: absolute; right: 22px; bottom: 24px; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; z-index: 2;
        i { font-style: normal; font-size: 9.5px; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,0.45); }
    }
    .cookie-hat { display: none; }
    &.xmas .cookie-hat { display: block; position: absolute; top: -30px; left: 8px; width: 128px; height: 91px; transform: rotate(-10deg); filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.3)); pointer-events: none; z-index: 2; }
}

// ---------- 其余浮层/动画（沿用 lazer 常量） ----------
@keyframes osu-panel-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes osu-cookie-pop { 0% { transform: scale(0.2); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
.osu-anim-cookie { animation: osu-cookie-pop 300ms cubic-bezier(0.23, 1, 0.32, 1) both; }
@keyframes osu-wedge-in { 0% { clip-path: polygon(0 0, 100% 0, 100% 0, 0 100%); opacity: 0.25; } 100% { clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%); opacity: 1; } }
.osu-anim-card { animation: osu-panel-in 300ms cubic-bezier(0.23, 1, 0.32, 1) both; }

.osu-select { position: relative; z-index: 5; flex: 1; display: flex; min-height: 0; animation: osu-wedge-in 300ms cubic-bezier(0.23, 1, 0.32, 1) both; }
.osu-topbar { position: relative; }

// 主菜单色带
.play-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.55); z-index: 90; display: flex; align-items: center; justify-content: center; }
.play-band { display: flex; align-items: stretch; height: 80px; transform: translateX(38px);
    .play-cookie { width: 146px; height: 146px; margin-top: -34px; border-radius: 50%; background: var(--osu-pink); border: 6px solid #f2f2f2; display: flex; align-items: center; justify-content: center; z-index: 2; flex-shrink: 0; position: relative; overflow: hidden;
        .cookie-logo { width: 98px; height: 98px; position: relative; z-index: 1; } }
    .play-item { width: 95px; border: 0; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; font-size: 10px; cursor: pointer; font-family: inherit; transform: skewX(-11.31deg);
        img { width: 18px; height: 18px; object-fit: contain; }
        > * { transform: skewX(11.31deg); }
        .play-mini { width: 20px; height: 20px; border: 1px solid #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 7px; }
        &.gray { background: #454545; }
        &.purple { background: #7a6cb0; }
        &.mustard { background: #b39a4c; }
        &.olive { background: #9ba54e; }
        &.mauve { background: #b46a9a; }
        &:hover { filter: brightness(1.12); }
    }
}

// 浮层
.pop-panel { position: fixed; bottom: 70px; left: 12px; background: #3d4549; border-radius: 8px; box-shadow: 0 10px 30px rgba(0,0,0,.5); padding: 9px; z-index: 80; color: #fff; }
.mods-panel { left: 280px; width: 266px; }
.pp-title { font-size: 12px; font-weight: 600; margin-bottom: 6px; small { color: var(--osu-muted); font-size: 10px; font-weight: 400; margin-left: 6px; } }
.mod-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.mod-card { background: rgba(0,0,0,.28); border: 1px solid transparent; border-radius: 5px; padding: 7px; text-align: left; color: #fff; cursor: pointer; display: flex; flex-direction: column; gap: 3px; font-family: inherit; &.on { border-color: var(--osu-cyan); } .mc-ico { font-size: 13px; } .mc-name { font-size: 11px; font-weight: 600; } .mc-zh { font-size: 10px; color: var(--osu-muted); } }
.options-panel { width: 190px; }
.op-item { display: flex; align-items: center; gap: 7px; width: 100%; background: none; border: 0; color: #fff; padding: 5px 7px; border-radius: 4px; cursor: pointer; text-align: left; font-family: inherit; font-size: 11px; &:hover { background: rgba(255,255,255,.12); } &.toggle b { margin-left: auto; color: var(--osu-cyan); } }
.op-sep { height: 1px; background: rgba(255,255,255,.15); margin: 4px 0; }
.ctx-menu { position: fixed; background: #3d4549; border-radius: 6px; padding: 4px; z-index: 95; box-shadow: 0 8px 24px rgba(0,0,0,.45); min-width: 110px;
    button { display: flex; align-items: center; gap: 7px; width: 100%; background: none; border: 0; color: #fff; padding: 5px 9px; border-radius: 4px; cursor: pointer; text-align: left; font-family: inherit; font-size: 11px; &:hover { background: rgba(255,255,255,.14); } &.danger { color: #ff8080; } }
    .ctx-sep { height: 1px; background: rgba(255,255,255,.15); margin: 3px 0; }
}

.osu-toast { position: fixed; bottom: 65px; left: calc(50vw / var(--pulse-zoom, 1)); transform: translateX(-50%); background: rgba(0,0,0,.7); color: #fff; padding: 5px 12px; border-radius: 5px; font-size: 11px; z-index: 99; }

// 未定义操作窗口
.udef-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 200; display: flex; align-items: center; justify-content: center; }
.udef-box { width: 340px; background: #22282d; border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,0.5); padding: 20px; transform: skewX(-11.31deg);
    > * { transform: skewX(11.31deg); }
}
.udef-title { font-size: 18px; line-height: 20px; font-weight: 700; color: #fff; margin-bottom: 8px; }
.udef-text { font-size: 14px; line-height: 16px; color: var(--osu-muted); margin-bottom: 16px; }
.udef-ok { display: block; margin-left: auto; min-width: 100px; height: 40px; background: #6551cd; color: #fff; border: 0; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; font-family: inherit; transition: background 0.1s ease; &:hover { background: #8269ee; } }

.cursor-glow { position: fixed; left: 0; top: 0; width: 52px; height: 52px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.22), transparent 70%); pointer-events: none; z-index: 9999; display: none; zoom: calc(1 / var(--pulse-zoom, 1)); }
.cursor-tail { display: none; zoom: calc(1 / var(--pulse-zoom, 1)); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.15s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }


// Mytabs-lazer. Unit scale is inherited from main.ts (768 logical pixels high).
.ss.pulse { position:fixed; inset:0; height:auto; width:auto; overflow:clip; }
.pulse {
    --ease: cubic-bezier(.2,.86,.25,1);
    --aqua:#cec6ff;
    --pink:#ad99ff;
    color:white;
    font: 500 12px/1.3 "Century Gothic","Inter","Microsoft YaHei UI",sans-serif;
    font-variant-numeric: tabular-nums;
    .osu-topbar .ot-left .ot-icon.ruleset:first-of-type {margin-left:8px;}
    .osu-topbar .ot-icon img {width:20px;height:20px;}
    .osu-topbar .ot-icon:not(.ruleset):not(.ot-up):not(.ot-bell) svg {font-size:16px;}
    .osu-topbar .ot-icon svg[data-icon="gear"] :deep(path),
    .osu-topbar .ot-icon svg[data-icon="house"] :deep(path),
    .osu-topbar .ot-icon svg[data-icon="comment"] :deep(path),
    .osu-topbar .ot-icon svg[data-icon="tablet-screen-button"] :deep(path) {
        fill:transparent; stroke:currentColor; stroke-width:31; stroke-linejoin:round;
    }
    .osu-topbar .ot-icon svg { overflow:visible; }
    .osu-topbar .ot-right .ot-up::before { border-color:#fff; }
    .osu-topbar .ot-right .ot-bell svg {font-size:17px;}
    .lh-head .lh-pills .lh-pill {height:25px;gap:8px;}
    .lh-head .lh-stats .lhb-item .lhb-value {line-height:12px;}
    .lh-head .lh-pills .lh-pill em {font-size:13px;font-weight:bold;}
    .rh-search .rhs-line1 input:placeholder-shown:not(:focus) {border-left:1px solid #fff9;padding-left:3px;}
    .rh-starline .star-slider .star-handle.lo{max-width:100%;min-width:31px;}
    .rh-starline .star-slider.crowded .star-handle {height:50%;font-size:9px;line-height:1;}
    .rh-starline .star-slider.crowded .star-handle.hi {top:50%;}


    .analysis-tools .lh-chips .lh-chip.solid {font-size:10.5px;}
    .analysis-tools .lh-chips .lh-chip.solid,.analysis-tools .lh-chips .lh-chip b {white-space:nowrap;}
    .analysis-tools .lh-chips .lh-chip b {min-width:45px;}
    .analysis-tools .lh-chips .lh-chip i {white-space:nowrap;}
    .beatmap-list .osu-panel .sp-text {padding-right:33px;}
    .beatmap-list .bm-row .bmr-body .bmr-text {padding-right:32px;}
    .beatmap-list .bm-row .bmr-l1 b {min-width:0;}
    .beatmap-list .bm-row .bmr-l2 .bmr-stars {width:96px;justify-content:flex-start;}
    .beatmap-list .bm-row .bmr-band {background-image:linear-gradient(90deg,#ffffff15,transparent);}
    .beatmap-list .bm-row.selected .bmr-body, .beatmap-list .diff-panel.selected .dp-content {background-image:linear-gradient(103deg,color-mix(in srgb,var(--tone) 39%,#394f52),color-mix(in srgb,var(--tone) 67%,#669aa1));}
    .beatmap-list .bm-row .bmr-body::before, .beatmap-list .diff-panel .dp-content::before {
        background-image:repeating-linear-gradient(60deg,transparent 0 31px,var(--tone) 32px,transparent 33px 83px),repeating-linear-gradient(-60deg,transparent 0 41px,var(--tone) 42px,transparent 43px 86px),repeating-linear-gradient(0deg,transparent 0 32px,var(--tone) 33px,transparent 34px 75px);
        opacity:.23;mask-image:linear-gradient(90deg,transparent 5%,black 35%,#0006 67%,black);
    }
    .beatmap-list .bm-row.selected .bmr-body::before, .beatmap-list .diff-panel.selected .dp-content::before {opacity:.45;}
    .beatmap-list .bm-row .bmr-body .bmr-text .bmr-l2 .bmr-stars i.lit {font-size:9px;}
    .beatmap-list .bm-row .bmr-body .bmr-text .bmr-l1 b {font-size:12px;}
    .beatmap-list .diff-panel .dp-content .dp-line1 {gap:2px;}
    .beatmap-list .diff-panel .dp-content .dp-line1 .dp-variant {min-width:0;}
    .beatmap-list .diff-panel .dp-content .dp-line1 .dp-mapper {white-space:nowrap;flex-shrink:0;}
    .beatmap-list .diff-panel .dp-icon {left:3px; width:8px;}
    .osu-bottombar .ob-back span svg {font-size:16px;}
    .osu-bottombar .ob-back span em {font-weight:500;font-size:11px;}
    .osu-bottombar .ob-tile .osu-inner {gap:8px;}
    .osu-bottombar .ob-tile .osu-inner svg {font-size:15px;}
    .osu-bottombar .ob-tile.settings {--tile-color:#c78bf8;}
    .osu-bottombar .ob-tile.mods {--tile-color:#e0ff82;}
    .osu-bottombar .ob-tile.random {--tile-color:#7bf6ff;}
    @media (min-aspect-ratio: 7/5) and (max-aspect-ratio: 8/5) {
        .left-pane .analysis-tools {padding-right:28px;flex-wrap:nowrap;}
        .left-pane .analysis-tools .lh-chips {margin-left:auto;}
        .left-pane .analysis-tools .lh-chips .lh-chip i {min-width:51px;}
        .osu-topbar .ot-right .ot-icon:nth-child(-n+4) {display:inline-flex !important;}
    }
    @media (max-aspect-ratio: 7/5) {
        .beatmap-list .osu-panel {--indent:calc(.64 * var(--inset));}
        .lh-head .lh-stats .lhb-label {white-space:nowrap;}
        .osu-bottombar .ob-tile {width:80px !important;}
        .osu-bottombar .ob-back {min-width:130px !important;margin-right:18px !important;}
        .osu-topbar .ot-right .ot-rule {margin-right:5px;}
    }
    @supports (animation-timeline:view()) {
        @media (prefers-reduced-motion:no-preference) {
            .beatmap-list .osu-panel:not(.selected):not(.expanded) {
                animation-name:mt-arc; animation-fill-mode:both;
                animation-duration:auto;animation-timing-function:linear;
                animation-timeline:view(block);
            }
        }
    }
    @keyframes mt-arc {
        0% {transform:translateX(56px);}
        15% {transform:translateX(25px);}
        30% {transform:translateX(8px);}
        51% {transform:translateX(0);}
        72% {transform:translateX(4px);}
        90% {transform:translateX(11px);}
        100% {transform:translateX(20px);}
    }

    .beatmap-list .osu-panel.selected:hover,.beatmap-list .osu-panel.expanded:hover {--hover-shift:0px; filter:brightness(1.045);}
    .beatmap-list .osu-panel .dp-content {padding-right:31px;}
    .rh-starline .star-slider .star-handle.lo {translate:calc(-1 * var(--lo-offset,0px)) 0;}
    .right-pane .rh-starline .rhs-label {padding-left:8px;padding-right:8px;}
    .right-pane .rh-filters .rf-group b {padding:0 12px;}
    .right-pane .rh-starline .star-slider .star-handle.hi span {font:700 13px Arial,sans-serif;}
    .right-pane .rh-starline .star-slider.crowded .star-handle.hi span {font-size:9px;}
    .beatmap-list .osu-panel {margin-right:-20px;}
    .beatmap-list .bm-row .bmr-body .bmr-text .bmr-l2 .bmr-stars {gap:5px;}
    .beatmap-list .bm-row.selected .bmr-body .bmr-text .bmr-l1 b {text-shadow:0 1px 3px #23334488;}
    .beatmap-list .diff-panel .dp-mini-stars {gap:5px;}
    .osu-bottombar .ob-back span {gap:30px;}
    .osu-bottombar .ob-back span em {padding-right:18px;}
    .osu-topbar .ot-left .ot-icon.active.ruleset {background:#ffffff03;}

    .lh-head .lh-version { color:color-mix(in srgb,var(--tone) 58%,white); }
    .lh-head .lhb-track i { background:color-mix(in srgb,var(--tone) 68%,white); }
    .set-panel .sp-status.local, .lh-badge.local { color:#f6f8ff; background:#566175 !important; }
    .bm-row .bmr-body .bmr-text .bmr-l2 .bmr-stars .lit {color:color-mix(in srgb,var(--ms-colour) 65%,white);}
    .diff-panel .dp-mini-stars i.lit {background:color-mix(in srgb,var(--ms-colour) 65%,white);}
    .bm-row .bmr-body .bmr-text .bmr-l1,.diff-panel .dp-line1 { text-shadow:0 1px 3px #1d14275e; }
    .rh-search,.rh-filters { min-width:0; }
    .beatmap-list { overflow-anchor:none; }

    button, input { font-family: inherit; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--aqua); outline-offset: -3px; }
    .bg-layer { inset:-5px; filter: saturate(1.13) brightness(1.06); transform:scale(1.045); transition:opacity .45s ease,transform .85s var(--ease); }
    .bg-layer.on, &.still .bg-layer { transform:none; }
    .screen-shade { background:linear-gradient(104deg,#24132977,transparent 56%,#110e2040),linear-gradient(0deg,#150d263d,transparent 32%,#21182829); }
    .osu-topbar { background:#1c1931; padding:0 2px 0 8px; box-shadow:0 1px 4px #130e213d; }
    .osu-topbar {
        .ot-home { margin-left:16px; }
        .ot-icon { width:40px; font-size:16px; transition:background .18s,color .18s; }
        .ot-icon:hover { color:var(--aqua); background:#ffffff0f; }
        .ot-icon.active:not(.ruleset) { background:none; &::after{ display:none; } }
        .ot-icon.ruleset.active::after { height:2.5px; left:11px; right:11px; background:white; bottom:1px; }
        .ot-avatar { width:31px; height:31px; background:#fafafa; color:#c8cbd0; margin:0 5px; }
        .ot-rule { height:20px; margin:0 23px 0 0; }
        .ot-up { margin-left:25px; }
        .ot-user { font-size:12px; margin:0 3px 0 12px; }
    }
    .osu-select { animation:none; }
    .left-pane { width:50%; min-width:0; }
    .right-pane { width:48.8%; min-width:0; }
    .lh-head { position:relative; isolation:isolate; z-index:8; padding:12px 50px 11px 16px; height:193px;
        &::before,&::after { content:""; position:absolute; z-index:-1; inset:0; pointer-events:none; }
        &::before { background:linear-gradient(92deg,#30363bd9, #292d33ad); clip-path:polygon(0 0,100% 0,calc(100% - 23px) 100%,0 100%); bottom:78px; }
        &::after { top:115px; background:linear-gradient(90deg,#27243efa,#27243ef8); clip-path:polygon(0 0,calc(100% - 23px) 0,calc(100% - 38px) 100%,0 100%);  }
    }
    .lh-badge { display:block; width:fit-content; height:15px; line-height:15px; padding:0 7px; font-size:8.5px; }
    .lh-title { font:500 23px/28px "Century Gothic","Trebuchet MS","Microsoft YaHei UI",sans-serif; margin:7px 0 1px; letter-spacing:.2px; animation:mt-title .27s var(--ease); }
    .lh-artist { margin:0; font-size:13.5px; line-height:17px; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
    .lh-pills { margin-top:4px; gap:5px; height:26px; }
    .lh-pills .lh-pill { background:#0d101b45; height:26px; padding:0 10px; border-radius:4px; transform:skew(-10deg); max-width:35%;
        svg,em {transform:skew(10deg); font-size:12px;}
        em {white-space:nowrap; overflow:hidden; text-overflow:ellipsis;}
    }
    .lh-diffrow { margin-top:10px; height:20px; gap:6px; }
    .lh-diffrow .lh-star-capsule { height:18px; padding:0 8px; }
    .lh-diffrow .lh-version { font-size:12px; font-weight:600; }
    .lh-diffrow .lh-mapper { font-size:11px; color:#edddec; b{color:#fdfdff;} }
    .lh-stats { margin-top:11px; padding:0 6px 0 0; gap:10px; }
    .lh-stats .lhb-group { gap:8px; min-width:0; width:min(132px,37%); &:last-child {width:min(202px,54%);} }
    .lh-stats .lhb-gap { width:auto; flex:1; }
    .lh-stats .lhb-item { flex:1;min-width:0; }
    .lh-stats .lhb-item .lhb-track { height:2px; i { transform-origin:left; animation:mt-grow .36s var(--ease) both; } }
    .lh-stats .lhb-item .lhb-label { font-size:9px; margin-top:4px; color:#e5e8ed; }
    .lh-stats .lhb-item .lhb-value { margin-top:2px; font-size:11px; }
    .analysis-tools { margin-top:7px; padding:0 45px 0 15px; gap:8px; z-index:6; }
    .analysis-tools .lh-chips { gap:7px; position:relative; }
    .analysis-tools .lh-chips .lh-chip { height:27px; color:white; background:#303642; align-items:center; padding-right:8px;
        b,i { height:100%; font-size:10px; padding:0 10px; }
        b {background:#505b64;} i { background:#303642; min-width:81px; }
        svg {font-size:9px;}
        &.solid { background:#48545d; padding:0 13px; }
    }
    .chip-menu { top:25px; left:0; }
    .analysis-panel { margin:9px 41px 0 15px; padding:15px; border-radius:9px; background:#242332d4; .dd-text {color:#e5e6ea;} }
    .right-pane::before { content:""; position:absolute; inset:0 0 auto -3px; height:125px; clip-path:polygon(25px 0,100% 0,100% 100%,0 100%); background:#292d36b8; pointer-events:none; }
    .rh-search { margin:5px 11px 0 13px; height:51px; border-radius:6px; background:#393454fc; transform:skewX(-10deg); padding-left:12px; flex:none; transition:box-shadow .18s; }
    .rh-search:focus-within {box-shadow:inset 0 -2px var(--aqua); }
    .rh-search .rhs-line1 { gap:0; transform:skew(10deg); }
    .rh-search .rhs-line1 .rhs-cursor { display:none; }
    .rh-search .rhs-line1 input { min-width:0; padding:0; font-size:14px; caret-color:var(--aqua); }
    .rh-search .rhs-line2 { font-size:8.5px; transform:skew(10deg); color:#f7ee75; }
    .rh-search .rhs-go { width:48px; clip-path:none; border-radius:0 5px 5px 0; background:#53636b; }
    .rh-starline { position:relative; margin:5px 16px 0 12px; gap:6px; transform:skew(-10deg); }
    .rh-starline .rhs-label { font-size:10px; padding:0 4px; transform:skew(10deg); }
    .rh-starline .star-slider { height:28px; border:1.5px solid #92eff9; border-radius:5px; touch-action:none; }
    .rh-starline .star-slider .star-grad { background:linear-gradient(90deg,#4fbffe,#67f6ff 16%,#9afb7b 25%,#fef388 34%,#ff927d 44%,#ff75a5 52%,#bb79dc 63%,#675ed1 74%,#2f2c70 86%,#202023 96%); }
    .rh-starline .star-slider .star-sel { background:transparent; box-shadow:0 0 0 900px #151925b0; }
    .rh-starline .star-slider .star-handle { font-size:11px; z-index:2; span { transform:skew(10deg); } &.hi {width:32px;} &.active {z-index:3;} }
    .rh-starline .converts-btn { height:28px; background:#4e5961; color:white; border-radius:5px; font-size:10px; &.on {background:var(--aqua);color:#18334b;} }
    .rh-filters { margin:5px 21px 0 2px; gap:6px; z-index:10; }
    .rh-filters .rf-group.rf-1 {flex:1.35;} .rh-filters .rf-group.rf-2 {flex:1.38;} .rh-filters .rf-group.rf-3 {flex:2.1;}
    .rh-filters .rf-group { min-width:0; height:28px; background:#30343d; transform:skew(-10deg);
        b {background:#4e5961; font-size:10px;} i {min-width:0;} svg {align-self:center; font-size:10px;} }
    .rh-filters[data-open=group] .sort-menu {left:25%;} .rh-filters[data-open=collection] .sort-menu {left:auto;right:0;}
    .sort-menu, .chip-menu, .pop-panel {animation:mt-appear .16s var(--ease); background:#30323dfc;}
    .beatmap-list { margin-top:9px; padding:0 0 0 3px; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:#ffffffe6 transparent; }
    .car-bottom-space { height:calc(100% - 65px); }
    .beatmap-list .osu-panel { margin-left:0;translate:calc(var(--indent,var(--inset,20px)) + var(--hover-shift,0px)) 0; border-radius:10px 0 0 10px; margin-right:calc(var(--indent,var(--inset,20px)) - 20px); transition:translate .32s var(--ease),filter .2s,box-shadow .2s; animation:none; user-select:none;
        &::after {background:linear-gradient(98deg,#ffffff36,#ffffff00 70%);}
        &:hover {--hover-shift:-7px; filter:brightness(1.09);}
        &:active {--hover-shift:-3px; filter:brightness(1.25);}
    }
    .set-panel {height:69px; background:#303644; border:1px solid #ffffff39; box-shadow:0 2px 5px #21122642; }
    .set-panel.selected,.set-panel.expanded { border-color:white; box-shadow:0 0 0 1px #91eefdd9,0 3px 9px #120c226b; }
    .set-panel .sp-cover { transition:scale .6s var(--ease); }
    .set-panel:hover .sp-cover {scale:1.04;}
    .set-panel .sp-shade { background:linear-gradient(105deg,#171521ed,#272332ae 44%,#24192d27 77%,#5121520d); }
    .set-panel .sp-text { padding:5px 16px 5px 13px; text-shadow:0 1px 4px #1e1421a6; }
    .set-panel.expanded .sp-text { padding-left:31px; }
    .set-panel .sp-chevron { transform:skew(-9deg); left:-6px; padding-left:4px; }
    .set-panel.expanded .sp-chevron { width:23px; }
    .set-panel .sp-title { font:700 16px/19px "Century Gothic","Trebuchet MS","Microsoft YaHei UI",sans-serif; }
    .set-panel .sp-artist { font-size:11.5px; line-height:14px; }
    .set-panel .sp-foot { margin-top:3px; height:13px; gap:5px; }
    .set-panel .sp-status { height:12px; line-height:12px; font-size:8px; background:#ddf887; text-shadow:none; color:#364329; padding:0 5px; }
    .set-panel .sp-ruleset { width:12px; height:12px; }
    .set-panel .sp-dots { padding:0; overflow:hidden; i {width:6px; height:11px;} }
    .group-panel .gp-title { font-size:15px; padding-left:15px; }
    .group-panel .gp-avatar:not([src]) {display:none;}
    .group-panel .gp-count {right:14px;} .group-panel .gp-dots {right:70px;}
    .bm-row,.diff-panel {height:42.5px; background:#313442; }
    .bm-row .bmr-band {width:14px; padding:0; justify-content:center; }
    .bm-row .bmr-body,.diff-panel .dp-content { background:linear-gradient(105deg,color-mix(in srgb,var(--tone) 35%,#354150),color-mix(in srgb,var(--tone) 12%,#363641)); border-radius:7px 0 0 7px; isolation:isolate; overflow:hidden;
        &::before { content:""; position:absolute; inset:0; z-index:-1; opacity:.28; background:repeating-linear-gradient(60deg,transparent 0 38px,var(--tone) 39px,transparent 40px 85px),repeating-linear-gradient(-60deg,transparent 0 55px,var(--tone) 56px,transparent 57px 97px); mask-image:linear-gradient(90deg,transparent 21%,black); }
    }
    .bm-row.selected .bmr-body,.diff-panel.selected .dp-content { background:linear-gradient(106deg,color-mix(in srgb,var(--tone) 44%,#344653),color-mix(in srgb,var(--tone) 74%,#455060)); box-shadow:inset 0 0 0 1px var(--tone); }
    .bm-row .bmr-body .bmr-text { padding:0 16px 0 9px; min-width:0; flex:1; }
    .bm-row .bmr-body .bmr-text .bmr-l1 {gap:5px; b{ font-size:12px;} .bmr-mapper { font-size:9px;} }
    .bm-row .bmr-body .bmr-text .bmr-l2 {gap:4px; margin-top:2px;}
    .bm-row .bmr-body .bmr-text .bmr-l2 .bmr-pill,.diff-panel .dp-line2 .dp-star-pill { height:13px; padding:0 6px; font-size:9px; b {font-size:9px;} }
    .bm-row .bmr-body .bmr-text .bmr-l2 .bmr-stars,.diff-panel .dp-mini-stars { gap:3px; i:not(.lit){background:var(--ms-colour);opacity:.54;width:2px;height:2px;} }
    .diff-panel .dp-mini-stars i.lit { width:9px; height:9px; clip-path:polygon(50% 0,64% 35%,100% 39%,73% 63%,80% 100%,50% 82%,20% 100%,27% 63%,0 39%,36% 35%); }
    .diff-panel .dp-content {left:14px; gap:3px; padding:0 9px;}

    .diff-panel .dp-line1 { padding-bottom:2px; .dp-variant,.dp-name {font-size:12px;line-height:15px;overflow:hidden;text-overflow:ellipsis;} .dp-name {flex-shrink:0;} .dp-mapper {font-size:10px;} }
    .diff-panel .dp-line2 {height:14px;} .diff-panel .dp-cols {padding:0;}
    &.compact .set-panel {height:55px;} &.compact .bm-row,&.compact .diff-panel {height:37px;}
    .osu-bottombar { background:#27243e; height:46px; padding:0 20px; align-items:flex-end; gap:7px; box-shadow:0 -1px 3px #21192b31;
        .ob-back { margin:0 38px 10px 0; height:47px; min-width:227px; background:var(--mt-action); border:1px solid #ffffff97; border-radius:6px; box-shadow:0 3px 10px #231b2c54; em {font-size:12px;} }
        .ob-tile {height:60px; width:110px; padding:0; margin:0 0 -1px; border-radius:6px; background:linear-gradient(180deg,#49505b 0%,color-mix(in srgb,var(--tile-color) 26%,#30313e)); .osu-inner {gap:6px; svg {font-size:14px;color:var(--tile-color);} span{font-size:10px;}}
            &::after {content:""; position:absolute; height:2px; left:9px;right:9px;bottom:1px;background:var(--tile-color);}
        }
        .ob-back,.ob-tile {transition:translate .27s var(--ease), filter .18s; &:hover,&.on {translate:0 -4px;} &:active { translate:0 1px; } }
    }
    .options-panel {left:492px;}
    @media (max-aspect-ratio: 8/5) {
        .analysis-tools {flex-wrap:wrap;} .analysis-tools .lh-chips {margin-left:0;}
        .analysis-tools .lh-chips .lh-chip i {min-width:0;}
        .osu-topbar .ot-right .ot-icon:nth-child(-n+4) {display:none;}
        .rh-filters .rf-group b {padding:0 4px;} .rh-filters .rf-group i {padding:0 5px;}
    }
}
@keyframes mt-item {from {opacity:0; transform:translateX(32px);} to {opacity:1;transform:none;}}
@keyframes mt-title {from {opacity:.55;transform:translateX(-8px);} to {opacity:1;transform:none;}}
@keyframes mt-appear {from {opacity:0;transform:translateY(-4px);} to {opacity:1;transform:none;}}
@keyframes mt-grow {from {transform:scaleX(.08);} to {transform:scaleX(1);}}
.ss.pulse {
    --travel: 670ms cubic-bezier(.56,.015,.17,1);
    --menu-x:calc(50% - 218px);--menu-shift:-218px;
    --menu-s:.88;
    .mt-curtain,.mt-boot,.mt-done {position:absolute; inset:0;}
    .mt-curtain {
        z-index:310; background:radial-gradient(ellipse at 50% 50%,#472538 0%,#191520 40%,#0b0c12 76%);
        transition:opacity .48s ease;pointer-events:none; overflow:hidden;
    }
    .motion-dust {position:absolute;inset:-300px;background-size:264px 264px;opacity:.8;animation:mt-float 18s linear infinite;}
    .motion-wave {
        position:absolute; left:50%; top:50%; width:254px; height:254px; margin:-127px;
        border:1px solid #bdb3ff55; border-radius:50%;box-shadow:0 0 36px #9a8bff1c;
        animation:mt-expand 1.6s ease-out infinite;
    }
    .mt-boot, .mt-done {z-index:311; display:flex;flex-direction:column;align-items:center;justify-content:center;color:white;}
    .mt-boot {cursor:default;}
    .mt-progress,.mt-problem {position:absolute;top:calc(50% + 166px);}
    .mt-progress { width:112px;height:3px;overflow:hidden;border-radius:8px; background:#ffffff24;}
    .mt-progress i {display:block;height:100%;width:57%;background:linear-gradient(90deg,#9786ff,#ebe7ff);border-radius:inherit;animation:mt-wait 1.1s ease-in-out infinite;}
    .mt-problem {display:grid;gap:12px;justify-items:center;max-width:75%;text-align:center;}
    .mt-done {gap:14px; background:#100e16;animation:mt-appear .25s ease-out both; font-size:18px;}
    .mt-done small {color:#c7c0d0;font-size:11px;}
    .mt-problem button,.mt-done button {background:#fb61af;color:#271329;border:none;border-radius:20px;padding:9px 24px;font-size:13px;font-weight:700;}
    .osu-cookie {
        position:absolute; top:50%;left:50%;translate:calc(50vw / var(--pulse-zoom,1) - 73.5px) calc(50vh / var(--pulse-zoom,1) - 31.5px); bottom:auto;right:auto;
        margin:-91.5px 0 0 -91.5px; width:183px; height:183px; isolation:isolate;
        padding:0; overflow:visible; border:0; color:#fff; background:transparent;
        z-index:101; border-radius:50%; transform:scale(1); transform-origin:50% 50%;
        transition:translate var(--travel),transform .38s var(--ease),opacity .25s;
        -webkit-tap-highlight-color:transparent;
        &:disabled{opacity:.6;cursor:default;}
    }
    .mt-surface {
        position:absolute;inset:0;display:block;border-radius:50%;background:white;
        box-shadow:0 0 4px #fff9,0 0 22px #9e90ff61,0 7px 19px #21081b4d;
        transform:scale(1);pointer-events:none;
        transition:scale .34s cubic-bezier(.2,1.5,.48,1),box-shadow .26s;
    }
    .mt-spectrum {position:absolute; inset:-38.5px; width:260px; height:260px; z-index:-1;pointer-events:none;}
    .mt-disc {
        position:absolute;inset:9px;border-radius:50%;display:grid;place-items:center;
        background:radial-gradient(ellipse at 64% 16%,#9993ff 0%,#6b71f2 55%,#3b3bb1 100%);
        box-shadow:inset 0 2px 6px #4538ac70; overflow:hidden;
        &::before, &::after {content:"";position:absolute;inset:-35%;pointer-events:none;}
        &::before {background:repeating-linear-gradient(60deg,#fff0 0 42px,#ffffff20 43px,transparent 44px 84px),
                        repeating-linear-gradient(-60deg,#fff0 0 42px,#4331b822 43px,transparent 44px 84px);
                    animation:mt-facets 14s ease-in-out infinite alternate;}
        &::after {background:linear-gradient(120deg,transparent 35%,#ffffff52 48%,transparent 60%); transform:translateX(-90%);}
        b {font:700 34px/1 "Century Gothic","Trebuchet MS",sans-serif; letter-spacing:-1.9px;text-shadow:0 2px 3px #231e7540;position:relative;}
    }
    .osu-cookie:hover:not(:disabled) .mt-surface {scale:1.065;box-shadow:0 0 8px #fff9,0 0 32px #9483ffd4;}
    .osu-cookie:hover .mt-disc::after {animation:mt-glint .62s ease-out both;}
    .osu-cookie:active .mt-surface,.osu-cookie.spin .mt-surface {scale:.912;transition-duration:.075s;}
    .osu-topbar,.osu-bottombar,.left-pane,.right-pane {
        transition:translate .46s var(--ease),opacity .33s ease;
    }
    .bg-wrap {transition:scale .7s var(--ease);}
    &[data-scene="boot"],&[data-scene="leaving"],&[data-scene="ended"],&[data-menu="true"],&[data-playing="true"] {
        .osu-topbar {translate:0 -110%;opacity:0;}
        .osu-bottombar {translate:0 145%;opacity:0;}
        .left-pane {translate:-24% 0;opacity:0;}
        .right-pane {translate:36% 0;opacity:0;}
        .bg-wrap {scale:1.055;}
    }
    &[data-scene="boot"],&[data-scene="leaving"] {
        .osu-cookie { translate:0 0;z-index:312; transform:scale(1.26);pointer-events:none; }
    }
    &[data-scene="boot"][data-cold="true"] .osu-cookie {animation:mt-assemble .58s cubic-bezier(.2,.85,.24,1.22) both;}
    &[data-scene="boot"][data-cold="false"] .osu-cookie {opacity:0;transform:scale(.8);}
    &[data-scene="browse"] {
        .mt-curtain {z-index:100;opacity:0;visibility:hidden;transition:opacity .53s ease-out,visibility 0s .54s;}
        .motion-dust,.motion-wave {animation-play-state:paused;}
        .osu-cookie {transition:translate var(--travel),transform var(--travel),opacity .2s;}
        .left-pane,.right-pane,.osu-topbar,.osu-bottombar {transition-delay:.12s;}
    }
    &[data-menu="true"] {
        .osu-cookie {translate:var(--menu-shift) 0;transform:scale(var(--menu-s));}
        .left-pane,.right-pane,.osu-topbar,.osu-bottombar {transition-delay:0s;}
    }
    .play-overlay {background:linear-gradient(90deg,#1d1224b8,#16142285);z-index:90;backdrop-filter:blur(7px);}
    .play-band {position:absolute;left:calc(var(--menu-x) + 46px); top:calc(50% - 41px);height:82px;transform:none;}
    .play-band .play-item {
        position:relative; width:100px;font-size:11px;font-weight:600;gap:7px;
        box-shadow:0 2px 14px #13081836;transition:filter .14s,translate .25s var(--ease);
        &:first-child {width:141px;padding-left:48px;}
        &:last-child {border-radius:0 6px 6px 0;}
        &:hover {translate:0 -6px;filter:brightness(1.23);}
        &:active {translate:0 1px;}
        &:nth-child(2) {background:#916bc5;animation-delay:.21s;}
        &:nth-child(3) {animation-delay:.25s;}
        &:nth-child(4) {animation-delay:.29s;}
        &:nth-child(5) {animation-delay:.33s;}
        img,svg {height:19px;width:19px;}
    }
    &[data-scene="leaving"] {
        .mt-curtain {opacity:1;transition:opacity .42s ease-in;}
        .osu-cookie {transition:translate .54s var(--ease),transform .56s var(--ease);
            animation:mt-out .51s .59s cubic-bezier(.62,0,.85,.43) both;}
        .motion-wave {animation:mt-expand .66s .43s ease-out both;}
        .motion-dust {animation:mt-gather 1.14s ease-in both;}
    }
    &[data-scene="ended"] { .osu-cookie,.motion-wave,.motion-dust {display:none;} }
    &[data-playing="true"] .osu-cookie {animation:mt-launch .32s ease-in both;pointer-events:none;}
    @media(max-aspect-ratio: 6/5) {
        --menu-x:calc(50% - 169px);--menu-shift:-169px;--menu-s:.72;
        .play-band .play-item {width:72px;}
        .play-band .play-item:first-child {width:101px;padding-left:36px;}
    }
}
@keyframes mt-wait {0% {transform:translateX(-105%);}100% {transform:translateX(185%);}}
@keyframes mt-float {to {transform:translate3d(264px,-264px,0);}}
@keyframes mt-facets {from {transform:translate(-9%,-8%) rotate(-6deg);} to {transform:translate(8%,8%) rotate(6deg);}}
@keyframes mt-expand {0% {scale:.88;opacity:0;}16% {opacity:.85;}100% {scale:2.3;opacity:0;}}
@keyframes mt-assemble {from {opacity:0;scale:.34;rotate:-14deg;}to {opacity:1;scale:1;rotate:0deg;}}
@keyframes mt-out {0% {opacity:1;scale:1;}32% {scale:1.08;}90% {opacity:.95;}100% {scale:.035;opacity:0;}}
@keyframes mt-gather {to {opacity:0;scale:.64;}}
@keyframes mt-glint {from {transform:translateX(-90%);}to {transform:translateX(90%);}}
@keyframes mt-launch {to {opacity:0;scale:1.14;}}



@media (prefers-reduced-motion: reduce) {
    .pulse *, .pulse *::before, .pulse *::after { animation:none !important; transition:none !important; }
}


.ss.pulse .lh-stats .lhb-item {border:0;padding-top:0;overflow:visible;position:relative}
.lhb-value {white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.refresh-bar {position:absolute;z-index:111;top:48px;left:50%;translate:-50%;background:#292733e8;color:white;padding:6px 12px;border-radius:12px}
.refresh-bar button {border:0;border-radius:18px;background:#90f6ef;color:#16373e;padding:6px 16px}
.play-item:disabled {opacity:.55;cursor:default}

.ss.pulse {
 .bg-wrap {overflow:hidden; isolation:isolate}
 .prism-field {position:absolute;inset:-250px;z-index:1;pointer-events:none;background-repeat:repeat;background-size:240px;opacity:.45;animation:prism-slide 42s linear infinite}
 .bg-wrap::after {content:"";position:absolute;inset:0;background:radial-gradient(ellipse,transparent 34%,#0a071560 100%);z-index:2}

 .beatmap-list .diff-panel.selected .dp-border {background:white!important}
 /* 选中态保留难度色相：只把 tone 的混合比例抬高一些做轻提亮，不覆盖成蓝色 */
 .beatmap-list .diff-panel.selected .dp-content,.beatmap-list .bm-row.selected .bmr-body {background-image:linear-gradient(105deg,color-mix(in srgb,var(--tone) 58%,#1f252b),color-mix(in srgb,var(--tone) 40%,#1f252b));box-shadow:inset 5px 0 #fff,inset 0 0 0 1px color-mix(in srgb,var(--tone) 55%,#ffffff);text-shadow:0 1px 3px rgba(8,12,16,.5)}
 .bmr-stars b, .dp-mini-stars b {font-size:11px;color:var(--ms-colour);text-shadow:0 1px 2px #10192780}
 .dp-mini-stars b:nth-child(n+5){font-size:9px}
 .dp-mini-stars b:nth-child(n+8){font-size:7px}
 .lh-stats {gap:10px}
 .lh-stats .lhb-item {border:0!important;flex:1 1 0;min-width:0;position:relative;overflow:visible}
 .lh-stats .meter {width:100%}
 .stat-tip {position:absolute;left:0;top:calc(100% + 10px);z-index:90;box-sizing:border-box;width:240px;padding:10px 12px 9px;border-radius:10px;background:#1e2226;border:1px solid #ffffff1c;box-shadow:0 12px 30px #000000a6;color:#fff;font-size:11px;line-height:1.45;opacity:0;transform:translateY(-4px);pointer-events:none;transition:opacity .12s ease,transform .12s ease;white-space:normal}
 .stat-tip b {display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:12px;font-weight:600;color:#fff}
 .stat-tip b em {font-style:normal;font-size:12px;font-weight:700;color:#8fe9f5}
 .stat-tip p {margin:5px 0 6px;color:#d6dce2;font-size:10.5px}
 .stat-tip small {font-size:10px;color:#98a4b0}
 .lhb-item:hover>.stat-tip,.lhb-item:focus-within>.stat-tip {opacity:1;transform:translateY(0)}
 .lhb-label img {width:11px;height:11px;margin-right:3px;vertical-align:middle}
 .analysis-panel {color:#fff;overflow:auto;min-height:0;backdrop-filter:blur(12px);border:1px solid #ffffff18;font-size:11px}
 .measure-top,.techniques,.dimensions {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
 .measure-top {justify-content:space-between}
 .measure-top select,.techniques button {border:1px solid #ffffff21;border-radius:7px;background:#414554;color:white;padding:5px 8px;font:inherit;cursor:pointer;max-width:140px}
 .measure-top strong,.techniques b {color:#91f6ea}
 .measure-meta {color:#d3d5e3;margin:9px 0;line-height:1.5}
 .dimensions>div {flex:1;line-height:22px}
 .dimensions b {float:right}
 .meter {height:3px;background:#121420;border-radius:4px;overflow:hidden}
 .meter i {display:block;height:100%;background:var(--tone,#72e5e5);animation:mt-grow .3s ease;transform-origin:left}
 .dimensions>div:nth-child(2){--tone:#86befc}
 .dimensions>div:nth-child(3){--tone:#c296ff}
 .dimensions>div:nth-child(4){--tone:#ffc583}
 .techniques button:hover,.techniques button[aria-pressed=true]{background:#236d89;border-color:#7cdeff}
}
@keyframes prism-slide {to{transform:translate3d(240px,-240px,0)}}
@keyframes measure-in {from{transform:translateX(10px)}to{transform:translateX(0)}}
.analysis-title {color:#adf9f9;white-space:nowrap;font-size:12px;letter-spacing:1px}
.analysis-tools{flex-wrap:wrap}
// Capsule metrics are in the same design units as the rest of the zoomed surface.
.ss.pulse {
  --small-pill:14px;
  &.compact {--small-pill:12px}
  .lh-head::before,.lh-head::after {clip-path:none;right:30px;transform:skewX(-10deg);left:-24px}
  .lh-head::before {border-radius:0 18px 0 0;right:13px}
  .lh-head::after {border-radius:0 0 18px 0}
  .right-pane::before {border-radius:24px 0 0 24px;clip-path:none}
  .lh-head .lh-badge {--pill:16px}
  .lh-diffrow .lh-star-capsule {--pill:19px}
  .beatmap-list :is(.sp-status,.bc-status,.bmr-pill,.dp-star-pill) {--pill:var(--small-pill)}
  :is(.lh-badge,.sp-status,.bc-status,.lh-star-capsule,.dp-star-pill,.bmr-pill) {
    display:inline-flex!important;align-items:center;justify-content:center;flex:none;box-sizing:border-box;
    height:var(--pill)!important;min-width:calc(var(--pill)*1.9);width:max-content;
    border-radius:999px!important;gap:calc(var(--pill)*.17)!important;
    padding:0 calc(var(--pill)*.42)!important;white-space:nowrap;
    font-size:calc(var(--pill)*.59)!important;line-height:1!important;font-weight:700;
    text-shadow:none;font-variant-numeric:tabular-nums;letter-spacing:0;
    b {font-size:1em!important;line-height:1!important;font-weight:800}
    svg,img {width:1em!important;height:1em!important;font-size:1em!important;margin:0!important}
  }
  :is(.lh-star-capsule,.dp-star-pill,.bmr-pill){font-size:calc(var(--pill)*.65)!important;min-width:calc(var(--pill)*3.25)}
  .lh-head .lh-badge{display:flex!important}
  .lh-head .lh-pills .lh-pill {
    --pill:24px;height:var(--pill);padding:0 .85em;gap:.48em;transform:none;border-radius:999px;
    font-size:calc(var(--pill)*.5);background:#10121e55;
    svg,em {font-size:1em;transform:none;line-height:1}
  }
  .analysis-panel {border-radius:18px}
  .analysis-panel .measure-top select,.analysis-panel .techniques button {
    --pill:26px;height:var(--pill);border-radius:999px;padding:0 1em;line-height:1;
    font-size:calc(var(--pill)*.425);transition:background .16s,border-color .16s,translate .18s var(--ease);
    b{margin-left:.25em}
  }
  .analysis-panel .techniques button:hover{translate:0 -1px}
  .analysis-tools .lh-chips .lh-chip,.right-pane .rh-filters .rf-group {
    --pill:27px;height:var(--pill);border-radius:999px;transform:none;overflow:hidden;
    font-size:calc(var(--pill)*.39);
    > b,> i,> svg {transform:none;font-size:1em;line-height:1}
    > b {border-radius:999px;height:100%;justify-content:center}
  }
  .right-pane .rh-search{border-radius:999px;transform:none;padding-left:20px;
    .rhs-line1,.rhs-line2,.rhs-go svg{transform:none}
    .rhs-go{border-radius:50%;width:43px;height:43px;top:4px;right:5px;transform:none}
  }
  .right-pane .rh-starline {transform:none;
    .star-slider,.converts-btn {border-radius:999px}
    .rhs-label,.converts-btn span,.star-slider .star-handle span{transform:none}
  }
  .beatmap-list .osu-panel {border-radius:12px 0 0 12px;overflow:hidden}
  .beatmap-list .osu-panel:is(.set-panel,.band-cover){border-radius:16px 0 0 16px}
  .beatmap-list .band-cover .bc-inner {border-radius:12px 0 0 12px}
  .beatmap-list .osu-panel :is(.dp-content,.bmr-body){border-radius:10px 0 0 10px}
  .beatmap-list .dp-line2,.beatmap-list .bmr-l2 {min-height:var(--small-pill)}
  .beatmap-list .diff-panel .dp-line1 {padding-bottom:1px}
  .osu-bottombar .ob-back {border-radius:999px;transform:none;span{transform:none}em{font-size:14px}}
  .osu-bottombar .ob-tile {border-radius:15px 15px 0 0}
  // Size the menu relative to its own available surface, including custom interface zoom.
  .play-overlay{container-type:size;background:radial-gradient(ellipse at 42% 48%,#31234166,#171123a8);backdrop-filter:blur(9px)}
  &[data-menu="true"]{--menu-x:calc(50% - 142px);--menu-shift:-142px;--menu-s:1.79}
  .play-overlay .play-band{
    --h:min(56px,12cqh,8.1cqw);
    position:absolute;left:calc(50% - 1px);top:50%;transform:translateY(-50%);
    height:auto;width:calc(var(--h)*5.2);display:flex;flex-direction:column;gap:calc(var(--h)*.16);
  }
  .play-overlay .play-band .play-item{
    --tint:#765b97;
    position:relative;isolation:isolate;display:flex;flex-direction:row;justify-content:flex-start;
    height:var(--h);width:100%;gap:.86em;transform:none;
    border-radius:999px;padding:0 1.3em 0 .48em;
    background:linear-gradient(104deg,color-mix(in srgb,var(--tint),white 14%),var(--tint));
    box-shadow:inset 0 1px 0 #ffffff40,0 5px 14px #0a061c38;
    font-size:calc(var(--h)*.34);line-height:1;font-weight:700;letter-spacing:.025em;
    transition:filter .18s,transform .32s var(--ease),box-shadow .18s;
    > *{transform:none;flex:none}
    img,svg{width:2em;height:2em;box-sizing:border-box;object-fit:contain;padding:.48em;background:#16132a35;border-radius:50%}
    &::after{content:"";margin-left:auto;width:.48em;height:.48em;border-top:2px solid;border-right:2px solid;transform:rotate(45deg);opacity:.7}
    &:nth-child(1){--tint:#505065;margin-left:2%}
    &:nth-child(2){--tint:#ae51a9;margin-left:19%}
    &:nth-child(3){--tint:#427f9c;margin-left:23%}
    &:nth-child(4){--tint:#407f78;margin-left:19%}
    &:nth-child(5){--tint:#94516d;margin-left:2%}
    &:is(:hover,:focus-visible){translate:none;transform:translateX(.6em);filter:brightness(1.18);box-shadow:inset 0 0 0 2px #ffffffaa,0 6px 22px #0a061c50}
    &:active{transform:translateX(.4em) scale(.97)}
  }
  @media(max-aspect-ratio:1/1){
    &[data-menu="true"]{--menu-x:50%;--menu-shift:0px;--menu-s:1.1}
    &[data-menu="true"] .osu-cookie{translate:0 calc(-21vh / var(--pulse-zoom,1))}
    .play-overlay .play-band{left:50%;top:65%;transform:translate(-50%,-50%);--h:min(52px,8.6cqh,13cqw)}
    .play-overlay .play-band .play-item:nth-child(n){margin-left:0}
  }
}

// Blur the oversized artwork, never the clipped edge of the window.
.ss.pulse {
  .bg-wrap {inset:-34px;transition:scale .68s var(--ease),filter .42s ease; background:#302956}
  .bg-layer {inset:-3px;opacity:1;transition:transform .85s var(--ease)}
  .bg-layer.on {z-index:1;animation:cover-in .4s ease-out}
  .prism-field {z-index:2}
  .bg-wrap::after {z-index:3}
  &[data-menu="true"] .bg-wrap {filter:blur(9px)}
  &[data-menu="true"] {--travel:555ms cubic-bezier(.25,.78,.22,1)}
  .play-overlay {
    backdrop-filter:none;opacity:0;visibility:hidden;pointer-events:none;
    transition:opacity .34s ease,visibility 0s .35s;
  }
  .play-overlay .play-band .play-item {
    --offset:0px; --delay:0ms;
    opacity:0;translate:-43px var(--offset);scale:.79;transform-origin:left center;
    transition:opacity .16s ease calc(100ms - var(--delay)),translate .24s ease-in calc(100ms - var(--delay)),
      scale .24s ease-in calc(100ms - var(--delay)),filter .16s,transform .22s var(--ease),box-shadow .18s;
    &:nth-child(1){--offset:48px;--delay:75ms}
    &:nth-child(2){--offset:22px;--delay:35ms}
    &:nth-child(4){--offset:-22px;--delay:50ms}
    &:nth-child(5){--offset:-48px;--delay:95ms}
    &:is(:hover,:focus-visible){translate:-43px var(--offset)}
  }
  &[data-menu="true"] .play-overlay {
    opacity:1;visibility:visible;pointer-events:auto;transition:opacity .36s ease,visibility 0s;
    .play-band .play-item {
      opacity:1;translate:0 0;scale:1;
      transition:opacity .18s ease calc(.30s + var(--delay)),translate .43s cubic-bezier(.14,.94,.24,1.12) calc(.30s + var(--delay)),
        scale .45s cubic-bezier(.23,.96,.24,1.09) calc(.30s + var(--delay)),filter .16s,transform .22s var(--ease),box-shadow .18s;
      &:disabled {opacity:.55}
    }
  }
  .beatmap-list .osu-panel {isolation:isolate;transform-origin:left center}
  .beatmap-list .osu-panel::after {border-radius:inherit}
  .beatmap-list .osu-panel.set-panel {border:0;box-shadow:none}
  .beatmap-list .set-panel:is(.selected,.expanded) {outline:1px solid #a9faff;outline-offset:-1px}
  .beatmap-list .set-panel :is(.sp-cover,.sp-shade) {inset:-2px}
  .beatmap-list .set-panel .sp-chevron {left:-8px;top:-2px;bottom:-2px}
  .beatmap-list .set-panel.expanded .sp-chevron {width:27px}
  .beatmap-list .set-panel .sp-chevron svg {transition:rotate .29s var(--ease)}
  .beatmap-list .set-panel.expanded .sp-chevron svg {rotate:90deg}
  .beatmap-list .bm-row,.beatmap-list .diff-panel {background:var(--edge);box-shadow:none}
  .beatmap-list .bm-row .bmr-band {background:transparent!important}
  .beatmap-list .diff-panel .dp-border {inset:-1px}
  .beatmap-list .osu-panel.selected :is(.bmr-body,.dp-content){box-shadow:none;animation:none}
  .beatmap-list .osu-panel :is(.bmr-body,.dp-content){transition:filter .18s}
  .osu-cookie {appearance:none;box-shadow:none;background:transparent}
  .mt-surface {box-shadow:0 0 4px #fffe,0 0 24px #9483ff5e}
  .mt-surface {background:linear-gradient(150deg,#ebe7ff,#9d92ff 72%,#5e56ca)}
  .mt-disc {
    isolation:isolate;inset:5px;
    background:radial-gradient(ellipse at 28% 8%,#9993ff 0%,var(--mt-primary) 34%,var(--mt-deep) 95%);
    box-shadow:inset 0 0 2px #fff7;
    b {font-style:normal;letter-spacing:-.045em;text-shadow:0 2px 6px #24205f66}
  }
  .empty-results .er-btn {background:var(--mt-action);border:1px solid #dfd9ff55;border-radius:12px;box-shadow:0 5px 18px #1c164855}
  .empty-results .er-btn:hover {filter:brightness(1.13)}
  @media(prefers-reduced-motion:reduce){
    .bg-layer.on{animation:none}
    .bg-wrap,.play-overlay,.play-overlay .play-band .play-item,.osu-cookie {transition:none!important}
  }
}
@keyframes cover-in{from{opacity:0}to{opacity:1}}


.ss.pulse .bg-wrap .bg-layer {filter:none;opacity:0;animation:none;transition:opacity .48s ease,transform .75s var(--ease);}
.ss.pulse .bg-wrap .bg-layer.on {opacity:1;z-index:1}
.ss.pulse .bg-wrap::after {background:radial-gradient(ellipse at 51% 45%,transparent 28%,#090d2644 100%)}
.ss.pulse .screen-shade {background:linear-gradient(110deg,#0b122452,transparent 56%,#090c242e)}
.ss.pulse .bg-wrap .bg-layer.on::after {content:"";position:absolute;inset:-5%;background:radial-gradient(ellipse at 48% 58%,#ffffff20,transparent 38%);animation:glass-breathe 17s ease-in-out infinite alternate}
.ss.pulse.still .bg-wrap .bg-layer.on::after {animation:none}
@keyframes glass-breathe {from{transform:translate3d(-7%,3%,0)}to{transform:translate3d(8%,-6%,0)}}
@media(prefers-reduced-motion:reduce){.ss.pulse .bg-wrap .bg-layer{transition:none!important}}

.ss.pulse:not([data-skin="pulse-violet"]) {
  --mt-primary:var(--sk-accent);
  --mt-deep:var(--sk-bg);
  --mt-action:linear-gradient(115deg,var(--sk-accent),var(--sk-accent-alt));
  background:var(--sk-bg);color:var(--sk-text);
  .bg-wrap { background:var(--sk-bg) }
  .bg-layer { opacity:.28 }
  .osu-bottombar,.lh-head,.search-box,.osu-topbar {background:var(--sk-surface);color:var(--sk-text)}
  .mt-surface {background:var(--sk-accent-alt)}
  .mt-disc {background:linear-gradient(140deg,var(--mt-primary),var(--mt-deep))}
}
</style>
