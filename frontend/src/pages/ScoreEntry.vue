<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { entry } from "./scoreEntry.ts";

const stages = ["准备播放器", "读取谱面", "绘制乐谱", "准备音频", "即将就绪"];
const label = computed(() => entry.problem || stages[entry.stage]);
const back = ref<HTMLButtonElement>();
watch(back, button => button?.focus({preventScroll:true}), {flush:"post"});
</script>

<template>
    <Teleport to="body">
        <Transition name="score-reveal">
            <div v-if="entry.cancel" class="score-entry stage-loading" role="dialog" aria-modal="true" @wheel.prevent @touchmove.prevent
                 aria-labelledby="score-entry-title" :class="{ failed: !!entry.problem }">
                <img v-if="entry.cover" :src="entry.cover" alt="" class="entry-cover"/>
                <div class="entry-sky" aria-hidden="true"></div>
                <div class="entry-main">
                    <div class="record" aria-hidden="true">
                        <div class="grooves"></div>
                        <div class="label"><span>MyTabs</span></div>
                        <div class="needle"></div>
                        <div class="meter">
                            <i v-for="n in 9" :key="n" :style="{'--n': n, '--h': [9,17,26,16,30,21,13,20,8][n-1]+'px'}"></i>
                        </div>
                    </div>
                    <h1 id="score-entry-title">{{ entry.title || 'MyTabs' }}</h1>
                    <p>{{ entry.artist || '吉他谱' }}</p>
                    <div class="entry-line" aria-hidden="true">
                        <span v-for="n in 4" :key="n" :class="{ filled: entry.stage >= n, working: n === entry.stage+1 }"></span>
                    </div>
                    <div class="entry-status" role="status" aria-live="polite">{{ label }}</div>
                </div>
                <button ref="back" type="button" @click="entry.cancel?.()" @keydown.tab.prevent>
                    {{ entry.problem ? '返回曲库' : '取消加载' }} <kbd>Esc</kbd>
                </button>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.score-entry {
    position:fixed;inset:0;z-index:2147483600;isolation:isolate;overflow:hidden;
    display:grid;place-items:center;background:#102337;color:white;cursor:auto;
    font-family:"Segoe UI","Microsoft YaHei UI",sans-serif;user-select:none;
}
.entry-cover,.entry-sky {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1}
.entry-cover {inset:25%;width:50%;height:50%;object-fit:cover;filter:blur(12px);transform:scale(2.24);opacity:.44}
.entry-sky {
    background:radial-gradient(ellipse at 20% 0%,#087e845e,transparent 62%),
        radial-gradient(ellipse at 83% 74%,#6046944a,transparent 59%),
        linear-gradient(#0e203458,#0b1229dd);
}
.entry-main {width:min(85vw,830px);display:grid;justify-items:center;text-align:center;animation:entry-rise .34s cubic-bezier(.2,.78,.26,1) backwards}
.record {
    position:relative;width:clamp(94px,22vmin,204px);aspect-ratio:1;margin-bottom:clamp(24px,5vh,62px);
    border-radius:50%;background:#102033;box-shadow:0 18px 56px #00112088,0 0 90px #5de3e33d;
}
.grooves,.label,.needle {position:absolute;inset:0;border-radius:50%}
.grooves {
    background:repeating-radial-gradient(circle,transparent 0 2px,#90f5ff18 2px 3px,transparent 3px 5px),
        conic-gradient(from 40deg,#1f364a,#132034 14%,#56748a 24%,#14283c 34%,#102033 54%,#4e6583 72%,#112037 82%,#1f364a);
    border:2px solid #8ad4db78;animation:entry-turn 6s linear infinite;
}
.label {inset:20%;display:grid;place-items:center;background:linear-gradient(135deg,#ff9c99,#eb4b90 65%,#be4d96);
    border:3px solid #ffefef;box-shadow:0 0 0 5px #0c203594;font-size:clamp(13px,2.65vmin,25px);
    letter-spacing:-.065em;font-style:italic;font-weight:850}
.label span {animation:entry-pulse 1.05s ease-in-out infinite alternate}
.needle {inset:-6%;border:2px solid #b7fcff27;border-top-color:#a8ffef;border-right-color:#62d5eb;
    animation:entry-turn 2.2s linear infinite}
.meter {position:absolute;left:50%;bottom:-7%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;height:32px}
.meter i {display:block;width:4px;height:var(--h);background:#98ffee;border-radius:4px;
    box-shadow:0 0 9px #6bfff46b;animation:entry-eq .76s ease-in-out infinite alternate;animation-delay:calc(var(--n) * -.175s)}
h1 {max-width:100%;margin:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:750;letter-spacing:-.02em;
    color:#fff;font-size:clamp(24px,4.5vmin,48px);line-height:1.28}
p {margin:8px 0 0;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d3e4f1;font-size:clamp(13px,2vmin,20px)}
.entry-line {margin:clamp(18px,4vh,45px) 0 14px;display:flex;gap:5px;width:min(310px,66vw)}
.entry-line span {height:4px;border-radius:5px;flex:1;background:#e8fcff2b;overflow:hidden;transition:background .16s}
.entry-line .filled {background:#86f3e5}
.working::before {content:"";display:block;width:100%;height:100%;background:linear-gradient(90deg,transparent,#d3fff8,transparent);animation:entry-shine 1.08s linear infinite}
.entry-status {font-size:14px;font-weight:500;letter-spacing:.07em;color:#aefff4}
button {position:absolute;bottom:clamp(12px,5vh,64px);display:flex;align-items:center;gap:10px;justify-content:center;
    border:1px solid #edfaff45;background:#06131f30;border-radius:22px;padding:8px 14px;color:#edf8ff;font:inherit;font-size:13px;cursor:pointer}
button:hover,button:focus-visible {background:#ffffff20;border-color:#99f6ed}
kbd {font:600 11px "Segoe UI",sans-serif;background:#ffffff1a;color:inherit;border:1px solid #ffffff33;border-radius:5px;padding:1px 5px}
.failed .entry-status {color:#ffc7ce}
.failed .entry-line span {background:#fca4ac}
.failed .meter,.failed .working::before {display:none}
.failed .record * {animation-play-state:paused}
.score-reveal-leave-active {transition:opacity .26s ease-in-out;pointer-events:none}
.score-reveal-leave-to {opacity:0}
@keyframes entry-rise {from{opacity:0;transform:translate3d(0,10px,0) scale(.975)}}
@keyframes entry-turn {to{transform:rotate(360deg)}}
@keyframes entry-pulse {to{transform:scale(1.055)}}
@keyframes entry-eq {from{transform:scaleY(.28)}to{transform:scaleY(1)}}
@keyframes entry-shine {from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@media(max-height:480px){.record{width:72px}.entry-main{margin-bottom:45px}.entry-line{margin:10px 0}button{bottom:6px}}
@media(prefers-reduced-motion:reduce){.score-entry,.score-entry *,.working::before{animation:none!important;transition:none!important}}
</style>
