<script setup>
import {computed,ref,reactive,onMounted,watch,nextTick} from "vue";
import {useRoute,useRouter,onBeforeRouteLeave} from "vue-router";
import {baseURL} from "../app.js";
import {status} from "./pulse.ts";
import ChordAssistant from "../components/ChordAssistant.vue";
import PulseHeader from "./PulseHeader.vue";
import {parse,transpose,exportSong,readSong,chord} from "./song.mjs";

const route=useRoute(),router=useRouter(),id=String(route.params.id||"");
const assistant=ref(""),copyLabel=ref("复制弹唱谱");
async function copySheet(){
    const text=["{title: "+song.title+"}","{artist: "+song.artist+"}","{capo: "+song.capo+"}","{tempo: "+song.bpm+"}","{time: "+song.meter+"/4}","",
        song.text.replace(/\[([^|\]]+)\|[^\]]+\]/g,"[$1]").replace(/^【(.+)】$/gm,"{comment: $1}")].join("\n");
    try{
        await navigator.clipboard.writeText(text);
        copyLabel.value="已复制";
        setTimeout(()=>copyLabel.value="复制弹唱谱",1800);
    }catch{
        message.value="无法写入剪贴板，请选中歌词后按 Ctrl+C。";
    }
}
const song=reactive({shapes:{},title:"",artist:"",bpm:90,meter:4,pulse:false,capo:0,text:""});
const draftKey="mytabs.song.1."+status.userKey+"."+(id||"new");
const editor=ref(null),busy=ref(false),ready=ref(false),message=ref(""),draft=ref(""),key=ref("C");
const sheet=computed(()=>parse(song.text,song.shapes));
const palettes={
    C:"C Dm Em F G Am G7 Cmaj7 Fmaj7",G:"G Am Bm C D Em D7 Cadd9 Dsus4",
    D:"D Em F#m G A Bm A7 Dmaj7 Asus4",A:"A Bm C#m D E F#m E7 Dmaj7 Esus4",
    E:"E F#m G#m A B C#m B7 Amaj7 Bsus4",F:"F Gm Am Bb C Dm C7 Fmaj7 Csus4"
};
const symbols=computed(()=>palettes[key.value].split(" "));
const used=computed(()=>[...new Set(sheet.value.bars.filter(b=>b.shape).map(b=>b.name))]);
let modified=0,publicTab=false,leaving=false;
async function request(url,params={}){
    const res=await fetch(baseURL+"/api/"+url,{credentials:"include",cache:"no-store",...params});
    if(!res.ok)throw Error(res.status===409?"谱面已被修改。草稿仍在，请重新打开后核对。":(await res.json().catch(()=>null))?.msg||"操作失败，请重试");
    return res;
}
onMounted(async()=>{
    try{
        if(id){
            const at=await import("@coderline/alphatab");
            modified=Date.now();
            const meta=(await (await request("tab/"+id)).json()).tab;
            const bytes=new Uint8Array(await (await request("tab/"+id+"/file")).arrayBuffer());
            Object.assign(song,readSong(at.importer.ScoreLoader.loadScoreFromBytes(bytes,new at.Settings())),{title:meta.title,artist:meta.artist});
            publicTab=!!meta.public;
        }
        try{
            const saved=JSON.parse(localStorage.getItem(draftKey)||"null");
            if(saved && (!id||confirm("发现未提交的弹唱草稿，恢复草稿继续编辑吗？"))){
                Object.assign(song,saved);draft.value="已恢复草稿";
            }
        }catch{draft.value="草稿不可用"}
        await nextTick();ready.value=true;
    }catch(e){message.value=e.message}
});
watch(song,()=>{
    if(!ready.value||leaving)return;
    message.value="";
    try{localStorage.setItem(draftKey,JSON.stringify(song));draft.value="草稿已暂存"}
    catch{draft.value="草稿暂存失败"}
},{flush:"sync"});
onBeforeRouteLeave(()=>leaving||(!busy.value&&(draft.value!=="草稿暂存失败"||confirm("草稿未暂存，仍要离开吗？"))));
function insert(value,section=false){
    undo.value=[];redo.value=[];
    const el=editor.value;
    let at=el.selectionStart;
    if(section){
        at=song.text.lastIndexOf("\n",at-1)+1;
        value="【"+value+"】\n";
    }else{
        const start=song.text.lastIndexOf("[",at-1),end=song.text.indexOf("]",at);
        if(start>=0&&start<at&&end>=at&&!/[\[\]\n]/.test(song.text.slice(start+1,end))){
            const suffix=song.text.slice(start+1,end).split("|").slice(1);
            el.setRangeText("["+[value,...suffix].join("|")+"]",start,end+1,"end");song.text=el.value;el.focus();return;
        }
        value="["+value+"]";
    }
    el.setRangeText(value,at,at,"end");song.text=el.value;el.focus();
}
function choose(name,frets,add){
    song.shapes[name]=frets;
    assistant.value="";
    if(add)nextTick(()=>addChord(name));
}
function sequence(names){
    assistant.value="";
    nextTick(()=>addChord(names.join("][")));
}
async function openTab(tabId){
    status.focusTab=String(tabId);status.refresh++;leaving=true;
    await router.replace("/tab/"+tabId);
}
async function save(){
    if(!ready.value||busy.value)return;
    if(song.text.replace(/\[[^\[\]\n]+\]/g,"").match(/[\[\]]/)){message.value="请检查和弦标记中的方括号";return}
    if(!song.title.trim()){message.value="请先填写曲名";return}
    busy.value=true;message.value="";
    try{
        const bytes=exportSong(await import("@coderline/alphatab"),song);
        const title=song.title.trim(),artist=song.artist.trim();
        let tabId=id;
        if(id){
            const file=await request("tab/"+id+"/save?ext=gp&modified="+modified,{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:bytes});
            modified=(await file.json()).modified;
            await request("tab/"+id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title,artist,public:publicTab})});
        }else{
            const form=new FormData();
            form.append("title",title);form.append("artist",artist);
            form.append("file",new Blob([bytes]),"song.gp");
            tabId=(await (await request("new-tab",{method:"POST",body:form})).json()).id;
        }
        try{localStorage.removeItem(draftKey)}catch{}
        await openTab(tabId);
    }catch(e){message.value=e.message}
    finally{busy.value=false}
}
async function blank(type){
    if(busy.value)return;
    busy.value=true;
    try{await openTab((await (await request("new-tab/template/"+type,{method:"POST"})).json()).id)}
    catch(e){message.value=e.message}
    finally{busy.value=false}
}
import {onBeforeUnmount} from "vue";
import {slots,patterns,noteInfo} from "./phrases.mjs";
const canvas=ref(),paper=ref(),index=ref(0),slot=ref(0),source=ref(false);
const bars=computed(()=>sheet.value.bars),bar=computed(()=>bars.value[index.value]);
const grid=computed(()=>{try{return bar.value?slots(bar.value,song.meter,song.pulse):[]}catch{return []}});
const playing=ref(false),loaded=ref(false),loop=ref(false),metro=ref(false),position=ref(0),problem=ref("");
const tech=ref("h"),string=ref(2),start=ref(1),end=ref(3);
const undo=ref([]),redo=ref([]);
let api,at,timer,disposed=false,wantPlay=false,loading=false,revision=0,building=0,resume=0;
const ticks=()=>song.meter*960;
function replaceText(from,to,text){
    const result=song.text.slice(0,from)+text+song.text.slice(to);
    if(result.length>40000){message.value="谱面达到 40000 字符上限";return}
    undo.value.push([song.text,index.value]);if(undo.value.length>60)undo.value.shift();
    redo.value=[];song.text=result;
    index.value=Math.min(index.value,Math.max(0,bars.value.length-1));
}
function history(from,to){
    if(!from.length)return;
    to.push([song.text,index.value]);
    [song.text,index.value]=from.pop();
}
function addChord(name){
    if(source.value){insert(name);return}
    const b=bar.value,at=b?b.at+b.tag.length+b.words.length:song.text.length;
    replaceText(at,at,"["+name+"]");
    index.value=Math.min(bars.value.length-1,(b?index.value+1:0)+name.split("][").length-1);slot.value=0;
}
function changeTag(name,phrase){
    const b=bar.value;if(!b)return;
    replaceText(b.at,b.at+b.tag.length,"["+name+(phrase?"|"+phrase:"")+"]");
}
function phrase(value){changeTag(bar.value.name,value)}
function removeBar(){
    const b=bar.value;if(!b)return;
    replaceText(b.at,b.at+b.tag.length+b.words.length,"");
    slot.value=0;
}
function words(value){
    const b=bar.value;if(!b)return;
    const pos=b.at+b.tag.length;
    replaceText(pos,pos+b.words.length,value.replace(/[\[\]\n]/g,""));
}
function selectSlot(i){
    slot.value=i;
    const n=noteInfo(grid.value[i]);
    if(n){tech.value=n.tech;start.value=n.start;string.value=n.string;if(n.tech!=="pick")end.value=n.end}
}
function setSlot(token){
    const row=grid.value.slice();
    row[slot.value]=token;
    phrase(row.join(","));
    if(token!=="-"&&slot.value<row.length-1)slot.value++;
}
function applyNote(){
    const a=start.value,b=end.value,t=tech.value;
    if(!Number.isInteger(a)||a<0||a>24||t!=="pick"&&(!Number.isInteger(b)||b<0||b>24||a===b||t==="h"&&a>b||t==="p"&&a<b)){
        message.value="请输入 0–24 品，击弦向上、勾弦向下、滑音需改变品位";return;
    }
    setSlot(string.value+":"+a+(t==="pick"?"":t+b));
}
function selectTech(t){
    tech.value=t;
    if((t==="p"&&start.value<end.value)||(t==="h"&&start.value>end.value))[start.value,end.value]=[end.value,start.value];
}
function range(){
    if(!loaded.value)return;
    const base=index.value*ticks();
    api.playbackRange=loop.value?{startTick:base,endTick:base+ticks()-1}:null;
    api.isLooping=loop.value;
}
function seek(i,offset=0){
    index.value=i;slot.value=Math.max(0,Math.min(song.meter*2-1,Math.floor(offset/480)));
    resume=i*ticks()+offset;position.value=resume;
    if(loaded.value){range();api.tickPosition=resume}
}
function play(){
    if(!loaded.value)return;
    wantPlay=!playing.value;
    if(wantPlay){if(loop.value)seek(index.value);api.play()}else api.pause();
}
function fromBar(){
    seek(index.value);wantPlay=true;if(!playing.value)api.play();
}
function stop(){
    wantPlay=false;resume=0;position.value=0;
    if(api&&loaded.value){loop.value=false;api.stop();seek(0)}
}
function keys(e){
    if(assistant.value||e.target.closest("textarea,input,select,[contenteditable]"))return;
    if(e.code==="Space"){e.preventDefault();if(!e.repeat)play()}
    if(e.key==="Delete"&&bar.value?.shape){e.preventDefault();setSlot("-")}
    if(e.ctrlKey&&e.key==="z"){e.preventDefault();history(undo.value,redo.value)}
}
function build(){
    if(!api||loading||disposed)return;
    building=revision;
    if(!bars.value.length){problem.value="";wantPlay=false;resume=0;position.value=0;return}
    try{
        const gp=exportSong(at,song);
        loading=true;
        if(api.load(gp,[0])===false)throw Error("草稿暂时无法播放");
    }catch(e){loading=false;problem.value=e.message;wantPlay=false}
}
function refresh(){
    revision++;clearTimeout(timer);
    if(loaded.value){
        resume=api.tickPosition||0;
        loaded.value=false;
        api.pause();
    }
    index.value=Math.max(0,Math.min(index.value,bars.value.length-1));
    slot.value=Math.min(slot.value,song.meter*2-1);
    problem.value="";
    if(loop.value)resume=index.value*ticks();
    timer=setTimeout(build,120);
}
watch(()=>[song.text,song.bpm,song.capo,song.meter,song.pulse,JSON.stringify(song.shapes)],refresh);
onMounted(async()=>{
    window.addEventListener("keydown",keys);
    try{
        at=await import("@coderline/alphatab");if(disposed)return;
        api=new at.AlphaTabApi(canvas.value,{
            core:{fontDirectory:"/font/",engine:"svg",enableLazyLoading:false},
            display:{layoutMode:at.LayoutMode.Page,staveProfile:at.StaveProfile.Tab,scale:1.03,padding:[24,24,24,32]},
            notation:{rhythmMode:at.TabRhythmMode.Automatic,elements:{scoreTitle:false,scoreArtist:false}},
            player:{enablePlayer:true,enableCursor:true,enableAnimatedBeatCursor:true,enableUserInteraction:true,
                playerMode:at.PlayerMode.EnabledSynthesizer,soundFont:"/soundfont/sonivox.sf2",
                scrollElement:paper.value,scrollMode:at.ScrollMode.Continuous,scrollOffsetY:-45}
        });
        api.playerReady.on(()=>{
            if(disposed||!loading)return;
            loading=false;
            if(building!==revision){build();return}
            loaded.value=true;problem.value="";
            range();api.metronomeVolume=metro.value?0.65:0;
            api.tickPosition=Math.min(resume,Math.max(0,(bars.value.length-1)*ticks()+ticks()-1));
            if(wantPlay)api.play();
        });
        api.playerPositionChanged.on(e=>{if(loaded.value)position.value=Math.max(0,e.currentTick)});
        api.playerStateChanged.on(e=>{playing.value=e.state===at.synth.PlayerState.Playing});
        api.playerFinished.on(()=>{if(!loop.value)wantPlay=false});
        api.beatMouseDown.on(b=>{if(loaded.value)seek(b.voice.bar.index,b.playbackStart)});
        api.error.on(e=>{problem.value=e.message||"无法加载试听";loading=false;wantPlay=false});
        refresh();
    }catch(e){problem.value=e.message}
});
watch(loop,()=>{range();if(loop.value)seek(index.value)});
watch(metro,v=>{if(api)api.metronomeVolume=v?0.65:0});
onBeforeUnmount(()=>{disposed=true;clearTimeout(timer);window.removeEventListener("keydown",keys);api?.destroy()});
</script>

<template>
<div class="studio osu-ui" @keydown.ctrl.s.prevent="save">
    <PulseHeader class="scale-header" :back="!!id" @back="router.push(id?'/tab/'+id:'/')"/>
    <div class="body">
    <main>
        <header><div><small>MYTABS　 /　创作谱面</small><h1>弹唱工作台</h1></div>
            <span class="draft">{{draft}}</span>
            <button class="save" :disabled="busy||!ready" @click="save">{{busy?'正在保存…':id?'保存修改并打开':'存入曲库并打开'}}</button>
        </header>
        <p v-if="message" role="alert">{{message}}</p>
        <fieldset :disabled="busy||!ready">
            <div class="meta">
                <label>曲名<input v-model="song.title" placeholder="未命名作品" maxlength="120"/></label>
                <label>词曲作者<input v-model="song.artist" placeholder="你的名字" maxlength="100"/></label>
                <label>速度 · BPM<input v-model.number="song.bpm" type="number" min="40" max="240"/></label>
                <label>拍号<select v-model="song.meter"><option :value="4">4/4</option><option :value="3">3/4</option></select></label>
                <label>变调夹<select v-model="song.capo"><option v-for="n in 13" :value="n-1" :key="n">{{n===1?'不用':(n-1)+' 品'}}</option></select></label>
            </div>
            <div class="transport line">
    <button class="listen" :disabled="!loaded" @click="play">{{playing?'Ⅱ 暂停':'▶ 试听草稿'}}</button>
    <button @click="fromBar" :disabled="!loaded">从本节听</button>
    <button @click="stop" :disabled="!loaded">回到开头</button>
    <button :aria-pressed="loop" @click="loop=!loop">循环本节</button>
    <button :aria-pressed="metro" @click="metro=!metro">节拍器</button>
    <small v-if="bars.length">{{loaded?Math.min(bars.length,1+Math.floor(position/ticks()))+' / '+bars.length+' 小节　·　第 '+(Math.floor(position/960)%song.meter+1)+' 拍':problem?'等待修改':'正在制谱…'}}</small>
    <span class="filler"></span>
    <button :disabled="!undo.length" @click="history(undo,redo)">撤销</button>
    <button :disabled="!redo.length" @click="history(redo,undo)">重做</button>
    <button :aria-pressed="source" @click="source=!source">{{source?'返回乐句':'歌词与段落'}}</button>
</div>
<div class="workbench">
    <section class="overview">
        <div class="line palette">
            <select v-model="key" aria-label="常用和弦调式"><option v-for="(_,k) in palettes" :key="k" :value="k">{{k}} 调</option></select>
            <button v-for="s in symbols" :key="s" @mousedown.prevent @click="addChord(s)">{{s}}</button>
            <button class="helper" @click="assistant=bar?.name||key">和弦助手</button>
        </div>
        <div class="strip" v-if="bars.length">
            <button v-for="(b,i) in bars" :key="i" :aria-pressed="i===index" :class="{now:playing&&Math.floor(position/ticks())===i}" @click="seek(i)">{{b.section}} {{i+1}}　{{b.name||'休止'}}</button>
        </div>
        <div ref="paper" class="page">
            <div class="empty" v-if="problem||!bars.length"><b>{{problem||'从第一个和弦开始'}}</b><span v-if="!problem">点击上方和弦添加小节，或打开「歌词与段落」批量录入。</span></div>
            <div ref="canvas" class="notation" :class="{hiddenScore:problem||!bars.length}"></div>
        </div>
        <small>点击谱上的音符定位编辑　·　空格播放 / 暂停　·　Delete 清空选中格</small>
    </section>
    <section class="inspector">
      <template v-if="!source">
        <div class="line"><h2>{{bar?'第 '+(index+1)+' 小节':'乐句编辑'}}</h2><span class="filler"></span>
            <button v-if="bar" @click="removeBar">删除小节</button></div>
        <template v-if="bar">
            <div class="line">
                <input class="symbol" aria-label="当前和弦" :key="index+'-'+bar.name" :value="bar.name" placeholder="和弦" @change="e=>{if(chord(e.target.value.trim()))changeTag(e.target.value.trim(),bar.phrase);else{e.target.value=bar.name;message='请输入有效和弦'}}"/>
                <input class="filler" :key="index" aria-label="本节歌词" :value="bar.words" placeholder="本节歌词" @change="words($event.target.value)"/>
            </div>
            <template v-if="bar.shape">
                <div class="line presets">
                    <button v-for="(title,k) in patterns" :key="k" :aria-pressed="bar.phrase===k" @click="phrase(k)">{{title}}</button>
                    <button @click="phrase('')">恢复默认</button>
                </div>
                <small>节奏格 · 每格半拍，选中后替换</small>
                <div class="steps" :style="{gridTemplateColumns:'repeat('+song.meter+',1fr)'}">
                    <button v-for="(v,i) in grid" :key="i" :aria-pressed="slot===i" @click="selectSlot(i)"><small>{{Math.floor(i/2)+1}}{{i%2?' &':''}}</small>{{({'D':'↓','U':'↑','-':'休','_':'延','=':'齐奏'})[v]||v.replace(':','弦')}}</button>
                </div>
                <div class="line mini"><button v-for="(name,t) in {pick:'单音',h:'击弦',p:'勾弦',s:'滑音'}" :key="t" :aria-pressed="tech===t" @click="selectTech(t)">{{name}}</button></div>
                <div class="line mini">
                    <select aria-label="弦号" v-model="string"><option v-for="i in 6" :key="i" :value="i">{{i}} 弦</option></select>
                    <input type="number" v-model.number="start" min="0" max="24" aria-label="起始品"/>
                    <template v-if="tech!=='pick'">→<input type="number" v-model.number="end" min="0" max="24" aria-label="目标品"/></template>
                    <button class="helper" @click="applyNote">写入</button>
                </div>
                <div class="line mini"><button @click="setSlot('D')">↓ 下扫</button><button @click="setSlot('U')">↑ 上扫</button><button @click="setSlot('_')">延长</button><button @click="setSlot('-')">删除音符</button></div>
                <small>品位相对变调夹。击勾弦和滑音占两枚十六分音符。预设会替换整小节。</small>
            </template>
        </template>
        <div v-else class="empty"><b>添加和弦后编辑</b><span>可分解和弦、编排扫弦，或逐格写入击弦、勾弦与滑音。</span></div>
      </template>
      <div v-show="source" class="lyrics">
        <div class="line"><h2>歌词与和弦</h2><span class="filler"></span><button @click="copySheet">{{copyLabel}}</button></div>
        <div class="line sections"><button v-for="s in ['前奏','主歌','预副歌','副歌','间奏','桥段','尾奏']" :key="s" @mousedown.prevent @click="insert(s,true)">＋{{s}}</button></div>
        <textarea ref="editor" v-model="song.text" aria-label="歌词与和弦" maxlength="40000" spellcheck="false" placeholder="【主歌】&#10;[C]第一句歌词[Am]下一句歌词" @input="undo=[];redo=[]"></textarea>
        <small>每个和弦一小节。竖线后为乐句，转调时自定义指法保留原品位。</small>
        <div class="line"><button @click="replaceText(0,song.text.length,transpose(song.text,-1))">♭ 降半音</button><button @click="replaceText(0,song.text.length,transpose(song.text,1))">♯ 升半音</button></div>
        <div class="line"><span>默认伴奏</span><button :aria-pressed="!song.pulse" @click="song.pulse=false">每小节一次</button><button :aria-pressed="song.pulse" @click="song.pulse=true">每拍一次</button></div>
        <div class="shapes"><button v-for="s in used" :key="s" @click="assistant=s">{{s}} · 指法</button></div>
      </div>
    </section>
</div>
<div v-if="!id" class="line other"><small>其他创作方式</small><button @click="blank('guitar')">空白吉他谱</button><button @click="blank('bass')">空白贝斯谱</button><button @click="blank('ukulele')">空白尤克里里谱</button></div>
        </fieldset>
        <ChordAssistant v-if="assistant" :initial="assistant" :shapes="song.shapes" :used="used" :tonic="key" :capo="song.capo" @choose="choose" @sequence="sequence" @close="assistant=''"/>
    </main>
    </div>
</div>
</template>

<style scoped>
.studio{position:fixed;inset:0;display:flex;flex-direction:column;color:#f7f5ff;background:radial-gradient(ellipse at 16% 0%,#413664,transparent 55%),#161429;font:15px/1.5 system-ui,sans-serif}
.body{overflow:auto;flex:1}main{margin:auto;width:min(1360px,94%);padding:26px 0 50px}
main>header,.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}main>header{margin-bottom:20px}
h1,h2,h3,p{margin:0;color:inherit}h1{font-size:29px;font-weight:750}h2{font-size:18px;font-weight:700}
small,.draft,label{color:#b9b4d3;font-size:13px}.draft{margin-left:auto}header small{color:#c6bcff;font-weight:650;letter-spacing:1px}
button,input,select,textarea{color:inherit;font:inherit;border:1px solid #ffffff15;background:#19172e;border-radius:10px;padding:8px 12px;min-width:0}
button{background:#ffffff0c;cursor:pointer;transition:background .16s}button:hover{background:#ffffff20}button:disabled{opacity:.5}
:is(button,input,select,textarea):focus-visible{outline:2px solid #b7a3ff;outline-offset:2px}
.save{background:#ac98ff;color:#201742;border-radius:24px;padding:12px 24px;font-weight:750}.save:hover{background:#c2b5ff}
fieldset{margin:0;padding:0;border:0;min-width:0}.meta,.columns{display:grid;gap:16px}
.meta{grid-template-columns:2fr 1.4fr .75fr .65fr .75fr;margin-bottom:18px}label{display:grid;gap:6px;min-width:0}
input,select{color:white;font-size:15px;width:100%;background:#28243f}
.columns{grid-template-columns:1.04fr 1fr}
section{border:1px solid #ffffff12;background:#292540e8;border-radius:22px;padding:22px;min-width:0;display:flex;flex-direction:column;gap:15px}
.helper{background:#b4f5e015;border-color:#b4f5e040;color:#a7efd9;font-weight:650}.filler{flex:1}.line button,.line select{font-size:13px;padding:6px 10px;width:auto}
.line button[aria-pressed=true]{color:#201742;background:#b9a8ff}.palette{gap:6px}.palette button{background:#463b71;color:#e0d8ff;font-weight:700}.palette button:hover{background:#66549a}
.sections{gap:5px}.sections button{padding:4px 7px;background:transparent;border:none;color:#c4badf}.sections button:hover{background:#ffffff12}
textarea,.paper{flex:1;min-height:270px;max-height:52vh;overflow:auto;resize:vertical;padding:18px;line-height:2;font-size:16px}
 .paper{resize:none}textarea{font-family:Consolas,system-ui,sans-serif}.preview{background:linear-gradient(150deg,#302a52,#232039)}
.paper{padding:0 6px}.verse{display:flex;flex-wrap:wrap;min-height:18px;gap:0 5px;margin-bottom:10px}
.verse span{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;line-height:1.7}.verse b{display:block;color:#bcaaff;font-size:15px;min-height:25px}
h3{font-size:14px;color:#86e3d3;border-left:3px solid;padding-left:10px;margin:15px 0 10px;font-weight:700}
.hint{display:grid;text-align:center;color:#b8afcf;place-content:center;height:100%;min-height:225px;font-size:14px}.hint b{font-size:40px;color:#b39bff}
.shapes{display:flex;flex-wrap:wrap;gap:8px;max-height:112px;overflow:auto}.shapes button{display:grid;text-align:left;color:#d8ceff}.shapes small{font:12px monospace}
.other{margin-top:16px}.bad,[role=alert]{color:#ffb1bb!important}[role=alert]{margin-bottom:12px}
@media(max-width:960px){.columns{grid-template-columns:1fr}.meta{grid-template-columns:repeat(6,1fr)}.meta label{grid-column:span 2}.meta label:nth-child(-n+2){grid-column:span 3}}
.studio main{width:96%;max-width:1820px;padding:12px 0}
main>header,.meta{margin-bottom:10px}header h1{font-size:22px}header small{display:none}
.meta{gap:10px}.meta label{gap:2px}.meta input,.meta select{padding:5px 10px}
.transport{margin:10px 0;gap:6px}.transport .listen{background:#a6ebd8;color:#182b32;font-weight:750;min-width:105px}
.workbench{display:grid;grid-template-columns:minmax(0,1fr) 358px;gap:12px;height:max(440px,calc(100dvh - 280px))}
.workbench section{padding:13px;gap:10px;min-height:0;border-radius:18px}
.inspector{overflow:auto}.inspector>*{flex-shrink:0}.lyrics{display:flex;flex-direction:column;gap:12px}
.lyrics textarea{width:100%;min-height:195px;padding:10px}
.inspector .symbol{width:86px}.presets,.mini{gap:5px}.mini input{width:58px;padding:5px}
.steps{display:grid;gap:5px}.steps button{display:grid;text-align:left;font-size:12px;font-weight:650;padding:6px;overflow-wrap:anywhere}.steps small{font-size:11px;color:inherit;opacity:.8}
.strip{display:flex;gap:6px;overflow:auto;flex-shrink:0;scrollbar-width:thin}.strip button{white-space:nowrap;padding:5px 12px;font-size:13px}
.strip .now{box-shadow:inset 0 -3px #58edc2}
.steps button[aria-pressed=true],.strip button[aria-pressed=true]{background:#c2b1ff;color:#21163d}
.page{position:relative;flex:1;min-height:0;overflow:auto;border-radius:12px;background:#faf9ff;color:#251e40;scrollbar-width:thin}
.notation{width:100%;position:relative;cursor:pointer}.hiddenScore{visibility:hidden;height:0;overflow:hidden}
.notation :deep(.at-cursor-beat){background:#8656fa;width:3px!important;border-radius:3px;pointer-events:none}
.notation :deep(.at-cursor-bar){background:transparent}.notation :deep(.at-highlight * ){fill:#8252dd}
.empty{display:grid;place-content:center;height:100%;text-align:center;gap:10px;padding:16px;font-size:14px}.empty b{font-size:18px}.empty span{opacity:.76}
@media(max-width:940px){.workbench{grid-template-columns:1fr;height:auto}.overview{height:490px}.workbench .inspector{max-height:none}}.workbench .palette select{min-width:74px}.transport{position:sticky;top:0;z-index:4;background:#211d36;padding:6px;border-radius:13px}
</style>
