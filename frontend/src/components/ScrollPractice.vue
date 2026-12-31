<script setup>
import {computed, inject, ref, watch, onBeforeUnmount, onMounted} from "vue";
import {pianoRange} from "./livegp/piano.ts";
import PracticeAudio from "./PracticeAudio.vue";
import {pitch,identify,fingerboard} from "./chord.mjs";
const p=inject("scorePlayer");
const board=ref("auto"), labels=ref("音名"), panel=ref("演奏"), fretMode=ref("跟随把位");
const bars=computed(()=>p.api?.tickCache?.masterBars||[]);
const index=computed(()=>{
    const list=bars.value;
    let l=0,r=list.length;
    while(l<r){const m=(l+r)>>1;if(list[m].end<=p.transportTick)l=m+1;else r=m}
    return Math.max(0,Math.min(list.length-1,l));
});
const bpm=computed(()=>Math.round(p.positionInfo(p.transportTick).tempo*p.speed/100));
const sections=computed(()=>bars.value.flatMap((b,i)=>b.masterBar?.section?[{i,label:b.masterBar.section.text||b.masterBar.section.marker||'段落'}]:[]));
const start=ref(null),finish=ref(null),message=ref("");
function jump(i){
    const entry=bars.value[Math.max(0,Math.min(i,bars.value.length-1))];
    if(entry)p.seekTick(entry.start);
}
function setA(){
    clearLoop();start.value=index.value;message.value="已选起始小节，请定位到结束小节";
}
function setB(){
    if(start.value==null){message.value="请先选择 A 点";return}
    if(index.value<start.value){message.value="B 点不能早于 A 点";return}
    finish.value=index.value;
    const range={startTick:bars.value[start.value].start,endTick:bars.value[finish.value].end};
    p.api.playbackRange=range;
    p.isLooping=true;p.seekTick(range.startTick);message.value="";
}
function clearLoop(){p.clearPracticeRange();p.isLooping=false;start.value=finish.value=null;message.value=""}
watch(()=>p.playbackRange,r=>{if(!r && finish.value!=null){start.value=finish.value=null;p.isLooping=false}});
const staff=computed(()=>p.api?.score?.tracks[p.selectedTrack]?.staves[0]);
const tuning=computed(()=>staff.value?.stringTuning?.tunings||[]);
const instrument=computed(()=>board.value!=="auto"?board.value:staff.value?.isPercussion?"鼓组":tuning.value.length?"指板":"键盘");
const notes=computed(()=>p.practiceNotes.map(n=>({...n,pitch:n.pitch+(staff.value?.isPercussion?0:p.practiceShift)})));
const active=computed(()=>new Set(notes.value.map(n=>n.pitch)));
const maxFret=computed(()=>Math.max(0,...notes.value.map(n=>n.fret)));
const span=computed(()=>fretMode.value==="完整指板"?Math.max(24,maxFret.value):12);
const low=ref(1);
watch([maxFret,span,()=>p.selectedTrack],()=>{
    const frets=notes.value.map(n=>n.fret).filter(n=>n>0);
    const min=Math.min(...frets);
    if(span.value>=24||maxFret.value<=10)low.value=1;
    else if(min<low.value||maxFret.value>=low.value+span.value)low.value=Math.max(1,maxFret.value-span.value+3);
},{immediate:true});
const frets=computed(()=>[0,...Array.from({length:span.value},(_,i)=>low.value+i)]);
let previousRange;
const keys=computed(()=>{
    previousRange=pianoRange(notes.value.map(n=>n.pitch),p.practiceFuture.map(n=>n+p.practiceShift),960,previousRange);
    return Array.from({length:previousRange[1]-previousRange[0]+1},(_,i)=>previousRange[0]+i);
});
function stringNote(string,fret){return notes.value.find(n=>n.string===string&&n.fret===fret)}
function markerStyle(n){return n?{left:(50+(n.visualFret-n.fret)*100)+"%",top:(50+n.bend*100)+"%"}:{}}
const techniqueTags=computed(()=>[...new Set(notes.value.map(n=>n.tag).filter(Boolean))].join(" · "));
const drumPads=[["底鼓",[35,36]],["军鼓",[37,38,40]],["踩镲",[42,44,46]],["高通鼓",[48,50]],["中通鼓",[45,47]],["落地通鼓",[41,43]],["吊镲",[49,52,55,57]],["叮叮镲",[51,53,59]]];

const harmony=computed(()=>identify(notes.value.map(n=>n.pitch)));
const chord=computed(()=>staff.value?.isPercussion?"":(p.practiceChord&&!p.practiceShift?p.practiceChord:harmony.value.name));
const shape=computed(()=>fingerboard(notes.value,tuning.value.length));
function shortcut(e){
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||p.practiceLocked||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    const fn={KeyA:setA,KeyB:setB,KeyL:clearLoop,KeyI:()=>board.value=board.value==="隐藏"?"auto":"隐藏"}[e.code];
    if(fn){e.preventDefault();fn()}
}
onMounted(()=>window.addEventListener("keydown",shortcut));
onBeforeUnmount(()=>window.removeEventListener("keydown",shortcut));
watch(()=>p.selectedTrack,()=>{p.practiceNotes=[];p.practiceChord="";p._boardBeat=null});
</script>

<template>
<section class="practice" :inert="p.practiceLocked">
    <header>
        <div class="metrics"><b>SCROLL</b><span>{{ p.transportTickText }} / {{p.transportEndText}}</span>
        <span>{{p.keySignature}} · {{bpm}} BPM</span><strong>{{chord}}</strong><span v-if="techniqueTags">{{techniqueTags}}</span></div>
        <nav><button v-for="s in ['演奏','练习','混音','音频对齐']" :key="s" :aria-pressed="panel===s" @click="panel=s">{{s}}</button></nav>
    </header>
    <div class="rowline">
        <button title="上一小节" @click="jump(index-1)">‹</button>
        <label>第 <input type="number" min="1" :max="bars.length" :value="index+1" @change="jump(Number($event.target.value)-1)"> / {{bars.length}} 小节</label>
        <button title="下一小节" @click="jump(index+1)">›</button>
        <select v-if="sections.length" aria-label="跳转段落" value="" @change="jump(Number($event.target.value));$event.target.value=''"><option disabled value="">段落</option><option v-for="s in sections" :key="s.i" :value="s.i">{{s.i+1}} · {{s.label}}</option></select>
        <select aria-label="声部" :value="p.selectedTrack" @change="p.changeTrack($event.target.value)"><option v-for="s in p.tracks" :key="s.id" :value="s.id">{{s.name}}</option></select>
        <select aria-label="播放模式" v-model="p.practiceMix" :disabled="p.currentAudio!=='synth'" @change="p.applyFocusMix()"><option value="full">全曲</option><option value="focus">突出当前</option><option value="solo">独奏</option><option value="backing">伴奏</option></select>
        <select aria-label="谱表" v-model="p.practiceProfile" @change="p.renderPractice()"><option value="tab">指法谱</option><option value="score">五线谱</option><option value="both">双谱表</option></select>
        <select aria-label="乐器" v-model="board"><option value="auto">自动乐器</option><option v-if="tuning.length">指板</option><option v-if="tuning.length">和弦图</option><option>键盘</option><option>隐藏</option></select>
        <template v-if="instrument==='指板'">
            <select v-model="fretMode" aria-label="指板范围"><option>跟随把位</option><option>完整指板</option></select>
            <select v-model="labels" aria-label="指板标注"><option>音名</option><option>品号</option></select>
        </template>
    </div>
    <div class="rowline exercise" v-if="panel==='练习'">
        <button @click="setA">A 起点 {{start==null?'':start+1}}</button><button @click="setB">B 终点 {{finish==null?'':finish+1}}</button>
        <button @click="clearLoop">退出循环</button>
        <button v-for="v in [50,75,90,100,110]" :key="v" :aria-pressed="p.speed===v" @click="p.speed=v">{{v}}%</button>
        <span>{{message || (p.isLooping?'循环中':'按 A、B 选择小节，L 清除')}}</span>
    </div>
    <div v-if="panel==='混音'" class="mixer">
        <template v-if="p.currentAudio==='synth'">
            <div class="rowline">
                <span>合成器移调</span><button :disabled="p.practiceShift<=-12" @click="p.transposePractice(p.practiceShift-1)">−</button>
                <b>{{p.practiceShift>0?'+':''}}{{p.practiceShift}} 半音</b>
                <button :disabled="p.practiceShift>=12" @click="p.transposePractice(p.practiceShift+1)">＋</button>
                <button @click="p.transposePractice(0)">恢复原调</button>
                <span>保留原谱指法，录音与打击乐不移调</span>
            </div>
            <div class="tracks">
                <label v-for="t in p.tracks" :key="t.id">
                    <span>{{t.name}}</span>
                    <input type="range" min="0" max="100" :value="p.trackVolume[t.id]??100" @input="p.toggleVolume(t.id,$event.target.value)">
                    <b>{{p.trackVolume[t.id]??100}}%</b>
                    <button :aria-pressed="!!p.muteTrackList[t.id]" @click="p.toggleMute(t.id)">静音</button>
                </label>
            </div>
        </template>
        <p v-else>切换至合成器后可调节各声部。</p>
    </div>
    <PracticeAudio :visible="panel==='音频对齐'"/>
    <template v-if="panel==='演奏'||panel==='练习'">
        <div class="neck" v-if="instrument==='指板' && tuning.length" :style="{'--count':frets.length}">
            <div class="string markers"><span></span><span v-for="f in frets" :key="f" :class="{dot:[3,5,7,9,12,15,17,19,21,24].includes(f)}">{{f||'空'}}</span></div>
            <div class="string" v-for="(open,i) in tuning" :key="i" :style="{'--gauge':(1+i*.3)+'px'}">
                <b>{{pitch(open+(staff.capo||0)+p.practiceShift)}}</b>
                <span v-for="f in frets" :key="f">
                    <i v-if="stringNote(tuning.length-i,f)" :style="markerStyle(stringNote(tuning.length-i,f))">{{labels==='品号'?f:pitch(open+f+(staff.capo||0)+p.practiceShift)}}</i>
                </span>
            </div>
        </div>
        <div class="chord-view" v-else-if="instrument==='和弦图' && tuning.length">
            <svg role="img" :aria-label="chord+' 指法 '+shape.frets.map(f=>f??'×').join(' ')" :viewBox="'0 0 '+(48+20*tuning.length)+' '+(48+20*shape.rows)">
                <path v-for="r in shape.rows+1" :key="r" :d="'M32 '+(6+20*r)+' h'+20*(tuning.length-1)" :stroke-width="r===1&&shape.first===1?3:1"/>
                <text x="14" y="40">{{shape.first}}</text>
                <g v-for="(f,i) in shape.frets" :key="i" :transform="'translate('+(32+i*20)+',0)'">
                    <path :d="'M0 26 v'+20*shape.rows"/>
                    <text v-if="!f" y="17">{{f===0?'○':'×'}}</text>
                    <circle v-else :cy="36+(f-shape.first)*20" r="7"/>
                    <text :y="41+shape.rows*20">{{pitch(tuning[tuning.length-1-i]+(staff.capo||0)+p.practiceShift)}}</text>
                </g>
            </svg>
            <div><b>{{chord}}</b><p>{{harmony.tones.map(pitch).join(' · ')}}</p>
                <small>当前拍 · 从低音弦到高音弦　○ 空弦　× 未弹</small></div>
        </div>
        <div class="keys" v-else-if="instrument==='键盘'"><span v-for="n in keys" :key="n" :class="{black:[1,3,6,8,10].includes(n%12),lit:active.has(n)}">{{pitch(n)}}</span></div>
        <div v-else-if="instrument==='鼓组'" class="drum-pads"><span v-for="[label,pitches] in drumPads" :key="label" :class="{lit:pitches.some(n=>active.has(n))}">{{label}}</span></div>
    </template>
<footer class="livegp-credit">LiveGP © 2026 bpbd · <a href="https://github.com/bpbdq/LiveGP" target="_blank" rel="noopener">GitHub</a> · <a href="https://space.bilibili.com/5928152" target="_blank" rel="noopener">哔哩哔哩</a></footer>
</section>
</template>

<style scoped>
.practice{width:min(1480px,100%);margin:10px auto 0;padding:12px 16px 16px;background:linear-gradient(130deg,var(--sk-raised),var(--sk-surface) 68%);border:1px solid var(--sk-border);border-radius:19px;font-size:13px;color:var(--sk-text);font-variant-numeric:tabular-nums}
header,nav,.rowline,.metrics,label{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
header{justify-content:space-between}.metrics{gap:18px;color:var(--sk-muted)}.metrics b{letter-spacing:2px;font-size:11px;color:var(--sk-accent)}.metrics strong{font-size:19px;color:var(--sk-text)}
.rowline{margin-top:10px}
button,input,select{border-radius:10px;padding:5px 10px;color:inherit;background:var(--sk-bg);border:1px solid var(--sk-border);max-width:175px;font:inherit}
input{width:76px}button:hover,select:hover{border-color:var(--sk-accent)}button[aria-pressed=true]{background:var(--sk-accent);color:var(--sk-bg)}
.exercise span{color:var(--sk-muted)}.neck,.keys{margin-top:12px;background:var(--sk-bg);border-radius:14px;padding:6px 13px 11px;overflow-x:auto}
.string{display:grid;grid-template-columns:32px repeat(var(--count),minmax(29px,1fr));align-items:center;text-align:center}
.string span{position:relative;height:clamp(22px,3.4vh,32px);display:grid;place-items:center;color:var(--sk-muted);font-size:11px}
.string:not(.markers) span{border-right:1px solid var(--sk-border);background:linear-gradient(transparent calc(50% - var(--gauge)/2),var(--sk-staff-line) 50%,transparent calc(50% + var(--gauge)/2 + 1px))}
.string:not(.markers) span:nth-child(2){border-right:3px solid var(--sk-muted)}
.string .dot{color:var(--sk-accent);font-weight:bold}
.string i{position:absolute;z-index:1;transform:translate(-50%,-50%);pointer-events:none;font:700 12px/22px system-ui;min-width:24px;border-radius:20px;background:var(--sk-accent);color:var(--sk-bg);box-shadow:0 0 14px #a18fff44}
.chord-view{display:flex;align-items:center;justify-content:center;gap:24px;background:var(--sk-bg);border-radius:14px;margin-top:7px;padding:5px;color:var(--sk-muted)}
.chord-view svg{height:clamp(120px,18vh,195px);max-width:44%}.chord-view path{stroke:currentColor}
.chord-view text{fill:currentColor;text-anchor:middle;font:11px system-ui}.chord-view circle{fill:var(--sk-accent)}
.chord-view b{color:var(--sk-text);font-size:22px}.chord-view p{margin:6px 0 12px;color:var(--sk-accent)}
.keys{display:flex;height:130px;gap:2px}.keys span{flex:1;display:grid;align-items:end;justify-content:center;background:#efeefe;color:#26243e;border-radius:4px;font-size:11px;padding-bottom:7px}
.keys .black{z-index:1;flex:.65;margin:0 -1.45%;height:64%;background:#353253;color:white}.keys .lit{background:#a699ff;color:#171527}
.tracks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(330px,100%),1fr));gap:7px;margin-top:10px;max-height:155px;overflow:auto}.tracks label{background:var(--sk-bg);border-radius:12px;padding:5px 9px}.tracks span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tracks input{accent-color:var(--sk-accent);padding:0}.tracks b{min-width:42px}
@media(max-height:860px){.practice{padding:7px 10px}.rowline,.neck{margin-top:5px}.string span{height:22px}}
.drum-pads{display:grid;grid-template-columns:repeat(8,1fr);gap:8px;margin:12px 0}.drum-pads span{border:1px solid var(--sk-border);background:var(--sk-bg);border-radius:12px;padding:18px 5px;text-align:center;transition:background .07s}.drum-pads .lit{background:var(--sk-accent);color:var(--sk-bg)}.livegp-credit{font-size:10px;color:var(--sk-muted);margin-top:8px;text-align:right}.livegp-credit a{color:inherit;text-decoration:underline}
</style>
