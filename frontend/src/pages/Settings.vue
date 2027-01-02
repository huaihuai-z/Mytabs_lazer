<script lang="ts">
import {defineComponent} from "vue";
import {SettingSchema} from "../zod.ts";
import {baseURL,getSetting} from "../app.js";
import {ScrollMode} from "@coderline/alphatab";
import SkinManager from "../components/SkinManager.vue";
import PulseHeader from "./PulseHeader.vue";
import {prefs,defaults,status} from "./pulse.ts";
import {activeSkin, LIGHT_SKIN_ID, SKIN_DEFAULT_ID, setBuiltinTheme} from "../skins";

const sections=[
    ["skins","皮肤","palette","浏览皮肤","管理皮肤 导入 外观"],
    ["input","输入","keyboard","选谱快捷键","按键 键盘 打字搜索 自动聚焦 快捷键 Ctrl F2"],
    ["interface","用户界面","sliders","辅助与谱面列表","Tab Number Color 数字颜色 Cursor Style 光标 Group tabs by 分组"],
    ["gameplay","游戏","gamepad","谱面播放器","Style Tab/Score Color Preferred Instrument Tab/Score Display Scale Scroll Show Key Signature Auto-hide bottom toolbar 样式 谱面缩放 乐器 滚动 调号 工具栏 颜色 横向"],
    ["audio","音频","headphones","试听与交互","试听音量 界面音效音量 声音"],
    ["graphics","图像","desktop","窗口与动画","布局 显示模式 窗口 全屏 分辨率 界面缩放 屏幕缩放 渲染器 帧数限制 线程模式 显示帧率 FPS 频谱"],
    ["online","同步","globe","播放器设置同步","载入 保存 重置 本地 同步 服务器 Load Save Reset"],
    ["maintenance","维护","screwdriver-wrench","曲库修复与更新","检查曲库 重新导入 兼容性 GP5 GP8 联网升级 软件更新 刷新曲库 还原界面偏好 回收站 恢复 清空 打开数据目录"],
    ["debug","诊断","microchip","运行环境","Debug 窗口 设备 像素比 动画 桌面桥 版本"]
].map(([key,label,icon,sub,terms])=>({key,label,icon,sub,terms}));
function normalise(value:unknown){
    const setting=SettingSchema.parse(value);
    if(setting.scoreStyle==="horizontal-tab" && setting.scrollMode===ScrollMode.Off) setting.scrollMode=ScrollMode.Continuous;
    return setting;
}
async function timed<T>(promise:Promise<T>){
    let timer=0;
    try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=window.setTimeout(()=>reject(Error()),4000)})])}
    finally{clearTimeout(timer)}
}
export default defineComponent({
    components:{SkinManager,PulseHeader},
    data(){
        return {prefs,status,ScrollMode,menu:sections,searchQuery:"",activeSection:"graphics",skinPanelOpen:false,
            setting:normalise(getSetting()),isProcessing:false,message:"",storageError:false,
            viewport:"",ratio:"",full:false,modeBusy:false,desktop:!!(window as any).myTabsNav?.display,
            trashAvailable:!(window as any).mytabsMobile && !window.isDemo,
            dataFolderAvailable:!!(window as any).myTabsNav?.openDataFolder,
            trashEntries:[] as {name:string; id:string; title:string; artist:string; deletedAt:string}[],trashBusy:false,trashError:"",trashLoaded:false,metadataBusy:false,
            compatBusy:false,compatLoaded:false,compatScanned:0,compatMessage:"",
            compatIssues:[] as {id:string;title:string;artist:string;filename:string;reasons:string[];repairable:boolean;replaceable:boolean}[],
            compatSelected:[] as string[],
            updateAvailable:!!(window as any).myTabsNav?.checkUpdate,
            updateBusy:false,updateMessage:"",updateVersion:"",updateProgress:0,
            fullscreenSupported:document.fullscreenEnabled,reduce:false,version:appVersion,demo:!!window.isDemo};
    },
    computed:{
        filteredMenu(){
            const q=this.searchQuery.trim().toLowerCase().replace(/[\s-]/g,"");
            return sections.filter(m=>(m.label+m.sub+m.terms).toLowerCase().replace(/[\s-]/g,"").includes(q));
        },
        currentLabel(){return sections.find(m=>m.key===this.activeSection)?.label || "没有匹配的设置"},
        currentSub(){return sections.find(m=>m.key===this.activeSection)?.sub || ""},
        activeTheme(){const a=activeSkin("browse").id,b=activeSkin("score").id;return a===b?a:"custom"},
        scales(){return [...new Set([.8,1,1.1,1.2,1.3,1.4,1.5,2,3,this.setting.scale])].sort((a,b)=>a-b)}
    },
    watch:{
        "$route.query.section":{immediate:true,handler(value){
            if(sections.some(m=>m.key===value)){this.searchQuery="";this.selectSection(String(value))}
        }},
        searchQuery(){
            if(!this.filteredMenu.some(m=>m.key===this.activeSection))this.activeSection=this.filteredMenu[0]?.key||"";
        },
        activeSection(){this.message="";this.$nextTick(()=>{(this.$refs.rows as HTMLElement)?.scrollTo(0,0)});if(this.activeSection==="maintenance")void this.loadTrash()},
        setting:{deep:true,immediate:true,handler(){
            const valid=normalise(this.setting);
            if(valid.scrollMode!==this.setting.scrollMode)this.setting.scrollMode=valid.scrollMode;
            try{localStorage.setItem("userSetting",JSON.stringify(valid));this.storageError=false}
            catch{this.storageError=true}
        }}
    },
    mounted(){
        this.updateWindow();
        if(this.activeSection==="maintenance")void this.loadTrash();
        window.addEventListener("resize",this.updateWindow);
        document.addEventListener("fullscreenchange",this.updateWindow);
    },
    beforeUnmount(){
        window.removeEventListener("resize",this.updateWindow);
        document.removeEventListener("fullscreenchange",this.updateWindow);
    },
    methods:{
        selectSection(key:string){
            this.activeSection=key;
        },
        async updateWindow(){
            this.viewport=window.innerWidth+" × "+window.innerHeight+" px";
            this.ratio=Math.round(window.devicePixelRatio*100)+"%";
            this.reduce=matchMedia("(prefers-reduced-motion:reduce)").matches;
            try{this.full=this.desktop?await timed<boolean>((window as any).myTabsNav.display()):!!document.fullscreenElement}
            catch{this.message="无法读取窗口模式，请稍后重试。"}
        },
        async toggleDisplay(){
            if(this.modeBusy)return;
            this.message="";this.modeBusy=true;
            try{
                if(this.desktop)await timed((window as any).myTabsNav.display(!this.full));
                else if(document.fullscreenElement)await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
            }catch{this.message="切换失败，请使用窗口或浏览器的全屏快捷键。"}
            finally{await this.updateWindow();this.modeBusy=false}
        },
        async sync(action:"load"|"save"|"reset"){
            if(this.isProcessing)return;
            const prompt={load:"从服务器载入并覆盖本地播放器设置？",save:"用本地播放器设置覆盖服务器设置？",reset:"恢复本地播放器默认设置？服务器上的设置会保留。"};
            if(!window.confirm(prompt[action]))return;
            this.message="";this.isProcessing=true;
            try{
                if(action==="reset"){this.setting=normalise({});this.message="已恢复播放器默认设置。";return}
                const res=await fetch(baseURL+"/api/settings",{credentials:"include",signal:AbortSignal.timeout(10000),
                    ...(action==="save"?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(normalise(this.setting))}:{})});
                const data=await res.json().catch(()=>null);
                if(res.status===401||res.status===403||data?.msg==="Not logged in"){this.message="登录已过期，请重新登录后同步。";return}
                if(data?.msg==="Settings not found on server"){this.message="服务器没有已保存的设置。";return}
                if(!res.ok||!data||data.ok===false||(action==="save"&&data.ok!==true))throw Error();
                if(action==="load"){
                    if(!data.setting||typeof data.setting!=="object")throw Error();
                    this.setting=normalise(data.setting);
                }
                this.message=action==="load"?"已载入服务器设置。":"已保存到服务器。";
            }catch{this.message="同步失败，请检查服务状态后重试。本地设置已保留。"}
            finally{this.isProcessing=false}
        },
        restoreDisplay(){
            if(window.confirm("还原界面缩放、输入、帧率及音量设置？谱面和播放器设置会保留。")){
                Object.assign(prefs,defaults);this.message="已还原界面偏好。";
            }
        },
        async repairMetadata(){
            if(this.metadataBusy||!window.confirm("批量检查缺失作者或明显乱码的谱面？其他标题、难度、收藏与原 GP 文件不会改动。"))return;
            this.metadataBusy=true;this.message="正在重读原谱信息，曲库较大时可能需要一段时间。";
            try{
                const response=await fetch(baseURL+"/api/tabs/repair-metadata",{method:"POST",credentials:"include"});
                const result=await response.json();
                if(!response.ok||!result.ok)throw Error();
                this.message=`检查 ${result.scanned} 首，修复 ${result.repaired} 首，无法解析 ${result.failed} 首。`;
                status.refresh++;
            }catch{this.message="批量修复未完成，请重试。"}
            finally{this.metadataBusy=false}
        },
        chooseTheme(light:boolean){
            setBuiltinTheme(light?LIGHT_SKIN_ID:SKIN_DEFAULT_ID.browse);
        },
        compatibilityReason(reason:string){
            return ({metadata:"作者 / 标题可修复",analysis:"旧版解析或分析需更新",source:"源文件无法读取或解析",config:"曲库配置损坏，需人工恢复"} as Record<string,string>)[reason]||reason;
        },
        async scanCompatibility(){
            if(this.compatBusy)return;
            this.compatBusy=true;this.compatMessage="正在检查库内原谱，请稍候…";
            try{
                const response=await fetch(baseURL+"/api/tabs/check-compatibility",{method:"POST",credentials:"include"});
                const result=await response.json();
                if(!response.ok||!result.ok)throw Error();
                this.compatIssues=result.issues;this.compatSelected=this.compatIssues.filter(i=>i.repairable).map(i=>i.id);
                this.compatScanned=result.scanned;this.compatLoaded=true;
                this.compatMessage=`检查 ${result.scanned} 首，${result.issues.length} 首需要处理。`;
            }catch{this.compatMessage="检查未完成，请重试。"}
            finally{this.compatBusy=false}
        },
        async reimportSelected(){
            if(this.compatBusy||!this.compatSelected.length||!window.confirm("使用库内原谱重新解析所选曲目？收藏、手动难度、音频和原始谱面会保留。"))return;
            this.compatBusy=true;this.compatMessage="正在重新解析…";
            let repaired=0,failed=0;
            try{
                for(let offset=0;offset<this.compatSelected.length;offset+=100){
                    const response=await fetch(baseURL+"/api/tabs/reimport-compatibility",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids:this.compatSelected.slice(offset,offset+100)})});
                    const result=await response.json();
                    if(!response.ok||!result.ok)throw Error();
                    repaired+=result.repaired;failed+=result.failed;
                    const done=new Set(result.results.filter((r:any)=>r.ok).map((r:any)=>r.id));
                    this.compatIssues=this.compatIssues.filter(i=>!done.has(i.id));
                }
                this.compatSelected=this.compatIssues.filter(i=>i.repairable).map(i=>i.id);
                this.compatMessage=`重新解析完成：成功 ${repaired} 首，失败 ${failed} 首。`;status.refresh++;
            }catch{this.compatMessage=`已修复 ${repaired} 首，操作未全部完成；请重新检查。 `;status.refresh++}
            finally{this.compatBusy=false}
        },
        async replaceCompatibility(id:string,event:Event){
            const input=event.target as HTMLInputElement,file=input.files?.[0];input.value="";
            if(!file||this.compatBusy||!window.confirm("确认这是同一首曲目的原谱？旧谱文件和曲库资料会保留；不同版本的谱面可能需要重新对齐伴奏。"))return;
            this.compatBusy=true;this.compatMessage="正在校验替换谱面…";
            try{
                const body=new FormData();body.append("file",file);
                const response=await fetch(baseURL+"/api/tab/"+encodeURIComponent(id)+"/reimport-source",{method:"POST",credentials:"include",body});
                const result=await response.json();if(!response.ok||!result.ok)throw Error();
                this.compatIssues=this.compatIssues.filter(i=>i.id!==id);this.compatSelected=this.compatSelected.filter(i=>i!==id);
                this.compatMessage="已重新导入，原曲库记录与旧谱文件已保留。";status.refresh++;
            }catch{this.compatMessage="原谱不受支持或解析失败，旧记录未被替换。"}
            finally{this.compatBusy=false}
        },
        async checkUpdate(){
            if(this.updateBusy)return;
            this.updateBusy=true;this.updateMessage="正在检查 GitHub 正式版本…";this.updateVersion="";
            try{
                const result=await (window as any).myTabsNav.checkUpdate();
                this.updateVersion=result.available?result.version:"";
                this.updateMessage=result.available?`发现新版 v${result.version}`:"已是最新正式版本。";
            }catch{this.updateMessage="无法检查更新，请检查网络或稍后重试。"}
            finally{this.updateBusy=false}
        },
        async installUpdate(){
            if(this.updateBusy||!this.updateVersion||!window.confirm("下载并校验新版安装包？完成后将关闭 Mytabs 并打开安装向导，个人曲库保留。"))return;
            this.updateBusy=true;this.updateProgress=0;this.updateMessage="正在下载并校验安装包…";
            const bridge=(window as any).myTabsNav;
            const off=bridge.onUpdateProgress((percent:number)=>{this.updateProgress=percent});
            try{await bridge.installUpdate(this.updateVersion);this.updateMessage="已启动安装向导。"}
            catch{this.updateMessage="下载或校验失败，当前版本未改动，请重试。"}
            finally{off();this.updateBusy=false}
        },
        async loadTrash(){
            if(!this.trashAvailable || this.trashBusy)return;
            this.trashBusy=true;this.trashError="";
            try{
                const response=await timed(fetch(baseURL+"/api/trash",{credentials:"include"}));
                const result=await response.json();
                if(!response.ok || !result.ok || !Array.isArray(result.entries))throw Error();
                this.trashEntries=result.entries;this.trashLoaded=true;
            }catch{this.trashError="无法读取回收站，请重试。"}
            finally{this.trashBusy=false}
        },
        async trashAction(name?:string){
            if(this.trashBusy || !this.trashAvailable)return;
            if(!name && !window.confirm("永久清空回收站？此操作无法撤销。"))return;
            this.trashBusy=true;this.trashError="";this.message="";
            let success=false;
            try{
                const response=await timed(fetch(baseURL+"/api/trash"+(name?"/"+encodeURIComponent(name)+"/restore":""),{method:name?"POST":"DELETE",credentials:"include"}));
                if(response.status===409){this.trashError="已有同名谱面，无法恢复。请先处理曲库中的冲突。";return}
                const result=await response.json();
                if(!response.ok || !result.ok)throw Error();
                success=true;status.refresh++;this.message=name?"谱面已恢复。":"回收站已清空。";
            }catch{this.trashError="操作失败，请重试。"}
            finally{this.trashBusy=false;if(success)void this.loadTrash()}
        },
        async openDataFolder(){
            if(!this.dataFolderAvailable)return;
            try{await timed((window as any).myTabsNav.openDataFolder());this.message="已打开数据目录。"}
            catch{this.message="无法打开数据目录，请重试。"}
        },
        refreshLibrary(){status.refresh++;this.$router.push("/")}
    },
});
</script>


<template>
    <div class="osu-ui st" :style="{'--mobile-zoom':prefs.zoom}">
        <!-- 背景：与主浏览界面同一套连续渐变（Pulse 调色） -->
        <div class="st-bg" aria-hidden="true"></div>

        <PulseHeader :section="activeSection || 'empty'" @choose="searchQuery='';selectSection($event)" />
        <!-- 主区：与主浏览界面同样的左右双栏（左 50% / 右 48.8%） -->
        <main class="st-main">
            <!-- LEFT：设置分区导航（对应主浏览界面左栏：头部 + 搜索 + 行列表） -->
            <section class="st-left">
                <div class="st-head">
                    <div class="st-badge">设置</div>
                    <h1 class="st-title">设置</h1>
                    <div class="st-sub">更改 MyTabs 的行为与外观</div>
                    <div class="st-pills">
                        <span class="st-pill"><font-awesome-icon icon="sliders" /><em>{{ filteredMenu.length }} 个分区</em></span>
                        <span class="st-pill"><font-awesome-icon icon="circle-info" /><em>{{ currentLabel }}</em></span>
                    </div>
                </div>

                <div class="st-search">
                    <input v-model="searchQuery" type="text" placeholder="输入以搜索......" spellcheck="false" autocomplete="off" aria-label="搜索设置" />
                    <span class="st-search-go"><font-awesome-icon icon="magnifying-glass" /></span>
                </div>

                <nav class="st-nav">
                    <template v-for="m in filteredMenu" :key="m.key">
                        <button class="st-navrow" :class="{ active: activeSection === m.key }" type="button" @click="selectSection(m.key)">
                            <span class="st-navico"><font-awesome-icon :icon="m.icon" /></span>
                            <span class="st-navlabel">{{ m.label }}</span>
                        </button>
                    </template>
                    <div class="st-empty" v-if="filteredMenu.length === 0">没有找到匹配的设置</div>
                </nav>
            </section>

            <!-- RIGHT：设置项行（对应主浏览界面右栏：容器头部 + 行列表） -->
            <section class="st-right">
                <div class="st-right-head">
                    <h1>{{ currentLabel }}</h1>
                    <span>{{ currentSub }}</span>
                </div>

                <div class="st-rows" ref="rows">
                    <p v-if="storageError || status.saveFailed" role="alert">本地存储不可用，变更可能无法保留。</p>
                    <p v-else-if="message" class="st-hint" role="status">{{message}}</p>
                    <template v-if="activeSection==='graphics'">
                        <div class="st-group-title">窗口</div>
                        <button class="st-row action" v-if="desktop||fullscreenSupported" :disabled="modeBusy" @click="toggleDisplay">
                            <b>显示模式</b><i>{{full?'全屏':'窗口'}} · 点击切换</i>
                        </button>
                        <div v-else class="st-row"><b>显示模式</b><i>由浏览器管理</i></div>
                        <div class="st-row"><b>窗口分辨率</b><i>{{viewport}} · 随窗口变化</i></div>
                        <label class="st-row slider-row"><b>界面缩放</b><span class="st-slider">
                            <input type="range" min="0.8" max="1.25" step="0.05" v-model.number="prefs.zoom" />
                            <em>{{Math.round(prefs.zoom*100)}}%</em></span></label>
                        <div class="st-row"><b>屏幕缩放</b><i>{{ratio}} · 系统与浏览器</i></div>
                        <div class="st-group-title">渲染与动画</div>
                        <div class="st-row"><b>渲染器</b><i>由{{desktop?'桌面运行环境':'浏览器'}}自动管理</i></div>
                        <label class="st-row st-select"><b>频谱帧数限制</b><select v-model.number="prefs.orbitLimit">
                          <option v-for="v in [30,60,120,0]" :value="v" :key="v">{{v?v+' FPS':'跟随显示器'}}</option>
                        </select></label>
                        <div class="st-row"><b>线程模式</b><i>由运行环境自动调度</i></div>
                        <label class="st-row fps-switch"><b>显示帧率</b><i>界面刷新率</i><input class="st-toggle" type="checkbox" role="switch" v-model="prefs.showFps" aria-label="显示帧率"></label>
                    </template>

                    <!-- 游戏（MyTabs 谱面播放器设置） -->
                    <template v-else-if="activeSection==='gameplay'" >
                        <div class="st-group-title">Tab Player</div>
                        <label class="st-row st-select"><b>Style</b><select v-model="setting.scoreStyle"><option value="auto">Auto</option><option value="tab">Tab</option><option value="score">Score</option><option value="score-tab">Tab + Score</option><option value="horizontal-tab">滚动浏览（LiveGP）</option></select></label>
                        <label class="st-row st-select"><b>Tab/Score Color</b><select v-model="setting.scoreColor"><option value="light">Light</option><option value="dark">Dark</option></select></label>
                        <label class="st-row st-select"><b>Preferred Instrument</b><select v-model="setting.preferredInstrument"><option value="none">None</option><option value="bass">Bass</option><option value="guitar">Guitar</option><option value="ukulele">Ukulele · 尤克里里</option></select></label>
                        <label class="st-row st-select"><b>Tab/Score Display Scale</b><select v-model.number="setting.scale"><option v-for="v in scales" :key="v" :value="v">{{Number((v*100).toFixed(2))}}%</option></select></label>
                        <label class="st-row st-select"><b>Scroll</b><select v-model="setting.scrollMode"><option :value="ScrollMode.Smooth">Smooth Scroll</option><option :value="ScrollMode.Continuous">Scroll</option><option :value="ScrollMode.Off" v-if='setting.scoreStyle !== "horizontal-tab"'>Off</option></select></label>
                        <label class="st-row st-select"><b>Show Key Signature</b><select v-model="setting.showKeySignature"><option :value="true">Yes</option><option :value="false">No</option></select></label>
                        <label class="st-row st-select"><b>Auto-hide bottom toolbar</b><select v-model="setting.toolbarAutoHide"><option :value="false">No</option><option :value="true">Yes</option></select></label>
                    </template>

                    <!-- 用户界面 -->
                    <template v-else-if="activeSection === 'interface'">
                        <div class="st-group-title">Assists</div>
                        <label class="st-row st-select"><b>Tab Number Color</b><select v-model="setting.noteColor"><option value="none">No Color</option><option value="rocksmith">Rocksmith 2014 Color Scheme</option><option value="louis-bass-v">Louis' 5-string Bass Color Scheme</option></select></label>
                        <label class="st-row st-select"><b>Cursor Style</b><select v-model="setting.cursor"><option value="invisible">No Cursor</option><option value="animated">Cursor (Smooth)</option><option value="instant">Cursor (Instant)</option><option value="bar">Bar</option></select></label>
                        <div class="st-group-title">Tab List</div>
                        <label class="st-row st-select"><b>Group tabs by</b><select v-model="setting.groupMode"><option value="artist-song">Artist + Song</option><option value="artist">Artist only</option><option value="none">No grouping</option></select></label>
                    </template>

                    <!-- 在线 -->
                    <template v-else-if="activeSection === 'online'">
                        <div class="st-group-title">播放器设置同步</div>
                        <p v-if="demo" class="st-hint">演示模式仅支持本地设置。</p>
                        <div class="st-btns">
                            <button v-if="!demo" :disabled="isProcessing" @click="sync('load')">从服务器载入</button>
                            <button v-if="!demo" :disabled="isProcessing" @click="sync('save')">保存到服务器</button>
                            <button class="danger" :disabled="isProcessing" @click="sync('reset')">重置本地设置</button>
                        </div>
                    </template>
                    <template v-else-if="activeSection==='skins'">
                        <div class="st-group-title">主题</div>
                        <div class="theme-pair" role="group" aria-label="主题">
                            <button class="theme-choice dark" :aria-pressed="activeTheme==='pulse-violet'" @click="chooseTheme(false)"><span class="theme-sample"><i></i><i></i><i></i></span><b>暗</b><small>黑紫色 · 默认</small></button>
                            <button class="theme-choice light" :aria-pressed="activeTheme==='pulse-light'" @click="chooseTheme(true)"><span class="theme-sample"><i></i><i></i><i></i></span><b>亮</b><small>白紫色</small></button>
                        </div>
                        <div class="st-btns"><button @click="skinPanelOpen=true">管理浏览皮肤</button></div>
                    </template>
                    <template v-else-if="activeSection==='input'">
                        <label class="st-row fps-switch"><b>打字自动聚焦搜索</b><i>选谱页</i><input class="st-toggle" type="checkbox" role="switch" v-model="prefs.typeSearch"></label>
                        <div v-for="[key,action] in [['Ctrl + F','搜索谱面'],['↑ ↓','切换曲目'],['← →','切换难度'],['F2','随机选谱'],['Enter','打开谱面'],['Esc','返回或取消加载']]" class="st-row" :key="key"><b>{{key}}</b><i>{{action}}</i></div>
                    </template>
                    <template v-else-if="activeSection==='audio'">
                        <label class="st-row slider-row"><b>试听音量</b><span class="st-slider"><input type="range" min="0" max="100" v-model.number="prefs.previewVolume"><em>{{prefs.previewVolume}}%</em></span></label>
                        <label class="st-row slider-row"><b>界面音效音量</b><span class="st-slider"><input type="range" min="0" max="100" v-model.number="prefs.effectVolume"><em>{{prefs.effectVolume}}%</em></span></label>
                        <p class="st-hint">仅影响选谱页。界面音效总开关位于“界面效果”。</p>
                    </template>
                    <template v-else-if="activeSection==='maintenance'">
                        <div class="st-btns"><button v-if="!demo" @click="refreshLibrary">返回并刷新曲库</button><button @click="restoreDisplay">还原界面偏好</button><button v-if="dataFolderAvailable" @click="openDataFolder">打开数据目录</button></div>
                        <div v-if="trashAvailable" class="st-btns"><button :disabled="metadataBusy" @click="repairMetadata">{{metadataBusy?'正在修复…':'修复缺失作者 / 乱码'}}</button></div>
                        <section v-if="updateAvailable" class="trash-panel">
                            <div class="trash-top"><div><h3>软件更新</h3><p>当前版本 {{version}} · GitHub 正式版</p></div>
                                <div class="st-btns"><button :disabled="updateBusy" @click="checkUpdate">检查更新</button><button v-if="updateVersion" :disabled="updateBusy" @click="installUpdate">下载并安装 v{{updateVersion}}</button></div>
                            </div>
                            <p v-if="updateMessage" class="st-hint" role="status">{{updateMessage}} <span v-if="updateBusy && updateProgress">{{updateProgress}}%</span></p>
                            <progress v-if="updateBusy && updateProgress" :value="updateProgress" max="100" style="width:100%;accent-color:#b5a5ff"></progress>
                        </section>
                        <section v-if="trashAvailable" class="trash-panel">
                            <div class="trash-top"><div><h3>曲库兼容性检查</h3><p>筛选旧版 GP 解析、信息或源文件异常，原位重新导入，不重复建档。</p></div>
                                <div class="st-btns"><button :disabled="compatBusy || metadataBusy" @click="scanCompatibility">{{compatBusy?'处理中…':'检查曲库'}}</button><button :disabled="compatBusy || !compatSelected.length" @click="reimportSelected">重新解析 ({{compatSelected.length}})</button></div>
                            </div>
                            <p v-if="compatMessage" role="status" class="st-hint">{{compatMessage}}</p>
                            <div v-if="compatLoaded && compatIssues.some(i=>i.repairable)" class="st-btns"><button :disabled="compatBusy" @click="compatSelected=compatIssues.filter(i=>i.repairable).map(i=>i.id)">全选可修复</button><button :disabled="compatBusy" @click="compatSelected=[]">取消选择</button></div>
                            <div v-for="issue in compatIssues" :key="issue.id" class="trash-entry">
                                <input v-if="issue.repairable" v-model="compatSelected" type="checkbox" :value="issue.id" :disabled="compatBusy" :aria-label="issue.title" style="accent-color:#b5a5ff">
                                <div class="trash-meta"><strong>{{issue.title}}</strong><small>{{issue.artist}} · {{issue.reasons.map(compatibilityReason).join(' / ')}}</small></div>
                                <div v-if="!issue.repairable && issue.replaceable" class="st-btns"><button :disabled="compatBusy" @click="(($event.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()">选择原谱</button><input type="file" hidden accept=".gp,.gpx,.gp3,.gp4,.gp5,.musicxml,.capx" @change="replaceCompatibility(issue.id,$event)"></div>
                            </div>
                        </section>
                        <section v-if="trashAvailable" class="trash-panel">
                            <div class="trash-top">
                                <div><h3>回收站</h3><p>恢复已删除的谱面，或永久清除不再需要的文件。</p></div>
                                <div class="st-btns"><button :disabled="trashBusy" @click="loadTrash">刷新</button><button class="trash-danger" :disabled="trashBusy || !trashEntries.length" @click="trashAction()">清空回收站</button></div>
                            </div>
                            <p v-if="trashError" role="alert" class="trash-error">{{trashError}}</p>
                            <p v-if="trashBusy && !trashLoaded" class="trash-empty">正在读取…</p>
                            <p v-else-if="trashLoaded && !trashEntries.length" class="trash-empty">回收站为空</p>
                            <div v-for="entry in trashEntries" :key="entry.name" class="trash-entry">
                                <div class="trash-meta"><strong>{{entry.title}}</strong><small>{{entry.artist}} · {{new Date(entry.deletedAt).toLocaleString()}}</small></div>
                                <div class="st-btns"><button :disabled="trashBusy" @click="trashAction(entry.name)">恢复</button></div>
                            </div>
                        </section>
                    </template>
                    <template v-else-if="activeSection==='debug'">
                        <div class="st-row"><b>MyTabs</b><i>{{version}} · {{desktop?'桌面版':'浏览器版'}}</i></div>
                        <div class="st-row"><b>视口</b><i>{{viewport}} · {{ratio}}</i></div>
                        <div class="st-row"><b>系统动画</b><i>{{reduce?'减少动态效果':'正常'}}</i></div>
                        <div class="st-btns"><button @click="updateWindow">刷新诊断</button></div>
                    </template>
                </div>
            </section>
        </main>

        <!-- 底栏：与主浏览界面同一条深色横栏 + 粉色返回键 -->
        <footer class="st-bottom">
            <router-link to="/" class="ob-back"><span><font-awesome-icon icon="chevron-left" /><em>返回</em></span></router-link>
        </footer>

        <!-- 右下角 MyTabs 小球（与主浏览界面同一位置与造型，点击回到谱面浏览） -->
        <router-link to="/" class="st-orb" aria-label="返回谱面浏览">
            <span class="mt-surface"><span class="mt-disc"><b>MyTabs</b></span></span>
        </router-link>

        <SkinManager v-if="skinPanelOpen" kind="browse" @close="skinPanelOpen = false" />
    </div>
</template>

<style scoped lang="scss">
// ======================================================================
// Mytabs-lazer · 设置页 —— 版式与主浏览界面（Home.vue pulse）一致：
// 固定视口 + 768 设计单位缩放（--osu-zoom）、同款顶栏/底栏/小球、
// 左 50% 导航 + 右 48.8% 内容、Pulse 调色与斜切控件。
// ======================================================================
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

// ---------- 主区（左右双栏，与主浏览界面同比例） ----------
.st-main {
    position: relative;
    z-index: 5;
    flex: 1;
    min-height: 0;
    display: flex;
}

// 左栏：分区导航（对应主浏览界面左栏）
.st-left {
    width: 50%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 12px 43px 0 16px;
}
.st-head {
    position: relative;
    isolation: isolate;
    padding: 12px 50px 11px 1px;
    flex-shrink: 0;
    &::before {
        content: "";
        position: absolute;
        z-index: -1;
        inset: 0;
        background: linear-gradient(92deg, #30363bd9, #292d33ad);
        clip-path: polygon(0 0, 100% 0, calc(100% - 23px) 100%, 0 100%);
    }
}
.st-badge {
    display: block;
    width: fit-content;
    height: 15px;
    line-height: 15px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 8.5px;
    font-weight: 600;
    color: #12333a;
    background: linear-gradient(90deg, #cec6ff, #aa9cff);
}
.st-title {
    font: 500 23px/28px "Century Gothic", "Trebuchet MS", "Microsoft YaHei UI", sans-serif;
    margin: 7px 0 1px;
    letter-spacing: .2px;
    color: #fff;
}
.st-sub { font-size: 13.5px; line-height: 17px; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.st-pills {
    margin-top: 8px;
    display: flex;
    gap: 5px;
    .st-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 26px;
        padding: 0 10px;
        border-radius: 4px;
        background: #0d101b45;
        transform: skew(-10deg);
        svg, em { transform: skew(10deg); }
        svg { font-size: 10px; }
        em { font-style: normal; font-size: 11px; font-weight: 600; white-space: nowrap; }
    }
}

// 搜索框：与主浏览界面右上搜索容器同款（斜切深色 + 右端亮块）
.st-search {
    margin: 12px 0 0;
    height: 51px;
    flex-shrink: 0;
    display: flex;
    align-items: stretch;
    border-radius: 6px;
    background: #393454fc;
    transform: skewX(-10deg);
    transition: box-shadow .18s;
    &:focus-within { box-shadow: inset 0 -2px var(--aqua); }
    input {
        flex: 1;
        min-width: 0;
        background: transparent;
        border: 0;
        outline: none;
        color: #fff;
        font-size: 14px;
        padding: 0 14px;
        transform: skewX(10deg);
        caret-color: var(--aqua);
        &::placeholder { color: #c2cbce; }
    }
    .st-search-go {
        width: 48px;
        flex-shrink: 0;
        border-radius: 0 5px 5px 0;
        background: #53636b;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        transform: skewX(10deg);
    }
}

// 分区导航行：与主浏览界面列表行同款斜切卡片
.st-nav {
    margin-top: 12px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 2px 10px 22px 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
    scrollbar-width: thin;
    scrollbar-color: #ffffffe6 transparent;
}
.st-navrow {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    flex-shrink: 0;
    width: calc(100% - 24px);
    margin-left: 12px;
    padding: 0 40px 0 10px;
    border: 0;
    border-radius: 7px;
    background: linear-gradient(100deg, #211f2fc9, #363541a8);
    transform: skewX(-10deg);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition: translate .2s var(--ease), filter .15s;
    > * { transform: skewX(10deg); }
    &:hover { translate: -5px 0; filter: brightness(1.12); }
    &:active { translate: -2px 0; filter: brightness(1.2); }
    &.active {
        background: linear-gradient(100deg, color-mix(in srgb, #cec6ff 24%, #211f2f), #363541a8);
        box-shadow: inset 0 0 0 1px #cec6ff7a;
        &::before { content: ""; position: absolute; left: 0; top: 7px; bottom: 7px; width: 3px; border-radius: 2px; background: var(--aqua); transform: none; }
    }
    .st-navico {
        width: 26px; height: 26px; flex-shrink: 0;
        display: inline-flex; align-items: center; justify-content: center;
        border-radius: 6px; background: #ffffff14; color: var(--aqua); font-size: 12px;
    }
    .st-navlabel { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .st-navchev { position: absolute; right: 12px; font-size: 9px; color: #ffffff9a; transform: none; }
}
.st-children {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 0 3px 38px;
    .st-subrow {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 28px;
        padding: 0 12px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: #d6d9e6;
        font-size: 11px;
        text-align: left;
        cursor: pointer;
        .st-dot { width: 4px; height: 4px; border-radius: 50%; background: currentColor; opacity: .8; flex-shrink: 0; }
        &:hover { background: #ffffff10; color: #fff; }
        &.active { color: var(--aqua); background: #cec6ff14; }
    }
}
.st-empty { padding: 26px 12px; font-size: 11px; color: #c6cbd8; text-align: center; }

// 右栏：设置项行（对应主浏览界面右栏）
.st-right {
    width: 48.8%;
    min-width: 0;
    margin-left: auto;
    display: flex;
    flex-direction: column;
    padding: 10px 20px 0 2px;
}
.st-right-head {
    flex-shrink: 0;
    height: 51px;
    margin-top: 5px;
    border-radius: 6px;
    background: #393454fc;
    transform: skewX(-10deg);
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    h1 {
        transform: skewX(10deg);
        font-size: 16px;
        font-weight: 700;
        margin: 0;
        color: #fff;
        white-space: nowrap;
    }
    span {
        transform: skewX(10deg);
        font-size: 9.5px;
        color: #f7ee75;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
}
.st-rows {
    margin-top: 10px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 4px 26px 2px;
    display: flex;
    flex-direction: column;
    scrollbar-width: thin;
    scrollbar-color: #ffffffe6 transparent;
}
.st-group-title {
    margin: 12px 0 6px 12px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .4px;
    color: var(--aqua);
    &:first-child { margin-top: 2px; }
}

// 设置项行：与主浏览界面筛选组同款（斜切深条 + 浅色标签块 + 值）
.st-row {
    display: flex;
    align-items: stretch;
    min-height: 38px;
    flex-shrink: 0;
    margin-bottom: 5px;
    border-radius: 6px;
    background: #30343d;
    transform: skewX(-10deg);
    overflow: hidden;
    > * { transform: skewX(10deg); }
    b {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        padding: 0 12px;
        min-width: 110px;
        background: #4e5961;
        color: #fff;
        font-size: 10px;
        font-weight: 600;
    }
    i {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        padding: 0 12px;
        font-style: normal;
        font-size: 11px;
        color: #fff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    > svg { align-self: center; margin-right: 12px; font-size: 10px; color: #fff; opacity: .85; }
    &.slider-row { align-items: stretch; }
}
.st-slider {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px 0 10px;
    input[type="range"] {
        flex: 1;
        min-width: 0;
        appearance: none;
        -webkit-appearance: none;
        height: 6px;
        border-radius: 4px;
        background: linear-gradient(90deg, #4fbffe, #67f6ff 16%, #9afb7b 25%, #fef388 34%, #ff927d 44%, #ff75a5 52%, #bb79dc 63%, #675ed1 74%, #2f2c70 86%, #202023 96%);
        outline: none;
        cursor: pointer;
        &::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 22px;
            height: 18px;
            border-radius: 4px;
            background: #51c0ff;
            border: 1.5px solid #fff;
            box-shadow: 0 1px 4px #0008;
        }
    }
    em { font-style: normal; min-width: 38px; text-align: right; font-size: 12px; font-weight: 700; }
}
.st-toggle {
    margin-left: auto;
    align-self: center;
    margin-right: 14px;
    width: 44px;
    height: 22px;
    border-radius: 12px;
    background: #4e5961;
    position: relative;
    &::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; }
}
.st-warn {
    align-self: flex-start;
    margin: 0 0 5px 10px;
    padding: 8px 14px;
    border-radius: 6px;
    background: #fff38a;
    color: #3a3a20;
    font-size: 10px;
    font-weight: 600;
    transform: skewX(-10deg);
}
.st-select {
    position: relative;
    cursor: pointer;
    select {
        flex: 1;
        min-width: 0;
        appearance: none;
        -webkit-appearance: none;
        background: transparent;
        border: 0;
        outline: none;
        color: #fff;
        font-size: 11px;
        padding: 0 26px 0 12px;
        cursor: pointer;
        transform: skewX(10deg);
        option { background: #30343d; color: #fff; }
    }
    &::after {
        content: "▾";
        position: absolute;
        right: 12px;
        top: 50%;
        translate: 0 -50%;
        font-size: 10px;
        color: #fff;
        opacity: .8;
        pointer-events: none;
    }
}
.st-hint { margin: 4px 0 4px 12px; font-size: 10px; color: #c6cbd8; }
.st-btns {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    padding: 2px 0 0 10px;
    button {
        height: 38px;
        padding: 0 18px;
        border-radius: 7px;
        border: 1px solid #ffffff30;
        background: linear-gradient(100deg, #2f3a44, #414c58);
        color: #fff;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: translate .2s var(--ease), filter .15s;
        &:hover:not(:disabled) { translate: 0 -3px; filter: brightness(1.15); }
        &:active:not(:disabled) { translate: 0 1px; }
        &:disabled { opacity: .45; cursor: default; }
        &.danger { background: var(--mt-action); border-color: #ffffff80; }
    }
}
.st-placeholder {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 6px 0 0 10px;
    padding: 14px 16px;
    border-radius: 8px;
    background: linear-gradient(100deg, #211f2fc9, #363541a8);
    color: #d6d9e6;
    font-size: 11px;
    svg { color: var(--aqua); font-size: 13px; }
}

// ---------- 底栏（与 pulse Home.vue 一致） ----------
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

@media (prefers-reduced-motion: reduce) {
    .st, .st *, .st *::before, .st *::after { animation: none !important; transition: none !important; }
}

.st-row.action {width:100%;padding:0;border:0;cursor:pointer}
.st-row.action:hover,.fps-switch:hover {background:#3f515b}
.st-row.action i {color:var(--aqua)}
.st-row b {max-width:54%;min-width:min(110px,40%);overflow-wrap:anywhere}
.st-row select,.st-slider,.st-slider input {min-width:0;max-width:100%}
.st-btns {display:flex;flex-wrap:wrap;gap:8px}
.st-btns button{white-space:normal;min-height:34px;height:auto}
.fps-switch {cursor:pointer}
.fps-switch input.st-toggle {appearance:none;align-self:center;position:relative;border:0;background:#59636c;border-radius:14px;width:34px;height:18px;margin:0 14px;cursor:pointer;flex-shrink:0}
.fps-switch input.st-toggle::after {content:"";position:absolute;inset:3px auto auto 3px;width:12px;height:12px;border-radius:50%;background:white;transition:translate .18s}
.fps-switch input.st-toggle::before {display:none}
.fps-switch input.st-toggle:checked{background:#168a89}
.fps-switch input.st-toggle:checked::after {translate:16px 0}
.st-rows {padding-bottom:104px}
.st-row:focus-within {box-shadow:inset 0 0 0 2px var(--aqua)}
@media (max-height:620px),(max-aspect-ratio:6/5){
    .st-left {padding:6px 15px 0;width:38%}
    .st-head {display:none}
    .st-right {width:62%;padding:3px 10px 0 4px}
    .st-navrow {flex-shrink:0}
    .st-row b {white-space:normal}
    .st-row i {white-space:normal}
    .st-right-head {height:38px}
}
@media (max-aspect-ratio:9/10),(max-width:540px) {
    .st {zoom:var(--mobile-zoom,1)}
    .st-main {flex-direction:column}
    .st-left,.st-right {width:100%;padding:4px 10px}
    .st-left {max-height:36%;flex:0 0 auto}
    .st-right {min-height:0;flex:1}
    .st-head {display:none}
    .st-search {margin:0;height:38px;flex-shrink:0}
    .st-nav {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;margin:0;overflow-y:auto}
    .st-navrow {width:100%;margin:0;padding:0 5px;height:34px;gap:3px;font-size:11px}
    .st-navico {width:18px!important}
    .st-row,.st-row>* {transform:none}
    .st-row b,.st-row i {padding:4px 7px;white-space:normal}
    .st-orb {display:none}
    .st-rows {padding-bottom:12px}
    .st-bottom .ob-back {max-width:90%}
}
.st-navrow {flex-shrink:0}
.st-orb .mt-disc b {color:white}
.st-slider em {min-width:34px}
.st-select select {font-size:11px}
.st-row.slider-row .st-slider {align-self:stretch}

@media (prefers-reduced-motion:no-preference) {
    .st-left,.st-right {animation:settings-in .28s cubic-bezier(.2,.78,.26,1) backwards}
    .st-right {animation-delay:35ms}
    .st-row {transition:background-color .16s ease-out}
}
@keyframes settings-in {from {opacity:0;transform:translate3d(0,9px,0)}}

.trash-panel{margin-top:24px;padding:18px;border:1px solid rgba(180,160,255,.19);border-radius:14px;background:rgba(20,17,32,.28)}
.trash-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.trash-top h3{font-size:17px;margin:0 0 5px}.trash-top p{font-size:12px;opacity:.75;margin:0}
.trash-entry{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid rgba(180,160,255,.15)}
.trash-meta{display:flex;flex-direction:column;gap:3px;overflow:hidden;min-width:0}
.trash-meta strong,.trash-meta small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.trash-meta small{opacity:.66;font-size:11px}.trash-empty{opacity:.65;text-align:center;padding:12px}.trash-error{color:#ff94ae}.trash-danger{color:#ff94ae}
.trash-panel button:disabled{opacity:.4;cursor:not-allowed}
.theme-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0 18px}
.theme-choice{display:grid;gap:7px;padding:12px;border-radius:16px;border:2px solid var(--sk-border);text-align:left;color:var(--sk-text);background:var(--sk-surface);cursor:pointer;transition:border-color .18s,transform .18s}
.theme-choice:hover{transform:translateY(-2px)}.theme-choice[aria-pressed=true]{border-color:var(--sk-accent);box-shadow:0 0 0 1px var(--sk-accent)}
.theme-choice b{font-size:17px}.theme-choice small{color:var(--sk-muted)}
.theme-sample{display:grid;gap:5px;aspect-ratio:2.5;padding:12px;border-radius:10px;background:#211c37}.theme-sample i{display:block;border-radius:6px;height:8px;background:#504578}.theme-sample i:first-child{background:#b5a5ff;width:70%}.theme-sample i:last-child{width:84%}
.theme-choice.light .theme-sample{background:#f2eefb;border:1px solid #d9d0ea}.theme-choice.light .theme-sample i{background:#dccff1}.theme-choice.light .theme-sample i:first-child{background:#7653c7}
</style>
