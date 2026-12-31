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
        song.text.replace(/^【(.+)】$/gm,"{comment: $1}")].join("\n");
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
    const el=editor.value;
    let at=el.selectionStart;
    if(section){
        at=song.text.lastIndexOf("\n",at-1)+1;
        value="【"+value+"】\n";
    }else{
        const start=song.text.lastIndexOf("[",at-1),end=song.text.indexOf("]",at);
        if(start>=0&&start<at&&end>=at&&!/[\[\]\n]/.test(song.text.slice(start+1,end))){
            el.setRangeText("["+value+"]",start,end+1,"end");song.text=el.value;el.focus();return;
        }
        value="["+value+"]";
    }
    el.setRangeText(value,at,at,"end");song.text=el.value;el.focus();
}
function choose(name,frets,add){
    song.shapes[name]=frets;
    assistant.value="";
    if(add)nextTick(()=>insert(name));
}
function sequence(names){
    assistant.value="";
    nextTick(()=>insert(names.join("][")));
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
</script>

<template>
<div class="studio osu-ui" @keydown.ctrl.s.prevent="save">
    <PulseHeader back @back="router.push(id?'/tab/'+id:'/')"/>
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
            <div class="columns">
                <section class="write">
                    <div class="line"><h2>歌词与和弦</h2>
                        <button class="helper" @mousedown.prevent @click="assistant=used[0]||key">和弦助手</button><span class="filler"></span>
                        <button title="所有和弦降半音" @click="song.text=transpose(song.text,-1)">♭ 降半音</button>
                        <button title="所有和弦升半音" @click="song.text=transpose(song.text,1)">♯ 升半音</button>
                    </div>
                    <div class="line palette">
                        <select v-model="key" aria-label="常用和弦调式"><option v-for="(_,k) in palettes" :key="k" :value="k">{{k}} 调</option></select>
                        <button v-for="s in symbols" :key="s" @mousedown.prevent @click="insert(s)">{{s}}</button>
                    </div>
                    <div class="line sections"><button v-for="s in ['前奏','主歌','预副歌','副歌','间奏','桥段','尾奏']" :key="s" @mousedown.prevent @click="insert(s,true)">＋{{s}}</button></div>
                    <textarea ref="editor" v-model="song.text" aria-label="歌词与和弦" maxlength="40000" spellcheck="false" placeholder="先写下歌词，把光标放在换和弦的位置，再点上方和弦。&#10;&#10;也可以直接输入&#10;【主歌】&#10;[C]第一句歌词[Am]下一句歌词"></textarea>
                    <div class="line"><span>伴奏</span><button :aria-pressed="!song.pulse" @click="song.pulse=false">每小节一次</button><button :aria-pressed="song.pulse" @click="song.pulse=true">每拍一次</button></div>
                    <small>每个和弦占一小节，未标和弦的行首文字占一小节休止。点进方括号可替换和弦。</small>
                </section>
                <section class="preview">
                    <div class="line"><h2>弹唱预览</h2><button :disabled="!song.text.trim()" @click="copySheet">{{copyLabel}}</button><span class="filler"></span><small>{{sheet.bars.length}} 小节　·　{{used.length}} 个和弦</small></div>
                    <div v-if="used.length" class="shapes" aria-label="已用和弦，点击更换指法">
                        <button v-for="name in used" :key="name" @mousedown.prevent @click="assistant=name" title="更换全曲同名和弦指法 · 从低音弦到高音弦，× 表示不弹">
                            <strong>{{name}}</strong><small>{{chord(name,0,song.shapes).frets.map(f=>f<0?'×':f).join(' ')}}</small>
                        </button>
                    </div>
                    <p v-if="sheet.unknown.length" role="alert">暂不支持　{{sheet.unknown.join('、')}}</p>
                    <div class="paper">
                        <div v-if="!song.text.trim()" class="hint"><b>♪</b>写下第一句，和弦将显示在对应歌词上方</div>
                        <template v-for="(line,n) in sheet.lines" :key="n">
                            <h3 v-if="line.section">{{line.section}}</h3>
                            <div v-else class="verse"><span v-for="(part,j) in line.parts" :key="j"><b :class="{bad:part.name&&!part.shape}">{{part.name}}</b>{{part.words}}</span></div>
                        </template>
                    </div>
                </section>
            </div>
            <div v-if="!id" class="line other"><small>其他创作方式</small><button @click="blank('guitar')">空白吉他谱</button><button @click="blank('bass')">空白贝斯谱</button></div>
        </fieldset>
        <ChordAssistant v-if="assistant" :initial="assistant" :shapes="song.shapes" :used="used" :tonic="key" :capo="song.capo" @choose="choose" @sequence="sequence" @close="assistant=''"/>
    </main>
    </div>
</div>
</template>

<style scoped>
.studio{position:fixed;inset:0;display:flex;flex-direction:column;color:#f7f5ff;background:radial-gradient(ellipse at 16% 0%,#413664,transparent 55%),#161429;font:15px/1.5 system-ui,sans-serif}
.body{overflow:auto;flex:1}main{margin:auto;width:min(1360px,94%);padding:26px 0 50px}
header,.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header{margin-bottom:20px}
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
</style>
