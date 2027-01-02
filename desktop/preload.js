// 桌面版快捷键（只在窗口获得焦点时才会收到 DOM 键盘事件）+ 网址导入桥 / 导航桥
const { ipcRenderer, contextBridge } = require("electron");

// 「还能不能返回上一级」的唯一判据。
// Vue Router 4 会把上一位置写进 history.state.back；到最底层时它是 null。
// 不能用 history.length > 1：SPA 里退回首页后 length 不会减少，Esc 会继续乱跳。
function navCanGoBack() {
    const s = window.history.state;
    if (s && typeof s === "object" && "back" in s) {
        return !!s.back;
    }
    return window.history.length > 1;
}

function navGoBack() {
    if (navCanGoBack()) {
        window.history.back();
    }
}

const zoomSteps=Object.freeze([50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200]);
contextBridge.exposeInMainWorld("myTabsNav", {
    zoomSteps,
    selectZoom(percent) {
        const page=document.querySelector(".score-page");
        if (!page || page.inert || !zoomSteps.includes(percent)) return;
        if (zoomSession && zoomSession.page!==page) endScoreZoom();
        const state=zoomSession || beginScoreZoom(page);
        state.delta=0;
        applyScoreZoom(state,percent);
    },
    goBack: navGoBack,
    canGoBack: navCanGoBack,
    display: value => ipcRenderer.invoke("pulse:display",value),
    openDataFolder: () => ipcRenderer.invoke("mytabs:open-data-folder"),
    checkUpdate: () => ipcRenderer.invoke("mytabs:check-update"),
    installUpdate: version => ipcRenderer.invoke("mytabs:install-update",version),
    onUpdateProgress(callback) {
        const listener=(_event,percent)=>callback(percent);
        ipcRenderer.on("mytabs:update-progress",listener);
        return ()=>ipcRenderer.removeListener("mytabs:update-progress",listener);
    },
    onClosing(callback) {
        const close = () => callback();
        ipcRenderer.on("mytabs:closing",close);
        return () => ipcRenderer.removeListener("mytabs:closing",close);
    },
    finishExit: () => ipcRenderer.send("mytabs:finish-exit"),
});

// 给 Vue 页面用的最小 API，保持 contextIsolation，不暴露 ipcRenderer 本身
// Page zoom belongs to the mounted score, never to the library or editor.
let zoomSession = null;
function endScoreZoom(restore = true) {
    const state = zoomSession;
    if (!state) return;
    zoomSession = null;
    state.observer.disconnect();
    cancelAnimationFrame(state.frame);
    clearTimeout(state.timer);
    state.hint.remove();
    if (restore) ipcRenderer.send('score-zoom:set', state.original);
}

function beginScoreZoom(page) {
    const current = ipcRenderer.sendSync('score-zoom:get');
    const original=zoomSteps.includes(Math.round(current*100)) ? Math.round(current*100)/100 : 1;
    const hint = document.createElement("output");
    hint.style.cssText = "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:6px 15px;border-radius:22px;background:#18232fea;color:#efffff;font:600 14px system-ui;opacity:0;transition:opacity .14s";
    document.body.appendChild(hint);
    const observer = new MutationObserver(() => {
        if (!page.isConnected && zoomSession?.page === page) endScoreZoom();
    });
    // Watch the route's ancestry, not the changing notes or playback cursor.
    for (let node = page.parentNode; node; node = node.parentNode) {
        observer.observe(node, { childList:true });
    }
    return zoomSession = {page,original,observer,hint,percent:Math.round(original*100),
        frame:0,timer:0,delta:0,last:-Infinity};
}

window.addEventListener("wheel", e => {
    if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !e.deltaY || e.defaultPrevented) return;
    const page = document.querySelector(".score-page");
    if (!page || !page.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    if (page.inert) return;
    if (zoomSession && zoomSession.page !== page) endScoreZoom();
    const state = zoomSession || beginScoreZoom(page);
    if (e.timeStamp-state.last > 200 || state.delta*e.deltaY < 0) state.delta=0;
    state.last=e.timeStamp;
    state.delta += e.deltaMode === 0 ? e.deltaY : Math.sign(e.deltaY)*100;
    // One normal wheel notch, or a group of small precision touchpad deltas.
    if (Math.abs(state.delta)<40) return;
    const steps=Math.max(1,Math.round(Math.abs(state.delta)/100));
    const index=zoomSteps.indexOf(state.percent)-Math.sign(state.delta)*steps;
    state.delta=0;
    applyScoreZoom(state,zoomSteps[Math.max(0,Math.min(zoomSteps.length-1,index))]);
}, {capture:true, passive:false});
function applyScoreZoom(state,percent) {
    const page=state.page;
    state.percent=percent;
    if (state.frame) return;
    state.frame=requestAnimationFrame(()=>{
        state.frame=0;
        if (zoomSession!==state || !page.isConnected) return;
        ipcRenderer.send('score-zoom:set', state.percent/100);
        page.dispatchEvent(new CustomEvent("score-zoom",{detail:state.percent}));
        state.hint.textContent=state.percent+"%";
        state.hint.style.opacity="1";
        clearTimeout(state.timer);
        state.timer=setTimeout(()=>state.hint.style.opacity="0",850);
    });
}
window.addEventListener("pagehide",()=>endScoreZoom());

function isTyping(el) {
    if (!el) {
        return false;
    }
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function focusSearch() {
    const input = document.querySelector('input[aria-label="Search tabs"]');
    if (input) {
        input.focus();
        input.select();
        return true;
    }
    return false;
}

window.addEventListener(
    "keydown",
    (e) => {
        if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && (e.code==="Digit0" || e.code==="Numpad0") && document.querySelector(".score-page")) {
            e.preventDefault();
            if (zoomSession) applyScoreZoom(zoomSession,100);
            else ipcRenderer.send("zoom-reset");
            return;
        }
        if (e.repeat || isTyping(e.target) || document.querySelector("dialog[open]")) {
            return;
        }

        // The browser page owns Escape for its menu and Ctrl+F for search.
        if (document.querySelector(".ss.pulse, .stage-loading") &&
            (e.key === "Escape" || (e.ctrlKey && e.code === "KeyF"))) return;
        // Esc：返回上一级；已经到最底层时什么都不做（与导航栏 Back 按钮同一函数）
        if (e.key === "Escape" && document.querySelector(".score-page")) return;
        if (e.key === "Escape" && !e.defaultPrevented) {
            if (navCanGoBack()) {
                e.preventDefault();
                navGoBack();
            }
            return;
        }

        // C 组：文件与窗口
        if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
            if (e.code === "KeyO") {
                e.preventDefault();
                window.location.assign("/new-tab");
                return;
            }
            if (e.code === "KeyF") {
                e.preventDefault();
                if (!focusSearch()) {
                    window.location.assign("/");
                    setTimeout(focusSearch, 800);
                }
                return;
            }
            if (e.code === "Digit0") {
                e.preventDefault();
                endScoreZoom(false);
                ipcRenderer.send("zoom-reset");
                return;
            }
        }

        // F：全屏（避开输入框与组合键）
        if (e.code === "KeyF" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
            e.preventDefault();
            ipcRenderer.send("toggle-fullscreen");
        }
    },
    { capture: true },
);
