// MyTabs 独立桌面播放器
// 启动本地后端（Deno 单文件服务），再用自己的窗口打开它，不需要浏览器、不需要账号。
const { app, BrowserWindow, dialog, shell, ipcMain, session } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");
const token = require("node:crypto").randomBytes(32).toString("hex");

if (process.env.MYTABS_SMOKE === "1" && process.env.MYTABS_TEST_PROFILE) {
    app.setPath("userData", process.env.MYTABS_TEST_PROFILE);
    fs.writeFileSync(path.join(app.getPath("userData"), "main.started"), "started");
}
const PORT = Number(process.env.MYTABS_PORT || 47778);
const BASE = `http://127.0.0.1:${PORT}`;

let backend = null;
let sfServer = null;

function soundfontPath() {
    const cfg = path.join(app.getPath("userData"), "soundfont.txt");
    try {
        const lines = fs
            .readFileSync(cfg, "utf8")
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter((s) => s && !s.startsWith("#"));
        for (const p of lines) {
            if (path.isAbsolute(p) && /\.sf2$/i.test(p) && fs.statSync(p).isFile()) {
                return p;
            }
        }
    } catch {
        // 没配置就用默认
    }
    return null;
}

function startSoundfontServer(file) {
    return new Promise((resolve) => {
        const srv = http.createServer((req, res) => {
            if(req.url!=="/"+token || req.headers.origin!==BASE) {res.writeHead(403).end();return;}
            let stat;
            try {
                stat = fs.statSync(file);
            } catch {
                res.writeHead(404).end();
                return;
            }

            res.writeHead(200, {
                "Content-Type": "application/octet-stream",
                "Content-Length": stat.size,
                "Accept-Ranges": "none",
                "Access-Control-Allow-Origin": BASE,
                // 148 MB 的音源每换一首歌都会重新拉一次；加上缓存让渲染进程复用同一份
                "Cache-Control": "public, max-age=86400",
                ETag: `"sf-${stat.size}-${Math.floor(stat.mtimeMs)}"`,
            });
            fs.createReadStream(file).on("error",()=>res.destroy()).pipe(res);
        });
        srv.on("error", () => resolve(null));
        srv.listen(0, "127.0.0.1", () => resolve(srv));
    });
}

function findBackend() {
    const cwd=path.join(process.resourcesPath,"backend");
    const exe=path.join(cwd,"mytabs-server.exe");
    return fs.existsSync(exe) ? {exe,cwd} : null;
}

function ping(timeout = 1200) {
    return new Promise((resolve) => {
        const req = http.get(BASE,{headers:{"X-MyTabs-Session":token}}, (res) => {
            res.resume();
            resolve(res.headers["x-mytabs-ready"] === "1");
        });
        req.on("error", () => resolve(false));
        req.setTimeout(timeout, () => {
            req.destroy();
            resolve(false);
        });
    });
}

async function waitServer(timeoutMs = 40000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await ping()) {
            return;
        }
        await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error("播放器服务启动超时");
}

app.whenReady().then(async () => {
    if (!app.requestSingleInstanceLock()) { app.quit(); return; }
    session.defaultSession.webRequest.onBeforeSendHeaders((details,done)=>{
        const u=new URL(details.url);
        if(u.origin===BASE||u.origin===BASE.replace("http:","ws:"))
            details.requestHeaders["X-MyTabs-Session"]=token;
        done({requestHeaders:details.requestHeaders});
    });
    {
        const found = findBackend();

        if (!found) {
            dialog.showErrorBox("MyTabs", "找不到后端 mytabs-server.exe，请把 backend 目录放在程序旁。");
            app.quit();
            return;
        }

        const env = {
            ...process.env,
            MYTABS_SESSION:token,
            MYTABS_LAUNCH_BROWSER: "false",
            MYTABS_PORT: String(PORT),
            MYTABS_HOST: "127.0.0.1",
            DATA_DIR: path.join(app.getPath("userData"), "data"),
        };

        backend = spawn(found.exe, [], {
            cwd: found.cwd,
            windowsHide: true,
            stdio: ["ignore","pipe","ignore"],
            env,
        });
    }

    backend.once("error", (error) => {
        dialog.showErrorBox("MyTabs Pulse", error.message);
        app.quit();
    });
    try {
        await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error("Backend startup timeout")),40000);
            let log="";
            backend.stdout.on("data",chunk=>{
                log=(log+chunk.toString()).slice(-4096);
                if(log.includes("Server running on "+BASE)){clearTimeout(timer);resolve();}
            });
            backend.once("exit",()=>{clearTimeout(timer);reject(Error("Backend unavailable. Check the local port."));});
        });
        await waitServer();
    } catch (e) {
        dialog.showErrorBox("MyTabs", `播放器服务启动失败：${e.message}`);
        app.quit();
        return;
    }

    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 900,
        minHeight: 600,
        show: process.env.MYTABS_SMOKE!=="1",
        fullscreen: process.env.MYTABS_SMOKE!=="1", // 与 osu!lazer 一致，默认全屏启动
        title: "MyTabs Pulse",
        backgroundColor: "#1c1931",
        autoHideMenuBar: true,
        webPreferences: {
            sandbox:true,
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, "preload.js"),
        },
    });

    // 音源覆盖：把 /soundfont/* 重定向到磁盘上的高保真 SF2
    try {
        const sfFile = soundfontPath();

        if (sfFile) {
            sfServer = await startSoundfontServer(sfFile);
            if (sfServer) {
                const sfUrl = `http://127.0.0.1:${sfServer.address().port}/${token}`;
                session.defaultSession.webRequest.onBeforeRequest(
                    { urls: [`${BASE}/soundfont/*`] },
                    (details, callback) => {

                        callback({ redirectURL: sfUrl });
                    }
                );


            }
        }
    } catch (e) {

    }

    win.setMenuBarVisibility(false);

    ipcMain.on("toggle-fullscreen", () => {
        win.setFullScreen(!win.isFullScreen());
    });

    ipcMain.on("score-zoom:get", event => {
        event.returnValue = !win.isDestroyed() && event.sender === win.webContents ? event.sender.getZoomFactor() : 1;
    });
    ipcMain.on("score-zoom:set", (event, factor) => {
        if (!win.isDestroyed() && event.sender === win.webContents && Number.isFinite(factor) && [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200].some(percent=>percent/100===factor))
            event.sender.setZoomFactor(factor);
    });
    ipcMain.on("zoom-reset", () => {
        win.webContents.setZoomLevel(0);
    });

    // Let the local library finish its exit transition. Do not intercept editors.
    let closing = false, closeTimer = null;
    function isLibrary() {
        if (win.isDestroyed() || win.webContents.isDestroyed()) return false;
        try {
            const url = new URL(win.webContents.getURL());
            return url.origin === BASE && url.pathname === "/";
        } catch { return false; }
    }
    function finishExit() {
        clearTimeout(closeTimer);
        if (!isLibrary()) return;
        closing = true;
        win.close();
    }
    function handleExit(event) {
        if (isLibrary() && event.sender === win.webContents &&
            event.senderFrame === win.webContents.mainFrame) finishExit();
    }
    ipcMain.on("mytabs:finish-exit",handleExit);
    win.on("close", (event) => {
        if (closing || !isLibrary() || win.webContents.isLoadingMainFrame()) return;
        event.preventDefault();
        if (closeTimer) return;
        win.webContents.send("mytabs:closing");
        closeTimer = setTimeout(finishExit, 1800);
    });
    win.once("closed", () => {
        clearTimeout(closeTimer);
        ipcMain.removeListener("mytabs:finish-exit",handleExit);
    });

    ipcMain.handle("pulse:display", (event, value) => {
        if (win.isDestroyed() || event.sender !== win.webContents ||
            event.senderFrame !== win.webContents.mainFrame ||
            new URL(event.senderFrame.url).origin !== BASE) throw Error("无效窗口");
        if (typeof value === "boolean") win.setFullScreen(value);
        return win.isFullScreen();
    });
    win.once("closed",()=>ipcMain.removeHandler("pulse:display"));
    win.webContents.on("will-navigate",(event,url)=>{
        if(new URL(url).origin!==BASE)event.preventDefault();
    });
    win.webContents.setWindowOpenHandler(({url})=>{
        const u=new URL(url);
        if(u.origin===BASE)void win.loadURL(url);
        else if(u.protocol==="https:")void shell.openExternal(url);
        return {action:"deny"};
    });
    if(process.env.MYTABS_SMOKE==="1"){
        win.webContents.once("did-finish-load",async ()=>{
            try {
                const ready=await win.webContents.executeJavaScript(
                    "(async()=>{const r=await fetch('/api/tabs');return !!window.myTabsNav && r.ok && (await r.json()).ok})()");
                process.exitCode=ready?0:1;
                if(ready)fs.writeFileSync(path.join(app.getPath("userData"),"smoke.ok"),"ready");
            } catch {process.exitCode=1;} finally {app.quit();}
        });
    }
    await win.loadURL(BASE);
});

app.on("before-quit", () => {
    if (backend) {
        try {
            backend.kill();
        } catch {
            // 忽略
        }
    }
    if (sfServer) {
        try {
            sfServer.close();
        } catch {
            // 忽略
        }
    }
});

app.on("window-all-closed", () => app.quit());
