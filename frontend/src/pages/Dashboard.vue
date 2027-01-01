<script>
import { defineComponent } from "vue";
import ScoreEntry from "./ScoreEntry.vue";
import PulseHeader from "./PulseHeader.vue";
import {prefs,status,session} from "./pulse.ts";
export default defineComponent({
    components:{PulseHeader,ScoreEntry},
    data() {
        return {prefs,status,fps:0,checking:false,
            fixedNavbar: false,
            canGoBack: false,
        };
    },
    mounted(){
        this.updateCanGoBack();
        this.measure();
        this._importOff=window.myTabsImporter?.onDone?.(()=>{status.refresh++});
    },
    beforeUnmount(){cancelAnimationFrame(this._frame);this._importOff?.()},
    computed:{
        fullscreen(){return this.$route.meta.fullscreen},
        blocked(){return status.authError && ["home","settings","compose"].includes(this.$route.name)}
    },
    watch:{
        $route(){this.fixedNavbar=false;this.updateCanGoBack()},
        "prefs.showFps"(){this.measure()}
    },
    methods:{
        async retry(){
            this.checking=true;
            try{
                const user=await session();
                if(!user){await this.$router.replace("/login");return}
                status.user=user.name||user.email||"";
                status.userKey=String(user.id??user.email??"");
                status.authError=false;
            }catch{status.authError=true}
            finally{this.checking=false}
        },
        measure(){
            cancelAnimationFrame(this._frame);
            this.fps=0;
            if(!prefs.showFps)return;
            let start=performance.now(),n=0;
            const step=t=>{
                if(t-start>2000){n=0;start=t}
                n++;
                if(t-start>=500){this.fps=Math.round(n*1000/(t-start));start=t;n=0}
                this._frame=requestAnimationFrame(step);
            };
            this._frame=requestAnimationFrame(step);
        },
        updateCanGoBack() {
            const nav = window.myTabsNav;
            if (nav && nav.canGoBack) {
                this.canGoBack = nav.canGoBack();
                return;
            }
            const s = window.history.state;
            this.canGoBack = (s && typeof s === "object" && "back" in s)
                ? !!s.back
                : window.history.length > 1;
        },
        goBack() {
            if(!this.canGoBack){this.$router.push("/");return}
            const nav = window.myTabsNav;
            if (nav && nav.goBack) {
                nav.goBack();
                return;
            }
            if (this.canGoBack) {
                window.history.back();
            }
        },
        onSetFixedHeader(val) {
            this.fixedNavbar = val;
        },
    },
});
</script>

<template>
    <div :class='{ "fixed-navbar": fixedNavbar && !fullscreen, "is-fullscreen": fullscreen, "osu-ui": true }'>
        <ScoreEntry />
        <PulseHeader class="scale-header" v-if="!fullscreen" back @back="goBack" />
        <output v-if="prefs.showFps" class="pulse-fps">{{ fps || '…' }} FPS</output>
        <section v-if="blocked" class="session-warning" role="alert">
            无法确认登录状态，请检查本地服务。
            <button :disabled="checking" @click="retry">{{checking?"正在检查…":"重试"}}</button>
        </section>
        <router-view v-else v-slot="{Component, route}">
            <KeepAlive include="PulseHome">
                <component :is="Component" :key="route.name==='home' ? 'home:'+status.userKey : route.name==='settings'?'settings':route.fullPath"
                  @setFixedHeader="onSetFixedHeader" />
            </KeepAlive>
        </router-view>
    </div>
</template>
<style scoped>
.fixed-navbar {padding-top:calc(40px * var(--pulse-zoom,1))}
.fixed-navbar .pulse-header {position:fixed;inset:0 0 auto;z-index:1000}
.is-fullscreen {min-height:100vh;background:#30373b}
.pulse-fps {position:fixed;bottom:6px;right:7px;pointer-events:none;z-index:2000;padding:3px 6px;border-radius:4px;color:#a4ffd9;background:#14101cba;font:bold 12px monospace}
.session-warning {display:grid;justify-items:center;align-content:center;gap:18px;height:100vh;color:white}
.session-warning button{border:0;border-radius:17px;padding:6px 22px;background:#8af5fa}
</style>
