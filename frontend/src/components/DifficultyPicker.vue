<script setup>
import {computed} from "vue";
import {levels,benchVersion} from "./guitarBench.ts";
import {starColour, difficultyToStars, difficultyLabel} from "../difficulty.js";
const props=defineProps({modelValue:{type:Number,default:null},analytics:Object,title:String,artist:String,showGuide:Boolean});
const emit=defineEmits(["update:modelValue","browse"]);
const reference=computed(()=>props.analytics?.schemaVersion===8 && props.analytics?.score?.totalNotes>0 && Number.isFinite(props.analytics.autoDifficulty)?props.analytics.autoDifficulty:null);
const metrics=computed(()=>props.analytics?.tracks?.find(t=>t.id===props.analytics.defaultTrack)||props.analytics?.score);
const current=computed(()=>props.modelValue??reference.value);
const manual=computed(()=>props.modelValue!==null && props.modelValue!==undefined);
const steps=[...Array.from({length:36},(_,i)=>Math.round(i/4*16/9*100)/100),15.99];
const index=computed(()=>steps.reduce((best,x,i)=>Math.abs(x-(current.value??0))<Math.abs(steps[best]-(current.value??0))?i:best,0));
const gradient="linear-gradient(90deg,"+steps.map(x=>starColour(x)).join(",")+")";
const tiers=[["入门",0,2],["中级",3,6],["高级",7,9],["专家",10,12],["大师",13,15]];
const fmt=n=>n==null?"暂无":n.toFixed(2);
const stars=n=>n==null?"—":difficultyToStars(n).toFixed(2);
function adjust(delta){
 const v=current.value??0;
 const next=delta>0?steps.find(x=>x>v+.005):[...steps].reverse().find(x=>x<v-.005);
 if(next!==undefined)emit("update:modelValue",next);
}
const benchLevel=computed(()=>{
 if(current.value==null || metrics.value?.instrument==='ukulele')return null;
 const star= Math.min(8.75,Math.max(1,Math.round(difficultyToStars(current.value)*4)/4));
 return levels.find(x=>x.stars===star)||null
});
const norm=s=>(s||"").normalize("NFKD").toLowerCase().replace(/\s*\((?:(?:乐队)?总谱|dedicated to [^)]+)\)\s*$/,"").replace(/[^\p{L}\p{N}]/gu,"");
const original=computed(()=>{
 if(!props.analytics?.calibrationVersion||!norm(props.artist)||!norm(props.title))return null;
 const matches=levels.filter(l=>l.tracks.some(t=>norm(t.artist)===norm(props.artist)&&norm(t.title)===norm(props.title)));
 return matches.length===1?matches[0]:null;
});
const motion=computed(()=>props.analytics?.calibrationVersion?metrics.value?.motion:null);
const examples=computed(()=>{
 const group=benchLevel.value;
 if(!group)return [];
 const candidates=group.tracks.filter(x=>norm(x.title)!==norm(props.title)||norm(x.artist)!==norm(props.artist));
 const out=[],artists=new Set();
 for(const x of candidates){if(!artists.has(x.artist)){out.push(x);artists.add(x.artist)}if(out.length===3)break}
 return out;
});
const referenceBand=computed(()=>{
 if(!benchLevel.value)return "";
 const v=difficultyToStars(current.value);
 return (v<.995||v>8.755?"邻近锚点 ":"同档参考 ")+benchLevel.value.stars.toFixed(2)+"★"
});
function pick(lo,hi){const v=current.value??lo;emit("update:modelValue",Math.max(lo,Math.min(hi,v)))}
const dim=[["技术","technique"],["速度","speed"],["读谱","reading"],["耐力","stamina"]];
</script>
<template>
 <div class="difficulty-picker">
  <div class="dp-head"><strong :style="{color:current==null?'inherit':starColour(current)}">★ {{stars(current)}} · {{current==null?'暂无评级':difficultyLabel(current)}}</strong><span>{{manual?'手动':'自动'}}</span></div>
  <div class="dp-reference">自动估分 {{reference==null?'暂无':(stars(reference)+'★ / Lv. '+fmt(reference))}} <span v-if="motion"> · 主声部 {{metrics.name}} · 纳入 {{analytics.score.guitarParts}} 条吉他分谱</span></div>
  <div v-if="motion" class="dp-facts">
   <span>高密度段 <b>{{motion.one[2]}} 次/秒</b></span>
   <span>连续 4 秒 <b>{{motion.four[1].toFixed(1)}} 次/秒</b></span>
   <span>快速换把 <b>{{motion.shifts}} 次</b></span>
   <span>跨弦 <b>{{motion.crossings}} 次</b></span>
   <small>同拍和弦计一次。速度取 1 秒窗口第 98 百分位，持续密度取 4 秒窗口第 90 百分位。</small>
  </div>
  <div class="dp-original" v-if="original">同名原曲基准 {{original.stars.toFixed(2)}}★ · 编配可能不同
   <button type="button" @click="emit('update:modelValue',Math.round(original.stars*16/9*100)/100)">采用基准</button>
  </div>
  <p v-if="reference!=null && !props.analytics?.calibrationVersion" class="dp-warning">{{metrics?.instrument==='ukulele'?'尤克里里暂用通用估分，不套用吉他难度基准。':'此主声部非校准吉他声部，保留原模型；基准仅供对照。'}}</p>
  <p v-if="reference!=null&&metrics?.confidence<.5" class="dp-warning">谱面样本较少，建议手动核对。</p>
  <div v-if="reference!=null&&metrics?.breakdown" class="dp-metrics"><div v-for="[name,key] in dim" :key="key" :title="String(metrics.breakdown[key])"><span>{{name}}</span><div class="dp-meter"><i :style="{width:Math.min(100,Math.max(0,Number(metrics.breakdown[key])*100/100))+'%'}"></i></div></div></div>
  <div class="dp-controls">
   <button type="button" aria-label="降低难度" :disabled="(current??0)<=0" title="降低至上一 0.25★ 档" @click="adjust(-1)">−</button>
   <input aria-label="难度等级" type="range" min="0" :max="steps.length-1" step="1" :value="index" :style="{background:gradient}" :aria-valuetext="fmt(current)" @input="emit('update:modelValue',steps[Number($event.target.value)])">
   <button type="button" aria-label="提高难度" :disabled="(current??0)>=15.99" title="提高至下一 0.25★ 档" @click="adjust(1)">＋</button><b>Lv. {{fmt(current)}} · {{stars(current)}}★</b>
  </div>
  <div class="dp-tiers"><button v-for="[name,lo,hi] in tiers" :key="name" type="button" :aria-pressed="current!=null&&current>=lo&&current<hi+1" @click="pick(lo,hi)">{{name}}</button></div>
  <div v-if="benchLevel" class="dp-bench">
   <div class="dp-bench-head"><strong>{{referenceBand}}</strong><small :title="benchVersion">{{benchLevel.tracks.length}} 首参考 · {{benchLevel.samples}} 首校准</small>
   <button type="button" v-if="showGuide" @click="emit('browse',benchLevel.stars)">查看此档</button></div>
   <p>{{benchLevel.summary}}</p>
   <div class="dp-bench-tracks"><div v-for="x in examples" :key="x.artist+'|'+x.title"><b>{{x.title}}</b><small>{{x.artist}}</small><small>{{x.evidence}}</small></div></div>
   <small v-if="benchLevel.samples<3" class="dp-warning">该档校准样本较少，建议对照参考曲手动核对。</small>
  </div>
  <button type="button" class="dp-auto" @click="emit('update:modelValue',null)">恢复自动</button>
 </div>
</template>
<style scoped>
.difficulty-picker{display:grid;gap:8px;min-width:0;padding:12px;border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:12px;background:#ffffff08}
.dp-head,.dp-controls,.dp-tiers{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dp-head{justify-content:space-between}
.dp-head span,.dp-reference,.dp-warning{font-size:.85em;opacity:.83}.dp-warning{margin:0}
.dp-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;font-size:.75em}.dp-meter{height:4px;border-radius:4px;background:#8884;overflow:hidden}.dp-meter i{display:block;height:100%;background:var(--osu-accent,#78d9e8)}
.dp-controls input{appearance:none;flex:1;min-width:80px;height:8px;border-radius:8px;cursor:pointer}.dp-controls input::-webkit-slider-thumb{appearance:none;width:17px;height:17px;border:2px solid #fff;border-radius:50%;background:#394250}
.difficulty-picker button{font:inherit;color:inherit;cursor:pointer;border:1px solid #8886;background:#8882;border-radius:8px;padding:5px 10px}.difficulty-picker button:disabled{opacity:.4;cursor:default}.dp-tiers button{flex:1;white-space:nowrap}.dp-tiers button[aria-pressed=true]{border-color:var(--osu-accent,#7df3ef);background:#8884}
.difficulty-picker :focus-visible{outline:2px solid var(--osu-accent,#78d9e8);outline-offset:2px}.dp-auto{justify-self:start}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

.dp-bench{display:grid;gap:6px;padding:9px 0 2px;border-top:1px solid #ffffff20;min-width:0}
.dp-bench-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dp-bench-head small,.dp-bench p,.dp-bench-tracks small{font-size:.78em;opacity:.78}
.dp-bench p{margin:0}.dp-bench-tracks{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:6px}
.dp-bench-tracks>div{display:grid;gap:2px;border:1px solid #8884;border-radius:7px;padding:6px 8px;min-width:0}
.dp-bench-tracks b,.dp-bench-tracks small{overflow-wrap:anywhere}.dp-bench-tracks b{font-size:.85em}
.dp-facts,.dp-original{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:12px}
.dp-facts span{padding:5px 7px;border-radius:7px;background:#998cff14}
.dp-facts small{width:100%;opacity:.75}.dp-original{color:var(--aqua,inherit)}
.dp-bench-tracks>div{background:#aaa0ff0c;padding:9px}.dp-bench-tracks small:last-child{margin-top:3px}
</style>
