import { isUtf8GP, recoverUtf8Mojibake } from "./gpEncoding.mjs";
import { ANALYTICS_VERSION, scan } from "./scoreAnalyzer.ts";
import { importer, Settings } from "./alphaTab.core.mjs";
import {prepareGp8,scoreMetadata} from "./gp8Compat.mjs";

export function decodeTabScore(bytes:Uint8Array){
    const settings=new Settings();
    if(isUtf8GP(bytes))settings.importer.gp3To5encoding="utf-8";
    settings.importer.maxDecodingBufferSize=256*1024*1024;
    const read=(source:Uint8Array)=>(importer as any).ScoreLoader.loadScoreFromBytes(source,settings);
    const prepared=prepareGp8(bytes);
    let score,forced=false;
    try{score=read(prepared.bytes)}catch(error){
        if(!prepared.xml||prepared.normalized)throw error;
        const canonical=prepareGp8(bytes,true);
        score=read(canonical.bytes);forced=canonical.normalized===true;
    }
    if(!score?.tracks?.length||!score?.masterBars?.length)throw Error("No playable tracks or bars");
    return {score,encoding:settings.importer.gp3To5encoding,xml:prepared.xml,forced};
}
export function readScoreMetadata(bytes:Uint8Array,filename:string){
    const decoded=decodeTabScore(bytes);
    return {...scoreMetadata(decoded.score,filename),decoded};
}
export async function recoverScoreMetadata(id:string){
    return (await updateConfigJSON(id,async cfg=>{
        const source=await Deno.readFile(getTabFullFilePath(cfg.tab));
        const {title,artist,decoded}=readScoreMetadata(source,cfg.tab.originalFilename);
        if(cfg.tab.analytics){cfg.tab.analytics.gpEncoding=decoded.encoding;if(decoded.forced)cfg.tab.analytics.gp8CanonicalZip=true;}
        cfg.tab.title=title;
        if(artist)cfg.tab.artist=artist;
    })).tab;
}
const damagedMetadata=(text:string)=>/\uFFFD|[\u0000-\u001F\u007F-\u009F]|[\u00C2\u00C3][\u0080-\u00BF]|\?{3,}/.test(text);
const metadataCandidate=(text:string)=>!text.trim()||damagedMetadata(text)||!!recoverUtf8Mojibake(text);
const shouldRepair=(stored:string,decoded:string)=>!!decoded&&!damagedMetadata(decoded)&&stored!==decoded&&(!stored.trim()||recoverUtf8Mojibake(stored)===decoded||damagedMetadata(stored));
let metadataRepairBusy=false;
export async function repairLibraryMetadata(){
    if(metadataRepairBusy)throw Error("Metadata repair already running");
    metadataRepairBusy=true;
    let scanned=0,repaired=0,failed=0;
    try{
        for(const tab of await getAllTabs()){
            if(metadataCandidate(tab.artist)||metadataCandidate(tab.title)){
                scanned++;
                try{
                    let changed=false;
                    await updateConfigJSON(tab.id,async cfg=>{
                        const current=cfg.tab;
                        const titleBad=metadataCandidate(current.title);
                        const artistBad=metadataCandidate(current.artist);
                        if(!titleBad&&!artistBad)return;
                        const {title,artist,decoded}=readScoreMetadata(await Deno.readFile(getTabFullFilePath(current)),current.originalFilename);
                        if(current.analytics){current.analytics.gpEncoding=decoded.encoding;if(decoded.forced)current.analytics.gp8CanonicalZip=true;}
                        if(titleBad&&shouldRepair(current.title,title)){current.title=title;changed=true}
                        if(artistBad&&shouldRepair(current.artist,artist)){current.artist=artist;changed=true}
                    });
                    if(changed)repaired++;
                }catch{failed++}
                await new Promise(r=>setTimeout(r,0));
            }
        }
        return {scanned,repaired,failed};
    }finally{metadataRepairBusy=false}
}
function rate(tab:TabInfo,bytes:Uint8Array,decoded?:ReturnType<typeof decodeTabScore>){
    const manual=tab.ratingSource==="manual"||(!tab.ratingSource&&typeof tab.difficulty==="number");
    tab.ratingSource=manual?"manual":"auto";
    delete tab.analytics;
    if(!manual)delete tab.difficulty;
    try{
        const parsed=decoded??decodeTabScore(bytes);
        const metrics=scan(parsed.score);
        tab.analytics={...metrics,gpEncoding:parsed.encoding,compatRevision:COMPAT_REVISION,...(parsed.forced?{gp8CanonicalZip:true}:{})};
        void recordIndex(String(tab.id),metrics);
        if(!manual&&metrics.score.totalNotes)tab.difficulty=metrics.autoDifficulty;
    }catch(error){console.warn("无法解析谱面",tab.id,String(error)); void recordIndex(String(tab.id),null)}
}
// Re-evaluate scores analyzed before the GP5/GP8 compatibility fixes. Library
// repair never deletes the original source, its ID or the attached audio.
const COMPAT_REVISION=1;
const MAX_COMPAT_BYTES=128*1024*1024;
const validCompatId=(id:string)=>/^[a-z0-9_-]{1,100}$/i.test(id)&&id!=="deleted";
async function checkedFolder(id:string){
    if(!validCompatId(id))throw Error("Invalid score ID");
    const folder=path.join(tabDir,id);
    const stat=await Deno.lstat(folder);
    if(!stat.isDirectory||stat.isSymlink)throw Error("Invalid score folder");
    return folder;
}
async function compatBytes(tab:TabInfo){
    await checkedFolder(tab.id);
    if(!tab.filename||path.basename(tab.filename)!==tab.filename||/[\\/:]/.test(tab.filename)||!supportedFormatList.includes(path.extname(tab.filename).slice(1).toLowerCase()))throw Error("Invalid score filename");
    const filename=getTabFullFilePath(tab);
    const stat=await Deno.lstat(filename);
    if(!stat.isFile||stat.isSymlink||stat.size>MAX_COMPAT_BYTES||stat.size===0)throw Error("Invalid score file");
    return await Deno.readFile(filename);
}
async function inspectCompatibility(tab:TabInfo){
    const reasons:string[]=[];
    try{
        const {title,artist,decoded}=readScoreMetadata(await compatBytes(tab),tab.originalFilename);
        const metrics=scan(decoded.score);
        if(shouldRepair(tab.title,title)||shouldRepair(tab.artist,artist))reasons.push("metadata");
        if(tab.analytics?.schemaVersion!==ANALYTICS_VERSION||tab.analytics?.compatRevision!==COMPAT_REVISION||
            tab.analytics?.gpEncoding!==decoded.encoding||tab.analytics?.score?.totalNotes!==metrics.score.totalNotes||
            JSON.stringify(tab.analytics?.tracks?.map((t:any)=>[t.name,t.totalNotes]))!==JSON.stringify(metrics.tracks.map((t:any)=>[t.name,t.totalNotes])))
            reasons.push("analysis");
        return {reasons,repairable:true,replaceable:true};
    }catch{
        return {reasons:["source"],repairable:false,replaceable:true};
    }
}
let compatibilityBusy=false;
export async function inspectLibraryCompatibility(){
    if(compatibilityBusy)throw Error("Compatibility scan already running");
    compatibilityBusy=true;
    try{
        let scanned=0;
        const issues:{id:string,title:string,artist:string,filename:string,reasons:string[],repairable:boolean,replaceable:boolean}[]=[];
        for await(const entry of Deno.readDir(tabDir)){
            if(!entry.isDirectory||!validCompatId(entry.name))continue;
            scanned++;
            const cfg=await getConfigJSON(entry.name,true);
            if(!cfg)issues.push({id:entry.name,title:entry.name,artist:"",filename:"",reasons:["config"],repairable:false,replaceable:false});
            else{
                const tab=cfg.tab,result=await inspectCompatibility(tab);
                if(result.reasons.length)issues.push({id:tab.id,title:tab.title,artist:tab.artist,filename:tab.originalFilename,...result});
            }
            await new Promise(r=>setTimeout(r,0));
        }
        return {scanned,issues};
    }finally{compatibilityBusy=false}
}
function applyCompatibility(tab:TabInfo,bytes:Uint8Array,metadata:ReturnType<typeof readScoreMetadata>){
    if(shouldRepair(tab.title,metadata.title))tab.title=metadata.title;
    if(shouldRepair(tab.artist,metadata.artist))tab.artist=metadata.artist;
    rate(tab,bytes,metadata.decoded);
    if(!tab.analytics)throw Error("Score analysis failed");
}
export async function reimportCompatibility(ids:string[]){
    if(!Array.isArray(ids)||ids.length>1000||ids.some(id=>typeof id!=="string"||!validCompatId(id)))throw Error("Invalid selection");
    if(compatibilityBusy)throw Error("Compatibility scan already running");
    compatibilityBusy=true;
    const results:{id:string,ok:boolean}[]=[];
    try{
        for(const id of new Set(ids)){
            try{
                await checkedFolder(id);
                await updateConfigJSON(id,async cfg=>{
                    const bytes=await compatBytes(cfg.tab);
                    applyCompatibility(cfg.tab,bytes,readScoreMetadata(bytes,cfg.tab.originalFilename));
                });
                results.push({id,ok:true});
            }catch{results.push({id,ok:false})}
            await new Promise(r=>setTimeout(r,0));
        }
        return {results,repaired:results.filter(r=>r.ok).length,failed:results.filter(r=>!r.ok).length};
    }finally{compatibilityBusy=false}
}
export async function reimportCompatibilitySource(id:string,filename:string,bytes:Uint8Array){
    const folder=await checkedFolder(id);
    const ext=path.extname(filename).slice(1).toLowerCase();
    if(!supportedFormatList.includes(ext)||!bytes.length||bytes.length>MAX_COMPAT_BYTES)throw Error("Unsupported or oversized score");
    const meta=readScoreMetadata(bytes,filename);
    return (await updateConfigJSON(id,async cfg=>{
        applyCompatibility(cfg.tab,bytes,meta);
        // A fresh unique source is written before the atomic config update.
        // The previous file is deliberately retained even on write failure.
        const name="tab-reimport-"+crypto.randomUUID()+"."+ext;
        await Deno.writeFile(path.join(folder,name),bytes,{createNew:true});
        cfg.tab.filename=name;
        cfg.tab.originalFilename=path.basename(filename);
    })).tab;
}
/** 统计条四项（全库索引/最大值用） */
const MAX_FIELDS = ["singleNotes", "chords", "bendHits", "palmMutes"] as const;
type Quad = { singleNotes: number; chords: number; bendHits: number; palmMutes: number };
type IndexFile = { schemaVersion: number; entries: Record<string, { track: Quad; score: Quad }> };

let _index: IndexFile | null = null;
let _indexWrite: ReturnType<typeof setTimeout> | undefined;
let _backfillRunning = false;
let _indexTotal = 0;

function maxIndexPath(): string {
    return path.join(dataDir, "analytics-index.json");
}

async function loadIndex(): Promise<IndexFile> {
    if (_index) return _index;
    try {
        const raw = JSON.parse(await Deno.readTextFile(maxIndexPath()));
        if (raw?.schemaVersion === ANALYTICS_VERSION && raw.entries) {
            _index = raw;
            return raw;
        }
    } catch { /* 首次运行或本地无索引 */ }
    _index = { schemaVersion: ANALYTICS_VERSION, entries: {} };
    return _index;
}

function pickQuad(a: any): Quad {
    return {
        singleNotes: Number(a?.singleNotes) || 0,
        chords: Number(a?.chords) || 0,
        bendHits: Number(a?.bendHits) || 0,
        palmMutes: Number(a?.palmMutes) || 0,
    };
}

function writeIndexSoon() {
    clearTimeout(_indexWrite);
    _indexWrite = setTimeout(() => {
        if (_index) Deno.writeTextFile(maxIndexPath(), JSON.stringify(_index)).catch(() => {});
    }, 600);
}

async function recordIndex(id: string, metrics: any) {
    try {
        const idx = await loadIndex();
        const dt = metrics?.defaultTrack;
        const tr = (metrics?.tracks || []).find((t: any) => t.id === dt) || metrics?.tracks?.[0] || {};
        idx.entries[id] = { track: pickQuad(tr), score: pickQuad(metrics?.score) };
        writeIndexSoon();
    } catch { /* 索引写失败不影响主流程 */ }
}

export async function getAnalyticsMax() {
    const idx = await loadIndex();
    const zero = (): Quad => ({ singleNotes: 0, chords: 0, bendHits: 0, palmMutes: 0 });
    const max = { track: zero(), score: zero() };
    for (const e of Object.values(idx.entries)) {
        for (const scope of ["track", "score"] as const) {
            for (const f of MAX_FIELDS) {
                const v = Number(e[scope]?.[f]) || 0;
                if (v > max[scope][f]) max[scope][f] = v;
            }
        }
    }
    if (!_indexTotal) {
        try { _indexTotal = (await getAllTabs()).length; } catch { /* ignore */ }
    }
    return {
        schemaVersion: ANALYTICS_VERSION,
        scanned: Object.keys(idx.entries).length,
        total: _indexTotal,
        max,
    };
}

/** 后台逐首补算未分析/旧版本缓存，使全库最大值覆盖完整收录曲目。 */
export async function backfillAnalytics() {
    if (_backfillRunning) return;
    _backfillRunning = true;
    try {
        const tabs = await getAllTabs();
        _indexTotal = tabs.length;
        for (const t of tabs) {
            const idx = await loadIndex();
            if (idx.entries[String(t.id)]) continue;
            try { await ensureAnalytics(String(t.id)); } catch { /* 损坏谱面跳过 */ }
            if (!idx.entries[String(t.id)]) {
                const z = { singleNotes: 0, chords: 0, bendHits: 0, palmMutes: 0 };
                idx.entries[String(t.id)] = { track: z, score: { ...z } };
                writeIndexSoon();
            }
            await new Promise((r) => setTimeout(r, 0));
        }
    } finally {
        _backfillRunning = false;
    }
}

export async function ensureAnalytics(id:string){
    if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error("Invalid tab ID");
    const tab=await getTab(id);
    if(tab.analytics?.schemaVersion===ANALYTICS_VERSION&&tab.analytics?.score?.version===ANALYTICS_VERSION)return tab;
    return (await updateConfigJSON(id,async cfg=>{
        if(cfg.tab.analytics?.schemaVersion!==ANALYTICS_VERSION||cfg.tab.analytics?.score?.version!==ANALYTICS_VERSION)
            rate(cfg.tab,await Deno.readFile(getTabFullFilePath(cfg.tab)));
    })).tab;
}
import { checkAudioFormat, checkFilename, dataDir, flacToOgg, tabDir } from "./util.ts";
import * as fs from "@std/fs";
import * as path from "@std/path";
import { AudioData, AudioDataSchema, ConfigJSON, ConfigJSONSchema, SyncRequest, TabInfo, TabInfoSchema, UpdateTabFav, UpdateTabInfo, Youtube, YoutubeSchema } from "./zod.ts";
import { kv } from "./db.ts";
import sanitize from "sanitize-filename";
import { supportedAudioFormatList, supportedFormatList } from "./common.ts";

const updateQueues = new Map<string, Promise<ConfigJSON>>();
const listCache = new Map<string, { stamp: string; tab: TabInfo }>();

/**
 * Get the config.json path for a tab
 */
export function getConfigJSONPath(id: string): string {
    checkFilename(id);
    return path.join(tabDir, id, "config.json");
}

/**
 * Check if a tab exists (by checking if config.json exists)
 */
export async function tabExists(id: string): Promise<boolean> {
    const configPath = getConfigJSONPath(id);
    return await fs.exists(configPath);
}

/**
 * Check if a tab exists, throw error if not
 */
export async function checkTabExists(id: string): Promise<void> {
    if (!await tabExists(id)) {
        throw new Error("Tab not found");
    }
}

/**
 * Find a valid tab file in the directory
 * Returns the filename if found, null otherwise
 */
async function findTabFile(dirPath: string): Promise<string | null> {
    for await (const entry of Deno.readDir(dirPath)) {
        if (!entry.isFile) {
            continue;
        }
        const ext = path.extname(entry.name).slice(1).toLowerCase();
        if (supportedFormatList.includes(ext)) {
            return entry.name;
        }
    }
    return null;
}

/**
 * Find all audio files in the directory
 */
async function findAudioFiles(dirPath: string): Promise<string[]> {
    const audioFiles: string[] = [];
    for await (const entry of Deno.readDir(dirPath)) {
        if (!entry.isFile) {
            continue;
        }
        const ext = path.extname(entry.name).slice(1).toLowerCase();
        if (supportedAudioFormatList.includes(ext)) {
            audioFiles.push(entry.name);
        }
    }
    return audioFiles;
}

/**
 * Read the full config.json file
 * Audio list is populated from actual files in the directory, merged with stored metadata
 */
export async function getConfigJSON(id: string, excludeAudio = false): Promise<ConfigJSON | null> {
    const configPath = getConfigJSONPath(id);

    if (await fs.exists(configPath)) {
        try {
            const content = await Deno.readTextFile(configPath);
            const data = JSON.parse(content);
            const config = ConfigJSONSchema.parse(data);

            // Override the id, in case the folder name changed
            config.tab.id = id;

            // Scan directory for audio files and merge with stored metadata
            if (!excludeAudio) {
                const dirPath = path.join(tabDir, id);
                const audioFiles = await findAudioFiles(dirPath);
                config.audio = audioFiles.map((filename) => {
                    const meta = config.audio.find((a: AudioData) => a.filename === filename);
                    if (meta) {
                        return meta;
                    }
                    return AudioDataSchema.parse({ filename });
                });
            }

            return config;
        } catch (e) {
            console.error(`Failed to read config.json for tab ${id}:`, e);
            return null;
        }
    }
    return null;
}

/**
 * Write the full config.json file
 * Atomically publishes a new config; use updateConfigJSON to serialize changes.
 */
async function writeConfigJSON(id: string, config: ConfigJSON): Promise<void> {
    const configPath = getConfigJSONPath(id);
    const temporary = configPath + "." + crypto.randomUUID() + ".tmp";
    // Publishing atomically prevents a concurrent listing from parsing a
    // partially written config and accidentally replacing its metadata.
    try {
        await Deno.writeTextFile(temporary, JSON.stringify(config, null, 2));
        await Deno.rename(temporary, configPath);
    } finally {
        listCache.delete(id);
        try { await Deno.remove(temporary); } catch (e) { if (!(e instanceof Deno.errors.NotFound)) console.warn(e); }
    }
}

async function configStamp(id: string): Promise<string | null> {
    try {
        const stat = await Deno.stat(getConfigJSONPath(id));
        return stat.isFile && stat.mtime
            ? [stat.mtime.getTime(), stat.ctime?.getTime() ?? 0, stat.size, stat.ino ?? 0].join(":")
            : null;
    } catch (e) {
        if (e instanceof Deno.errors.NotFound) return null;
        throw e;
    }
}

async function getListedTab(id: string): Promise<TabInfo | null> {
    const before = await configStamp(id);
    const cached = listCache.get(id);
    if (before !== null && cached?.stamp === before) return cached.tab;
    try {
        const tab = await getOrCreateTab(id);
        const after = await configStamp(id);
        // Only cache a stable snapshot. Missing configs may be migrated on
        // first access, and are cached once the new config is on disk.
        if (tab && after !== null && (before === null || before === after)) {
            listCache.set(id, { stamp: after, tab });
        } else listCache.delete(id);
        return tab;
    } catch (e) {
        listCache.delete(id);
        if (e instanceof Deno.errors.NotFound) return null; // deleted during scan
        throw e;
    }
}

export async function getAllTabs(): Promise<TabInfo[]> {
    const ids: string[] = [];
    for await (const entry of Deno.readDir(tabDir)) {
        if (entry.isDirectory && entry.name !== "deleted") ids.push(entry.name);
    }
    const present = new Set(ids);
    for (const id of listCache.keys()) if (!present.has(id)) listCache.delete(id);
    const tabs: TabInfo[] = [];
    // Bound I/O concurrency: a warm list only stats each config; don't open
    // and re-parse all of the analytics JSON on every library refresh.
    for (let offset = 0; offset < ids.length; offset += 64) {
        const batch = await Promise.all(ids.slice(offset, offset + 64).map(getListedTab));
        for (const tab of batch) if (tab) tabs.push(tab);
    }
    tabs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return tabs;
}

export async function createTab(tabFileData: Uint8Array, ext: string, title: string, artist: string, originalFilename: string, decoded?:ReturnType<typeof decodeTabScore>) {
    const id = await getNextTabID();
    const dir = path.join(tabDir, id.toString());

    // Don't use fs.ensureDir, to avoid rarely case that two tabs get the same ID
    await Deno.mkdir(dir);

    const filename = "tab." + ext;
    await Deno.writeFile(path.join(dir, filename), tabFileData);

    // Create config.json
    const tab: TabInfo = TabInfoSchema.parse({
        id: id.toString(),
        title,
        artist,
        filename,
        originalFilename,
        createdAt: new Date().toISOString(),
        public: false,
        fav: false,
    });

    rate(tab,tabFileData,decoded);
    const info: ConfigJSON = {
        tab,
        audio: [],
        youtube: [],
    };

    await writeConfigJSON(id.toString(), info);

    return id.toString();
}

export async function writeTabInfo(tab: TabInfo) {
    await updateConfigJSON(tab.id, async (config) => {
        config.tab = tab;
    });
}

export async function getTab(id: string): Promise<TabInfo> {
    const configPath = getConfigJSONPath(id);

    // If config.json exists, read it
    if (await fs.exists(configPath)) {
        const config = await getConfigJSON(id, true);
        if (config) {
            return config.tab;
        } else {
            throw new Error("Failed to parse config.json");
        }
    }

    throw new Error("Tab not found");
}

/**
 * Should only be used by getAllTabs() to auto-create missing config.json
 * @param id
 */
export async function getOrCreateTab(id: string): Promise<TabInfo | null> {
    const dirPath = path.join(tabDir, id);

    try {
        return await getTab(id);
    } catch {
        // Continue to create
    }

    // No config.json, try to find a valid tab file and create config.json
    const tabFile = await findTabFile(dirPath);
    if (!tabFile) {
        // No valid tab file, skip this folder
        return null;
    }

    // Create a new config.json
    const tab: TabInfo = TabInfoSchema.parse({
        id,
        title: id,
        artist: "",
        filename: tabFile,
        originalFilename: tabFile,
        createdAt: new Date().toISOString(),
        public: false,
        fav: false,
    });

    const newConfig: ConfigJSON = {
        tab,
        audio: [],
        youtube: [],
    };

    await writeConfigJSON(id, newConfig);
    return tab;
}

/**
 * It may have a chance that user renamed/deleted the tab file manually.
 * Point to another valid tab file if found.
 * @param config
 */
export async function fixMissingTab(config: ConfigJSON): Promise<ConfigJSON> {
    // If the tab file is not missing , do nothing
    const filePath = getTabFullFilePath(config.tab);
    if (await fs.exists(filePath)) {
        return config;
    }

    const tabFile = await findTabFile(getTabFolderFullPath(config.tab));
    if (!tabFile) {
        // No valid tab file, cannot fix, do nothing too
        return config;
    }

    // Update tab info
    return await updateConfigJSON(config.tab.id, async (cfg) => {
        cfg.tab.filename = tabFile;
    });
}

// Replace Tab
export async function replaceTab(tab: TabInfo, tabFileData: Uint8Array, ext: string, originalFilename: string) {
    // Rename old file to filename.ext.timestamp
    const oldFilePath = getTabFilePath(tab);
    const renamedOldFilePath = oldFilePath + "." + Date.now().toString();
    await Deno.rename(oldFilePath, renamedOldFilePath);

    // Write new file
    const filename = "tab." + ext;
    const newFilePath = path.join(tabDir, tab.id.toString(), filename);
    await Deno.writeFile(newFilePath, tabFileData);

    // Update tab info
    tab.filename = filename;
    tab.originalFilename = originalFilename;
    rate(tab,tabFileData);
    await writeTabInfo(tab);
}

/**
 * Thrown when the tab file on disk was modified by another program
 * after the client loaded it (edit conflict)
 */
export class TabFileConflictError extends Error {
    constructor() {
        super("The tab file was modified by another program. Please reload before saving.");
        this.name = "TabFileConflictError";
    }
}

/**
 * Max number of backups kept in the versions/ folder of a tab
 */
const maxVersionCount = 30;

/**
 * List all backup files in versions/, newest first (the ISO-like stamp
 * in the filename makes lexicographic order chronological)
 */
async function listVersionFiles(versionsDir: string): Promise<string[]> {
    const names: string[] = [];
    try {
        for await (const entry of Deno.readDir(versionsDir)) {
            if (!entry.isFile) {
                continue;
            }
            names.push(entry.name);
        }
    } catch {
        // versions/ may not exist yet
    }
    names.sort((a, b) => (a < b ? 1 : -1));
    return names.map((name) => path.join(versionsDir, name));
}

/**
 * Copy the current tab file into versions/ before it gets overwritten.
 * Skips the backup if the file is identical to the latest backup
 * (e.g. autosave firing again without actual changes, or a re-save
 * right after a format conversion).
 */
async function backupTabFile(folderPath: string, filename: string, filePath: string): Promise<void> {
    const versionsDir = path.join(folderPath, "versions");
    await fs.ensureDir(versionsDir);

    const existing = await listVersionFiles(versionsDir);
    if (existing.length > 0) {
        const [latest, current] = await Promise.all([Deno.readFile(existing[0]), Deno.readFile(filePath)]);
        let same = latest.length === current.length;
        if (same) {
            for (let i = 0; i < current.length; i++) {
                if (latest[i] !== current[i]) {
                    same = false;
                    break;
                }
            }
        }
        if (same) {
            return;
        }
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await Deno.writeFile(path.join(versionsDir, `${filename}.${stamp}`), await Deno.readFile(filePath));

    // Prune old backups
    const all = await listVersionFiles(versionsDir);
    for (const old of all.slice(maxVersionCount)) {
        try {
            await Deno.remove(old);
        } catch {
            // Ignore, not critical
        }
    }
}

/**
 * Save the tab file from the in-app score editor (auto-save).
 *
 * - Conflict check: refuses to save if the file was modified on disk
 *   after the client loaded it (expectedModified).
 * - Backup: the previous content is copied to versions/ first.
 * - Atomic write: writes to a .tmp file and renames it over the target,
 *   so a crash never leaves a half-written tab file.
 * - Format conversion: the editor always exports Guitar Pro 7 (.gp).
 *   If the tab was stored in another format (e.g. .gp5), the file is
 *   renamed and config.json is updated.
 *
 * @returns The new filename, mtime and whether the format was converted
 */
export async function saveTabFile(tab: TabInfo, tabFileData: Uint8Array, ext: string, expectedModified?: number): Promise<{ filename: string; modified: number; converted: boolean }> {
    if (!supportedFormatList.includes(ext)) {
        throw new Error("Unsupported file format: " + ext);
    }

    const folderPath = getTabFolderPath(tab);
    const currentFilePath = getTabFilePath(tab);

    if (!await fs.exists(currentFilePath)) {
        throw new Error("Tab file not found");
    }

    // Conflict check: another program modified the file after the client loaded it
    if (typeof expectedModified === "number") {
        const stat = await Deno.stat(currentFilePath);
        const currentModified = stat.mtime?.getTime() ?? 0;
        if (currentModified > expectedModified + 1000) {
            throw new TabFileConflictError();
        }
    }

    // Backup the current content
    await backupTabFile(folderPath, tab.filename, currentFilePath);

    // The editor always writes GP7 (.gp)
    const newFilename = "tab." + ext;
    const newFilePath = path.join(folderPath, newFilename);
    const converted = newFilename !== tab.filename;

    // Atomic write: tmp file + rename
    const tmpFilePath = newFilePath + ".tmp";
    await Deno.writeFile(tmpFilePath, tabFileData);
    await Deno.rename(tmpFilePath, newFilePath);

    if (converted) {
        // Remove the old file (it is backed up in versions/)
        try {
            await Deno.remove(currentFilePath);
        } catch {
            // Ignore, the config points to the new file anyway
        }

        tab.filename = newFilename;
        tab.originalFilename = tab.originalFilename + " (edited)";
        await writeTabInfo(tab);
    }

    await updateConfigJSON(tab.id,async cfg=>{rate(cfg.tab,tabFileData)});
    const newStat = await Deno.stat(newFilePath);
    return {
        filename: newFilename,
        modified: newStat.mtime?.getTime() ?? Date.now(),
        converted,
    };
}

/**
 * Read the tabDir and find the max ID
 */
export async function getNextTabID(): Promise<number> {
    while (true) {
        const nextID = await getNextID();
        const dir = path.join(tabDir, nextID.toString());

        // check if dir exists
        if (!await fs.exists(dir)) {
            return nextID;
        } else {
            console.log(`Tab directory ${dir} already exists, trying next ID`);
        }
    }
}

/**
 * Get the next ID from Deno KV, regardless of existing directories.
 */
async function getNextID(): Promise<number> {
    while (true) {
        const key = ["counter", "tab_id"];
        const res = await kv.get<Deno.KvU64>(key);
        const current = res.value || new Deno.KvU64(0n);
        const next = new Deno.KvU64(current.value + 1n);
        const commit = await kv.atomic()
            .check({
                key,
                versionstamp: res.versionstamp,
            })
            .mutate({
                type: "set",
                key,
                value: next,
            })
            .commit();
        if (commit.ok) {
            return Number(next.value);
        }
    }
}

export async function updateTab(tab: TabInfo, data: UpdateTabInfo) {
    await updateConfigJSON(tab.id,async cfg=>{
        const t=cfg.tab;
        t.title=data.title;t.artist=data.artist;t.public=data.public;
        if(data.ratingSource==="auto"||data.difficulty===null){
            t.ratingSource="auto";
            if(!t.analytics?.score||t.analytics.schemaVersion!==ANALYTICS_VERSION||t.analytics?.score?.version!==ANALYTICS_VERSION)rate(t,await Deno.readFile(getTabFullFilePath(t)));
            if(t.analytics?.score?.totalNotes)t.difficulty=t.analytics.autoDifficulty;
            else delete t.difficulty;
        }else if(typeof data.difficulty==="number"){
            t.ratingSource="manual";t.difficulty=data.difficulty;
        }
    });
}

export async function updateTabFav(tab:TabInfo,data:UpdateTabFav){
    await updateConfigJSON(tab.id,async cfg=>{cfg.tab.fav=data.fav});
}

/** Record the last time a tab was opened so the home page can show recents. */
export async function recordTabAccess(id: string, timestamp = new Date().toISOString()) {
    await updateConfigJSON(id, async (config) => {
        config.tab.lastAccessAt = timestamp;
    });
}

export function getTabFilePath(tab: TabInfo) {
    return path.join(tabDir, tab.id.toString(), tab.filename);
}

export function getTabFullFilePath(tab: TabInfo) {
    return path.resolve(getTabFilePath(tab));
}

export function getTabFolderPath(tab: TabInfo) {
    return path.join(tabDir, tab.id.toString());
}

export function getTabFolderFullPath(tab: TabInfo) {
    return path.resolve(getTabFolderPath(tab));
}

export async function deleteTab(id: string) {
    // Check if tab exists
    await checkTabExists(id);

    // Rename the directory to ./data/tabs/deleted/
    const oldPath = path.join(tabDir, id);
    const newPath = path.join(tabDir, "deleted", id + "-" + Date.now().toString());
    await fs.ensureDir(path.join(tabDir, "deleted"));
    await Deno.rename(oldPath, newPath);
    listCache.delete(id);
}

export async function addAudio(tab: TabInfo, audioFileData: Uint8Array, originalFilename: string) {
    checkAudioFormat(originalFilename);
    checkFilename(originalFilename);

    // To avoid issues with special characters in filenames in different OS
    let filename = sanitize(originalFilename);
    const tabDirPath = path.join(tabDir, tab.id.toString());

    // If flac, will be converted to ogg, so change extension
    if (filename.toLowerCase().endsWith(".flac")) {
        const lastDotIndex = filename.lastIndexOf(".");
        filename = filename.substring(0, lastDotIndex) + ".ogg";

        // Convert flac to ogg
        audioFileData = await flacToOgg(audioFileData);
    }

    // Check if file already exists
    const filePath = path.join(tabDirPath, filename);
    if (await fs.exists(filePath)) {
        throw new Error("Audio file with the same name already exists");
    }

    await Deno.writeFile(filePath, audioFileData);
}

export async function removeAudio(tab: TabInfo, filename: string) {
    checkAudioFormat(filename);
    checkFilename(filename);

    // Check if file exists
    const filePath = path.join(tabDir, tab.id.toString(), filename);
    if (!await fs.exists(filePath)) {
        throw new Error("Audio file not found");
    }

    // Delete file
    await Deno.remove(filePath);

    // Remove metadata from config.json if exists
    await updateConfigJSON(tab.id, async (config) => {
        config.audio = config.audio.filter((a: AudioData) => a.filename !== filename);
    });
}

export async function updateConfigJSON(id: string, callback: (config: ConfigJSON) => Promise<void>) {
    const queue = updateQueues.get(id) || Promise.resolve();
    const newQueue = queue.catch(() => undefined).then(async () => {
        const config = await getConfigJSON(id, true);
        if (!config) {
            throw new Error("Tab not found");
        }
        await callback(config);
        await writeConfigJSON(id, config);
        return config;
    });
    updateQueues.set(id, newQueue);
    const cleanup = () => {
        if (updateQueues.get(id) === newQueue) updateQueues.delete(id);
    };
    void newQueue.then(cleanup, cleanup);
    return newQueue;
}

export async function updateAudio(tab: TabInfo, filename: string, data: SyncRequest) {
    checkAudioFormat(filename);
    checkFilename(filename);

    // Check if file exists
    const filePath = path.join(tabDir, tab.id.toString(), filename);
    if (!await fs.exists(filePath)) {
        throw new Error("Audio file not found");
    }

    await updateConfigJSON(tab.id, async (config) => {
        // Find existing audio entry or create new one
        const existingIndex = config.audio.findIndex((a: AudioData) => a.filename === filename);
        const audioData = AudioDataSchema.parse({
            filename,
            ...data,
        });

        if (existingIndex >= 0) {
            config.audio[existingIndex] = audioData;
        } else {
            config.audio.push(audioData);
        }
    });
}

export async function addYoutube(id: string, videoID: string) {
    await updateConfigJSON(id, async (config) => {
        // Check if already exists
        if (config.youtube.some((y: Youtube) => y.videoID === videoID)) {
            throw new Error("YouTube video already exists");
        }

        config.youtube.push(YoutubeSchema.parse({ videoID }));
    });
}

export async function updateYoutube(id: string, videoID: string, data: SyncRequest) {
    await updateConfigJSON(id, async (config) => {
        const existingIndex = config.youtube.findIndex((y: Youtube) => y.videoID === videoID);
        const youtubeData = YoutubeSchema.parse({
            videoID,
            ...data,
        });

        if (existingIndex >= 0) {
            config.youtube[existingIndex] = youtubeData;
        } else {
            config.youtube.push(youtubeData);
        }
    });
}

export async function removeYoutube(id: string, videoID: string) {
    await updateConfigJSON(id, async (config) => {
        config.youtube = config.youtube.filter((y: Youtube) => y.videoID !== videoID);
    });
}
