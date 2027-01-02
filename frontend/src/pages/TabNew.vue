<script>
import { defineComponent, markRaw } from "vue";
import DifficultyPicker from "../components/DifficultyPicker.vue";
import BenchGuide from "../components/BenchGuide.vue";
import PulseHeader from "./PulseHeader.vue";

import { baseURL } from "../app.js";
import { supportedFormatCommaString } from "../../../backend/common.js";

export default defineComponent({
    components: { PulseHeader, DifficultyPicker, BenchGuide },
    data() {
        return {
            files: [], drag:false, completed:0, error:"",
            supportedFormatCommaString,
            isUploading: false,
            archives:[], archiveBusy:false, archiveStop:false, archiveAbort:null, archiveSequence:0, disposed:false,
        };
    },
    computed:{
        busy(){ return this.isUploading || this.archiveBusy },
        pickerAccept(){ return this.supportedFormatCommaString+", .zip" },
    },
    beforeUnmount(){ this.disposed=true;this.stopArchives(); },
    methods: {
        async addFiles(list){
            this.drag=false;
            if(this.busy)return;
            const errors=[], pending=[];
            let added=0;
            for(const file of Array.from(list||[])){
                const name=file.name;
                if(/\.zip$/i.test(name)){
                    if(pending.length>=10){if(!errors.includes("一次最多选择 10 个 ZIP"))errors.push("一次最多选择 10 个 ZIP");continue}
                    const a={key:++this.archiveSequence,name,state:"等待",total:0,done:0,added:0,skipped:0,failed:0,ignored:0,current:"",error:"",items:[],showResults:false,showCount:50};
                    this.archives.push(a);
                    pending.push({file,a:this.archives[this.archives.length-1]});
                    continue;
                }
                if(added>=10){if(!errors.includes("一次最多导入 10 份独立谱面"))errors.push("一次最多导入 10 份独立谱面");continue}
                if(this.files.some(f=>f.name===name&&f.file.size===file.size&&f.file.lastModified===file.lastModified)){errors.push(name+" 已在列表中");continue}
                const invalid=!this.supportedFormatCommaString.split(", ").includes("."+name.split(".").pop().toLowerCase())?"格式不支持":file.size>500*1024*1024?"超过 500 MB":"";
                this.files.push({name,file,state:invalid?"失败":"等待",error:invalid,invalid:!!invalid,id:null,tab:null,difficulty:null,saving:false,dirty:false});
                added++;
            }
            this.error=errors.join(" · ");
            await this.upload();
            if(pending.length&&!this.disposed)await this.importArchives(pending);
        },
        async loadResult(f) {
            const res=await fetch(baseURL+"/api/tab/"+f.id,{credentials:"include"});
            if(!res.ok)throw Error("已导入，但读取资料失败，可重试");
            const data=await res.json();
            if(!data.tab)throw Error("无法读取已导入谱面");
            f.tab=data.tab;
            f.difficulty=f.tab.ratingSource==="manual"?f.tab.difficulty:null;
            f.state="完成";
            const value=f.difficulty??f.tab.analytics?.autoDifficulty;
            if(f.tab.analytics?.calibrationVersion&&Number.isFinite(value))this.$refs.guide?.show(value*9/16,false);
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
                            const formData=new FormData();
                            formData.append("file",f.file);
                            formData.append("title","");
                            formData.append("artist","");
                            formData.append("autoMetadata","1");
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
        stopArchives(){
            if(!this.archiveBusy)return;
            this.archiveStop=true;
            this.archiveAbort?.abort();
        },
        async importArchives(pending){
            this.archiveBusy=true;this.archiveStop=false;
            try{
                for(const {file,a} of pending){
                    if(this.archiveStop){a.state="已取消";continue}
                    a.state="读取压缩包";a.current="正在上传与扫描 ZIP…";
                    if(file.size>500*1024*1024){a.state="失败";a.error="ZIP 超过 500 MB";a.current="";continue}
                    this.archiveAbort=markRaw(new AbortController());
                    let finished=false;
                    try{
                        const response=await fetch(baseURL+"/api/new-tab/archive",{method:"POST",credentials:"include",headers:{"Content-Type":"application/zip"},body:file,signal:this.archiveAbort.signal});
                        if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(error.msg||"无法读取 ZIP")}
                        if(!response.body)throw Error("未收到导入进度");
                        const reader=response.body.getReader(),decoder=new TextDecoder();
                        let buffer="";
                        const apply=line=>{
                            if(!line.trim())return;
                            const event=JSON.parse(line);
                            if(event.type==="start"){
                                a.total=event.total;a.ignored=event.ignored;a.state="导入中";a.current="正在匹配曲库中的重复谱面…";
                            }else if(event.type==="reading"){
                                a.current=event.name;
                            }else if(event.type==="item"){
                                a.items.push(event.item);
                                Object.assign(a,{done:event.done,added:event.added,skipped:event.skipped,failed:event.failed});
                            }else if(event.type==="done"){
                                Object.assign(a,{done:event.done,total:event.total,added:event.added,skipped:event.skipped,failed:event.failed,ignored:event.ignored});
                                a.state=event.failed?(event.added||event.skipped?"部分完成":"失败"):"导入完成";a.current="";finished=true;
                            }else if(event.type==="error"){throw Error(event.msg||"压缩包导入失败")}
                        };
                        try{
                            for(;;){
                                const {done,value}=await reader.read();
                                if(done){buffer+=decoder.decode();if(buffer.trim())apply(buffer);break}
                                buffer+=decoder.decode(value,{stream:true});
                                let end;
                                while((end=buffer.indexOf("\n"))>=0){apply(buffer.slice(0,end));buffer=buffer.slice(end+1)}
                                if(buffer.length>1024*1024)throw Error("导入进度数据异常");
                            }
                        }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
                        if(!finished)throw Error("导入连接提前结束，已完成的谱面仍保留");
                    }catch(e){
                        a.state=this.archiveStop?"已取消":a.done?"部分完成":"失败";
                        a.error=this.archiveStop?"已停止剩余导入；完成的谱面已保留。":e?.message||"ZIP 导入失败";
                        a.current="";
                    }finally{this.archiveAbort=null}
                }
            }finally{this.archiveBusy=false;this.archiveStop=false}
        },
        openArchiveItem(item,details=false){
            if(!this.busy&&item.id)this.$router.push("/tab/"+encodeURIComponent(item.id)+(details?"/edit/info":""));
        },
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
    <h2><font-awesome-icon icon="folder"/>本地文件 <small>{{files.length+archives.length}} 项</small></h2>
    <input ref="picker" type="file" hidden multiple :accept="pickerAccept" @change="addFiles($event.target.files);$event.target.value=''"/>
    <button class="drop" :class="{drag}" :disabled="busy" @click="$refs.picker.click()" @dragover.prevent="drag=true" @dragleave="drag=false">
      <svg viewBox="0 0 72 60" width="72" height="60" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 45V14Q5 9 10 9H26L33 16H58Q63 16 63 21V25"/><path fill="#67eff42a" d="M5 46L14 26H69L59 51H9Q4 51 5 46Z"/><path d="M27 38L36 30L44 38M36 31V46"/></svg>
      <strong>拖入谱面或 ZIP，或点击选择文件</strong>
      <span>Guitar Pro · MusicXML · Capella</span>
      <small>{{pickerAccept}}</small>
    </button>
    <p v-if="error" role="alert">{{error}}</p>
    <p class="import-limit">独立谱面每批最多 10 份，单份不超过 500 MB。选择后自动导入。 ZIP 每包最多 500 MB、1000 份谱面，自动识别子文件夹中的谱面并跳过内容完全相同的文件。</p>
    <div v-if="archives.length" class="archives">
     <div v-for="a in archives" :key="a.key" class="result archive-result">
      <div class="result-head"><span :title="a.name"><font-awesome-icon icon="folder"/> {{a.name}}</span><b :class="{failed:a.state==='失败'}">{{a.state}}</b></div>
      <div v-if="a.total" class="archive-progress" role="progressbar" :aria-label="a.name+' 导入进度'" :aria-valuenow="a.done" :aria-valuemax="a.total"><i :style="{width:(100*a.done/a.total)+'%'}"></i></div>
      <div v-if="a.total" class="archive-count"><strong>{{a.done}} / {{a.total}}</strong><span>新增 {{a.added}}</span><span>重复 {{a.skipped}}</span><span :class="{failed:a.failed}">失败 {{a.failed}}</span><span v-if="a.ignored">忽略 {{a.ignored}} 个非谱面文件</span></div>
      <p v-if="a.current" class="archive-current">{{a.current}}</p>
      <p v-if="a.error" role="alert">{{a.error}}</p>
      <div class="result-actions">
       <button v-if="archiveBusy && (a.state==='导入中'||a.state==='读取压缩包')" type="button" @click="stopArchives">停止剩余导入</button>
       <button v-if="a.items.length" type="button" @click="a.showResults=!a.showResults">{{a.showResults?'收起结果':'查看结果'}}（{{a.items.length}}）</button>
      </div>
      <div v-if="a.showResults" class="archive-items">
       <div v-for="(item,i) in a.items.slice(0,a.showCount)" :key="i" class="archive-item">
        <div class="archive-item-meta"><b :title="item.name">{{item.title||item.name}}</b><small>{{item.artist||"原谱未填写作者"}}</small><small v-if="item.error" class="failed">{{item.error}}</small></div>
        <span :class="{failed:item.state==='failed'}">{{item.state==='added'?'已导入':item.state==='skipped'?'已存在':'失败'}}</span>
        <button v-if="item.id" type="button" :disabled="busy" @click="openArchiveItem(item,true)">详情</button>
        <button v-if="item.id" type="button" :disabled="busy" @click="openArchiveItem(item)">打开</button>
       </div>
       <button v-if="a.items.length>a.showCount" type="button" @click="a.showCount+=50">显示更多（{{a.items.length-a.showCount}}）</button>
      </div>
     </div>
    </div>
    <div v-if="files.length" class="results">
     <div v-for="(f,i) in files" :key="f.name+'-'+f.file.lastModified" class="result">
      <div class="result-head"><span :title="f.name">{{f.name}}</span><b :class="{failed:f.state==='失败'}">{{f.state}}</b><button type="button" :disabled="busy||f.saving" :aria-label="'移除 '+f.name" @click="files.splice(i,1)">×</button></div>
      <p v-if="f.error" role="alert">{{f.error}}</p>
      <button v-if="f.state==='失败' && !f.invalid" type="button" :disabled="busy" @click="retry(f)">重试</button>
      <div v-if="f.tab">
       <div class="result-meta">
        <label>标题<input aria-label="标题" v-model="f.tab.title" :disabled="f.saving" @input="f.dirty=true" @blur="!$event.relatedTarget?.closest('.result') && saveResult(f)" @keydown.enter="$event.target.blur()"></label>
        <label>艺术家<input aria-label="艺术家" v-model="f.tab.artist" placeholder="原谱未填写艺术家" :disabled="f.saving" @input="f.dirty=true" @blur="!$event.relatedTarget?.closest('.result') && saveResult(f)" @keydown.enter="$event.target.blur()"></label>
       </div>
       <fieldset :disabled="f.saving"><DifficultyPicker v-model="f.difficulty" :analytics="f.tab.analytics" :title="f.tab.title" :artist="f.tab.artist" @update:modelValue="f.dirty=true" @browse="$refs.guide.show($event)" show-guide/></fieldset>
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

   <aside><BenchGuide ref="guide"/></aside>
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
 .intro,h2,.linkbox,.queue>div,.resources{display:flex;align-items:center;gap:12px}
 .intro{margin-bottom:22px;gap:18px}
 .intro:before{content:"";background:var(--aqua);width:7px;height:32px;border-radius:3px;transform:skew(-10deg)}
 h1,h2{color:white;font-weight:650;margin:0}
 h1{font-size:30px;letter-spacing:1px}
 .intro span,small{font-size:11px;color:#bbc6d5;letter-spacing:.6px}
 .workspace{display:grid;grid-template-columns:1.1fr 1fr;gap:18px;align-items:start}
 section{--tone:var(--aqua);background:linear-gradient(110deg,#393848f2,#292c3bf7);border-radius:13px;border-left:5px solid var(--tone);padding:24px;box-shadow:0 12px 32px #09051439;animation:arrive .32s cubic-bezier(.2,.78,.26,1) backwards}
 .url{--tone:#c3abff;animation-delay:.04s}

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

 .st-orb{color:white}
 .mt-surface:after{content:"";position:absolute;inset:-7px;border:2px solid #ffffff75;border-radius:50%;animation:ring 1.8s ease-out infinite}
}
@keyframes arrive{from{opacity:0;transform:translate3d(18px,0,0)}}
@keyframes drift{to{transform:translate3d(70px,-35px,0)}}
@keyframes ring{to{transform:scale(1.1);opacity:0}}
@media(max-aspect-ratio:6/5),(max-width:750px){.import-page .workspace{grid-template-columns:1fr}.import-page .drop{min-height:175px}.import-page main{padding-bottom:130px}}
@media(prefers-reduced-motion:reduce){.import-page *,.import-page *:after{animation:none!important;transition:none!important}}

.import-page main{width:min(1260px,92%);padding-top:clamp(18px,4vh,44px)}
.import-page .workspace{grid-template-columns:minmax(0,1.65fr) minmax(345px,1fr);margin:auto;grid-template-rows:auto 1fr}
.import-page .workspace aside{grid-area:1/2/3/3;position:sticky;top:12px;max-height:calc(100vh - 155px);overflow:auto;scrollbar-width:thin}

.import-page .local:has(.results,.archives) .drop{min-height:94px;gap:6px}
.import-page .local:has(.results,.archives) .drop svg{display:none}
@media(max-width:980px){.import-page .workspace{grid-template-columns:minmax(0,1fr)}.import-page .workspace aside{grid-area:auto;position:static;max-height:none}}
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

.import-page .import-limit{font-size:12px;opacity:.8;margin-top:8px}
.import-page :focus-visible{outline:2px solid var(--aqua);outline-offset:3px}

.import-page .archives{display:grid;gap:10px;margin-top:14px}
.import-page .archive-progress{height:7px;border-radius:7px;overflow:hidden;background:#ffffff15;margin:9px 0}
.import-page .archive-progress i{display:block;height:100%;background:linear-gradient(90deg,#a68cf2,#c0aaff);transition:width .25s ease;border-radius:7px}
.import-page .archive-count{display:flex;gap:6px 12px;flex-wrap:wrap;align-items:center;font-size:12px;color:#e6e0f7}
.import-page .archive-count strong{font-variant-numeric:tabular-nums;color:#fff}
.import-page .archive-current{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.import-page .archive-items{margin-top:10px;max-height:420px;overflow:auto;overscroll-behavior:contain}
.import-page .archive-item{display:flex;gap:8px;align-items:center;border-top:1px solid #ffffff17;padding:9px 0}
.import-page .archive-item-meta{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.import-page .archive-item-meta b,.import-page .archive-item-meta small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.import-page .archive-item-meta small{color:#bdb6d0;font-size:11px}
.import-page .archive-item>span{font-size:11px;white-space:nowrap;color:#cfc1fa}
.import-page .archive-item button{padding:5px 8px;font-size:11px;white-space:nowrap}
.import-page .archives .failed{color:#ffafba}
</style>
