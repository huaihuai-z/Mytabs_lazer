import {normalizeKit,chapterList,drumFrame} from "./navigation";
import { isUtf8GP } from "../../backend/gpEncoding.mjs";
import {preview} from "./preview";
import "./style.css";
import "./mytabs.css";
import {mytabs} from "./mytabs";
let mytabsOpened=false;
import {bindShell, isolate, languagePicker, locale, msg, setLocale} from "./i18n";
import {preference} from "./locale";
import {initialMediaReady,installApp,installPanel} from "./install";
import {numberedStaves} from "./melody";
import {separateRestBars, setNotation} from "./notation";
import {topNote} from "../scripts/numbered.mjs";
declare const __engineUrl__: string;
import { createBacking } from "./backing";
import { createPaper } from "./paper";
import { autoOttava } from "./ottava";
import { soundFontLoader, type CheckedFont } from "./soundfont";
import { inflateGP } from "./gp-archive";
import {
  readPresets,
  needsNewPrograms,
  patchId,
  patchName,
  presetFor,
  programMidi,
  type Preset,
} from "./presets";
import {
  atVisit,
  visits,
  capoRange,
  noteFrame,
  syncReleases,
  restoreVolume,
  projectEvents,
} from "./performance";
import avatar from "./author.png";
import { version } from "../package.json";
import { inToy, initializeHost, visitAuthor } from "./host";
import { temporary } from "./storage";
import { storageView,capacity } from "./usage";
import {
  createIcons,
  AudioLines,
  FolderOpen,
  SlidersVertical,
  Settings,
  Copyright,
  SkipBack,
  SkipForward,
  Repeat,
  ListMusic,
  X,
  Sun,
  Moon,
  Play,
  Pause,
} from "lucide";
import { Stage } from "./instrument";
import {
  analyze,
  xmlMeta,
  pc,
  pitch,
  shift,
  tones,
  roman,
  current,
  lastAt,
  fingerings,
} from "./music";
import {
  songs,
  fonts,
  getState,
  save,
  read,
  putFile,
  customLibrary,
  erase,
  describe,
  warn,
} from "./library";
declare const __initialSong__: string;
const A = (window as any).alphaTab;
const $ = (id: string): any => document.getElementById(id);
const esc = (s: any) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const opt = (list, v) =>
  list
    .map((x, i) => {
      let [val, text] = Array.isArray(x) ? x : [x, x];
      return (
        '<option value="' +
        esc(val) +
        '" ' +
        (v == val ? "selected" : "") +
        ">" +
        esc(text) +
        "</option>"
      );
    })
    .join("");
const icon = (id, name) => {
  $(id).innerHTML = '<i data-lucide="' + name + '"></i>';
  createIcons({
    icons: {
      AudioLines,
      FolderOpen,
      SlidersVertical,
      Settings,
      Copyright,
      SkipBack,
      SkipForward,
      Repeat,
      ListMusic,
      X,
      Sun,
      Moon,
      Play,
      Pause,
    },
  });
};
const fmt = (n: number) =>
  [Math.floor(n / 60000), Math.floor(n / 1000) % 60]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
const stage = new Stage(),
  panel = $("panel"),
  body = panel.querySelector("article"),
  vp = $("viewport") as HTMLElement;
// SVG text can start native selections even inside a non-selectable wrapper.
// Keep pointer events intact for alphaTab's note hit testing and touch panning.
for (const event of ["selectstart", "dragstart", "copy"])
  vp.addEventListener(event, (e: Event) => e.preventDefault(), true);
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function pairedTheme():boolean|null {
  if(!mytabs)return null;
  try{
    const id=JSON.parse(localStorage.getItem("mytabs.skin.v1.score.active")||'"pulse-violet"');
    return id==="pulse-light"?false:id==="pulse-violet"?true:null;
  }catch{return true}
}
const g = getState("livegp", {
  language: "auto",
  night: pairedTheme() ?? systemDark.matches,
  followTheme: false,
  paper: "暖白",
  useImage: false,
  dayMask: 68,
  nightMask: 62,
  lineColor: "主题",
  lineWidth: 3,
  barOpacity: 6,
  tabFont: "din",
  tabSize: 0,
  numberedSize: 0,
  barNumberSize: 12,
  showDynamics: undefined as boolean | undefined,
  expandSlashes: false,
  expandSimiles: false,
  multiBarRest: true,
  techniques: true,
  octaveCount: 2,
  octaveLines: 3,
  linger: 90,
  waveSkin: "auto",
  layout: 1,
  view: 1,
  hideStage: false,
  zoom: 1,
  keys: false,
  full: innerWidth >= 950,
  follow: true,
  listen: false,
  rememberTrack: false,
  font: fonts[0]?.id,
  lyrics: false,
  lyricSize: 18,
  lyricRows: 2,
  liveStage: false,
  liveWave: false,
  liveLyrics: true,
  hints: false,
  tones: "关闭",
  chords: "自动",
  volume: 80,
});
delete g.keepAwake;
if(mytabs)document.body.classList.add("mytabs-shell");
const paired=pairedTheme();
if(paired!==null){g.night=paired;g.followTheme=false}
if (g.followTheme) g.night = systemDark.matches;
g.language = preference(g.language);
// A failed optional translation must not block the score or change the
// preference saved for the next launch.
await setLocale(g.language).catch(() => setLocale("zh-CN"));
// The first font preview stored 11 even when the size was never edited.
if (!g.barSizeDefault12 && g.barNumberSize === 11) g.barNumberSize = 12;
g.barSizeDefault12 = true;
let p: any = {},
  item,
  score,
  scoreShowsDynamics = true,
  model,
  tr,
  timeline = [],
  tick = 0,
  total = 0,
  bar = 0,
  playing = false,
  ready = false,
  waiting = 0,
  loading = "",
  session = 0,
  oldStamp = "",
  lastBar = -1,
  resume = false,
  reloading = false,
  seekAfter = null,
  seekDeadline = 0,
  customFonts = [],
  library = [],
  page = "",
  capture = "",
  repeatTimer: any,
  looping = false,
  repeatCount = 0;
let performanceMap = visits([], []);
let presets = new Map<number, Preset>();
const mix = (i) =>
  (p.mix[i] ??= {
    mute: false,
    solo: false,
    volume: 100,
    pan: model.tracks[i].balance,
    policy: "原谱",
    lock: null,
    replace: {},
  });
const tonal = () => (p.pitchMode === "变调夹" ? p.delta : 0);
const capo = () => tr.staff.capo + (tr.strings ? tonal() : 0);
const chordName = (name, shape = false) =>
  shift(
    name,
    tonal() - (shape ? capo() : 0),
    tr.staff.bars[bar]?.keySignature < 0,
  );
const asShape = () =>
  g.chords === "指法" ||
  (g.chords === "自动" &&
    tr.strings &&
    tr.staff.tuning.length >= 6 &&
    !/bass|贝斯/i.test(tr.t.name) &&
    !(tr.program >= 32 && tr.program <= 39));
import { showBackup } from "./backup";
let restoring = false;
function persist() {
  if (restoring) return;
  save("livegp", g);
  if (item && score) {
    p.tick = tick;
    save("session" + item.id, p);
  }
}
window.addEventListener("pagehide", persist);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncSystemTheme();
  persist();
  if (!document.hidden && score) {
    backing.follow(tick, playing && !looping && !reloading, p.speed);
    // Reposition visually, without seeking the player or restarting audio.
    if (!reloading && seekAfter == null) api.liveGPResumeCursor(tick, p.speed / 100);
    requestAnimationFrame(() => {
      if (document.hidden) return;
      fit();
      refresh(true);
    });
  }
});
setInterval(() => {
  if (playing) persist();
}, 3000);
const paperOptions = {
  暖白: "#fdfbf8",
  米黄: "#f8efd9",
  浅绿: "#e4f2e6",
  雾蓝: "#e7f1f8",
  淡紫: "#f1ecf8",
};
const paper = createPaper(g, persist);
const translateShell = bindShell();
translateShell();
function theme() {
  document.body.classList.toggle("night", g.night);
  applyPaper();
  icon("theme", g.night ? "moon" : "sun");
}
theme();
icon("play", "play");
const api = new A.AlphaTabApi($("score"), {
  core: {
    fontDirectory: "./engine/font/",
    scriptFile: new URL(__engineUrl__, location.href).href,
    useWorkers: false,
    enableLazyLoading: true,
  },
  display: {
    layoutMode: g.layout,
    padding: [18, 14, 18, 14],
    scale: g.zoom,
    barCountPerPartial: 4,
  },
  notation: { rhythmMode: 2 },
  player: {
    playerMode: 2,
    enableCursor: true,
    enableAnimatedBeatCursor: true,
    enableElementHighlighting: false,
    enableUserInteraction: true,
    enableSeekToClick: false,
    enablePlaybackRangeSelection: false,
    scrollElement: vp,
    scrollMode: 0,
  },
});
// Keep one tuplet's worth of clearance below TAB beams. The cursor alone
// consumes the system's trailing whitespace, leaving layout and hit tests intact.
function cursorHeight(master) {
  const { visualBounds: box, lineAlignedBounds: staff, realBounds: row } = master;
  if (!tr?.staff.showTablature) return box.h;
  const bottom = staff.y + staff.h + 44 * api.settings.display.scale;
  // On the first line part of the gap belongs to the following system.
  const next = api.boundsLookup.staffSystems[master.staffSystemBounds.index + 1];
  const limit = next?.visualBounds.y ?? row.y + row.h;
  return Math.max(box.h, Math.min(bottom, limit) - box.y);
}
// A condensed repeat has one symbol and no individual note positions.
// Give it the same full-width timeline as an unpitched rest measure.
function usesBarCursor(index: number) {
  if (!tr) return false;
  if (api.tickCache?.multiBarRestInfo?.has(index)) return true;
  const staves = tr.t.liveGPNumberedStaves ?? tr.t.staves;
  return staves.every(staff => {
    const b = staff.bars[index];
    return b && (b.simileMark || b.voices.every(voice =>
      voice.beats.every(beat => beat.isRest || beat.isEmpty)));
  });
}
// alphaTab only assigns bounds to the first bar of a multi-bar rest.
// Index each run once per layout so a playback frame does not scan the score.
let restGroups: Map<number, number[]> | null;
const restSpans = new Map<number, {first: number; last: number}>();
function restSpan(index: number) {
  const groups = api.tickCache?.multiBarRestInfo;
  if (groups !== restGroups) {
    restGroups = groups;
    restSpans.clear();
    for (const [first, tail] of groups ?? []) {
      const span = {first, last: tail.at(-1)};
      for (let n = first; n <= span.last; n++) restSpans.set(n, span);
    }
  }
  return restSpans.get(index);
}
api.customCursorHandler = new class extends A.ToNextBeatAnimatingCursorHandler {
  liveGPIsRest = usesBarCursor;
  placeBarCursor(cursor, beat) {
    const master = beat.barBounds.masterBarBounds;
    const { x, y, w } = master.visualBounds;
    cursor.setBounds(x, y, w, cursorHeight(master));
  }
  placeBeatCursor(cursor, beat, x) {
    const master = beat.barBounds.masterBarBounds;
    cursor.transitionToX(0, x);
    cursor.setBounds(x, master.visualBounds.y, 1, cursorHeight(master));
  }
}();
const backing = createBacking(toggle, jump, mixAudio, persist, g);
// Some embedded views can lay out scores but expose no Web Audio player.
// Keep navigation usable without waiting for a worker event that cannot fire.
function readOnlyControls() {
  const message = msg("当前浏览器不支持音频播放，仍可读谱和跳转。");
  document.body.classList.add("readOnlyScore");
  for (const control of document.querySelectorAll<HTMLButtonElement>(
    '#play, #liveEnter, #audioBtn, #practice, #bpm, #startLoop, [data-action^="repeat:"]',
  )) {
    control.disabled = true;
    control.title = message;
  }
  return message;
}
for (let i = 0; i < 11; i++) api.settings.notation.elements.set(i, false);
api.settings.notation.elements.set(16, true);
api.settings.notation.elements.set(A.NotationElement.EffectTempo, false);
for (const [element, size] of [
  [A.NotationElement.EffectChordNames, 16],
  [A.NotationElement.EffectMarker, 20],
]) {
  api.settings.display.resources.elementFonts.set(
    element,
    new A.model.Font('"Segoe UI", "Microsoft YaHei", sans-serif', size,
      A.model.FontStyle.Plain, A.model.FontWeight.Bold),
  );
}
api.settings.display.resources.elementFonts.set(
  A.NotationElement.EffectLyrics,
  new A.model.Font(
    '"LiveGP Han", "Yu Gothic UI", "Hiragino Sans", "Microsoft YaHei", "Noto Sans CJK JP", sans-serif',
    17,
    A.model.FontStyle.Plain,
  ),
);
function fail(e) {
  console.error(e);
  warn(msg("加载失败 · {0}", e.message || e));
}
api.error.on(fail);
function checkReady() {
  ready = api.isReadyForPlayback && !!score && !loading && !reloading && !waiting;
  $("play").disabled = !ready;
  if (loading && api.player) $("play").title = msg("正在读取 {0}", loading);
  if (ready) {
    $("play").title = msg("播放 / 暂停");
    if (resume && seekAfter == null) {
      resume = false;
      api.countInVolume = 0;
      api.play();
    }
  }
}
api.playerReady.on(checkReady);
const switchBank = soundFontLoader(api);
let bankRequest = 0, fontSelection = 0;
async function loadFont(f, checked?: CheckedFont, retry = false) {
  if (!api.player) {
    warn(readOnlyControls());
    return;
  }
  if (!f) return;
  resume ||= playing;
  api.pause();
  const request = waiting = ++bankRequest;
  g.font = f.id;
  save("livegp", g);
  checkReady();
  $("play").title = msg("正在加载音色库");
  try {
    const next = await switchBank(f, checked, retry);
    if (waiting !== request || !next) return;
    presets = next;
  } catch {
    if (waiting !== request) return;
    if (fonts[0] && f.id !== fonts[0].id) {
      warn(msg("该音色库无法加载，已切回默认音色库"));
      return loadFont(fonts[0]);
    }
    waiting = 0;
    resume = false;
    $("play").title = msg("音色库加载失败，仍可读谱，请在设置中重试");
    warn($("play").title);
    return;
  }
  waiting = 0;
  if (score && !loading && timeline.length) {
    if (needsNewPrograms(model.tracks, mix, presets)) {
      prepareMidi(false);
      api.loadMidiForScore();
    } else if (!reloading) {
      // Two banks may store the same program at different internal indices.
      // Replay the channel changes to the current position without relayout.
      if (tick > 0) {
        api.playbackRange = null;
        api.tickPosition = 0;
        setRange();
        seek(tick);
      }
      mixAudio();
      refresh(true);
    }
  }
  checkReady();
}
const metadata = new WeakMap<object,ReturnType<typeof xmlMeta>>();
async function parse(bytes, current: () => boolean) {
  const settings = new A.Settings();
  if (isUtf8GP(bytes)) settings.importer.gp3To5encoding = "utf-8";
  if(mytabs) settings.importer.maxDecodingBufferSize = 256*1024*1024;
  settings.importer.liveGPMetadata = (s, xml) => metadata.set(s,xmlMeta(xml));
  settings.importer.liveGPChunks = await inflateGP(bytes, settings.importer.maxDecodingBufferSize, current);
  if (!current()) return;
  try {
    return A.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  } finally {
    settings.importer.liveGPChunks = undefined;
  }
}
let scoreChoice = 0;
async function openSong(entry, prepared?, importedBytes?: Uint8Array) {
  scoreChoice++;
  persist();
  halt();
  panel.close();
  const token = ++session;
  loading = entry.name;
  checkReady();
  $("empty").hidden = false;
  $("empty").textContent = msg("正在读取 {0}", entry.name);
  try {
    let next=prepared,raw,m;
    const inspect=(candidate)=>{
      if(!candidate?.tracks?.length||!candidate?.masterBars?.length)throw Error("No playable tracks or bars");
      for(const track of candidate.tracks)normalizeKit(track);
      raw=metadata.get(candidate)??[];
      m=analyze(candidate,raw);
      if(!m.tracks.length)throw Error("No playable tracks");
    };
    if(!next){
      try{
        const bytes=importedBytes ?? await read(entry);
        if(token!==session)return;
        next=await parse(bytes,()=>token===session);
        if(token!==session)return;
        inspect(next);
      }catch(error){
        if(token!==session)return;
        if(!mytabs||entry.id!==mytabs.entry.id)throw error;
        console.warn("LiveGP source reader failed; trying MyTabs compatibility model",error);
        const response=await fetch(mytabs.modelURL,{credentials:"include",cache:"no-store"});
        if(!response.ok)throw Error("Guitar Pro compatibility decoder: "+response.status,{cause:error});
        const compatible=await response.json();
        if(token!==session)return;
        if(!compatible.ok||typeof compatible.score!=="string")throw Error("Guitar Pro compatibility decoder returned no score",{cause:error});
        next=A.model.JsonConverter.jsonToScore(compatible.score,new A.Settings());
        if(compatible.xml)metadata.set(next,xmlMeta(compatible.xml));
        inspect(next);
      }
    }else inspect(next);
    if(token!==session)return;
    // Let the loading indicator paint and honor another song choice between
    // the GP parser and the more expensive layout / MIDI generation.
    if (!prepared) {
      await ((globalThis as any).scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0)));
      if (token !== session) return;
    }
    const def = 0;
    const switching = item && entry.id !== item.id;
    capture = "";
    // reloadLibrary creates fresh metadata objects after imports.
    entry = library.find(x => x.id === entry.id) ?? entry;
    item = entry;
    score = next;
    scoreShowsDynamics = !score.stylesheet.hideDynamics;
    // A horizontal score has just one system, even across hundreds of bars.
    score.stylesheet.barNumberDisplay = A.model.BarNumberDisplay.AllBars;
    model = m;
    p = getState("session" + entry.id, {
      track: def,
      voice: -1,
      lyricTrack: -1,
      mode: "全曲",
      tick: 0,
      mix: {},
      speed: 100,
      a: 0,
      b: 0,
      loop: false,
      gap: 0,
      ramp: false,
      step: 5,
      target: 100,
      metro: 0,
      count: 0,
      each: false,
      pitchMode: "仅音频",
      delta: 0,
    });
    if (!p.trackChosen || (switching && !g.rememberTrack)) {
      p.track = 0;
      p.voice = -1;
      p.mode = "全曲";
    }
    if(mytabs && entry.id===mytabs.entry.id && !mytabsOpened){
      mytabsOpened=true;
      if(Number.isInteger(mytabs.track)&&model.tracks[mytabs.track]){p.track=mytabs.track;p.trackChosen=true;p.voice=-1}
      if(Number.isFinite(mytabs.tick))p.tick=mytabs.tick;
    }
    for (const [i, channel] of Object.entries<any>(p.mix)) {
      if (!model.tracks[i]) continue;
      channel.volume = restoreVolume(model.tracks[i], channel);
    }
    const range = capoRange(model.tracks);
    if (
      p.pitchMode === "变调夹" &&
      (p.delta < range.low || p.delta > range.high)
    )
      p.delta = 0;
    tick = p.tick;
    bar = 0;
    total = 0;
    timeline = [];
    lastBar = -1;
    oldStamp = "";
    repeatCount = 0;
    if (!model.tracks[p.track]) {
      p.track = def;
      p.voice = -1;
    }
    // A built-in score can be revised without changing its file name.
    // Do not filter every beat out when a previously selected voice vanished.
    if (!model.tracks[p.track].voices.includes(p.voice)) p.voice = -1;
    if (!model.tracks[p.lyricTrack]?.lyricEvents.length) p.lyricTrack = -1;
    $("song").textContent = score.title || entry.name;
    $("mobileSong").textContent = $("song").textContent;
    $("song").title = entry.name;
    trackOptions();
    $("mode").value = p.mode;
    const embeddedBytes=score.backingTrack?.rawAudioFile;
    backing.open(entry.id, p, {
      ...(raw as any).backing,
      data: embeddedBytes ? new Blob([embeddedBytes]) : null,
    });
    // Backing playback is handled by our media element. Avoid keeping a
    // second copy of the entire recording in the engine's score model.
    if (embeddedBytes) score.backingTrack.rawAudioFile=null;
    // Imported files are keyed by content. Only built-ins may change in place.
    if (entry.url || !entry.content) Object.assign(entry, describe(score));
    entry.recent = Date.now();
    save("info" + entry.id, { ...entry, bytes: undefined });
    g.last = entry.id;
    loading = "";
    selectTrack(p.track, true);
    persist();
  } catch (e) {
    if (token !== session) return;
    loading = "";
    checkReady();
    $("empty").hidden = !!score;
    $("empty").textContent = msg("无法打开乐谱，请从曲库重新选择");
    fail(e);
  }
}
function trackOptions() {
  $("track").innerHTML = opt(
    model.tracks.map((x, i) => [i, x.t.name || msg("音轨 {0}", i + 1)]),
    p.track,
  );
}
let lastDrumTick: number | undefined;
function selectTrack(i, first = false) {
  lastDrumTick=undefined;
  const hadVoiceFilter = g.listen && p.voice >= 0;
  if (!first) {
    p.trackChosen = true;
    p.voice = -1;
    p.mode = "全曲";
    $("mode").value = p.mode;
  }
  p.track = i;
  tr = model.tracks[i];
  $("track").value = i;
  notationOptions();
  stage
    .setup(tr,stageHidden())
    .then(() => refresh(true))
    .catch(() => warn(msg("此设备无法启用三维鼓组")));
  render(first || hadVoiceFilter);
  mixAudio();
  persist();
}
function notationOptions() {
  $("view").hidden = tr.drum;
  $("view").innerHTML = opt(
    [
      ...(tr.strings ? [[1, msg("五线谱 + TAB")]] : []),
      [2, msg("仅五线谱")],
      ...(tr.strings ? [[3, msg("仅 TAB")]] : []),
      [5, msg("简谱")],
    ],
    tr.strings || numbered() ? g.view : 2,
  );
  $("voice").hidden = tr.voices.length < 2;
  $("voice").innerHTML = opt(
    [[-1, msg("全部声部")], ...tr.voices.map((v) => [v, msg("声部 {0}", v + 1)])],
    p.voice,
  );
  $("view").title = msg(numbered() ? "简谱 · 每个声部独立显示每拍最高音" : "谱表");
}
function numbered() { return g.view === 5 && tr && !tr.drum; }
let melodyNotes = new Set();
function applyVoices(audio) {
  if (!audio) melodyNotes = new Set();
  const shift = tonal();
  const layout = [shift,g.expandSlashes,g.expandSimiles].join("|");
  for (const track of model.tracks) {
    track.t.playbackInfo.balance = mix(track.t.index).pan;
    // A previously selected track may need its full voices restored once.
    // Always restore all tracks for MIDI generation and after it finishes.
    if (!audio && track !== tr && track.idleLayout === layout) continue;
    track.idleLayout = audio || track === tr ? undefined : layout;
    const selectedVoice = p.voice;
    const selected = track === tr && selectedVoice >= 0 && !audio;
    track.t.liveGPNumberedStaves = undefined;
    setNotation(track,g,audio,A.model,selected ? selectedVoice : -1);
    for (const row of track.bars) {
      const { bar: b, st } = row;
      const voices = b.voices;
      b.liveGPReflowStems = shift !== 0 || (selected && row.displayFilled.length > 1);
      // alphaTab indexes the voice array by both voice.index and bar.filledVoices.
      b.filledVoices.clear();
      for (const ix of selected ? [0] : row.displayFilled) b.filledVoices.add(ix);
      voices.forEach((voice, index) => (voice.index = index));
      if (selected) {
        // GP fills unused voice slots with a single invisible quarter beat.
        // Treat that slot as a full measure only in the isolated display.
        // A retained % already represents the entire measure. Its original
        // first beat is invisible and is also alphaTab's playback anchor.
        const source = voices[selectedVoice];
        const voice = b.simileMark ? voices[0] :
          !source?.beats.length || source.isEmpty ? (row.restVoice ??= silent(null, b)) : source;
        b.voices = [voice];
        voice.index = 0;
        // Layout and the cursor's multi-rest map both read these bar fields.
        // setNotation restores the original values for MIDI and all voices.
        b._isEmpty = voice.isEmpty;
        b._isRestOnly = voice.isRestOnly;
        b.shortestDuration = voice.shortestDuration;
      }
      if (!track.drum) {
        st.displayTranspositionPitch = row.display - shift;
        st.liveGPCapo = st.capo + (track.strings ? shift : 0);
        // GB/T 46845-2025 §6.2.8. Apply the written octave to numbered notation only.
        const gm = track.program;
        const writtenOctave = (gm >= 24 && gm <= 39) || gm === 43 ? 12 :
          gm === 8 || gm === 72 ? -12 : 0;
        st.liveGPShift = shift + writtenOctave;
        b.keySignature = shift ? pc(row.key + shift * 7 + 5) - 5 : row.key;
      }
    }
    if (!audio && track === tr)
      track.t.liveGPSeparateRests = separateRestBars(track, selectedVoice);
    if (!audio && track === tr && numbered()) {
      const indices = selected ? [0] : track.voices.length ? track.voices : [0];
      const lines = numberedStaves(track,indices,silent);
      track.t.liveGPNumberedStaves = lines;
      for (const line of lines) for (const bar of line.bars) {
        for (const beat of bar.voices[0].beats) {
          const note = topNote(beat);
          if (note) melodyNotes.add(note.liveGPSource.liveGPOriginal ?? note.liveGPSource);
        }
      }
    }
  }
}
function silent(v, b) {
  const voice = new A.model.Voice();
  voice.bar = b;
  voice.index = 0;
  const beat = new A.model.Beat();
  beat.duration = 1;
  beat.playbackDuration = b.masterBar.calculateDuration();
  beat.displayDuration = beat.playbackDuration;
  voice.addBeat(beat);
  voice.shortestDuration = beat.duration;
  voice._beatLookup = new Map([[0, beat]]);
  return voice;
}
const tabFaces = [
  ["din", "Bahnschrift SemiBold", "LiveGP DIN"],
  ["barlow", "Barlow Semi Condensed", "LiveGP Barlow"],
  ["inter", "Inter", "LiveGP Inter"],
  ["mono", "Roboto Mono", "LiveGP Mono"],
  ["nunito", "Nunito", "LiveGP Nunito"],
  ["classic", "Arial Bold（原版）", "Arial"],
];
const tabSizes = [12,13,14,15,16,17,18,19,20];
const numberedSizes = [...tabSizes,22,24];
const barNumberSizes = [10,11,12,13,14,15,16];
function tabStyle() {
  const [id,,family] = tabFaces.find(([id]) => id === g.tabFont) ?? tabFaces[0];
  const size = tabSizes.includes(g.tabSize) ? g.tabSize :
    matchMedia("(max-height:540px) and (orientation:landscape)").matches ? 17 : 15;
  return {family, size, bold:id === "classic", css:(id === "classic" ? "bold " : "") + size + 'px "' + family + '", sans-serif'};
}
function prepareTabFont() {
  const {css} = tabStyle();
  const sample = document.getElementById("tabSample");
  if (sample) sample.style.font = css;
  const hint = document.getElementById("tabFallback");
  if (hint) hint.hidden = g.tabFont !== "din";
  return document.fonts.load(css,"0123456789").catch(() => []);
}
function prepareMidi(first: boolean) {
  // Ignore stale positions until the worker accepts the new file.
  resume = !first && (resume || playing);
  reloading = true;
  checkReady();
  seekAfter = tick;
  api.stop();
  api.playbackRange = null;
}
function render(reload = false) {
  if (!score) return;
  const first = api.score !== score;
  if (reload) prepareMidi(first);
  api.settings.display.layoutMode = g.layout;
  score.stylesheet.hideDynamics = !(g.showDynamics ?? scoreShowsDynamics);
  // Use the user's preference even if the GP enables rests on only some tracks.
  score.stylesheet.perTrackMultiBarRest = g.multiBarRest ? new Set([tr.t.index]) : null;
  score.stylesheet.liveGPHideTempo =
    api.settings.notation.elements.get(A.NotationElement.EffectTempo) === false;
  vp.classList.toggle("page-layout", !g.layout);
  api.settings.display.scale = g.zoom;
  const compact = matchMedia(
    "(max-height:540px) and (orientation:landscape)",
  ).matches;
  const host = compact ? $("toolbar") : $("instrument").parentElement;
  if ($("instrumentTools").parentElement !== host)
    host.insertBefore($("instrumentTools"), compact ? null : $("instrument"));
  const display = api.settings.display;
  display.padding = compact ? [12, 3, 12, 3] : [18, 14, 18, 14];
  // Match the page gutter inside the score so cursor and hit bounds include it.
  if (g.layout) {
    const gutter = Math.round(Math.min(40, Math.max(8, innerWidth * .025)));
    display.padding[0] += gutter;
    display.padding[2] += gutter;
  }
  const digits = tabStyle();
  display.resources.tablatureFont = new A.model.Font(
    '"' + digits.family + '", sans-serif', digits.size, A.model.FontStyle.Plain,
    digits.bold ? A.model.FontWeight.Bold : A.model.FontWeight.Plain,
  );
  display.resources.graceFont = new A.model.Font(
    '"' + digits.family + '", sans-serif', Math.round(digits.size * .75),
    A.model.FontStyle.Plain, display.resources.tablatureFont.weight,
  );
  const numberedSize = numberedSizes.includes(g.numberedSize) ? g.numberedSize : (compact ? 18 : 16);
  for (const key of ["numberedNotationFont","numberedNotationGraceFont"]) {
    display.resources[key] = new A.model.Font(
      '"' + digits.family + '", sans-serif', key === "numberedNotationFont" ? numberedSize : Math.round(numberedSize * .875),
      A.model.FontStyle.Plain, display.resources.tablatureFont.weight,
    );
  }
  display.resources.elementFonts.set(A.NotationElement.BarNumber, new A.model.Font(
    '"' + digits.family + '", sans-serif',
    barNumberSizes.includes(g.barNumberSize) ? g.barNumberSize : 12,
    A.model.FontStyle.Plain, display.resources.tablatureFont.weight,
  ));
  display.stretchForce = compact ? 1.32 : 1;
  display.effectBandPaddingBottom = compact || matchMedia("(max-width: 600px), (pointer: coarse)").matches ? 8 : 5;
  const simple = numbered();
  $("voice").hidden = tr.voices.length < 2;
  $("view").title = msg(simple ? "简谱 · 每个声部独立显示每拍最高音" : "谱表");
  for (const st of tr.t.staves) {
    st.showNumbered = simple && st === tr.staff;
    st.showSlash = false;
    st.showStandardNotation = !simple && (!tr.strings || g.view !== 3);
    st.showTablature = !simple && tr.strings && g.view !== 2;
  }
  api.settings.display.staveProfile = simple ? 0 : tr.strings ? g.view : 2;
  // The last system (also the single horizontal system) has no next-row gap.
  display.lastSystemPaddingBottom = tr.staff.showTablature ? 20 : 5;
  $("layout").textContent = msg(g.layout ? "横向" : "纵向");
  api.updateSettings();
  applyVoices(false);
  if (!tr.drum) for (const staff of tr.t.staves)
    autoOttava(staff, staff.showStandardNotation ? g.octaveCount : 0, g.octaveLines, tr.strings);
  lastBar = -1;
  oldStamp = "";
  api.renderTracks([tr.t]);
  if (reload && !first) api.loadMidiForScore();
}
api.liveGPBegin = (generator) => {
  applyVoices(true);
  for (const track of model.tracks) track.notes = [];
  generator.liveGPNote = (note, at, duration, written) => {
    const voice = note.beat.voice,
      track = model.tracks[voice.bar.staff.track.index];
    // A muted string in a pitched chord stays under the finger for the
    // whole stroke. Keep standalone and all-dead hits percussive.
    const mutedInChord = note.isDead && note.beat.notes.some(n => !n.isDead && !n.isStaccato);
    const hold = track.strings && !note.isStaccato && (note.isPalmMute || mutedInChord);
    track.notes.push({
      note,
      voice: voice.index,
      at,
      end: at + Math.max(1, duration, hold ? written : 0),
    });
    return track !== tr || !g.listen || p.voice < 0 || voice.index === p.voice;
  };
  return () => applyVoices(false);
};
api.postRenderFinished.on(() => {
  if (!score || loading) return;
  $("empty").hidden = true;
  lastBar = -1;
  requestAnimationFrame(() => refresh(true));
});
api.midiLoad.on((file) => {
  timeline = api.tickCache.masterBars;
  performanceMap = visits(timeline, chapterList(model,p.chapters,score.masterBars.length));
  backing.update(timeline);
  model.playChords = projectEvents(model.chords, timeline, true);
  rebuildLyrics();
  for (const track of model.tracks)
    track.playHints = projectEvents(track.hints, timeline);
  programMidi(A, file, model.tracks, timeline, mix, presets);
  syncReleases(A, file, model.tracks, timeline);
  if (!api.player && timeline.length) finishMidi(timeline.at(-1).end);
});
api.midiLoaded.on((e) => finishMidi(e.endTick));
function finishMidi(endTick: number) {
  if (!score) return;
  reloading = false;
  timeline = api.tickCache.masterBars;
  total = endTick;
  // Keep a valid, unfinished A mark but never start playback outside the
  // current timeline after restoring a session from a longer revision.
  if (!Number.isFinite(p.a) || !Number.isFinite(p.b) || p.a < 0 ||
      p.a >= total || p.b < 0 || p.b > total) {
    p.a = p.b = 0;
  }
  if (p.loop && p.b <= p.a) p.loop = false;
  setRange();
  mixAudio();
  tempo();
  // The worker emits a zero position after a MIDI load.
  // Hold the restored position until the sequencer acknowledges the seek.
  tick = Math.max(0, Math.min(seekAfter ?? tick, total)) || 0;
  drawSections();
  if (!api.player) {
    readOnlyControls();
    seek(tick);
    return;
  }
  seekAfter = tick;
  seekDeadline = 0;
  api.tickPosition = tick;
  refresh(true);
  checkReady();
}
const masterBoost = 1.2;
function setMasterVolume() {
  api.masterVolume = g.volume / 100 * masterBoost;
  return backing.mix(api.masterVolume);
}
function mixAudio() {
  if (!score) return;
  const solos = model.tracks.some((t) => mix(t.t.index).solo);
  const soloAudio = setMasterVolume();
  for (const track of model.tracks) {
    const m = mix(track.t.index),
      active = tr === track;
    const mute =
      p.mode === "独奏"
        ? !active
        : p.mode === "伴奏"
          ? active || m.mute
          : m.mute || (solos && !m.solo);
    api.changeTrackSolo([track.t], false);
    api.changeTrackMute([track.t], soloAudio || mute);
    api.changeTrackVolume([track.t], m.volume / 100);
    // The score's own transposition is already applied by the MIDI generator.
    api.changeTrackTranspositionPitch([track.t], track.drum ? 0 : p.delta);
  }
}
function tempo() {
  api.playbackSpeed = p.speed / 100;
  // The click already passes through the master gain.
  api.metronomeVolume = p.metro / 100 * (1.5 / masterBoost);
  if (p.metro > 0) p.metroLevel = p.metro;
  $("practice").classList.toggle("clicking",p.metro>0);
  updatePracticeTitle();
  api.countInVolume = p.count;
}
function updatePracticeTitle() {
  $("practice").title = p.metro ? msg("循环与练习 · 节拍器 {0}%",p.metro) : msg("循环与练习");
}
function occurrence(t) {
  let a = 0,
    b = timeline.length;
  while (a < b) {
    let mid = (a + b) >> 1;
    if (timeline[mid].start <= t) a = mid + 1;
    else b = mid;
  }
  return timeline[Math.max(0, a - 1)];
}
function measure(i) {
  return atVisit(performanceMap.byBar, i, occurrence(tick));
}
function setRange() {
  const valid = p.loop && p.b > p.a && p.b <= total;
  api.isLooping = valid && !p.gap && !p.ramp && !(p.count && p.each);
  api.playbackRange = valid
    ? Object.assign(new A.synth.PlaybackRange(), {
        startTick: p.a,
        endTick: p.b,
      })
    : null;
  $("practice").classList.toggle("selected", valid);
  updateRound();
}
function updateRound() {
  const round = p.loop ? msg("第 {0} 轮",repeatCount + 1) : msg("练习");
  if ($("practice").querySelector("span").textContent !== round)
    $("practice").querySelector("span").textContent = round;
  const roundId = p.loop ? String(repeatCount + 1) : "";
  if ($("practice").dataset.round !== roundId) $("practice").dataset.round = roundId;
}
function halt() {
  backing.stop();
  $("countdown").hidden = true;
  clearTimeout(repeatTimer);
  looping = false;
  resume = false;
  api.pause();
  playIcon();
}
import { concertMode } from "./concert";
const concert = concertMode(repaintStage, toggle, ()=>playing || looping);
function playIcon() {
  concert.update();
  icon("play", playing || looping ? "pause" : "play");
}
function begin(count = true) {
  if (!score || !ready) return;
  backing.unlock();
  if (p.loop && (tick < p.a || tick >= p.b)) seek(p.a);
  api.countInVolume = count ? p.count : 0;
  api.play();
}
function toggle() {
  if (playing || looping) halt();
  else {
    repeatCount = 0;
    begin();
  }
}
api.playerStateChanged.on((e) => {
  playing = e.state === 1;
  lastDrumTick=undefined;
  if(tr?.drum){oldStamp="";refresh(true);}
  if (!playing) {
    backing.stop();
    $("countdown").hidden = true;
  }
  playIcon();
  if (!playing) persist();
});
api.playerFinished.on(() => {
  backing.stop();
  if (p.loop && api.isLooping) {
    repeatCount++;
    return;
  }
  if (!p.loop || api.isLooping || looping) return;
  looping = true;
  repeatCount++;
  playIcon();
  repeatTimer = setTimeout(
    () => {
      if (p.ramp && p.speed < p.target)
        p.speed = Math.min(p.target, p.speed + p.step);
      tempo();
      seek(p.a);
      looping = false;
      begin(p.each);
    },
    p.gap * 1000 + 40,
  );
});
function seek(n) {
  lastDrumTick=undefined;
  tick = Math.max(0, Math.min(total, n));
  // The audio worker acknowledges seeks asynchronously. Do not let an older
  // acknowledgement move the next keyboard jump back to the previous bar.
  if (api.player) {
    seekAfter=tick;
    seekDeadline=performance.now()+600;
    api.tickPosition = tick;
  } else {
    seekAfter = null;
    api.liveGPResumeCursor(tick, 1);
    updateTransport(backing.timeAt(tick), backing.timeAt(total));
  }
  backing.seek(tick, playing && !looping, p.speed);
  lastBar = -1;
  refresh(true);
}
function jump(n) {
  if (!score) return;
  if (looping) halt();
  if (p.loop && (n < p.a || n >= p.b)) {
    p.loop = false;
    setRange();
  }
  seek(n);
  if (!playing) persist();
}
api.beatMouseUp.on((b) => {
  if (!b || !score || concert.locked) return;
  const mb = measure(b.voice.bar.index);
  if (!mb) return;
  selectPosition(mb.start + b.playbackStart, b.playbackDuration);
});
// A multi-bar rest has no individual beat hit boxes. Match each horizontal
// slice to its original bar, using the same scale as the playback cursor.
function restAt(event: MouseEvent) {
  const groups = api.tickCache?.multiBarRestInfo;
  if (!groups?.size || !timeline.length || concert.locked || event.button !== 0) return;
  const origin = $("score").getBoundingClientRect();
  const x = event.clientX - origin.left, y = event.clientY - origin.top;
  for (const [first, tail] of groups) {
    const box = api.boundsLookup?.findMasterBarByIndex(first)?.realBounds;
    if (box && x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h)
      return first + Math.floor((x - box.x) / box.w * (tail.length + 1));
  }
}
let pressedRest: number | undefined;
$("score").addEventListener("pointerdown", (e: PointerEvent) => { pressedRest = restAt(e); });
$("score").addEventListener("click", (e: MouseEvent) => {
  const index = pressedRest;
  pressedRest = undefined;
  if (index == null || index !== restAt(e)) return;
  const mb = measure(index);
  if (mb) selectPosition(mb.start, mb.end - mb.start);
});
function selectPosition(n: number, duration: number) {
  if (capture) {
    if (looping) halt();
    p[capture] = capture === "a" ? n : n + duration;
    capture = "";
    p.loop = false;
    setRange();
    persist();
    openPanel("practice");
    return;
  }
  jump(n);
}
window.addEventListener("livegp-count", (event: CustomEvent) => {
  if (!playing || !timeline.length) return;
  const e = event.detail,
    beat = 3840 / occurrence(tick).masterBar.timeSignatureDenominator;
  $("countdown").hidden = false;
  $("countdown").textContent =
    msg("预备 {0}",Math.max(1, Math.ceil((e.endTick - e.currentTick) / beat)));
});
api.playerPositionChanged.on((e) => {
  if (!score || !timeline.length || reloading) return;
  if (seekAfter != null && Math.abs(e.currentTick - seekAfter) > 3 &&
      (!seekDeadline || performance.now()<seekDeadline)) return;
  const acknowledged=seekAfter!=null && Math.abs(e.currentTick-seekAfter)<=3 ? seekAfter : e.currentTick;
  seekAfter = null;
  seekDeadline=0;
  if (resume) checkReady();
  const atLoopEnd=p.loop && p.b>p.a && acknowledged>=p.b;
  tick = atLoopEnd ? p.b-1 : acknowledged;
  if (!$("countdown").hidden) $("countdown").hidden = true;
  backing.follow(tick, playing && !looping && !atLoopEnd, p.speed);
  updateRound();
  // During AB playback alphaTab can report the range end instead of song length.
  if (!p.loop) total = e.endTick;
  updateTransport(e.currentTime, e.endTime);
  refresh(false, e.modifiedTempo);
});
function updateTransport(position: number, end: number) {
  updateText("time", fmt(position) + " / " + fmt(end));
  $("seek").value = Math.round((1000 * tick) / (total || 1));
  $("seek").style.setProperty("--progress", (tick / (total || 1)) * 100 + "%");
}
function updateText(id: string, value: string) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
// Keep buttons mounted across note changes, including while a pointer is down.
const markup = new Map<string,string>();
function updateMarkup(id:string, value:string) {
  if (markup.get(id) === value) return;
  $(id).innerHTML = value;
  markup.set(id,value);
}
function rebuildLyrics(){
  const sources=model.tracks.filter(t=>t.lyricEvents.length);
  const source=sources.find(t=>t.t.index===p.lyricTrack) ??
    sources.find(t=>/vocal|人声|歌唱/i.test(t.t.name)) ?? sources[0];
  const events=model.playLyrics=projectEvents(source?.lyricEvents??[],timeline);
  let line, previous;
  for(const e of events){
    const mb=timeline[e.order];
    const slot=e.lines[mb.visit-1] ? mb.visit-1 : e.lines.findIndex(Boolean);
    e.text=(e.lines[slot] || "").trim();
    e.phrase=e.phrases?.[slot];
    const prior=previous && timeline[previous.order];
    if(!line || prior.boundary!==mb.boundary || e.phrase!==previous.phrase ||
        (!e.phrase && (line.length>=12 || e.at-previous.at>1920 ||
          prior.run!==mb.run || /[。！？!?]$/.test(previous.text)))){
      line=[];
    }
    e.line=line;
    line.push(e);
    previous=e;
  }
}
function lyricDisplay(mb){
  const lyrics=model.playLyrics, i=lastAt(lyrics,tick), event=lyrics[i], box=$("lyric");
  const reserve=concert.active && g.liveLyrics && lyrics.length>0;
  const silent=!event ||
    mb.order-event.order>1 || timeline[event.order].boundary!==mb.boundary;
  box.hidden=concert.active ? !reserve : !g.lyrics || silent;
  box.classList.toggle("lyricPause",reserve && silent);
  box.classList.toggle("twoRows",g.lyricRows===2);
  if(box.hidden)return;
  const size=[14,16,18,20,24,28,32].includes(g.lyricSize)?g.lyricSize:18;
  box.style.fontSize=size+"px";
  if(silent)return;
  const row=(events)=>'<span class="verse" dir="auto">'+events.map((e,j)=>{
    const space=j && !/[\u3040-\u30ff\u3400-\u9fffー-]$/.test(events[j-1].text) ? " " : "";
    return space+(e===event?"<b>"+esc(e.text)+"</b>":esc(e.text));
  }).join("")+"</span>";
  const line=event.line, next=lyrics[i-line.indexOf(event)+line.length];
  box.classList.toggle("newParagraph",!!next?.phrase && !!event.phrase &&
    next.phrase.paragraph!==event.phrase.paragraph);
  updateMarkup("lyric",row(line)+(g.lyricRows===2 && next && next.order<=mb.order+4?row(next.line):""));
  const word=box.querySelector("b");
  if(word)word.parentElement.scrollLeft=word.offsetLeft-word.parentElement.clientWidth/2+word.offsetWidth/2;
}
// A long beat can travel past the viewport even while the notes, chords and
// instrument stay unchanged. Track only these oversized bars on animation frames.
let wideBar: { x: number; w: number } | undefined;
let followFrame = 0;
function followWideCursor() {
  followFrame = 0;
  const bounds = wideBar;
  if (!bounds || !g.layout || reloading || document.hidden) return;
  const cursor = vp.querySelector<HTMLElement>(".at-cursor-beat");
  if (!cursor) return;
  const width = vp.clientWidth;
  const x = cursor.getBoundingClientRect().left - vp.getBoundingClientRect().left;
  const position = vp.scrollLeft + x;
  // A seek can leave the previous bar's cursor in the DOM for one frame.
  if (position >= bounds.x - 1 && position <= bounds.x + bounds.w + 1) {
    const margin = Math.min(32, width * 0.1);
    // During the last beat the animated cursor can already approach the
    // next attack before the audio worker reports the bar change.
    const end = bounds.x + bounds.w + 2 * margin - width;
    if (x > width - margin && vp.scrollLeft + 1 < end)
      vp.scrollLeft = Math.min(end, position - margin * 2);
    else if (x < 0) vp.scrollLeft = Math.max(0, position - margin);
  }
  if (playing) followFrame = requestAnimationFrame(followWideCursor);
}
function refresh(force = false, bpm = 0) {
  if (!tr || !timeline.length) return;
  const mb = occurrence(tick);
  bar = mb.masterBar.index;
  // A whole-bar rest is centered. Interpolating between centered rests can
  // cross the next barline early. Condensed rests share a single renderer.
  const span = restSpan(bar);
  const visible = span?.first ?? bar, last = span?.last ?? bar;
  const rest = (visible !== last || usesBarCursor(bar)) &&
    api.boundsLookup?.findMasterBarByIndex(visible);
  vp.classList.toggle("in-rest", !!rest);
  if (rest) {
    const { x, w } = rest.realBounds, { y } = rest.visualBounds;
    const h = cursorHeight(rest);
    const t =
      (bar - visible + Math.max(0, Math.min(1,(tick - mb.start) / Math.max(1, mb.end - mb.start)))) /
      (last - visible + 1);
    // Custom properties on the viewport are inherited by every rendered SVG
    // node. Only the two cursor elements need the rest position.
    vp.querySelector<HTMLElement>(".at-cursor-beat")?.style.setProperty(
      "--rest-line",
      `translate(${x + w * t}px,${y}px) scale(1,${h / 100}) translateX(-50%)`,
    );
    vp.querySelector<HTMLElement>(".at-cursor-bar")?.style.setProperty(
      "--rest-bar",
      `translate(${x}px,${y}px) scale(${w / 100},${h / 100})`,
    );
  }
  const orig = tr.staff.bars[bar],
    m = mb.masterBar;
  const k = orig.keySignature,
    minor = orig.keySignatureType === 1,
    key = pc(k * 7 + (minor ? 9 : 0));
  let tempoNow=mb.tempo;
  for(const change of mb.tempoChanges){
    if(change.tick>tick)break;
    tempoNow=change.tempo;
  }
  const displayTempo = (tempoNow * p.speed) / 100 || bpm;
  const tail = tr.strings && playing ? (g.linger * displayTempo * 960) / 60000 : 0;
  const {
    notes,
    active,
    future,
    index: end,
  } = stageHidden() ? {notes: [], active: [], future: [], index: -1}
    : tr.drum ? drumFrame(tr.notes??[],tick,g.follow?p.voice:-1,lastDrumTick,displayTempo*960/240)
    : noteFrame(tr.notes ?? [], tick, numbered() || g.follow ? p.voice : -1,
    tail, numbered() ? melodyNotes : null);
  lastDrumTick = tr.drum && playing && !stageHidden() ? tick : undefined;
  if (mytabs && !stageHidden()) preview(model,tr,timeline,p,tick,capo(),chordName,asShape(),chordDiagram);
  const candidate = current(model.playChords, tick);
  const chord = candidate?.clear ? null : candidate;
  const stamp = [
    mb.order,
    bar,
    p.track,
    p.voice,
    end,
    chord?.at,
    lastAt(model.playLyrics, tick),
    lastAt(tr.playHints, tick),
    lastAt(tr.performanceSounds ?? [], tick),
    ...notes.map((n) => n.id),
  ].join("|");
  updateText("bpm", Number(displayTempo.toFixed(1)) + " BPM");
  if(concert.active){
    updateText("liveTitle",$("song").textContent);
    updateText("liveSection",mb.run?.section ? runLabel(mb.run) : "");
    updateText("liveBeat",Math.round(displayTempo)+" BPM · "+(bar+1)+"/"+score.masterBars.length);
    updateText("liveChord",chord?chordName(chord.name,asShape()):"");
  }
  if (!force && oldStamp === stamp) {
    if (!stageHidden()) stage.animate?.(tick);
    if (wideBar && !followFrame) followFrame = requestAnimationFrame(followWideCursor);
    return;
  }
  const hit = stamp !== oldStamp;
  oldStamp = stamp;
  updateText("bar",
    bar +
    1 +
    " / " +
    score.masterBars.length +
    (performanceMap.byBar.get(bar)?.length > 1
      ? " · " + msg("第 {0} 遍",mb.visit)
      : ""));
  updateText("meter",
    m.timeSignatureNumerator + "/" + m.timeSignatureDenominator);
  updateText("key",
    msg(minor ? "{0} 小调" : "{0} 大调",pitch(key, k < 0)) +
    (p.delta && !tonal()
      ? " · " + msg("音频 {0}",(p.delta > 0 ? "+" : "") + p.delta)
      : ""));
  const ci = Math.max(0, lastAt(model.playChords, tick));
  updateMarkup("progression", chord
    ? model.playChords.slice(ci, ci + 4)
        .map(
          (x, offset) => x.clear ? "" :
            '<button data-page="chords" data-chord-index="' + (ci + offset) + '">' +
            esc(chordName(x.name, asShape())) +
            " <small>" +
            esc(roman(chordName(x.name), key, minor)) +
            "</small></button>",
        )
        .join("")
    : "");
  const sound = current(tr.performanceSounds ?? [], tick),
    mx = mix(p.track);
  const resolved = presetFor(presets, tr, mx, sound);
  updateText("sound",
    [sound?.name, resolved.preset.name].filter(Boolean).join(" → ") +
    (resolved.missing ? (locale.startsWith("zh") ? "" : " ") + msg("（已回退）") : ""));
  $("sound").title = patchName(resolved.preset);
  const hi = lastAt(tr.playHints, tick) + 1,
    hint = tr.playHints[hi],
    messages = new Map();
  if (g.hints && hint && hint.order <= mb.order + 1) {
    for (let i = hi; tr.playHints[i]?.at === hint.at; i++) {
      const h = tr.playHints[i];
      messages.set(h.text, msg(h.sound ? "即将切换 · {0}" : "演奏提示 · {0}", h.text));
    }
  }
  const hintText = [...messages.values()].join("　");
  updateText("hint",hintText);
  if ($("hint").title !== hintText) $("hint").title = hintText;
  lyricDisplay(mb);
  const whole = tr.strings ? g.full : g.keys;
  updateMarkup("instrumentTools", tr.drum
    ? ""
    : '<span dir="auto">' +
      esc(
        tr.strings
          ? [...tr.staff.tuning]
              .reverse()
              .map((n) => pitch(n))
              .join("  ") + (capo() ? " · " + msg("变调夹 {0}",capo()) : "")
          : msg("钢琴"),
      ) +
      '</span><button id="range">' +
      msg(tr.strings
        ? whole
          ? "完整指板"
          : "跟随把位"
        : whole
          ? "完整 88 键"
          : "智能音域") +
      "</button>" +
      (model.chords.length
        ? '<button id="tones">' + esc(msg("构成音 · {0}",msg(g.tones))) + "</button>"
        : ""));
  if (!stageHidden()) stage.draw(
    tr,
    notes,
    future,
    whole,
    capo(),
    chord ? chordName(chord.name) : "",
    g.tones === "关闭" ? "" : g.tones,
    g.night,
    tonal(),
    playing && hit,
    mb.start,
    k < 0,
    g.techniques ? active : [],
    tick,
  );
  if (lastBar !== mb.order || force) {
    const rect = api.boundsLookup?.findMasterBarByIndex(visible)?.realBounds;
    wideBar = g.layout && rect?.w > vp.clientWidth ? rect : undefined;
    if (rect) {
      const next = api.boundsLookup.findMasterBarByIndex(last + 1)?.realBounds;
      if (g.layout) {
        const landscape = matchMedia("(orientation: landscape)").matches;
        const right = vp.scrollLeft + vp.clientWidth;
        const outside = rect.x < vp.scrollLeft - 1 || rect.x + rect.w > right + 1;
        // Portrait pages keep all visible measures in place until the current
        // one no longer fits. Landscape keeps its extra measure of lookahead.
        if ((landscape || outside) && last === score.masterBars.length - 1 && rect.w + api.settings.display.padding[2] <= vp.clientWidth) {
          vp.scrollLeft = Math.max(0, vp.scrollWidth - vp.clientWidth);
        } else if (outside || (landscape && next && next.x + next.w > right)) {
          const prev = visible > 0 && api.boundsLookup.findMasterBarByIndex(
            restSpan(visible - 1)?.first ?? visible - 1)?.realBounds;
          const width = vp.clientWidth;
          // Retain a tail only when both the active and upcoming bars still fit.
          const room = width - ((next ? next.x + next.w : rect.x + rect.w) - rect.x);
          const context = prev && landscape
            ? Math.max(8, Math.min(prev.w * 0.5, width * 0.12, room - 4))
            : room >= 0 ? Math.min(8, room) : 8;
          const inset = Math.min(context, Math.max(0, width - rect.w));
          vp.scrollLeft = visible === 0 && (landscape || rect.x + rect.w <= width)
            ? 0 : Math.max(0, rect.x - inset);
        }
      } else if (
        rect.y < vp.scrollTop ||
        rect.y + rect.h > vp.scrollTop + vp.clientHeight
      )
        vp.scrollTop = Math.max(0, rect.y - 12);
      lastBar = mb.order;
    }
    for (const el of $("segments").children){
      const current = Number(el.dataset.tick) === mb.run?.start;
      if(current&&!el.classList.contains("active")){
        const rail=$("segments");
        if(el.offsetLeft<rail.scrollLeft || el.offsetLeft+el.offsetWidth>rail.scrollLeft+rail.clientWidth)
          rail.scrollLeft=Math.max(0,el.offsetLeft-rail.clientWidth*.3);
      }
      el.classList.toggle("active",current);
    }
  }
  if (wideBar && !followFrame) followFrame = requestAnimationFrame(followWideCursor);
}
function runLabel(run) {
  const label = run.section?.label || msg("第 {0} 小节", run.bar + 1);
  return performanceMap.byBar.get(run.bar)?.length > 1
    ? label + " · " + msg("第 {0} 遍", run.visit) : label;
}
// Some GP exports put the marker in the name, e.g. "[L] Drum&Bass".
// Don't invent one from the first letter of an unmarked section like "Intro".
function sectionMarker(section) {
  if (section?.marker) return section.marker;
  return section?.label?.match(/^\s*\[?([A-Z](?:\d+)?['’′]*)(?:\]|\s|[.:–-]|$)/u)?.[1] ?? "";
}
// Duration determines width. Use the full title, then the marker if it fits.
// Both remain measurable on resize, font load and active-weight changes.
const sectionLabels = new ResizeObserver(entries => {
  const buttons = new Set(entries.map(({target}) => target.closest("button")));
  for (const button of buttons) {
    if (!button?.isConnected) continue;
    let fits = false;
    for (const label of button.querySelectorAll("span")) {
      const show = !fits && label.offsetWidth <= button.clientWidth;
      label.style.visibility = show ? "visible" : "hidden";
      fits ||= show;
    }
  }
});
function drawSections() {
  const colors = [
    "#3e98cf",
    "#3fafa5",
    "#9573cc",
    "#db8354",
    "#cb6377",
    "#6287ca",
    "#b88c41",
  ];
  sectionLabels.disconnect();
  $("segments").innerHTML = performanceMap.runs
    .map((s) => {
      const label = esc(runLabel(s));
      const marker = sectionMarker(s.section);
      const color =
        colors[
          [...s.name].reduce((n, c) => n + c.charCodeAt(0), 0) % colors.length
        ];
      return (
        '<button style="--color:' +
        color +
        ";flex:" +
        Math.max(1, s.duration) +
        '" data-section="' +
        s.bar +
        '" data-tick="' +
        s.start +
        '" title="' +
        label +
        '" aria-label="' + label + '"><span dir="auto">' +
        label + "</span>" +
        (marker ? '<span dir="auto">' + esc(marker) + "</span>" : "") +
        "</button>"
      );
    })
    .join("");
  for (const button of $("segments").children) {
    sectionLabels.observe(button);
    for (const label of button.children) sectionLabels.observe(label);
  }
}
$("segments").onclick = (e) => {
  const target=e.target.closest("button[data-tick]");
  if(target) jump(+target.dataset.tick);
};
$("play").onclick = toggle;
$("prev").onclick = () =>
  jump(timeline[occurrence(tick)?.order - 1]?.start ?? 0);
$("next").onclick = () => jump(occurrence(tick)?.end || 0);
$("seek").oninput = (e) => jump((e.target.value * total) / 1000);
const zoomOptions = [0.65, 0.8, 0.9, 1, 1.1, 1.25, 1.5].map(v => [v, Math.round(v*100)+"%"]);
const quickZoom = $("quickZoom");
quickZoom.innerHTML = opt(zoomOptions, g.zoom);
const narrowHeader = matchMedia("(max-width: 950px)");
function placeZoom() {
  $(narrowHeader.matches ? "view" : "mode").after(quickZoom);
}
placeZoom();
narrowHeader.addEventListener("change", placeZoom);
quickZoom.onchange = () => {
  g.zoom = +quickZoom.value;
  render();
  persist();
};
$("track").onchange = (e) => selectTrack(+e.target.value);
$("voice").onchange = (e) => {
  p.voice = +e.target.value;
  render(g.listen);
  persist();
};
$("view").onchange = (e) => {
  g.view = +e.target.value;
  render();
  refresh(true);
  persist();
};
$("mode").onchange = (e) => {
  p.mode = e.target.value;
  mixAudio();
  persist();
};
function setNight(night: boolean) {
  if (night === g.night) return;
  g.night = night;
  theme();
  backing.draw();
  refresh(true);
}
function syncSystemTheme() {
  if (g.followTheme) setNight(systemDark.matches);
}
systemDark.addEventListener?.("change", syncSystemTheme);
window.addEventListener("pageshow", syncSystemTheme);
$("theme").onclick = () => {
  g.followTheme = false;
  setNight(!g.night);
  if(pairedTheme()!==null){
    try{
      const id=JSON.stringify(g.night?"pulse-violet":"pulse-light");
      for(const kind of ["browse","score"])localStorage.setItem("mytabs.skin.v1."+kind+".active",id);
    }catch{}
  }
  persist();
};
$("layout").onclick = () => {
  g.layout = 1 - g.layout;
  vp.scrollTo(0, 0);
  render();
  persist();
};
$("instrumentTools").onclick = (e) => {
  if (e.target.id === "range") {
    const k = tr.strings ? "full" : "keys";
    g[k] = !g[k];
  } else if (e.target.id === "tones")
    g.tones = { 关闭: "音名", 音名: "音程", 音程: "关闭" }[g.tones];
  refresh(true);
  persist();
};
function stageHidden(){ return concert.active ? !g.liveStage : g.hideStage; }
function repaintStage(){
  stageVisibility();
  backing.concert(concert.active);
  if(tr) stage.setup(tr,stageHidden()).then(()=>refresh(true)).catch(()=>warn(msg("无法启用三维鼓组")));
  requestAnimationFrame(()=>{fit();backing.draw();refresh(true);});
}
function stageVisibility() {
  document.querySelector("footer").hidden = stageHidden();
  $("instrumentTools").hidden = stageHidden();
  $("stageToggle").textContent = msg(g.hideStage ? "显示乐器" : "隐藏乐器");
  $("stageToggle").setAttribute("aria-pressed",String(!g.hideStage));
}
stageVisibility();
$("stageToggle").onclick = () => {
  if(concert.active) g.liveStage=!g.liveStage;
  else g.hideStage = !g.hideStage;
  repaintStage();
  persist();
};
function metronome(on: boolean) {
  p.metro = on ? p.metroLevel || 65 : 0;
  tempo();
  persist();
  warn(on ? msg("节拍器 · {0}%",p.metro) : msg("节拍器已关闭"));
}
function speedStep(delta:number) {
  p.speed = delta ? Math.max(25, Math.min(200, p.speed+delta)) : 100;
  tempo();
  backing.follow(tick,playing,p.speed);
  warn(msg("速度 · {0}%",p.speed));
}
function loopKey(action:string) {
  const mb=occurrence(tick);
  if(action==="a"){
    p.a=mb.start;
    if(p.b<=p.a)p.b=0;
    p.loop=false;
    warn(msg("循环起点 · 第 {0} 小节",mb.masterBar.index+1));
  }else if(action==="b"){
    if(mb.end<=p.a)return warn(msg("终点必须晚于起点"));
    p.b=mb.end;
    p.loop=true;
    warn(msg("循环终点 · 第 {0} 小节",mb.masterBar.index+1));
  }else{
    if(!p.b || p.b<=p.a || p.b>total){p.a=0;p.b=total}
    p.loop=!p.loop;
    warn(msg(p.loop?"循环已开启":"循环已关闭"));
  }
  if(looping) halt();
  repeatCount=0;
  setRange();
  if(p.loop&&(tick<p.a||tick>=p.b))seek(p.a);
}
function stepTrack(delta:number){
  const i=p.track+delta;
  if(model.tracks[i])selectTrack(i);
}
function changeVolume(delta:number){
  g.volume=Math.max(0,Math.min(150,g.volume+delta));
  mixAudio();
  warn(msg("主音量 · {0}%",g.volume));
}
function changeZoom(delta:number){
  const i=zoomOptions.findIndex(([z])=>z===g.zoom);
  g.zoom=zoomOptions[Math.max(0,Math.min(zoomOptions.length-1,i+delta))][0];
  quickZoom.value=String(g.zoom);
  render();
}
const shortcuts: [string,string,string,()=>void,boolean?][]=[
  ["Space","空格","播放 / 暂停",toggle],
  ["ArrowLeft","←","快退一小节",()=>$("prev").click(),true],
  ["ArrowRight","→","快进一小节",()=>$("next").click(),true],
  ["Shift+ArrowLeft","Shift + ←","快退四小节",()=>jump(timeline[Math.max(0,occurrence(tick).order-4)].start),true],
  ["Shift+ArrowRight","Shift + →","快进四小节",()=>jump(timeline[Math.min(timeline.length-1,occurrence(tick).order+4)].start),true],
  ["Home","Home","回到开头",()=>jump(0)],
  ["KeyR","R","从头播放",()=>{jump(0);if(!playing)begin()}],
  ["End","End","定位到最后一小节",()=>jump(timeline.at(-1).start)],
  ["KeyA","A","当前小节设为循环起点",()=>loopKey("a")],
  ["KeyB","B","当前小节设为终点并循环",()=>loopKey("b")],
  ["KeyL","L","开关循环（默认全曲）",()=>loopKey("l")],
  ["KeyM","M","开关节拍器",()=>metronome(!p.metro)],
  ["Minus","−","减速 5%",()=>speedStep(-5),true],
  ["Equal","= / +","加速 5%",()=>speedStep(5),true],
  ["Digit0","0","恢复原速",()=>speedStep(0)],
  ["ArrowUp","↑","增大音量",()=>changeVolume(5),true],
  ["ArrowDown","↓","减小音量",()=>changeVolume(-5),true],
  ["PageUp","Page Up","上一轨",()=>stepTrack(-1)],
  ["PageDown","Page Down","下一轨",()=>stepTrack(1)],
  ["BracketLeft","[","缩小谱面",()=>changeZoom(-1)],
  ["BracketRight","]","放大谱面",()=>changeZoom(1)],
  ["KeyI","I","显示 / 隐藏乐器",()=>$("stageToggle").click()],
  ["KeyF","F","进入 / 退出演奏模式",()=>concert.set(!concert.active)],
  ["KeyN","N","切换日夜",()=>$("theme").click()],
  ["KeyV","V","切换横向 / 纵向",()=>$("layout").click()],
  ["KeyP","P","练习",()=>openPanel("practice")],
  ["KeyX","X","混音器",()=>openPanel("mixer")],
  ["KeyO","O","曲库",()=>openPanel("library")],
  ["KeyS","S","设置",()=>openPanel("settings")],
  ["Slash","/","键盘快捷键",()=>openPanel("shortcuts")],
];
window.addEventListener("keydown", e=>{
  if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
    document.querySelector("dialog[open]")||!ready||!timeline.length)return;
  const el=e.target as HTMLElement;
  if(el.isContentEditable||el.closest("textarea,select,input")||
    (e.code==="Space"&&el.closest("button,a")))return;
  const key=e.key==="/"?"Slash":e.code==="NumpadAdd"||e.key==="+"?"Equal":e.code==="NumpadSubtract"?"Minus":
    (e.shiftKey?"Shift+":"")+e.code;
  const item=shortcuts.find(([id])=>id===key);
  if(!item)return;
  e.preventDefault();
  if(e.repeat&&!item[4])return;
  item[3]();
  persist();
});
function fit() {
  const height = $("score").offsetHeight;
  if (!height || !g.layout || !vp.clientHeight || g.zoom > 1) return;
  // The top and bottom padding are in screen pixels. If the ideal scale is
  // below the readable minimum, still shrink the score to that minimum.
  const display = api.settings.display;
  const padding = display.padding[1] + display.padding[3];
  if (height <= padding) return;
  const fitScale = display.scale * (vp.clientHeight - padding) / (height - padding);
  const ideal = Math.max(0.28, g.zoom * Math.min(1, fitScale));
  if (Math.abs(ideal - display.scale) > 0.02) {
    display.scale = ideal;
    api.updateSettings();
    api.render();
  }
}
api.postRenderFinished.on(() => requestAnimationFrame(fit));
new ResizeObserver(() => {
  lastBar = -1;
  requestAnimationFrame(() => {
    fit();
    refresh(true);
  });
}).observe(vp);
$("rotate").hidden = innerWidth > 700 || innerWidth >= innerHeight;
$("dismissRotate").onclick = () => ($("rotate").hidden = true);
initializeHost(() => { persist(); halt(); }, warn);
window.addEventListener("resize", () => {
  if (innerWidth > innerHeight) $("rotate").hidden = true;
});
matchMedia("(max-height:540px) and (orientation:landscape)").addEventListener(
  "change",
  () => render(),
);
const titles = {
  shortcuts: "键盘快捷键",
  usage: "本地存储管理",
  backup: "本地数据备份",
  about: "版权与更新记录",
  library: "乐谱库",
  practice: "练习",
  sections: "歌曲段落",
  mixer: "混音器",
  pitch: "移调与调弦",
  settings: "显示与音色",
  chords: "和弦详情",
  version: "发现同名乐谱",
  remove: "删除乐谱",
};
const btn = (id, label, cls = "") =>
  '<button class="' +
  cls +
  '" data-action="' +
  esc(id) +
  '">' +
  esc(cls === "file" ? label : msg(label)) +
  "</button>";
const row = (title, control, literal = false) =>
  "<label>" + esc(literal ? title : msg(title)) + control + "</label>";
const sel = (id, list, v) =>
  '<select data-field="' + id + '">' + opt(list.map(entry => {
    if (!Array.isArray(entry)) return [entry, msg(entry)];
    const [value, label] = entry;
    // File and track names belong to the user, even if they match a UI label.
    const literal = id === "g.font" || (id === "lyricTrack" && value !== -1)
      || /^\d+ (?:px|ms)$/.test(label);
    return [value, literal ? isolate(label) : msg(String(label))];
  }), v) + "</select>";
const num = (id, v, min, max, step = 1) =>
  '<input type="number" data-field="' +
  id +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  v +
  '">';
const slider = (id, v, max = 100) =>
  '<input type="range" data-field="' +
  id +
  '" min="0" max="' +
  max +
  '" value="' +
  v +
  '">';
const check = (id, val) =>
  '<input type="checkbox" data-field="' +
  id +
  '" ' +
  (val ? "checked" : "") +
  ">";
let pending: any,
  removeItem,
  filter = "全部",
  search = "",
  finger = 0;
const allFonts = () => [...fonts, ...customFonts];
async function reloadLibrary() {
  try {
    const local = await customLibrary();
    customFonts = local.fonts;
    library = [
      ...songs.map((x) => ({ ...getState("info" + x.id, {}), ...x })),
      ...local.songs,
    ];
  } catch {
    library = songs;
    warn(msg("本地数据库不可用，仅使用内置曲库"));
  }
}
function showList() {
  const current = library.find(x => x.id === item?.id);
  const pinCurrent = filter === "全部" || filter === "最近";
  const list = library
    .filter(
      (x) =>
        (filter === "全部" ||
          (filter === "收藏" && x.star) ||
          (filter === "最近" && x.recent) ||
          (filter === "内置" && x.url) ||
          (filter === "导入" && !x.url)) &&
        [x.name, x.title, x.artist]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => (b.recent || 0) - (a.recent || 0));
  const noMatches = !list.length;
  if (current && pinCurrent && list.includes(current)) {
    const index = list.indexOf(current);
    list.splice(index, 1);
    list.unshift(current);
  }
  const counts = new Map<string,number>();
  const versions = new Map();
  const imported = new Map<string,number>();
  for (const song of library) {
    counts.set(song.name, (counts.get(song.name) ?? 0) + 1);
    if (!song.url) {
      const version = (imported.get(song.name) ?? 0) + 1;
      imported.set(song.name,version);
      versions.set(song,version);
    }
  }
  $("list").innerHTML =
    list
      .map((x) => {
        const version =
          counts.get(x.name) < 2
            ? ""
            : x.url
              ? " · " + msg("内置")
              : " · " + msg("版本 {0}", versions.get(x));
        return (
          (x === current
            ? `<div class="line currentScore${pinCurrent ? " pinned" : ""}" aria-current="true"><span>${msg("当前")}</span>`
            : '<div class="line">') +
          btn(
            "song:" + x.id,
            isolate(x.title || x.name.replace(/\.gp\w*$/i, "")) + version,
            "file",
          ) +
          btn("star:" + x.id, x.star ? "★" : "☆", x.star ? "selected" : "") +
          (x.url ? "" : btn("delete:" + x.id, "删除")) +
          "</div>"
        );
      })
      .join("") + (noMatches ? "<p>"+msg("暂无匹配的乐谱")+"</p>" : "");
}
function presetSelect(field, track, choice) {
  const selected =
    choice == null ? "" : track.drum && choice < 128 ? 16384 + choice : choice;
  const families = [
    "钢琴",
    "打击键盘",
    "风琴",
    "吉他",
    "贝斯",
    "弦乐",
    "合奏与人声",
    "铜管",
    "簧管",
    "笛管",
    "合成主音",
    "合成铺底",
    "合成效果",
    "民族乐器",
    "打击乐",
    "音效",
  ];
  const groups = new Map<string, string[]>();
  const options = ['<option value="">' + msg("跟随原谱") + '</option>'];
  if (selected !== "" && !presets.has(+selected))
    options.push(
      '<option selected value="' +
        Number(selected) +
        '">' + msg("当前库缺少此预设，已回退") + '</option>',
    );
  for (const [id, preset] of presets) {
    if (track.drum !== (preset.bank === 128)) continue;
    const group = track.drum
      ? "鼓组"
      : preset.bank === 120 && /drums/i.test(preset.name)
        ? "鼓组（B120）"
        : families[preset.program >> 3];
    if (!groups.has(group)) groups.set(group, []);
    groups
      .get(group)
      .push(
        '<option value="' +
          id +
          '" ' +
          (selected === id ? "selected" : "") +
          ">" +
          esc(patchName(preset)) +
          "</option>",
      );
  }
  for (const [name, items] of groups)
    options.push(
      '<optgroup label="' + esc(msg(name)) + '">' + items.join("") + "</optgroup>",
    );
  return (
    '<select class="patch" data-field="' +
    field +
    '">' +
    options.join("") +
    "</select>"
  );
}
function mixToggle(action: string, label: string, active: boolean) {
  const name = msg(label === "S" ? "独奏" : "静音");
  return `<button title="${name}" aria-label="${name}" aria-pressed="${!!active}"
    class="${active ? "selected" : ""}" data-action="${action}">${label}</button>`;
}
function soundSummary(policy) {
  return msg("音色与声像") + (policy === "原谱" ? "" : " · " + msg(policy));
}
function mixer() {
  return (
    row("主音量", slider("g.volume", g.volume, 150) + '<output id="masterLevel">' + g.volume + '%</output>') +
    '<div class="bank-title">' +
    esc(isolate(allFonts().find((f) => f.id === g.font)?.name ?? msg("音色库"))) +
    " · " +
    msg("{0} 个预设",presets.size) + "</div>" +
    model.tracks
      .map((x, i) => {
        const m = mix(i),
          pre = "m." + i + ".";
        const patches = x.sounds.length
          ? [
              ...new Map<string, any>(
                x.sounds.map((s) => [s.id, s] as [string, any]),
              ).values(),
            ]
          : [{ id: "default", name: msg("默认预设"), program: x.program }];
        return (
          '<section class="channel"><div class="line"><b>' +
          esc(isolate(x.t.name || msg("音轨 {0}", i + 1))) +
          "</b>" +
          mixToggle("solo:" + i, "S", m.solo) +
          mixToggle("mute:" + i, "M", m.mute) +
          slider(pre + "volume", m.volume, 150) +
          "<output>" +
          m.volume +
          "%</output>" +
          "</div><details><summary>" +
          esc(soundSummary(m.policy)) +
          "</summary>" +
          (m.policy === "指定替换"
            ? ""
            : row(
                "选择音色",
                presetSelect(
                  pre + "lock",
                  x,
                  m.policy === "整轨锁定" ? m.lock : null,
                ),
              )) +
          row(
            "切换策略",
            sel(pre + "policy", ["原谱", "指定替换", "整轨锁定"], m.policy),
          ) +
          "<small>" + msg("选定音色会应用到整轨。只换部分音色时，选「指定替换」。") + "</small>" +
          (m.policy === "指定替换"
            ? patches
                .map((s, j) =>
                  row(
                    s.name,
                    presetSelect(
                      pre + "replace." + x.sounds.indexOf(s),
                      x,
                      m.replace[s.id],
                    ),
                    true,
                  ),
                )
                .join("")
            : "") +
          row("声像 · 左 ↔ 右", slider(pre + "pan", m.pan, 16)) +
          "</details></section>"
        );
      })
      .join("") +
    '<div class="mixerActions">' + btn("reset", "恢复原谱混音") + '</div>'
  );
}
function passSelector(key, mb) {
  const list = performanceMap.byBar.get(mb.masterBar.index) ?? [];
  return list.length > 1
    ? row(
        key === "passA" ? "起点遍次" : "终点遍次",
        sel(
          key,
          list.map((x) => [x.order, msg("第 {0} 遍", x.visit)]),
          mb.order,
        ),
      )
    : "";
}
function loopRange() {
  const end = p.b || total;
  if (p.a >= end) return msg("终点必须晚于起点");
  if (!p.a && end === total) return msg("全曲 · {0} 小节", score.masterBars.length);
  const position = (t, isEnd) => {
    const mb = occurrence(isEnd ? t - 1 : t);
    const visit = performanceMap.byBar.get(mb.masterBar.index)?.length > 1
      ? msg("（第 {0} 遍）",mb.visit) : "";
    const bar = msg("第 {0} 小节",mb.masterBar.index + 1) + visit;
    if (isEnd && t === mb.end) return msg("{0}末",bar);
    if (t === mb.start) return bar;
    const beat = 1 + (t - mb.start) * mb.masterBar.timeSignatureDenominator / 3840;
    return msg("{0}第 {1} 拍",bar,Number(beat.toFixed(2)));
  };
  return msg("{0} 至 {1}",position(p.a, false),position(end, true));
}
function syncPractice() {
  for (const preset of body.querySelectorAll(".speedPresets button")) {
    preset.classList.toggle("selected", preset.dataset.action === "speed:" + p.speed);
  }
  $("metroOptions").hidden = !p.metro;
  $("countOptions").hidden = !p.count;
  $("rampOptions").hidden = !p.ramp;
  $("loopRange").textContent = loopRange();
  $("exitLoop").hidden = !p.loop;
  $("startLoop").textContent = msg(p.loop ? "更新循环并播放" : "开始循环练习");
}
function practice() {
  const a = occurrence(p.a),
    b = occurrence((p.b || total) - 1);
  return (
    row("速度（%）", num("speed", p.speed, 25, 200)) +
    '<div class="line speedPresets">' +
    [50, 75, 90, 100]
      .map((n) => btn("speed:" + n, n + "%"))
      .join("") +
    "</div>" +
    row("节拍器 · M",check("metroOn",p.metro>0)) +
    '<div id="metroOptions">' +
    row("节拍器音量",slider("metro",p.metro,200)+'<output id="metroLevel">'+p.metro+'%</output>') +
    '</div>' +
    row(
      "预备拍",
      sel(
        "count",
        [
          [0, "关闭"],
          [1, "1 小节"],
          [2, "2 小节"],
        ],
        p.count,
      ),
    ) +
    '<div id="countOptions">' + row("每轮预备", check("each", p.each)) + '</div>' +
    "<h3>" + msg("AB 循环") +
    (p.loop ? " · " + msg("第 {0} 轮", repeatCount + 1) : "") +
    "</h3>" +
    row(
      "起点小节",
      num("start", a.masterBar.index + 1, 1, score.masterBars.length),
    ) +
    '<div id="passA">' +
    passSelector("passA", a) +
    "</div>" +
    row(
      "结束小节",
      num("end", b.masterBar.index + 1, 1, score.masterBars.length),
    ) +
    '<div id="passB">' +
    passSelector("passB", b) +
    "</div>" +
    '<div class="line loopPicks">' +
    btn("pickA", "谱面选起点") +
    btn("pickB", "谱面选终点") +
    btn("clear", "恢复全曲") +
    "</div>" +
    row("循环间隔（秒）", num("gap", p.gap, 0, 60, 0.5)) +
    row("渐进提速", check("ramp", p.ramp)) +
    '<div id="rampOptions">' +
    row("每轮提速（百分点）", num("step", p.step, 1, 50)) +
    row("目标速度（%）", num("target", p.target, 25, 200)) + "</div>"
  );
}
function chordDiagram(frets: number[]) {
  const high = Math.max(...frets);
  const base = Math.max(1,Math.min(high-4,...frets.filter(n=>n>0)));
  const rows = Math.max(5,high-base+1), dy = 160/rows;
  let svg = '<svg class="diagram" viewBox="0 0 240 215">';
  const dx = 160 / (frets.length - 1);
  for (let j=0;j<=rows;j++)
    svg += '<path d="M40 '+(35+j*dy)+'h160" stroke="currentColor" stroke-width="'+(!j && base===1 ? 4 : 1)+'"/>';
  frets.forEach((n,i)=>{
    const x=40+i*dx;
    svg += '<path d="M'+x+' 35v160" stroke="currentColor"/>';
    svg += n>0 ? '<circle cx="'+x+'" cy="'+(35+(n-base+.5)*dy)+'" r="'+Math.min(10,dy*.46)+'" fill="var(--accent)"/>'
      : '<text x="'+x+'" y="22">'+(n<0?"×":"○")+'</text>';
  });
  return svg+'<text x="18" y="56">'+base+'</text></svg>';
}
let selectedChordIndex = -1;
function chordPanel() {
  const c = model.playChords[selectedChordIndex];
  if (!c || c.clear) return "<p>"+msg("当前没有和弦标记")+"</p>";
  const name = chordName(c.name),
    s = model.tracks[c.track],
    target = tr.strings ? tr : s;
  const clamp = target.strings ? target.staff.capo + tonal() : 0;
  const f = target.strings
      ? fingerings({ ...c, name }, target.staff, clamp, target.frets)
      : [],
    idx = f.length ? finger % f.length : 0;
  const ts = tones(name);
  let html =
    '<h2 dir="ltr">' +
    esc(name) +
    "</h2><p>" +
    esc(
      msg("来源 · {0}",s.t.name) + "　" + msg("指法 {0}",shift(name, -clamp)) +
        "　" + msg("变调夹 {0}",clamp),
    ) +
    "</p>" +
    (target.strings
      ? "<p>" + msg("调弦（低 → 高）") + ' · <bdi dir="ltr">' +
        [...target.staff.tuning]
          .reverse()
          .map((n) => pitch(n))
          .join(" ") +
        "</bdi></p>"
      : "") +
    '<div class="notes" dir="ltr">' +
    ts
      .map(
        (t) =>
          "<b>" + esc(t.note) + "<small>" + esc(t.interval) + "</small></b>",
      )
      .join("") +
    "</div>";
  if (!f.length) return html + "<p>"+msg("没有匹配调弦与夹位的指法图")+"</p>";
  const { source, f: frets } = f[idx];
  return (html + chordDiagram(frets) + '<div class="line chordSteps">' +
    btn("left", "上一种") +
    "<b>" +
    msg(source) + " " + isolate((idx + 1) + " / " + f.length) +
    "</b>" +
    btn("right", "下一种") +
    "</div>"
  );
}
const releases = [
  {
    version,
    title: "符干方向与加载优化",
    changes: [
      "五线谱优先保留手动指定的符干方向，改进自动排布，分开重叠的多声部休止符。",
      "加快启动和音色库切换。网页版升级时可复用已缓存的内置音色库。",
      "修复快速切换日夜背景时无法保存裁剪的问题。",
    ],
  },
  {
    version: "1.0.1",
    title: "谱面显示与平板适配",
    changes: [
      "五线谱的单斜线符干跟随原谱，TAB 补全含闷音 X 的二分音符圆圈。",
      "优化 B 站 iPad 沉浸显示，保留自动旋转。",
    ],
  },
  {
    version: "1.0.0",
    title: "多语言界面",
    changes: [
      "支持 14 种界面语言，可跟随浏览器或手动切换。阿拉伯语和乌尔都语采用从右到左布局。",
      "默认合并连续两个及以上的全休止小节，保留带音色切换、文本、和弦或段落标记的小节。",
      "自动 8va / 8vb 支持单音，八度线会延伸到同一音区的重复斜线。",
      "优化段落缩写和休止前的播放指针，演奏歌词与谱面共用图片背景。",
    ],
  },
  {
    version: "0.13.0",
    title: "演奏与离线体验优化",
    changes: ["演奏歌词平滑显隐，收紧推弦小节的过宽间距，优化安装后的离线启动和手机横屏显示。"],
  },
  {
    version: "0.12.1",
    title: "屏幕休眠由系统管理",
    changes: ["移除播放时的屏幕常亮开关和权限请求，解决部分手机反复弹出提示的问题。"],
  },
  {
    version: "0.12.0",
    title: "演奏模式与练习体验",
    changes: ["新增演奏模式与防误触锁定。支持拖动音频同步点、选择歌词来源与双行预览，新增本地存储管理。优化跳转、练习循环与曲库对齐。"],
  },
  {
    version: "0.11.0",
    title: "多声部简谱与播放定位",
    changes: ["简谱可分行查看全部声部，或单独选择一个声部。每行显示该声部的最高音。增强手机横屏段落提示，修复空小节播放线越界。"],
  },
  {
    version: "0.10.4",
    title: "B 站资源缓存兼容性",
    changes: ["B 站发布包移除两个旧版注销脚本，减少同名资源冲突。进入网页后仍会自动注销本作品的旧离线脚本。"],
  },
  {
    version: "0.10.3",
    title: "简谱八度与乐器同步",
    changes: ["按国标校正 A、降 A 大调及其关系小调的八度点。简谱模式下键盘和指板只显示声部 1 的旋律最高音。B 站版本支持跨目录注销旧离线脚本。"],
  },
  {
    version: "0.10.2",
    title: "B 站旧版离线脚本修复",
    changes: ["为早期版本的离线脚本提供自动注销更新，解决部分设备再次进入时反复跳转的问题。保留本地曲库和设置。"],
  },
  {
    version: "0.10.1",
    title: "移动端曲名与曲库置顶",
    changes: ["手机横竖屏顶部居中显示当前曲名。曲库高亮当前乐谱，仅在全部和最近中置顶。优化 B 站内嵌页面加载。"],
  },
  {
    version: "0.10.0",
    title: "简谱、离线使用与键盘练习",
    changes: ["新增声部 1 最高音简谱、键盘快捷键、乐器隐藏和强弱拍节拍器。暂停点谱仅定位，优化中文歌词。支持安装与离线访问，发布资源按内容命名。"],
  },
  {
    version: "0.9.1",
    title: "变调夹空弦定位修复",
    changes: ["夹上变调夹后，空弦标记及击弦、勾弦、滑音动画跟随实际夹位。跟随把位模式预读空弦与相邻品位。"],
  },
  {
    version: "0.9.0",
    title: "本地数据备份与读谱优化",
    changes: ["自选备份和恢复本地数据，不含内置示例曲。加强播放线，重绘变调夹，优化 TAB 延音线和斜杠连线。"],
  },
  {
    version: "0.8.1",
    title: "B 站手机布局",
    changes: ["曲库、选轨和设置移至播放条上方，横竖屏均避开顶部浮窗，横屏提示不再覆盖指板。"],
  },
  {
    version: "0.8.0",
    title: "大谱加载与演奏性能优化",
    changes: [
      "后台生成音频波形与频谱，复用最近两份分析结果。",
      "减少重复读取和谱面解析，优化连续演奏时的指板绘制与工具栏刷新。",
    ],
  },
  {
    version: "0.7.0",
    title: "Bilibili Toys 与通用静态发布",
    changes: [
      "适配 B 站 App 安全区，支持手动切换横屏沉浸模式。",
      "曲库、音色和练习记录由本机管理，存储受限时可临时使用。",
      "和弦中的闷音按谱面时值显示。",
    ],
  },
  {
    version: "0.6.4",
    title: "连音组排版与许可文件编码",
    changes: [
      "修复普通音符与三连音共用符梁时部分 TAB 轨加载失败的问题。",
      "使用条款和第三方许可改为站内弹窗，保留 UTF-8 许可文件。",
    ],
  },
  {
    version: "0.6.3",
    title: "快捷缩放与设置整理",
    changes: [
      "增加乐谱缩放快捷入口，将常用选项和音色库移到设置顶部。",
      "版权页增加第三方组件和音色库的许可说明。",
    ],
  },
  {
    version: "0.6.2",
    title: "和弦排版与横屏换页",
    changes: [
      "谱面和弦改为正体加粗并对齐，段落标题上移放大。",
      "横屏换页时，空间充足则保留上一小节的末尾。",
      "主音量上限提高到 150%，拖动时实时调整。",
    ],
  },
  {
    version: "0.6.1",
    title: "八度标记与指板可读性",
    changes: [
      "弦乐 TAB 轨可按连续音数和加线位置自动显示 8va、8vb，保留原谱标记。",
      "放大桌面和弦，取消播放音符描边，修正附点、延音符干及 Let ring 排版。",
      "指板支持音符延留，P.M. 按谱面时值显示，滑音箭头跟随品位变化方向。",
    ],
  },
  {
    version: "0.6.0",
    title: "谱面个性化与指板技巧",
    changes: [
      "支持裁剪背景图片，分别设置昼夜图片与蒙版，调整播放线和小节高亮。",
      "指板跟随滑音、推弦、揉弦、击勾弦、Slap、Pop 和点弦，可在设置中关闭。",
    ],
  },
  {
    version: "0.5.1",
    title: "音频轨音量与嗵鼓落点",
    changes: [
      "音频轨默认音量调整为 33%，增加音量百分比。",
      "区分左右挂嗵和右侧落地嗵鼓，修正 MIDI 48 与 45 的动画。",
    ],
  },
  {
    version: "0.5.0",
    title: "音频轨与同步练习",
    changes: [
      "读取 GP 内嵌音频或关联本地文件，按原谱同步点对齐，支持波形、频谱和毫秒微调。",
      "修正横向多小节休止重复排版，改进跟随把位、歌词及演奏提示。",
      "练习模式新增预备拍倒计时、循环轮次和快捷速度。",
    ],
  },
  {
    version: "0.4.0",
    title: "乐器展示与音色库",
    changes: [
      "默认使用 GeneralUser-GS.sf2，可在设置中下拉切换音色库。",
      "钢琴根据乐句预读音域，改进琴键质感、鼓组支架和日夜音符提示。",
      "根据实际调弦与变调夹生成参考和弦指法。",
    ],
  },
  {
    version: "0.3.1",
    title: "混音器调整",
    changes: [
      "所有音轨默认音量恢复为 100%，保留手动调整。",
      "展开音轨即可直接选择音色，选择「跟随原谱」可恢复自动切换。",
    ],
  },
  {
    version: "0.3.0",
    title: "演奏同步与音色选择",
    changes: [
      "修正整拍闷音大叉，指板上的闷音显示为 ×。",
      "按实际播放顺序同步持续音、反复、声部和音色切换，校验全曲变调夹范围。",
      "混音器可从当前音色库选择具体预设，支持指定替换和整轨锁定。",
      "切歌默认打开第一轨，人声、键盘及鼓轨默认音量调至 115%。",
    ],
  },
  {
    version: "0.2.0",
    title: "乐器与读谱体验",
    changes: [
      "新增五种日间谱纸，钢琴和鼓组跟随日夜模式切换。",
      "校正指板品记，区分左右 Crash 和 Splash。",
      "放大人声歌词，修正 TAB 重复小节的休止符和切换设置时的播放进度。",
    ],
  },
  {
    version: "0.1.0",
    title: "首个可用版本",
    changes: [
      "支持 GP 曲库、分轨播放、同步跟谱和乐器演示。",
      "加入混音、循环练习、和弦辅助和段落导航。",
    ],
  },
];
function aboutPage() {
  const url = "https://space.bilibili.com/5928152";
  return `<section class="author"><img src="${avatar}" alt="bpbd" width="76" height="76">
  <div><h2 dir="ltr">LiveGP <small>v${version}</small></h2><div>${msg("作者")} <strong>bpbd</strong></div>
  ${inToy ? '<button class="visitAuthor">'+msg("访问 B 站主页")+'</button>' : '<a dir="ltr" href="' + url + '">' + url + '</a>'}</div></section>
  <p>${msg("LiveGP 仅在本机处理导入的文件，不读取 B 站账号资料，不使用云存档。清除当前站点数据会移除本地记录。")}</p>
  <p><bdi>© 2026 bpbd</bdi> · ${msg("保留所有权利。")}<br>${msg("个人学习、练习及其他非商业用途可免费使用。商业使用、二次发布或提供衍生服务须事先取得作者书面许可。")}</p>
  <button class="licenseLink" aria-haspopup="dialog" aria-controls="licensePanel">${msg("查看使用条款与第三方许可")}</button>
  <h3>${msg("更新记录")}</h3>${releases
    .map(
      (r) => `<section class="release"><b dir="ltr">v${r.version}</b> ${msg(r.title)}
    <ul>${r.changes.map((s) => `<li>${msg(s)}</li>`).join("")}</ul></section>`,
    )
    .join("")}`;
}
function applyPaper() {
  paper.paint();
  document.body.style.setProperty(
    "--paper",
    paperOptions[g.paper] || paperOptions["暖白"],
  );
}
function paperPicker() {
  return `<fieldset class="papers"><legend>${msg("白天谱纸")}</legend><div>${Object.entries(
    paperOptions,
  )
    .map(
      ([name, color]) =>
        `<label><input type="radio" name="paper" data-field="g.paper" value="${name}" ${name === g.paper ? "checked" : ""}><span style="background:${color}"></span>${msg(name)}</label>`,
    )
    .join(
      "",
    )}</div><small>${msg("选择预设会切回纯色谱纸，保留已上传的图片。夜间纯色统一为深灰。")}</small></fieldset>`;
}
let backupView: ReturnType<typeof showBackup> | undefined;
let settingsTop = 0;
function openPanel(name) {
  if (backupView?.working) return;
  if (!timeline.length && ["practice","sections","chords"].includes(name)) return;
  if (
    !score &&
    !["library", "settings", "shortcuts", "usage", "backup", "version", "remove", "about"].includes(name)
  )
    return;
  const fromSettings = name === "usage" || name === "backup" || (name === "shortcuts" && panel.open && page === "settings");
  if (fromSettings && page === "settings") settingsTop = body.scrollTop;
  backupView?.dispose();
  backupView = undefined;
  $("backToSettings").hidden = !fromSettings;
  page = name;
  panel.querySelector("b").textContent = msg(titles[name]);
  let html = "";
  if (name === "library")
    html =
      '<div class="line"><input id="query" dir="auto" placeholder="' + esc(msg("搜索歌曲、文件或艺术家")) + '" value="' +
      esc(search) +
      '">' +
      btn("import", "导入 GP", "primary") +
      '</div><div class="line equalActions libraryFilters">' +
      ["全部", "最近", "收藏", "内置", "导入"]
        .map((x) => btn("filter:" + x, x, filter === x ? "selected" : ""))
        .join("") +
      '</div><div id="list"></div>';
  if (name === "remove")
    html =
      "<p>" +
      esc(removeItem.name) +
      "</p>" +
      row("同时清除播放、混音和练习记录", '<input type="checkbox" id="wipe">') +
      btn("erase", "删除浏览器副本");
  if (name === "version")
    html =
      "<p>" +
      esc(pending.file.name) +
      "</p><p>" + esc(msg("原版 {0} 小节 → 新版 {1} 小节", pending.old.bars, pending.info.bars)) + "</p>" +
      row("继承兼容设置", '<input type="checkbox" checked id="inherit">') +
      '<div class="line equalActions">' + btn("keep", "保留两个版本") +
      btn("replace", "更新原版本", "primary") + "</div>";
  if (name === "about") html = aboutPage();
  if (name === "shortcuts") html = shortcuts.map(([,key,desc])=>'<div class="shortcut"><span>'+msg(desc)+'</span><kbd dir="ltr">'+msg(key)+'</kbd></div>').join("")+
    '<small>'+msg(fromSettings?"Esc 返回设置。":"Esc 关闭弹窗。")+" "+msg("输入、下拉选择或打开弹窗时暂停快捷键。F11 由浏览器控制。")+'</small>';
  if (name === "settings")
    html =
      row("语言", languagePicker(g.language)) +
      row("键盘快捷键", '<button data-page="shortcuts" aria-label="'+esc(msg("查看键位"))+'">'+msg("查看键位")+'</button>') +
      row("显示乐器", check("showStage",!stageHidden())) +
      row("乐谱缩放",sel("g.zoom",zoomOptions,g.zoom)) +
      row("乐器动画跟随声部", check("g.follow", g.follow)) +
      row(
        "切歌时恢复上次选择的音轨",
        check("g.rememberTrack", g.rememberTrack),
      ) +
      row("声音仅播放所选声部", check("g.listen", g.listen)) +
      row("跨轨同步歌词", check("g.lyrics", g.lyrics)) +
      (score ? row("歌词来源",sel("lyricTrack",[[-1,"自动"],...model.tracks.filter(t=>t.lyricEvents.length).map(t=>[t.t.index,t.t.name])],p.lyricTrack)) : "") +
      row("歌词显示",sel("g.lyricRows",[[1,"单行"],[2,"双行 · 预览下一句"]],g.lyricRows)) +
      row("歌词字号",sel("g.lyricSize",[14,16,18,20,24,28,32].map(n=>[n,n+" px"]),g.lyricSize)) +
      "<h3>"+msg("演奏模式")+"</h3>" +
      row("演奏时显示乐器",check("g.liveStage",g.liveStage)) +
      row("演奏时显示歌词",check("g.liveLyrics",g.liveLyrics)) +
      row("演奏时显示波形",check("g.liveWave",g.liveWave)) +
      "<p>"+msg("点击谱面工具栏的 ⛶ 进入演奏模式。轻触空白处唤出控制栏，锁定后点右上角解锁。全屏取决于浏览器支持。")+"</p><h3>"+msg("演奏提示")+"</h3>" +
      row("提前提示演奏文字与音色", check("g.hints", g.hints)) +
      row("和弦显示", sel("g.chords", ["自动", "指法", "实音"], g.chords)) +
      row("构成音辅助", sel("g.tones", ["关闭", "音名", "音程"], g.tones)) +
      "<h3>"+msg("音色库")+"</h3>" +
      row(
        "当前音色库",
        sel(
          "g.font",
          allFonts().map((f) => [f.id, f.name]),
          g.font,
        ),
      ) +
      '<div class="fontActions">' +
      btn("importSF", "导入 SF2 / SF3") +
      btn("retryFont", "重新加载") +
      (customFonts.some((f) => f.id === g.font)
        ? btn("drop:" + g.font, "删除当前音色库")
        : "") +
      "</div><h3>"+msg("谱面与指板")+"</h3>" +
      row("谱面数字字体", sel("g.tabFont", tabFaces, g.tabFont)) +
      row("TAB 数字字号", sel("g.tabSize", [[0, "自动"], ...tabSizes.map(n => [n,n+" px"])], g.tabSize)) +
      row("简谱数字字号", sel("g.numberedSize", [[0, "自动"], ...numberedSizes.map(n => [n,n+" px"])], g.numberedSize)) +
      row("小节号字号", sel("g.barNumberSize", barNumberSizes.map(n => [n,n+" px"]), g.barNumberSize)) +
      '<div id="tabSample" dir="ltr" aria-label="'+esc(msg("TAB 数字预览"))+'">' +
      ["0","3","5","7","10","12","(14)","19","24"].map(n=>"<span>"+n+"</span>").join("") +
      '</div><small id="tabFallback">'+msg("设备缺少 Bahnschrift 时自动使用 Barlow Semi Condensed。")+'</small>' +
      row("显示力度记号",check("g.showDynamics",g.showDynamics ?? scoreShowsDynamics)) +
      '<small>'+msg("默认跟随原谱，修改后适用于所有曲目。仅控制 p、mf、f 等标记，不影响播放力度。")+'</small>' +
      row("斜线音符显示原音",check("g.expandSlashes",g.expandSlashes)) +
      row("展开重复小节（%）",check("g.expandSimiles",g.expandSimiles)) +
      row("跨小节休止符",check("g.multiBarRest",g.multiBarRest)) +
      row("自动 8va / 8vb",sel("g.octaveCount",[[0,"关闭"],[1,"含单音"],[2,"连续 2 音"],[3,"连续 3 音"],[4,"连续 4 音"]],g.octaveCount)) +
      row("八度标记起点",sel("g.octaveLines",[[1,"上／下加一线"],[2,"上／下加二线"],[3,"上／下加三线"]],g.octaveLines)) +
      row("指板音符延留",sel("g.linger",[0,60,90,120,160].map(v=>[v,v?v+" ms":"关闭"]),g.linger)) +
      row("指板演奏技巧动画", check("g.techniques",g.techniques)) +
      '<details><summary>'+msg("指板技巧说明")+'</summary><p class="techHelp">'+msg("← 向低品滑动，→ 向高品滑动，虚线指向目标品位。B 后的数字表示推弦升高的半音数，~ 表示揉弦。")+'<br>'+msg("H 击弦，P 勾弦，Tap 点弦，Slap 拍弦，Pop 勾弹。")+'</p></details>' +
      '<section class="personal"><h3>'+msg("图片背景与谱面个性化")+'</h3>' +
      row("日夜模式跟随系统", check("g.followTheme", g.followTheme)) +
      paperPicker() +
      '<div id="paperSettings"></div>' +
      row("播放线颜色", sel("g.lineColor", ["主题","海蓝","珊瑚","紫罗兰"],g.lineColor)) +
      row("播放线宽度", sel("g.lineWidth", [1,2,3,4,5].map(v=>[v,v+" px"]),g.lineWidth)) +
      '</section>';
  if (name === "practice") html = practice();
  if (name === "mixer") html = mixer();
  if (name === "sections") {
    const currentBar=occurrence(tick).masterBar.index;
    const chapters=chapterList(model,p.chapters,score.masterBars.length);
    const current=chapters.find(c=>c.bar===currentBar);
    html = '<div class="chapterEditor"><label>起始小节<input id="chapterBar" type="number" min="1" max="'+score.masterBars.length+'" value="'+(currentBar+1)+'"></label>'+
      '<label>章节名称<input id="chapterTitle" maxlength="48" placeholder="例如 Solo、Bridge" value="'+esc(current?.label??"")+'"></label>'+
      btn("saveChapter","保存标记","primary")+'</div>'+
      '<div class="chapterTools">'+btn("goBar","跳到小节")+
      ["Intro","Verse","Chorus","Bridge","Solo","Outro"].map(s=>btn("labelChapter:"+s,s)).join("")+'</div>'+
      '<p class="chapterHint">'+(chapters.length?"点击章节跳转，或循环练习这一段。":"原谱未标记章节。可添加标记，或按下方小节范围跳转。")+'</p>'+
      (chapters.length ? performanceMap.runs
        .map(
          (s, i) =>
            '<div class="line">' +
            btn(
              "section:" + s.start,
              runLabel(s) + "　" + isolate((s.bar + 1) + " – " + (s.last + 1)),
              "file",
            ) +
            btn("repeat:" + i, "循环") +
            (s.section?.custom && s.bar===s.section.bar ? btn("clearChapter:"+s.bar,"移除标记"):"")+
            "</div>",
        )
        .join("") : '<div class="chapterGrid">'+timeline.filter((_,i)=>i%8===0).map((mb,i)=>
          btn("section:"+mb.start,"第 "+(mb.masterBar.index+1)+" – "+(timeline[Math.min(i*8+7,timeline.length-1)].masterBar.index+1)+" 小节","file")).join("")+"</div>");
  }
  if (name === "pitch") {
    const strings = model.tracks.filter((t) => t.strings);
    const { low, high } = capoRange(model.tracks);
    const options = Array.from({ length: 25 }, (_, i) => i - 12).filter(
      (n) => p.pitchMode === "仅音频" || (n >= low && n <= high),
    );
    html =
      row("模式", sel("pitchMode", ["仅音频", "变调夹"], p.pitchMode)) +
      row(
        "半音",
        sel(
          "delta",
          options.map((n) => [n, n > 0 ? "+" + n : n]),
          p.delta,
        ),
      ) +
      (p.pitchMode === "变调夹" && low === 0
        ? "<p>"+msg("有弦乐轨的原始夹位为 0 品，无法继续降夹。降调可切换到「仅音频」。")+"</p>"
        : "") +
      strings
        .map(
          (x) =>
            "<p>" +
            esc(
              x.t.name +
                " · " +
                isolate([...x.staff.tuning]
                  .reverse()
                  .map((n) => pitch(n))
                  .join(" ")) +
                " · " + msg("变调夹 {0}", x.staff.capo + tonal()),
            ) +
            "</p>",
        )
        .join("") +
      btn("original", "恢复原调");
  }
  if (name === "chords") html = chordPanel();
  if (name === "library" || name === "settings") {
    if (temporary) html = '<p role="status">'+msg("本机存储受限，本次新增文件与设置仅在当前页面有效。请保留原文件。")+'</p>' + html;
  }
  if (name === "settings") {
    html += `<button class="hostMode"><span>${msg("横屏沉浸")}</span><span>${msg("恢复自动旋转")}</span></button>
      <h3>${msg("本地数据")}</h3><div class="line equalActions"><button id="backup" data-page="backup">${msg("导入 / 导出数据")}</button><button data-page="usage">${msg("本地存储管理")}</button></div>`+installPanel();
  }
  body.innerHTML = html;
  if (!api.player && name === "sections") readOnlyControls();
  $("practiceFooter").hidden = name !== "practice";
  if (name === "practice") syncPractice();
  if (name === "backup") {
    persist();
    body.scrollTop = 0;
    backupView = showBackup(body, value => { restoring = value; });
  }
  if(name==="usage"){
    body.scrollTop=0;
    const root=document.createElement("section");
    body.append(root);
    storageView(root,g.font,async id=>{
      if(!id.startsWith("font:") || id===g.font)throw Error();
      await erase({id},true);await reloadLibrary();
    },()=>openPanel("usage")).catch(()=>root.textContent=msg("无法读取本地存储。"));
  }
  if (name === "settings") {
    paper.mount();
    prepareTabFont();
  }
  if (name === "about" || name === "settings" || name === "shortcuts") body.scrollTop = 0;
  if (fromSettings) $("backToSettings").focus();
  if (name === "library") {
    body.scrollTop = 0;
    $("query").oninput = (e) => {
      search = e.target.value;
      showList();
    };
    showList();
  }
  if (!panel.open) panel.showModal();
}
declare const __notices__: string[];
const licensePanel = $("licensePanel") as HTMLDialogElement;
licensePanel.querySelector("button").onclick = () => licensePanel.close();
licensePanel.onclick = e => { if (e.target === licensePanel) licensePanel.close(); };
function showLicense() {
  const content = licensePanel.querySelector("article");
  // Keep the original licensing text and third-party notices intact.
  content.dir = "ltr";
  content.lang = "zh-CN";
  if (!content.childElementCount) {
    const [terms, ...sources] = __notices__;
    for (const block of terms.trim().split(/\r?\n\r?\n/).slice(1)) {
      const [first, ...rest] = block.split(/\r?\n/);
      if (/^[一二]、/.test(first)) {
        const heading = document.createElement("h3");
        heading.textContent = first;
        content.append(heading);
      } else {
        const p = document.createElement("p");
        if (/^\d+\. | — /.test(first)) {
          const title = document.createElement("b");
          title.textContent = first;
          p.append(title, rest.filter(line => !line.startsWith("https://")).join("").trim());
          for (const url of rest.filter(line => line.startsWith("https://"))) {
            p.append(document.createElement("br"), url);
          }
        } else p.textContent = block.replace(/^[-=]+$/gm, "").trim();
        content.append(p);
      }
    }
    for (const source of sources) {
      const details = document.createElement("details");
      const name = document.createElement("summary");
      name.textContent = source.split("\n")[0].replace(/^—— (licenses\/)?|(?:\.txt)? ——$/g, "");
      const text = document.createElement("pre");
      text.lang = "en";
      text.textContent = source.slice(source.indexOf("\n")).trim();
      details.append(name, text);
      content.append(details);
    }
  }
  licensePanel.showModal();
  content.scrollTop = 0;
}
$("startLoop").onclick = startLoop;
$("exitLoop").onclick = () => {
  if (!p.loop) return;
  const waiting = looping;
  loopKey("l");
  if (waiting && p.b < total) {
    seek(p.b);
    begin(false);
  }
  persist();
  panel.close();
};
$("panelClose").onclick = () => panel.close();
$("backToSettings").onclick = () => {
  const previous = page;
  openPanel("settings");
  body.querySelector('[data-page="' + previous + '"]')?.focus({preventScroll:true});
  body.scrollTop = settingsTop;
};
panel.addEventListener("close",()=>{
  if (!panel.open) {
    pending = null;
    backupView?.dispose();
    backupView = undefined;
  }
});
panel.addEventListener("cancel",e=>{
  if (!$("backToSettings").hidden) {
    e.preventDefault();
    $("backToSettings").click();
  }
});
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-page]");
  if (b) {
    finger = 0;
    if (b.dataset.page === "chords") selectedChordIndex = Number(b.dataset.chordIndex);
    openPanel(b.dataset.page);
  }
  if (e.target === panel && !backupView?.working) panel.close();
});
function startLoop() {
  if (!api.player) return;
  repeatCount = 0;
  if (!p.b) p.b = total;
  if (p.a >= p.b) return warn(msg("终点必须晚于起点"));
  clearTimeout(repeatTimer);
  looping = false;
  api.stop();
  p.loop = true;
  tempo();
  setRange();
  seek(p.a);
  persist();
  panel.close();
  begin();
}
body.onclick = async (e) => {
  if(e.target.closest("#installApp"))return installApp();
  if (e.target.closest(".visitAuthor")) {
    try { await visitAuthor(); }
    catch { e.target.textContent = msg("请在 B 站搜索 UID 5928152"); }
    return;
  }
  if (e.target.closest(".licenseLink")) return showLicense();
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const [cmd, ...rest] = btn.dataset.action.split(":"),
    id = rest.join(":"),
    n = +id,
    x = library.find((y) => y.id === id);
  switch (cmd) {
    case "import":
      $("import").click();
      break;
    case "retryFont":
      await loadFont(allFonts().find((f) => f.id === g.font) || fonts[0], undefined, true);
      break;
    case "importSF":
      $("sf").click();
      break;
    case "drop":
      if (g.font === id) await loadFont(fonts[0]);
      await erase({ id }, true);
      await reloadLibrary();
      openPanel(page);
      break;
    case "filter":
      filter = id;
      openPanel("library");
      break;
    case "star":
      x.star = !x.star;
      save("info" + id, x);
      showList();
      break;
    case "song":
      openSong(x);
      break;
    case "delete":
      removeItem = x;
      openPanel("remove");
      break;
    case "erase": {
      const active = removeItem.id === item?.id;
      if (active) {
        halt();
        persist();
        item = null;
        delete g.last;
        save("livegp", g);
      }
      await erase(removeItem, $("wipe").checked);
      if (active) {
        location.reload();
        return;
      }
      await reloadLibrary();
      openPanel("library");
      break;
    }
    case "keep":
    case "replace": {
      const { file, bytes, old, info, parsed } = pending;
      const newItem = await putFile(
        file,
        bytes,
        "gp:",
        info,
        old,
        $("inherit").checked,
      );
      if (cmd === "replace" && !newItem.bytes && !temporary) {
        if (item?.id === old.id) item = null;
        await erase(old, true);
      }
      pending = null;
      await reloadLibrary();
      openSong(newItem, parsed, bytes);
      break;
    }
    case "labelChapter":
      $("chapterTitle").value=id;
      return;
    case "goBar":
    case "saveChapter":
    case "clearChapter": {
      const index=cmd==="clearChapter"?n:Number($("chapterBar").value)-1;
      const mb=Number.isInteger(index)&&index>=0&&index<score.masterBars.length && measure(index);
      if(!mb)return warn("请填写有效的小节号");
      if(cmd==="goBar"){jump(mb.start);panel.close();return}
      const label=$("chapterTitle").value.trim();
      if(cmd==="saveChapter"&&!label)return warn("请填写章节名称");
      p.chapters??={};
      if(cmd==="clearChapter")delete p.chapters[index];
      else p.chapters[index]=label.slice(0,48);
      performanceMap=visits(timeline,chapterList(model,p.chapters,score.masterBars.length));
      persist();
      drawSections();
      refresh(true);
      openPanel("sections");
      return;
    }
    case "section":
      jump(n);
      panel.close();
      break;
    case "repeat":
      p.a = performanceMap.runs[n].start;
      p.b = performanceMap.runs[n].end;
      startLoop();
      break;
    case "solo":
    case "mute":
      mix(n)[cmd] = !mix(n)[cmd];
      btn.classList.toggle("selected");
      btn.setAttribute("aria-pressed", String(mix(n)[cmd]));
      p.mode = $("mode").value = "全曲";
      mixAudio();
      break;
    case "reset":
      p.mix = {};
      p.mode = $("mode").value = "全曲";
      render(true);
      openPanel(page);
      break;
    case "original":
      p.delta = 0;
      render(true);
      openPanel(page);
      break;
    case "left":
      finger = Math.max(0, finger - 1);
      openPanel(page);
      break;
    case "right":
      finger++;
      openPanel(page);
      break;
    case "speed":
      p.speed = n;
      body.querySelector('[data-field="speed"]').value = String(n);
      tempo();
      syncPractice();
      refresh(true);
      break;
    case "clear": {
      const position = tick;
      capture = "";
      p.a = 0;
      p.b = p.loop ? total : 0;
      setRange();
      if (p.loop && !looping) seek(position);
      openPanel(page);
      break;
    }
    case "pickA":
    case "pickB":
      capture = cmd === "pickA" ? "a" : "b";
      panel.close();
      warn(msg(capture === "a" ? "请点击谱面选择循环起点" : "请点击谱面选择循环终点"));
      break;
  }
  persist();
};
body.addEventListener("input", (event) => {
  const field = event.target as HTMLInputElement;
  if (field.dataset.field === "metro") {
    p.metro=+field.value;
    tempo();
    $("metroLevel").textContent=p.metro+"%";
    body.querySelector('[data-field="metroOn"]').checked=p.metro>0;
    return;
  }
  if (field.dataset.field !== "g.volume") return;
  g.volume = +field.value;
  $("masterLevel").textContent = g.volume + "%";
  setMasterVolume();
});
async function changeLanguage(choice = g.language) {
  try {
    if (!await setLocale(choice)) return;
  } catch (error) {
    if ($("language")) $("language").value = g.language;
    warn(msg("加载失败 · {0}",error.message));
    return;
  }
  g.language = choice;
  persist();
  translateShell();
  if (loading) {
    $("empty").textContent = msg("正在读取 {0}", loading);
    checkReady();
  } else if (waiting) $("play").title = msg("正在加载音色库");
  stageVisibility();
  concert.update();
  $("layout").textContent = msg(g.layout ? "横向" : "纵向");
  if (score && tr) {
    trackOptions();
    notationOptions();
    updatePracticeTitle();
    updateRound();
    drawSections();
    backing.translate();
    refresh(true);
  } else if (!loading) {
    $("empty").textContent = msg("从曲库导入 Guitar Pro 乐谱");
  }
  if (!api.player) readOnlyControls();
  if (panel.open && page === "settings") {
    const top = body.scrollTop;
    openPanel(page);
    $("language").focus({preventScroll:true});
    body.scrollTop = top;
  }
}
// Defer OS language changes while editing a form or restoring a backup.
function followBrowserLanguage() {
  if (g.language !== "auto") return;
  const busy = document.querySelector("dialog[open]:not(#panel)") || (panel.open && page !== "settings" && panel);
  if (busy) busy.addEventListener("close",followBrowserLanguage,{once:true});
  else changeLanguage();
}
window.addEventListener("languagechange",followBrowserLanguage);
body.onchange = (e) => {
  const el = e.target,
    field = el.dataset.field;
  if (!field) return;
  if (field === "g.language") {
    changeLanguage(preference(el.value));
    return;
  }
  if (field==="showStage") { $("stageToggle").click(); return; }
  if (field === "g.followTheme") {
    g.followTheme = el.checked;
    syncSystemTheme();
    persist();
    return;
  }
  if (field==="metroOn") {
    metronome(el.checked);
    body.querySelector('[data-field="metro"]').value=String(p.metro);
    $("metroLevel").textContent=p.metro+"%";
    syncPractice();
    return;
  }
  if (field === "g.font") {
    fontSelection++;
    el.disabled = true;
    loadFont(allFonts().find((f) => f.id === el.value)).finally(() => {
      if (panel.open && page === "settings") {
        const top = body.scrollTop;
        openPanel(page);
        body.scrollTop = top;
      }
    });
    return;
  }
  const [kind, i, key, j] = field.split("."),
    obj = kind === "m" ? mix(+i) : kind === "g" ? g : p,
    k = kind === "m" ? key : kind === "g" ? i : kind;
  let v: any = el.type === "checkbox" ? el.checked : el.value;
  if (
    typeof obj[k] === "number" ||
    ["start", "end", "replace", "lock"].includes(k)
  )
    v = Number(v);
  if (el.type === "number") {
    if (!el.checkValidity() || !el.value) {
      openPanel(page);
      return;
    }
  }
  if (["start", "end", "passA", "passB"].includes(k)) {
    const mb = k.startsWith("pass") ? timeline[+v] : measure(v - 1);
    if (!mb) {
      warn(msg("该小节不在实际播放顺序内"));
      openPanel(page);
      return;
    }
    const a = k === "start" || k === "passA";
    if (a) p.a = mb.start;
    else p.b = mb.end;
    const pass = a ? "passA" : "passB";
    $(pass).innerHTML = passSelector(pass, mb);
    if (looping) halt();
    p.loop = false;
    setRange();
  } else if (k === "replace") {
    const key = model.tracks[i].sounds[j]?.id ?? "default";
    if (el.value === "") delete obj.replace[key];
    else obj.replace[key] = v;
  } else if (k === "lock") {
    obj.lock = el.value === "" ? null : v;
    obj.policy = obj.lock == null ? "原谱" : "整轨锁定";
    const details = el.closest("details");
    details.querySelector("summary").textContent =
      soundSummary(obj.policy);
    details.querySelector('[data-field$=".policy"]').value = obj.policy;
  } else obj[k] = v;
  if (k === "policy" && v === "整轨锁定" && obj.lock == null) {
    const track = model.tracks[i],
      sound = current(track.performanceSounds, tick);
    obj.lock = patchId(
      presetFor(presets, track, { policy: "原谱" }, sound).preset,
    );
  }
  if (kind === "g" && k === "volume") $("masterLevel").textContent = v + "%";
  if (kind === "m" && k === "volume") {
    obj.volumeEdited = true;
    el.nextElementSibling.textContent = v + "%";
  }
  if (k === "pitchMode") p.delta = 0;
  if (k==="liveStage" || k==="liveWave") repaintStage();
  if (k==="lyricTrack") rebuildLyrics();
  if (
    ["pan", "policy", "lock", "replace", "delta", "pitchMode"].includes(k) ||
    (k === "listen" && p.voice >= 0)
  )
    render(true);
  if (k === "paper") {
    g.useImage = false;
    paper.mount();
  }
  if (["paper","lineWidth","lineColor"].includes(k)) applyPaper();
  if (k === "zoom") quickZoom.value = String(g.zoom);
  if (k === "numberedSize" && numbered()) render();
  if (k === "tabFont" || k === "tabSize" || k === "barNumberSize") {
    prepareTabFont().then(() => {
      if (k !== "tabSize" || (tr?.strings && g.view !== 2)) render();
    });
  }
  if (["zoom","octaveCount","octaveLines","expandSlashes","showDynamics","multiBarRest"].includes(k)) render();
  if (k === "expandSimiles") render(true);
  if (k === "pitchMode" || k === "delta") openPanel(page);
  if (k === "policy") {
    const top = body.scrollTop;
    openPanel(page);
    body.querySelectorAll("details")[i].open = true;
    body.scrollTop = top;
  }
  if (score) {
    if (page === "practice") {
      syncPractice();
      tempo();
      setRange();
    }
    if (page === "mixer") mixAudio();
    refresh(true);
  }
  persist();
};
for (const id of ["import", "sf"])
  $(id).onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const selection = id === "sf" ? ++fontSelection : ++scoreChoice;
    try {
      const cap=await capacity();
      if(cap && cap.free<file.size+10485760)warn(msg("可用空间较少，导入后可能无法保存，请及时备份"));
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id === "sf") {
        if (selection !== fontSelection) return;
        if (String.fromCharCode(...bytes.slice(8, 12)) !== "sfbk")
          return warn(msg("不支持的音色库格式"));
        let list: Preset[];
        try {
          list = readPresets(bytes);
        } catch {
          return warn(msg("音色库损坏或没有可用预设，继续使用当前音色库"));
        }
        const f = await putFile(file, bytes, "font:");
        await reloadLibrary();
        if (selection !== fontSelection) return;
        await loadFont(f, {bytes, list});
        if (selection === fontSelection && panel.open && page === "settings") {
          const top = body.scrollTop;
          openPanel("settings");
          body.scrollTop = top;
        }
        return;
      }
      if (selection !== scoreChoice) return;
      const parsed = await parse(bytes, () => selection === scoreChoice);
      if (selection !== scoreChoice) return;
      const info = describe(parsed);
      const versions = library.filter((x) => !x.url && x.name === file.name);
      const old = versions.find((x) => x.id === item?.id) || versions[0];
      if (old) {
        for (const version of versions) {
          if (version.size !== file.size) continue;
          const original = await read(version);
          if (selection !== scoreChoice) return;
          if (
            original?.length === bytes.length &&
            bytes.every((v, i) => original[i] === v)
          )
            return openSong(version, parsed, bytes);
        }
        pending = { old, file, bytes, parsed, info };
        openPanel("version");
        return;
      }
      const f = await putFile(file, bytes, "gp:", info);
      await reloadLibrary();
      if (selection === scoreChoice) openSong(f, parsed, bytes);
    } catch (e) {
      fail(e);
    }
  };
function bootstrap() {
  if(mytabs){
    if(!library.some(x=>x.id===mytabs.entry.id))library.unshift(mytabs.entry);
    const back=$("mytabsReturn");
    back.hidden=false;
    back.onclick=()=>{halt();persist();mytabs.returnLibrary(item?.id===mytabs.entry.id?p.track:mytabs.track)};
    const overview=$("mytabsOverview");
    overview.hidden=false;
    overview.onclick=()=>{halt();persist();mytabs.returnTo(item?.id===mytabs.entry.id?p.track:mytabs.track,item?.id===mytabs.entry.id?tick:mytabs.tick)};
  }
  if (!g.fontMigration040) {
    if (g.font === "sf:GeneralUser GS v1_471.sf2") g.font = fonts[0]?.id;
    g.fontMigration040 = true;
  }
  const first =
    (mytabs && library.find(x=>x.id===mytabs.entry.id)) ||
    library.find((x) => x.id === g.last) ||
    library.find((x) => x.id === "song:" + __initialSong__) ||
    library[0];
  const opening = first ? openSong(first) : undefined;
  const bank = loadFont(allFonts().find((f) => f.id === g.font) || fonts[0]);
  Promise.allSettled([opening,bank]).then(initialMediaReady);
  if (!first) {
    $("empty").textContent = msg("从曲库导入 Guitar Pro 乐谱");
    openPanel("library");
  }
}
Promise.all([reloadLibrary(), prepareTabFont()]).then(bootstrap);

