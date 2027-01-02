import { createRouter, createWebHistory, RouteRecordRaw } from "vue-router";

import Layout from "./layouts/Layout.vue";
import Dashboard from "./pages/Dashboard.vue";
import Home from "./pages/Home.vue";
import Register from "./pages/Register.vue";
import Login from "./pages/Login.vue";
import TabConfig from "./pages/TabConfig.vue";
import Settings from "./pages/Settings.vue";
import TabNew from "./pages/TabNew.vue";

import {session,status,playerModule as Tab} from "./pages/pulse.ts";
import {applySkinToDocument} from "./skins";
const TabEditor = () => import("./pages/TabEditor.vue");

const routes: RouteRecordRaw[] = [
    {
        path: "/empty",
        component: Layout,
        children: [
            {
                path: "",
                component: Dashboard,
                children: [
                    {
                        name: "home",
                        path: "/",
                        component: Home,
                        meta: { hideFooter: true, fullscreen: true },
                    },
                    {
                        path: "/tab/:id/edit/info",
                        component: TabConfig,
                    },
                    {
                        path: "/tab/:id/edit/audio",
                        component: TabConfig,
                    },
                    {
                        path: "/tab/:id/edit/tab-file",
                        component: TabConfig,
                    },
                    {
                        path: "/tab/:id/edit/score",
                        component: TabEditor,
                    },
                    {
                        name: "compose",
                        meta: { hideFooter: true, fullscreen: true },
                        path: "/compose/:id?",
                        component: () => import("./pages/Compose.vue"),
                    },
                    {
                        name: "tabNew",
                        path: "/new-tab",
                        component: TabNew,
                        meta: { hideFooter: true, fullscreen: true },
                    },
                    {
                        name: "tab",
                        path: "/tab/:id",
                        component: Tab,
                        meta: { hideFooter: true, fullscreen: true },
                    },
                    {
                        name: "settings",
                        path: "/settings",
                        component: Settings,
                        meta: { hideFooter: true, fullscreen: true },
                    },
                ],
            },
            {
                name: "register",
                path: "/register",
                component: Register,
            },
            {
                name: "login",
                path: "/login",
                component: Login,
            },
        ],
    },
];

export const router = createRouter({
    linkActiveClass: "active",
    history: createWebHistory(),
    routes,
});
router.afterEach((to,_from,failure)=>{
    if(!failure)applySkinToDocument(to.name==="tab"?"score":"browse");
});

// Demo mode navigation guard
router.beforeEach((to, from, next) => {
    if (window.isDemo === true) {
        // Allow access to Settings, Tab pages, and Register (setup) page only
        const isTabPage = to.path.startsWith("/tab/");
        const isSettingsPage = to.path === "/settings";
        const isRegisterPage = to.path === "/register";

        if (!isTabPage && !isSettingsPage && !isRegisterPage) {
            // Redirect to demo tab
            next("/tab/1?audio=youtube-VuKSlOT__9s&track=2");
        } else {
            next();
        }
    } else {
        next();
    }
});

// Check the session before mounting either protected screen. A failed check
// is distinct from a signed-out user, so an offline request can be retried.
router.beforeEach(async (to, from) => {
    if (window.isDemo || !["home","settings","compose"].includes(String(to.name))) return;
    try {
        const user=await session();
        status.authError=false;
        status.user=user?.name || user?.email || "";
        status.userKey=String(user?.id ?? user?.email ?? "");
        if(!user) return {name:"login",query:{next:to.fullPath},replace:true};
    } catch { status.authError=true; }
});
router.afterEach((to,from,failure)=>{
    if(!failure && to.name==="home" && from.params.id) status.focusTab=String(from.params.id);
    if(!failure && (from.name==="tabNew" || from.path.includes("/edit/"))) status.refresh++;
});
