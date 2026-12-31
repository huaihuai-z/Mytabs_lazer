import { msg } from "./i18n";
import { get, set, del } from "./storage";
import { warn } from "./library";

type Crop = { file: Blob; x: number; y: number; zoom: number };
type Picture = Crop & { image: HTMLImageElement };
type Slot = "day" | "night";
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const key = (slot: Slot) => "paper:" + slot;

async function decode(crop: Crop): Promise<Picture> {
  const image = new Image();
  image.src = URL.createObjectURL(crop.file);
  try {
    await image.decode();
    return { ...crop, image };
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// Store the position within the available pan range, not absolute pixels.
// This keeps the selected edges reachable on rotation and layout changes.
function draw(
  canvas: HTMLCanvasElement,
  picture: Picture,
  mask: number,
  night: boolean,
) {
  const { image, x, y, zoom } = picture;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const scale =
    Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom;
  const dx = image.naturalWidth * scale - w,
    dy = image.naturalHeight * scale - h;
  const density = Math.min(devicePixelRatio, 2, 4096 / Math.max(w, h));
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.drawImage(image, -x * dx, -y * dy, w + dx, h + dy);
  ctx.globalAlpha = mask / 100;
  ctx.fillStyle = night ? "#000" : "#fff";
  ctx.fillRect(0, 0, w, h);
  return { dx, dy };
}

export function createPaper(g, persist) {
  const main = document.querySelector("main");
  const background = document.createElement("canvas");
  background.id = "paperImage";
  background.setAttribute("aria-hidden", "true");
  main.prepend(background);
  const pictures: Partial<Record<Slot, Picture>> = {};
  const editor = document.createElement("dialog");
  editor.id = "cropEditor";
  editor.setAttribute("aria-label", "裁剪背景");
  editor.innerHTML = `<div class="title"><b></b><button aria-label="取消裁剪"><i data-lucide="x"></i></button></div>
    <article><canvas id="cropView"></canvas>
    <small>拖动图片取景，或用下方滑块微调。裁剪框跟随当前谱面比例。</small>
    <label>缩放<input type="range" min="100" max="500" id="cropZoom"><output></output></label>
    <label>水平<input type="range" min="0" max="1000" id="cropX"></label>
    <label>垂直<input type="range" min="0" max="1000" id="cropY"></label>
    <label>蒙版预览<input type="checkbox" id="maskPreview"></label>
    <div class="line equalActions"><button id="centerCrop">重置取景</button><button id="applyCrop" class="primary">应用背景</button></div>
    <small role="alert"></small></article>`;
  document.body.append(editor);
  const view = editor.querySelector("canvas");
  const input = (id: string) =>
    editor.querySelector<HTMLInputElement>("#" + id);
  const zoom = input("cropZoom"),
    x = input("cropX"),
    y = input("cropY");
  const preview = input("maskPreview"),
    apply = input("applyCrop");
  const error = editor.querySelector<HTMLElement>("[role=alert]");
  let draft: Picture,
    slot: Slot,
    bounds,
    drag,
    saving = false;
  const mask = (night: boolean) => (night ? g.nightMask : g.dayMask);
  function paint() {
    const picture =
      pictures[g.night ? "night" : "day"] || (g.night && pictures.day);
    background.hidden = !g.useImage || !picture;
    if (!background.hidden) draw(background, picture, mask(g.night), g.night);
    main.style.setProperty(
      "--cursor",
      g.lineColor === "主题"
        ? "var(--accent)"
        : { 海蓝: "#3096f6", 珊瑚: "#f35b50", 紫罗兰: "#a070ed" }[g.lineColor],
    );
    main.style.setProperty("--bar-opacity", String(g.barOpacity / 100));
    main.style.setProperty("--cursor-width", g.lineWidth + "px");
  }
  function redraw() {
    if (!editor.open || !draft) return;
    view.style.aspectRatio = String(
      main.clientWidth / Math.max(1, main.clientHeight),
    );
    const dark = slot === "night";
    bounds = draw(view, draft, preview.checked ? mask(dark) : 0, dark);
    x.value = String(draft.x * 1000);
    y.value = String(draft.y * 1000);
    x.disabled = !bounds || bounds.dx < 0.01;
    y.disabled = !bounds || bounds.dy < 0.01;
    zoom.value = String(draft.zoom * 100);
    editor.querySelector("output").textContent = zoom.value + "%";
  }
  new ResizeObserver(() => {
    paint();
    redraw();
  }).observe(main);
  new ResizeObserver(redraw).observe(view);
  editor.oninput = () => {
    draft.zoom = +zoom.value / 100;
    draft.x = +x.value / 1000;
    draft.y = +y.value / 1000;
    redraw();
  };
  view.onpointerdown = (e) => {
    if (!bounds || !e.isPrimary) return;
    view.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, left: draft.x, top: draft.y };
  };
  view.onpointermove = (e) => {
    if (!drag || !view.hasPointerCapture(e.pointerId)) return;
    if (bounds.dx > 0.01)
      draft.x = clamp(drag.left - (e.clientX - drag.x) / bounds.dx);
    if (bounds.dy > 0.01)
      draft.y = clamp(drag.top - (e.clientY - drag.y) / bounds.dy);
    redraw();
  };
  view.onlostpointercapture = () => {
    drag = null;
  };
  input("centerCrop").onclick = () => {
    Object.assign(draft, { x: 0.5, y: 0.5, zoom: 1 });
    redraw();
  };
  editor.querySelector("button").onclick = () => {
    if (!saving) editor.close();
  };
  editor.oncancel = (e) => {
    if (saving) e.preventDefault();
  };
  editor.onclose = () => {
    // A queued close event can arrive after the next crop has opened.
    if (!editor.open) draft = null;
  };
  apply.onclick = async () => {
    if (saving) return;
    saving = apply.disabled = true;
    try {
      const { file, x, y, zoom } = draft;
      await set(key(slot), { file, x, y, zoom });
      pictures[slot] = { ...draft, x, y, zoom };
      g.useImage = true;
      persist();
      editor.close();
      paint();
      mount();
    } catch {
      error.textContent = msg("图片保存失败，请检查浏览器存储空间。");
    } finally {
      saving = apply.disabled = false;
    }
  };
  function edit(which: Slot, picture: Picture) {
    slot = which;
    draft = { ...picture };
    error.textContent = "";
    preview.checked = false;
    editor.querySelector("b").textContent =
      msg(slot === "day" ? "白天" : "夜间") + " · " + msg("裁剪背景");
    editor.showModal();
    redraw();
  }
  const slots: Slot[] = ["day", "night"];
  function mount() {
    const box = document.querySelector<HTMLElement>("#paperSettings");
    if (!box) return;
    const syncPaper = () => document.querySelectorAll<HTMLInputElement>(".papers input").forEach(el => {
      el.checked = !g.useImage && el.value === g.paper;
    });
    syncPaper();
    box.innerHTML = `<label>${msg("使用图片背景")}<input type="checkbox" id="useImage" ${g.useImage ? "checked" : ""} ${pictures.day || pictures.night ? "" : "disabled"}></label>
      ${slots
        .map(
          (
            s,
          ) => `<div class="line" data-slot="${s}"><b>${msg(s === "day" ? "白天" : "夜间")}</b>
      <input hidden type="file" accept="image/jpeg,image/png,image/webp">
      <button>${msg(pictures[s] ? "更换" : "选择图片")}</button>
      ${pictures[s] ? "<button>"+msg("裁剪")+"</button><button>"+msg("移除")+"</button>" : ""}</div>`,
        )
        .join("")}
      <small>${msg("仅保存在当前浏览器。未设置夜间图片时，沿用白天图片并加黑色蒙版。")}</small>
      ${[
        ["dayMask", "白天白色蒙版"],
        ["nightMask", "夜间黑色蒙版"],
        ["barOpacity", "小节高亮"],
      ]
        .map(
          ([k, title]) =>
            `<label ${k !== "barOpacity" ? 'class="pictureMask"' : ""}>${msg(title)}<input type="range" data-paper="${k}" min="0" max="${k === "barOpacity" ? 40 : 100}" value="${g[k]}"><output>${g[k]}%</output></label>`,
        )
        .join("")}`;
    box.querySelector<HTMLInputElement>("#useImage").onchange = (e) => {
      g.useImage = (e.target as HTMLInputElement).checked;
      syncPaper();
      paint();
      persist();
    };
    box.querySelectorAll<HTMLInputElement>("[data-paper]").forEach((range) => {
      range.oninput = () => {
        g[range.dataset.paper] = +range.value;
        range.nextElementSibling.textContent = range.value + "%";
        paint();
      };
      range.onchange = persist;
    });
    for (const s of slots) {
      const row = box.querySelector<HTMLElement>('[data-slot="' + s + '"]');
      const file = row.querySelector("input");
      const [choose, crop, remove] = row.querySelectorAll("button");
      choose.onclick = () => file.click();
      file.onchange = async () => {
        const source = file.files[0];
        file.value = "";
        if (!source) return;
        try {
          if (!/^image\/(png|jpeg|webp)$/.test(source.type)) throw Error();
          const picture = await decode({
            file: source,
            x: 0.5,
            y: 0.5,
            zoom: 1,
          });
          if (box.isConnected && !editor.open && box.closest("dialog").open)
            edit(s, picture);
        } catch {
          box.querySelector("small").textContent =
            msg("无法读取图片，请选择 JPG、PNG 或 WebP。");
        }
      };
      if (crop) crop.onclick = () => edit(s, pictures[s]);
      if (remove)
        remove.onclick = async () => {
          if (!confirm(msg("移除这张背景图片和裁剪设置？"))) return;
          try {
            await del(key(s));
            delete pictures[s];
            if (!pictures.day && !pictures.night) g.useImage = false;
            paint();
            persist();
            mount();
          } catch {
            warn(msg("移除图片失败"));
          }
        };
    }
  }
  void Promise.all(
    slots.map(async (s) => {
      try {
        const stored = await get<Crop>(key(s));
        if (stored) pictures[s] = await decode(stored);
      } catch {
        if (g.useImage) warn(msg("背景读取失败，暂用纯色谱纸"));
      }
    }),
  ).then(() => {
    paint();
    mount();
  });
  return { paint, mount };
}

