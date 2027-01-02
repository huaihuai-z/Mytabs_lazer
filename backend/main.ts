import {backfillAnalytics, decodeTabScore, ensureAnalytics, getAnalyticsMax, readScoreMetadata, recoverScoreMetadata, repairLibraryMetadata,inspectLibraryCompatibility,reimportCompatibility,reimportCompatibilitySource} from "./tab.ts";
import { importer, exporter, model, Settings } from "./alphaTab.core.mjs";
import {prepareGp8} from "./gp8Compat.mjs";
import { importArchiveScores, readArchiveUpload } from "./archiveImport.ts";
import { serve, ServerType } from "@hono/node-server";
import { Context, Hono } from "@hono/hono";
import * as fs from "@std/fs";
import { auth, checkLogin, getCurrentSession, isFinishSetup, isLoggedIn, localSession } from "./auth.ts";
import { SignUpSchema, SyncRequestSchema, UpdateTabFavSchema, UpdateTabInfoSchema, YoutubeAddDataSchema } from "./zod.ts";
import { db, hasUser, isInitDB, kv, migrate } from "./db.ts";
import { cors } from "@hono/hono/cors";
import { serveStatic } from "@hono/hono/deno";
import { appVersion, checkFilename, dataDir, devOriginList, getFrontendDir, getSourceDir, host, isDemoMode, isDev, port, start, tabDir } from "./util.ts";
import * as path from "@std/path";
import { supportedAudioFormatList, supportedFormatList } from "./common.ts";
import {
    addAudio,
    addYoutube,
    checkTabExists,
    createTab,
    deleteTab,
    fixMissingTab,
    getAllTabs,
    getConfigJSON,
    getTab,
    getTabFilePath,
    getTabFolderPath,
    getTabFullFilePath,
    recordTabAccess,
    removeAudio,
    removeYoutube,
    replaceTab,
    saveTabFile,
    TabFileConflictError,
    updateAudio,
    updateConfigJSON,
    updateTab,
    updateTabFav,
    updateYoutube,
} from "./tab.ts";
import { ZodError } from "zod";
import sanitize from "sanitize-filename";
import "@std/dotenv/load";
import { socketIO } from "./socket.ts";
import * as cheerio from "cheerio";
import { getSeparateJob, isModelInstalled, isOrtInstalled, isSeparateBusy, startMute, startSeparate } from "./separate.ts";

let httpServer: ServerType;
let archiveImportBusy = false;

const trashRoot = path.join(tabDir, "deleted");
function parseTrashName(name: string) {
    const match = /^(.+)-(\d{13})$/.exec(name);
    if (!match) return undefined;
    const id = match[1];
    if (id.toLowerCase() === "deleted" || ![id, name].every(v => v && sanitize(v) === v && !path.isAbsolute(v) && !v.includes("..") && !/[\\/]/.test(v))) return undefined;
    return { id, deletedAt: new Date(Number(match[2])).toISOString() };
}
async function trashDirectory() {
    try {
        const info = await Deno.lstat(trashRoot);
        if (!info.isDirectory || info.isSymlink) throw Error("Invalid recycle bin directory");
        return true;
    } catch (e) {
        if (e instanceof Deno.errors.NotFound) return false;
        throw e;
    }
}
async function listTrash() {
    const entries: { name: string; id: string; title: string; artist: string; deletedAt: string }[] = [];
    if (!await trashDirectory()) return entries;
    for await (const entry of Deno.readDir(trashRoot)) {
        const meta = parseTrashName(entry.name);
        if (!entry.isDirectory || entry.isSymlink || !meta) continue;
        let title = meta.id, artist = "";
        try {
            const configPath = path.join(trashRoot, entry.name, "config.json");
            const info = await Deno.lstat(configPath);
            if (info.isFile && !info.isSymlink && info.size <= 1024 * 1024) {
                const config = JSON.parse(await Deno.readTextFile(configPath));
                if (typeof config.tab?.title === "string") title = config.tab.title;
                if (typeof config.tab?.artist === "string") artist = config.tab.artist;
            }
        } catch { /* Damaged metadata does not prevent restoration. */ }
        entries.push({ name: entry.name, ...meta, title, artist });
    }
    return entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}


export async function main() {
    console.log(`Mytabs-lazer v${appVersion}`);

    if (isInitDB()) {
        console.log("Database initialized.");
    }

    await migrate();

    const frontendDir = getFrontendDir();

    if (!Deno.build.standalone) {
        // Check if the frontend directory exists
        // If dev, allow not to exist, but create it
        // If prod, check if it exists, if not, exit
        if (!fs.existsSync(frontendDir)) {
            if (isDev()) {
                console.error("You need to build the frontend first. Run `deno task build`.");
            } else {
                console.error(`${frontendDir} does not exist.`);
                console.error(`Please run \`deno task setup\` to build ${frontendDir}`);
            }
            Deno.exit(1);
        }
    }

    // Read index.html content
    const indexHTMLContent = await Deno.readTextFile(path.join(frontendDir, "index.html"));

    // Inject demo mode flag using cheerio
    const $ = cheerio.load(indexHTMLContent);
    $("head").append(`<script id="app-config" type="application/json">${JSON.stringify({ isDemo: isDemoMode })}</script>`);
    const indexHTML = $.html();

    if (isDemoMode) {
        console.warn("Running in DEMO MODE.");
    }

    const app = new Hono();
    const sessionKey = Deno.env.get("MYTABS_SESSION");
    if (!sessionKey) throw new Error("Start the server through Mytabs-lazer");
    app.use("*", async (c, next) => {
        const origin = c.req.header("origin");
        if (c.req.header("host") !== `127.0.0.1:${port}` ||
            (origin && origin !== `http://127.0.0.1:${port}`) ||
            c.req.header("X-MyTabs-Session") !== sessionKey) return c.text("Forbidden", 403);
        c.header("X-MyTabs-Ready", "1");
        c.header("Referrer-Policy", "no-referrer");
        c.header("X-Frame-Options", "DENY");
        await next();
    });

    httpServer = serve({
        fetch: app.fetch,
        port,
        hostname: host,
    }, (info) => {
        let address = info.address;
        if (address == "0.0.0.0") {
            address = "localhost";
        }

        // Print DATA_DIR so it's visible on startup
        console.log(`Data Dir:`, dataDir);

        const url = `http://${address}:${info.port}`;
        console.log(`Server running on ${url}`);

        const launchBrowser = Deno.env.get("MYTABS_LAUNCH_BROWSER");

        if (Deno.build.standalone) {
            if (launchBrowser !== "false") {
                start(url);
            }
        }
    });

    // Socket Controller
    const io = socketIO(httpServer);

    // CORS for development
    if (isDev()) {
        app.use(
            "/api/*",
            cors({
                credentials: true,
                origin: devOriginList,
            }),
        );
    }

    // Better-Auth routes
    app.all("/api/auth/*", (c) => {
        // 单机模式：前端的 get-session 直接给本地用户，不需要注册/登录
        if (c.req.path.endsWith("/get-session")) {
            return c.json(localSession());
        }
        return auth.handler(c.req.raw);
    });

    // Is Disable Sign Up
    app.get("/api/is-finish-setup", (c) => {
        return c.json(isFinishSetup());
    });

    // Register Admin account
    app.post("/register", async (c) => {
        try {
            if (hasUser()) {
                return c.json({ error: "User already exists" }, 400);
            }

            const body = SignUpSchema.parse(await c.req.json());

            const data = await auth.api.signUpEmail({
                body,
            });

            return c.json(data);
        } catch (e) {
            if (e instanceof Error) {
                return c.json({ error: e.message }, 400);
            } else {
                return c.json({ error: "Unknown error" }, 400);
            }
        }
    });

    // New Tab
    app.post("/api/new-tab", async (c) => {
        try {
            await checkLogin(c);

            const form = await c.req.formData();
            const file = form.get("file");

            if (!(file instanceof File)) {
                throw new Error("No file uploaded");
            }

            // Check file ext if in supportedFormatList
            const fileName = file.name;
            const ext = fileName.split(".").pop()?.toLowerCase();
            if (!ext) {
                throw new Error("File has no extension");
            }

            if (!supportedFormatList.includes(ext)) {
                throw new Error("Unsupported file format: " + ext);
            }

            let title = form.get("title") || fileName;
            let artist = form.get("artist") || "";

            // Check title and artist type is string
            if (typeof title !== "string" || typeof artist !== "string") {
                throw new Error("Invalid title or artist");
            }

            title = title.trim();
            artist = artist.trim();

            const arrayBuffer = await file.arrayBuffer();
            const bytes=new Uint8Array(arrayBuffer);
            let decoded;
            if(form.get("autoMetadata")==="1"){
                try{({title,artist,decoded}=readScoreMetadata(bytes,fileName))}
                catch(e){console.warn("Score import rejected",fileName,String(e));throw Error("无法解析谱面，文件可能损坏或格式不兼容")}
            }
            let id = await createTab(bytes, ext, title, artist, fileName, decoded);

            return c.json({
                ok: true,
                id,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Import ordinary ZIP archives without extracting their paths to disk.
    // NDJSON progress keeps hundreds of scores responsive and allows cancellation.
    app.post("/api/new-tab/archive", async c => {
        try { await checkLogin(c); } catch(e) { return generalError(c,e); }
        if (archiveImportBusy) return c.json({ok:false,msg:"正在导入其他压缩包，请稍候"},409);
        archiveImportBusy=true;
        try {
            const {blob,archive}=await readArchiveUpload(c.req.raw);
            if(!archive.entries.length)throw Error("ZIP 中未找到支持的谱面文件");
            let cancelled=false;
            const iterator=importArchiveScores(blob,archive,()=>cancelled||c.req.raw.signal.aborted);
            const encoder=new TextEncoder();
            const stream=new ReadableStream<Uint8Array>({
                async pull(controller){
                    try{
                        const event=await iterator.next();
                        if(cancelled)return;
                        if(event.done){archiveImportBusy=false;controller.close();return}
                        controller.enqueue(encoder.encode(JSON.stringify(event.value)+"\n"));
                    }catch(error){
                        archiveImportBusy=false;
                        if(!cancelled){
                            controller.enqueue(encoder.encode(JSON.stringify({type:"error",msg:error instanceof Error?error.message:"压缩包导入失败"})+"\n"));
                            controller.close();
                        }
                    }
                },
                async cancel(){
                    cancelled=true;
                    try{await iterator.return(undefined)}finally{archiveImportBusy=false}
                }
            });
            return new Response(stream,{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
        }catch(e){
            archiveImportBusy=false;
            return generalError(c,e);
        }
    });

    // Create Empty Tab
    app.post("/api/new-tab/template/:type", async (c) => {
        try {
            await checkLogin(c);

            const templateTypeList: Record<string, string> = {
                bass: "./extra/empty-bass.gp",
                guitar: "./extra/empty-guitar.gp",
            };

            const type = c.req.param("type");
            const srcDir = getSourceDir();
            const rel = templateTypeList[type];
            if (!rel && type !== "ukulele") {
                return c.json({
                    ok: false,
                    msg: "Template not found",
                }, 400);
            }

            const templatePath = type === "ukulele" ? "empty-ukulele.gp" : path.join(srcDir, rel);
            const bytes = type === "ukulele"
                ? new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex('\\title "Untitled Ukulele" \\track "Ukulele" \\instrument 24 \\tuning A4 E4 C4 G4 . r.1', new Settings()))
                : await Deno.readFile(templatePath);
            const ext = templatePath.split(".").pop()?.toLowerCase() || "gp";
            const title = "Empty Tab";
            const artist = "";

            const id = await createTab(bytes, ext, title, artist, path.basename(templatePath));

            // Append the id to the title
            await updateConfigJSON(id, async (config) => {
                config.tab.title += " #" + id;
            });

            return c.json({
                ok: true,
                id,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Get Tab List
    app.get("/api/tabs", async (c) => {
        try {
            await checkLogin(c);

            const tabList = await getAllTabs();

            return c.json({
                ok: true,
                tabs: tabList,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.post("/api/tab/:id/analytics",async c=>{
        try{
            await checkLogin(c);
            const {analytics,difficulty,ratingSource}=await ensureAnalytics(c.req.param("id"));
            return c.json({analytics,difficulty,ratingSource});
        }catch(e){return generalError(c,e)}
    });

    // 全库统计最大值（供统计条 10 档条长）；首次请求会触发后台逐首补算。
    app.get("/api/analytics/max", async (c) => {
        try {
            await checkLogin(c);
            void backfillAnalytics();
            return c.json(await getAnalyticsMax());
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Get Tab
    app.get("/api/tab/:id", async (c) => {
        try {
            const id = c.req.param("id");

            let config = await getConfigJSON(id);
            if (!config) {
                throw new Error("Config.json not found");
            }

            if (!config.tab.public) {
                await checkLogin(c);
            }

            config = await fixMissingTab(config);

            const filePath = (await isLoggedIn(c)) ? getTabFullFilePath(config.tab) : "";

            // Record the last time this tab was opened so the home page can show
            // a "recent tabs" list.
            await recordTabAccess(id);

            return c.json({
                ok: true,
                showOpenButtons: Deno.build.standalone && Deno.build.os === "windows",
                tab: config.tab,
                youtubeList: config.youtube,
                audioList: config.audio,
                filePath,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Edit Tab
    app.post("/api/tab/:id", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const body = await c.req.json();
            const data = UpdateTabInfoSchema.parse(body);

            const tab = await getTab(id);
            await updateTab(tab, data);
            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Update Tab Favorite Status
    app.post("/api/tab/:id/fav", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const body = await c.req.json();
            const data = UpdateTabFavSchema.parse(body);

            const tab = await getTab(id);
            await updateTabFav(tab, data);
            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Replace Tab File
    app.post("/api/tab/:id/replace", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const tab = await getTab(id);

            const form = await c.req.formData();
            const file = form.get("file");

            if (!(file instanceof File)) {
                throw new Error("No file uploaded");
            }

            // Check file ext if in supportedFormatList
            const fileName = file.name;
            const ext = fileName.split(".").pop()?.toLowerCase();
            if (!ext) {
                throw new Error("File has no extension");
            }

            if (!supportedFormatList.includes(ext)) {
                throw new Error("Unsupported file format: " + ext);
            }

            const arrayBuffer = await file.arrayBuffer();
            await replaceTab(tab, new Uint8Array(arrayBuffer), ext, fileName);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Save Tab File (in-app score editor, auto-save)
    app.post("/api/tab/:id/save", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const tab = await getTab(id);

            // The editor always exports Guitar Pro 7 (.gp), but keep it configurable
            const ext = (c.req.query("ext") || "gp").toLowerCase();
            if (!supportedFormatList.includes(ext)) {
                throw new Error("Unsupported file format: " + ext);
            }

            // Client-side mtime of the file when it was loaded, for conflict detection
            const modifiedQuery = c.req.query("modified");
            const expectedModified = modifiedQuery ? parseInt(modifiedQuery, 10) : undefined;

            const arrayBuffer = await c.req.arrayBuffer();
            if (arrayBuffer.byteLength === 0) {
                throw new Error("Empty file");
            }
            if (arrayBuffer.byteLength > 50 * 1024 * 1024) {
                throw new Error("File too large");
            }

            const result = await saveTabFile(tab, new Uint8Array(arrayBuffer), ext, expectedModified);

            return c.json({
                ok: true,
                ...result,
            });
        } catch (e) {
            if (e instanceof TabFileConflictError) {
                return c.json({
                    ok: false,
                    conflict: true,
                    msg: e.message,
                }, 409);
            }
            return generalError(c, e);
        }
    });

    // Delete Tab
    app.delete("/api/tab/:id", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            await deleteTab(id);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });


    // Local recycle bin. Names are generated by deleteTab, never arbitrary paths.
    app.get("/api/trash", async c => {
        try {
            await checkLogin(c);
            return c.json({ ok: true, entries: await listTrash() });
        } catch (e) { return generalError(c, e); }
    });
    app.post("/api/trash/:name/restore", async c => {
        try {
            await checkLogin(c);
            const name = c.req.param("name"), meta = parseTrashName(name);
            if (!meta || !await trashDirectory()) return c.json({ ok: false, msg: "Invalid recycle bin entry" }, 400);
            const source = path.join(trashRoot, name), target = path.join(tabDir, meta.id);
            const info = await Deno.lstat(source);
            if (!info.isDirectory || info.isSymlink) return c.json({ ok: false, msg: "Invalid recycle bin entry" }, 400);
            try {
                await Deno.lstat(target);
                return c.json({ ok: false, msg: "A score with this ID already exists" }, 409);
            } catch (e) { if (!(e instanceof Deno.errors.NotFound)) throw e; }
            await Deno.rename(source, target);
            return c.json({ ok: true, id: meta.id });
        } catch (e) { return generalError(c, e); }
    });
    app.delete("/api/trash", async c => {
        try {
            await checkLogin(c);
            let count = 0;
            if (await trashDirectory()) {
                for await (const entry of Deno.readDir(trashRoot)) {
                    if (!parseTrashName(entry.name) || !entry.isDirectory || entry.isSymlink) continue;
                    const target = path.join(trashRoot, entry.name);
                    const info = await Deno.lstat(target);
                    if (!info.isDirectory || info.isSymlink) continue;
                    await Deno.remove(target, { recursive: true });
                    count++;
                }
            }
            return c.json({ ok: true, count });
        } catch (e) { return generalError(c, e); }
    });

    // Add Audio
    app.post("/api/tab/:id/audio", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const tab = await getTab(id);

            const form = await c.req.formData();
            const file = form.get("file");

            if (!(file instanceof File)) {
                throw new Error("No file uploaded");
            }

            const fileName = file.name;
            const ext = fileName.split(".").pop()?.toLowerCase();
            if (!ext) {
                throw new Error("File has no extension");
            }

            if (!supportedAudioFormatList.includes(ext)) {
                throw new Error("Unsupported file format: " + ext);
            }

            const arrayBuffer = await file.arrayBuffer();
            await addAudio(tab, new Uint8Array(arrayBuffer), fileName);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Save Audio (Metadata only)
    app.post("/api/tab/:id/audio/:filename", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const body = await c.req.json();
            const data = SyncRequestSchema.parse(body);

            const tab = await getTab(id);
            const filename = c.req.param("filename");

            await updateAudio(tab, filename, data);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Remove Audio
    app.delete("/api/tab/:id/audio/:filename", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const tab = await getTab(id);
            const filename = c.req.param("filename");
            await removeAudio(tab, filename);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Separate Audio into Stems (bass / drums / guitar)
    app.post("/api/tab/:id/audio/:filename/separate", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const filename = c.req.param("filename");
            checkFilename(filename);

            const tab = await getTab(id);
            const sourcePath = path.join(tabDir, id, filename);

            if (!await fs.exists(sourcePath)) {
                throw new Error("Audio file not found");
            }

            let downloadModel = false;
            const body = await c.req.json().catch(() => ({}));
            if (typeof body === "object" && body !== null) {
                downloadModel = (body as { downloadModel?: unknown }).downloadModel === true;
            }

            startSeparate(tab.id, filename, sourcePath, downloadModel);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Mute a stem in an audio file (produce a mix with bass / guitar removed)
    app.post("/api/tab/:id/audio/:filename/mute", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const filename = c.req.param("filename");
            checkFilename(filename);

            const tab = await getTab(id);
            const sourcePath = path.join(tabDir, id, filename);

            if (!await fs.exists(sourcePath)) {
                throw new Error("Audio file not found");
            }

            const body = await c.req.json().catch(() => ({}));
            const stem = typeof body === "object" && body !== null ? (body as { stem?: unknown }).stem : undefined;
            if (stem !== "bass" && stem !== "drums" && stem !== "guitar") {
                throw new Error("Invalid stem");
            }
            const downloadModel = typeof body === "object" && body !== null ? (body as { downloadModel?: unknown }).downloadModel === true : false;

            // Avoid overwriting an existing file, e.g. a previous mute output.
            const base = path.parse(filename).name;
            let outputPath = path.join(tabDir, id, `${base}_muted-${stem}.ogg`);
            while (await fs.exists(outputPath)) {
                const parsed = path.parse(outputPath);
                outputPath = path.join(parsed.dir, `new_${parsed.name}${parsed.ext}`);
            }

            startMute(tab.id, filename, sourcePath, stem, outputPath, downloadModel);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Separate Audio Status (used by the UI to poll progress)
    app.get("/api/separate/status", async (c) => {
        try {
            await checkLogin(c);
            const job = getSeparateJob();
            return c.json({
                ok: true,
                busy: isSeparateBusy(),
                modelInstalled: isModelInstalled(),
                ortInstalled: isOrtInstalled(),
                job,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Serve audio file
    app.get("/api/tab/:id/audio/:filename", async (c) => {
        try {
            const id = c.req.param("id");
            const tab = await getTab(id);
            if (!tab.public) {
                await checkLogin(c);
            }

            const filename = c.req.param("filename");
            checkFilename(filename);
            const filePath = path.join(tabDir, id, filename);

            // Check if file exists
            if (!await fs.exists(filePath)) {
                throw new Error("Audio file not found");
            }

            // serve the file
            const stat = await Deno.stat(filePath);
            const size = stat.size;
            const rangeHeader = c.req.header("range");

            // HTML audio/video needs HTTP range support to seek (e.g. jumping
            // the cursor to a highlighted bar), so serve partial content when
            // a Range header is present.
            const encodedFilename = encodeURIComponent(filename);
            let mime = "application/octet-stream";
            let mimeList: Record<string, string> = {
                "mp3": "audio/mpeg",
                "ogg": "audio/ogg",
                "wav": "audio/wav",
                "m4a": "audio/mp4",
                "flac": "audio/flac",
            };

            const ext = filename.split(".").pop()?.toLowerCase();
            if (ext && mimeList[ext]) {
                mime = mimeList[ext];
            }

            const baseHeaders = {
                "Content-Type": mime,
                "Accept-Ranges": "bytes",
                "Content-Disposition": `${c.req.query("download") ? "attachment" : "inline"}; filename="${encodedFilename}"`,
            };

            if (rangeHeader) {
                const unsatisfiable = () => c.body(null, 416, {
                    "Accept-Ranges": "bytes", "Content-Range": `bytes */${size}`,
                });
                const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
                if (!m || (!m[1] && !m[2]) || size === 0) return unsatisfiable();
                let start: number, end: number;
                if (!m[1]) {
                    const suffix = Number(m[2]);
                    if (!Number.isSafeInteger(suffix) || suffix <= 0) return unsatisfiable();
                    start = Math.max(0, size - suffix);
                    end = size - 1;
                } else {
                    start = Number(m[1]);
                    const requestedEnd = m[2] ? Number(m[2]) : size - 1;
                    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd)) return unsatisfiable();
                    end = Math.min(size - 1, requestedEnd);
                }
                if (start > end || start >= size) return unsatisfiable();
                const length = end - start + 1;
                const buf = new Uint8Array(length);
                const file = await Deno.open(filePath, { read: true });
                let bytesRead = 0;
                try {
                    await file.seek(start, Deno.SeekMode.Start);
                    while (bytesRead < length) {
                        const n = await file.read(buf.subarray(bytesRead));
                        if (n === null || n === 0) break;
                        bytesRead += n;
                    }
                } finally {
                    file.close();
                }
                if (bytesRead === 0) return unsatisfiable();
                return c.body(buf.subarray(0, bytesRead), 206, {
                    ...baseHeaders,
                    "Content-Range": `bytes ${start}-${start + bytesRead - 1}/${size}`,
                    "Content-Length": String(bytesRead),
                });
            }

            // No Range header: serve the whole file
            const file = await Deno.open(filePath, {
                read: true,
            });

            return c.body(file.readable, 200, {
                ...baseHeaders,
                "Content-Length": String(size),
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Add Youtube (/api/tab/${tabID}/youtube)
    app.post("/api/tab/:id/youtube", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");

            const body = await c.req.json();
            const data = YoutubeAddDataSchema.parse(body);

            await checkTabExists(id);
            await addYoutube(id, data.videoID);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Save Youtube config (POST /api/tab/${tabID}/youtube/${videoID})
    app.post("/api/tab/:id/youtube/:videoID", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const videoID = c.req.param("videoID");

            const body = await c.req.json();
            const data = SyncRequestSchema.parse(body);

            await checkTabExists(id);
            await updateYoutube(id, videoID, data);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Remove Youtube (DELETE /api/tab/${tabID}/youtube/${videoID})
    app.delete("/api/tab/:id/youtube/:videoID", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const videoID = c.req.param("videoID");

            await checkTabExists(id);
            await removeYoutube(id, videoID);

            return c.json({
                ok: true,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.post("/api/tabs/repair-metadata",async c=>{
        try{await checkLogin(c);return c.json({ok:true,...await repairLibraryMetadata()});}
        catch(e){return generalError(c,e)}
    });
    app.post("/api/tabs/check-compatibility",async c=>{
        try{await checkLogin(c);return c.json({ok:true,...await inspectLibraryCompatibility()});}
        catch(e){return generalError(c,e)}
    });
    app.post("/api/tabs/reimport-compatibility",async c=>{
        try{await checkLogin(c);const body=await c.req.json();return c.json({ok:true,...await reimportCompatibility(body.ids)});}
        catch(e){return generalError(c,e)}
    });
    app.post("/api/tab/:id/reimport-source",async c=>{
        try{
            await checkLogin(c);
            const contentLength=Number(c.req.header("content-length")||0);
            if(contentLength>129*1024*1024)throw Error("Score is too large");
            const file=(await c.req.formData()).get("file");
            if(!(file instanceof File)||file.size>128*1024*1024)throw Error("Invalid score file");
            const tab=await reimportCompatibilitySource(c.req.param("id"),file.name,new Uint8Array(await file.arrayBuffer()));
            return c.json({ok:true,tab});
        }catch(e){return generalError(c,e)}
    });
    // Re-read metadata from the original score without touching difficulty,
    // favorites, backing tracks or score bytes. Explicit user action only.
    app.post("/api/tab/:id/recover-metadata",async c=>{
        try{await checkLogin(c);const tab=await recoverScoreMetadata(c.req.param("id"));return c.json({ok:true,tab});}
        catch(e){return generalError(c,e)}
    });
    // Fallback for rolling view when its adapted alphaTab reader cannot decode
    // a newer GP8 producer. Transfer the current backend's model, not a lossy
    // GP export. Original GPIF metadata preserves LiveGP's instrument features.
    app.get("/api/tab/:id/playback-model",async c=>{
        try{
            await checkLogin(c);
            const tab=await getTab(c.req.param("id"));
            const source=await Deno.readFile(getTabFilePath(tab));
            const decoded=decodeTabScore(source);
            const serialized=(model as any).JsonConverter.scoreToJson(decoded.score);
            if(serialized.length>96*1024*1024)throw Error("Score model exceeds compatibility limit");
            return c.json({ok:true,score:serialized,xml:decoded.xml??null,title:tab.title,artist:tab.artist});
        }catch(e){return generalError(c,e)}
    });

    // Serve tab file
    app.get("/api/tab/:id/file", async (c) => {
        try {
            const id = c.req.param("id");

            // Unfortunately AlphaTab does not support cookie auth, we need a short lived temp token to auth via query param
            const tempToken = c.req.query("tempToken");

            // Check kv for temp token
            if (tempToken) {
                const tokenData = await kv.get(["temp_token", tempToken]);
                if (!tokenData.value) {
                    throw new Error("Invalid or expired temp token");
                }

                if (tokenData.value !== id) {
                    throw new Error("Temp token does not match tab ID");
                }

                // Delete the token after use
                await kv.delete(["temp_token", tempToken]);
            } else {
                await checkLogin(c);
            }

            const tab = await getTab(id);
            const filePath = getTabFilePath(tab);

            // Check if file exists
            if (!await fs.exists(filePath)) {
                throw new Error("Tab file not found");
            }

            // Players use a normalized read-only view for nonstandard GP8 XML.
            // Downloading without playback=1 always returns the original file.
            if(c.req.query("playback")==="1"&&tab.filename.toLowerCase().endsWith(".gp")){
                const source=await Deno.readFile(filePath);
                const prepared=prepareGp8(source,tab.analytics?.gp8CanonicalZip===true);
                return c.body(prepared.bytes as Uint8Array<ArrayBuffer>,200,{"Content-Type":"application/octet-stream","Cache-Control":"no-store"});
            }

            // serve the file
            const file = await Deno.open(filePath, {
                read: true,
            });

            const encodedOriginalFilename = encodeURIComponent(tab.originalFilename);

            return c.body(file.readable, 200, {
                "Content-Type": "application/octet-stream",
                "Content-Disposition": `attachment; filename="${encodedOriginalFilename}"`,
            });
        } catch (e) {
            console.error(e);
            return generalError(c, e);
        }
    });

    // Generate temp token for tab file access
    app.get("/api/tab/:id/temp-token", async (c) => {
        try {
            const id = c.req.param("id");

            const tab = await getTab(id);

            if (!tab.public) {
                await checkLogin(c);
            }

            const token = crypto.randomUUID();

            // expireIn 20 seconds

            await kv.set(["temp_token", token], tab.id, { expireIn: 20 * 1000 });
            return c.json({
                ok: true,
                token,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.get("/api/settings", async (c) => {
        try {
            const session = await getCurrentSession(c);
            const entry = await kv.get(["user_setting", session.user.id]);
            const setting = entry.value;
            if (!setting) {
                throw new Error("Settings not found on server");
            }
            return c.json({
                ok: true,
                setting,
            });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.post("/api/settings", async (c) => {
        try {
            const session = await getCurrentSession(c);
            const body = await c.req.json();
            await kv.set(["user_setting", session.user.id], body);
            return c.json({ ok: true });
        } catch (e) {
            return generalError(c, e);
        }
    });

    // Open folder and Open external (Windows only)
    app.post("/api/tab/:id/open-folder", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const tab = await getTab(id);

            if (!Deno.build.standalone || Deno.build.os !== "windows") {
                throw new Error("Open folder is only supported on Windows");
            }
            const folder = getTabFolderPath(tab);
            const child = new Deno.Command("explorer.exe", {
                args: [folder],
                stdout: "null",
                stderr: "null",
            }).spawn();
            await child.status;
            return c.json({ ok: true });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.post("/api/tab/:id/open-external", async (c) => {
        try {
            await checkLogin(c);
            const id = c.req.param("id");
            const tab = await getTab(id);

            if (!Deno.build.standalone || Deno.build.os !== "windows") {
                throw new Error("Open external is only supported on Windows");
            }

            const fullPath = getTabFullFilePath(tab);
            const child = new Deno.Command("explorer.exe", {
                args: [fullPath],
                stdout: "null",
                stderr: "null",
            }).spawn();
            await child.status;
            return c.json({ ok: true });
        } catch (e) {
            return generalError(c, e);
        }
    });

    app.get("/", (c) => {
        return c.html(indexHTML);
    });

    // Serve static files
    // @ts-ignore No idea why ts is complaining here
    app.get(
        "*",
        serveStatic({
            root: path.join(frontendDir),
        }),
    );

    // if /api/* not found, return 404
    app.all("/api/*", (c) => {
        return c.json({
            ok: false,
            msg: "Page Not found",
        }, 404);
    });

    // For SPA, always return index.html
    app.notFound((c) => {
        return c.html(indexHTML, 200);
    });

    const signalHandler = () => {
        closeServer();
        Deno.exit();
    };

    // Close Server event
    Deno.addSignalListener("SIGINT", signalHandler);

    if (Deno.build.os === "linux") {
        Deno.addSignalListener("SIGTERM", signalHandler);
    }

    // Unhandled Rejection
    globalThis.addEventListener("unhandledrejection", (e) => {
        console.log("unhandled rejection at:", e.promise, "reason:", e.reason);
        e.preventDefault();
    });
}

export function closeServer() {
    if (httpServer) {
        httpServer.close();
    }
    kv.close();
    db.close();
    console.log("Server closed");
}

function generalError(c: Context, e: unknown) {
    if (e instanceof ZodError) {
        let message = "";
        for (const issue of e.issues) {
            message += `${issue.path.join(".")}: ${issue.message}\n`;
        }
        return c.json({
            ok: false,
            msg: message,
        }, 400);
    } else if (e instanceof Error) {
        return c.json({
            ok: false,
            msg: e.message,
        }, 400);
    } else {
        return c.json({
            ok: false,
            msg: "Unknown error",
        }, 400);
    }
}

if (import.meta.main) {
    await main();
}
