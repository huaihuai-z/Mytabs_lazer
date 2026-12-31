<script setup>
import {inject,ref,watch,onMounted,onBeforeUnmount,nextTick,computed} from "vue";
import {analyzeAudio} from "./livegp/spectrum.ts";
import {alignment} from "./livegp/alignment.ts";
import {visits} from "./livegp/performance.ts";
import {mapped,validPoints,secondsToTick} from "./align.mjs";
const props=defineProps({visible:Boolean}), p=inject("scorePlayer");
const el=ref(),canvas=ref(),file=ref(),duration=ref(0),name=ref(""),points=ref([]),idx=ref(-1),delay=ref(0);
const volume=ref(.6),mute=ref(false),status=ref(""),windowSize=ref(0),time=ref(0),color=ref("#bbabff");
const pinned=ref(false),spectrum=ref(false);
let spectrumImage;
const seconds=t=>p.positionInfo(t).time/1000;
const scoreNow=computed(()=>seconds(p.transportTick));
const key=String(p.tabID),optionsKey="pulse.align."+key;
let db,peaks,url,revision=0,ctx,disposed=false,drag=-1,failed=false;
const audioNow=computed(()=>mapped(scoreNow.value,points.value)[0]-delay.value/1000);
function save(){
    try{localStorage.setItem(optionsKey,JSON.stringify({name:name.value,delay:delay.value,points:points.value,volume:volume.value,color:color.value,pinned:pinned.value}))}
    catch{status.value="无法保存对齐设置"}
}
function database(){
    return new Promise((resolve,reject)=>{
        const req=indexedDB.open("pulse-practice-audio",1);
        req.onupgradeneeded=()=>req.result.createObjectStore("files");
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
}
function store(action,value){
    return new Promise((resolve,reject)=>{
        const tx=db.transaction("files",action==="get"?"readonly":"readwrite");
        const s=tx.objectStore("files"),r=action==="put"?s.put(value,key):s[action](key);
        tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error);
    });
}
function release(){
    revision++;el.value?.pause();el.value?.removeAttribute("src");el.value?.load();
    if(url)URL.revokeObjectURL(url);
    url=null;peaks=null;spectrumImage=null;duration.value=0;
    ctx?.close().catch(()=>{});ctx=null;
    p.recordingSolo=false;p.applyFocusMix();
}
async function attach(blob,restore=false){
    if(!blob||disposed)return;
    release();const id=revision;
    status.value="正在读取波形…";
    if(!restore){points.value=[];delay.value=0;idx.value=-1;mute.value=false}
    name.value=blob.name;url=URL.createObjectURL(blob);el.value.src=url;
    try{
        const audio=new AudioContext();ctx=audio;
        const buf=await audio.decodeAudioData(await blob.arrayBuffer());
        if(id!==revision)return;
        const channels=Array.from({length:buf.numberOfChannels},(_,i)=>new Float32Array(buf.getChannelData(i)));
        const graph=analyzeAudio(channels,buf.duration);
        peaks=graph.peaks;
        if(graph.columns){
            spectrumImage=document.createElement("canvas");spectrumImage.width=graph.columns;spectrumImage.height=128;
            const g=spectrumImage.getContext("2d"),im=g.createImageData(graph.columns,128);
            for(let i=0;i<graph.pixels.length;i++){
                const intensity=graph.pixels[i]/255;
                im.data[i*4]=Math.round(186*intensity);im.data[i*4+1]=Math.round(147*intensity);im.data[i*4+2]=Math.round(255*intensity);im.data[i*4+3]=255;
            }
            g.putImageData(im,0,0);
        }
        duration.value=buf.duration;status.value="";failed=false;
        sync(true);draw();
        if(!restore){
            save();
            try{await store("put",blob)}catch{status.value="本次可用，本机未能保存音频"}
        }
    }catch{
        if(id===revision){release();name.value="";status.value="音频解码失败，请使用可播放的本地音频"}
    }finally{if(id===revision&&ctx){ctx.close().catch(()=>{});ctx=null}}
}
async function detach(){
    release();name.value="";points.value=[];idx.value=-1;delay.value=0;status.value="";
    try{localStorage.removeItem(optionsKey);await store("delete")}catch{status.value="本机缓存未能删除"}
}
function sync(force=false){
    const audio=el.value;if(!audio||!duration.value)return;
    const t=audioNow.value,rate=mapped(scoreNow.value,points.value)[1]*(p.api?.playbackSpeed||1);
    audio.volume=mute.value||p.masterMuted?0:volume.value;
    if(t<0||t>=duration.value||p.isCountingIn||p.currentAudio!=="synth"){audio.pause();return}
    audio.playbackRate=Math.max(.25,Math.min(4,rate));
    if(force||Math.abs(audio.currentTime-t)>.125)audio.currentTime=t;
    if(!p.playing)audio.pause();
    else if(audio.paused&&!failed)audio.play().catch(e=>{
        if(e.name!=="AbortError"){failed=true;status.value="播放受阻，请暂停后重新播放"}
    });
}
const view=computed(()=>{
    const w=Math.min(duration.value,windowSize.value||duration.value)||1;
    return {width:w,left:Math.max(0,Math.min(duration.value-w,audioNow.value-w*.45))};
});
function draw(){
    if(!canvas.value||(!props.visible&&!pinned.value)||!peaks)return;
    const c=canvas.value,g=c.getContext("2d"),w=c.width,h=c.height;
    const {width,left}=view.value;
    g.clearRect(0,0,w,h);
    const pixel=t=>(t-left)*w/width;
    if(spectrum.value&&spectrumImage)g.drawImage(spectrumImage,left*spectrumImage.width/duration.value,0,width*spectrumImage.width/duration.value,128,0,0,w,h);
    else for(let x=0;x<w;x++){
        const a=(left+width*x/w)*peaks.length/duration.value;
        let v=0;
        for(let i=Math.floor(a);i<a+width*peaks.length/w/duration.value;i++)v=Math.max(v,peaks[i]||0);
        g.fillStyle=x<pixel(audioNow.value)?color.value:"#7274a8";
        g.fillRect(x,h/2-v*60,1,Math.max(1,v*120));
    }
    points.value.forEach((pt,i)=>{
        g.fillStyle=idx.value===i?"#ffc882":"#7cdeee";const x=pixel(pt[1]);
        g.fillRect(x,10,2,h);g.beginPath();g.arc(x,11,8,0,2*Math.PI);g.fill();
    });
    g.fillStyle="#fff";g.fillRect(pixel(audioNow.value),0,3,h);
}
function choose(i){idx.value=i;time.value=Number((points.value[i]?.[1]??0).toFixed(3))}
function edit(list,i){
    if(!validPoints(list)||list.some(pt=>pt[1]>duration.value)){status.value="同步点两侧的时间须依次递增且在音频范围内";return}
    points.value=list;choose(i);status.value="";save();sync(true);draw();
}
function useScorePoints(){
    const bars=p.api?.tickCache?.masterBars;
    if(!bars?.length)return;
    const timeline=bars.map(b=>({masterBar:b.masterBar,start:b.start,end:b.end,tempo:b.tempo||120,tempoChanges:b.tempoChanges||[]}));
    visits(timeline,[]);
    const list=alignment(timeline).points.map(p=>[p.time,p.audio]);
    if(!list.length){status.value="当前谱面未包含录音同步点";return}
    edit(list,-1);
}
function add(){
    const t=scoreNow.value;
    const list=points.value.concat([[t,Math.max(0,mapped(t,points.value)[0])]]).sort((a,b)=>a[0]-b[0]);
    edit(list,list.findIndex(pt=>pt[0]===t));
}
function waveTime(e){
    const r=canvas.value.getBoundingClientRect();
    return view.value.left+view.value.width*Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
}
function down(e){
    const t=waveTime(e),rect=canvas.value.getBoundingClientRect();
    drag=e.clientY-rect.top<18?points.value.findIndex(a=>Math.abs(a[1]-t)*rect.width/view.value.width<11):-1;
    if(drag>=0){choose(drag);canvas.value.setPointerCapture(e.pointerId);draw();return}
    p.seekTick(secondsToTick(mapped(t+delay.value/1000,points.value,true)[0],seconds,p.transportEndTick));
}
function up(e){
    if(drag<0)return;
    const i=drag;drag=-1;edit(points.value.map((pt,j)=>i===j?[pt[0],waveTime(e)]:pt),i);
}
watch([scoreNow,()=>p.playing,()=>p.masterMuted,()=>p.currentAudio,()=>p.isCountingIn,mute,volume,delay],()=>{if(!p.playing)failed=false;sync();draw()});
watch([volume,delay,pinned,color],()=>{if(name.value&&duration.value)save()});
watch([()=>props.visible,windowSize,idx,pinned,color,spectrum],()=>nextTick(draw));
onMounted(async()=>{
    try{
        db=await database();
        if(disposed){db.close();return}
        const item=await store("get");if(!item||name.value||revision||disposed)return;
        const opts=JSON.parse(localStorage.getItem(optionsKey)||"{}");
        if(opts.name===item.name&&validPoints(opts.points)){
            points.value=opts.points;delay.value=Number(opts.delay)||0;volume.value=Math.min(1,Math.max(0,Number(opts.volume)||0));
            if(/^#[\da-f]{6}$/i.test(opts.color))color.value=opts.color;
            pinned.value=!!opts.pinned;
        }
        await attach(item,true);
    }catch{status.value="本机音频缓存不可用，可手动关联"}
});
onBeforeUnmount(()=>{disposed=true;release();db?.close()});
</script>
<template>
<div class="audio-panel" v-show="visible||(pinned&&name)" :class="{mini:!visible}">
    <input ref="file" hidden type="file" accept="audio/*" @change="attach($event.target.files[0]);$event.target.value=''">
    <button @click="file.click()">关联本地音频</button>
    <span v-if="!name">仅存本机，跟随合成器播放。正延迟让音频晚进入。</span>
    <audio ref="el" preload="auto"></audio>
    <template v-if="name">
        <span>{{name}}</span><button @click="detach">解除关联</button>
        <button :aria-pressed="mute" @click="mute=!mute">音频静音</button>
        <button :aria-pressed="p.recordingSolo" @click="p.recordingSolo=!p.recordingSolo;p.applyFocusMix()">仅音频</button>
        <input aria-label="音频音量" v-model.number="volume" type="range" min="0" max="1" step=".01">
        <select aria-label="波形范围" v-model.number="windowSize"><option :value="0">全曲</option><option v-for="s in [.5,2,10,30]" :key="s" :value="s">{{s}} 秒</option></select>
        <select aria-label="波形色彩" v-model="color"><option value="#bbabff">紫韵</option><option value="#69dccf">青碧</option><option value="#ffc480">琥珀</option><option value="#ff98b7">玫瑰</option></select>
        <button :aria-pressed="spectrum" @click="spectrum=!spectrum">{{spectrum?"频谱":"波形"}}</button><button @click="useScorePoints">读取谱内同步点</button>
        <button :aria-pressed="pinned" @click="pinned=!pinned">常显波形</button>
        <canvas ref="canvas" width="1600" height="138" title="点击定位，拖动顶部标记调整录音时间" @pointerdown="down" @pointerup="up" @pointercancel="drag=-1"></canvas>
        <button :disabled="!duration" @click="add">当前位置加点</button>
        <select aria-label="选择同步点" :value="idx" @change="choose(+$event.target.value)"><option disabled value="-1">同步点</option><option v-for="(pt,i) in points" :value="i" :key="i">{{pt[0].toFixed(2)}} → {{pt[1].toFixed(2)}} s</option></select>
        <template v-if="idx>=0">
            <label>音频秒数 <input v-model.number="time" type="number" step=".001" @change="edit(points.map((pt,j)=>j===idx?[pt[0],time]:pt),idx)"></label>
            <button @click="edit(points.filter((_,i)=>i!==idx),-1)">删点</button>
        </template>
        <button @click="delay-=10">−10</button><label>延迟 <input v-model.number="delay" type="number" step="10"> ms</label>
        <button @click="delay+=10">+10</button><button @click="delay=0;edit([],-1)">恢复对齐</button>
    </template>
    <span role="status">{{p.currentAudio!=='synth'?'请先将音源切换为合成器':status}}</span>
    <small v-if="duration">点击波形定位 · 拖动圆点调整音频时间 · 正延迟让音频晚进入</small>
</div>
</template>
<style scoped>
.audio-panel{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
.mini>:not(canvas){display:none}.mini canvas{height:36px}small{color:var(--sk-muted)}
canvas{width:100%;height:86px;cursor:crosshair;touch-action:none;background:var(--sk-bg);border-radius:12px}
button,select,input{max-width:168px;font:inherit;color:inherit;background:var(--sk-bg);border:1px solid var(--sk-border);border-radius:9px;padding:5px 8px}
input[type=number]{width:84px}button:hover,button[aria-pressed=true]{color:var(--sk-accent);border-color:currentColor}
span{color:var(--sk-muted);max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
