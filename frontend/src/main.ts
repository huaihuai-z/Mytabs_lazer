import { createApp } from "vue";

import App from "./App.vue";
import { FontAwesomeIcon } from "./icon.ts";

// @ts-ignore No idea
import { createBootstrap } from "bootstrap-vue-next";

// Dependencies
import { router } from "./router.ts";
import { i18n } from "./i18n.ts";

// CSS
import "./styles/main.scss";
import "./styles/osu.scss";

const app = createApp(App);
app.use(router);
app.use(i18n);
app.use(createBootstrap());
app.component("FontAwesomeIcon", FontAwesomeIcon);
app.mount("#app");

function checkMobile() {
    if (window.innerWidth <= 768) {
        document.documentElement.classList.add("mobile");
        document.documentElement.classList.remove("desktop");
    } else {
        document.documentElement.classList.remove("mobile");
        document.documentElement.classList.add("desktop");
    }
}
window.addEventListener("resize", checkMobile);
checkMobile();

// osu!lazer 的缩放规则：整块 UI 按 768 设计高度等比缩放（DEFAULT_TARGET_DRAW_SIZE 1024×768）。
// 窗口越高字越大；选曲页 .ss 用 768px 排版 + zoom 精确复刻该行为。
function applyOsuZoom() {
    const zoom = Math.max(0.7, window.innerHeight / 768);
    document.documentElement.style.setProperty("--osu-zoom", zoom.toFixed(4));
}
window.addEventListener("resize", applyOsuZoom);
applyOsuZoom();

// HMR is not working properly with AlphaTab, so we do a full reload on update
if (import.meta.hot) {
    import.meta.hot.on("vite:afterUpdate", () => {
        console.log("Hot update - reloading page to reset AlphaTab");

        // tab page only
        const isTabPage = window.location.pathname.startsWith("/tab/") &&
            window.location.pathname.split("/").length === 3;
        if (isTabPage) {
            window.location.reload();
        }
    });
}
