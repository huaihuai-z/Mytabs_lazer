<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  SKIN_KIND_LABEL, SKIN_DEFAULT_ID, LIGHT_SKIN_ID,activeSkin, skinsFor, setActiveSkin,setBuiltinTheme,
  importSkinFile, removeCustomSkin, exportSkinText, fullPalette, skinState, type SkinKind,
} from "../skins";

const props = defineProps<{ kind: SkinKind }>();
const emit = defineEmits<{ (e: "close"): void }>();

const fileInput = ref<HTMLInputElement | null>(null);
const notice = ref("");
const noticeIsError = ref(false);
const dragging = ref(false);
const current = computed(() => activeSkin(props.kind));
const skins = computed(() => skinsFor(props.kind));
const builtinCount = computed(() => skins.value.filter((s) => !skinState[props.kind].custom.some((c) => c.id === s.id)).length);
const palette = computed(() => fullPalette(current.value));
const motifLabel = (motif: string) => ({ plain: "素纸", snow: "雪景", grid: "网格", stars: "星芒" } as Record<string, string>)[motif] || "纹样";

function say(message: string, error = false) {
  notice.value = message;
  noticeIsError.value = error;
}

function choose(id: string) {
  if(id===LIGHT_SKIN_ID||id===SKIN_DEFAULT_ID[props.kind])setBuiltinTheme(id,props.kind);
  else setActiveSkin(props.kind, id);
  const skin = activeSkin(props.kind);
  say(`已应用「${skin.name}」`);
}

function download(skin: any) {
  const blob = new Blob([exportSkinText(skin)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${skin.kind}-${skin.id}.mytabskin`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(`已导出「${skin.name}」，可以分享或手动修改色值`);
}

async function readFile(file: File) {
  if (file.size > 131072) { say("文件超过 128 KB，已取消导入", true); return; }
  try {
    const { skin, replaced } = importSkinFile(await file.text(), props.kind);
    setActiveSkin(props.kind, skin.id);
    say(`${replaced ? "已替换" : "已导入"}并应用「${skin.name}」`);
  } catch (error: any) {
    say(error?.message || "导入失败，请检查皮肤文件", true);
  }
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void readFile(file);
  input.value = "";
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) void readFile(file);
}

function restoreDefault() {
  choose(SKIN_DEFAULT_ID[props.kind]);
}

function remove(id: string, name: string) {
  if (removeCustomSkin(props.kind, id)) say(`已移除「${name}」`);
}

function close() { emit("close"); }
function onKey(event: KeyboardEvent) { if (event.key === "Escape") { event.stopImmediatePropagation(); close(); } }

onMounted(() => window.addEventListener("keydown", onKey, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <Teleport to="body">
    <div class="skin-backdrop" @click.self="close" @dragenter.prevent="dragging = true" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="onDrop">
      <section class="skin-dialog" :class="{ dragging }" role="dialog" aria-modal="true" :aria-label="SKIN_KIND_LABEL[kind] + '管理'">
        <header class="skin-head">
          <div>
            <div class="skin-eyebrow">MYTABS <span>/</span> 皮肤工坊</div>
            <h2>{{ SKIN_KIND_LABEL[kind] }}<span class="skin-count">{{ skins.length }} 套可用</span></h2>
            <p>{{ kind === 'browse' ? '挑选你的选曲氛围。色板会同步到按钮、选中项、面板和弹层。' : '只换色调，不换乐谱。浅色纸谱与深色谱面都通过对比度校验，装饰不会盖住音符。' }}</p>
          </div>
          <button class="skin-icon-btn" aria-label="关闭皮肤面板" title="关闭 (Esc)" @click="close">
            <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <div class="skin-scroll">
          <div class="skin-now" :style="{ '--p-bg': palette.bg, '--p-surface': palette.surface, '--p-raised': palette.raised, '--p-accent': palette.accent, '--p-accent-alt': palette.accentAlt, '--p-paper': palette.paper, '--p-ink': palette.ink, '--p-sub': palette.subInk, '--p-line': palette.staffLine, '--p-highlight': palette.highlight, '--p-text': palette.text, '--p-muted': palette.muted }">
            <div class="skin-now-preview" :class="kind === 'score' ? 'mini-sheet' : 'mini-lobby'" aria-hidden="true">
              <template v-if="kind === 'score'">
                <div class="mini-snow">✦ <i>·</i> ❄</div>
                                <div class="mini-title"><b>{{ current.name.split(' · ')[0] }}</b><span>MYTABS</span></div>
                <div class="mini-staff" v-for="n in 3" :key="n">
                  <i v-for="s in 5" :key="s"></i>
                  <b v-for="x in [15, 30, 44, 63, 77, 86]" :key="x" :style="{ left: x + '%', top: ((x + n) % 23) + 'px' }">{{ (x + n) % 7 }}</b>
                </div>
                <div class="mini-pick" :style="{ left: '38%', top: '35px' }"></div>
              </template>
              <template v-else>
                <div class="mini-side"><i></i><i></i><i></i></div>
                <div class="mini-main">
                  <div class="mini-bar"><b>MyTabs</b><i></i><i></i></div>
                  <div class="mini-row"><span></span><em></em></div>
                  <div class="mini-row selected"><span></span><em></em></div>
                  <div class="mini-row"><span></span><em></em></div>
                </div>
                <div class="mini-logo">MyTabs</div>
              </template>
            </div>
            <div class="skin-now-info">
              <span class="skin-pill">当前生效</span>
              <h3>{{ current.name }}</h3>
              <p>{{ current.description || '这套皮肤还没有介绍。' }}</p>
              <div class="skin-meta"><span>版本 {{ current.version }}</span><span>作者 {{ current.author }}</span><span>{{ motifLabel(current.motif) }}</span></div>
              <div class="skin-swatches"><i v-for="key in ['bg','surface','accent','accentAlt','highlight','paper','ink']" :key="key" :style="{ background: palette[key] }" :title="key + ' · ' + palette[key]"></i></div>
            </div>
            <button class="skin-soft-btn" title="导出为可分享的 .mytabskin 文件" @click="download(current)">
              <svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></svg>导出当前皮肤
            </button>
          </div>

          <div class="skin-section-head">
            <h3>皮肤库 <small>{{ builtinCount }} 内置 · {{ skins.length - builtinCount }} 导入</small></h3>
            <span>点击卡片立即切换</span>
          </div>
          <div class="skin-grid">
            <article v-for="skin in skins" :key="skin.id" class="skin-card" :class="{ active: skin.id === current.id, custom: skin.id.startsWith('custom-') || skinState[kind].custom.some(s => s.id === skin.id) }" tabindex="0" role="button" :aria-pressed="skin.id === current.id" :aria-label="'应用 ' + skin.name" @click="choose(skin.id)" @keydown.enter.prevent="choose(skin.id)" @keydown.space.prevent="choose(skin.id)">
              <div class="skin-card-preview" :class="'motif-' + skin.motif" :style="{ '--c-bg': fullPalette(skin).bg, '--c-surface': fullPalette(skin).surface, '--c-accent': fullPalette(skin).accent, '--c-alt': fullPalette(skin).accentAlt, '--c-paper': fullPalette(skin).paper, '--c-ink': fullPalette(skin).ink }">
                <template v-if="kind === 'score'">
                  <div class="card-score-lines" v-for="n in 4" :key="n"><i v-for="s in 5" :key="s"></i><b v-for="x in [20, 34, 52, 70, 84]" :key="x" :style="{ left: x + '%' }">{{ (x / 10 + n) % 6 + 1 }}</b></div>
                  <div class="card-score-beat"></div>
                  <span class="card-motif">{{ skin.motif === 'snow' ? '❄︎' : '♩' }}</span>
                </template>
                <template v-else>
                  <div class="card-nav"><i></i><i></i><i></i><i></i></div>
                  <div class="card-banner"><b>{{ skin.name.split('·')[0].trim() }}</b><span>稳定</span></div>
                  <div class="card-bars"><i></i><i></i><i></i></div>
                  <div class="card-disc"></div>
                </template>
                <span v-if="skin.id === current.id" class="skin-applied"><svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>使用中</span>
              </div>
              <div class="skin-card-body">
                <div class="skin-card-title"><h4>{{ skin.name }}</h4><span v-if="!skinState[kind].custom.some(s => s.id === skin.id)" class="skin-tag">内置</span><span v-else class="skin-tag custom-tag">我的</span></div>
                <p>{{ skin.description || '来自社区的导入皮肤。' }}</p>
                <div class="skin-card-foot">
                  <span>作者 {{ skin.author }}</span>
                  <div>
                    <button class="skin-mini-btn" title="导出这套皮肤" aria-label="导出" @click.stop="download(skin)"><svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" /></svg></button>
                    <button v-if="skinState[kind].custom.some(s => s.id === skin.id)" class="skin-mini-btn danger" title="移除此导入皮肤" aria-label="移除" @click.stop="remove(skin.id, skin.name)"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v6m4-6v6" /></svg></button>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <div class="skin-import" :class="{ dragging }" @click="fileInput?.click()" @dragover.prevent="dragging = true" @dragleave.prevent="dragging = false" @drop.prevent.stop="onDrop">
            <input ref="fileInput" type="file" accept=".mytabskin,.json,application/json,application/octet-stream" hidden @change="onFile" />
            <div class="skin-import-icon"><svg viewBox="0 0 24 24"><path d="M12 16V4m0 0L8 8m4-4 4 4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg></div>
            <div><b>{{ dragging ? '松开即可导入' : '导入自己的皮肤' }}</b><span>点击选择或拖入 <code>.mytabskin</code> / <code>.json</code> · 最大 128 KB · 同 id 再次导入会直接替换</span></div>
            <span class="skin-import-btn">选择文件</span>
          </div>
          <p class="skin-hint">皮肤文件只包含名称、作者、介绍与 13 个十六进制色值，不含脚本，不会上传任何数据。{{ kind === 'score' ? ' 为保证读谱，paper 需为深色（亮度 ≤ 0.13）或浅色（≥ 0.55），且 ink/paper 对比度不低于 7:1。' : '' }} 导出内置皮肤后，请修改 id、name 和色值再导入。</p>
          <div v-if="notice" class="skin-notice" :class="{ error: noticeIsError }" role="status">{{ notice }}</div>
        </div>

        <footer class="skin-foot">
          <button class="skin-soft-btn" :disabled="current.id === SKIN_DEFAULT_ID[kind]" @click="restoreDefault">恢复默认皮肤</button>
          <span>导入文件会保存在本机</span>
          <button class="skin-primary-btn" @click="close">完成</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.skin-backdrop { position: fixed; inset: 0; z-index: 5000; display: grid; place-items: center; padding: 28px; background: rgba(2, 7, 15, .76); backdrop-filter: blur(12px); color: #eef4ff; font-family: Inter, "Segoe UI", "Microsoft YaHei", sans-serif; }
.skin-dialog { width: min(1060px, 100%); max-height: calc(100vh - 56px); display: flex; flex-direction: column; background: #0d1524; border: 1px solid #293b57; border-radius: 24px; overflow: hidden; box-shadow: 0 30px 100px rgba(0,0,0,.55); }
.skin-dialog.dragging { outline: 2px dashed #63d8ff; outline-offset: -6px; }
.skin-head { display: flex; justify-content: space-between; gap: 24px; padding: 26px 30px 21px; border-bottom: 1px solid #22324a; background: linear-gradient(120deg, #101d32 0%, #0d1524 70%); }
.skin-eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 2.4px; color: #68d8ff; }
.skin-eyebrow span { color: #45617f; margin: 0 5px; }
.skin-head h2 { margin: 7px 0 6px; font-size: 25px; font-weight: 800; letter-spacing: -.4px; }
.skin-count { display: inline-block; margin-left: 12px; padding: 3px 8px; background: #20314a; color: #9eb8d7; border-radius: 20px; font-size: 11px; font-weight: 600; vertical-align: middle; letter-spacing: 0; }
.skin-head p { max-width: 660px; margin: 0; color: #91a9c5; font-size: 13px; line-height: 1.65; }
.skin-icon-btn { flex: 0 0 auto; width: 36px; height: 36px; padding: 9px; border: 1px solid #304663; border-radius: 11px; background: #17263d; color: #b8cde5; cursor: pointer; transition: .15s; }
.skin-icon-btn:hover { background: #263b59; color: #fff; transform: translateY(-1px); }
.skin-icon-btn svg, .skin-soft-btn svg, .skin-mini-btn svg, .skin-import-icon svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.skin-scroll { overflow-y: auto; padding: 24px 30px 15px; scrollbar-color: #3d587f transparent; scrollbar-width: thin; }
.skin-now { display: flex; align-items: center; gap: 22px; padding: 18px; border: 1px solid #29405e; border-radius: 17px; background: #111f33; }
.skin-now-preview { flex: 0 0 228px; height: 132px; border-radius: 11px; overflow: hidden; position: relative; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
.skin-now-info { flex: 1; min-width: 0; }
.skin-pill { display: inline-block; padding: 3px 8px; border-radius: 5px; background: color-mix(in srgb, var(--p-accent) 18%, transparent); color: var(--p-accent); font-size: 10px; font-weight: 800; letter-spacing: 1px; }
.skin-now-info h3 { margin: 6px 0; font-size: 19px; font-weight: 750; color: #f5f9ff; }
.skin-now-info p { margin: 0 0 9px; font-size: 12px; line-height: 1.65; color: #9db3ce; }
.skin-meta { display: flex; flex-wrap: wrap; gap: 5px 13px; color: #6f8bab; font-size: 11px; }
.skin-swatches { display: flex; gap: 5px; margin-top: 12px; }
.skin-swatches i { width: 17px; height: 17px; border-radius: 5px; border: 1px solid rgba(255,255,255,.18); }
.skin-soft-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 9px 13px; border: 1px solid #365274; border-radius: 9px; background: #182b45; color: #c4d8f0; cursor: pointer; white-space: nowrap; font-size: 12px; font-weight: 650; transition: .15s; }
.skin-soft-btn svg { width: 15px; height: 15px; }
.skin-soft-btn:hover:not(:disabled) { border-color: #66d7ff; color: #fff; background: #1f3858; }
.skin-soft-btn:disabled { opacity: .38; cursor: default; }
.skin-now > .skin-soft-btn { align-self: flex-end; }
.mini-sheet { background: var(--p-bg); }
.mini-title { position: absolute; top: 28px; left: 15px; display: flex; flex-direction: column; gap: 1px; }
.mini-title b { color: var(--p-ink); font-size: 15px; letter-spacing: 1px; }
.mini-title span { font-size: 6px; letter-spacing: 2px; color: var(--p-accent); font-weight: 800; }
.mini-snow { position: absolute; right: 12px; top: 8px; color: var(--p-accent); font-size: 12px; opacity: .8; letter-spacing: 8px; }
.mini-snow i { color: var(--p-accent-alt); font-style: normal; }
.mini-staff { position: absolute; left: 15px; right: 15px; height: 23px; display: flex; flex-direction: column; justify-content: space-between; }
.mini-staff:nth-of-type(1) { top: 57px; } .mini-staff:nth-of-type(2) { top: 85px; }
.mini-staff:nth-of-type(3) { top: 108px; display: none; }
.mini-staff i { height: 1px; background: var(--p-line); opacity: .75; }
.mini-staff b { position: absolute; top: 1px; color: var(--p-ink); font-size: 8px; font-weight: 700; font-family: Georgia, serif; }
.mini-pick { position: absolute; width: 2px; height: 42px; top: 55px !important; background: var(--p-highlight); box-shadow: 0 0 8px var(--p-highlight); }
.mini-lobby { background: var(--p-bg); color: var(--p-text); }
.mini-side { position: absolute; left: 0; top: 0; bottom: 0; width: 31px; background: var(--p-surface); display: flex; flex-direction: column; align-items: center; gap: 8px; padding-top: 19px; }
.mini-side i { width: 13px; height: 13px; border-radius: 50%; background: var(--p-raised); }
.mini-side i:first-child { background: var(--p-accent); box-shadow: 0 0 10px var(--p-accent); }
.mini-main { position: absolute; left: 40px; top: 12px; right: 11px; }
.mini-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 13px; }
.mini-bar b { font-size: 9px; color: var(--p-accent); margin-right: 12px; }
.mini-bar i { width: 23px; height: 3px; border-radius: 2px; background: var(--p-muted); opacity: .6; }
.mini-row { height: 22px; margin-bottom: 6px; border-radius: 5px; background: var(--p-surface); display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 7px; border-left: 2px solid transparent; }
.mini-row span { width: 37%; height: 5px; border-radius: 2px; background: var(--p-muted); opacity: .55; }
.mini-row em { width: 20%; height: 5px; border-radius: 2px; background: var(--p-muted); opacity: .3; }
.mini-row.selected { background: color-mix(in srgb, var(--p-accent) 22%, var(--p-surface)); border-left-color: var(--p-accent); }
.mini-row.selected span { background: var(--p-text); opacity: .85; }
.mini-logo { position: absolute; right: 15px; bottom: 11px; font-size: 28px; line-height: 1; font-weight: 900; font-style: italic; letter-spacing: -3px; color: var(--p-accent); text-shadow: 0 2px 9px color-mix(in srgb, var(--p-accent) 50%, transparent); }
.skin-section-head { display: flex; align-items: baseline; justify-content: space-between; margin: 24px 0 12px; }
.skin-section-head h3 { margin: 0; font-size: 14px; font-weight: 750; }
.skin-section-head small { margin-left: 8px; color: #7995b6; font-weight: 500; font-size: 11px; }
.skin-section-head > span { color: #6885a7; font-size: 11px; }
.skin-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; }
.skin-card { border: 1px solid #263b56; border-radius: 13px; background: #111f33; overflow: hidden; cursor: pointer; transition: border-color .16s, transform .16s, box-shadow .16s; outline: none; }
.skin-card:hover, .skin-card:focus-visible { border-color: #568ebd; transform: translateY(-2px); box-shadow: 0 8px 22px rgba(0,0,0,.22); }
.skin-card.active { border-color: var(--card-accent, #ff69b1); box-shadow: 0 0 0 1px #ff69b166, 0 8px 20px rgba(0,0,0,.18); }
.skin-card-preview { position: relative; height: 109px; overflow: hidden; background: var(--c-bg); }
.skin-card-preview.motif-grid { background-image: linear-gradient(#ffffff06 1px, transparent 1px), linear-gradient(90deg, #ffffff06 1px, transparent 1px); background-size: 18px 18px; }
.skin-card-preview.motif-stars { background-image: radial-gradient(1.2px at 16% 18%, #ffffff70 50%, transparent 51%), radial-gradient(1px at 77% 26%, #ffd16680 50%, transparent 51%), radial-gradient(1.4px at 53% 14%, #ffffff50 50%, transparent 51%); }
.skin-card-preview.motif-snow { background-image: radial-gradient(1.3px at 14% 20%, #fff9 50%, transparent 51%), radial-gradient(1.5px at 85% 25%, #fff8 50%, transparent 51%), radial-gradient(1px at 69% 18%, #fff5 50%, transparent 51%), radial-gradient(1.2px at 36% 28%, #fff6 50%, transparent 51%), radial-gradient(1px at 92% 61%, #fff7 50%, transparent 51%), radial-gradient(1.3px at 9% 75%, #fff5 50%, transparent 51%); }
.card-nav { position: absolute; top: 11px; left: 13px; right: 13px; display: flex; gap: 5px; align-items: center; z-index: 1; }
.card-nav i { width: 6px; height: 6px; background: var(--c-alt); border-radius: 50%; opacity: .85; }
.card-nav i:first-child { width: 7px; height: 10px; border-radius: 2px; background: var(--c-accent); }
.card-nav i:nth-child(2) { width: 23px; border-radius: 2px; opacity: .35; }
.card-banner { position: absolute; left: 15px; top: 29px; display: flex; flex-direction: column; gap: 2px; z-index: 1; }
.card-banner b { font-size: 15px; font-weight: 800; color: #fff; }
.card-banner span { width: max-content; padding: 2px 5px; border-radius: 3px; background: var(--c-accent); color: var(--c-bg); font-weight: 900; font-size: 7px; letter-spacing: 1px; }
.card-bars { position: absolute; left: 15px; right: 15px; top: 74px; display: flex; flex-direction: column; gap: 6px; }
.card-bars i { display: block; height: 10px; border-radius: 3px; background: var(--c-surface); width: 90%; border-left: 2px solid var(--c-accent); opacity: .95; }
.card-bars i:nth-child(2) { width: 68%; opacity: .75; }
.card-bars i:nth-child(3) { width: 79%; opacity: .55; }
.card-disc { position: absolute; right: 13px; bottom: 10px; width: 42px; height: 42px; border-radius: 50%; border: 4px solid var(--c-accent); box-shadow: 0 0 16px color-mix(in srgb, var(--c-accent) 45%, transparent); opacity: .9; }
.card-disc:after { content: ""; position: absolute; inset: 10px; border-radius: 50%; background: var(--c-alt); }
.card-score-lines { position: absolute; left: 14px; right: 14px; top: 17px; height: 64px; display: flex; flex-direction: column; justify-content: space-between; }
.card-score-lines:nth-of-type(2) { display: none; }
.card-score-lines i { height: 1px; background: var(--c-ink); opacity: .30; }
.card-score-lines b { position: absolute; color: var(--c-ink); font-size: 10px; font-weight: 700; font-family: Georgia, serif; transform: translateY(-7px); opacity: .88; }
.card-score-beat { position: absolute; left: 33%; top: 12px; width: 2px; height: 73px; background: var(--c-alt); box-shadow: 0 0 10px var(--c-alt); }
.card-motif { position: absolute; right: 15px; bottom: 10px; font-size: 18px; color: var(--c-alt); opacity: .85; }
.skin-applied { position: absolute; top: 9px; right: 9px; display: flex; align-items: center; gap: 3px; padding: 3px 6px; border-radius: 5px; background: #0c1729e6; border: 1px solid #ffffff2a; color: #fff; font-size: 9px; font-weight: 700; z-index: 2; }
.skin-applied svg { width: 10px; height: 10px; fill: none; stroke: var(--c-alt, #7be7ff); stroke-width: 2.5; }
.skin-card-body { padding: 10px 12px 9px; }
.skin-card-title { display: flex; gap: 7px; align-items: center; }
.skin-card-title h4 { margin: 0; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #eef5ff; font-size: 12px; font-weight: 700; }
.skin-tag { flex-shrink: 0; font-size: 9px; font-weight: 700; padding: 2px 5px; border-radius: 4px; background: #243a57; color: #9ab5d4; }
.skin-tag.custom-tag { background: #2d2c4e; color: #c8bfff; }
.skin-card-body p { height: 32px; margin: 6px 0 8px; overflow: hidden; color: #8ca4c2; font-size: 10.5px; line-height: 16px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.skin-card-foot { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid #22344c; padding-top: 7px; }
.skin-card-foot > span { color: #708cab; font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skin-card-foot > div { display: flex; gap: 4px; }
.skin-mini-btn { display: inline-grid; place-items: center; width: 23px; height: 23px; padding: 5px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: #86a3c4; cursor: pointer; }
.skin-mini-btn:hover { background: #203550; border-color: #365475; color: #fff; }
.skin-mini-btn.danger:hover { color: #ff8f9d; border-color: #8e4355; background: #3b2031; }
.skin-import { display: flex; align-items: center; gap: 13px; margin-top: 17px; padding: 14px 16px; border: 1.5px dashed #36577b; border-radius: 12px; background: #101d30; cursor: pointer; transition: .15s; }
.skin-import:hover, .skin-import.dragging { border-color: #69d9ff; background: #132a43; }
.skin-import-icon { flex: 0 0 35px; height: 35px; padding: 8px; color: #65d7ff; background: #18314d; border-radius: 9px; }
.skin-import > div:nth-child(2) { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.skin-import b { color: #e1efff; font-size: 12px; }
.skin-import span { color: #829cb9; font-size: 11px; line-height: 1.5; }
.skin-import code { color: #9fdcf6; font-size: 10px; }
.skin-import-btn { flex-shrink: 0; border: 1px solid #3e5b7c; background: #1b314b; color: #c5def7; padding: 6px 10px; border-radius: 7px; font-size: 11px !important; font-weight: 650; }
.skin-hint { margin: 9px 2px 0; font-size: 10.5px; line-height: 1.65; color: #6e88a6; }
.skin-notice { margin-top: 10px; padding: 9px 12px; border-radius: 8px; background: #143c35; border: 1px solid #2b6e5e; color: #b5f3dc; font-size: 12px; }
.skin-notice.error { background: #41202b; border-color: #884253; color: #ffc0c9; }
.skin-foot { display: flex; align-items: center; gap: 15px; padding: 13px 30px; background: #0b1320; border-top: 1px solid #22324a; }
.skin-foot > span { flex: 1; color: #627d9b; font-size: 11px; }
.skin-primary-btn { padding: 9px 22px; border: 0; border-radius: 9px; background: #62d8ff; color: #071523; font-weight: 800; font-size: 12px; cursor: pointer; }
.skin-primary-btn:hover { background: #92e7ff; }
@media (max-width: 820px) { .skin-backdrop { padding: 12px; } .skin-dialog { max-height: calc(100vh - 24px); border-radius: 18px; } .skin-head { padding: 18px 18px 14px; } .skin-scroll { padding: 16px 18px 12px; } .skin-now { flex-wrap: wrap; gap: 14px; } .skin-now-preview { flex-basis: 175px; height: 108px; } .skin-now > .skin-soft-btn { align-self: auto; } .skin-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .skin-foot { padding: 12px 18px; } .skin-foot > span { display: none; } .skin-foot { justify-content: space-between; } }
@media (max-width: 520px) { .skin-grid { grid-template-columns: 1fr; } .skin-import { flex-wrap: wrap; } .skin-import-btn { margin-left: 48px; } }
</style>
