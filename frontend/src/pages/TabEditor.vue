<script>
import { defineComponent } from "vue";
import { baseURL, checkFetch, generalError } from "../app.js";
import { notify } from "@kyvg/vue3-notification";
import { FontAwesomeIcon } from "../icon.ts";

const alphaTab = await import("@coderline/alphatab");

// Auto-save / preview debounce delays (ms)
const PREVIEW_DELAY = 600;
const AUTOSAVE_DELAY = 1500;

export default defineComponent({
    components: { FontAwesomeIcon },
    data() {
        return {
            tabID: -1,
            tab: {},
            filePath: "",
            isLoading: true,

            // Score / editor state
            alphaTex: "",
            savedAlphaTex: "",
            historyValue: "", undoStack: [], redoStack: [], saveInFlight: false,
            roundTripSafe: false,
            roundTripError: "",
            parseError: "",
            stats: { tracks: 0, beats: 0, notes: 0 },

            // Preview
            previewApi: null,
            playing: false,

            // Auto-save
            previewTimer: null,
            saveTimer: null,
            saveState: "idle", // idle | dirty | saving | saved | error | conflict
            saveMessage: "",
            lastSavedAt: null,
            fileModified: 0,
            dirty: false,
        };
    },
    computed: {
        canEdit() {
            return this.roundTripSafe;
        },
        needsConversion() {
            // The editor always exports Guitar Pro 7 (.gp)
            return this.tab.filename !== "tab.gp";
        },
        statusText() {
            switch (this.saveState) {
                case "dirty":
                    return "未保存的修改";
                case "saving":
                    return "正在保存…";
                case "saved":
                    return this.lastSavedAt ? `已保存 ${this.lastSavedAt}` : "已保存";
                case "error":
                    return "保存失败";
                case "conflict":
                    return "磁盘文件已更改，请重新载入";
                default:
                    return "无修改";
            }
        },
        statusClass() {
            switch (this.saveState) {
                case "dirty":
                    return "bg-warning text-dark";
                case "saving":
                    return "bg-info";
                case "saved":
                    return "bg-success";
                case "error":
                case "conflict":
                    return "bg-danger";
                default:
                    return "bg-secondary";
            }
        },
    },
    async mounted() {
        this.tabID = this.$route.params.id;
        try {
            await this.load();
        } catch (e) {
            generalError(e);
        }
    },
    beforeRouteLeave() {
        if (this.saveInFlight) {
            notify({type:"warning",text:"正在保存，请稍候再离开。"});
            return false;
        }
        return !this.dirty || confirm("有未保存的谱面修改，仍要离开吗？");
    },
    beforeUnmount() {
        this._editorDisposed = true;
        this.clearTimers();
        this.destroyPreview();
    },
    methods: {
        clearTimers() {
            if (this.previewTimer) {
                clearTimeout(this.previewTimer);
                this.previewTimer = null;
            }
            if (this.saveTimer) {
                clearTimeout(this.saveTimer);
                this.saveTimer = null;
            }
        },

        async load() {
            this.isLoading = true;
            try {
                const res = await fetch(baseURL + `/api/tab/${this.tabID}`, {
                    credentials: "include",
                });
                await checkFetch(res);
                const data = await res.json();
                this.tab = data.tab;
                this.filePath = data.filePath;

                await this.loadFile();
            } finally {
                this.isLoading = false;
            }

            // The preview container only exists after the template is rendered
            await this.$nextTick();
            this.initPreview();
        },

        /**
         * Download the tab file, build the alphaTex source and validate
         * that an alphaTex round-trip is lossless. If not, editing in-app
         * is disabled (the file must be edited with an external tool).
         */
        async loadFile() {
            const tokenRes = await fetch(baseURL + `/api/tab/${this.tabID}/temp-token`, {
                credentials: "include",
            });
            await checkFetch(tokenRes);
            const tokenData = await tokenRes.json();

            const fileRes = await fetch(baseURL + `/api/tab/${this.tabID}/file?tempToken=${tokenData.token}`, {
                credentials: "include",
            });
            if (!fileRes.ok) {
                throw new Error("无法载入谱面文件（HTTP " + fileRes.status + "）");
            }
            const data = new Uint8Array(await fileRes.arrayBuffer());

            // Remember when we loaded the file, for conflict detection on save
            this.fileModified = Date.now();

            const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(data, new alphaTab.Settings());
            this.stats = this.countScore(score);

            let tex = "";
            try {
                tex = new alphaTab.exporter.AlphaTexExporter().exportToString(score);
            } catch (e) {
                this.roundTripSafe = false;
                this.roundTripError = "无法转换为编辑格式：" + (e.message || e);
            }

            if (tex) {
                this.validateRoundTrip(tex, score);
            }

            this.alphaTex = tex;
            this.savedAlphaTex = tex;
            this.historyValue = tex;
            this.undoStack = [];
            this.redoStack = [];
            this.parseError = "";
            this.dirty = false;
            this.saveState = "idle";
            this.lastSavedAt = null;
        },

        /**
         * alphaTex is a lossy-ish text format for some files (e.g. certain
         * bend syntax). Re-import the exported alphaTex and compare the
         * note/beat/track counts with the original score. Only allow
         * in-app editing when the round-trip is faithful.
         */
        validateRoundTrip(tex, originalScore) {
            try {
                const importer = new alphaTab.importer.AlphaTexImporter();
                importer.initFromString(tex, new alphaTab.Settings());
                const reimported = importer.readScore();
                const after = this.countScore(reimported);

                if (after.tracks !== this.stats.tracks || after.beats !== this.stats.beats || after.notes !== this.stats.notes) {
                    this.roundTripSafe = false;
                    this.roundTripError =
                        `往返检查失败：原谱 ${this.stats.tracks} 个声部 / ${this.stats.beats} 拍 / ${this.stats.notes} 个音符，` +
                        `编辑格式仅保留 ${after.tracks} / ${after.beats} / ${after.notes}。为避免内容丢失，已禁止应用内编辑。`;
                    return;
                }

                this.roundTripSafe = true;
                this.roundTripError = "";
            } catch (e) {
                this.roundTripSafe = false;
                this.roundTripError = "此谱面无法用编辑格式完整表示（" + (e.message || e) + "）。";
            }
        },

        countScore(score) {
            let beats = 0;
            let notes = 0;
            for (const track of score.tracks) {
                for (const staff of track.staves) {
                    for (const bar of staff.bars) {
                        for (const voice of bar.voices) {
                            for (const beat of voice.beats) {
                                beats++;
                                notes += beat.notes.length;
                            }
                        }
                    }
                }
            }
            return { tracks: score.tracks.length, beats, notes };
        },

        initPreview() {
            this.destroyPreview();
            if (!(this.$refs.previewContainer instanceof HTMLElement)) {
                return;
            }
            this.previewApi = new alphaTab.AlphaTabApi(this.$refs.previewContainer, {
                notation: {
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
                core: {
                    fontDirectory: "/font/",
                    engine: "html5",
                },
                player: {
                    enablePlayer: true,
                    enableCursor: true,
                    enableUserInteraction: true,
                    soundFont: "/soundfont/sonivox.sf2",
                },
                display: {
                    scale: 1,
                },
            });
            this.previewApi.playerStateChanged.on((e) => {
                this.playing = e.state === alphaTab.synth.PlayerState.Playing;
            });
            this.previewApi.error.on((e) => {
                notify({ text: "预览错误：" + (e.message || e), type: "error" });
            });

            // AlphaTab measures the container width on the next animation frame
            // (initialRender). Rendering before that is silently skipped because
            // the width is still 0, so defer the first render by one frame.
            requestAnimationFrame(() => {
                if (this.previewApi && this.alphaTex) {
                    this.previewApi.tex(this.alphaTex);
                }
            });
        },

        destroyPreview() {
            if (this.previewApi) {
                try {
                    this.previewApi.destroy();
                } catch {
                    // Ignore
                }
                this.previewApi = null;
                this.playing = false;
            }
        },

        onInput(record = true) {
            if (record !== false && this.alphaTex !== this.historyValue) {
                this.undoStack.push(this.historyValue);
                if (this.undoStack.length > 50) this.undoStack.shift();
                this.redoStack = [];
            }
            this.historyValue = this.alphaTex;
            this.dirty = this.alphaTex !== this.savedAlphaTex;
            this.parseError = "";

            if (!this.saveInFlight) this.saveState = this.dirty ? "dirty" : "idle";

            if (this.previewTimer) {
                clearTimeout(this.previewTimer);
            }
            this.previewTimer = setTimeout(this.updatePreview, PREVIEW_DELAY);

            if (this.saveTimer) {
                clearTimeout(this.saveTimer);
            }
            this.saveTimer = setTimeout(this.saveNow, AUTOSAVE_DELAY);
        },

        applyHistory(from, to) {
            if (!this.canEdit || !from.length) return;
            to.push(this.alphaTex);
            if (to.length > 50) to.shift();
            this.alphaTex = from.pop();
            this.onInput(false);
        },
        undoEdit() { this.applyHistory(this.undoStack, this.redoStack); },
        redoEdit() { this.applyHistory(this.redoStack, this.undoStack); },

        /**
         * Parse the current editor content and re-render the preview.
         * Parse errors are shown but keep the last good preview.
         */
        updatePreview() {
            if (!this.canEdit || !this.previewApi) {
                return;
            }
            let score;
            try {
                score = this.parseCurrent();
            } catch (e) {
                this.parseError = e.message || String(e);
                return;
            }
            this.parseError = "";
            this.previewApi.tex(this.alphaTex);
        },

        parseCurrent() {
            const importer = new alphaTab.importer.AlphaTexImporter();
            importer.initFromString(this.alphaTex, new alphaTab.Settings());
            return importer.readScore();
        },

        /**
         * Serialize the current editor content to Guitar Pro 7 and
         * upload it to the server, which writes it atomically.
         */
        async saveNow() {
            if (!this.dirty || this.saveInFlight) {
                return;
            }
            if (!this.canEdit) {
                notify({ text: "此谱面不支持应用内编辑", type: "error" });
                return;
            }

            const snapshot = this.alphaTex;
            let data;
            try {
                const score = this.parseCurrent();
                data = new alphaTab.exporter.Gp7Exporter().export(score);
            } catch (e) {
                this.saveState = "error";
                this.saveMessage = e.message || String(e);
                notify({ text: "无法保存：" + this.saveMessage, type: "error" });
                return;
            }

            this.saveInFlight = true;
            this.saveState = "saving";
            try {
                const res = await fetch(baseURL + `/api/tab/${this.tabID}/save?ext=gp&modified=${this.fileModified}`, {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/octet-stream",
                    },
                    body: data,
                });

                if (res.status === 409) {
                    const body = await res.json().catch(() => ({}));
                    this.saveState = "conflict";
                    this.saveMessage = body.msg || "磁盘上的谱面已更改";
                    notify({ text: this.saveMessage + " 请重新载入。", type: "error" });
                    return;
                }

                await checkFetch(res);
                const result = await res.json();

                this.fileModified = result.modified;
                this.savedAlphaTex = snapshot;
                this.dirty = this.alphaTex !== snapshot;
                this.saveState = this.dirty ? "dirty" : "saved";
                if (result.filename) this.tab.filename = result.filename;
                this.lastSavedAt = this.formatTime(new Date());
                this.saveMessage = "";

                if (result.converted) {
                    notify({
                        text: "已保存。文件已转换为 Guitar Pro 7 (.gp)，旧版本保存在 versions/ 目录。",
                        type: "success",
                    });
                }
            } catch (e) {
                this.saveState = "error";
                this.saveMessage = e.message || String(e);
                notify({ text: "保存失败：" + this.saveMessage, type: "error" });
            } finally {
                this.saveInFlight = false;
                // Edits made while the request was in flight are not the saved snapshot.
                if (!this._editorDisposed && this.dirty && this.saveState === "dirty") {
                    clearTimeout(this.saveTimer);
                    this.saveTimer = setTimeout(this.saveNow, AUTOSAVE_DELAY);
                }
            }
        },

        async reloadFromDisk() {
            if (this.saveInFlight) return;
            if (this.dirty && !confirm("放弃未保存的修改并重新载入谱面？")) {
                return;
            }
            this.clearTimers();
            try {
                await this.loadFile();
                await this.$nextTick();
                this.initPreview();
                notify({ text: "已从磁盘重新载入", type: "success" });
            } catch (e) {
                generalError(e);
            }
        },

        onEditorKeydown(e) {
            if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
            const key = e.key.toLowerCase();
            if (key === "s") {
                e.preventDefault(); this.saveNow();
            } else if (key === "z") {
                e.preventDefault(); e.shiftKey ? this.redoEdit() : this.undoEdit();
            } else if (key === "y") {
                e.preventDefault(); this.redoEdit();
            }
        },

        togglePlay() {
            if (!this.previewApi) {
                return;
            }
            if (this.playing) {
                this.previewApi.pause();
            } else {
                this.previewApi.play();
            }
        },

        formatTime(date) {
            const pad = (n) => String(n).padStart(2, "0");
            return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
        },
    },
});
</script>

<template>
    <div class="my-container container" v-if="!isLoading">
        <div class="mt-4 mb-3 d-flex flex-wrap align-items-center gap-2">
            <router-link :to="`/tab/${tab.id}`" class="btn btn-primary">
                <font-awesome-icon :icon='["fas", "arrow-left"]' />
                返回谱面
            </router-link>

            <span class="ms-auto badge" :class="statusClass">{{ statusText }}</span>

            <button class="btn btn-outline-secondary" @click="undoEdit" :disabled="!canEdit || !undoStack.length" title="Ctrl+Z">撤销</button>
            <button class="btn btn-outline-secondary" @click="redoEdit" :disabled="!canEdit || !redoStack.length" title="Ctrl+Shift+Z">重做</button>
            <button class="btn btn-outline-secondary" @click="reloadFromDisk" :disabled="saveInFlight">
                <font-awesome-icon :icon='["fas", "rotate-right"]' />
                从磁盘重新载入
            </button>

            <button class="btn btn-success" @click="saveNow" :disabled="!dirty || saveInFlight || !canEdit">
                <font-awesome-icon :icon='["fas", "save"]' />
                立即保存
            </button>
        </div>

        <div class="mb-2 text-muted small">
            正在编辑： <strong>{{ tab.artist }} - {{ tab.title }}</strong>
            &middot; {{ stats.tracks }} 个声部， {{ stats.beats }} 拍， {{ stats.notes }} 个音符
            &middot; 停止输入 1.5 秒后自动保存，也可按 Ctrl+S
        </div>

        <div v-if="!canEdit" class="alert alert-danger" role="alert">
            <strong>此谱面不支持应用内编辑。</strong><br />
            {{ roundTripError }}<br />
            请使用外部编辑器编辑。文件位置：
            <strong>{{ filePath }}</strong> &mdash; 重新载入谱面即可读取修改。
        </div>

        <div v-else-if="needsConversion" class="alert alert-info" role="alert">
            首次保存将把 <strong>{{ tab.filename }}</strong> 转换为
            <strong>tab.gp</strong> （Guitar Pro 7）。旧版本将自动备份到
            in the <code>versions/</code> 目录。
        </div>

        <div v-if="saveState === 'conflict'" class="alert alert-warning" role="alert">
            {{ saveMessage }}
            <button class="btn btn-sm btn-warning ms-2" @click="reloadFromDisk">重新载入</button>
        </div>

        <div v-if="parseError" class="alert alert-warning" role="alert">
            <strong>语法错误（保留上一次正确预览）：</strong> {{ parseError }}
        </div>

        <div class="editor-layout">
            <div class="editor-pane">
                <textarea
                    class="editor-textarea"
                    v-model="alphaTex"
                    :disabled="!canEdit"
                    spellcheck="false"
                    placeholder="alphaTex 谱面源码"
                    @input="onInput"
                    @keydown="onEditorKeydown"
                ></textarea>
            </div>

            <div class="preview-pane">
                <div class="preview-toolbar">
                    <button class="btn btn-sm btn-outline-primary" @click="togglePlay">
                        <font-awesome-icon :icon='["fas", playing ? "pause" : "play"]' />
                        {{ playing ? "暂停" : "播放" }}
                    </button>
                    <span class="text-muted small ms-2">实时预览</span>
                </div>
                <div class="preview-container" ref="previewContainer"></div>
            </div>
        </div>
    </div>
</template>

<style scoped lang="scss">
.editor-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    gap: 16px;
    height: calc(100vh - 260px);
    min-height: 420px;
    margin-bottom: 24px;
}

.editor-pane,
.preview-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    background: #fff;
}

.editor-textarea {
    flex: 1;
    width: 100%;
    border: none;
    border-radius: 6px;
    padding: 10px 12px;
    font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
    font-size: 12.5px;
    line-height: 1.5;
    tab-size: 4;
    resize: none;
    outline: none;
    background: #f8f9fa;

    &:disabled {
        color: #6c757d;
    }
}

.preview-toolbar {
    display: flex;
    align-items: center;
    padding: 8px 10px;
    border-bottom: 1px solid #dee2e6;
}

.preview-container {
    flex: 1;
    overflow: auto;
    padding: 10px;
}

@media (max-width: 992px) {
    .editor-layout {
        grid-template-columns: 1fr;
        height: auto;
    }

    .editor-textarea {
        height: 300px;
    }

    .preview-container {
        height: 400px;
    }
}
</style>
