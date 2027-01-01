<script setup lang="ts">
import {ref} from "vue";
import Tuner from "../components/Tuner.vue";
const tuning=ref(false);
import {status} from "./pulse.ts";
defineProps<{back?:boolean;section?:string}>();
const emit=defineEmits(["back","choose","tune"]);
</script>
<template>
    <header class="pulse-header osu-topbar">
        <nav aria-label="主要导航">
            <button v-if="back" type="button" title="返回上一级" @click="$emit('back')"><font-awesome-icon icon="chevron-left"/></button>
            <router-link to="/settings" @click="section && emit('choose','graphics')" title="设置" aria-label="设置" class="ot-icon" :class="{chosen:$route.name==='settings'}"><font-awesome-icon icon="gear"/></router-link>
            <router-link to="/" title="我的谱面" aria-label="我的谱面" class="ot-icon ot-home add-tab"><font-awesome-icon icon="house"/><span>我的谱面</span></router-link>
            <router-link to="/new-tab" title="导入谱面" class="ot-icon add-tab"><font-awesome-icon icon="plus"/><span>导入谱面</span></router-link>
            <router-link to="/compose" title="创作谱面" class="ot-icon add-tab"><b aria-hidden="true">✎</b><span>创作谱面</span></router-link>
            <button title="调音器" aria-label="调音器" @click="emit('tune');tuning=true">♮ <span>调音器</span></button>
        </nav>
        <nav aria-label="偏好和用户">
            <router-link to="/settings?section=skins" @click="section && emit('choose','skins')" title="皮肤" aria-label="皮肤" class="ot-icon"><font-awesome-icon icon="palette"/></router-link>
            <router-link to="/settings?section=audio" @click="section && emit('choose','audio')" title="音频" aria-label="音频" class="ot-icon"><font-awesome-icon icon="headphones"/></router-link>
            <router-link to="/settings?section=online" @click="section && emit('choose','online')" title="同步设置" class="ot-icon account"><font-awesome-icon icon="user"/><span>{{status.user || "同步设置"}}</span></router-link>
        </nav>
        <Tuner v-if="tuning" @close="tuning=false"/>
    </header>
</template>
<style scoped>
header.pulse-header.osu-topbar {position:relative;z-index:100;font:400 16px/1.5 var(--osu-font,system-ui);flex-wrap:nowrap;display:flex;align-items:center;justify-content:space-between;flex:0 0 40px;height:40px;padding:0 10px;background:#1c1931;color:white;box-shadow:0 1px 4px #130e213d}
.pulse-header.scale-header{zoom:var(--pulse-zoom,1)}
nav {display:flex;height:100%;align-items:center}
header.pulse-header nav :is(a,button){display:flex;align-items:center;justify-content:center;gap:8px;width:auto;min-width:40px;height:100%;padding:0 10px;color:#fff;background:none;border:0;font-size:16px;text-decoration:none;transition:background .18s,color .18s}
header.pulse-header nav :is(a,button):is(:hover,:focus-visible,.chosen,.add-tab.router-link-exact-active){color:#d1c9ff;background:#ffffff0d;box-shadow:inset 0 -2px currentColor}
header.pulse-header .ot-icon.active{background:transparent}
header.pulse-header .ot-icon.active::after{display:none}
nav .add-tab svg{width:1em;height:1em}
nav span{font-size:12px;max-width:150px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.account{border-left:1px solid #ffffff40!important}
@media(max-width:650px),(max-aspect-ratio:1/1){nav span{display:none}header.pulse-header nav :is(a,button){min-width:30px;padding:0 6px}}
</style>
