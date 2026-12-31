import { msg } from "./i18n";
import { fetchMedia } from "./install";
import { get, set, del, keys, settings } from "./storage";
type Asset = {name:string, url:string, parts?:string[], size?:number, chunk?:number};
declare const __songs__: Asset[], __fonts__: Asset[];
export const songs = __songs__.map(asset => ({...asset, id: "song:" + asset.name}));
export const fonts = __fonts__.map(asset => ({...asset, id: "sf:" + asset.name}));
export const getState = (key, defaults: any) => {
  try {
    return Object.assign(
      {},
      defaults,
      JSON.parse(settings.getItem(key) || "{}"),
    );
  } catch {
    return { ...defaults };
  }
};
export function save(key, data) {
  try {
    settings.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    warn(msg("浏览器空间不足，未能保存设置"));
    return false;
  }
}
let timeout;
export function warn(msg) {
  const el = document.querySelector<HTMLElement>("#notice");
  el.hidden = false;
  el.textContent = msg;
  clearTimeout(timeout);
  timeout = setTimeout(() => (el.hidden = true), 4500);
}
export async function read(item) {
  if (item.url && item.parts) {
    // A score usually fits in one part. Use that buffer directly. For the
    // soundfont overlap two downloads, keeping peak memory bounded on phones.
    if (item.parts.length === 1) {
      const part = await read({url:item.parts[0],name:item.name,size:item.size});
      if (part.length !== item.size) throw Error(msg("资源不完整 {0}", item.name));
      return part;
    }
    const bytes = new Uint8Array(item.size);
    let offset = 0;
    for (let i = 0; i < item.parts.length; i += 2) {
      const pair = await Promise.all(
        item.parts.slice(i, i + 2).map((url,j) => read({
          url, name:item.name, size:Math.min(item.chunk,item.size - (i+j)*item.chunk)
        })),
      );
      for (const part of pair) {
        if (offset + part.length > bytes.length) throw Error(msg("资源不完整 {0}", item.name));
        bytes.set(part, offset);
        offset += part.length;
      }
    }
    if (offset !== bytes.length) throw Error(msg("资源不完整 {0}", item.name));
    return bytes;
  }
  if (item.url) {
    const r = await fetchMedia(item.url,item.size);
    if (!r.ok) throw Error(msg("资源加载失败 {0}", item.name));
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (item.size && bytes.length !== item.size) throw Error(msg("资源不完整 {0}", item.name));
    return bytes;
  }
  return item.bytes || (await get(item.id));
}
export async function customLibrary() {
  const ids = await keys();
  const entries = (prefix: string) => ids
    .filter(k => String(k).startsWith(prefix))
    .map(id => ({ ...getState("info" + id, {}), id }))
    .filter(x => x.name);
  return {fonts: entries("font:"), songs: entries("gp:")};
}
export async function erase(item, clear) {
  await del(item.id);
  await del("backing:" + item.id);
  settings.removeItem("info" + item.id);
  if (clear) settings.removeItem("session" + item.id);
}
export function describe(score) {
  // Identify changed measures even when the durations remain unchanged.
  // Sort per-track summaries to allow track reordering without losing a loop.
  const content = score.masterBars
    .map((m) => {
      let hash = 0;
      const parts = score.tracks
        .map((t) =>
          t.staves
            .map((st) =>
              st.bars[m.index]?.voices
                .map((v) =>
                  v.beats
                    .map((b) =>
                      [
                        b.playbackStart,
                        b.playbackDuration,
                        ...b.notes.map((n) =>
                          [n.realValue, n.string, n.fret].join("."),
                        ),
                      ].join(","),
                    )
                    .join(";"),
                )
                .join("|"),
            )
            .join("/"),
        )
        .sort();
      const text = [
        m.isRepeatStart,
        m.repeatCount,
        m.alternateEndings,
        ...parts,
      ].join(":");
      for (let i = 0; i < text.length; i++)
        hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
      return (hash >>> 0).toString(36);
    })
    .join(",");
  return {
    content,
    artist: score.artist,
    title: score.title,
    bars: score.masterBars.length,
    tracks: score.tracks.map(
      (t) => t.name + "|" + t.staves[0].tuning.join(","),
    ),
    shape: score.masterBars.map((b) => b.calculateDuration()).join(","),
  };
}
export async function fileId(prefix, bytes: Uint8Array<ArrayBuffer>, secure = !!crypto.subtle) {
  if (secure) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return prefix + Array.from(new Uint8Array(digest)).join("-");
  }
  // Preserve IDs used by HTTP/WebView backups. Yield between chunks so a
  // large local SF2 does not block controls for the duration of the scan.
  let hash = -2128831035;
  const chunk = 4 * 1024 * 1024;
  for (let start = 0; start < bytes.length; start += chunk) {
    if (start) await new Promise<void>(resolve => setTimeout(resolve, 0));
    const end = Math.min(start + chunk, bytes.length);
    for (let i = start; i < end; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  }
  return prefix + hash + "-" + bytes.length;
}
export async function putFile(
  file,
  bytes,
  prefix,
  info = {},
  replace?,
  inherit = false,
) {
  const id = await fileId(prefix,bytes),
    old = getState("info" + id, {});
  const item: any = { ...old, ...info, name: file.name, id, size: file.size };
  // A key lookup avoids deserializing an entire bank on duplicate import.
  if (old.name && (await keys()).includes(id)) return { ...old, id };
  try {
    await set(id, bytes);
    if (!save("info" + id, item)) throw Error(msg("无法保存曲库索引"));
    if (replace && replace.id !== id) {
      if (inherit) {
        const p = getState("session" + replace.id, {});
        const match = (i) => {
          let name = replace.tracks[i];
          return replace.tracks.indexOf(name) ===
            replace.tracks.lastIndexOf(name) &&
            item.tracks.indexOf(name) === item.tracks.lastIndexOf(name)
            ? item.tracks.indexOf(name)
            : -1;
        };
        p.track = Math.max(0, match(p.track));
        p.lyricTrack = p.lyricTrack>=0 ? match(p.lyricTrack) : -1;
        p.voice = -1;
        const mix = {};
        for (const i in p.mix) if (match(i) >= 0) mix[match(i)] = p.mix[i];
        p.mix = mix;
        if (
          replace.shape !== item.shape ||
          (replace.content && replace.content !== item.content)
        ) {
          Object.assign(p, { tick: 0, loop: false, a: 0, b: 0 });
          if(p.audio)delete p.audio.points;
          warn(msg("乐谱内容或反复有变化，请重新选择循环范围"));
        }
        if (!save("session" + id, p)) throw Error(msg("无法继承设置"));
      }
    }
  } catch {
    warn(msg("无法持久保存文件，本次临时加载"));
    item.bytes = bytes;
  }
  return item;
}

