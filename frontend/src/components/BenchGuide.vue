<script setup>
import {ref, computed} from "vue";
import {levels} from "./guitarBench.ts";
import {starColour} from "../difficulty.ts";
const current=ref(13),query=ref(""),genre=ref("");
const catalog=levels.flatMap((l,i)=>l.tracks.map(t=>({...t,i})));
const genres=[...new Set(catalog.map(t=>t.genre))].sort();
const normalize=s=>s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const matches=computed(()=>{
 const key=normalize(query.value);
 return catalog.filter(t=>(!genre.value||t.genre===genre.value)&&(!key||normalize(t.artist+t.title+t.evidence).includes(key)));
});
const selected=computed(()=>levels[current.value]);
const filtered=computed(()=>!!(query.value.trim()||genre.value));
const root=ref();
function show(stars,focus=true){
 current.value=Math.max(0,Math.min(31,Math.round((stars-1)*4)));
 query.value=genre.value="";
 if(focus)root.value?.scrollIntoView({block:"nearest"});
}
defineExpose({show});
</script>
<template>
<div class="guide" ref="root">
 <header><strong>吉他难度基准</strong><small>32 档 · {{catalog.length}} 首</small></header>
 <p>从 1.00★ 到 8.75★，每档相差 0.25★。选择星级可查看演奏要求，不会修改谱面。</p>
 <div class="filters">
  <input type="search" v-model="query" placeholder="搜索曲名、艺人或技法" aria-label="搜索基准曲">
  <select v-model="genre" aria-label="基准曲流派"><option value="">全部流派</option><option v-for="g in genres" :key="g">{{g}}</option></select>
 </div>
 <template v-if="filtered">
  <div class="status"><span>找到 {{matches.length}} 首</span><button @click="query=genre=''">清空筛选</button></div>
  <div class="songs filtered">
   <button v-for="t in matches" :key="t.artist+t.title+t.i" @click="show(levels[t.i].stars)">
    <em>{{levels[t.i].stars.toFixed(2)}}★</em><b>{{t.title}}</b><small>{{t.artist}} · {{t.evidence}}</small>
   </button>
   <p v-if="!matches.length">试试艺人名，或搜索「推弦」「扫拨」。</p>
  </div>
 </template>
 <template v-else>
  <div class="grid">
   <button v-for="(level,i) in levels" :key="level.stars" :aria-pressed="current===i" :style="{'--grade':starColour(level.stars*16/9)}" @click="current=i">{{level.stars.toFixed(2)}}</button>
  </div>
  <div class="status"><strong>{{selected.stars.toFixed(2)}}★</strong><span>参考曲 {{selected.tracks.length}} 首 · 校准 {{selected.samples}} 首</span></div>
  <p class="summary">{{selected.summary}}</p>
  <p v-if="selected.samples<3" class="warn">{{selected.samples?'校准样本较少，建议听辨后复核。':'此档没有本地校准样本，仅作参考。'}}</p>
  <div class="songs">
   <div v-for="t in selected.tracks" :key="t.artist+t.title"><b>{{t.title}}</b><small>{{t.artist}} · {{t.genre}}</small><span>{{t.evidence}}</span></div>
  </div>
 </template>
 <details>
  <summary>自动评分怎么得出？</summary>
  <p>先识别主吉他，再结合其他有效吉他分谱。模型同时看起音速度、连续密度、换把、跨弦、变拍和演奏技法。一个和弦同时发声只记一次起音，手指跨度另算。</p>
  <p>从 367 首参考曲中取得 227 首可分析谱面，按档位中位数校准。按音乐人留出测试，平均绝对误差约 0.88★。这是整体误差，单首可能偏差更大。</p>
  <p>简化版、节奏吉他或仅独奏片段可能偏离原曲档位。曲名匹配只提供对照。手动评级保存后优先使用，可随时切回自动。内部等级 = 星级 × 16/9。</p>
 </details>
</div>
</template>
<style scoped>
.guide{background:linear-gradient(148deg,#363252,#232139 75%);border:1px solid #c2b6ff33;border-radius:17px;padding:18px;min-width:0;color:#f6f4ff;box-shadow:0 12px 32px #14112338;font-size:13px}
header,.status,.filters{display:flex;align-items:center;justify-content:space-between;gap:8px}
strong{font-size:17px}small,.status span,p{color:#cbc7e2;font-size:12px;line-height:1.6}
p{margin:9px 0 12px}.status{margin-top:15px}.status strong{color:#d8ccff}.summary{color:#fff;font-size:13px}.warn{color:#ffce96}
input,button,select{border:1px solid #ffffff1c;background:#19172a;color:inherit;border-radius:8px;font:inherit;padding:7px;min-width:0}
button,summary{cursor:pointer}input{flex:1}select{width:32%}input::placeholder{color:#aea9cb}
.grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;margin-top:12px}
.grid button{padding:7px 0;font-size:11px;font-weight:600;background:color-mix(in srgb,var(--grade) 15%,#201e35);border-bottom:2px solid color-mix(in srgb,var(--grade) 75%,#dfd5ff)}
.grid button[aria-pressed=true]{background:#e2dbff;color:#281c4b;border-color:white}
button:hover,button:focus-visible,input:focus-visible{border-color:#ded4ff}
.songs{max-height:185px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}.filtered{max-height:345px}
.songs div,.songs button{display:block;width:100%;text-align:left;padding:9px 5px;border:0;border-top:1px solid #ffffff16;background:none;overflow-wrap:anywhere}
.songs button:hover{background:#ffffff0e}.songs small,.songs span{display:block}.songs span{color:#b8adff;font-size:12px;margin-top:3px}.songs em{float:right;color:#dbd4ff;font-style:normal}
details{margin-top:10px;padding-top:12px;border-top:1px solid #ffffff20}summary{color:#e1daff;font-weight:bold}
@media(max-width:460px){.grid{grid-template-columns:repeat(4,1fr)}}
</style>
