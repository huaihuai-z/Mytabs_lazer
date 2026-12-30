<script>
import { defineComponent } from "vue";
import DifficultyPicker from "../components/DifficultyPicker.vue";
import PulseHeader from "./PulseHeader.vue";
import { notify } from "@kyvg/vue3-notification";
import { baseURL } from "../app.js";
import { supportedFormatCommaString } from "../../../backend/common.js";

const alphaTab = await import("@coderline/alphatab");

export default defineComponent({
    components: { PulseHeader, DifficultyPicker },
    data() {
        return {
            files: [], drag:false, completed:0, error:"", creating:"",
            supportedFormatCommaString,
            isUploading: false,
        };
    },
    computed:{
        busy(){ return this.isUploading },
    },
    methods: {
        addFiles(list){
            this.drag=false;
            if(this.busy)return;
            const errors=[];
            let added=0;
            for(const file of Array.from(list||[])){
                const name=file.name;
                if(added>=10){errors.push("一次最多导入 10 份谱面");break}
                if(this.files.some(f=>f.name===name&&f.file.size===file.size&&f.file.lastModified===file.lastModified)){errors.push(name+" 已在列表中");continue}
                const invalid=!this.supportedFormatCommaString.split(", ").includes("."+name.split(".").pop().toLowerCase())?"格式不支持":file.size>500*1024*1024?"超过 500 MB":"";
                this.files.push({name,file,state:invalid?"失败":"等待",error:invalid,invalid:!!invalid,id:null,tab:null,difficulty:null,saving:false,dirty:false});
                added++;
            }
            this.error=errors.join(" · ");
            this.upload();
        },
        async loadResult(f) {
            const res=await fetch(baseURL+"/api/tab/"+f.id,{credentials:"include"});
            if(!res.ok)throw Error("已导入，但读取资料失败，可重试");
            const data=await res.json();
            if(!data.tab)throw Error("无法读取已导入谱面");
            f.tab=data.tab;
            f.difficulty=f.tab.ratingSource==="manual"?f.tab.difficulty:null;
            f.state="完成";
        },
        async upload() {
            if(this.busy)return;
            this.isUploading=true;
            try{
                for(const f of this.files.filter(x=>x.state==="等待")){
                    try{
                        f.error="";
                        if(!f.id){
                            f.state="解析";
                            await new Promise(r=>setTimeout(r,0));
                            const data=await f.file.arrayBuffer();
                            const settings=new alphaTab.Settings();
                            if(data.byteLength>96*1024*1024)settings.importer.maxDecodingBufferSize=256*1024*1024;
                            let score;
                            try{score=alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(data),settings)}
                            catch{throw Error("无法解析谱面，文件可能损坏或格式不兼容")}
                            const fallback=f.name.replace(/\.[^.]+$/,"").replace(/\s*[（(](?:乐队)?总谱[)）]|\s*\[[^\]]*\]|\s*\d+(?:\.\d+)?\s*BPM|\s*\d+\s*小节/gi,"").trim();
                            const formData=new FormData();
                            formData.append("file",f.file);
                            formData.append("title",score.title?.trim()||fallback||"未命名谱面");
                            formData.append("artist",score.artist?.trim()||"");
                            f.state="上传与分析";
                            const res=await fetch(baseURL+"/api/new-tab",{method:"POST",credentials:"include",body:formData});
                            if(!res.ok){const error=await res.json().catch(()=>({}));throw Error(error.msg||"导入失败，请重试")}
                            const result=await res.json();
                            if(!result.id)throw Error("导入未返回谱面编号");
                            f.id=result.id;
                        }
                        f.state="读取分析";
                        await this.loadResult(f);
                    }catch(e){f.state="失败";f.error=e.message||"导入失败，请重试"}
                }
            }finally{this.isUploading=false}
        },
        retry(f){f.state="等待";this.upload()},
        async saveResult(f) {
            if(!f.tab||f.saving||!f.dirty)return !f.dirty;
            f.saving=true;f.error="";
            try{
                const res=await fetch(baseURL+"/api/tab/"+f.id,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:f.tab.title.trim()||"未命名谱面",artist:f.tab.artist.trim(),public:f.tab.public,ratingSource:f.difficulty==null?"auto":"manual",difficulty:f.difficulty??null})});
                if(!res.ok)throw Error("保存失败，请重试");
                f.dirty=false;return true;
            }catch(e){f.error=e.message;return false}
            finally{f.saving=false}
        },
        async openResult(f,details=false){
            if(await this.saveResult(f))this.$router.push("/tab/"+f.id+(details?"/edit/info":""))
        },
        async createEmpty(type) {
            if(this.busy)return;this.creating=type;
            this.isUploading = true;
            try {
                const res = await fetch(baseURL + `/api/new-tab/template/${type}`, {
                    method: "POST",
                    credentials: "include",
                });

                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.msg || "无法创建空白谱面");
                }

                const data = await res.json();
                notify({ text: "已创建空白谱面", type: "success" });
                if (data.id && this.$route.name==="tabNew") {
                    this.$router.push(`/tab/${data.id}`);
                }
            } catch (e) {
                notify({ text: e.message || "创建失败", type: "error" });
            } finally {
                this.isUploading = false;this.creating="";
            }
        },

    },
});
</script>

<template>
<div class="osu-ui st import-page" @dragover.prevent @drop.prevent="addFiles($event.dataTransfer.files)">
 <div class="st-bg"></div>
 <PulseHeader/>
 <div class="scroll">
 <main>
  <div class="intro"><h1>导入谱面</h1><span>MYTABS &nbsp; / &nbsp; 曲库</span></div>
  <div class="workspace">
   <section class="local">
    <h2><font-awesome-icon icon="folder"/>本地文件 <small>{{files.length}} 项</small></h2>
    <input ref="picker" type="file" hidden multiple :accept="supportedFormatCommaString" @change="addFiles($event.target.files);$event.target.value=''"/>
    <button class="drop" :class="{drag}" :disabled="busy" @click="$refs.picker.click()" @dragover.prevent="drag=true" @dragleave="drag=false">
      <svg viewBox="0 0 72 60" width="72" height="60" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 45V14Q5 9 10 9H26L33 16H58Q63 16 63 21V25"/><path fill="#67eff42a" d="M5 46L14 26H69L59 51H9Q4 51 5 46Z"/><path d="M27 38L36 30L44 38M36 31V46"/></svg>
      <strong>拖入谱面，或点击选择文件</strong>
      <span>Guitar Pro · MusicXML · Capella</span>
      <small>{{supportedFormatCommaString}}</small>
    </button>
    <p v-if="error" role="alert">{{error}}</p>
    <p class="import-limit">每批最多 10 份，单份不超过 500 MB。选择后自动导入。</p>
    <div v-if="files.length" class="results">
     <div v-for="(f,i) in files" :key="f.name+'-'+f.file.lastModified" class="result">
      <div class="result-head"><span :title="f.name">{{f.name}}</span><b :class="{failed:f.state==='失败'}">{{f.state}}</b><button type="button" :disabled="busy||f.saving" :aria-label="'移除 '+f.name" @click="files.splice(i,1)">×</button></div>
      <p v-if="f.error" role="alert">{{f.error}}</p>
      <button v-if="f.state==='失败' && !f.invalid" type="button" :disabled="busy" @click="retry(f)">重试</button>
      <div v-if="f.tab">
       <div class="result-meta">
        <label>标题<input aria-label="标题" v-model="f.tab.title" :disabled="f.saving" @input="f.dirty=true" @blur="saveResult(f)" @keydown.enter="$event.target.blur()"></label>
        <label>艺术家<input aria-label="艺术家" v-model="f.tab.artist" :disabled="f.saving" @input="f.dirty=true" @blur="saveResult(f)" @keydown.enter="$event.target.blur()"></label>
       </div>
       <fieldset :disabled="f.saving"><DifficultyPicker v-model="f.difficulty" :analytics="f.tab.analytics" :title="f.tab.title" :artist="f.tab.artist" @update:modelValue="f.dirty=true"/></fieldset>
       <div class="result-actions">
        <button type="button" :disabled="f.saving||!f.dirty" @click="saveResult(f)">{{f.saving?'保存中…':f.dirty?'保存修改':'已保存'}}</button>
        <button type="button" :disabled="busy||f.saving" @click="openResult(f,true)">查看详情</button>
        <button type="button" class="open" :disabled="busy||f.saving" @click="openResult(f)">打开谱面</button>
       </div>
      </div>
     </div>
     <div v-if="files.some(f=>f.tab)" class="result-actions">
      <button type="button" :disabled="busy" @click="$refs.picker.click()">继续导入</button>
      <button v-if="files.filter(f=>f.tab).length>1" type="button" :disabled="busy||files.some(f=>f.saving)" @click="openResult(files.find(f=>f.tab))">打开首个谱面</button>
     </div>
    </div>
   </section>
   <aside><details class="secondary"><summary>其他导入方式</summary>

    <section class="templates">
     <h2><font-awesome-icon icon="plus"/>新建空白谱</h2>
     <div class="choices"><button v-for="[id,label,n] in [['guitar','吉他',6],['bass','贝斯',4]]" :key="id" :disabled="busy" @click="createEmpty(id)"><span>{{creating===id?'创建中…':label}}</span><i aria-hidden="true"><b v-for="j in n" :key="j"></b></i></button></div>
    </section>
   </details></aside>
  </div>
 </main>
 </div>
        <footer class="st-bottom">
            <router-link to="/" class="ob-back"><span><font-awesome-icon icon="chevron-left" /><em>返回</em></span></router-link>
        </footer>

        <!-- 右下角 MyTabs 小球（与主浏览界面同一位置与造型，点击回到谱面浏览） -->
        <router-link to="/" class="st-orb" aria-label="返回谱面浏览">
            <span class="mt-surface"><span class="mt-disc"><b>MyTabs</b></span></span>
        </router-link>

</div>
</template>
<style scoped lang="scss">
.st {
    --ease: cubic-bezier(.2,.86,.25,1);
    --aqua: #cec6ff;
    --pink: #ad99ff;
    position: fixed;
    inset: 0;
    width: auto;
    height: auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: clip;
    background: #1c1931;
    color: #fff;
    font: 500 12px/1.3 "Century Gothic", "Inter", "Microsoft YaHei UI", sans-serif;
    font-variant-numeric: tabular-nums;
    zoom: var(--pulse-zoom, 1);

    button, input, select { font-family: inherit; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--aqua); outline-offset: -3px; }
    ::-webkit-scrollbar { width: 7px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: rgba(255,255,255,.55); border-radius: 4px; }
}

// 背景与主浏览界面同一套连续渐变调色（无硬边）
.st-bg {
    position: absolute;
    inset: 0;
    background:
        linear-gradient(104deg, #24132977, transparent 56%, #110e2040),
        linear-gradient(0deg, #150d263d, transparent 32%, #21182829),
        radial-gradient(ellipse at 26% 20%, #30264a 0%, #1b1626 46%, #12101a 100%);
}
.st-bottom {
    position: relative;
    z-index: 20;
    height: 46px;
    flex-shrink: 0;
    background: #27243e;
    box-shadow: 0 -1px 3px #21192b31;
    display: flex;
    align-items: flex-end;
    padding: 0 20px;
    gap: 7px;

    .ob-back {
        margin: 0 38px 10px 0;
        height: 47px;
        min-width: 227px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: var(--mt-action);
        border: 1px solid #ffffff97;
        border-radius: 6px;
        box-shadow: 0 3px 10px #231b2c54;
        color: #fff;
        text-decoration: none;
        transform: skewX(-11.31deg);
        transition: translate .27s var(--ease), filter .18s;
        span {
            transform: skewX(11.31deg);
            display: inline-flex;
            align-items: center;
            gap: 30px;
            padding-right: 18px;
            svg { font-size: 16px; }
            em { font-style: normal; font-weight: 500; font-size: 11px; padding-right: 18px; }
        }
        &:hover { translate: 0 -4px; filter: brightness(1.08); }
        &:active { translate: 0 1px; }
    }
}

// ---------- 右下角 MyTabs 小球（与 pulse 同位置同造型） ----------
.st-orb {
    position: absolute;
    top: calc(100% - 31.5px);
    left: calc(100% - 73.5px);
    margin: -91.5px 0 0 -91.5px;
    width: 183px;
    height: 183px;
    z-index: 101;
    display: block;
    border-radius: 50%;
    text-decoration: none;
    .mt-surface {
        position: absolute;
        inset: 0;
        display: block;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 0 4px #fff9, 0 0 22px #9e90ff61, 0 7px 19px #21081b4d;
        transition: scale .34s cubic-bezier(.2,1.5,.48,1), box-shadow .26s;
    }
    .mt-disc {
        position: absolute;
        inset: 9px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        background: radial-gradient(ellipse at 64% 16%, #9993ff 0%, #6b71f2 55%, #3b3bb1 100%);
        box-shadow: inset 0 2px 6px #4538ac70;
        overflow: hidden;
        &::before, &::after { content: ""; position: absolute; inset: -35%; pointer-events: none; }
        &::before {
            background:
                repeating-linear-gradient(60deg, #fff0 0 42px, #ffffff20 43px, transparent 44px 84px),
                repeating-linear-gradient(-60deg, #fff0 0 42px, #4331b822 43px, transparent 44px 84px);
        }
        &::after { background: linear-gradient(120deg, transparent 35%, #ffffff52 48%, transparent 60%); transform: translateX(-90%); }
        b { font: 700 34px/1 "Century Gothic", "Trebuchet MS", sans-serif; letter-spacing: -1.9px; text-shadow: 0 2px 3px #231e7540; position: relative; }
    }
    &:hover .mt-surface { scale: 1.065; box-shadow: 0 0 8px #fff9, 0 0 32px #9483ffd4; }
    &:active .mt-surface { scale: .95; }
}
.import-page{
 .st-bg{background:radial-gradient(ellipse at 90% 5%,#524cc68a,transparent 55%),radial-gradient(ellipse at 5% 96%,#63389777,transparent 60%),#201c2b;overflow:hidden}
 .st-bg:after,.drop:after{content:"";position:absolute;inset:-90px;pointer-events:none;background:repeating-linear-gradient(60deg,transparent 0 80px,#cac0ff12 81px 82px),repeating-linear-gradient(-60deg,transparent 0 80px,#e2b4ff10 81px 82px);animation:drift 28s ease-in-out infinite alternate}
 .scroll{position:relative;flex:1;overflow:auto;min-height:0}
 main{width:min(1040px,87%);margin:auto;padding:clamp(26px,6vh,58px) 0 90px}
 .intro,h2,.linkbox,.choices,.queue>div,.resources{display:flex;align-items:center;gap:12px}
 .intro{margin-bottom:22px;gap:18px}
 .intro:before{content:"";background:var(--aqua);width:7px;height:32px;border-radius:3px;transform:skew(-10deg)}
 h1,h2{color:white;font-weight:650;margin:0}
 h1{font-size:30px;letter-spacing:1px}
 .intro span,small{font-size:11px;color:#bbc6d5;letter-spacing:.6px}
 .workspace{display:grid;grid-template-columns:1.1fr 1fr;gap:18px;align-items:start}
 section{--tone:var(--aqua);background:linear-gradient(110deg,#393848f2,#292c3bf7);border-radius:13px;border-left:5px solid var(--tone);padding:24px;box-shadow:0 12px 32px #09051439;animation:arrive .32s cubic-bezier(.2,.78,.26,1) backwards}
 .url{--tone:#c3abff;animation-delay:.04s}
 .templates{--tone:#ccf985;margin-top:18px;animation-delay:.08s}
 h2{font-size:18px;margin-bottom:16px}
 h2 svg,.resources a,summary{color:var(--tone)}
 h2 small{margin-left:auto}
 button,input{border:none;color:white;outline-offset:3px;font-size:13px}
 button{background:#ffffff12;border-radius:7px;padding:10px 16px;font-weight:600;transition:transform .2s var(--ease),background .18s,filter .18s;cursor:pointer}
 button:hover:not(:disabled){filter:brightness(1.15);transform:translateY(-2px)}
 button:active:not(:disabled){transform:scale(.98)}
 button:disabled{opacity:.55;cursor:default}
 .drop{position:relative;overflow:hidden;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:264px;background:linear-gradient(130deg,#675be275,#24223e);border:1px dashed #d7ceffa8;color:#e4dfff}
 .drop>*{pointer-events:none}
 .drop strong{color:white;font-size:16px}
 .drop svg{color:var(--tone);margin-bottom:8px}
 .drop.drag,.drop:hover{background:#4e4698;border-color:var(--tone)}
 .primary{width:100%;background:var(--tone);color:#192233;min-height:40px;margin-top:14px;clip-path:polygon(7px 0,100% 0,calc(100% - 7px) 100%,0 100%);border-radius:6px}
 .queue{max-height:142px;overflow:auto;margin-top:10px}
 .queue>div{border-bottom:1px solid #ffffff18;padding:5px}
 .queue span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .queue button{padding:2px 9px;font-size:16px}
 p{font-size:12px;line-height:1.6;margin:10px 0;color:#cdd2df;overflow-wrap:anywhere}
 .danger,[role=alert]{color:#ffacbf}
 .linkbox{background:#171b26;padding:4px;border-radius:8px}
 input{flex:1;min-width:0;background:none;padding:8px}
 .linkbox:focus-within{box-shadow:0 0 0 2px var(--tone)}
 input:focus{outline:none}
 details{margin-top:15px}
 summary{cursor:pointer;font-weight:600}
 .resources{flex-wrap:wrap}
 .choices button{flex:1;display:flex;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(120deg,#54684f,#34464b);transform:skew(-8deg);min-height:54px}
 .choices button+button{background:linear-gradient(120deg,#635785,#393953)}
 .choices i{width:36%;display:grid;gap:3px}
 .choices b{height:1px;background:#ffffff85}
 .choices span{transform:skew(8deg)}
 .st-orb{color:white}
 .mt-surface:after{content:"";position:absolute;inset:-7px;border:2px solid #ffffff75;border-radius:50%;animation:ring 1.8s ease-out infinite}
}
@keyframes arrive{from{opacity:0;transform:translate3d(18px,0,0)}}
@keyframes drift{to{transform:translate3d(70px,-35px,0)}}
@keyframes ring{to{transform:scale(1.1);opacity:0}}
@media(max-aspect-ratio:6/5),(max-width:750px){.import-page .workspace{grid-template-columns:1fr}.import-page .drop{min-height:175px}.import-page main{padding-bottom:130px}}
@media(prefers-reduced-motion:reduce){.import-page *,.import-page *:after{animation:none!important;transition:none!important}}


.import-page .workspace{grid-template-columns:minmax(0,1fr);max-width:900px;margin:auto}
.import-page .local{min-width:0}.import-page .drop{min-height:195px}
.import-page .results{display:grid;gap:12px;margin-top:14px}
.import-page .result{padding:14px;border-radius:10px;border:1px solid #ffffff20;background:#ffffff08;min-width:0}
.import-page .result-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.import-page .result-head span{flex:1;min-width:0;overflow-wrap:anywhere}.import-page .result-head b{color:var(--aqua);white-space:nowrap}.import-page .result-head .failed{color:#ffafba}
.import-page fieldset {min-width:0;margin:0;border:0;padding:0}
.import-page .result-meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-bottom:12px}
.import-page .result-meta label{display:grid;gap:4px;font-size:12px}.import-page .result-meta input{width:100%;min-width:0;padding:7px 10px;border:1px solid #ffffff28;border-radius:7px;background:#181e2b70;color:inherit}
.import-page .result-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px}
.import-page .result-actions .open{background:var(--aqua);color:#18232c}
.import-page .secondary{padding:12px;border-radius:10px;background:#ffffff0b}.import-page .secondary>summary{cursor:pointer}.import-page .secondary .url{margin-top:12px}
.import-page .import-limit{font-size:12px;opacity:.8;margin-top:8px}
.import-page :focus-visible{outline:2px solid var(--aqua);outline-offset:3px}
</style>
