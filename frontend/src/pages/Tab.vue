<script>
import {
    ActionBuffer,
    baseURL,
    checkFetch,
    connectSocketIO,
    convertAlphaTexSyncPoint,
    findPreferredTrack,
    generalError,
    getInstrumentName,
    getSetting,
    releaseWakeLock,
    requestWakeLock,
} from "../app.js";
import { defineComponent } from "vue";
import { BDropdown, BDropdownDivider, BDropdownItem } from "bootstrap-vue-next";
import { notify } from "@kyvg/vue3-notification";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { isLoggedIn } from "../auth-client.js";
import { getKeySignature } from "../util.ts";
import { countIn } from "../count-in.ts";
import { setupSelection } from "../selection.ts";
import { difficultyTier, difficultyLabel, difficultyTitle } from "../difficulty.js";
import { songZh, artistZh } from "../media.js";
import { activeSkin, fullPalette, applySkinToDocument, isLightPalette } from "../skins.ts";
import SkinManager from "../components/SkinManager.vue";
import NoelArt from "../components/NoelArt.vue";

import { entry, beginEntry, endEntry } from "./scoreEntry.ts";
import { applyGuitarPitch } from "./guitarPitch.mjs";
const alphaTab = await import("@coderline/alphatab");
function readPitchMode(){
    try{
        const mode=localStorage.getItem("mytabs.guitarPitch");
        if(["natural","score","native"].includes(mode))return mode;
    }catch{}
    return "natural";
}
const { ScrollMode, StaveProfile } = alphaTab;

const speedActionBuffer = new ActionBuffer(1000);
const syncOffsetYoutubeActionBuffer = new ActionBuffer(200);
const syncOffsetAudioActionBuffer = new ActionBuffer(200);
// Relative gains keep manual levels intact. Apply to the complete score, not the layout.
const FOCUS_LEAD_GAIN = 1.20;
const FOCUS_BACKING_GAIN = 0.45;

export default defineComponent({
    /**
     * @type {SocketIOClient.Socket}
     */
    socket: null,

    /**
     * @type {alphaTab.AlphaTabApi}
     */
    api: null,

    audioHandler: null,

    alphaTabYoutubeHandler: null,

    youtubePlayer: null,

    components: { FontAwesomeIcon, BDropdownDivider, BDropdownItem, BDropdown, SkinManager, NoelArt },
    emits: ["setFixedHeader"],
    data() {
        return {
            isLoggedIn: false,
            title: "",
            artist: "",
            youtube: {},
            tabID: -1,
            tracks: [],
            switchingTrack: null,
            zoomSteps: window.myTabsNav?.zoomSteps || [100],
            pageZoom:100,
            showTrackList: false,
            showOtherTracks: true,
            showAudioList: false,
            tab: {},
            playing: false,
            enableCountIn: false,
            enableMetronome: false,
            isCountingIn: false,
            seekDownBeat: null,
            enableBackingTrack: true,
            isLooping: false,
            speed: 100, masterMuted:false, restoreVolume:1, seekPreview:null, draggingSeek:false,
            ready: false,
            entering: true,
            selectedTrack: 0,
            soloTrackID: -1,
            muteTrackList: {},
            trackVolume: {},
            playingTracks: {},
            currentAudio: "synth",
            pitchMode: readPitchMode(),
            pitchBusy: false,
            pitchWarning: "",
            youtubeList: [],
            audioList: [],
            audio: {},
            scrollMode: ScrollMode.Continuous,
            keySignature: "",
            playbackRange: null,
            savedPlaybackRange: null,
            playbackRangeRestoreTimer: undefined,
            selectionController: null,

            keyEvents: (e) => {
                if (this.entering || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || e.defaultPrevented) return;
                // Do not handle these tagName, because the only input is sync point, it is weird when play space to test the sync point
                // It will type a space in the input instead of playing the music
                // element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.isContentEditable

                const el = e.target;
                const tag = el && el.tagName;
                if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el && el.isContentEditable)) {
                    return;
                }

                // 桌面版新增快捷键（Esc / F 与 Ctrl 组合由 preload 处理）
                if (e.shiftKey && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
                    e.preventDefault();
                    this.moveToBar(e.code === "ArrowLeft" ? -5 : 5);
                    return;
                } else if (e.code === "KeyT") {
                    e.preventDefault();
                    this.showTrackList = !this.showTrackList;
                    if (this.showTrackList) {
                        this.showAudioList = false;
                    }
                    return;
                } else if (e.code === "KeyM") {
                    e.preventDefault();
                    this.toggleMaster();
                    return;
                } else if (e.code === "Home" || e.code === "KeyR") {
                    e.preventDefault();
                    if (e.shiftKey) this.playFromHighlightedRange();
                    else this.resetTransport(true);
                    return;
                } else if (e.code === "KeyX") {
                    e.preventDefault();
                    this.resetTransport(false);
                    return;
                } else if (["BracketLeft","BracketRight","Minus","Equal"].includes(e.code)) {
                    e.preventDefault();
                    this.speed += ["Minus","BracketLeft"].includes(e.code) ? -5 : 5;
                    return;
                } else if (/^Digit[1-9]$/.test(e.code)) {
                    const track=this.tracks[Number(e.code.slice(-1))-1];
                    if (track) { e.preventDefault(); this.toggleSolo(track.id); }
                    return;
                }

                if (e.code === "Space") {
                    e.preventDefault();
                    this.playPause();
                } else if (e.code === "ArrowLeft") {
                    e.preventDefault();
                    this.moveToBar(-1);
                } else if (e.code === "ArrowRight") {
                    e.preventDefault();
                    this.moveToBar(1);
                } else if (e.code === "ArrowUp") {
                    e.preventDefault();
                    const result = this.playFromHighlightedRange();

                    // Also act as the key S if not highlighted
                    if (!result) {
                        this.playFromFirstBarContainingNotes(-2);
                    }
                } else if (e.code === "KeyS") {
                    e.preventDefault();
                    this.playFromFirstBarContainingNotes(-2);
                }
            },
            setting: {},
            simpleSyncSecond: -1,
            toolbarAutoHide: false,
            isInitializingAudio: false, // Flag to prevent sync point clearing during audio init
            scoreSkinOpen: false,
            liveBeatBox: null,
            _followForceOnSync: false,
            liveBar: 0,
            liveBeatNumber: 0,
            transportTick: 0,
            transportEndTick: 0,
            transportTickText: "0:00",
            transportEndText: "0:00",
        };
    },
    computed: {
        animatedCursor() {
            return this.setting.cursor === "animated" || this.setting.scrollMode === ScrollMode.Smooth;
        },
        scoreSkin() {
            return activeSkin("score");
        },
        scoreSkinId() {
            return this.scoreSkin.id;
        },
        skinPalette() {
            return fullPalette(this.scoreSkin);
        },
        currentTrack() {
            return this.tracks.find((track) => track.id === this.selectedTrack) || this.tracks[0] || null;
        },
        otherTracks() {
            return this.tracks.filter(track => track.id !== this.selectedTrack);
        },
        focusMixActive() {
            return this.playing && this.currentAudio === "synth" && this.soloTrackID === -1
                && this.tracks.length > 1 && !this.muteTrackList[this.selectedTrack]
                && Number(this.trackVolume[this.selectedTrack] ?? 100) > 0;
        },
        focusLeadPercent() { return Math.round(FOCUS_LEAD_GAIN * 100); },
        focusDuckPercent() { return Math.round(FOCUS_BACKING_GAIN * 100); },
        voiceIsAudible() {
            if (this.currentAudio === "synth" && this.trackVolume[this.selectedTrack] === 0) return false;
            if (this.soloTrackID !== -1) return this.selectedTrack === this.soloTrackID;
            return !this.muteTrackList[this.selectedTrack];
        },
        voiceIsSounding() {
            return this.playing && !!this.playingTracks[this.selectedTrack] && this.voiceIsAudible;
        },
        voiceStatus() {
            if (!this.ready) return "正在载入乐谱…";
            if (!this.playing) return this.playbackRange ? "已选练习片段 · 空格开始" : "准备就绪 · 空格播放";
            if (!this.voiceIsAudible) return "当前声部已静音 · 仅查看谱面";
            if (this.voiceIsSounding) return "正在发声 · 高亮当前拍点";
            return "当前查看 · 等待声部起音";
        },
        progressPercent() {
            const end = Number(this.transportEndTick || 0);
            if (!end) return 0;
            return Math.max(0, Math.min(100, (Number(this.transportTick || 0) / end) * 100));
        },
        barCount() {
            // Keep the total in our reactive track list. The alphaTab API instance
            // is intentionally not a reactive dependency for Vue.
            return this.tracks.find((track) => track.id === this.selectedTrack)?.bars
                || this.tracks[0]?.bars
                || 0;
        },

        syncMethod() {
            if (this.currentAudio.startsWith("youtube-")) {
                return this.youtube.syncMethod;
            } else if (this.currentAudio.startsWith("audio-")) {
                return this.audio.syncMethod;
            } else {
                return undefined;
            }
        },
    },

    watch: {
        scoreSkinId(newId, oldId) {
            if (newId !== oldId && this.ready) {
                this._scoreSkinNeedsReload = true;
            }
        },
        async simpleSyncSecond(newVal, oldVal) {
            if (!this.api) {
                return;
            }

            // Skip if we're in the middle of initializing audio to prevent clearing sync points
            if (this.isInitializingAudio) {
                console.log("Skipping simpleSyncSecond watcher during audio initialization");
                return;
            }

            let obj;

            if (this.currentAudio.startsWith("youtube-")) {
                if (!this.youtube) {
                    return;
                }
                obj = this.youtube;
            } else if (this.currentAudio.startsWith("audio-")) {
                if (!this.audio) {
                    return;
                }
                obj = this.audio;
            }

            if (!obj || !Number.isFinite(newVal)) return;
            this.pause();

            obj.simpleSync = this.simpleSyncSecond * 1000;

            // Bug? If change to EnabledExternalMedia, andthis.api.updateSettings(), this sync point can not be applied correctly.
            // So it must change to EnabledSynthesizer first, then change to EnabledExternalMedia
            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
            this.api.updateSettings();

            this.simpleSync(obj.simpleSync);

            // Restore
            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledExternalMedia;
            this.api.updateSettings();

            // Save
            if (this.currentAudio.startsWith("youtube-")) {
                this.api.player.output.handler = this.alphaTabYoutubeHandler;
                syncOffsetYoutubeActionBuffer.run(() => {
                    if (oldVal !== -1) {
                        this.saveYoutube();
                    }
                });
            } else {
                this.api.player.output.handler = this.audioHandler;
                syncOffsetAudioActionBuffer.run(() => {
                    if (oldVal !== -1) {
                        this.saveAudio();
                    }
                });
            }
        },

        "youtube.simpleSync"() {
            if (!this.api || !this.youtube) {
                return;
            }
            this.simpleSyncSecond = parseFloat((this.youtube.simpleSync / 1000).toFixed(2));
        },

        "audio.simpleSync"() {
            if (!this.api || !this.audio) {
                return;
            }
            this.simpleSyncSecond = parseFloat((this.audio.simpleSync / 1000).toFixed(2));
        },

        playing() {
            if (!this.api) {
                return;
            }

            if (this.playing) {
                // The score sits in a fixed-height stage on this page, with the
                // voice deck and top bar always visible. alphaTab's window scroll
                // would jump the page down and hide those controls mid-playback.
                // The live beat frame and horizontal follow each handle their own
                // viewport, so keep alphaTab's page scrolling off in every mode.
                this.api.settings.player.scrollMode = ScrollMode.Off;
                this.api.updateSettings();
                // Switch the audible balance before the first note starts.
                this.applyFocusMix();

                // alphaTab only supports count-in natively for the synthesizer player.
                // For external audio sources, play a custom Web Audio count-in first.
                if (this.enableCountIn && this.needsCustomCountIn()) {
                    this.startExternalCountIn();
                } else {
                    this.api.play();
                }

                this.startLiveBeatFrameLoop();
                requestWakeLock();
            } else {
                this.stopLiveBeatFrameLoop();
                this._followScrollGuardUntil = 0;
                countIn.cancel();
                this.isCountingIn = false;
                this.api.pause();
                releaseWakeLock();
                // Paused practice is a neutral mix again: every voice returns
                // to the level chosen on its own volume slider.
                this.applyFocusMix();
                // Keep the viewed voice's frame parked on its current beat
                // while paused, instead of dropping the highlight completely.
                this.scheduleStaticBeatSync();
            }

        },

        enableCountIn() {
            if (!this.api) {
                return;
            }
            this.applyCountInVolume();
            this.setConfig("enableCountIn", this.enableCountIn);
        },

        enableMetronome() {
            if (!this.api) {
                return;
            }
            if (this.enableMetronome) {
                this.api.metronomeVolume = 1;
            } else {
                this.api.metronomeVolume = 0;
            }
            this.setConfig("enableMetronome", this.enableMetronome);
        },

        isLooping() {
            if (!this.api) {
                return;
            }
            this.api.isLooping = this.isLooping;
            this.setConfig("isLooping", this.isLooping);
        },

        speed(newVal) {
            if (!this.api) {
                return;
            }
            console.log("Speed changed to:", newVal);

            const speed = this.validSpeed(newVal);
            if (newVal !== speed) { this.speed = speed; return; }

            const player = this.api;
            if (this.entering) {
                player.playbackSpeed = speed / 100;
                return;
            }
            speedActionBuffer.run(() => {
                if (this.api !== player) return;
                this.api.playbackSpeed = parseFloat((speed / 100).toFixed(2));
                this.setConfig("speed", speed);
            });
        },

        // Switch Audio Source
        async currentAudio() {
            console.log("Switching audio to:", this.currentAudio);

            if (!this.api) {
                return;
            }

            // alphaTab's native count-in only works on the synthesizer player, so reset
            // its volume here to avoid a silent count-in running on external media.
            this.applyCountInVolume();

            // Save the playback range before switching audio source.
            const range = this.api.playbackRange;
            if (range) {
                this.savedPlaybackRange = { startTick: range.startTick, endTick: range.endTick };
            }

            this.api.player.masterVolume = this.masterMuted ? 0 : this.restoreVolume;

            if (this.currentAudio === "synth") {
                await this.initSynth();
            } else if (this.currentAudio === "backingTrack") {
                this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledBackingTrack;
                this.api.updateSettings();
                this.pause();
            } else if (this.currentAudio.startsWith("youtube-")) {
                const videoID = this.currentAudio.substring(8);
                await this.initYoutube(videoID);
            } else if (this.currentAudio.startsWith("audio-")) {
                const filename = this.currentAudio.substring(6);
                await this.initAudio(filename);
            } else if (this.currentAudio === "none") {
                // Workaround: alphaTab.PlayerMode.Disabled is not working, so just mute the volume
                this.api.player.masterVolume = 0;
                this.pause();
            } else {
                // Unknown audio source, fallback to synth
                await this.initSynth();
                notify({
                    type: "error",
                    title: "Error",
                    text: "Unknown audio source, fallback to synth.",
                });
                return;
            }

            if (!this.api) return;
            this.api.masterVolume = this.masterMuted || this.currentAudio === "none" ? 0 : this.restoreVolume;
            this.setConfig("audio", this.currentAudio);
        },
    },

    async mounted() {
        this.tabID = this.$route.params.id;
        this.startEntry();
        this._cancelKey = e => {
            if (this.entering && !e.repeat && e.key === "Escape") {
                e.preventDefault();
                this.cancelLoad();
            }
        };
        window.addEventListener("keydown",this._cancelKey);
        try { this.isLoggedIn = await isLoggedIn(); }
        catch { this.failEntry("无法读取登录状态"); return; }
        if (this._loadStop.signal.aborted) return;
        applySkinToDocument("score");
        this.setting = getSetting();
        this.toolbarHidden = this.setting.toolbarAutoHide;
        const urlParams = new URLSearchParams(window.location.search);

        try {
            // Override trackID if provided in URL
            const trackParam = urlParams.get("track");
            if (trackParam) {
                const id = parseInt(trackParam);
                if (!isNaN(id)) {
                    this.setConfig("trackID", id);
                }
            }

            // Override audio source if provided in URL
            const audioParam = urlParams.get("audio");
            if (audioParam) {
                this.setConfig("audio", audioParam);
            }

            const trackID = this.getConfig("trackID", -1);

            // Load the AlphaTab
            await this.load(trackID);
            if(this._loadStop.signal.aborted || !this.ready)return;

            window.addEventListener("keydown", this.keyEvents);

            // Close open lists when clicking outside
            this._onDocumentClick = (e) => {
                try {
                    // Track list
                    if (this.showTrackList) {
                        const sel = this.$refs.trackSelector;
                        const list = this.$refs.trackList;
                        if (!sel.contains(e.target) && !list.contains(e.target)) {
                            this.showTrackList = false;
                        }
                    }

                    // Audio list
                    if (this.showAudioList) {
                        const sel = this.$refs.audioSelector;
                        const list = this.$refs.audioList;
                        if (!sel.contains(e.target) && !list.contains(e.target)) {
                            this.showAudioList = false;
                        }
                    }
                } catch (err) {
                    console.error(err);
                }
            };
            window.addEventListener("click", this._onDocumentClick);
        } catch (e) {
            this.failEntry("无法打开谱面，请检查文件或本地服务", e);
            return;
        }finally{clearTimeout(this._pendingTimeout)}
        if(!this._loadStop.signal.aborted)await this.initSocketIO();
        console.log("Mounted");
    },
    beforeUnmount() {
        endEntry(this.cancelLoad);
        this._loadStop?.abort();
        clearTimeout(this._pendingTimeout);
        window.removeEventListener("keydown",this._cancelKey);
        this.destroyContainer();
        window.removeEventListener("keydown", this.keyEvents);

        if (this._onDocumentClick) {
            window.removeEventListener("click", this._onDocumentClick);
            this._onDocumentClick = undefined;
        }

        this.socket?.disconnect();
    },
    methods: {
        choosePageZoom(event) {
            const n=Number(event.target.value);
            if(this.zoomSteps.includes(n))window.myTabsNav?.selectZoom(n);
        },
        startEntry() {
            this.entering = true;
            this._loadStop?.abort();
            this._loadStop = new AbortController();
            beginEntry(this.tabID, this.cancelLoad, this.tab.title, this.tab.artist);
            entry.stage = 1;
            clearTimeout(this._pendingTimeout);
            this._pendingTimeout = setTimeout(() => {
                this.failEntry(entry.stage === 3 ? "音频加载超时，请检查音源" : "谱面加载超时，请重试");
            }, 90000);
        },
        failEntry(message, error) {
            if (this._loadStop.signal.aborted || entry.cancel !== this.cancelLoad) return;
            if (error) console.error("无法载入谱面", error);
            entry.problem = message;
            clearTimeout(this._pendingTimeout);
            this._loadStop.abort();
            this.destroyContainer();
        },
        cancelLoad(){
            clearTimeout(this._pendingTimeout);
            this._loadStop.abort();
            this.$router.replace(window.isDemo ? "/settings" : "/");
        },
        fmt(n) { return Number(n || 0).toFixed(2); },


        /** 声部卡片上的音色名。优先用中文，让界面读起来统一。 */
        trackSoundLabel(track) {
            if (!track) return "声部";
            const program = Number(track.program ?? 0);
            const raw = String(track.instrument || "");
            const signature = `${track.name || ""} ${raw}`;
            if (track.isPercussion || /drum|percussion|鼓/i.test(signature)) return "鼓组";
            if (program === 0 || /\bpiano\b|钢琴/i.test(signature)) return "钢琴";
            const names = {
                1: "亮音钢琴", 2: "电钢琴", 4: "电钢琴", 5: "电钢琴", 6: "羽管键琴", 16: "风琴", 19: "教堂风琴", 21: "手风琴",
                24: "尼龙弦吉他", 25: "钢弦木吉他", 26: "爵士电吉他", 27: "清音电吉他", 28: "闷音电吉他",
                29: "过载电吉他", 30: "失真电吉他", 31: "吉他泛音",
                32: "原声贝斯", 33: "指弹电贝斯", 34: "拨片电贝斯", 35: "无品贝斯", 36: "击弦贝斯", 37: "击弦贝斯", 38: "合成贝斯", 39: "合成贝斯",
                40: "小提琴", 41: "中提琴", 42: "大提琴", 43: "低音提琴", 48: "弦乐合奏", 49: "弦乐合奏", 50: "弦乐合奏",
                52: "人声合唱", 53: "人声合唱", 56: "小号", 57: "长号", 58: "大号", 60: "圆号", 61: "铜管组",
                65: "中音萨克斯", 66: "次中音萨克斯", 68: "双簧管", 70: "巴松管", 71: "单簧管", 73: "长笛", 74: "竖笛",
            };
            return names[program] || raw || "声部";
        },

        initialTrack(tracks, requested) {
            const saved = tracks.find(track => track.index === Number(requested));
            if (saved) return saved;
            const preferred = this.setting.preferredInstrument;
            const match = preferred && findPreferredTrack(tracks, preferred);
            const melodic = tracks.filter(t => !t.isPercussion && !t.playbackInfo?.isPercussion && !t.staves?.some(s => s.isPercussion));
            const guitars = melodic.filter(t => t.playbackInfo.program >= 24 && t.playbackInfo.program <= 31);
            return match || guitars.find(t => /lead|solo|主奏|主音/i.test(t.name)) || guitars[0] || melodic[0] || tracks[0];
        },

        async changePitchMode(mode) {
            const api=this.api;
            if(!api?.score || !this.ready || this.currentAudio!=="synth" || this.pitchBusy || mode===this.pitchMode)return;
            const old=this.pitchMode;
            this.pitchBusy=true;
            this.pitchWarning="";
            const tick=api.tickPosition;
            const range=api.playbackRange;
            const speed=api.playbackSpeed;
            this.pause();
            await this.$nextTick();
            if(this.api!==api)return;
            this.pitchMode=mode;
            const finish=()=>{
                if(!this.pitchBusy || this.api!==api)return;
                clearTimeout(this._pitchTimer);
                this._pitchOff?.();
                this.pitchBusy=false;
                if(range)api.playbackRange=range;
                if(Number.isFinite(speed))api.playbackSpeed=speed;
                if(Number.isFinite(tick))api.tickPosition=tick;
                for(const track of api.score.tracks){
                    if(this.muteTrackList[track.index])api.changeTrackMute([track],true);
                }
                this.applyFocusMix();
                try{localStorage.setItem("mytabs.guitarPitch",this.pitchMode)}
                catch{this.pitchWarning="本次切换已生效，偏好未能保存。"}
            };
            // Ignore the previous load, replayed synchronously on registration.
            let armed=false;
            this._pitchOff=api.midiLoaded.on(()=>{if(armed)finish()});
            armed=true;
            this._pitchTimer=setTimeout(()=>{
                this._pitchOff?.();
                this.pitchBusy=false;
                this.pitchMode=old;
                this.pitchWarning="音源加载超时，请重新打开谱面。";
            },12000);
            try{api.loadMidiForScore()}
            catch{
                clearTimeout(this._pitchTimer);
                this._pitchOff?.();
                this.pitchMode=old;
                this.pitchBusy=false;
                this.pitchWarning="切换失败，已保留上次设置。";
            }
        },

        difficultyTier,
        difficultyLabel,
        difficultyTitle,

        zhLine() {
            return [songZh(this.tab.title), artistZh(this.tab.artist || "")].filter(Boolean).join(" · ");
        },

        async load(trackID) {
            if (this.api) {
                this.destroyContainer();
            }

            const res = await fetch(baseURL + `/api/tab/${this.tabID}`, {
                signal:this._loadStop.signal, credentials: "include",
            });

            try {
                await checkFetch(res);
            } catch (e) {
                if (e.message === "Not logged in") {
                    this.$router.push("/login");
                    return;
                } else {
                    throw e;
                }
            }

            const data = await res.json();
            if (data.tab) {
                this._loadStop.signal.throwIfAborted();
                this.tab = data.tab;
                entry.title ||= data.tab.title;
                entry.artist ||= data.tab.artist;
                this.youtubeList = data.youtubeList;
                this.audioList = data.audioList;
            }

            if(!data.tab)throw Error("找不到谱面");
            const tempToken = await this.getTempToken();
            this._loadStop.signal.throwIfAborted();

            // Requested trackID may be invalid, so we need to get the actual trackID used
            trackID = await this.initContainer(tempToken, trackID);

            this._loadStop.signal.throwIfAborted();
            this.setConfig("trackID", trackID);
            clearTimeout(this._pendingTimeout);
            this.entering = false;
            endEntry(this.cancelLoad);
        },

        countIn() {
            this.enableCountIn = !this.enableCountIn;
        },

        metronome() {
            this.enableMetronome = !this.enableMetronome;
        },

        loop() {
            this.isLooping = !this.isLooping;
        },

        validSpeed(value) {
            return Number.isFinite(value) ? Math.min(400,Math.max(20,Math.round(value))) : 100;
        },
        toggleMaster() {
            if (!this.api || this.currentAudio === "none") return;
            if (!this.masterMuted && this.api.masterVolume > 0) this.restoreVolume=this.api.masterVolume;
            this.masterMuted=!this.masterMuted;
            this.api.masterVolume=this.masterMuted ? 0 : this.restoreVolume;
        },
        clearPracticeRange() {
            this.savedPlaybackRange=null;
            clearTimeout(this.playbackRangeRestoreTimer);
            this.api.playbackRange=null;
            this.api.clearPlaybackRangeHighlight();
        },
        resetTransport(restart) {
            if (!this.ready || !this.api || this.pitchBusy) return;
            countIn.cancel();
            this.isCountingIn=false;
            this.api.pause();
            this.clearPracticeRange();
            this.seekTick(0);
            if (!restart) this.pause();
            else if (this.playing && !this.enableCountIn) this.api.play();
            else this.startPlayback();
        },
        seekTick(target) {
            if (!this.ready || !this.api || this.pitchBusy) return;
            const tick=Math.round(Math.max(0,Math.min(target,this.transportEndTick)));
            const range=this.api.playbackRange;
            if (range && (tick<range.startTick || tick>=range.endTick)) this.clearPracticeRange();
            this._followForceOnSync=true;
            this._followScrollGuardUntil=0;
            this._liveBeatSlice=null;
            this._playbackTick=this.transportTick=tick;
            this.api.tickPosition=tick;
            this.syncLiveBeatFrame();
        },
        playPause() {
            if(this.pitchBusy)return;
            if (!this.api || !this.ready) {
                return;
            }

            this.playing = !this.playing;
        },

        play() {
            if (!this.api || !this.ready) {
                return;
            }
            this.playing = true;
        },

        pause() {
            if (!this.api || !this.ready) {
                return;
            }
            this.playing = false;
        },

        /**
         * Start (or restart) playback.
         *
         * The `playing` watcher only reacts to state changes, so restarting while
         * already playing (e.g. the "Restart" button) would never re-run the
         * count-in. When count-in is enabled, stop first and count in again.
         */
        startPlayback() {
            if (this.playing && this.enableCountIn) {
                this.api.pause();

                if (this.needsCustomCountIn()) {
                    this.startExternalCountIn();
                } else {
                    // alphaTab runs its native count-in when play() is called from a paused state
                    this.api.play();
                }
            } else {
                this.play();
            }
        },

        /**
         * Play from the beginning of highlighted range
         * Do nothing if no bar is highlighted
         */
        playFromHighlightedRange() {
            if (!this.api || !this.ready) {
                return;
            }

            const playbackRange = this.api.playbackRange;
            if (!playbackRange) {
                return false;
            }

            this.api.tickPosition = playbackRange.startTick;
            this.startPlayback();
            return true;
        },

        /**
         * A stable identifier for a beat, used to tell a plain click on a beat
         * from a drag-selection. Different model instances can represent the
         * same logical beat (e.g. multiple voices), so compare bar + beat + tick.
         * @param beat The beat from a beatMouseDown/beatMouseUp event
         * @returns {string | null}
         */
        getBeatKey(beat) {
            const modelBeat = beat ? beat.beat ?? beat : null;
            const bar = modelBeat && modelBeat.voice ? modelBeat.voice.bar : null;
            if (!bar) {
                return null;
            }
            return `${bar.index}:${modelBeat.index}:${modelBeat.absolutePlaybackStart}`;
        },

        /**
         * Whether the current audio source needs our custom Web Audio count-in.
         * alphaTab only implements count-in natively for the synthesizer player,
         * for external media the count-in is silent and playback starts instantly.
         * @returns {boolean}
         */
        needsCustomCountIn() {
            return (
                this.currentAudio.startsWith("audio-") ||
                this.currentAudio.startsWith("youtube-") ||
                this.currentAudio === "backingTrack"
            );
        },

        /**
         * Apply the alphaTab count-in volume according to the current settings.
         * Native count-in is only enabled on the synthesizer player, so external
         * media doesn't trigger alphaTab's silent count-in.
         */
        applyCountInVolume() {
            if (!this.api) {
                return;
            }
            this.api.countInVolume = this.enableCountIn && this.currentAudio === "synth" ? 1 : 0;
        },

        /**
         * Get the tempo and time signature at the current playback position,
         * adjusted for the playback speed, to time the count-in beats.
         * @returns {{ bpm: number, beats: number }}
         */
        // Use the expanded performance order, including repeats and mid-bar tempo changes.
        positionInfo(tick) {
            const bars=this.api.tickCache?.masterBars || this.api.score.masterBars;
            if (!this._tempoMap || this._tempoBars!==bars) {
                const points=[];
                let tempo=120, last=0, ms=0;
                const add=(t,value,bar)=>{
                    if (!Number.isFinite(t) || t<last) return;
                    ms+=(t-last)*60000/(960*tempo);
                    last=t;
                    if (value!==undefined) tempo=Number.isFinite(value)&&value>0 ? value : 120;
                    points.push({t,ms,tempo,bar});
                };
                for (const entry of bars) {
                    const bar=entry.masterBar || entry;
                    add(entry.start,undefined,bar);
                    if (entry.tempoChanges?.length) {
                        for (const change of entry.tempoChanges) add(change.tick,change.tempo,bar);
                    } else {
                        for (const change of bar.tempoAutomations || [])
                            add(entry.start+(change.ratioPosition||0)*(bar.calculateDuration?.()||0),change.value,bar);
                    }
                }
                this._tempoBars=bars;
                this._tempoMap=points;
            }
            const points=this._tempoMap;
            let lo=0,hi=points.length;
            while(lo<hi) {
                const m=(lo+hi)>>>1;
                if(points[m].t<=tick) lo=m+1;
                else hi=m;
            }
            const p=points[Math.max(0,lo-1)] || {t:0,ms:0,tempo:120,bar:{}};
            return {bar:p.bar,tempo:p.tempo,time:p.ms+(tick-p.t)*60000/(960*p.tempo)};
        },
        getCountInInfo() {
            const {bar,tempo}=this.positionInfo(this.api.tickPosition || 0);
            const speed=this.api.playbackSpeed;
            const bpm=tempo*(bar.timeSignatureDenominator||4)/4*(Number.isFinite(speed)&&speed>0?speed:1);
            return {bpm:Number.isFinite(bpm)&&bpm>0?bpm:120,beats:Math.max(1,Math.min(64,bar.timeSignatureNumerator||4))};
        },
        previewSeek(e) {
            if(!this.ready || !this.transportEndTick) return;
            const rect=e.currentTarget.getBoundingClientRect();
            const ratio=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));
            const tick=Math.round(this.transportEndTick*ratio);
            const {bar,time}=this.positionInfo(tick);
            this.seekPreview={tick,percent:ratio*100,label:'第 '+(bar.index+1)+' 小节 · '+this.formatTransport(time)};
        },
        commitSeek(e) {
            if(!this.draggingSeek) return;
            this.previewSeek(e);
            if(this.seekPreview) this.seekTick(this.seekPreview.tick);
            this.draggingSeek=false;
            this.seekPreview=null;
            e.currentTarget.blur();
        },

        /**
         * Play a count-in (one bar of metronome beats) via the Web Audio API,
         * then start the actual playback. Used for external audio sources where
         * alphaTab does not support count-in.
         */
        startExternalCountIn() {
            countIn.cancel();
            this.isCountingIn = true;

            const { bpm, beats } = this.getCountInInfo();
            countIn.start({
                bpm,
                beats,
                onFinished: () => {
                    this.isCountingIn = false;
                    if (this.playing) {
                        this.api.play();
                    }
                },
            });
        },

        /**
         * Restore the playback range that was saved before switching audio source.
         */
        restorePlaybackRange() {
            if (!this.savedPlaybackRange || !this.api) {
                return;
            }
            const range = this.savedPlaybackRange;
            this.api.playbackRange = range;

            clearTimeout(this.playbackRangeRestoreTimer);
            this.playbackRangeRestoreTimer = setTimeout(() => {
                this.savedPlaybackRange = null;
                this.playbackRangeRestoreTimer = undefined;
            }, 1500);
        },

        /**
         * If a playback range is highlighted, move the cursor to its start.
         * Switching audio sources re-creates the player / external element at
         * position 0, which drags the cursor back to the first bar.
         */
        seekToHighlightedRangeStart() {
            const range = this.api?.playbackRange;
            if (range) {
                this.api.tickPosition = range.startTick;
            }
        },

        /**
         * Play from the first bar containing notes in the current track
         * If offset is provided, play from the first bar containing notes after the offset bar
         */
        playFromFirstBarContainingNotes(offset = 0) {
            if (!this.api || !this.ready) {
                return;
            }

            // Find the first bar containing notes in the current track
            const track = this.api.score.tracks[this.selectedTrack];

            let targetBar = null;

            // Check the first staff only
            for (let i = 0; i < track.staves[0].bars.length; i++) {
                const bar = track.staves[0].bars[i];

                // See if bar contains any notes by scanning voices -> beats -> notes
                let hasNotes = false;
                if (bar && bar.voices) {
                    for (const voice of bar.voices) {
                        if (!voice || !voice.beats) continue;
                        for (const beat of voice.beats) {
                            if (beat && beat.notes && beat.notes.length > 0) {
                                hasNotes = true;
                                break;
                            }
                        }
                        if (hasNotes) break;
                    }
                }

                // Apply offset
                if (hasNotes) {
                    const bars = track.staves[0].bars;
                    // clamp target index between 0 and last bar index
                    const targetIndex = Math.max(0, Math.min(i + offset, bars.length - 1));
                    targetBar = bars[targetIndex];
                    break;
                }
            }

            if (targetBar) {
                const firstBeat = targetBar.voices[0].beats[0];
                api.tickPosition = firstBeat.absoluteDisplayStart;
            }

            this.startPlayback();
        },

        getFileURL(tempToken) {
            return baseURL + `/api/tab/${this.tabID}/file?tempToken=${tempToken}`;
        },

        async getTempToken() {
            const fileURL = baseURL + `/api/tab/${this.tabID}/temp-token`;

            // fetch the file as array buffer
            const response = await fetch(fileURL, {
                signal:this._loadStop.signal, credentials: "include",
            });

            if (!response.ok) {
                throw new Error("Failed to get get temp token");
            }
            return (await response.json()).token;
        },

        /**
         * @param tempToken
         * @param trackID
         * @returns {Promise<number>} The actual trackID used
         */
        initContainer(tempToken, trackID) {
            return new Promise((resolve, reject) => {
                if (this.api) {
                    this.destroyContainer();
                }

                if (!(this.$refs.bassTabContainer instanceof HTMLElement)) {
                    reject(new Error("Container element not found"));
                }

                // The palette also drives the actual engraved notation.
                const palette = this.skinPalette;
                const displayResources = {
                    tablatureFont: "bold 14px Arial",
                    staffLineColor: palette.staffLine,
                    barSeparatorColor: palette.staffLine,
                    mainGlyphColor: palette.ink,
                    secondaryGlyphColor: palette.subInk,
                    scoreInfoColor: palette.subInk,
                    barNumberColor: palette.subInk,
                };

                let layoutMode = undefined;
                let displayScale = this.setting.scale;

                if (this.setting.scoreStyle === "horizontal-tab") {
                    layoutMode = alphaTab.LayoutMode.Horizontal;
                    // 横向视窗要明显比普通 Tab 大，但 2.0 实测偏大，降到 1.7
                    displayScale = Math.max(this.setting.scale, 1.7);
                    this.$emit("setFixedHeader", true);
                }

                this.api = new alphaTab.AlphaTabApi(this.$refs.bassTabContainer, {
                    notation: {
                        rhythmMode: alphaTab.TabRhythmMode.Automatic,
                        //rhythmHeight: 30,
                        elements: {
                            scoreTitle: false,
                            scoreSubTitle: false,
                            scoreArtist: false,
                            scoreAlbum: false,
                            scoreWords: false,
                            scoreMusic: false,
                            scoreWordsAndMusic: false,
                            scoreCopyright: false,
                        },
                    },
                    importer: {maxDecodingBufferSize:256*1024*1024},
                    core: {
                        file: this.getFileURL(tempToken),
                        //tracks: [trackID],
                        fontDirectory: "/font/",
                        engine: "svg",
                        // 横向跟谱靠容器滚动驱动，alphaTab 的视口判断并不可靠，
                        // 关掉懒加载保证块都挂到 DOM，再由下面的 renderResult 主动渲染
                        enableLazyLoading: false,
                    },
                    player: {
                        enablePlayer: true,

                        // Always enable, so we can navigate to any position
                        enableCursor: true,
                        enableAnimatedBeatCursor: this.animatedCursor,
                        enableUserInteraction: true,
                        soundFont: "/soundfont/sonivox.sf2",
                        // Avoid initial scroll jump in scroll mode, which make it unable to see the title
                        scrollMode: ScrollMode.Off,
                        scrollOffsetY: -50,
                        playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                    },
                    display: {
                        staveProfile: this.getStaveProfile(),
                        resources: displayResources,
                        layoutMode,
                        scale: displayScale,
                    },
                });

                // Exposing api to window for debugging
                window.api = this.api;
                const playerApi = this.api;
                const signal = this._loadStop.signal;
                let painted = false, version = 0, frame = 0;
                const stop = () => {
                    cancelAnimationFrame(frame);
                    signal.removeEventListener("abort", abort);
                    offError?.();
                    offBegin();
                    offPaint();
                };
                const fail = error => { stop(); reject(error); };
                const abort = () => fail(Error("取消加载"));
                const offBegin = playerApi.renderer.preRender.on(() => {
                    painted = false;
                    version++;
                });
                const offPaint = playerApi.postRenderFinished.on(() => { painted = true; });
                const offError = playerApi.error?.on(fail);
                signal.addEventListener("abort", abort, {once:true});

                // A parsed score is not necessarily on screen. Wait for the final
                // layout, a populated surface, and the active output's own readiness.
                let lastVersion = -1;
                const waitForOutput = () => {
                    try {
                        if (signal.aborted || this.api !== playerApi) return abort();
                        const surface = this.$refs.bassTabContainer?.querySelector(".at-surface");
                        const sheet = painted && playerApi.boundsLookup &&
                            surface?.querySelector("canvas,svg") && surface.offsetWidth > 0;
                        const local = this.currentAudio.startsWith("audio-") && this.$refs.audioPlayer;
                        if (local?.error) throw Error("无法加载伴奏文件");
                        const output = !this.isInitializingAudio && playerApi.isReadyForPlayback &&
                            (!local || local.readyState >= 3);
                        entry.stage = !sheet ? 2 : !output ? 3 : 4;
                        if (!sheet || !output) {
                            lastVersion = -1;
                        } else if (lastVersion === version) {
                            if (!this.ready) {
                                this.ready = true;
                                this.onScoreRendered();
                                this.syncLiveBeatToSelectedTrack();
                            } else {
                                stop();
                                resolve(trackID);
                                return;
                            }
                        } else lastVersion = version;
                        frame = requestAnimationFrame(waitForOutput);
                    } catch (error) { fail(error); }
                };

                // alphaTab 的分块是「先布局、再按需渲染」：默认只渲染视口附近的块，
                // 其余块即使挂到 DOM 也只有空画布。这里在每块布局完成时主动请求渲染，
                // 让整首谱（含长谱后段）都真正画出来。
                const renderer = this.api.renderer;
                if (renderer && renderer.partialLayoutFinished) {
                    renderer.partialLayoutFinished.on((args) => {
                        try {
                            renderer.renderResult(args.id);
                        } catch (e) {
                            console.warn("renderResult failed", e);
                        }
                    });
                }

                if (this.setting.scoreStyle === "horizontal-tab") {
                    this.setupHorizontalViewport();
                }

                // Custom selection handles + "click keeps the selection" behavior
                this.selectionController = setupSelection(this.$refs.bassTabContainer, this.api);

                // Used for showing/hiding the "Restart" button
                this.api.playbackRangeChanged.on(() => {
                    this.playbackRange = this.api.playbackRange;
                });

                // Restore the saved playback range once the new player is ready.
                // A source switch also resets the cursor to the first bar, so
                // put it back at the highlighted range start as well. Only do
                // this right after a source switch (while the range is saved),
                // and on a later tick once the re-initialized player settles.
                this.api.playerReady.on(() => {
                    // alphaTab sets the rendered track's default level just after this event.
                    this.$nextTick(() => {
                        if (this.api !== playerApi || this.currentAudio !== "synth") return;
                        for (const track of playerApi.score?.tracks ?? []) {
                            if (this.muteTrackList[track.index]) playerApi.changeTrackMute([track], true);
                        }
                        this.applyFocusMix();
                    });
                    this.restorePlaybackRange();
                    if (this.savedPlaybackRange) {
                        setTimeout(() => this.seekToHighlightedRangeStart(), 0);
                    }
                });

                // Clicking on the score seeks. When already playing with count-in
                // enabled, restart from the clicked beat with a count-in.
                this.api.beatMouseDown.on((beat) => {
                    this.seekDownBeat = this.getBeatKey(beat);
                });
                this.api.beatMouseUp.on((beat) => {
                    const downKey = this.seekDownBeat;
                    this.seekDownBeat = null;

                    // Only a plain click (same beat down/up), not a drag-selection
                    if (!downKey || downKey !== this.getBeatKey(beat)) {
                        return;
                    }

                    // When a range is selected, only clicks inside it count
                    if (this.selectionController && !this.selectionController.isWithinSelection(beat)) {
                        return;
                    }

                    if (this.playing && this.enableCountIn) {
                        this.startPlayback();
                    }
                });

                // iOS 16.4+: Enable audio playback even when silent switch is ON
                if ("audioSession" in navigator) {
                    try {
                        navigator.audioSession.type = "playback";
                    } catch (error) {
                        console.error("Failed to set navigator.audioSession.type to 'playback':", error);
                    }
                }

                playerApi.midiLoad.on(file=>{
                    if(playerApi!==this.api || this.pitchMode==="native")return;
                    try{
                        applyGuitarPitch(alphaTab,playerApi.score,playerApi.settings,file,this.pitchMode);
                    }catch(e){
                        console.warn("MyTabs: using native pitch playback",e);
                        this.pitchWarning="当前谱面已回退到原生弯音。";
                    }
                });
                // Score Loaded
                this.api.scoreLoaded.on(async (score) => {
                    if(this._loadStop.signal.aborted)return;
                    try {
                    entry.stage = 2;

                    // Keep notation and the user's file intact. Playback is handled by midiLoad.
                    this.applyColors(score);

                    const chosen = this.initialTrack(score.tracks, trackID);
                    if (!chosen) throw Error("谱面没有可显示的声部");
                    trackID = chosen.index;
                    this.selectedTrack = trackID;
                    this.overrideHiddenStaves(score);
                    this.api.settings.display.staveProfile = StaveProfile.Default;
                    this.api.renderTracks([chosen]);

                    // Always show tempo automation on the master bar
                    if (api.score.masterBars.length > 0 && api.score.masterBars[0].tempoAutomations.length > 0) {
                        api.score.masterBars[0].tempoAutomations[0].isVisible = true;
                    }

                    // Get key signature
                    const firstBar = this.api.score.tracks[trackID].staves[0].bars[0];
                    this.keySignature = getKeySignature(firstBar);

                    // Set Audio source
                    this.currentAudio = this.getConfig("audio", "synth");

                    // Metronome
                    this.enableMetronome = this.getConfig("enableMetronome", false);

                    // Count in
                    this.enableCountIn = this.getConfig("enableCountIn", false);

                    // Looping
                    this.isLooping = this.getConfig("isLooping", false);

                    // Speed
                    this.speed = 100;
                    this.speed = this.getConfig("speed", 100);

                    // Scroll Mode：横向模式下这个值只用来决定我们的跟随方式
                    // （Smooth = 连续跟随，Continuous = 逐小节跳），api 自身仍是 Off
                    this.scrollMode = this.setting.scrollMode;

                    this.tracks = [];

                    // List all tracks
                    score.tracks.forEach((track) => {
                        // 优先用谱面里写的轨名（Songsterr/GP 里就是 "Main Lead Guitar"、
                        // "Gtr Ryth L" 这种），只有谱面没写名字时才退回 MIDI 音色名。
                        // 以前这里只用音色名，导致 program=30 的吉他全叫 "Distortion Guitar"。
                        const tabName = track.name?.trim() || track.shortName?.trim();
                        this.tracks.push({
                            id: track.index,
                            name: tabName || getInstrumentName(track.playbackInfo.program),
                            instrument: getInstrumentName(track.playbackInfo.program),
                            program: track.playbackInfo.program,
                            volume: track.playbackInfo.volume,
                            bars: track.staves?.[0]?.bars?.length || 0,
                            isPercussion: track.playbackInfo?.isPercussion === true
                                || (track.staves || []).some((staff) => staff.isPercussion === true),
                        });

                        // 谱面里的轨道音量是 0-16, 换算成百分数显示出来
                        this.trackVolume[track.index] = Math.round((track.playbackInfo.volume / 16) * 100);
                    });

                    this.enableBackingTrack = this.hasBackingTrack();

                    await this.$nextTick();
                    if (!signal.aborted) frame = requestAnimationFrame(waitForOutput);
                    } catch (err) { fail(err); }
                });

                // 播放时把当前真正在发声的轨道标出来
                // 声部感知：记录所有真正发声的轨道，并把拍点高亮绑定到
                // 用户当前查看的声部（排版只渲染当前声部，切换时不丢拍点）。
                this.api.activeBeatsChanged.on((args) => this.onActiveBeatsChanged(args));
                this.api.playedBeatChanged.on((beat) => this.onPlayedBeatChanged(beat));
                this.api.playerPositionChanged.on((args) => this.onPlayerPosition(args));
                this.api.postRenderFinished.on(() => { if (this.api === playerApi && !signal.aborted) this.onScoreRendered(); });

                this.api.playerFinished.on(() => {
                    if (!this.isLooping) {
                        this.playing = false;
                    } else if (this.enableCountIn) {
                        // Looping a highlighted range wraps back to its start and
                        // keeps playing; count in again before the next iteration.
                        const range = this.api.playbackRange;
                        if (range) {
                            this.api.tickPosition = range.startTick;
                        }
                        this.startPlayback();
                    }
                });
            });
        },

        destroyContainer() {
            this._tempoBars=this._tempoMap=null;
            this.draggingSeek=false;
            this.seekPreview=null;
            clearTimeout(this._pitchTimer);
            this._pitchOff?.();
            this._pitchOff=null;
            this.pitchBusy=false;
            this.stopLiveBeatFrameLoop();
            cancelAnimationFrame(this._rebindFrame);
            this._rebindFrame=0;
            this.api?.destroy();
            this.api = undefined;
            if (this._hView?.raf) {
                cancelAnimationFrame(this._hView.raf);
            }
            if (this._hView?.onResize) {
                window.removeEventListener("resize", this._hView.onResize);
            }
            this._hView = null;

            // Remove custom selection handles + restore alphaTab's default method
            this.selectionController?.clear();
            this.selectionController = null;

            // Reset states
            this.ready = false;
            this.playing = false;
            this.currentAudio = "synth";
            this.enableMetronome = false;
            this.enableCountIn = false;
            this.isLooping = false;
            this.speed = 100;
            this.scrollMode = ScrollMode.Continuous;
            this.soloTrackID = -1;
            this.youtube = {};
            this.simpleSyncSecond = -1;
            this.muteTrackList = {};
            this.playbackRange = null;
            this.savedPlaybackRange = null;
            clearTimeout(this.playbackRangeRestoreTimer);
            this.playbackRangeRestoreTimer = undefined;
            countIn.cancel();
            this.isCountingIn = false;
            this.seekDownBeat = null;
            this.liveBeatBox = null;
            this.switchingTrack = null;
            this._followForceOnSync = false;
            this._followScrollGuardUntil = 0;
            if (this._staticBeatSyncRaf) {
                cancelAnimationFrame(this._staticBeatSyncRaf);
                this._staticBeatSyncRaf = 0;
            }
            this._liveBeatSlice = null;
            this._liveBeatSliceKey = "";
            this._playbackTick = 0;
            this.liveBar = 0;
            this.liveBeatNumber = 0;
            this.transportTick = 0;
            this.transportEndTick = 0;
            this.transportTickText = "0:00";
            this.transportEndText = "0:00";
            this.playingTracks = {};
            this._activeBeats = [];
            this._liveBeat = null;
            this._liveBeatMeasureAt = 0;
        },

        simpleSync(offset) {
            // Apply sync points
            const syncPoints = [
                { "barIndex": 0, "barOccurence": 0, "barPosition": 0, "millisecondOffset": offset },
            ];
            this.api.score.applyFlatSyncPoints(syncPoints);
        },

        advancedSync(syncPointsText) {
            const syncPoints = convertAlphaTexSyncPoint(syncPointsText);
            this.api.score.applyFlatSyncPoints(syncPoints);
            console.log("Applying advanced sync points:", syncPoints);
        },

        /** 秒表格式的播放时间；输入为毫秒。 */
        formatTransport(ms) {
            const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
            return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
        },

        setLiveBeatInfo(beat) {
            const bar = beat?.voice?.bar;
            if (!bar) return;
            this.liveBar = bar.index + 1;
            this.liveBeatNumber = (beat.index ?? 0) + 1;
        },

        startLiveBeatFrameLoop() {
            if (this._liveBeatBoxRaf || !this.playing || !this.ready) {
                return;
            }
            const step = () => {
                this._liveBeatBoxRaf = 0;
                if (!this.playing) {
                    return;
                }
                this.syncLiveBeatFrame();
                // The frame itself is driven by this one clock, together with
                // alphaTab's native cursor. Never rely on synth tick events to
                // move it: those events arrive in bursts and can skip beats.
                if (this.playing) {
                    this._liveBeatBoxRaf = requestAnimationFrame(step);
                }
            };
            this._liveBeatBoxRaf = requestAnimationFrame(step);
        },

        stopLiveBeatFrameLoop() {
            if (this._liveBeatBoxRaf) {
                cancelAnimationFrame(this._liveBeatBoxRaf);
                this._liveBeatBoxRaf = 0;
            }
            this._liveBeatSlice = null;
            this._liveBeatSliceKey = "";
        },

        scheduleStaticBeatSync() {
            if (!this.ready || !this.api || this.playing || this._staticBeatSyncRaf) {
                return;
            }
            this._staticBeatSyncRaf = requestAnimationFrame(() => {
                this._staticBeatSyncRaf = 0;
                if (!this.ready || !this.api || this.playing) return;
                this.syncLiveBeatFrame();
            });
        },

        onScoreRendered() {
            if (!this.ready || !this.api) return;
            this.applyFocusMix();
            this._liveBeatSlice=null;
            this._liveBeat=null;
            this.queueCursorRebind();
        },

        // Post-render can belong to an earlier selection, or precede surface layout.
        // Paused playback has no position events to repair a missed first frame.
        queueCursorRebind() {
            cancelAnimationFrame(this._rebindFrame);
            const api=this.api, track=this.selectedTrack;
            let frames=0;
            const bind=()=>{
                this._rebindFrame=0;
                if (!this.ready || this.api!==api || this.selectedTrack!==track) return;
                const surface=this.$refs.bassTabContainer?.querySelector(".at-surface");
                const lookup=api.boundsLookup;
                const beat=api.score?.tracks?.[track]?.staves?.[0]?.bars?.[0]?.voices?.[0]?.beats?.[0];
                const first=lookup?.findMasterBarByIndex(0) ?? lookup?.staffSystems?.[0]?.bars?.[0];
                const match=(beat && lookup?.findBeat(beat)) ||
                    first?.bars?.some(b=>b.bar?.staff?.track?.index===track);
                const switching=this.switchingTrack!==null;
                if (lookup && (!switching || match) && surface?.offsetWidth && surface.offsetHeight &&
                    surface.querySelector("canvas,svg")) {
                    if(switching){
                        this.switchingTrack=null;
                        this._followForceOnSync=true;
                        this._followScrollGuardUntil=0;
                        if(this._hView)this._hView.barIndex=-1;
                    }
                    if(this.syncLiveBeatFrame()){
                        if(this.playing)this.startLiveBeatFrameLoop();
                        return;
                    }
                }
                if(++frames<120)this._rebindFrame=requestAnimationFrame(bind);
                else if(switching){
                    // A late postRenderFinished will schedule another bind.
                    this.switchingTrack=null;
                    this._followForceOnSync=true;
                    this.scheduleStaticBeatSync();
                }
            };
            this._rebindFrame=requestAnimationFrame(bind);
        },

        cursorPosition(tick) {
            const {boundsLookup:lookup,tickCache:cache} = this.api || {};
            if (!lookup || !cache || this.switchingTrack !== null) return null;
            const bars = cache.masterBars;
            if (!bars?.length) return null;
            tick = Math.max(bars[0].start, Math.min(Number(tick) || 0, bars[bars.length-1].end - .001));
            if (this._cursorTrack !== this.selectedTrack || this._cursorLookup !== lookup || this._cursorCache !== cache || this._cursorRange !== cache.playbackRange) {
                this._cursorTrack=this.selectedTrack;
                this._cursorLookup = lookup;
                this._cursorCache = cache;
                this._cursorRange = cache.playbackRange;
                this._liveBeatSlice = null;
            }
            const checker = {isVisible:beat => beat.voice.bar.staff.track.index === this.selectedTrack && !!lookup.findBeat(beat)};
            let hit;
            try { hit = cache.findBeatWithChecker(checker,tick,this._liveBeatSlice); }
            catch { this._liveBeatSlice = null; }
            if (!hit || hit.beat?.voice?.bar?.staff?.track?.index !== this.selectedTrack) {
                this._liveBeatSlice=null;
                // Empty bars may have no MIDI event for this voice. Locate the
                // current occurrence (including repeats) on the transport instead.
                let lo=0,hi=bars.length;
                while(lo<hi){
                    const mid=(lo+hi)>>>1;
                    if(bars[mid].end<=tick)lo=mid+1;
                    else hi=mid;
                }
                const span=bars[lo],index=span?.masterBar?.index;
                const mb=index!=null && lookup.findMasterBarByIndex(index);
                const row=mb?.bars?.find(b=>b.bar?.staff?.track?.index===this.selectedTrack);
                const line=mb?.lineAlignedBounds || mb?.visualBounds;
                if(!row || !line?.h)return null;
                const rect=row.realBounds;
                const start=row.beats?.[0]?.onNotesX ?? rect.x;
                const fraction=Math.max(0,Math.min(1,(tick-span.start)/Math.max(1,span.end-span.start)));
                return {x:start+Math.max(0,rect.x+rect.w-start)*fraction,y:line.y,height:line.h,barIndex:index,beat:row.beats?.[0]?.beat};
            }
            this._liveBeatSlice = hit;
            const current = lookup.findBeat(hit.beat);
            const bar = current?.barBounds?.masterBarBounds;
            const line = bar?.lineAlignedBounds || bar?.visualBounds;
            if (!line || !current || !(line.h > 0)) return null;
            const left = current.onNotesX;
            let right = current.realBounds.x + current.realBounds.w;
            const next = hit.nextBeat && lookup.findBeat(hit.nextBeat.beat);
            // AlphaTab cursor mode 1 sweeps to the next contiguous beat.
            if (hit.cursorMode === 1 && next && next.barBounds.masterBarBounds.staffSystemBounds === bar.staffSystemBounds
                && next.onNotesX >= left) right = next.onNotesX;
            const p = Math.max(0,Math.min(1,(tick-hit.start)/Math.max(1,hit.tickDuration)));
            return {x:left+Math.max(0,right-left)*p,y:line.y,height:line.h,barIndex:bar.index,beat:hit.beat};
        },

        syncLiveBeatFrame() {
            if (!this.ready || !this.api) { this.liveBeatBox = null; return; }
            const wrap = this.$refs.horizontalWrap;
            const surface = this.$refs.bassTabContainer?.querySelector(".at-surface");
            const pos = this.cursorPosition(this._playbackTick ?? this.transportTick ?? 0);
            if (!wrap || !surface || !pos || !surface.offsetWidth || !surface.offsetHeight) return;
            if (this._hView) {
                const state = this._hView;
                const bar = this.api.boundsLookup.findMasterBarByIndex(pos.barIndex);
                if (state.mode === "bar") {
                    if (state.barIndex !== pos.barIndex) {
                        state.barIndex = pos.barIndex;
                        this.updateHorizontalViewport(bar?.realBounds.x ?? pos.x, pos.x);
                    }
                    else if (pos.x-state.offset > state.viewportWidth*.94 || pos.x-state.offset < 0) {
                        this.updateHorizontalViewport(pos.x);
                    }
                } else this.updateHorizontalViewport(pos.x);
            }
            const sr = surface.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
            // Lookup bounds already include display.scale. Convert viewport pixels to local CSS coordinates.
            const sx=wr.width/(wrap.offsetWidth||wr.width)||1, sy=wr.height/(wrap.offsetHeight||wr.height)||1;
            const x=(sr.left-wr.left)/sx+wrap.scrollLeft-wrap.clientLeft+pos.x;
            const y=(sr.top-wr.top)/sy+wrap.scrollTop-wrap.clientTop+pos.y;
            const height=pos.height;
            if (![x,y,height].every(Number.isFinite)) { this.liveBeatBox=null; return; }
            const prev=this.liveBeatBox;
            if (!prev || Math.abs(prev.x-x)>.05 || Math.abs(prev.y-y)>.05 || Math.abs(prev.height-height)>.05)
                this.liveBeatBox={x,y,height};
            if (this._liveBeat !== pos.beat) {
                this._liveBeat=pos.beat;
                this.setLiveBeatInfo(pos.beat);
            }
            this.followViewedBand({top:pos.y*sy,height:height*sy},sr);
            return true;
        },

        /**
         * Keep the viewed voice's current staff row above the floating dock
         * while playing, in both page and horizontal layouts. In horizontal
         * mode the X axis still uses its own transform viewport; this only
         * follows the selected band on the page's vertical axis.
         */
        followViewedBand(band, surfaceRect) {
            const wrap = this.$refs.horizontalWrap;
            const force = !!this._followForceOnSync;
            this._followForceOnSync = false;
            if (!band || !wrap) return;
            if (!force && !this.playing) return;

            const bandTop = surfaceRect.top + band.top;
            const bandBottom = bandTop + band.height;
            const dock = this.$el.querySelector(".osu-dock");
            const dockTop = dock?.getBoundingClientRect?.().top ?? window.innerHeight;
            const safeTop = 70;
            const safeBottom = Math.max(safeTop + 120, dockTop - 16);
            if (bandBottom <= safeBottom && bandTop >= safeTop) return;

            const now = performance.now();
            // Let the browser's smooth scroll finish before correcting again;
            // otherwise every rAF would retarget the same animation.
            if (now < (this._followScrollGuardUntil || 0)) return;
            let delta = 0;
            if (bandBottom > safeBottom) delta = bandBottom - safeBottom;
            else if (bandTop < safeTop) delta = bandTop - safeTop;
            if (Math.abs(delta) < 1) return;

            const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            const target = Math.min(maxScroll, Math.max(0, window.scrollY + delta));
            if (Math.abs(target - window.scrollY) < 1) return;
            this._followScrollGuardUntil = now + 520;
            const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
            try {
                window.scrollTo({ top: target, behavior: force ? "instant" : reduce ? "auto" : "smooth" });
            } catch (e) {
                window.scrollTo(0, target);
            }
        },

        onPlayerPosition(args) {
            this.transportTick = Number(args.currentTick || 0);
            if (!this.playing) this._liveBeatSlice=null;
            this._playbackTick = this.transportTick;
            if (args.endTick) this.transportEndTick = Number(args.endTick);
            this.transportTickText = this.formatTransport(args.currentTime);
            this.transportEndText = this.formatTransport(args.endTime);
            if (!this.playing) {
                this.scheduleStaticBeatSync();
                return;
            }
            // The frame has its own rAF loop while playing; position events
            // merely make sure that loop is awake.
            this.startLiveBeatFrameLoop();
        },

        onPlayedBeatChanged(beat) {
            if (!beat) return;
            const track = beat.voice?.bar?.staff?.track?.index;
            if (track != null && Number(track) !== Number(this.selectedTrack)) return;
            this._liveBeat = beat;
            this.setLiveBeatInfo(beat);
        },

        onActiveBeatsChanged(args) {
            const playing = {};
            const active = args?.activeBeats || [];
            for (const beat of active) {
                const track = beat.voice?.bar?.staff?.track;
                if (track) playing[track.index] = true;
            }
            this.playingTracks = playing;
            this._activeBeats = active;
            const shown = active.find((beat) => beat.voice?.bar?.staff?.track?.index === this.selectedTrack);
            if (shown) {
                this._liveBeat = shown;
                this.setLiveBeatInfo(shown);
            }
            this.scheduleStaticBeatSync();
        },

        /** Rebind the active frame and readout to the viewed voice. */
        syncLiveBeatToSelectedTrack() {
            if (!this.ready || !this.api) return;
            this._liveBeatSlice = null;
            this._liveBeatSliceKey = "";
            this._liveBeat = null;
            this.queueCursorRebind();
        },

        openScoreSkins() {
            this._scoreSkinNeedsReload = false;
            this.scoreSkinOpen = true;
        },

        async closeScoreSkins() {
            this.scoreSkinOpen = false;
            if (this._scoreSkinNeedsReload && this.ready) {
                this._scoreSkinNeedsReload = false;
                this.startEntry();
                try { await this.load(this.selectedTrack); }
                catch (error) { this.failEntry("无法重新加载谱面", error); }
            }
        },

        // Style the score with custom colors
        applyColors(score) {
            const baseColors = {
                1: alphaTab.model.Color.fromJson("#bf3732"),
                2: alphaTab.model.Color.fromJson("#fff800"),
                3: alphaTab.model.Color.fromJson("#0080ff"),
                4: alphaTab.model.Color.fromJson("#e07b39"),
                5: alphaTab.model.Color.fromJson("#2A8E08"),
                6: alphaTab.model.Color.fromJson("#A349A4"),
            };
            // 浅色纸谱用六种可读的“印刷墨色”（对 #FBF7EE 均 ≥ 4.7:1）：
            // 朱砂、赭石、靛青、陶棕、松绿、梅紫。它们仍有弦间区分，
            // 但不再像霓虹灯一样抢过数字本身。
            const printInks = {
                1: alphaTab.model.Color.fromJson("#9B3F35"),
                2: alphaTab.model.Color.fromJson("#956414"),
                3: alphaTab.model.Color.fromJson("#2E6D94"),
                4: alphaTab.model.Color.fromJson("#A15229"),
                5: alphaTab.model.Color.fromJson("#326D4B"),
                6: alphaTab.model.Color.fromJson("#765080"),
            };
            if (this.scoreSkinId === "sea-breeze") {
                ["#B4413A", "#8A5A0B", "#18589B", "#75419C", "#007259", "#98416C", "#30546C", "#575434"]
                    .forEach((hex, i) => { printInks[i+1] = alphaTab.model.Color.fromJson(hex); });
            }
            const usePrintInks = this.setting.noteColor !== "none" && isLightPalette(this.skinPalette);
            const tupletColor = alphaTab.model.Color.fromJson(this.skinPalette.highlight);

            // traverse hierarchy and apply colors as desired
            for (const track of score.tracks) {
                for (const staff of track.staves) {
                    let stringColors = usePrintInks ? { ...printInks } : { ...baseColors };

                    // Coloring 5string bass line for louis-bass-v
                    if (this.scoreSkinId !== "sea-breeze" && this.setting.noteColor === "louis-bass-v" && staff.stringTuning?.tunings?.length === 5) {
                        stringColors = {
                            1: alphaTab.model.Color.fromJson("#b1da68"),
                            2: alphaTab.model.Color.fromJson("#bf3732"),
                            3: alphaTab.model.Color.fromJson("#fff800"),
                            4: alphaTab.model.Color.fromJson("#0080ff"),
                            5: alphaTab.model.Color.fromJson("#e07b39"),
                        };
                    }

                    for (const bar of staff.bars) {
                        for (const voice of bar.voices) {
                            for (const beat of voice.beats) {
                                // on tuplets colors beam and tuplet bracket
                                if (beat.hasTuplet && Number.isFinite(tupletColor?.raw)) {
                                    beat.style ??= new alphaTab.model.BeatStyle();
                                    beat.style.colors.set(
                                        alphaTab.model.BeatSubElement.StandardNotationTuplet,
                                        tupletColor,
                                    );
                                    beat.style.colors.set(
                                        alphaTab.model.BeatSubElement.StandardNotationBeams,
                                        tupletColor,
                                    );
                                }

                                if (this.setting.noteColor !== "none" && !staff.isPercussion) {
                                    for (const note of beat.notes) {
                                        // Worker serialization requires a Color. Keep original ink on
                                        // unfretted notes and strings outside the skin palette.
                                        const ink = stringColors[note.string];
                                        if (!ink || !Number.isFinite(ink.raw)) continue;
                                        note.style ??= new alphaTab.model.NoteStyle();
                                        note.style.colors.set(alphaTab.model.NoteSubElement.GuitarTabFretNumber, ink);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },

        /**
         * Override hidden staves based on Style settings to fix Guitar Pro hidden tabs.
         * Percussion is the exception: it only reads on a standard staff, so a
         * drum track always renders in notation regardless of the guitar style.
         * - Style "tab": showTablature = true, showStandardNotation = false
         * - Style "score": showTablature = false, showStandardNotation = true
         * - Style "score-tab": both = true
         */
        overrideHiddenStaves(score) {
            for (const track of score.tracks) {
                for (const staff of track.staves) {
                    if (staff.isPercussion || !staff.stringTuning?.tunings?.length) {
                        staff.showTablature = false;
                        staff.showStandardNotation = true;
                        continue;
                    }
                    // Override visibility flags based on user's Style setting
                    if (this.setting.scoreStyle === "tab" || this.setting.scoreStyle === "horizontal-tab") {
                        staff.showTablature = true;
                        staff.showStandardNotation = false;
                    } else if (this.setting.scoreStyle === "score") {
                        staff.showTablature = false;
                        staff.showStandardNotation = true;
                    } else if (this.setting.scoreStyle === "score-tab") {
                        staff.showTablature = true;
                        staff.showStandardNotation = true;
                    } else {
                        staff.showTablature = true;
                        staff.showStandardNotation = false;
                    }
                }
            }
        },

        async initSocketIO() {
            if (this.socket) {
                this.socket?.disconnect();
                this.socket = null;
            }
            this.socket = connectSocketIO();

            this.socket.on("connect", () => {
                console.log("Connected to server");
            });

            this.socket.on("disconnect", () => {
                console.log("Disconnected from server");
            });

            // Play
            this.socket.on("play", () => {
                this.play();
            });

            // Pause
            this.socket.on("pause", () => {
                this.pause();
            });

            // Seek
            this.socket.on("seek", (time) => {
                if (!this.api) {
                    return;
                }
                const diff = Math.abs(this.api.timePosition - time);
                console.log(this.api.timePosition, time, diff);
                if (diff < 100) {
                    return;
                }
                this.api.timePosition = time;
                this.scheduleStaticBeatSync();
            });

            this.socket.on("no-audio", () => {
                this.currentAudio = "none";
            });
        },

        async audioYoutube(videoID) {
            this.currentAudio = "youtube-" + videoID;
            this.closeAllList();
        },

        async audioFile(filename) {
            this.currentAudio = "audio-" + filename;
            this.closeAllList();
        },

        async initAudio(filename) {
            if (!this.api) {
                return;
            }

            this.isInitializingAudio = true;
            this.closeAllList();

            const audioPlayer = this.$refs.audioPlayer;

            // Init the audio handler if not exists
            if (!this.audioHandler) {
                this.audioHandler = {
                    get backingTrackDuration() {
                        const duration = audioPlayer.duration;
                        return Number.isFinite(duration) ? duration * 1000 : 0;
                    },
                    get playbackRate() {
                        return audioPlayer.playbackRate;
                    },
                    set playbackRate(value) {
                        audioPlayer.playbackRate = value;
                    },
                    get masterVolume() {
                        return audioPlayer.volume;
                    },
                    set masterVolume(value) {
                        audioPlayer.volume = value;
                    },
                    seekTo(time) {
                        audioPlayer.currentTime = time / 1000;
                    },
                    play() {
                        audioPlayer.play();
                    },
                    pause() {
                        audioPlayer.pause();
                    },
                };

                let updateTimer = 0;
                const onTimeUpdate = () => {
                    // Synth output lacks updatePosition during source switches
                    this.api?.player?.output?.updatePosition?.(
                        audioPlayer.currentTime * 1000,
                    );
                };

                audioPlayer.addEventListener("timeupdate", onTimeUpdate);
                audioPlayer.addEventListener("seeked", onTimeUpdate);
                audioPlayer.addEventListener("play", () => {
                    window.clearInterval(updateTimer);
                    this.playing = true;
                    this.api?.play();
                    updateTimer = window.setInterval(onTimeUpdate, 50);
                });

                // state updates
                audioPlayer.addEventListener("pause", () => {
                    // If the audio ended, the "pause" event will also be triggered
                    // Ignore this, because we have "ended" event to handle it
                    if (audioPlayer.ended) {
                        return;
                    }

                    // Ignore the pause caused by restarting with a count-in,
                    // otherwise it would cancel the pending count-in playback.
                    if (this.isCountingIn) {
                        return;
                    }

                    console.log("[audioPlayer] paused");
                    this.playing = false;
                    this.api.pause();
                    window.clearInterval(updateTimer);
                });
                audioPlayer.addEventListener("ended", () => {
                    console.log("[audioPlayer] ended");

                    // If isLooping is true, seek to the beginning and play again
                    // Else just pause
                    if (this.isLooping) {
                        audioPlayer.currentTime = 0;
                        audioPlayer.play();
                    } else {
                        this.playing = false;
                        this.api.pause();
                        window.clearInterval(updateTimer);
                    }
                });
                audioPlayer.addEventListener("volumechange", () => {
                    if (this.masterMuted || this.currentAudio === "none") { audioPlayer.volume = 0; return; }
                    if (this.api && this.currentAudio.startsWith("audio-")) this.api.masterVolume = audioPlayer.volume;
                });
                audioPlayer.addEventListener("ratechange", () => {
                    this.api.playbackSpeed = audioPlayer.playbackRate;
                });
            }

            // Bug? If change to EnabledExternalMedia, and this.api.updateSettings(), this sync point can not be applied correctly.
            // So it must change to EnabledSynthesizer first, then change to EnabledExternalMedia
            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
            this.api.updateSettings();

            let found = false;
            let syncMethod = null;
            let syncData = null;

            // Get offset from audioList
            for (const audio of this.audioList) {
                if (audio.filename === filename) {
                    this.audio = audio;
                    syncMethod = audio.syncMethod;
                    syncData = audio.syncMethod === "advanced" ? audio.advancedSync : audio.simpleSync;

                    if (audio.syncMethod === "advanced") {
                        this.advancedSync(audio.advancedSync);
                    } else {
                        this.simpleSync(audio.simpleSync);
                    }
                    found = true;
                    break;
                }
            }

            // Probably provided an audio file not in the list, switch to synth
            if (!found) {
                this.isInitializingAudio = false;
                notify({
                    type: "error",
                    title: "Error",
                    text: "Audio file not found, fallback to synth.",
                });
                this.currentAudio = "synth";
                return;
            }

            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledExternalMedia;
            this.api.updateSettings();

            this.api.player.output.handler = this.audioHandler;

            const path = baseURL + `/api/tab/${this.tabID}/audio/${encodeURIComponent(filename)}`;

            audioPlayer.src = path;
            audioPlayer.load();
            audioPlayer.playbackRate = this.api.playbackSpeed;

            // Switching in an external audio element resets it to position 0,
            // which drags the cursor to the first bar. If a playback range is
            // highlighted, seek the cursor back to its start once the audio is
            // actually loaded (earlier seeks are ignored by the element).
            audioPlayer.addEventListener("loadeddata", () => this.seekToHighlightedRangeStart(), { once: true });
            audioPlayer.addEventListener("canplay", () => this.seekToHighlightedRangeStart(), { once: true });
            if (audioPlayer.readyState >= 1) {
                this.seekToHighlightedRangeStart();
            }

            this.pause();

            // Re-apply sync points after pause() completes (pause triggers playing watcher which calls updateSettings)
            await this.$nextTick();
            if (syncMethod === "advanced") {
                this.advancedSync(syncData);
            } else {
                this.simpleSync(syncData);
            }

            this.isInitializingAudio = false;
        },

        async initYoutube(videoID) {
            this.isInitializingAudio = true;
            this.closeAllList();

            if (!this.youtubePlayer) {
                await this.initYoutubePlayer();
            }

            // Bug? If change to EnabledExternalMedia, and this.api.updateSettings(), this sync point can not be applied correctly.
            // So it must change to EnabledSynthesizer first, then change to EnabledExternalMedia
            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
            this.api.updateSettings();

            let found = false;
            let syncMethod = null;
            let syncData = null;

            // Get offset from youtubeList
            for (const yt of this.youtubeList) {
                if (yt.videoID === videoID) {
                    this.youtube = yt;
                    syncMethod = yt.syncMethod;
                    syncData = yt.syncMethod === "advanced" ? yt.advancedSync : yt.simpleSync;

                    if (yt.syncMethod === "advanced") {
                        this.advancedSync(yt.advancedSync);
                    } else {
                        this.simpleSync(yt.simpleSync);
                    }
                    found = true;
                    break;
                }
            }

            // Probably provided a video ID not in the list, switch to synth
            if (!found) {
                this.isInitializingAudio = false;
                notify({
                    type: "error",
                    title: "Error",
                    text: "YouTube video not found, fallback to synth.",
                });
                this.currentAudio = "synth";
                return;
            }

            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledExternalMedia;
            this.api.updateSettings();

            this.api.player.output.handler = this.alphaTabYoutubeHandler;
            this.youtubePlayer.cueVideoById(videoID);
            this.youtubePlayer.setPlaybackRate(this.api.playbackSpeed);
            this.pause();

            // Re-apply sync points after pause() completes (pause triggers playing watcher which calls updateSettings)
            await this.$nextTick();
            if (syncMethod === "advanced") {
                this.advancedSync(syncData);
            } else {
                this.simpleSync(syncData);
            }

            this.isInitializingAudio = false;
        },

        async initYoutubePlayer() {
            const ytWarning = setTimeout(() => {
                notify({
                    type: "warning",
                    title: "Warning",
                    text: "If YouTube is taking too long to load, please refresh the page.",
                });
            }, 5000);

            this.$refs.youtube.innerHTML = "";

            const isScriptLoaded = typeof YT !== "undefined";
            console.log("isScriptLoaded:", isScriptLoaded);

            // Create playerElement inside this.$refs.youtube
            const playerElement = document.createElement("div");
            this.$refs.youtube.appendChild(playerElement);

            if (!isScriptLoaded) {
                const tag = document.createElement("script");
                tag.src = "https://www.youtube.com/player_api";
                const firstScriptTag = document.getElementsByTagName("script")[0];
                firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
                console.log("Loading YouTube API");

                const youtubeApiReady = Promise.withResolvers();
                window.onYouTubePlayerAPIReady = youtubeApiReady.resolve;
                await youtubeApiReady.promise;
                console.log("YouTube API ready");

                // Now Youtube Script is loaded
                // The YT object is now available globally, even if vue route changed. Be careful.
            } else {
                console.log("YouTube API already loaded");
            }

            const youtubePlayerReady = Promise.withResolvers();
            let currentTimeInterval = 0;
            const player = new YT.Player(playerElement, {
                height: "180",
                width: "320",
                //videoId: videoID,
                playerVars: { "autoplay": 0 }, // we do not want autoplay
                events: {
                    "onReady": (e) => {
                        youtubePlayerReady.resolve();
                    },

                    // when the player state changes we update alphatab accordingly.
                    "onStateChange": (e) => {
                        //
                        switch (e.data) {
                            case YT.PlayerState.PLAYING:
                                currentTimeInterval = window.setInterval(() => {
                                    this.api?.player?.output?.updatePosition?.(player.getCurrentTime() * 1000);
                                }, 50);
                                this.playing = true;
                                this.api?.play();
                                break;
                            case YT.PlayerState.ENDED:
                                window.clearInterval(currentTimeInterval);
                                this.playing = false;
                                this.api?.stop();
                                break;
                            case YT.PlayerState.PAUSED:
                                window.clearInterval(currentTimeInterval);
                                // Ignore the pause caused by restarting with a count-in,
                                // otherwise it would cancel the pending count-in playback.
                                if (this.isCountingIn) {
                                    break;
                                }
                                this.playing = false;
                                this.api?.pause();
                                break;
                            default:
                                break;
                        }
                    },
                    "onPlaybackRateChange": (e) => {
                        this.api.playbackSpeed = e.data;
                    },
                    "onError": (e) => {
                        youtubePlayerReady.reject(e);
                    },
                },
            });

            await youtubePlayerReady.promise;
            console.log("YouTube Player ready");

            let initialSeek = -1;
            const alphaTabYoutubeHandler = {
                get backingTrackDuration() {
                    return player.getDuration() * 1000;
                },
                get playbackRate() {
                    console.log("Get playback rate:", player.getPlaybackRate());
                    return player.getPlaybackRate();
                },
                set playbackRate(value) {
                    console.log("Set playback rate:", value);
                    player.setPlaybackRate(value);
                },
                get masterVolume() {
                    return player.getVolume() / 100;
                },
                set masterVolume(value) {
                    player.setVolume(value * 100);
                },
                seekTo(time) {
                    if (
                        player.getPlayerState() !== YT.PlayerState.PAUSED &&
                        player.getPlayerState() !== YT.PlayerState.PLAYING
                    ) {
                        initialSeek = time / 1000;
                    } else {
                        player.seekTo(time / 1000);
                    }
                },
                play() {
                    player.playVideo();
                    if (initialSeek >= 0) {
                        player.seekTo(initialSeek);
                        initialSeek = -1;
                    }
                },
                pause() {
                    player.pauseVideo();
                },
            };

            this.youtubePlayer = player;
            this.alphaTabYoutubeHandler = alphaTabYoutubeHandler;
            clearTimeout(ytWarning);
        },

        /**
         * Horizontal Tab：alphaTab 会把整首渲染成单行长条，自带的 Smooth 滚动
         * 在这种布局下实测完全不生效（scrollLeft 恒为 0）。这里把它放进一个
         * 固定视窗，按播放位置连续移动，只露左约 1 小节、右约 2 小节。
         */
        setupHorizontalViewport() {
            const api=this.api, wrap=this.$refs.horizontalWrap, root=this.$refs.bassTabContainer;
            if (!api || !wrap || !root) return;
            const state={viewportWidth:0,barIndex:-1,
                mode:this.setting.scrollMode===ScrollMode.Continuous?"bar":"smooth"};
            this._hView=state;
            const measure=()=>{
                if (this._hView!==state) return;
                const surface=root.querySelector(".at-surface");
                if (!surface) return;
                const css=getComputedStyle(wrap);
                const px=parseFloat(css.paddingLeft)+parseFloat(css.paddingRight);
                const py=parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);
                state.viewportWidth=Math.max(1,wrap.clientWidth-px);
                const height=surface.offsetHeight||surface.scrollHeight;
                if (height>0) wrap.style.height=Math.ceil(height+py)+"px";
                state.barIndex=-1;
                this.scheduleStaticBeatSync();
            };
            state.onResize=measure;
            window.addEventListener("resize",measure);
            api.postRenderFinished.on(measure);
            this.$nextTick(measure);
        },

        updateHorizontalViewport(currentX, cursorX=currentX) {
            const state = this._hView;
            const wrap = this.$refs.horizontalWrap;
            if (!state || !wrap) {
                return;
            }
            // 每次重新取节点，别用缓存（重排后旧节点已脱离文档）
            const surface = wrap.querySelector(".at-surface");
            if (!surface) {
                return;
            }
            // 只用当前实测宽度。曾经为防「换块瞬间偏小」记过历史最大值，
            // 结果某次异常测量把 maxOffset 撑大，offset 不受约束把谱面推出视窗 → 后面空白。
            // 用 scrollWidth（真实内容宽度）：.at-surface 的布局宽度常小于实际内容
            // （实测 31976 vs 35849），按 clientWidth 算上限会提前撞顶，看不到后半段
            const surfaceW = surface.scrollWidth || surface.clientWidth;
            // 光标落在视窗约 25% 处：左边约 1.8 小节已弹、右边约 5 小节预告
            let offset = currentX - state.viewportWidth / 4;
            if(cursorX-offset>state.viewportWidth*.94)offset=cursorX-state.viewportWidth/4;
            const maxOffset = Math.max(0, surfaceW - state.viewportWidth);
            offset = Math.min(maxOffset, Math.max(0, offset));
            // 用 transform 而不是容器滚动：alphaTab 也会自己去 scrollToX 这个容器，
            // 两套滚动会互相打架（scrollLeft 被推到谱尾空白）。块渲染由上面的
            // enableLazyLoading:false + renderResult 保证。
            if (wrap.scrollLeft) wrap.scrollLeft=0;
            state.offset=offset;
            const tf = `translateX(${-offset}px)`;
            surface.style.transform = tf;
            // 光标层 / 选区层与 .at-surface 平级，必须一起移动
            for (const layer of wrap.querySelectorAll(".at-cursors, .at-selection-handles")) {
                layer.style.transform = tf;
            }
        },

        getStaveProfile() {
            if (this.setting.scoreStyle === "tab" || this.setting.scoreStyle === "horizontal-tab") {
                return StaveProfile.Tab;
            } else if (this.setting.scoreStyle === "score") {
                return StaveProfile.Score;
            } else if (this.setting.scoreStyle === "score-tab") {
                return StaveProfile.ScoreTab;
            } else {
                return StaveProfile.Default;
            }
        },

        async audioSynth() {
            this.currentAudio = "synth";
            this.closeAllList();
        },

        async initSynth() {
            this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
            this.api.updateSettings();
            this.pause();
        },

        async audioBackingTrack() {
            if(this.pitchBusy)return;
            if (!this.hasBackingTrack()) {
                notify({
                    type: "error",
                    title: "Error",
                    text: "No backing track found in this tab.",
                });
                return;
            }
            this.currentAudio = "backingTrack";
            this.closeAllList();
        },

        /**
         * Change the displayed track.
         * @param trackID
         * @returns {Promise<void>}
         */
        async changeTrack(trackID) {
            if (!this.api || !this.ready) return;
            trackID = Number(trackID);
            const scoreTrack = (this.api.score.tracks || []).find((track) => Number(track.index) === trackID);
            if (!Number.isFinite(trackID) || !scoreTrack) {
                this.closeAllList();
                return;
            }
            this.closeAllList();
            if (trackID === this.selectedTrack) return;
            const api = this.api;
            const previous = this.selectedTrack;
            this.selectedTrack = trackID;
            this.switchingTrack = trackID;
            cancelAnimationFrame(this._rebindFrame);
            this._liveBeatSlice=null;
            this._liveBeat=null;
            this._followForceOnSync = true;
            this._followScrollGuardUntil = 0;
            this.applyFocusMix();
            await this.$nextTick();
            if (this.api !== api || this.selectedTrack !== trackID) return;
            try {
                // Reusing the score preserves its MIDI stream, position and practice loop.
                api.renderTracks([scoreTrack]);
                this.queueCursorRebind();
            } catch (error) {
                this.selectedTrack = previous;
                this.switchingTrack = null;
                this.scheduleStaticBeatSync();
                notify({type:"error",title:"切换声部失败",text:"已保留原声部，请稍后重试。"});
                this.applyFocusMix();
                console.error("切换声部失败", error);
                return;
            }
            const firstBar = scoreTrack.staves[0]?.bars[0];
            this.keySignature = firstBar ? getKeySignature(firstBar) : "";
            this.setConfig("trackID", trackID);
        },

        // Only the notation is filtered. alphaTab synthesizes the entire score.
        applyFocusMix() {
            const api = this.api;
            if (!api?.score || this.currentAudio !== "synth") return;
            const active = this.focusMixActive;
            const selected = Number(this.selectedTrack);
            const setLevel = (track, gain) => {
                const raw = Number(this.trackVolume[track.index] ?? 100);
                const base = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 100;
                api.changeTrackVolume([track], base * gain / 100);
            };
            // Write the selected instrument last if the file shares MIDI channels.
            let lead;
            for (const track of api.score.tracks) {
                if (track.index === selected) lead = track;
                else setLevel(track, active ? FOCUS_BACKING_GAIN : 1);
            }
            if (lead) setLevel(lead, active ? FOCUS_LEAD_GAIN : 1);
        },

        showList(type) {
            if (type === "track") {
                this.showTrackList = !this.showTrackList;
                this.showAudioList = false;
            } else if (type === "audio") {
                this.showAudioList = !this.showAudioList;
                this.showTrackList = false;
            }
        },

        closeAllList() {
            this.showTrackList = false;
            this.showAudioList = false;
        },

        toggleSolo(trackID) {
            if (!this.api) {
                return;
            }
            trackID = Number(trackID);

            if (this.soloTrackID === trackID) {
                this.api.changeTrackMute(this.api.score.tracks, false);
                this.soloTrackID = -1;
                this.muteTrackList = {};
            } else {
                const muteList = [];
                const soloList = [];

                for (const track of this.api.score.tracks) {
                    if (track.index !== trackID) {
                        muteList.push(track);
                        this.muteTrackList[track.index] = true;
                    } else {
                        soloList.push(track);
                        this.muteTrackList[track.index] = false;
                    }
                }

                this.api.changeTrackMute(muteList, true);
                this.api.changeTrackMute(soloList, false);

                this.soloTrackID = trackID;
                // Soloing a voice means you want to read and hear that voice.
                if (Number(this.selectedTrack) !== trackID) {
                    this.changeTrack(trackID);
                }
            }
            this.applyFocusMix();
        },

        toggleMute(trackID) {
            if (!this.api) {
                return;
            }
            trackID = Number(trackID);
            if (this.soloTrackID !== -1) {
                // Leaving solo through Mute must release every channel that
                // solo had silenced; otherwise previously muted guitars stay
                // silent even though the Solo badge has gone away.
                this.api.changeTrackMute(this.api.score.tracks, false);
                this.muteTrackList = {};
                this.soloTrackID = -1;
            }

            const mute = !this.muteTrackList[trackID];
            this.muteTrackList[trackID] = mute;

            this.api.changeTrackMute(this.api.score.tracks.filter(({ index }) => Number(index) === trackID), mute);
            this.applyFocusMix();
        },

        toggleVolume(trackID, volume) {
            if (!this.api) {
                return;
            }
            this.trackVolume[trackID] = Math.max(0, Math.min(100, Number(volume) || 0));
            this.applyFocusMix();
        },

        edit() {
            this.$router.push(`/tab/${this.tabID}/edit/info`);
        },

        hasBackingTrack() {
            return !!this.api.score.backingTrack;
        },

        setConfig(key, value) {
            localStorage.setItem(`tab-${this.tabID}-${key}`, JSON.stringify(value));
        },

        getConfig(key, defaultValue) {
            const value = localStorage.getItem(`tab-${this.tabID}-${key}`);
            if (value === null) {
                return defaultValue;
            }
            return JSON.parse(value);
        },

        async saveYoutube() {
            let res;
            try {
                res = await fetch(baseURL + `/api/tab/${this.tabID}/youtube/${this.youtube.videoID}`, {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        syncMethod: this.youtube.syncMethod,
                        simpleSync: this.youtube.simpleSync,
                        advancedSync: this.youtube.advancedSync,
                    }),
                });

                await checkFetch(res);
            } catch (e) {
                generalError(e);
            }
        },

        async saveAudio() {
            let res;
            try {
                res = await fetch(baseURL + `/api/tab/${this.tabID}/audio/${this.audio.filename}`, {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        syncMethod: this.audio.syncMethod,
                        simpleSync: this.audio.simpleSync,
                        advancedSync: this.audio.advancedSync,
                    }),
                });

                await checkFetch(res);
            } catch (e) {
                generalError(e);
            }
        },

        /**
         * Move the cursor to the previous/next bar.
         * @param steps Number of bars to move. Negative for previous bars.
         */
        moveToBar(steps) {
            try {
                if (!this.api || !this.api.score || !this.api.score.masterBars || this.api.score.masterBars.length === 0) {
                    return;
                }

                const masterBars = this.api.score.masterBars;
                const currentTick = Number(this.api.tickPosition ?? 0);
                let index = 0;
                for (let i = 0; i < masterBars.length; i++) {
                    const masterBarStart = masterBars[i].start ?? 0;
                    if (masterBarStart <= currentTick) {
                        index = i;
                    } else {
                        break;
                    }
                }

                let target = index + steps;
                if (target < 0) target = 0;
                if (target >= masterBars.length) target = masterBars.length - 1;

                const targetTick = masterBars[target].start ?? 0;
                this.api.tickPosition = targetTick;
            } catch (err) {
                console.error("moveToBar error:", err);
            }
        },
    },
});
</script>

<template>
    <div class="score-page" @score-zoom="pageZoom=$event.detail" :inert="entering" :aria-busy="entering" :class="{ 'is-playing': playing, 'is-voice-live': voiceIsSounding }" :data-skin="scoreSkin.id">
        <div class="score-bg" aria-hidden="true"><i></i><i></i><i></i><b></b></div>

        <header class="score-topbar">
            <div class="score-breadcrumb">
                <router-link to="/" class="score-back" title="返回曲库"><font-awesome-icon :icon='["fas", "chevron-left"]' /></router-link>
                <span class="crumb-slash">/</span>
                <span class="crumb-label">谱面</span>
                <span class="crumb-dot">•</span>
                <span class="crumb-title">{{ tab.title || "正在载入" }}</span>
            </div>
            <div class="score-top-actions">
                <span class="skin-pill" :title="scoreSkin.description"><i></i>{{ scoreSkin.name }}</span>
                <button class="score-skin-btn" @click="openScoreSkins" title="预览、导入谱面皮肤文件">
                    <font-awesome-icon :icon='["fas", "palette"]' /><span>更换谱面皮肤</span>
                </button>
                <button class="score-ghost-btn" @click="edit()" v-if="isLoggedIn">
                    <font-awesome-icon :icon='["fas", "pen-to-square"]' /><span>编辑</span>
                </button>
            </div>
        </header>

        <section class="score-hero">
            <div class="hero-copy">
                <div class="hero-eyebrow">
                    <span class="live-pip"></span>互动吉他谱 <span>·</span> {{ tab.artist || "MYTABS" }}
                </div>
                <h1 :title="tab.title">{{ tab.title || "正在载入谱面…" }}</h1>
                <div class="hero-sub">
                    <span class="hero-zh" v-if="zhLine()">{{ zhLine() }}</span>
                    <span class="hero-diff" v-if="tab.difficulty" :title="difficultyTitle(tab.difficulty)">★ {{ fmt(tab.difficulty) }} <small>{{ difficultyLabel(tab.difficulty) }}</small></span>
                    <span class="hero-key" v-if="keySignature && setting.showKeySignature"><font-awesome-icon :icon='["fas", "music"]' /> {{ keySignature }}</span>
                </div>
            </div>
            <svg v-if="scoreSkin.id === 'sea-breeze'" class="coast" aria-hidden="true" viewBox="0 0 480 122" fill="none">
                <defs>
                    <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#70CFCD"/><stop offset="1" stop-color="#C5EFED"/></linearGradient>
                    <linearGradient id="haze"><stop stop-color="white" stop-opacity="0"/><stop offset=".22" stop-color="white"/><stop offset=".84" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
                    <mask id="coast-mask"><rect width="480" height="122" fill="url(#haze)"/></mask>
                </defs>
                <g mask="url(#coast-mask)">
                    <circle cx="191" cy="47" r="30" fill="#FFD599"/>
                    <path d="M0 68L48 53 82 59 129 40 143 42 170 55 200 60 259 49 271 51 314 60 363 38 394 43 425 31 480 53V77H0Z" fill="#B3DEE1"/>
                    <path d="M0 48L69 55 101 48 123 53 162 68 199 73H0ZM306 73L343 56 366 57 389 46 407 42 445 50 480 45V73Z" fill="#66B8BA"/>
                    <path d="M0 68H480V122H0Z" fill="url(#sea)"/>
                    <path d="M0 61L94 65 128 72H0ZM363 74L405 58 441 56 480 50V74Z" fill="#328F93"/>
                    <path d="M157 73h68m-51 6h36m-43 6h26m-6 7h18m-25 8h10" stroke="#FFF0CD" stroke-width="2.6" stroke-linecap="round"/>
                    <path d="M93 80h42m-76 6h28m152 17h54m43-20h24m-14 8h58m-288 16h43m-45-65h54m63-16h25m-11 3h50" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
                    <path d="M282 27V84" stroke="#215769" stroke-width="2"/>
                    <path d="M279 29Q258 64 241 78L279 75Z" fill="#FFFDF3"/>
                    <path d="M285 42L314 79 285 75Z" fill="#FFF"/>
                    <path d="M282 27L265 32 282 35Z" fill="#ED7852"/>
                    <path d="M242 82H320L311 89H253Z" fill="#185365"/>
                    <path d="M253 89H312L307 92H260Z" fill="#F49765"/>
                    <path d="M243 95H325M269 99H306M302 104H316" stroke="white" stroke-width="2" stroke-linecap="round"/>
                    <path d="M313 22q7-2 12 4 3-8 12-9m-3 19q5-1 8 3 2-5 9-6m-236-6q5-1 8 3 4-6 10-6" stroke="#376D7E" stroke-width="2" stroke-linecap="round"/>
                </g>
            </svg>

            <NoelArt v-if="scoreSkin.id === 'noel'" class="noel-hero-art" />
            <div class="hero-side">
                <div class="hero-stat coast-time" v-if="scoreSkinId === 'sea-breeze'"><span>进度</span><strong>{{ transportTickText }} <small>/ {{ transportEndText }}</small></strong></div>
                <div v-else class="hero-stat voice-stat"><span>当前声部</span><strong>{{ currentTrack?.name || "—" }}</strong></div>
                <div class="hero-stat"><span>小节</span><strong><em>{{ String(liveBar || 1).padStart(2, "0") }}</em><small>/ {{ barCount || "—" }}</small></strong></div>
                <div class="hero-stat beat-stat"><span>拍点</span><strong>{{ liveBeatNumber || "—" }}</strong></div>
            </div>
        </section>

        <section class="voice-deck">
            <div class="deck-title">
                <span>声部 <b>{{ tracks.length ? `${tracks.length} 轨` : '' }}</b></span>
                <small v-if="focusMixActive">当前声部 {{ focusLeadPercent }}%　·　伴奏 {{ focusDuckPercent }}%</small>
                <small v-else-if="otherTracks.length && voiceIsAudible && currentAudio === 'synth' && soloTrackID === -1">播放时自动突出当前声部</small>
            </div>
            <div class="voice-list" v-if="currentTrack">
                <article
                    v-for="track in [currentTrack]"
                    :key="track.id"
                    class="voice-card"
                    :class="{ active: selectedTrack === track.id, sounding: playing && playingTracks[track.id] && !muteTrackList[track.id] && (soloTrackID === -1 || soloTrackID === track.id), muted: !!muteTrackList[track.id], solo: soloTrackID === track.id }"
                >
                    <button class="voice-main" @click="showList('track')" title="切换声部或调整音量">
                        <span class="voice-index">{{ String(track.id + 1).padStart(2, "0") }}</span>
                        <span class="voice-eq" aria-hidden="true"><i></i><i></i><i></i></span>
                        <span class="voice-meta">
                            <strong>{{ track.name }}</strong>
                            <small>{{ trackSoundLabel(track) }}<template v-if="soloTrackID === track.id"> · 独奏</template><template v-if="muteTrackList[track.id]"> · 已静音</template></small>
                        </span>
                        <span v-if="scoreSkinId === 'sea-breeze'" class="voice-viewing">{{ voiceStatus }}</span>
                        <span v-else class="voice-viewing">查看中</span>
                    </button>
                    <div class="voice-controls">
                        <button class="vc-btn" :class="{ on: soloTrackID === track.id }" @click.stop="toggleSolo(track.id)" title="独奏：仅播放此声部" aria-label="独奏">独</button>
                        <button class="vc-btn" :class="{ on: !!muteTrackList[track.id] }" @click.stop="toggleMute(track.id)" title="静音 / 取消静音" aria-label="静音">静</button>
                        <label class="vc-vol" title="声部基础音量"><input type="range" min="0" max="100" step="1" :value="trackVolume[track.id] ?? 100" @input="toggleVolume(track.id, $event.target.value)" /></label>
                    </div>
                </article>
            </div>
            <div class="voice-skeleton" v-else><i></i><i></i></div>
            <div v-if="otherTracks.length" class="voice-more" :class="{ open: showOtherTracks }">
                <button
                    type="button"
                    class="vm-toggle"
                    :aria-expanded="showOtherTracks"
                    :aria-label="showOtherTracks ? '收起其他声部' : '展开其他声部'"
                    @click="showOtherTracks = !showOtherTracks"
                >
                    <span class="vm-title">更多声部 <em>{{ otherTracks.length }}</em></span>
                    <small>{{ showOtherTracks ? '收起' : '按需查看其他乐器' }}</small>
                    <i class="vm-chevron" aria-hidden="true"></i>
                </button>
                <div v-if="showOtherTracks" class="vm-list">
                    <button
                        v-for="track in otherTracks"
                        :key="'more-' + track.id"
                        type="button"
                        class="voice-chip"
                        :class="{ opening: switchingTrack === track.id }"
                        @click="changeTrack(track.id)"
                        :title="'查看 ' + track.name + ' · ' + trackSoundLabel(track)"
                    >
                        <i aria-hidden="true"></i>
                        <span>{{ track.name }}</span>
                        <small>{{ muteTrackList[track.id] ? "已静音" : trackSoundLabel(track) }}</small>
                        <b aria-hidden="true">{{ switchingTrack === track.id ? '…' : '›' }}</b>
                    </button>
                </div>
            </div>
            <div v-if="playing && !voiceIsAudible" class="voice-warning">
                <font-awesome-icon :icon='["fas", "volume-xmark"]' />当前声部未参与演奏，播放仍在继续。请检查独奏、静音和声部音量。
            </div>
        </section>

        <section class="score-stage" :class="{ 'is-loading': !ready }">
            <div v-if="scoreSkinId !== 'sea-breeze'" class="stage-topline">
                <div class="stage-voice">
                    <span class="voice-orb" :class="{ live: voiceIsSounding }"><i></i></span>
                    <div>
                        <small>当前查看声部</small>
                        <strong>{{ currentTrack?.name || "正在载入…" }}</strong>
                    </div>
                </div>
                <NoelArt v-if="scoreSkin.id === 'noel'" compact class="noel-stage-art" />
                <div class="stage-transport-readout">
                    <span class="voice-state" :class="{ live: voiceIsSounding, off: playing && !voiceIsAudible }"><i></i>{{ voiceStatus }}</span>
                    <span class="transport-clock"><b>{{ transportTickText }}</b><i>/</i>{{ transportEndText }}</span>
                </div>
            </div>
            <div class="progress-track" role="slider" tabindex="0" aria-label="播放进度"
                aria-valuemin="0" :aria-valuemax="transportEndTick" :aria-valuenow="Math.round(transportTick)" :aria-valuetext="transportTickText"
                @pointerdown.left.prevent="draggingSeek=true; $event.currentTarget.setPointerCapture($event.pointerId); previewSeek($event)"
                @pointermove="previewSeek" @pointerleave="!draggingSeek && (seekPreview=null)"
                @pointerup="commitSeek" @pointercancel="draggingSeek=false;seekPreview=null"
                @keydown.left.exact.stop.prevent="seekTick(transportTick-240)" @keydown.right.exact.stop.prevent="seekTick(transportTick+240)">
                <i :style="{ transform: 'scaleX(' + (draggingSeek && seekPreview ? seekPreview.percent : progressPercent)/100 + ')' }"></i>
                <output v-if="seekPreview" :style="{left:'clamp(77px,'+seekPreview.percent+'%,100% - 77px)'}">{{ seekPreview.label }}</output>
            </div>

            <div ref="horizontalWrap" class="score-scroll" :class='{ "horizontal-tab-view": setting.scoreStyle === "horizontal-tab" }'>
                <div ref="bassTabContainer" v-pre></div>
                <div v-if="liveBeatBox && ready" class="playback-line"
                     :style="{left:liveBeatBox.x+'px',top:liveBeatBox.y+'px',height:liveBeatBox.height+'px'}"
                     aria-hidden="true"></div>
            </div>
        </section>

        <div class="yt-margin" :class='{ "yt-margin-on": currentAudio.startsWith(`youtube-`) }'></div>

        <footer class="osu-dock" :class='{ "auto-hide": setting.toolbarAutoHide && !showTrackList && !showAudioList }'>
            <div class="dock-inner">
                <div class="dock-pick">
                    <div class="dock-select track-selector selector" ref="trackSelector">
                        <button class="dock-select-btn" @click='showList("track")'>
                            <font-awesome-icon :icon='["fas", "guitar"]' />
                    <span class="dock-select-text"><small>声部</small><strong>{{ currentTrack?.name || "载入中…" }}</strong></span>
                            <font-awesome-icon class="dock-caret" :icon='["fas", "chevron-down"]' />
                        </button>
                    </div>
                    <div class="dock-select audio-selector selector" ref="audioSelector">
                        <button class="dock-select-btn compact" @click='showList("audio")'>
                            <font-awesome-icon :icon='["fas", "volume-high"]' />
                            <span class="dock-select-text"><small>音源</small><strong>{{ currentAudio === "synth" ? "合成器" : currentAudio === "backingTrack" ? "伴奏" : currentAudio === "none" ? "静音" : "外链音轨" }}</strong></span>
                        </button>
                    </div>
                </div>

                <div class="dock-transport">
                    <button class="dock-icon-btn" @click="resetTransport(true)" title="从头播放，清除片段 (R / Home)">|◀<small>从头</small></button>
                    <button class="dock-icon-btn" @click="resetTransport(false)" title="停止并归零 (X)">■<small>停止</small></button>
                    <button class="dock-icon-btn" :class="{on:masterMuted}" :aria-pressed="masterMuted" @click="toggleMaster" title="总静音 (M)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9h4l5-5v16l-5-5H3z"/><path :d="masterMuted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q7 7 0 14'"/></svg><small>{{masterMuted?'已静音':'静音'}}</small></button>
                    <button v-if="playbackRange" class="dock-icon-btn restart" @click="playFromHighlightedRange()" title="从所选片段开始 (Shift+R)"><font-awesome-icon :icon='["fas", "rotate-left"]' /><small>片段</small></button>
                    <button class="dock-icon-btn" :class="{ on: isLooping }" @click="loop()" title="循环播放"><font-awesome-icon :icon='["fas", "repeat"]' /><small>循环</small></button>
                    <button class="dock-icon-btn" :class="{ on: enableCountIn }" @click="countIn()" title="预备拍"><font-awesome-icon :icon='["fas", "stopwatch"]' /><small>预备拍</small></button>
                    <button class="dock-play" :class="{ playing, loading: !ready }" @click="playPause" :disabled="!ready || pitchBusy" :title="playing ? '暂停 (空格)' : '播放 (空格)'">
                        <font-awesome-icon :icon='["fas", playing ? "pause" : "play"]' />
                    </button>
                    <button class="dock-icon-btn" :class="{ on: enableMetronome, disabled: currentAudio !== 'synth' }" @click="metronome()" title="节拍器"><font-awesome-icon :icon='["fas", "bell"]' /><small>节拍器</small></button>
                </div>

                <div class="dock-tuning">
                    <label class="dock-zoom" title="Ctrl + 滚轮缩放 · Ctrl + 0 还原">
                        <small>缩放</small>
                        <select :value="pageZoom" aria-label="谱面页面缩放比例" @change="choosePageZoom">
                            <option v-for="n in zoomSteps" :key="n" :value="n">{{ n }}%</option>
                        </select>
                    </label>
                    <div class="dock-speed">
                        <small>速度</small>
                        <div>
                            <button @click="speed = Math.max(20, Number(speed) - 5)" title="降低速度">−</button>
                            <input type="number" min="20" max="400" step="1" :value="speed" @change="speed=validSpeed($event.target.valueAsNumber);$event.target.value=speed" @keydown.enter.prevent="$event.target.blur()" aria-label="播放速度百分比" />
                            <b>%</b>
                            <button @click="speed = Math.min(400, Number(speed) + 5)" title="提高速度">+</button>
                        </div>
                    </div>
                    <details class="shortcut-hint">
                        <summary title="查看快捷键"><font-awesome-icon :icon='["fas", "keyboard"]' /></summary>
                        <div class="shortcut-hint-body">
                            <span><kbd>Ctrl</kbd> + 滚轮 缩放　<kbd>Ctrl + 0</kbd> 还原</span>
                            <span><kbd>空格</kbd> 播放 / 暂停</span>
                            <span><kbd>←</kbd> <kbd>→</kbd> 上一 / 下一小节</span>
                            <span><kbd>Shift</kbd> + <kbd>←</kbd> <kbd>→</kbd> 移动 5 小节</span>
                            <span><kbd>T</kbd> 声部列表　<kbd>M</kbd> 总静音</span>
                            <span><kbd>1</kbd>–<kbd>9</kbd> 独奏对应声部</span>
                            <span><kbd>R</kbd> / Home 从头　<kbd>X</kbd> 停止</span>
                            <span><kbd>Shift + R</kbd> 重播片段</span>
                            <span><kbd>[</kbd> <kbd>]</kbd> 变速 5%　<kbd>Esc</kbd> 返回</span>
                        </div>
                    </details>
                </div>
            </div>

            <div class="track-list list" v-if="showTrackList" ref="trackList">
                <div class="list-header">
                    <div><small>声部</small><strong>独奏、静音与音量</strong></div>
                    <button class="list-close" @click="showTrackList = false" title="关闭"><font-awesome-icon :icon='["fas", "xmark"]' /></button>
                </div>
                    <div class="track item" v-for="track in tracks" :key="track.id" :class="{ active: selectedTrack === track.id, playing: playingTracks[track.id] }">
                    <div class="name" @click="changeTrack(track.id)">
                        <span class="track-pip"></span>{{ track.name }}
                    </div>
                    <div class="list-button solo" @click="toggleSolo(track.id)" :class="{ active: soloTrackID === track.id }">独奏</div>
                    <div class="list-button mute" @click="toggleMute(track.id)" :class="{ active: muteTrackList[track.id] }">静音</div>
                    <div class="list-button select-percentage">
                        音量 <input type="number" min="0" max="100" step="1" :value="trackVolume[track.id] ?? 100" @input="toggleVolume(track.id, $event.target.value)" /> %
                    </div>
                </div>
            </div>

            <div class="audio-list list" v-if="showAudioList" ref="audioList">
                <div class="list-header">
                    <div><small>音源</small><strong>选择播放方式</strong></div>
                    <button class="list-close" @click="showAudioList = false" title="关闭"><font-awesome-icon :icon='["fas", "xmark"]' /></button>
                </div>
                <div class="audio item" @click="audioSynth" :class='{ active: currentAudio === "synth" }'>
                    <div class="name"><font-awesome-icon :icon='["fas", "wave-square"]' /> 合成器</div>
                </div>
                <section class="guitar-tone" v-if="currentAudio==='synth'" @click.stop>
                    <header>吉他演奏 <small>{{pitchBusy?'正在更新…':'切换时暂停并保留位置'}}</small></header>
                    <div role="group" aria-label="吉他演奏模式">
                        <button v-for="p in [['natural','自然'],['score','按谱'],['native','原生']]" :key="p[0]"
                            type="button" :disabled="!ready || pitchBusy" :aria-pressed="pitchMode===p[0]"
                            @click="changePitchMode(p[0])">{{p[1]}}</button>
                    </div>
                    <p v-if="pitchWarning" role="status">{{pitchWarning}}</p>
                    <p v-else-if="pitchMode==='natural'">自动调整简单推弦的到音时间，保留谱面标注的慢推。</p>
                    <p v-else-if="pitchMode==='score'">保留谱面弯音时间点，平滑推弦、揉弦和摇把。</p>
                    <p v-else>使用 alphaTab 原生回放，便于对照。</p>
                </section>
                <div class="audio item" @click="audioBackingTrack" :class='{ active: currentAudio === "backingTrack" }' v-if="enableBackingTrack">
                    <div class="name"><font-awesome-icon :icon='["fas", "compact-disc"]' /> 内置伴奏</div>
                </div>
                <div class="audio item" @click="audioYoutube(youtube.videoID)" v-for="youtube in youtubeList" :key="youtube.id" :class='{ active: currentAudio === "youtube-" + youtube.videoID }'>
                    <div class="name"><font-awesome-icon :icon='["fas", "link"]' /> YouTube · {{ youtube.videoID }}</div>
                </div>
                <div class="audio item" @click="audioFile(audio.filename)" v-for="audio in audioList" :key="audio.filename" :class='{ active: currentAudio === "audio-" + audio.filename }'>
                    <div class="name"><font-awesome-icon :icon='["fas", "file"]' /> {{ audio.filename }}</div>
                </div>
                <div class="audio item" @click='currentAudio = "none"; closeAllList()' :class='{ active: currentAudio === "none" }'>
                    <div class="name"><font-awesome-icon :icon='["fas", "volume-xmark"]' /> 仅看谱（无音频）</div>
                </div>
                <div class="audio-manage" v-if="isLoggedIn">
                    <router-link :to="`/tab/${tab.id}/edit/audio`">管理外链与伴奏音频 →</router-link>
                </div>
            </div>

            <!-- v-show：YouTube 播放器节点由外部脚本接管 -->
            <div v-show='currentAudio.startsWith("youtube-") || currentAudio.startsWith("audio-")' class="player-container">
                <div class="sync-offset" v-if='syncMethod === "simple" && isLoggedIn'>
                    音画同步偏移：<input type="number" class="form-control" min="-100000" max="100000" step="0.1" v-model="simpleSyncSecond" /> 秒
                </div>
                <div v-show='currentAudio.startsWith("youtube-")'>
                    <div ref="youtube" class="player"></div>
                </div>
                <audio ref="audioPlayer" class="player" controls v-show='currentAudio.startsWith("audio-")' hidden></audio>
            </div>
        </footer>

        <Transition name="score-skins">
            <SkinManager v-if="scoreSkinOpen" kind="score" @close="closeScoreSkins" />
        </Transition>
    </div>
</template>

<style scoped lang="scss">
$dock-height: 96px;

.score-page {
    --dock-h: #{$dock-height};
    position: relative;
    isolation: isolate;
    min-height: 100vh;
    padding: 0 28px 176px;
    overflow-x: hidden;
    color: var(--sk-text, #f6f2e7);
    background: var(--sk-bg, #061713);
    font-family: "Inter", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    -webkit-font-smoothing: antialiased;

    // Full-screen overlays (the player dock and skin picker) must keep their own
    // fixed positioning. A blanket `position: relative` on every child used to
    // push the dock to the bottom of the (tall) score instead of the viewport.
    > *:not(.score-bg):not(.osu-dock):not(.skin-backdrop) {
        position: relative;
        z-index: 1;
    }

    button {
        font-family: inherit;
    }
}

.score-bg {
    position: fixed;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background:
        radial-gradient(ellipse 58% 38% at 8% -8%, color-mix(in srgb, var(--sk-accent) 20%, transparent), transparent 68%),
        radial-gradient(ellipse 45% 42% at 100% 4%, color-mix(in srgb, var(--sk-accent-alt) 16%, transparent), transparent 70%),
        linear-gradient(180deg, var(--sk-bg), color-mix(in srgb, var(--sk-bg) 86%, #000) 48%, var(--sk-bg));
}

.score-bg i,
.score-bg b {
    position: absolute;
    inset: 0;
    display: block;
}

.score-bg i:nth-child(1) {
    background-image:
        radial-gradient(circle at 20% 30%, color-mix(in srgb, var(--sk-text) 55%, transparent) 0 1px, transparent 1.8px),
        radial-gradient(circle at 72% 62%, color-mix(in srgb, var(--sk-text) 42%, transparent) 0 1.5px, transparent 2.3px),
        radial-gradient(circle at 46% 84%, color-mix(in srgb, var(--sk-accent) 62%, transparent) 0 1px, transparent 1.8px);
    background-size: 173px 157px, 239px 223px, 293px 271px;
    opacity: 0.32;
    -webkit-mask-image: linear-gradient(180deg, #000, transparent 76%);
    mask-image: linear-gradient(180deg, #000, transparent 76%);
}

.score-bg i:nth-child(2) {
    background: radial-gradient(ellipse 48% 36% at 50% 44%, transparent 40%, color-mix(in srgb, #000 36%, transparent));
}

.score-bg b {
    inset: -30% -10% auto;
    height: 100%;
    background: linear-gradient(116deg, transparent 30%, color-mix(in srgb, var(--sk-accent) 7%, transparent) 47%, transparent 58%);
    transform: rotate(-4deg);
}

.score-page[data-skin="noel"] .score-bg i:nth-child(3) {
    background-image:
        radial-gradient(ellipse 2px 2px at 30% 20%, #fff 50%, transparent 65%),
        radial-gradient(ellipse 1.5px 1.5px at 70% 60%, #fff 50%, transparent 65%),
        radial-gradient(circle at 12% 72%, #fff 0 1.2px, transparent 2px),
        radial-gradient(circle at 88% 34%, var(--sk-accent) 0 1.4px, transparent 2.2px);
    background-size: 317px 281px, 191px 173px, 251px 229px, 337px 307px;
    opacity: 0.42;
    animation: snowDrift 28s linear infinite alternate;
}

@keyframes snowDrift {
    from { transform: translate3d(0, -12px, 0); }
    to { transform: translate3d(-26px, 28px, 0); }
}

/* ---------- Top bar ---------- */
.score-topbar {
    width: min(1480px, 100%);
    height: 68px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    border-bottom: 1px solid color-mix(in srgb, var(--sk-border) 58%, transparent);
}

.score-breadcrumb {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    color: var(--sk-muted);
    font-size: 12px;
    letter-spacing: 0.04em;
}

.score-back {
    width: 34px;
    height: 34px;
    flex: 0 0 34px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--sk-border) 90%, transparent);
    color: var(--sk-text);
    background: color-mix(in srgb, var(--sk-surface) 72%, transparent);
    text-decoration: none;
    transition: 0.18s ease;

    &:hover {
        border-color: var(--sk-accent);
        color: var(--sk-accent);
        transform: translateX(-2px);
    }
}

.crumb-slash,
.crumb-dot {
    opacity: 0.38;
}

.crumb-label {
    text-transform: uppercase;
    font-weight: 700;
    color: var(--sk-sub-ink);
}

.crumb-title {
    color: var(--sk-text);
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 42vw;
}

.score-top-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
}

.skin-pill,
.score-skin-btn,
.score-ghost-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 13px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 650;
    white-space: nowrap;
}

.skin-pill {
    color: var(--sk-accent);
    background: color-mix(in srgb, var(--sk-accent) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--sk-accent) 30%, transparent);

    i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--sk-accent);
        box-shadow: 0 0 9px var(--sk-accent);
    }
}

.score-skin-btn,
.score-ghost-btn {
    border: 1px solid color-mix(in srgb, var(--sk-border) 96%, transparent);
    background: color-mix(in srgb, var(--sk-surface) 80%, transparent);
    color: var(--sk-text);
    transition: 0.18s ease;

    &:hover {
        border-color: var(--sk-accent);
        color: var(--sk-accent);
        background: color-mix(in srgb, var(--sk-accent) 10%, var(--sk-surface));
    }
}

.score-skin-btn {
    color: var(--sk-paper);
    background: var(--sk-accent);
    border-color: transparent;
    box-shadow: 0 8px 20px color-mix(in srgb, var(--sk-accent) 24%, transparent);

    &:hover {
        color: var(--sk-paper);
        background: color-mix(in srgb, var(--sk-accent) 88%, #fff);
        border-color: transparent;
    }
}

.score-ghost-btn {
    padding: 0 11px;
}

/* ---------- Hero ---------- */
.score-hero {
    width: min(1480px, 100%);
    margin: 0 auto;
    padding: 28px 4px 24px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 28px;
}

.hero-copy {
    min-width: 0;

    h1 {
        margin: 8px 0 10px;
        color: var(--sk-text);
        font-size: clamp(34px, 4.3vw, 58px);
        line-height: 1.04;
        font-weight: 850;
        letter-spacing: -0.035em;
        overflow-wrap: anywhere;
        text-shadow: 0 18px 50px color-mix(in srgb, #000 38%, transparent);
    }
}

.hero-eyebrow {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    color: var(--sk-accent);
    font-size: 10px;
    line-height: 1.4;
    font-weight: 800;
    letter-spacing: 0.19em;
    text-transform: uppercase;

    > span:not(.live-pip) {
        opacity: 0.5;
    }
}

.live-pip {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--sk-accent);
    box-shadow: 0 0 10px var(--sk-accent);
}

.hero-sub {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 10px;
    color: var(--sk-sub-ink);
    font-size: 13px;
}

.hero-zh {
    color: var(--sk-muted);
    margin-right: 2px;
}

.hero-diff,
.hero-key {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 11px;
    border-radius: 999px;
    font-weight: 750;
    font-size: 12px;
}

.hero-diff {
    color: var(--sk-paper);
    background: var(--sk-accent);

    small {
        font-size: 10px;
        font-weight: 700;
        opacity: 0.72;
    }
}

.hero-key {
    border: 1px solid color-mix(in srgb, var(--sk-border) 94%, transparent);
    background: color-mix(in srgb, var(--sk-surface) 72%, transparent);
    color: var(--sk-text);
}

.hero-side {
    display: flex;
    align-items: stretch;
    gap: 0;
    flex-shrink: 0;
    padding-bottom: 4px;
}

.hero-stat {
    min-width: 74px;
    max-width: 230px;
    padding: 2px 18px;
    border-left: 1px solid color-mix(in srgb, var(--sk-border) 74%, transparent);
    display: flex;
    flex-direction: column;
    gap: 5px;

    > span {
        color: var(--sk-muted);
        font-size: 10px;
        letter-spacing: 0.1em;
        font-weight: 700;
    }

    > strong {
        color: var(--sk-text);
        font-size: 19px;
        line-height: 1.15;
        font-weight: 780;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
    }

    em {
        color: var(--sk-accent);
        font-style: normal;
        font-size: 24px;
    }

    small {
        color: var(--sk-muted);
        font-size: 11px;
        font-weight: 600;
        margin-left: 4px;
    }
}

.voice-stat {
    min-width: 120px;

    strong {
        max-width: 220px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 14px;
        line-height: 1.35;
    }
}

.beat-stat {
    min-width: 62px;
    padding-right: 4px;
}

/* ---------- Score stage ---------- */
.score-stage {
    width: min(1480px, 100%);
    margin: 12px auto 0;
    position: relative;
    border-radius: 24px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 76%, transparent);
    background: var(--sk-paper);
    box-shadow:
        0 32px 80px color-mix(in srgb, #000 36%, transparent),
        0 1px 0 color-mix(in srgb, #fff 6%, transparent) inset;
    overflow: hidden;
}

.score-page[data-skin="noel"] .score-stage {
    border-color: color-mix(in srgb, var(--sk-accent) 22%, var(--sk-border));
    box-shadow:
        0 32px 90px rgba(0, 0, 0, 0.42),
        0 0 0 1px color-mix(in srgb, var(--sk-accent) 7%, transparent) inset,
        0 1px 0 color-mix(in srgb, #fff 6%, transparent) inset;
}

.stage-topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    min-height: 64px;
    padding: 12px 22px;
    background: color-mix(in srgb, var(--sk-surface) 62%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--sk-border) 58%, transparent);
}

.stage-voice {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;

    > div {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }

    small {
        color: var(--sk-muted);
        font-size: 9px;
        font-weight: 750;
        letter-spacing: 0.13em;
    }

    strong {
        color: var(--sk-text);
        font-size: 14px;
        line-height: 1.25;
        font-weight: 730;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 38vw;
    }
}

.voice-orb {
    width: 34px;
    height: 34px;
    flex: 0 0 34px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--sk-accent) 42%, var(--sk-border));
    background: color-mix(in srgb, var(--sk-accent) 11%, transparent);
    transition: 0.24s ease;

    i {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--sk-accent);
        box-shadow: 0 0 10px var(--sk-accent);
    }

    &.live {
        background: var(--sk-accent);
        border-color: var(--sk-accent);
        box-shadow: 0 0 0 5px color-mix(in srgb, var(--sk-accent) 12%, transparent), 0 0 24px color-mix(in srgb, var(--sk-accent) 40%, transparent);

        i {
            background: var(--sk-paper);
            box-shadow: none;
            animation: orbPulse 0.75s ease-in-out infinite alternate;
        }
    }
}

.stage-transport-readout {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-shrink: 0;
}

.voice-state {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--sk-sub-ink);
    font-size: 11px;
    font-weight: 650;
    white-space: nowrap;

    i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--sk-muted);
    }

    &.live {
        color: var(--sk-accent);

        i {
            background: var(--sk-accent);
            box-shadow: 0 0 8px var(--sk-accent);
            animation: dotBlink 0.72s ease-in-out infinite alternate;
        }
    }

    &.off {
        color: var(--sk-accent-alt);
    }
}

.transport-clock {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
    color: var(--sk-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;

    b {
        color: var(--sk-text);
        font-weight: 650;
    }

    i {
        font-style: normal;
        opacity: 0.35;
    }
}

.progress-track {
    height: 3px;
    background: color-mix(in srgb, var(--sk-border) 45%, transparent);
    overflow: hidden;

    i {
        display: block;
        height: 100%;
        min-width: 0;
        border-radius: 0 3px 3px 0;
        background: linear-gradient(90deg, var(--sk-accent), var(--sk-accent-alt));
        box-shadow: 0 0 10px var(--sk-accent);
        transform-origin:left center; transition:transform .1s linear;
    }
}

.score-scroll {
    position: relative;
    padding: 20px 22px 44px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-color: color-mix(in srgb, var(--sk-border) 80%, transparent) transparent;
    scrollbar-width: thin;

    :deep(.at-surface) {
        position: relative;
        background: transparent !important;
    }

    :deep(.at-cursor-beat) {
        opacity: 0 !important;
    }

    :deep(.at-cursor-bar) {
        opacity: 0 !important;
    }

    :deep(.at-selection div) {
        background: color-mix(in srgb, var(--sk-accent) 22%, transparent) !important;
    }
}

/* horizontal 模式依赖这些布局约定；不要删除 */
.horizontal-tab-view {
    position: relative;
    width: 100%;
    margin: 0;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 4%, #000 96%, transparent 100%);
    mask-image: linear-gradient(90deg, transparent 0%, #000 4%, #000 96%, transparent 100%);

    :deep(.at-surface) {
        overflow: visible !important;
    }

}

.playback-line {
    position:absolute;
    width:2px;
    z-index:8;
    pointer-events:none;
    background:var(--sk-accent);
    transform:translateX(-50%);
    will-change:left,top;
}

/* ---------- Voice deck ---------- */
.voice-deck {
    width: min(1480px, 100%);
    margin: 14px auto 0;
}

.deck-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 0 4px 10px;

    > span {
        color: var(--sk-text);
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.18em;

        b {
            color: var(--sk-accent);
            font-weight: 700;
            margin-left: 6px;
            letter-spacing: 0.05em;
        }
    }

    > small {
        color: var(--sk-muted);
        font-size: 11px;
    }
}

.voice-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: 10px;
}

.voice-more {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 9px;
    min-width: 0;

    .vm-toggle {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 28px;
        padding: 0 10px;
        border: 1px dashed color-mix(in srgb, var(--sk-border) 82%, transparent);
        border-radius: 9px;
        background: color-mix(in srgb, var(--sk-surface) 50%, transparent);
        color: var(--sk-text);
        font: inherit;
        cursor: pointer;
        transition: border-color 0.16s ease, background 0.16s ease;

        > small {
            color: var(--sk-muted);
            font-size: 10.5px;
            font-weight: 550;
            white-space: nowrap;
        }

        &:hover, &:focus-visible {
            outline: none;
            border-style: solid;
            border-color: color-mix(in srgb, var(--sk-accent) 60%, var(--sk-border));
            background: color-mix(in srgb, var(--sk-accent) 8%, var(--sk-surface));
        }
    }

    .vm-chevron {
        width: 6px;
        height: 6px;
        margin: -2px 1px 0 1px;
        border-right: 1.6px solid currentColor;
        border-bottom: 1.6px solid currentColor;
        transform: rotate(45deg);
        opacity: 0.72;
        transition: transform 0.18s ease, margin 0.18s ease;
    }

    &.open .vm-chevron { transform: rotate(225deg); margin-top: 4px; }

    .vm-title {
        flex: 0 0 auto;
        color: var(--sk-muted);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;

        em {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 17px;
            height: 17px;
            margin-left: 3px;
            padding: 0 4px;
            border-radius: 6px;
            background: color-mix(in srgb, var(--sk-text) 8%, transparent);
            color: var(--sk-text);
            font-style: normal;
            font-size: 10px;
            font-variant-numeric: tabular-nums;
        }
    }

    .vm-list {
        display: flex;
        flex: 1 1 auto;
        flex-wrap: wrap;
        gap: 7px;
        min-width: 0;
    }

    .voice-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        height: 32px;
        padding: 0 9px 0 10px;
        border: 1px dashed color-mix(in srgb, var(--sk-border) 88%, transparent);
        border-radius: 10px;
        background: color-mix(in srgb, var(--sk-surface) 58%, transparent);
        color: var(--sk-text);
        font: inherit;
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
        transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;

        > i {
            flex: 0 0 6px;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--sk-muted);
            opacity: 0.68;
            transition: background 0.16s ease, box-shadow 0.16s ease;
        }

        > span {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        > small {
            color: var(--sk-muted);
            font-size: 10.5px;
            font-weight: 500;
            white-space: nowrap;
        }

        > b {
            margin-left: 2px;
            color: var(--sk-accent);
            font-size: 17px;
            font-weight: 500;
            line-height: 1;
        }

        &:hover, &:focus-visible {
            outline: none;
            border-style: solid;
            border-color: color-mix(in srgb, var(--sk-accent) 60%, var(--sk-border));
            background: color-mix(in srgb, var(--sk-accent) 9%, var(--sk-surface));
            box-shadow: 0 5px 16px color-mix(in srgb, #000 16%, transparent);
            transform: translateY(-1px);

            > i {
                background: var(--sk-accent);
                box-shadow: 0 0 8px var(--sk-accent);
                opacity: 1;
            }
        }

        &.opening {
            opacity: 0.62;
            pointer-events: none;

            > b {
                letter-spacing: 0.08em;
            }
        }
    }
}

.voice-card {
    position: relative;
    display: flex;
    align-items: stretch;
    min-width: 0;
    border: 1px solid color-mix(in srgb, var(--sk-border) 76%, transparent);
    border-radius: 17px;
    background: color-mix(in srgb, var(--sk-surface) 76%, transparent);
    overflow: hidden;
    transition: border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;

    &:hover {
        border-color: color-mix(in srgb, var(--sk-accent) 48%, var(--sk-border));
        transform: translateY(-1px);
    }

    &.active {
        border-color: color-mix(in srgb, var(--sk-accent) 76%, var(--sk-border));
        background: linear-gradient(120deg, color-mix(in srgb, var(--sk-accent) 11%, var(--sk-surface)), color-mix(in srgb, var(--sk-surface) 88%, transparent));
        box-shadow:
            0 0 0 1px color-mix(in srgb, var(--sk-accent) 28%, transparent),
            0 12px 32px color-mix(in srgb, #000 22%, transparent);
    }

    &.muted:not(.active) {
        opacity: 0.68;
    }

    &.sounding::before {
        content: "";
        position: absolute;
        left: 0;
        top: 13px;
        bottom: 13px;
        width: 3px;
        border-radius: 0 3px 3px 0;
        background: var(--sk-accent);
        box-shadow: 0 0 14px var(--sk-accent);
        z-index: 1;
    }
}

.voice-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 11px 6px 11px 12px;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--sk-accent);
        outline-offset: -3px;
        border-radius: 15px;
    }
}

.voice-index {
    width: 15px;
    flex: 0 0 15px;
    color: var(--sk-muted);
    font-family: "Cascadia Code", Consolas, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.02em;
}

.voice-card.active .voice-index {
    color: var(--sk-accent);
}

.voice-eq {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 1.5px;
    width: 12px;
    height: 18px;
    flex: 0 0 12px;

    i {
        display: block;
        width: 3px;
        height: 4px;
        border-radius: 2px;
        background: var(--sk-muted);
        opacity: 0.42;
    }
}

.voice-card.sounding .voice-eq i {
    background: var(--sk-accent);
    opacity: 1;
    height:17px;transform-origin:center bottom;
    animation: eqBar 0.58s ease-in-out infinite alternate;

    &:nth-child(1) { animation-delay: -0.18s; }
    &:nth-child(2) { animation-delay: -0.42s; }
    &:nth-child(3) { animation-delay: -0.06s; }
}

.voice-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;

    strong {
        color: var(--sk-text);
        font-size: 13px;
        line-height: 1.3;
        font-weight: 720;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    small {
        color: var(--sk-muted);
        font-size: 10.5px;
        line-height: 1.25;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}

.voice-viewing {
    flex-shrink: 0;
    padding: 3px 6px;
    border-radius: 999px;
    background: var(--sk-accent);
    color: var(--sk-paper);
    font-size: 9px;
    line-height: 1.4;
    font-weight: 800;
    letter-spacing: 0.02em;
    white-space: nowrap;
}

.voice-controls {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 8px 0 7px;
    border-left: 1px solid color-mix(in srgb, var(--sk-border) 56%, transparent);
}

.vc-btn {
    width: 24px;
    height: 25px;
    display: grid;
    place-items: center;
    flex: 0 0 24px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 84%, transparent);
    border-radius: 8px;
    background: transparent;
    color: var(--sk-muted);
    font-size: 10px;
    font-weight: 800;
    cursor: pointer;
    transition: 0.16s ease;

    &:hover {
        color: var(--sk-text);
        border-color: var(--sk-accent);
    }

    &.on {
        color: var(--sk-paper);
        background: var(--sk-accent);
        border-color: var(--sk-accent);
    }
}

.vc-vol {
    display: flex;
    align-items: center;
    margin: 0 0 0 1px;
    transition: opacity 180ms ease;

    &.ducked {
        opacity: 0.56;
    }

    input {
        width: 42px;
        height: 16px;
        accent-color: var(--sk-accent);
        cursor: pointer;
    }
}

.voice-skeleton {
    display: flex;
    gap: 10px;

    i {
        display: block;
        flex: 1;
        height: 54px;
        border-radius: 17px;
        border: 1px solid color-mix(in srgb, var(--sk-border) 45%, transparent);
        position:relative; overflow:hidden;
        &::after {
            content:"";position:absolute;inset:0;
            background:linear-gradient(100deg,transparent 20%,color-mix(in srgb,var(--sk-border) 25%,transparent) 42%,transparent 64%);
            animation:skeleton 1.7s linear infinite;
        }

    }
}

.voice-warning {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    padding: 10px 13px;
    border: 1px solid color-mix(in srgb, var(--sk-accent-alt) 30%, transparent);
    border-radius: 12px;
    color: var(--sk-accent-alt);
    background: color-mix(in srgb, var(--sk-accent-alt) 7%, transparent);
    font-size: 11px;
    line-height: 1.45;
}

.yt-margin {
    height: 10px;
}

.yt-margin-on {
    height: 46px;
}

/* ---------- osu!-like floating dock ---------- */
.osu-dock {
    position: fixed;
    left: 50%;
    bottom: 16px;
    width: min(1180px, calc(100vw - 30px));
    transform: translateX(-50%);
    z-index: 1000;
    transition: transform 0.24s ease, opacity 0.2s ease;

    &.auto-hide {
        transform: translate(-50%, calc(100% - 20px));
        opacity: 0.76;

        &:hover,
        &:focus-within {
            transform: translate(-50%, 0);
            opacity: 1;
        }
    }
}

.dock-inner {
    display: grid;
    grid-template-columns: minmax(230px, 1fr) auto minmax(220px, 1fr);
    align-items: center;
    gap: 16px;
    min-height: 78px;
    padding: 11px 16px;
    border-radius: 25px;
    border: 1px solid color-mix(in srgb, var(--sk-accent) 22%, var(--sk-border));
    background: color-mix(in srgb, color-mix(in srgb, var(--sk-surface) 91%, #000) 92%, transparent);
    box-shadow:
        0 26px 60px color-mix(in srgb, #000 48%, transparent),
        0 0 0 1px color-mix(in srgb, #fff 4%, transparent) inset,
        0 1px 0 color-mix(in srgb, #fff 7%, transparent) inset;
    -webkit-backdrop-filter: blur(22px) saturate(1.25);
    backdrop-filter: blur(22px) saturate(1.25);
}

.dock-pick {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
}

.dock-select {
    min-width: 0;
}

.dock-select-btn {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    max-width: 245px;
    height: 50px;
    padding: 0 11px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 72%, transparent);
    border-radius: 14px;
    background: color-mix(in srgb, var(--sk-paper) 42%, transparent);
    color: var(--sk-text);
    cursor: pointer;
    transition: 0.18s ease;
    text-align: left;

    > svg {
        flex: 0 0 auto;
        color: var(--sk-accent);
        font-size: 13px;
    }

    &:hover {
        border-color: color-mix(in srgb, var(--sk-accent) 60%, var(--sk-border));
        background: color-mix(in srgb, var(--sk-accent) 7%, var(--sk-paper));
    }

    &.compact {
        max-width: 142px;

        > svg:first-child {
            color: var(--sk-accent-alt);
        }
    }
}

.dock-caret {
    flex: 0 0 auto;
    color: var(--sk-muted) !important;
    font-size: 9px !important;
    opacity: 0.7;
}

.dock-select-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;

    small {
        color: var(--sk-muted);
        font-size: 9px;
        line-height: 1.25;
        font-weight: 700;
        letter-spacing: 0.08em;
    }

    strong {
        color: var(--sk-text);
        font-size: 12px;
        line-height: 1.35;
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 152px;
    }
}

.dock-transport {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
}

.dock-icon-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    width: 44px;
    height: 48px;
    border: 0;
    border-radius: 13px;
    background: transparent;
    color: var(--sk-muted);
    font-size: 15px;
    cursor: pointer;
    transition: 0.17s ease;

    small {
        font-size: 8px;
        line-height: 1;
        font-weight: 650;
        white-space: nowrap;
    }

    &:hover {
        color: var(--sk-text);
        background: color-mix(in srgb, var(--sk-border) 30%, transparent);
    }

    &.on {
        color: var(--sk-accent);
        background: color-mix(in srgb, var(--sk-accent) 11%, transparent);
    }

    &.restart {
        color: var(--sk-accent-alt);
    }

    &.disabled {
        opacity: 0.34;
        pointer-events: none;
    }
}

.dock-play {
    width: 54px;
    height: 54px;
    flex: 0 0 54px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: var(--sk-accent);
    color: var(--sk-paper);
    font-size: 18px;
    cursor: pointer;
    box-shadow:
        0 6px 22px color-mix(in srgb, var(--sk-accent) 34%, transparent),
        0 0 0 5px color-mix(in srgb, var(--sk-accent) 11%, transparent);
    transition: 0.18s ease;

    &:hover:not(:disabled) {
        transform: scale(1.06);
        background: color-mix(in srgb, var(--sk-accent) 86%, #fff);
    }

    &:active:not(:disabled) {
        transform: scale(0.96);
    }

    &:disabled {
        cursor: default;
        opacity: 0.45;
        filter: saturate(0.6);
    }

    &.playing {
        background: var(--sk-accent-alt);
        color: #fff;
        box-shadow:
            0 6px 22px color-mix(in srgb, var(--sk-accent-alt) 36%, transparent),
            0 0 0 5px color-mix(in srgb, var(--sk-accent-alt) 13%, transparent);
    }
}

.dock-tuning {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 9px;
    min-width: 0;
}

.dock-speed {
    display: flex;
    flex-direction: column;
    gap: 4px;

    > small {
        color: var(--sk-muted);
        font-size: 8px;
        font-weight: 750;
        letter-spacing: 0.12em;
    }

    > div {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 27px;
        padding: 0 4px;
        border: 1px solid color-mix(in srgb, var(--sk-border) 72%, transparent);
        border-radius: 10px;
        background: color-mix(in srgb, var(--sk-paper) 44%, transparent);
    }

    button {
        width: 21px;
        height: 21px;
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--sk-muted);
        font-size: 14px;
        line-height: 1;
        cursor: pointer;

        &:hover {
            color: var(--sk-text);
            background: color-mix(in srgb, var(--sk-border) 34%, transparent);
        }
    }

    input {
        width: 38px;
        height: 21px;
        border: 0;
        outline: 0;
        padding: 0;
        background: transparent;
        color: var(--sk-text);
        font-family: "Cascadia Code", Consolas, monospace;
        font-size: 11px;
        font-weight: 650;
        text-align: center;
        -moz-appearance: textfield;
        appearance: textfield;

        &::-webkit-inner-spin-button,
        &::-webkit-outer-spin-button {
            -webkit-appearance: none;
            margin: 0;
        }
    }

    b {
        color: var(--sk-muted);
        font-size: 10px;
        font-weight: 600;
    }
}

.shortcut-hint {
    position: relative;

    summary {
        list-style: none;
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border: 1px solid color-mix(in srgb, var(--sk-border) 72%, transparent);
        border-radius: 11px;
        color: var(--sk-sub-ink);
        cursor: pointer;
        transition: 0.18s ease;

        &::-webkit-details-marker {
            display: none;
        }

        &:hover {
            color: var(--sk-text);
            border-color: var(--sk-accent);
        }
    }

    &[open] summary {
        color: var(--sk-paper);
        border-color: var(--sk-accent);
        background: var(--sk-accent);
    }
}

.shortcut-hint-body {
    position: absolute;
    right: 0;
    bottom: calc(100% + 16px);
    width: 280px;
    padding: 13px;
    border-radius: 16px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 90%, transparent);
    background: var(--sk-surface);
    box-shadow: 0 18px 44px color-mix(in srgb, #000 44%, transparent);
    display: flex;
    flex-direction: column;
    gap: 8px;

    span {
        display: flex;
        align-items: center;
        gap: 5px;
        color: var(--sk-sub-ink);
        font-size: 10.5px;
        line-height: 1.4;
        white-space: nowrap;
    }

    kbd {
        display: inline-block;
        min-width: 21px;
        padding: 2px 5px;
        border-radius: 5px;
        border: 1px solid color-mix(in srgb, var(--sk-border) 90%, transparent);
        background: color-mix(in srgb, var(--sk-paper) 60%, transparent);
        color: var(--sk-text);
        font-family: "Cascadia Code", Consolas, monospace;
        font-size: 9px;
        font-weight: 650;
        text-align: center;
        box-shadow: 0 1px 0 color-mix(in srgb, #000 20%, transparent);
    }
}

/* ---------- Popovers ---------- */
.list {
    position: absolute;
    left: 0;
    bottom: calc(100% + 14px);
    width: min(680px, calc(100vw - 36px));
    max-height: min(54vh, 450px);
    overflow: auto;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 96%, transparent);
    border-radius: 21px;
    background: color-mix(in srgb, var(--sk-surface) 97%, #000);
    color: var(--sk-text);
    box-shadow: 0 24px 60px color-mix(in srgb, #000 50%, transparent);
    z-index: 1010;
}

.guitar-tone {
    padding: 9px 12px 12px;
    margin: 4px 0 9px;
    border-radius: 12px;
    background: color-mix(in srgb,var(--sk-text) 6%,transparent);
    header {display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;font-size:13px}
    small,p {font-size:11px;font-weight:400;color:var(--sk-sub-ink)}
    p {margin:7px 0 0;line-height:1.5}
    div {display:flex;gap:6px;margin-top:9px}
    button {flex:1;padding:6px 0;border-radius:8px;border:1px solid var(--sk-border);background:transparent;color:var(--sk-text);font-size:13px}
    button[aria-pressed="true"] {background:#88f5ed;color:#142c31;border-color:transparent;font-weight:700}
    button:focus-visible {outline:2px solid var(--sk-text)}
}
.audio-list {
    width: min(440px, calc(100vw - 36px));
}

.list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 5px 11px;

    > div:first-child {
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    small {
        color: var(--sk-accent);
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.17em;
    }

    strong {
        font-size: 14px;
        font-weight: 750;
    }
}

.list-close {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--sk-border) 70%, transparent);
    border-radius: 9px;
    background: transparent;
    color: var(--sk-muted);
    cursor: pointer;

    &:hover {
        color: var(--sk-text);
        border-color: var(--sk-accent);
    }
}

.track.item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 9px;
    margin-top: 5px;
    border: 1px solid transparent;
    border-radius: 12px;
    transition: 0.15s ease;

    &:hover {
        background: color-mix(in srgb, var(--sk-border) 18%, transparent);
    }

    &.active {
        border-color: color-mix(in srgb, var(--sk-accent) 38%, transparent);
        background: color-mix(in srgb, var(--sk-accent) 9%, transparent);
    }

    .name {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--sk-text);
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
    }

    &.active .name {
        color: var(--sk-accent);
    }
}

.track-pip {
    width: 6px;
    height: 6px;
    flex: 0 0 6px;
    border-radius: 50%;
    background: var(--sk-muted);
    opacity: 0.55;
}

.track.item.active .track-pip {
    background: var(--sk-accent);
    opacity: 1;
    box-shadow: 0 0 8px var(--sk-accent);
}

.track.item.playing .track-pip {
    animation: dotBlink 0.6s ease-in-out infinite alternate;
}

.list-button {
    flex: 0 0 auto;
    height: 27px;
    padding: 0 9px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 1px solid color-mix(in srgb, var(--sk-border) 80%, transparent);
    border-radius: 8px;
    background: transparent;
    color: var(--sk-muted);
    font-size: 10px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;

    &:hover {
        color: var(--sk-text);
        border-color: var(--sk-accent);
    }

    &.active {
        color: var(--sk-paper);
        border-color: var(--sk-accent);
        background: var(--sk-accent);
    }
}

.list-button.select-percentage {
    cursor: default;

    input {
        width: 43px;
        padding: 2px 3px;
        border: 1px solid color-mix(in srgb, var(--sk-border) 85%, transparent);
        border-radius: 6px;
        background: var(--sk-paper);
        color: var(--sk-text);
        font-size: 10px;
        text-align: center;
    }
}

.audio.item {
    padding: 10px 11px;
    margin-top: 5px;
    border: 1px solid transparent;
    border-radius: 11px;
    color: var(--sk-sub-ink);
    font-size: 12px;
    cursor: pointer;
    transition: 0.15s ease;

    .name {
        display: flex;
        align-items: center;
        gap: 9px;
        overflow-wrap: anywhere;
    }

    &:hover {
        background: color-mix(in srgb, var(--sk-border) 19%, transparent);
        color: var(--sk-text);
    }

    &.active {
        color: var(--sk-accent);
        border-color: color-mix(in srgb, var(--sk-accent) 32%, transparent);
        background: color-mix(in srgb, var(--sk-accent) 9%, transparent);
    }
}

.audio-manage {
    padding: 11px 8px 3px;
    border-top: 1px solid color-mix(in srgb, var(--sk-border) 50%, transparent);
    margin-top: 9px;
    font-size: 11px;

    a {
        color: var(--sk-accent);
        text-decoration: none;
        font-weight: 650;

        &:hover {
            text-decoration: underline;
        }
    }
}

.player-container {
    position: absolute;
    left: 0;
    bottom: calc(100% + 14px);
    width: min(430px, calc(100vw - 36px));
    padding: 12px;
    border-radius: 18px;
    border: 1px solid var(--sk-border);
    background: var(--sk-surface);
    color: var(--sk-text);
    box-shadow: 0 20px 50px color-mix(in srgb, #000 42%, transparent);
    z-index: 1008;

    .sync-offset {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-bottom: 8px;
        color: var(--sk-sub-ink);
        font-size: 11px;

        input {
            width: 86px;
            padding: 3px 6px;
            background: var(--sk-paper);
            color: var(--sk-text);
            border: 1px solid var(--sk-border);
            border-radius: 6px;
            font-size: 11px;
        }
    }

    .player {
        width: 100%;
        border-radius: 10px;
    }
}

/* ---------- Transitions / responsive ---------- */
.score-skins-enter-active,
.score-skins-leave-active {
    transition: opacity 0.2s ease;
}

.score-skins-enter-from,
.score-skins-leave-to {
    opacity: 0;
}

@keyframes orbPulse {
    from { transform: scale(0.72); opacity: 0.78; }
    to { transform: scale(1.12); opacity: 1; }
}

@keyframes dotBlink {
    from { opacity: 0.42; }
    to { opacity: 1; }
}

@keyframes eqBar {
    0% { transform:scaleY(0.2353); }
    55% { transform:scaleY(0.7059); }
    100% { transform:scaleY(1.0000); }
}

@keyframes skeleton {
    from { transform:translateX(-100%); }
    to { transform:translateX(100%); }
}

@media (max-width: 1120px) {
    .voice-list {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .score-page {
        padding-left: 18px;
        padding-right: 18px;
    }

    .dock-inner {
        grid-template-columns: minmax(0, 1fr) auto minmax(165px, 0.7fr);
        gap: 10px;
        padding-left: 12px;
        padding-right: 12px;
    }

    .dock-select-btn.compact {
        display: none;
    }

    .dock-select-text strong {
        max-width: 140px;
    }

    .dock-speed button {
        display: none;
    }

    .dock-speed > div {
        padding: 0 5px;
        gap: 0;
    }

    .hero-side .voice-stat {
        display: none;
    }
}

@media (max-width: 1380px) {
    .voice-list {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 820px) {
    .score-page {
        padding: 0 12px 166px;
    }

    .score-topbar {
        height: 58px;
    }

    .score-top-actions .skin-pill,
    .score-ghost-btn span,
    .score-skin-btn span {
        display: none;
    }

    .score-skin-btn,
    .score-ghost-btn {
        padding: 0 11px;
    }

    .score-hero {
        padding-top: 22px;
        align-items: flex-start;
        flex-direction: column;
        gap: 14px;
    }

    .hero-side {
        padding-bottom: 0;
    }

    .hero-stat {
        padding-left: 0;
        border-left: 0;
        margin-right: 25px;
    }

    .hero-stat.voice-stat {
        display: flex;
    }

    .stage-topline {
        padding: 11px 13px;
        gap: 10px;
    }

    .stage-transport-readout .voice-state {
        display: none;
    }

    .score-scroll {
        padding: 14px 8px 32px;
    }

    .deck-title > small {
        display: none;
    }

    .voice-list {
        grid-template-columns: 1fr;
    }

    .voice-more {
        align-items: flex-start;
        gap: 7px;
        margin-top: 7px;
        padding-right: 2px;

        .vm-title {
            padding-top: 8px;
            white-space: nowrap;
        }

        .vm-list {
            flex-wrap: nowrap;
            overflow-x: auto;
            padding: 1px 2px 3px;
            scrollbar-width: none;

            &::-webkit-scrollbar {
                display: none;
            }
        }

        .voice-chip {
            flex: 0 0 auto;
        }
    }

    .vc-vol {
        display: none;
    }

    .dock-inner {
        grid-template-columns: minmax(0, 1fr) auto;
        min-height: 68px;
        gap: 4px 8px;
        padding: 9px 10px;
        border-radius: 22px;
    }

    .dock-tuning {
        grid-column: 1 / -1;
        justify-content: center;
        padding-bottom: 1px;
    }

    .dock-speed {
        flex-direction: row;
        align-items: center;
        gap: 7px;
    }

    .dock-speed > small {
        font-size: 9px;
    }

    .dock-speed button {
        display: grid;
    }

    .dock-icon-btn small {
        display: none;
    }

    .dock-icon-btn {
        height: 38px;
        width: 36px;
    }

    .dock-play {
        width: 48px;
        height: 48px;
        flex-basis: 48px;
    }

    .dock-select-text strong {
        max-width: 130px;
    }

    .dock-select-btn {
        height: 44px;
        padding: 0 8px;
    }

    .track.item {
        flex-wrap: wrap;
    }

    .track.item .name {
        flex-basis: 100%;
    }

    .list-button.select-percentage {
        margin-left: auto;
    }

    .shortcut-hint-body {
        width: 255px;
    }

}

@media (prefers-reduced-motion: reduce) {
    .score-bg i:nth-child(3),
    .voice-orb.live i,
    .voice-state.live i,
    .snow-spinner,
    .voice-skeleton i,
    .voice-card.sounding .voice-eq i {
        animation: none !important;
    }

    .dock-inner,
    .osu-dock,
    .voice-card {
        transition: none !important;
    }
}

/* ---------- 初雪 · Noel Paper: a quiet printed-music room ---------- */
.score-page[data-skin="noel"] {
    background: #EDE7DB;
    color: #25312C;
}

.score-page[data-skin="noel"]::before {
    content: "";
    position: absolute;
    inset: 0 0 auto;
    height: 3px;
    z-index: 4;
    background: linear-gradient(90deg, #2F6B54 0 66%, #B58A45 66% 68%, #A6382E 68% 100%);
}

.score-page[data-skin="noel"] .score-bg {
    background:
        radial-gradient(ellipse 70% 42% at 50% -10%, #F7F2E9, transparent 70%),
        repeating-linear-gradient(0deg, rgba(69, 55, 35, 0.018) 0 1px, transparent 1px 4px),
        #EDE7DB;
}

.score-page[data-skin="noel"] .score-bg i,
.score-page[data-skin="noel"] .score-bg b {
    display: none;
}

.score-page[data-skin="noel"] .score-topbar {
    height: 54px;
    border-bottom-color: #CFC6B6;
}

.score-page[data-skin="noel"] .score-breadcrumb {
    color: #5E6860;
    font-size: 11.5px;
    letter-spacing: 0.02em;
}

.score-page[data-skin="noel"] .score-back {
    width: 28px;
    height: 28px;
    flex-basis: 28px;
    border-color: transparent;
    background: transparent;
    color: #2F6B54;
    transition: background 0.15s ease, color 0.15s ease;
}

.score-page[data-skin="noel"] .score-back:hover {
    transform: none;
    color: #A6382E;
    background: #E4DCCE;
}

.score-page[data-skin="noel"] .crumb-label {
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #5E6860;
}

.score-page[data-skin="noel"] .crumb-title {
    color: #25312C;
    font-weight: 600;
}

.score-page[data-skin="noel"] .skin-pill {
    height: 30px;
    padding: 0 9px 0 5px;
    color: #3F5F52;
    font-size: 11px;
    font-weight: 600;
    border-color: transparent;
    background: transparent;
}

.score-page[data-skin="noel"] .skin-pill i {
    width: 8px;
    height: 8px;
    border-radius: 50% 0 50% 50%;
    background: #2F6B54;
    box-shadow: none;
    transform: rotate(-28deg);
}

.score-page[data-skin="noel"] .score-skin-btn,
.score-page[data-skin="noel"] .score-ghost-btn {
    height: 30px;
    padding: 0 11px;
    border-radius: 3px;
    font-size: 11.5px;
    font-weight: 600;
    box-shadow: none;
    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.score-page[data-skin="noel"] .score-skin-btn {
    background: transparent;
    border: 1px solid #A6382E;
    color: #953127;
}

.score-page[data-skin="noel"] .score-skin-btn:hover {
    background: #A6382E;
    color: #FFFAF0;
    border-color: #A6382E;
}

.score-page[data-skin="noel"] .score-ghost-btn {
    background: transparent;
    border-color: #CFC6B6;
    color: #34433B;
}

.score-page[data-skin="noel"] .score-ghost-btn:hover {
    background: #E4DCCE;
    border-color: #B8AD9B;
    color: #25312C;
}

.score-page[data-skin="noel"] .score-hero {
    padding: 17px 2px 13px;
    align-items: flex-end;
    gap: 24px;
}

/* Original hand-drawn holiday vignette: the musician, studio cat, bells and
   tree live in the title margin; only a small garland sits in the top line.
   Neither layer enters the notation surface. */
.score-page[data-skin="noel"] .noel-hero-art {
    flex: 1 1 300px;
    min-width: 0;
    max-width: 560px;
    height: 118px;
    margin: 0 auto -3px;
    align-self: center;
}

.score-page[data-skin="noel"] .noel-stage-art {
    flex: 0 1 330px;
    min-width: 0;
    height: 32px;
    margin: 0 auto;
    align-self: center;
    opacity: 0.96;
}

.score-page[data-skin="noel"] .hero-copy h1 {
    margin: 2px 0 8px;
    font-family: Georgia, "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif;
    font-size: clamp(30px, 3.1vw, 43px);
    line-height: 1.12;
    font-weight: 600;
    letter-spacing: -0.025em;
    text-shadow: none;
}

.score-page[data-skin="noel"] .hero-eyebrow {
    gap: 6px;
    color: #5E6860;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: none;
}

.score-page[data-skin="noel"] .hero-eyebrow > span:not(.live-pip) {
    opacity: 0.62;
}

.score-page[data-skin="noel"] .live-pip {
    width: 5px;
    height: 5px;
    background: #A6382E;
    box-shadow: none;
}

.score-page[data-skin="noel"] .hero-sub {
    gap: 6px 8px;
    color: #5E6860;
    font-size: 12px;
}

.score-page[data-skin="noel"] .hero-diff {
    height: 23px;
    padding: 0 8px;
    border-radius: 3px;
    background: #A6382E;
    color: #FFF9EF;
    font-size: 11px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .hero-diff small {
    font-weight: 500;
    opacity: 0.82;
}

.score-page[data-skin="noel"] .hero-side {
    padding-bottom: 2px;
}

.score-page[data-skin="noel"] .hero-stat {
    min-width: 68px;
    padding: 0 14px;
    gap: 3px;
    border-left-color: #CFC6B6;
}

.score-page[data-skin="noel"] .hero-stat > span {
    color: #5E6860;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
}

.score-page[data-skin="noel"] .hero-stat > strong {
    color: #25312C;
    font-size: 17px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .hero-stat em {
    color: #A6382E;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 23px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .hero-stat small {
    color: #5E6860;
    font-weight: 500;
}

.score-page[data-skin="noel"] .voice-stat strong {
    font-size: 13px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .voice-deck {
    margin-top: 9px;
}

.score-page[data-skin="noel"] .deck-title {
    padding: 0 2px 7px;
}

.score-page[data-skin="noel"] .deck-title > span {
    color: #38473F;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.1em;
}

.score-page[data-skin="noel"] .deck-title > span b {
    color: #A6382E;
    margin-left: 4px;
    font-weight: 600;
    letter-spacing: 0.04em;
}

.score-page[data-skin="noel"] .deck-title > small {
    color: #5E6860;
    font-size: 10.5px;
}

.score-page[data-skin="noel"] .voice-list {
    gap: 7px;
}

.score-page[data-skin="noel"] .voice-more {
    margin-top: 7px;

    .vm-title {
        color: #5E6860;
        font-weight: 600;

        em {
            background: #E8E0D2;
            color: #38473F;
        }
    }

    .voice-chip {
        height: 30px;
        border-radius: 4px;
        border-color: #D4CBBC;
        background: #F4EFE5;
        color: #2F3B35;

        > i {
            background: #A89D8E;
        }

        > small {
            color: #6E766E;
        }

        > b {
            color: #A6382E;
        }

        &:hover, &:focus-visible {
            border-color: #2F6B54;
            background: #FAF7F0;
            box-shadow: 0 3px 10px rgba(63, 45, 26, 0.12);
            transform: translateY(-1px);

            > i {
                background: #2F6B54;
                box-shadow: none;
            }
        }
    }
}

.score-page[data-skin="noel"] .voice-card {
    border-radius: 4px;
    border-color: #D4CBBC;
    background: #F4EFE5;
    transition: border-color 0.15s ease, background 0.15s ease;
}

.score-page[data-skin="noel"] .voice-card:hover {
    transform: none;
    border-color: #B9AD9B;
    background: #F9F5ED;
}

.score-page[data-skin="noel"] .voice-card.active {
    border-color: #2F6B54;
    background: #FFFDF8;
    box-shadow: inset 0 -2px 0 #2F6B54;
}

.score-page[data-skin="noel"] .voice-card.sounding::before {
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 0;
    background: #A6382E;
    box-shadow: none;
}

.score-page[data-skin="noel"] .voice-card.muted:not(.active) {
    opacity: 0.62;
}

.score-page[data-skin="noel"] .voice-main {
    gap: 7px;
    padding: 8px 5px 8px 10px;
}

.score-page[data-skin="noel"] .voice-meta strong {
    color: #25312C;
    font-size: 12.5px;
    font-weight: 650;
}

.score-page[data-skin="noel"] .voice-meta small,
.score-page[data-skin="noel"] .voice-index {
    color: #5E6860;
    font-size: 10px;
    font-weight: 500;
}

.score-page[data-skin="noel"] .voice-card.active .voice-index {
    color: #2F6B54;
}

.score-page[data-skin="noel"] .voice-index {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 11px;
    font-style: italic;
}

.score-page[data-skin="noel"] .voice-eq i {
    background: #8E978F;
}

.score-page[data-skin="noel"] .voice-card.sounding .voice-eq i {
    background: #A6382E;
}

.score-page[data-skin="noel"] .voice-viewing {
    border-radius: 2px;
    padding: 2px 6px;
    background: #2F6B54;
    color: #FFFDF8;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
}

.score-page[data-skin="noel"] .voice-controls {
    gap: 3px;
    padding: 0 6px 0 5px;
    border-left-color: #DCD3C4;
}

.score-page[data-skin="noel"] .vc-btn {
    width: 22px;
    height: 22px;
    flex-basis: 22px;
    border-radius: 3px;
    border-color: #D0C6B6;
    color: #5E6860;
    font-size: 9.5px;
    font-weight: 650;
}

.score-page[data-skin="noel"] .vc-btn:hover {
    color: #25312C;
    border-color: #2F6B54;
}

.score-page[data-skin="noel"] .vc-btn.on {
    color: #FFFDF8;
    background: #2F6B54;
    border-color: #2F6B54;
}

.score-page[data-skin="noel"] .vc-vol input {
    accent-color: #2F6B54;
}

.score-page[data-skin="noel"] .voice-warning {
    margin-top: 7px;
    padding: 7px 11px;
    border-radius: 3px;
    border-color: #E0B8B0;
    color: #843228;
    background: #F8EAE4;
    font-size: 10.5px;
}

.score-page[data-skin="noel"] .voice-skeleton i {
    height: 46px;
    border-radius: 4px;
}

.score-page[data-skin="noel"] .score-stage {
    margin-top: 0;
    border-radius: 3px;
    border-color: #C9BFB0;
    background: #FBF7EE;
    box-shadow:
        0 1px 2px rgba(48, 38, 22, 0.08),
        0 10px 30px rgba(48, 38, 22, 0.07);
}

.score-page[data-skin="noel"] .stage-topline {
    min-height: 44px;
    padding: 8px 18px;
    background: #F4EFE5;
    border-bottom-color: #DDD4C4;
}

.score-page[data-skin="noel"] .stage-voice {
    gap: 0;
}

.score-page[data-skin="noel"] .stage-voice .voice-orb {
    display: none;
}

.score-page[data-skin="noel"] .stage-voice small {
    color: #5E6860;
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.07em;
}

.score-page[data-skin="noel"] .stage-voice strong {
    color: #25312C;
    font-size: 13px;
    font-weight: 650;
}

.score-page[data-skin="noel"] .stage-transport-readout {
    gap: 13px;
}

.score-page[data-skin="noel"] .voice-state {
    color: #5E6860;
    font-size: 10.5px;
    font-weight: 550;
}

.score-page[data-skin="noel"] .voice-state i {
    width: 4px;
    height: 4px;
    background: #7F8A82;
}

.score-page[data-skin="noel"] .voice-state.live {
    color: #A6382E;
}

.score-page[data-skin="noel"] .voice-state.live i {
    background: #A6382E;
    box-shadow: none;
}

.score-page[data-skin="noel"] .voice-state.off {
    color: #2F6B54;
}

.score-page[data-skin="noel"] .transport-clock {
    color: #5E6860;
    font-size: 10.5px;
}

.score-page[data-skin="noel"] .transport-clock b {
    color: #25312C;
    font-weight: 600;
}

.score-page[data-skin="noel"] .progress-track {
    height: 2px;
    background: #E1D9CB;
}

.score-page[data-skin="noel"] .progress-track i {
    border-radius: 0;
    background: #A6382E;
    box-shadow: none;
}

.score-page[data-skin="noel"] .score-scroll {
    padding: 16px 20px 36px;
    scrollbar-color: #C7BDAD transparent;
}

.score-page[data-skin="noel"] .score-scroll :deep(.at-selection div) {
    background: rgba(47, 107, 84, 0.15) !important;
}

/* The frame is positioned from a rAF clock; a transition here would lag the
   native cursor. Only its ink colour changes, by state. */
.score-page[data-skin="noel"] .osu-dock {
    bottom: 14px;
}

.score-page[data-skin="noel"] .dock-inner {
    min-height: 68px;
    padding: 8px 12px;
    border-radius: 9px;
    border-color: #C9BFB0;
    background: rgba(251, 247, 238, 0.975);
    box-shadow:
        0 1px 0 #FFFEFB inset,
        0 6px 24px rgba(48, 38, 22, 0.13);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
}

.score-page[data-skin="noel"] .dock-select-btn {
    height: 42px;
    padding: 0 8px;
    gap: 7px;
    border-color: transparent;
    border-radius: 3px;
    background: transparent;
}

.score-page[data-skin="noel"] .dock-select-btn:hover {
    border-color: #D8CFC0;
    background: #F1EBE0;
}

.score-page[data-skin="noel"] .dock-select-btn > svg {
    color: #A6382E;
    font-size: 12px;
}

.score-page[data-skin="noel"] .dock-select-btn.compact > svg:first-child {
    color: #2F6B54;
}

.score-page[data-skin="noel"] .dock-select-text {
    gap: 0;
}

.score-page[data-skin="noel"] .dock-select-text small {
    color: #5E6860;
    font-size: 8.5px;
    font-weight: 600;
    letter-spacing: 0.05em;
}

.score-page[data-skin="noel"] .dock-select-text strong {
    color: #25312C;
    font-size: 12px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .dock-caret {
    color: #7D867F !important;
}

.score-page[data-skin="noel"] .dock-transport {
    gap: 7px;
}

.score-page[data-skin="noel"] .dock-icon-btn {
    width: 42px;
    height: 42px;
    gap: 2px;
    border-radius: 3px;
    color: #5E6860;
    font-size: 14px;
    transition: color 0.15s ease, background 0.15s ease;
}

.score-page[data-skin="noel"] .dock-icon-btn:hover {
    color: #25312C;
    background: #EEE7DB;
}

.score-page[data-skin="noel"] .dock-icon-btn.on {
    color: #953127;
    background: #F1E2DA;
}

.score-page[data-skin="noel"] .dock-icon-btn.restart {
    color: #2F6B54;
}

.score-page[data-skin="noel"] .dock-play {
    width: 47px;
    height: 47px;
    flex-basis: 47px;
    border-radius: 50%;
    background: #A6382E;
    color: #FFFAF0;
    font-size: 16px;
    box-shadow: none;
    transition: background 0.15s ease, transform 0.12s ease;
}

.score-page[data-skin="noel"] .dock-play:hover:not(:disabled) {
    transform: none;
    background: #8F3026;
}

.score-page[data-skin="noel"] .dock-play:active:not(:disabled) {
    transform: scale(0.96);
}

.score-page[data-skin="noel"] .dock-play.playing {
    background: #2F6B54;
    color: #FFFDF8;
    box-shadow: none;
}

.score-page[data-skin="noel"] .dock-play.playing:hover:not(:disabled) {
    background: #285C48;
}

.score-page[data-skin="noel"] .dock-speed {
    gap: 2px;
}

.score-page[data-skin="noel"] .dock-speed > small {
    color: #5E6860;
    font-size: 8px;
    font-weight: 600;
    letter-spacing: 0.08em;
}

.score-page[data-skin="noel"] .dock-speed > div {
    height: 26px;
    gap: 1px;
    padding: 0 3px;
    border-color: #D8CFC0;
    border-radius: 3px;
    background: #FFFDF8;
}

.score-page[data-skin="noel"] .dock-speed button {
    width: 20px;
    height: 20px;
    border-radius: 2px;
    color: #5E6860;
}

.score-page[data-skin="noel"] .dock-speed button:hover {
    background: #EEE7DB;
    color: #25312C;
}

.score-page[data-skin="noel"] .dock-speed input {
    width: 36px;
    height: 20px;
    color: #25312C;
    font-size: 10.5px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .dock-speed b {
    color: #5E6860;
}

.score-page[data-skin="noel"] .shortcut-hint summary {
    width: 30px;
    height: 30px;
    border-color: #D8CFC0;
    border-radius: 3px;
    color: #5E6860;
}

.score-page[data-skin="noel"] .shortcut-hint summary:hover {
    color: #25312C;
    border-color: #2F6B54;
}

.score-page[data-skin="noel"] .shortcut-hint[open] summary {
    color: #953127;
    background: #F1E2DA;
    border-color: #D6AAA1;
}

.score-page[data-skin="noel"] .shortcut-hint-body {
    border-radius: 5px;
    border-color: #D4CBBC;
    background: #FFFDF8;
    box-shadow: 0 4px 18px rgba(48, 38, 22, 0.13);
}

.score-page[data-skin="noel"] .shortcut-hint-body kbd {
    border-radius: 2px;
    background: #F4EFE5;
    box-shadow: 0 1px 0 #D4CBBC;
}

.score-page[data-skin="noel"] .list,
.score-page[data-skin="noel"] .player-container {
    border-radius: 5px;
    border-color: #C9BFB0;
    background: #FFFDF8;
    box-shadow: 0 5px 22px rgba(48, 38, 22, 0.14);
}

.score-page[data-skin="noel"] .list-header small {
    color: #2F6B54;
    font-size: 9px;
    font-weight: 650;
    letter-spacing: 0.08em;
}

.score-page[data-skin="noel"] .list-header strong {
    font-family: Georgia, "Noto Serif SC", serif;
    font-size: 14px;
    font-weight: 600;
}

.score-page[data-skin="noel"] .list-close {
    border-radius: 3px;
    border-color: transparent;
}

.score-page[data-skin="noel"] .track.item,
.score-page[data-skin="noel"] .audio.item {
    border-radius: 3px;
}

.score-page[data-skin="noel"] .track.item:hover {
    background: #F4EFE5;
}

.score-page[data-skin="noel"] .track.item.active {
    border-color: #D9AAA0;
    background: #F6ECE6;
}

.score-page[data-skin="noel"] .track.item.active .name {
    color: #953127;
}

.score-page[data-skin="noel"] .track.item.active .track-pip {
    box-shadow: none;
    background: #A6382E;
}

.score-page[data-skin="noel"] .list-button {
    border-radius: 3px;
    border-color: #D4CBBC;
}

.score-page[data-skin="noel"] .list-button.active {
    color: #FFFDF8;
    border-color: #2F6B54;
    background: #2F6B54;
}

.score-page[data-skin="noel"] .audio.item.active {
    color: #953127;
    border-color: #D9AAA0;
    background: #F6ECE6;
}

@media (max-width: 820px) {
    .score-page[data-skin="noel"] .score-topbar {
        height: 50px;
    }

    .score-page[data-skin="noel"] .score-hero {
        align-items: flex-start;
        padding-top: 13px;
        gap: 9px;
    }

    .score-page[data-skin="noel"] .hero-side {
        padding-bottom: 0;
    }

    .score-page[data-skin="noel"] .score-scroll {
        padding: 12px 8px 28px;
    }

    .score-page[data-skin="noel"] .score-stage {
        margin-top: 0;
    }

    .score-page[data-skin="noel"] .stage-topline {
        padding: 9px 12px;
    }

    .score-page[data-skin="noel"] .dock-inner {
        border-radius: 8px;
    }

    .score-page[data-skin="noel"] .noel-stage-art {
        display: none;
    }
}

@media (max-width: 1180px) {
    .score-page[data-skin="noel"] .noel-hero-art {
        display: none;
    }
}
/* A single strip of controls, regardless of how many parts play. */
.score-page .voice-list { grid-template-columns: minmax(0, 1fr); }
.score-page[data-skin="sea-breeze"] {
    --tidal-shadow: 0 8px 24px rgba(32,88,103,.075);
    .score-bg { background: linear-gradient(165deg, #F7FCFC 0, #E3F5F3 360px, #EDF6FA 850px); }
    .score-bg i, .score-bg b { display: none; }
    .score-topbar { height: 50px; border-color: #CBE3E6; }
    .score-skin-btn { color: white; box-shadow: none; }
    .skin-pill, .score-ghost-btn, .score-back { background: #ffffffad; }
    .score-hero {
        margin-top: 12px; position: relative; overflow: hidden;
        background: linear-gradient(108deg, #FBFEFF 12%, #D9F4F8 60%, #E6FAF6 95%);
        border-radius: 18px; border: 1px solid #C1E2E4;
        align-items: center; min-height: 115px; padding: 15px 22px; gap: 10px;
    }
    .coast { position:absolute; bottom:0; left:35%; width:40%; max-height:100%; pointer-events:none; }
    .hero-copy, .hero-side { position:relative; z-index:1; }
    .hero-copy { max-width:40%; }
    .hero-copy h1 {
        font-size:clamp(24px,2.2vw,35px); line-height:1.16; font-weight:750; margin:5px 0 6px;
        letter-spacing:-.025em; text-shadow:none; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
    }
    .hero-side { padding:10px 0; border-radius:14px; background:#ffffffc9; backdrop-filter:blur(12px); }
    .hero-stat:first-child { border:0; }
    .hero-stat > strong { font-size:16px; overflow:hidden; text-overflow:ellipsis; }
    .hero-stat em { font-size:20px; }
    .hero-stat > span { font-size:11px; letter-spacing:.03em; }
    .hero-sub { gap:8px; font-size:12px; }
    .hero-diff { background:#FFF4E7; border-color:#F3D5BB; color:#98421F; }
    .live-pip, .voice-orb, .voice-eq i, .voice-card.sounding::before { box-shadow:none; }
    .voice-deck { margin-top:12px; }
    .deck-title { padding-bottom:6px; }
    .deck-title > span, .deck-title > small { font-size:12px; letter-spacing:.025em; }
    .voice-card.active {
        background:linear-gradient(105deg,#D2F3ED,#F9FFFF 68%);border:1px solid #8ACFC4;border-radius:14px;
        box-shadow:none;
    }
    .voice-main { padding:8px 15px; }
    .voice-index, .voice-viewing, .voice-meta small { color:#146865; }
    .voice-viewing { background:#fff; border-color:#C6E5E1; font-size:11px; font-weight:600; padding:5px 11px; }
    .vc-vol input { width:clamp(100px,10vw,155px); }
    .voice-controls { gap:7px; padding:0 15px; }
    .vc-btn { width:28px; height:28px; flex-basis:28px; font-size:12px; }
    .vc-btn { color:#345967; background:#fff; }
    .vc-btn.on, .list-button.active { background:#00776F; color:white; }
    .voice-more { margin-top:7px; }
    .vm-toggle, .voice-chip { border-style:solid; background:#FFFFFFBA; border-radius:10px; }
    .voice-chip:hover, .voice-chip:focus-visible { background:white; box-shadow:var(--tidal-shadow); }
    .score-stage { margin-top:10px; border-radius:17px; box-shadow:var(--tidal-shadow); border-color:#C3DEE1; }
    .progress-track { height:3px; background:#E1EFF1; }
    .progress-track i { background:linear-gradient(90deg,#44C7BD,#047C84); box-shadow:none; }
    .score-scroll { padding:12px 16px 32px; }
    .dock-inner, .list, .player-container, .shortcut-hint-body {
        background:#FFFFFFF5; border-color:#C8E0E4;
        box-shadow:0 10px 38px #18485E1C,0 2px 6px #17435709; border-radius:18px;
    }
    .dock-inner { min-height:68px; padding:8px 13px; }
    .dock-select-btn, .dock-speed > div, .dock-icon-btn:hover { background:#EFF7F8; border-color:#D8EBEC; }
    .dock-play { background:#00776F; box-shadow:0 3px 10px #00776F30; }
    .dock-play.playing { background:#196986; }
    .dock-icon-btn.on, .track.item.active, .audio.item.active, .guitar-tone button[aria-pressed="true"] {
        color:#055C56; background:#D3F3ED; border-color:#85CFC7;
    }
    .guitar-tone { background:#F0F8F9; }
    button:focus-visible { outline:2px solid #137B86; outline-offset:-2px; }
    @media (max-width:1150px) {
        .coast { width:34%; left:33%; }
        .hero-stat { padding:2px 12px; }
        .hero-stat.voice-stat { max-width:160px; }
    }
    @media (max-width:920px) and (min-width:621px) {
        .hero-side { align-self:flex-end; }
        .coast { width:40%; left:28%; }
        .hero-stat { padding:2px 10px; }
    }
    @media (max-width:820px) {
        .coast { left:auto; right:0; width:42%; }
        .score-hero { align-items:flex-start; flex-direction:column; padding:12px 15px; }
        .hero-copy { max-width:100%; }
        .hero-side { max-width:100%; padding:6px 0; }
        .hero-stat { margin:0; min-width:0; }
        .hero-side { align-self:flex-start; }
        .coast { left:auto; }
    }
    @media (max-width:620px) {
        .coast { display:none; }
        .voice-viewing { display:none; }
        .voice-main { padding:8px; }
        .score-scroll { padding:8px 6px 26px; }
    }
}


.score-page .progress-track[role=slider] {
    position: relative; z-index: 4; overflow: visible;
    cursor: pointer; touch-action:none; user-select:none;
    &::before {content:"";position:absolute;inset:-8px 0;}
    i {position:relative;pointer-events:none;transition:none;}
    i::after {content:"";position:absolute;right:0;top:50%;transform:translate(50%,-50%);width:10px;height:10px;
      border-radius:50%;background:inherit;box-shadow:0 0 0 2px white,0 2px 8px #18283966;}
    output {position:absolute;top:12px;transform:translateX(-50%);background:#163746;color:white;
      padding:6px 12px;border-radius:12px;font-size:12px;white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums;}
}
.score-page .dock-transport {gap:clamp(2px, .4vw, 7px);}
@media(max-width:1100px) {
    .score-page .dock-transport .dock-icon-btn {width:34px;}
}

@media (prefers-reduced-motion:reduce) {
 .voice-card.sounding .voice-eq i,.voice-skeleton i::after {animation:none!important}
 .progress-track i {transition:none!important}
}

.dock-zoom {display:flex;flex-direction:column;align-items:center;gap:3px;margin:0;flex:none}
.dock-zoom small {color:var(--sk-muted);font-size:10px;line-height:1.1;letter-spacing:.08em}
.dock-zoom select {height:29px;width:73px;padding:0 4px 0 8px;border:1px solid var(--sk-border);border-radius:9px;
    color:inherit;background:var(--sk-surface);font:600 12px system-ui;font-variant-numeric:tabular-nums;cursor:pointer}
.dock-zoom select:focus-visible {outline:2px solid var(--sk-accent);outline-offset:2px}
.score-page[data-skin="noel"] .dock-zoom select {background:#fffdf8;color:#30352f;border-radius:4px;height:26px}
@media(min-width:821px) and (max-width:1280px) {
 .score-page .dock-tuning {gap:5px}
 .score-page .dock-speed button {display:none}
 .score-page .dock-inner {grid-template-columns:minmax(0,1fr) auto minmax(195px,1fr);gap:6px}
}
@media(max-width:820px){.dock-zoom{flex-direction:row;gap:6px}}
@media(max-width:560px){
 .score-page .dock-inner {display:flex;flex-direction:column;gap:5px;padding:6px}
 .score-page .dock-pick {max-width:100%}
 .score-page .dock-transport {max-width:100%;gap:1px}
 .score-page .dock-transport .dock-icon-btn {width:30px;min-width:0}
 .score-page .dock-tuning {gap:5px}
 .dock-zoom small {display:none}
}
</style>
