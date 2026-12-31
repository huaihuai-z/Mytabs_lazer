<script setup>
import {ref,computed,onMounted,watch} from "vue";
import {ChordFinder,parseChord,pcToName,degreeToChord,chordSvg,STANDARD_TUNING} from "./guitar-chord.mjs";
import {chord} from "../pages/song.mjs";
const props=defineProps({initial:String,tonic:String,shapes:Object,used:Array,capo:Number});
const emit=defineEmits(["close","choose","sequence"]);
const dialog=ref(),query=ref(props.initial||"C"),sort=ref("easy"),maxFret=ref(12),bass=ref(true),duplicate=ref(false);
const key=ref(props.tonic),degrees=ref(""),panel=ref("shape"),page=ref(0),choice=ref(0),noBarre=ref(false);
const finder=new ChordFinder();
const name=computed(()=>query.value.trim().replaceAll("♭","b").replaceAll("♯","#"));
const info=computed(()=>{try{return parseChord(name.value)}catch{return null}});
const options=computed(()=>{
    if(!info.value)return [];
    return finder.voicings(info.value,{sortBy:sort.value,maxFret:maxFret.value,
        requireBassRoot:bass.value,allowAdjacentDuplicate:duplicate.value,
        minStrings:info.value.suffix==="5"?3:4,limit:500})
        .filter(v=>!noBarre.value||!v.barre);
});
const frets=v=>v.frets.slice().reverse().map(f=>f??-1);
const selected=computed(()=>options.value[choice.value]);
const diagrams=computed(()=>options.value.slice(page.value*5,page.value*5+5).map(v=>chordSvg(v,name.value)));
watch(options,list=>{
    const prev=chord(name.value,0,props.shapes)?.frets;
    const index=list.findIndex(v=>frets(v).join()===prev?.join());
    choice.value=Math.max(0,index);page.value=Math.floor(choice.value/5);
},{immediate:true});
const sounds=computed(()=>selected.value?.frets.flatMap((f,i)=>f===null?[]:[STANDARD_TUNING[i]+f+(props.capo||0)]).sort((a,b)=>a-b).map(n=>pcToName(n,info.value.preferFlat)).join(' · '));
const steps=["I","ii","iii","IV","V","vi","vii","V7"];
const sequence=computed(()=>degrees.value.trim().split(/[\s,，|]+/).filter(Boolean).map(d=>{
    const x=degreeToChord(key.value,d);
    return x&&chord(x.name)?x:null;
}));
const valid=computed(()=>sequence.value.length>0&&sequence.value.every(Boolean));
function apply(add){
    if(selected.value)emit("choose",name.value,frets(selected.value),add);
}
onMounted(()=>dialog.value.showModal());
</script>
<template>
<dialog ref="dialog" aria-label="和弦助手" @cancel.prevent="emit('close')" @click.self="emit('close')" @keydown.stop>
 <article>
  <header><h2>和弦助手</h2><span>标准调弦 · 变调夹 {{capo||0}} 品</span><button aria-label="关闭" @click="emit('close')">×</button></header>
  <nav><button :aria-pressed="panel==='shape'" @click="panel='shape'">查找指法</button><button :aria-pressed="panel==='sequence'" @click="panel='sequence'">编排进行</button></nav>
  <template v-if="panel==='shape'">
   <div class="line">
    <input v-model="query" aria-label="和弦名称" maxlength="24" placeholder="如 C/E、Am7" autofocus @focus="$event.target.select()"/>
    <select v-model="sort" aria-label="指法排序"><option value="easy">适合弹唱</option><option value="strings">发声弦最多</option><option value="position">低把位优先</option></select>
    <select v-model="maxFret" aria-label="最高品"><option v-for="f in [5,9,12,15]" :key="f" :value="f">最高 {{f}} 品</option></select>
    <label><input type="checkbox" v-model="noBarre"/>免横按</label>
    <label><input type="checkbox" v-model="bass" :disabled="info?.rootPc!==info?.bassPc"/>根音低音</label>
    <label><input type="checkbox" v-model="duplicate"/>允许邻弦同音</label>
   </div>
   <div v-if="used.length" class="used"><button v-for="s in used" :key="s" @click="query=s">{{s}}</button></div>
   <div class="hint" v-if="info">{{info.label}}　{{info.pcs.map(n=>pcToName(n,info.preferFlat)).join(" · ")}}　{{info.bassPc!==info.rootPc?'指定低音 '+info.bassName:''}}<span>{{options.length}} 种指法</span></div>
   <div class="grips" v-if="options.length">
    <button v-for="(svg,i) in diagrams" :key="page*5+i" :aria-pressed="choice===page*5+i" @click="choice=page*5+i">
      <span v-html="svg"></span>
      <small>{{options[page*5+i].barre?'横按':'无横按'}} · {{options[page*5+i].soundingStrings}} 弦</small>
    </button>
   </div>
   <p v-else>{{info?'当前没有合适的指法，请提高最高品或放宽筛选。':'输入和弦名，例如 C、F#m7、G/B、Am/G 或 Cmaj9。'}}</p>
   <div v-if="selected" class="line">
    <button aria-label="上一页指法" :disabled="!page" @click="page--;choice=page*5">‹</button>{{page+1}} / {{Math.ceil(options.length/5)}}
    <button aria-label="下一页指法" :disabled="(page+1)*5>=options.length" @click="page++;choice=page*5">›</button>
    <span>实音　{{sounds}}</span>
   </div>
   <footer><small>左侧为低音弦。选定的指法用于全曲同名和弦。</small>
    <button v-if="used.includes(name)" :disabled="!selected" @click="apply(false)">仅更换指法</button>
    <button class="primary" :disabled="!selected" @click="apply(true)">插入到歌词</button>
   </footer>
  </template>
  <template v-else>
   <div class="line">
    <select aria-label="进行调性" v-model="key"><option v-for="k in ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B']" :key="k" :value="k">{{k}} 大调</option></select>
    <input class="degrees" v-model="degrees" maxlength="160" placeholder="输入罗马级数，用空格隔开" aria-label="和弦级数"/>
    <button @click="degrees=''">清空</button>
   </div>
   <div class="line"><button v-for="d in steps" :key="d" @click="degrees=(degrees+' '+d).trim().slice(0,160)">{{d}}　{{degreeToChord(key,d).name}}</button></div>
   <p>{{!sequence.length?'点击级数生成和弦，切换大调可整体移调。':valid?sequence.map(c=>c.name).join('　→　'):'请检查级数或和弦后缀'}}</p>
   <footer><small>每个和弦一小节，按顺序插入光标处。</small><button class="primary" :disabled="!valid" @click="emit('sequence',sequence.map(c=>c.name))">插入进行</button></footer>
  </template>
 </article>
</dialog>
</template>
<style scoped>
dialog{border:1px solid #ffffff22;max-width:94vw;width:930px;padding:0;background:#242039;color:#f7f4ff;border-radius:22px;max-height:91vh;overflow:auto;margin:auto;box-shadow:0 25px 70px #05021677;font:14px/1.45 system-ui}
dialog::backdrop{background:#08051bb8;backdrop-filter:blur(6px)}article{padding:24px}
header,footer,nav,.line,.hint,.used{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
h2{font-size:22px;font-weight:750;margin:0;color:inherit}
header span,footer small{margin-right:auto;color:#b9b2d2}header button{font-size:20px;padding:0 9px}
nav,.line,.hint,.used,footer{margin-top:17px}
button,input,select{padding:8px 12px;background:#19162b;color:inherit;border:1px solid #ffffff17;border-radius:10px;font:inherit}
button:hover,button[aria-pressed=true]{background:#463970;border-color:#bdaeff}
button:disabled{opacity:.45}button{cursor:pointer}.primary{background:#c2afff;color:#241847;font-weight:bold}.primary:hover{background:#d6caff}
input:not([type]){width:125px}input.degrees{flex:1}input[type=checkbox]{accent-color:#b199ff}
.grips{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-top:12px}
.grips button{min-width:0;padding:7px 4px}.grips :deep(svg){width:100%;display:block}
small,.line span,.hint span{color:#c4bcdd;font-size:13px}.hint{color:#b0f3dd}.hint span{margin-left:auto}
footer{border-top:1px solid #ffffff19;padding-top:16px}.used{max-height:70px;overflow:auto}.used button{padding:3px 10px}
p{margin:28px 0;color:#d2c6ff;font-size:18px}
@media(max-width:700px){.grips{grid-template-columns:repeat(3,1fr)}}
</style>
