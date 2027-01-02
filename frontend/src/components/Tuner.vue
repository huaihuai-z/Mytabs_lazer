<script setup>
import {ref,computed,watch,onMounted,onBeforeUnmount,onDeactivated} from "vue";
import {instruments,fromTrack,presets,frequency,note,closest,cents,detector} from "./tuning.mjs";
const props=defineProps({track:Object});
const emit=defineEmits(["close"]);
const dialog=ref(),score=fromTrack(props.track);
let prefs={};
try{prefs=JSON.parse(localStorage.getItem("mytabs.tuning")||"{}")||{}}catch{}
const instrument=ref(score?.instrument||(Object.hasOwn(instruments,prefs.instrument)?prefs.instrument:"g6"));
const a4=ref(Number.isInteger(prefs.a4)&&prefs.a4>=420&&prefs.a4<=460?prefs.a4:440);
const custom=ref((Array.isArray(prefs.custom)?prefs.custom:[]).filter(x=>x&&typeof x.name==="string"&&Object.hasOwn(instruments,x.instrument)&&Array.isArray(x.notes)&&x.notes.length===instruments[x.instrument].standard.length&&x.notes.every(n=>Number.isInteger(n)&&n>=12&&n<=76)));
const banks=computed(()=>[
    ...(score?.instrument===instrument.value?[{name:"当前分谱",notes:score.notes}]:[]),
    ...presets(instrument.value),
    ...custom.value.filter(x=>x.instrument===instrument.value)
]);
const current=ref(score?"当前分谱":banks.value.some(x=>x.name===prefs.preset)?prefs.preset:banks.value[0].name);
const notes=ref([...banks.value.find(x=>x.name===current.value).notes]);
const locked=ref(-1),focus=ref(0),name=ref(""),saving=ref(false),warning=ref("");
const inputs=ref([]),device=ref(prefs.device||""),channel=ref("auto"),channels=ref(0);
const running=ref(false),waiting=ref(false),error=ref(""),meter=ref(0),hz=ref(0),toneIndex=ref(-1);
const target=computed(()=>notes.value[focus.value]);
const deviation=computed(()=>hz.value?cents(hz.value,target.value,a4.value):0);
const inTune=computed(()=>hz.value&&Math.abs(deviation.value)<=4);
const actual=computed(()=>Math.round(69+12*Math.log2(hz.value/a4.value)));
const status=computed(()=>toneIndex.value>=0?"正在播放参考音":!running.value?"尚未收音":!hz.value?"请单独拨响一根空弦":inTune.value?"音准合适":deviation.value<0?"偏低 · 调高":"偏高 · 调低");
let context,stream,source,split,analysers=[],samples=[],pitch,interval,request=0,last=0,voice,toneTimer,ignoreUntil=0,alive=true;
function persist(){
    try{localStorage.setItem("mytabs.tuning",JSON.stringify({instrument:instrument.value,preset:current.value,a4:a4.value,device:device.value,custom:custom.value}))}
    catch{warning.value="无法保存本地偏好"}
}
function reset(){hz.value=0;last=0}
function loadPreset(value){
    current.value=value;
    notes.value=[...banks.value.find(x=>x.name===value).notes];
    locked.value=-1;focus.value=0;saving.value=false;warning.value="";reset();stopTone();persist();
}
function setInstrument(value){
    instrument.value=value;
    loadPreset(banks.value[0].name);
}
function change(i,n){
    if(n<12||n>76)return;
    notes.value[i]=n;current.value="";focus.value=locked.value=i;stopTone();reset();
}
function storePreset(){
    const label=name.value.trim();
    if(!label||label==="当前分谱"||banks.value.some(b=>b.name===label)){warning.value="请填写不重复的名称";return}
    custom.value.push({name:label,notes:[...notes.value],instrument:instrument.value});
    dialog.value.querySelector("select").focus();current.value=label;saving.value=false;name.value="";warning.value="";persist();
}
watch(a4,()=>{reset();stopTone();persist()});
watch(channel,reset);
function readInput(){
    if(!running.value||performance.now()<ignoreUntil)return;
    let best=0,level=-1;
    for(let i=0;i<analysers.length;i++){
        if(channel.value!=="auto"&&Number(channel.value)!==i)continue;
        const data=samples[i];
        analysers[i].getFloatTimeDomainData(data);
        let sum=0;
        for(let k=0;k<data.length;k+=8)sum+=data[k]*data[k];
        if(sum>level){best=i;level=sum}
    }
    const measured=pitch.detect(samples[best],.001);
    meter.value=Math.max(0,Math.min(1,1+Math.log10(measured.rms||1e-6)/3.5));
    if(!measured.hz){
        if(performance.now()-last>250)reset();
        return;
    }
    last=performance.now();
    const f=measured.hz;
    hz.value=hz.value&&Math.abs(1200*Math.log2(f/hz.value))<45?hz.value*.62+f*.38:f;
    focus.value=locked.value>=0?locked.value:closest(hz.value,notes.value,a4.value,focus.value);
}
async function enumerate(){
    if(!navigator.mediaDevices?.enumerateDevices)return;
    try{
        const list=await navigator.mediaDevices.enumerateDevices();
        if(!alive)return;
        inputs.value=list.filter(d=>d.kind==="audioinput"&&d.deviceId&&d.deviceId!=="default");
        if(device.value&&inputs.value.length&&!inputs.value.some(d=>d.deviceId===device.value)){
            stop();device.value="";error.value="上次的输入设备不可用，请重新选择。";
        }
    }catch{error.value="无法获取设备列表，请检查系统录音权限。"}
}
function stop(){
    request++;clearInterval(interval);
    if(stream)for(const track of stream.getTracks()){track.onended=null;track.stop()}
    stream=null;source?.disconnect();split?.disconnect();source=split=null;
    analysers=[];samples=[];running.value=waiting.value=false;meter.value=channels.value=0;reset();
}
async function audio(){
    if(!context)context=new AudioContext({latencyHint:"interactive"});
    if(context.state!=="running")await context.resume();
    return context;
}
async function start(){
    stop();error.value="";waiting.value=true;
    const ticket=request;
    try{
        if(!navigator.mediaDevices?.getUserMedia)throw Error("录音接口不可用");
        const ctx=await audio();
        if(ticket!==request)return;
        const mic=await navigator.mediaDevices.getUserMedia({video:false,audio:{
            ...(device.value?{deviceId:{exact:device.value}}:{}),
            echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2}
        }});
        if(!alive||ticket!==request){mic.getTracks().forEach(t=>t.stop());return}
        stream=mic;
        const track=mic.getAudioTracks()[0];
        track.onended=()=>{stop();error.value="录音设备已断开，请重新选择。";enumerate()};
        source=ctx.createMediaStreamSource(mic);
        channels.value=Math.max(1,Math.min(32,track.getSettings().channelCount||1));
        channel.value="auto";
        split=ctx.createChannelSplitter(channels.value);
        source.connect(split);
        pitch=detector(ctx.sampleRate);
        for(let i=0;i<channels.value;i++){
            const a=ctx.createAnalyser();a.fftSize=pitch.size;
            split.connect(a,i);analysers.push(a);samples.push(new Float32Array(a.fftSize));
        }
        // The microphone graph ends at the analysers. It is never monitored or recorded.
        running.value=true;waiting.value=false;interval=setInterval(readInput,42);
        persist();await enumerate();
    }catch(e){
        if(ticket!==request)return;
        stop();
        error.value=({NotAllowedError:"麦克风访问被拒绝，请在 Windows 隐私设置中允许桌面应用访问麦克风。",NotFoundError:"没有可用的录音输入，请检查声卡或麦克风。",NotReadableError:"设备可能被独占，请关闭其他录音应用后重试。",OverconstrainedError:"找不到所选设备，请改用系统默认输入。"})[e.name]||"无法启动收音，请检查输入设备和权限。";
        await enumerate();
    }
}
function switchDevice(){if(running.value||waiting.value)start();else{error.value="";persist()}}
function stopTone(){
    clearTimeout(toneTimer);
    if(voice){try{voice.stop()}catch{}voice.disconnect();voice=null}
    toneIndex.value=-1;
}
async function tone(i){
    stopTone();
    try{
        const ctx=await audio();
        if(!alive)return;
        stopTone();reset();toneIndex.value=i;
        const osc=voice=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
        osc.frequency.value=frequency(notes.value[i],a4.value);osc.type="triangle";
        gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.16,now+.025);
        gain.gain.exponentialRampToValueAtTime(.001,now+1.65);
        osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(now+1.7);
        ignoreUntil=performance.now()+1900;
        toneTimer=setTimeout(stopTone,1700);
    }catch{error.value="参考音输出不可用"}
}
function guardKeys(e){
    if(!dialog.value?.open||dialog.value.contains(e.target))return;
    e.stopPropagation();
    if(e.key==="Escape"){e.preventDefault();close()}
}
function close(){
    if(!alive)return;
    alive=false;stop();stopTone();context?.close();navigator.mediaDevices?.removeEventListener("devicechange",enumerate);
    window.removeEventListener("keydown",guardKeys,true);dialog.value?.close();
    emit("close");
}
onMounted(()=>{dialog.value.showModal();window.addEventListener("keydown",guardKeys,true);enumerate();navigator.mediaDevices?.addEventListener("devicechange",enumerate)});
onBeforeUnmount(close);onDeactivated(close);
</script>
<template>
<Teleport to="body">
<dialog ref="dialog" aria-label="调音器" @keydown.stop @cancel.prevent="close" @click.self="close">
<article>
<header><h2>调音器</h2><span>空弦调音　/　末弦 → 第一弦</span><button aria-label="关闭调音器" @click="close">×</button></header>
<div class="top">
<label>乐器<select aria-label="乐器类型" :value="instrument" @change="setInstrument($event.target.value)"><option v-for="(inst,id) in instruments" :key="id" :value="id">{{inst.label}}</option></select></label>
<label>调弦方案<select aria-label="调弦方案" :value="current" @change="loadPreset($event.target.value)"><option v-if="!current" value="" disabled>自定义</option><option v-for="b in banks" :key="b.name">{{b.name}}</option></select></label>
<label>基准音 A4<select v-model="a4" aria-label="基准音"><option v-for="n in 41" :key="n" :value="419+n">{{419+n}} Hz</option></select></label>
<button @click="saving=!saving;warning=''">保存为预设</button>
</div>
<div v-if="saving" class="row"><input v-model="name" aria-label="预设名称" maxlength="24" placeholder="预设名称" @keydown.enter.prevent="storePreset"/><button @click="storePreset">保存</button><span>{{warning}}</span></div>
<div v-if="score?.capo && current==='当前分谱'" class="tip">本谱变调夹在第 {{score.capo}} 品，调空弦前请先取下。</div>
<div class="dial" :class="{good:inTune}">
    <div class="read">
        <div><small>实测音高</small><strong>{{hz?note(actual):'—'}}</strong><small>{{hz?hz.toFixed(2)+' Hz':'等待信号'}}</small></div>
        <div class="feedback"><b>{{hz?(deviation>=.5?'+':'')+Math.round(deviation)+' 音分':'—'}}</b><span>{{status}}</span></div>
        <div><small>目标 · {{notes.length-focus}} 弦</small><strong>{{note(target)}}</strong><small>{{frequency(target,a4).toFixed(2)}} Hz</small></div>
    </div>
    <div class="scale"><i v-if="hz" :style="{left:Math.max(0,Math.min(100,50+deviation))+'%'}"></i></div>
    <div class="ticks"><span>−50</span><span>−25</span><span>0</span><span>+25</span><span>+50</span></div>
</div>
<div class="row"><button :aria-pressed="locked===-1" @click="locked=-1">自动识弦</button><span>点音名锁定单弦，点 ＋ / − 调整目标半音</span></div>
<div class="strings" :style="{gridTemplateColumns:'repeat('+notes.length+',1fr)'}">
 <div v-for="(n,i) in notes" :key="i" :class="{chosen:focus===i&&(locked>=0||hz),tone:toneIndex===i}">
  <button class="string" :aria-label="'锁定第'+(notes.length-i)+'弦'" :aria-pressed="locked===i" @click="focus=locked=i"><small>{{notes.length-i}} 弦</small><b>{{note(n)}}</b></button>
  <div class="adjust"><button :aria-label="'第'+(notes.length-i)+'弦降半音'" :disabled="n<=12" @click="change(i,n-1)">−</button><button :aria-label="'第'+(notes.length-i)+'弦升半音'" :disabled="n>=76" @click="change(i,n+1)">＋</button></div>
  <button class="listen" :aria-label="'播放第'+(notes.length-i)+'弦参考音'" @click="tone(i)">♪ 听音</button>
 </div>
</div>
<div class="inputs">
<label>录音输入<select aria-label="录音输入" v-model="device" @change="switchDevice"><option value="">系统默认输入</option><option v-if="device&&!inputs.some(d=>d.deviceId===device)" :value="device">上次使用的设备</option><option v-for="(d,i) in inputs" :value="d.deviceId" :key="d.deviceId">{{d.label||'音频输入 '+(i+1)}}</option></select></label>
<label>声道<select aria-label="输入声道" v-model="channel" :disabled="channels<2"><option value="auto">{{channels===1?'单声道':'自动 · 最强信号'}}</option><option v-for="i in channels" :key="i" :value="i-1">{{i===1?'输入 1 · 左':i===2?'输入 2 · 右':'输入 '+i}}</option></select></label>
<button class="start" :class="{live:running}" @click="running||waiting?stop():start()">{{running?'停止收音':waiting?'取消连接':'开始收音'}}</button>
</div>
<div class="level"><div :style="{transform:'scaleX('+meter+')'}"></div></div>
<p role="alert" v-if="error">{{error}}</p>
<small>请选择声卡的录音输入或内置麦克风。授权后可查看设备全名。仅在本机分析，不录制、不上传。</small>
</article>
</dialog>
</Teleport>
</template>
<style scoped>
dialog{background:linear-gradient(145deg,#312c50,#1b192f 65%);color:#f7f5ff;padding:0;margin:auto;border:1px solid #ffffff24;border-radius:23px;width:min(830px,95vw);max-height:94vh;overflow:auto;box-shadow:0 28px 90px #06041288;font:14px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
dialog::backdrop{background:#09071ecc;backdrop-filter:blur(7px)}
article{padding:22px 26px}header,.row,.ticks,.adjust,.read{display:flex;align-items:center;gap:10px}
h2{font-size:23px;font-weight:750;margin:0;color:inherit}header span{margin-right:auto}
small,label,.row span,header span,.ticks,.tip{color:#bdb8d4;font-size:12px}
button,input,select{background:#17152b;color:#faf8ff;border:1px solid #ffffff1a;border-radius:10px;padding:8px 12px;min-width:0;font:inherit}
button{cursor:pointer;transition:background .15s}button:hover{background:#4b4175}button:disabled,select:disabled{opacity:.55}button:focus-visible,select:focus-visible{outline:2px solid #b6a3ff}header button{padding:0 10px;font-size:22px}
.top,.inputs,.strings{display:grid;align-items:end;gap:10px;margin:15px 0}
.top{grid-template-columns:1fr 1.35fr .87fr auto}.inputs{grid-template-columns:2fr 1fr auto;margin-bottom:9px}
label{display:grid;min-width:0;gap:5px}select{width:100%;font-size:14px;text-overflow:ellipsis}
.dial{background:radial-gradient(ellipse at 50% 125%,#403660,#151327 72%);padding:15px 30px 10px;margin:13px 0 15px;border-radius:17px;--tone:#c2b1ff}.dial.good{--tone:#77e6bd;background:radial-gradient(ellipse at 50% 125%,#1c544f,#151327 72%)}
.read,.ticks{justify-content:space-between}.read div{display:grid;justify-items:center;min-width:110px}.read strong{font-size:32px;font-weight:750}.feedback{color:var(--tone);font-weight:600}.feedback b{font-size:25px}
.scale{position:relative;margin:18px 0 6px;height:19px;background:linear-gradient(90deg,transparent 46%,#68dcad3d 46% 54%,transparent 54%),repeating-linear-gradient(90deg,#ffffff4d 0 1px,transparent 1px 2%);border-right:1px solid #ffffff4d}
.scale:after,.scale i{position:absolute;left:50%;height:100%;width:2px;background:#80eaca;content:""}.scale i{width:4px;top:-6px;height:30px;transform:translateX(-50%);transition:left 65ms linear;background:var(--tone);box-shadow:0 0 10px var(--tone);border-radius:5px;z-index:1}
.strings{gap:7px;margin-top:10px}.strings>div{border:1px solid #ffffff17;background:#ffffff08;border-radius:13px;padding:4px;min-width:0}.strings .chosen,.strings .tone,button[aria-pressed=true]{border-color:#ac9afa;background:#514582}
.strings button{width:100%;background:none;border:0;padding:4px}.strings button:hover{background:#ffffff16}.string b{display:block;font-size:20px}.adjust{gap:2px;border-block:1px solid #ffffff1a}.adjust button{font-size:16px}.listen{color:#cfc3ff;font-size:12px}
.start{background:#c5b5ff;color:#211939;font-weight:750;min-width:110px}.start.live{background:#90e7ca}.level{height:4px;background:#ffffff10;margin-bottom:9px;border-radius:5px;overflow:hidden}.level div{height:100%;background:#83e7bf;transform-origin:left;transition:transform .08s}
p{color:#ffb8bf;margin:7px 0}
@media(max-height:760px){article{padding:13px 20px}.dial{padding:9px 25px}.top,.inputs,.strings,.dial{margin:9px 0}.scale{margin-top:11px}.read strong{font-size:26px}}
@media(max-width:660px){.top,.inputs{grid-template-columns:1fr 1fr}.strings{grid-template-columns:repeat(4,1fr)!important}.read div{min-width:0}.dial{padding:12px}.row{flex-wrap:wrap}}
</style>
