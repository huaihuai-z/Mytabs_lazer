const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const io = fs.promises;

function sources(root) {
    return ["mytabs", "MyTabs Pulse"].map(name => path.join(root, name, "data", "tabs"))
        .filter(dir => fs.existsSync(dir) && fs.readdirSync(dir, {withFileTypes:true})
            .some(entry => entry.isDirectory() && /^\d+$/.test(entry.name)));
}

async function merge(dirs, target, progress = () => {}) {
    if (fs.existsSync(target)) throw Error("目标曲库已存在，已停止合并。");
    await io.mkdir(path.dirname(target), {recursive:true});
    const stage = await io.mkdtemp(path.join(path.dirname(target), ".lazer-import-"));
    const seen = new Map();
    const used = new Set();
    let next = 1, duplicates = 0;
    try {
        for (const dir of dirs) {
            const entries = await io.readdir(dir, {withFileTypes:true});
            for (const entry of entries) {
                if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;
                const src = path.join(dir, entry.name);
                const config = JSON.parse(await io.readFile(path.join(src,"config.json"),"utf8"));
                const {tab} = config;
                const files = await io.readdir(src, {withFileTypes:true});
                if (!files.some(f => f.isFile() && f.name === tab.filename) ||
                    files.some(f => f.isSymbolicLink())) throw Error("无效谱面目录 " + src);
                const hash = createHash("sha256");
                for await (const chunk of fs.createReadStream(path.join(src,tab.filename))) hash.update(chunk);
                const key = hash.digest("hex");
                const prior = seen.get(key);
                // Preserve alternate arrangements, attachments and conflicting manual ratings.
                if (prior && prior.dir !== dir && files.length === 2 &&
                    !config.youtube?.length && !config.audio?.length &&
                    (tab.ratingSource !== "manual" ||
                       (prior.tab.ratingSource === "manual" && prior.tab.difficulty === tab.difficulty)) &&
                    (!tab.fav || prior.tab.fav)) {
                    duplicates++;
                    continue;
                }
                let id = entry.name;
                if (used.has(id)) {
                    while (used.has(String(next))) next++;
                    id = String(next++);
                }
                const dest = path.join(stage,id);
                await io.cp(src,dest,{recursive:true,force:false,errorOnExist:true,
                    filter:async file => {
                        if ((await io.lstat(file)).isSymbolicLink()) throw Error("不支持链接 " + file);
                        return true;
                    }});
                if (tab.id !== id) {
                    tab.id = id;
                    await io.writeFile(path.join(dest,"config.json"), JSON.stringify(config,null,2));
                }
                used.add(id);
                seen.set(key,{dir,tab});
                progress(used.size);
            }
        }
        await io.rename(stage,target);
        return {count:used.size,duplicates};
    } catch (error) {
        await io.rm(stage,{recursive:true,force:true});
        throw error;
    }
}

module.exports = {sources,merge};
