import { msg } from "./i18n";
import { fileId, getState } from "./library";
import { get, keys, restore, settings } from "./storage";

const labels = {
  prefs: "全局设置与显示偏好",
  history: "收藏、进度、混音与练习记录",
  scores: "自导入 GP 文件（含内嵌音频）",
  audio: "为本地乐谱添加的外部音频",
  fonts: "自导入 SF2 / SF3 音色库",
  paper: "日夜背景图片与裁剪位置",
};
type Group = keyof typeof labels;
type Part = { group: Group; key: string; data: any; size: number; blob?: Blob };
const gp = /^gp:-?\d+(?:-\d+){1,31}$/;
const font = /^font:-?\d+(?:-\d+){1,31}$/;
const magic = "LIVEGP01";
const limit = 16 * 1024 * 1024;
const sizeText = (n: number) =>
  n < 1048576 ? Math.ceil(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";
function check(ok: unknown) {
  if (!ok) throw Error(msg("备份格式不正确、版本不支持或文件已损坏。"));
}
function pick(obj: any, fields: string) {
  return Object.fromEntries(
    fields
      .split(" ")
      .filter((k) => Object.hasOwn(obj, k))
      .map((k) => [k, obj[k]]),
  );
}
const prefs =
  "language night followTheme paper useImage dayMask nightMask lineColor lineWidth barOpacity tabFont tabSize numberedSize barNumberSize showDynamics expandSlashes expandSimiles multiBarRest techniques octaveCount octaveLines linger waveSkin layout view zoom keys full follow listen rememberTrack font lyrics hints tones chords volume last hideStage lyricSize lyricRows liveStage liveWave liveLyrics";
const meta = "name title artist bars tracks shape content";
const history =
  "track voice mode tick mix speed a b loop gap ramp step target metro metroLevel count each pitchMode delta trackChosen audio lyricTrack";

// Only enumerate user-owned keys. Built-in assets and all song: records
// are outside the backup format, including their linked files.
async function collect() {
  const parts: Part[] = [];
  const add = (group: Group, key: string, data: any, blob?: Blob) =>
    parts.push({ group, key, data, size: blob?.size || 0, blob });
  const global = pick(getState("livegp", {}), prefs);
  if (!gp.test(global.last)) delete global.last;
  if (!font.test(global.font)) delete global.font;
  add("prefs", "livegp", global);
  const ids = new Set<string>();
  for (const k of settings.keys()) {
    const id = k.replace(/^(session|info)/, "");
    if (gp.test(id) && settings.getItem(k)) ids.add(id);
  }
  for (const id of ids) {
    const info = getState("info" + id, {});
    add("history", id, {
      state: pick(getState("session" + id, {}), history),
      ...pick(info, "star recent"),
    });
  }
  for (const k of new Set(await keys())) {
    if (typeof k !== "string") continue;
    if (gp.test(k) || font.test(k)) {
      const info = getState("info" + k, {});
      if (!info.name) continue;
      // Don't read the entire library for a settings-only export.
      parts.push({
        group: gp.test(k) ? "scores" : "fonts",
        key: k,
        data: pick(info, meta),
        size: info.size || 0,
      });
    } else if (k.startsWith("backing:") && gp.test(k.slice(8))) {
      const f = await get(k);
      if (f instanceof Blob)
        add("audio", k, { name: (f as File).name || "audio", type: f.type }, f);
    } else if (k === "paper:day" || k === "paper:night") {
      const v = await get(k);
      if (v?.file)
        add("paper", k, { ...pick(v, "x y zoom"), type: v.file.type }, v.file);
    }
  }
  return parts;
}

// Size-prefixed UTF-8 manifest followed by raw Blob slices. Large embedded
// recordings need neither base64 expansion nor a synchronous compression pass.
async function pack(parts: Part[],progress) {
  const files: Blob[] = [];
  for (const [index,part] of parts.entries()) {
    progress(index+1,parts.length);
    if (part.group === "scores" || part.group === "fonts") {
      const bytes = await get(part.key);
      if (!bytes?.byteLength) throw Error(msg("曲库已变更，请重新打开备份窗口。"));
      part.size = bytes.byteLength;
      files.push(new Blob([bytes]));
    } else if (part.blob) files.push(part.blob);
  }
  const json = JSON.stringify({
    format: "LiveGP",
    version: 1,
    parts: parts.map(({ blob, ...rest }) => rest),
  });
  const header = new Blob([json], { type: "application/json" });
  check(header.size <= limit);
  if (!files.length) return header;
  return new Blob(
    [magic, String(header.size).padStart(8, "0"), header, ...files],
    { type: "application/octet-stream" },
  );
}

async function unpack(file: File) {
  const head = await file.slice(0, 16).text();
  const binary = head.startsWith(magic);
  let offset = binary ? 16 : 0;
  const length = binary ? Number(head.slice(8)) : file.size;
  check(Number.isInteger(length) && length > 0 && length <= limit);
  const manifest = JSON.parse(await file.slice(offset, offset + length).text());
  offset += length;
  check(
    manifest.format === "LiveGP" &&
      manifest.version === 1 &&
      Array.isArray(manifest.parts),
  );
  const seen = new Set<string>();
  const parts: Part[] = [];
  for (const { group, key, data, size } of manifest.parts) {
    const id = group + ":" + key;
    check(
      typeof key === "string" &&
        key.length < 180 &&
        !seen.has(id) &&
        Object.hasOwn(labels, group),
    );
    seen.add(id);
    check(data && typeof data === "object" && !Array.isArray(data));
    check(
      Number.isSafeInteger(size) && size >= 0 && offset + size <= file.size,
    );
    const valid = {
      prefs: key === "livegp",
      history: gp.test(key),
      scores: gp.test(key),
      audio: key.startsWith("backing:") && gp.test(key.slice(8)),
      fonts: font.test(key),
      paper: key === "paper:day" || key === "paper:night",
    };
    check(
      valid[group] &&
        (size === 0
          ? group === "prefs" || group === "history"
          : binary && group !== "prefs" && group !== "history"),
    );
    parts.push({
      group,
      key,
      data,
      size,
      blob: size ? file.slice(offset, offset + size) : undefined,
    });
    offset += size;
  }
  check(offset === file.size && parts.length);
  return parts;
}

function validateFields(obj: any) {
  check(obj && typeof obj === "object" && !Array.isArray(obj));
  for (const [key, value] of Object.entries(obj)) {
    check(!["__proto__", "constructor", "prototype"].includes(key));
    if (typeof value === "string")
      check(value.length <= 160 && !/[<>"'&]/.test(value));
    else
      check(
        value === null || typeof value === "boolean" || Number.isFinite(value),
      );
  }
}
import {validPoints} from "./alignment";
function session(raw: any) {
  const result = pick(raw, history);
  const { mix, audio, ...fields } = result;
  validateFields(fields);
  if ("speed" in fields) check(fields.speed > 0 && fields.speed <= 500);
  if ("track" in fields)
    check(Number.isInteger(fields.track) && fields.track >= 0);
  if ("tick" in fields) check(Number.isFinite(fields.tick) && fields.tick >= 0);
  if (audio !== undefined) {
    const {points,...rest}=audio;
    validateFields(rest);
    if(points!==undefined) {
      check(validPoints(points));
      audio.points=points.map(({time,audio})=>({time,audio}));
    }
  }
  if (mix !== undefined) {
    check(mix && typeof mix === "object" && !Array.isArray(mix));
    for (const [i, ch] of Object.entries<any>(mix)) {
      check(/^\d+$/.test(i));
      const { replace, ...channel } = ch;
      validateFields(channel);
      check(replace && typeof replace === "object" && !Array.isArray(replace));
      for (const value of Object.values(replace))
        check(Number.isInteger(value));
    }
  }
  return result;
}
async function apply(parts: Part[],progress) {
  const records = new Map<string, string>(),
    assets: [string, unknown][] = [];
  const merge = (id: string, fields: any) =>
    records.set(
      id,
      JSON.stringify({
        ...getState(id, {}),
        ...JSON.parse(records.get(id) || "{}"),
        ...fields,
      }),
    );
  for (const [index,{ group, key, data, blob, size }] of parts.entries()) {
    progress(index+1,parts.length);
    if (group === "prefs") {
      const values = pick(data, prefs);
      validateFields(values);
      if ("zoom" in values) check(values.zoom >= 0.25 && values.zoom <= 4);
      if ("lineWidth" in values)
        check(values.lineWidth >= 1 && values.lineWidth <= 10);
      if (values.last && !gp.test(values.last)) delete values.last;
      if (values.font && !font.test(values.font)) delete values.font;
      merge(key, values);
    } else if (group === "history") {
      records.set("session" + key, JSON.stringify(session(data.state)));
      const flags = pick(data, "star recent");
      validateFields(flags);
      merge("info" + key, flags);
    } else if (group === "scores" || group === "fonts") {
      check(typeof data.name === "string" && data.name.length > 0);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const strong = key.split("-").length === 32;
      if (strong && !crypto.subtle)
        throw Error(msg("请在 HTTPS 或 localhost 下校验此备份。"));
      check(
        (await fileId(group === "scores" ? "gp:" : "font:", bytes, strong)) ===
          key,
      );
      if (data.tracks)
        check(
          Array.isArray(data.tracks) &&
            data.tracks.every((t) => typeof t === "string"),
        );
      for (const field of ["title", "artist", "shape", "content"])
        if (data[field] != null) check(typeof data[field] === "string");
      merge("info" + key, { ...pick(data, meta), id: key, size });
      assets.push([key, bytes]);
    } else {
      const f = new File(
        [blob],
        group === "paper" ? "background" : String(data.name),
        { type: String(data.type) },
      );
      if (group === "paper") {
        check(
          [data.x, data.y, data.zoom].every(Number.isFinite) && data.zoom > 0,
        );
        assets.push([key, { file: f, ...pick(data, "x y zoom") }]);
      } else assets.push([key, f]);
    }
  }
  await restore(records, assets);
}

export function showBackup(host: HTMLElement, busy: (on: boolean) => void) {
  const dialog = document.createElement("div");
  dialog.id = "backupDialog";
  dialog.innerHTML = `<p>${msg("仅在本机处理，不含内置示例谱、示例记录和默认音色库。")}</p>
  <div class="line equalActions"><button id="out">${msg("导出数据")}</button><button id="in">${msg("选择备份导入")}</button>
  <input hidden type="file" accept=".json,.livegp" /></div>
  <section></section><p role="status"></p><button class="primary" disabled>${msg("准备中…")}</button>
  <details hidden><summary>${msg("没有开始下载？")}</summary>
  <div class="backupActions"><a>${msg("手动保存备份文件")}</a>
    <button hidden id="saveCopy">${msg("把文件分享到")}</button>
  </div></details>`;
  host.append(dialog);
  const q = (s: string) => dialog.querySelector<HTMLElement>(s);
  const input = dialog.querySelector("input"),
    status = q("[role=status]"),
    list = q("section");
  const action = dialog.querySelector<HTMLButtonElement>(".primary"),
    link = dialog.querySelector("a");
  const share = q("#saveCopy");
  const fallback = dialog.querySelector("details");
  let parts: Part[] = [],
    importing = false,
    previewId = 0,
    working = false,
    url = "";
  const clear = () => {
    if (url) setTimeout(URL.revokeObjectURL.bind(URL, url), 30000);
    url = "";
    fallback.hidden = true;
    fallback.open = false;
    link.removeAttribute("href");
    share.hidden = true;
    share.onclick = null;
  };
  const selected = () =>
    parts.filter(
      (p) =>
        list.querySelector<HTMLInputElement>("input[value=" + p.group + "]")
          ?.checked,
    );
  function update() {
    clear();
    const chosen = selected();
    action.disabled = !chosen.length;
    action.textContent = msg(importing ? "确认恢复并刷新" : "生成并下载备份");
    const total = chosen.reduce(
      (s, p) => s + p.size + new Blob([JSON.stringify(p.data)]).size,
      0,
    );
    status.textContent =
      msg("已选约 {0}。", sizeText(total)) + " " +
      msg(importing
        ? "覆盖所选的同一文件及对应记录，其他数据保留。"
        : "仅设置和记录保存为 JSON，含文件时保存为 .livegp。");
    if (
      chosen.some((p) => p.group === "audio" || p.group === "history") &&
      !chosen.some((p) => p.group === "scores")
    )
      status.textContent += " " + msg("需另有相同 GP 文件才能关联记录或音频。");
  }
  async function display(file?: File) {
    if (working) return;
    // Previews can supersede each other. Only an actual export/restore locks
    // the dialog, so opening a file never waits on the initial library scan.
    const id = ++previewId;
    clear();
    parts = [];
    list.replaceChildren();
    action.disabled = true;
    action.textContent = msg("准备中…");
    status.textContent = msg("正在读取…");
    try {
      const result = file ? await unpack(file) : await collect();
      if (id !== previewId || !dialog.isConnected) return;
      importing = !!file;
      parts = result;
      for (const [key, label] of Object.entries(labels)) {
        const rows = parts.filter((p) => p.group === key);
        if (!rows.length) continue;
        const line = document.createElement("label"),
          box = document.createElement("input");
        box.type = "checkbox";
        box.value = key;
        box.checked = importing || key === "prefs" || key === "history";
        box.onchange = update;
        line.append(box, msg(label) + (key === "prefs" ? "" : " · " + rows.length));
        list.append(line);
      }
      update();
    } catch {
      if (id !== previewId || !dialog.isConnected) return;
      status.textContent = msg("无法读取，请选择有效的 LiveGP 备份。");
      action.textContent = msg("无法继续");
    }
  }
  q("#out").onclick = () => display();
  q("#in").onclick = () => {
    if (!working) input.click();
  };
  input.onchange = () => {
    const f = input.files[0];
    input.value = "";
    if (f) display(f);
  };
  action.onclick = async () => {
    if (working) return;
    working = true;
    const controls = host.closest("dialog").querySelectorAll<HTMLButtonElement>("#in, #out, .title button");
    controls.forEach(button => button.disabled = true);
    action.disabled = true;
    list.inert = true;
    try {
      const chosen = selected();
      const progress=(i,n)=>status.textContent=msg(importing?"校验并恢复":"生成备份")+" · "+i+" / "+n;
      if (importing) {
        status.textContent = msg("正在校验并恢复…");
        busy(true);
        await apply(chosen,progress);
        location.reload();
        return;
      }
      clear();
      status.textContent = msg("正在生成备份…");
      const blob = await pack(chosen,progress);
      link.href = url = URL.createObjectURL(blob);
      link.download =
        "LiveGP-" +
        new Date().toISOString().slice(0, 10) +
        (blob.type === "application/json" ? ".json" : ".livegp");
      fallback.hidden = false;
      status.textContent = msg("已请求下载 {0}",link.download) + " · " + sizeText(blob.size);
      link.click();
      const files = [new File([blob], link.download, { type: blob.type })];
      if (navigator.canShare?.({ files })) {
        share.hidden = false;
        share.onclick = async () => {
          try {
            await navigator.share({ files });
          } catch (err) {
            if (err.name !== "AbortError") {
              share.hidden = true;
              status.textContent = msg("无法分享文件，请点击「手动保存备份文件」。");
            }
          }
        };
      }
    } catch (e) {
      busy(false);
      status.textContent = e.message || msg("操作失败，请重试。");
    } finally {
      working = false;
      controls.forEach(button => button.disabled = false);
      action.disabled = false;
      list.inert = false;
    }
  };
  display();
  return {
    get working() { return working; },
    dispose() {
      previewId++;
      clear();
      dialog.remove();
    },
  };
}

