import { msg } from "./i18n";
import { get, set, del } from "./storage";
import { warn } from "./library";
import { alignment,validPoints,type SyncPoint } from "./alignment";
import { analyzeAudio } from "./spectrum";

const el = (id: string): any => document.getElementById(id);
export function createBacking(toggle, jump, mix, persist, settings) {
  const skins = {
    sea: ["#edf5ff", "#246cca", "#122339", "#74c1ff"],
    iris: ["#f4efff", "#7551be", "#231d35", "#c4a5ff"],
    amber: ["#fff5e4", "#b76009", "#302419", "#ffbf62"],
    rose: ["#fff0f4", "#bc4167", "#331e2a", "#ff96b7"],
  };
  const skin = el("waveSkin");
  skin.value = settings.waveSkin;
  skin.onchange = () => {
    settings.waveSkin = skin.value;
    persist();
    draw();
  };
  let tint = "";
  const panel = el("audioPanel"),
    lane = el("audioLane"),
    strip = lane.querySelector("canvas"),
    plot = el("audioPlot");
  const audio = new Audio();
  audio.preload = "auto";
  audio.preservesPitch = true;
  let meta: any = {},
    session: any,
    trackKey = "",
    timeline = [],
    clock = alignment([]),
    url = "",
    label = "",
    external = false;
  let serial = 0,
    graph: { peaks: Float32Array; bitmap: HTMLCanvasElement; duration: number },
    cursor = 0,
    active = false,
    master = 1,
    blocked = false;
  let viewStart = 0,
    viewSpan = 1,
    stripStart = 0,
    visualTime = 0,
    visualStamp = 0,
    visualSpeed = 1,
    clockStamp = 0,
    pending = false,
    forceSeek = false;
  // Only cache the current viewport and a short margin, never the full track.
  const layers = new Map<HTMLCanvasElement, {
    image: HTMLCanvasElement; start: number; span: number; delay: number;
    wave: string; width: number; height: number; dpr: number;
  }>();
  const pref = () => session?.audio;
  let concert=false;
  function updateLane(){
    lane.hidden=!url || !(concert?settings.liveWave:pref()?.lane);
    draw();
  }
  let selected=-1, drag:null|{id:number;time:number;start:number;span:number}=null;
  function syncControls(){
    const list=el("syncList"), points=clock.points;
    if(!points[selected]) selected=points.length?0:-1;
    list.replaceChildren(...points.map((p,i)=>new Option((i+1)+" · "+msg("谱 {0} s",p.time.toFixed(3)),String(i))));
    if(!points.length)list.add(new Option(msg("暂无同步点"),"-1"));
    list.value=String(selected);
    el("syncTime").value=points[selected]?.audio.toFixed(3)??"";
    list.disabled=el("syncTime").disabled=el("deleteSync").disabled=selected<0;
  }
  function edit(points:SyncPoint[],index:number){
    if(!validPoints(points)){
      el("syncMessage").textContent=msg("谱面和音频时间都必须递增，不能重叠或越过相邻点。");
      syncControls();draw();return;
    }
    selected=index;
    pref().points=points;
    rebuild();
    change();
  }
  function rebuild(){
    clock=alignment(timeline,meta.padding,meta.rate,pref()?.points);
    layers.clear();
    syncControls();
    el("syncMessage").textContent=pref()?.points?msg("自定义对齐"):"";
  }
  el("syncList").onchange=e=>{
    selected=+e.target.value;
    syncControls();
    jump(clock.tickAt(clock.points[selected].time));
    draw();
  };
  el("addSync").onclick=()=>{
    const points=clock.points.slice();
    const time=Math.max(0,Math.min(cursor,clock.seconds));
    const index=points.filter(p=>p.time<time).length;
    points.splice(index,0,{time,audio:clock.audioAt(time)});
    edit(points,index);
  };
  el("deleteSync").onclick=()=>{
    if(selected>=0)edit(clock.points.filter((_,i)=>i!==selected),Math.min(selected,clock.count-2));
  };
  el("syncTime").onchange=e=>{
    const audio=e.target.valueAsNumber;
    if(selected>=0)edit(clock.points.map((p,i)=>i===selected?{...p,audio}:p),selected);
  };
  const plotTime=e=>Math.max(0,Math.min(clock.seconds,drag.start+
    drag.span*(e.clientX-plot.getBoundingClientRect().left)/plot.clientWidth));
  plot.onpointerdown=e=>{
    if(drag || e.offsetY>28 || !clock.count)return;
    let distance=15,hit=-1;
    clock.points.forEach((p,i)=>{
      const d=Math.abs((p.time-viewStart)*plot.clientWidth/viewSpan-e.offsetX);
      if(d<distance){hit=i;distance=d;}
    });
    if(hit<0)return;
    selected=hit;
    drag={id:e.pointerId,time:clock.points[hit].time,start:viewStart,span:viewSpan};
    plot.setPointerCapture(e.pointerId);
    syncControls();draw();
  };
  plot.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    drag.time=plotTime(e);
    el("syncMessage").textContent=msg("谱面位置 {0} s",drag.time.toFixed(3));
    draw();
  };
  plot.onpointercancel=()=>{drag=null;el("syncMessage").textContent=pref()?.points?msg("自定义对齐"):"";draw();};
  plot.onpointerup=e=>{
    if(drag?.id!==e.pointerId){
      if(!drag)jump(clock.tickAt(viewStart+(e.offsetX/plot.clientWidth)*viewSpan));
      return;
    }
    const {time}=drag;
    drag=null;
    if(time!==clock.points[selected].time)
      edit(clock.points.map((p,i)=>i===selected?{...p,time}:p),selected);
    else draw();
  };
  // MediaElement.volume is capped at unity. Add a gain node only for boosts.
  let boost: GainNode;
  function ensureBoost(level: number) {
    if (!boost && level > 1 && url && window.AudioContext) {
      try {
        const context = new AudioContext();
        const gain = context.createGain();
        context
          .createMediaElementSource(audio)
          .connect(gain)
          .connect(context.destination);
        boost = gain;
      } catch {
        warn(msg("当前浏览器无法放大音频轨，已限制在 100%"));
      }
    }
    if (boost) {
      boost.gain.value = Math.max(1, level);
      const context = boost.context as AudioContext;
      if (context.state === "suspended") void context.resume().catch(() => {});
    }
  }
  function volume() {
    if (!pref()) return;
    const level = (master * pref().volume) / 100;
    ensureBoost(level);
    audio.volume = Math.min(1, level);
    audio.muted =
      pref().mute ||
      (!pref().solo &&
        (session.mode === "独奏" ||
          (session.mode === "全曲" &&
            Object.values<any>(session.mix).some((x) => x.solo))));
  }
  function status() {
    if (!pref()) return;
    const a = pref(),
      name = external
        ? "本地关联"
        : url
          ? "GP 内嵌"
          : meta.name
            ? "等待关联"
            : "未关联";
    el("audioInfo").textContent = [
      msg(name),
      label || meta.name || (url ? msg("内嵌音频") : ""),
      msg("{0} 个同步点",clock.count),
      msg(url
        ? graph
          ? "波形与频谱已就绪"
          : "正在分析音频"
        : "选择对应音频后按谱内时间对齐"),
    ]
      .filter(Boolean)
      .join(" · ");
    el("audioControls").hidden = !url;
    el("disconnectAudio").hidden = !external;
    el("audioBtn").querySelector("span").textContent = msg(url
      ? a.solo
        ? "音频独奏"
        : a.mute
          ? "音频静音"
          : "音频轨"
      : meta.name
        ? "关联音频"
        : "音频轨");
    el("audioBtn").classList.toggle("selected", !!url && !a.mute);
    el("audioBtn").title = el("audioInfo").textContent;
    el("audioMute").classList.toggle("selected", a.mute);
    el("audioMute").textContent = msg(a.mute ? "取消静音" : "静音");
    el("audioSolo").classList.toggle("selected", a.solo);
    el("audioGain").value = a.volume;
    el("audioLevel").textContent = a.volume + "%";
    el("audioDelay").value = a.delay;
    el("showLane").checked = a.lane;
    updateLane();
    volume();
    draw();
  }
  function stop() {
    audio.pause();
    active = false;
    el("audioPlay").textContent = msg("播放");
    draw();
  }
  function release() {
    drag=null;
    forceSeek=true;
    cancelAnalysis?.();
    serial++;
    stop();
    audio.removeAttribute("src");
    audio.load();
    if (url) URL.revokeObjectURL(url);
    url = "";
    graph = null;
    layers.clear();
    tint = "";
    external = false;
    label = "";
    blocked = false;
    lane.hidden = true;
  }
  let cancelAnalysis: (() => void) | undefined;
  // At most two compact, uncolored analyses (<4 MB total). No PCM or source
  // files are retained, and a replacement with the same name cannot hit.
  const recent = new Map<string, ReturnType<typeof analyzeAudio>>();
  function background(channels: Float32Array[], duration: number) {
    return new Promise<ReturnType<typeof analyzeAudio> | null>(
      (resolve, reject) => {
        const worker = new Worker(
          new URL("./spectrum.worker.ts", import.meta.url),
          { type: "module" },
        );
        function finish() {
          worker.terminate();
          cancelAnalysis = undefined;
        }
        cancelAnalysis = () => {
          finish();
          resolve(null);
        };
        worker.onmessage = (event) => {
          finish();
          resolve(event.data);
        };
        worker.onerror = worker.onmessageerror = () => {
          finish();
          reject();
        };
        try {
          worker.postMessage(
            { channels, duration },
            channels.map((c) => c.buffer),
          );
        } catch (err) {
          finish();
          reject(err);
        }
      },
    );
  }
  async function load(
    blob: Blob,
    name: string,
    linked: boolean,
    remember = linked,
  ) {
    cancelAnalysis?.();
    const token = ++serial;
    try {
      const bytes = await blob.arrayBuffer();
      if (token !== serial) return;
      const key = crypto.subtle
        ? Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          ).join(".")
        : "";
      if (token !== serial) return;
      const decode = async (bytes: ArrayBuffer) => {
        const buffer = await new OfflineAudioContext(
          1,
          1,
          16000,
        ).decodeAudioData(bytes);
        return {
          channels: Array.from({ length: buffer.numberOfChannels }, (_, i) =>
            buffer.getChannelData(i),
          ),
          duration: buffer.duration,
        };
      };
      let data = recent.get(key);
      if (!data) {
        let decoded = await decode(bytes);
        if (token !== serial) return;
        try {
          data = await background(decoded.channels, decoded.duration);
        } catch {
          // A sandbox may reject workers after the channel buffers transferred.
          if (token !== serial) return;
          if (!decoded.channels[0].length)
            decoded = await decode(await blob.arrayBuffer());
          if (token !== serial) return;
          data = analyzeAudio(decoded.channels, decoded.duration);
        }
      }
      if (!data || token !== serial) return;
      if (key) {
        recent.delete(key);
        recent.set(key, data);
        if (recent.size > 2) recent.delete(recent.keys().next().value);
      }
      const bitmap = document.createElement("canvas");
      bitmap.width = data.columns;
      bitmap.height = 128;
      const image = new ImageData(data.columns, 128);
      for (let i = 0; i < data.pixels.length; i++)
        image.data[i * 4 + 3] = data.pixels[i];
      bitmap.getContext("2d").putImageData(image, 0, 0);
      const running = active;
      release();
      active = running;
      graph = { bitmap, peaks: data.peaks, duration: data.duration };
      external = linked;
      label = name;
      url = URL.createObjectURL(blob);
      audio.src = url;
      status();
      mix();
      if (remember) {
        try {
          await set(trackKey, blob);
        } catch {
          warn(msg("音频仅在本次会话可用，浏览器未能保存"));
        }
      }
    } catch {
      if (token === serial) {
        status();
        warn(msg("无法解码此音频，请选择浏览器支持的文件"));
      }
    }
  }
  function embedded() {
    if (meta.data) return load(meta.data, meta.name || "", false);
  }
  async function open(id, s, info) {
    release();
    meta = info ?? {};
    session = s;
    trackKey = "backing:" + id;
    session.audio ??= {
      delay: 0,
      volume: 33,
      mute: !!meta.muted,
      solo: false,
      lane: true,
    };
    // 0.5.0 stored the default without a separate user-edit flag.
    if (session.audio.volume === 100 && !session.audio.volumeEdited)
      session.audio.volume = 33;
    cursor = 0;
    timeline = [];
    clock = alignment([]);
    selected=-1;
    status();
    if (typeof OfflineAudioContext === "undefined") return;
    const token = serial;
    const file = await get<File>(trackKey).catch(() => null);
    if (token !== serial) return;
    if (file) await load(file, file.name, true, false);
    else await embedded();
  }
  function follow(tick, running, speed, seeking = false) {
    if (!pref()) return;
    const discontinuity = seeking || tick < clock.tickAt(cursor) - 1;
    if (discontinuity) forceSeek = true;
    cursor = clock.time(tick);
    const now = performance.now();
    const predicted = displayTime(now);
    // Smooth small scheduling jitter only. Seeks, repeats and resumes snap
    // to the player immediately. Audio synchronization still uses raw ticks.
    visualTime = running && active && !discontinuity && Math.abs(cursor - predicted) < 0.08
      ? predicted + (cursor - predicted) * 0.15 : cursor;
    visualStamp = now;
    visualSpeed = speed / 100;
    active = running;
    const button = el("audioPlay"),
      text = msg(running ? "暂停" : "播放");
    if (button.textContent !== text) button.textContent = text;
    if (!url) return;
    const desired = clock.audioAt(cursor) - pref().delay / 1000;
    const valid = desired >= 0 && desired < graph.duration;
    const rate = Math.max(
      0.25,
      Math.min(4, (clock.anchor(cursor).rate * speed) / 100),
    );
    const delta = desired - audio.currentTime;
    if (!running || !valid || audio.muted) {
      if (!audio.paused) audio.pause();
    } else if (!blocked && audio.readyState >= 1) {
      const seekNow=forceSeek || audio.paused || Math.abs(delta) > 0.11;
      if (seekNow) {
        audio.currentTime = desired;
        forceSeek = false;
      }
      const adjusted = Math.max(
        0.25,
        Math.min(
          4,
          rate *
            (1 +
              (!seekNow && Math.abs(delta) > 0.02 && Math.abs(delta) <= 0.11
                ? delta * 0.45
                : 0)),
        ),
      );
      if (Math.abs(audio.playbackRate - adjusted) > 0.001)
        audio.playbackRate = adjusted;
      if (audio.paused)
        audio.play().catch((e) => {
          if (e.name === "NotAllowedError") {
            blocked = true;
            warn(msg("浏览器阻止了音频，请在音频轨面板点击播放"));
          }
        });
    }
    draw();
  }
  audio.onloadedmetadata = () =>
    follow(clock.tickAt(cursor), active, session.speed);
  function displayTime(now: number) {
    return active ? Math.min(clock.seconds, visualTime +
      Math.max(0, Math.min(100, now - visualStamp)) * visualSpeed / 1000) : cursor;
  }
  function draw() {
    if (pending || !graph || (!panel.open && lane.hidden)) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!graph || !clock.seconds) return;
      const now = performance.now(), position = displayTime(now);
      if (panel.open) paint(plot, true, position, now);
      if (!lane.hidden) paint(strip, false, position, now);
      if (active && now - visualStamp < 100) draw();
    });
  }
  function paint(canvas, detail, position, now) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio, 2);
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const duration = graph.duration,
      delay = pref().delay / 1000;
    const span = detail && drag ? drag.span : detail
      ? +el("audioZoom").value || clock.seconds
      : Math.min(16, clock.seconds);
    const start = detail && drag ? drag.start : span === clock.seconds ? 0 : position - span * 0.35;
    if (detail) {
      viewStart = start;
      viewSpan = span;
    } else stripStart = start;
    const top = detail ? h * 0.48 : h;
    const style = getComputedStyle(document.body);
    const color = (key) => style.getPropertyValue("--" + key).trim();
    const colors = skins[skin.value];
    const index = settings.night ? 2 : 0;
    const base = colors?.[index] ?? color(settings.night ? "panel" : "light");
    const wave = colors?.[index + 1] ?? color("accent");
    const ink = color("ink");
    if (detail && tint !== wave) {
      const tinted = graph.bitmap;
      tint = wave;
      const pixels = tinted.getContext("2d");
      pixels.save();
      pixels.globalCompositeOperation = "source-in";
      pixels.fillStyle = wave;
      pixels.fillRect(0, 0, tinted.width, tinted.height);
      pixels.restore();
    }
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    let layer = layers.get(canvas);
    if (!layer || layer.width !== w || layer.height !== h || layer.dpr !== dpr ||
        layer.span !== span || layer.delay !== delay || layer.wave !== wave ||
        start < layer.start || start + span > layer.start + span * 2) {
      const image = layer?.image ?? document.createElement("canvas");
      image.width = canvas.width * 2;
      image.height = canvas.height;
      const left = start - span * 0.25;
      const buffer = image.getContext("2d");
      buffer.setTransform(dpr, 0, 0, dpr, 0, 0);
      buffer.fillStyle = wave;
      const data = graph.peaks;
      let from = clock.audioAt(left) - delay;
      for (let x = 0; x < 2 * w; x++) {
        const to = clock.audioAt(left + (x + 1) * span / w) - delay;
        const first = Math.max(0, Math.floor(from * data.length / duration));
        const end = Math.min(data.length, Math.ceil(to * data.length / duration));
        let peak = 0;
        for (let j = first; j < end; j++) peak = Math.max(peak, data[j]);
        const d = Math.max(0.45, Math.sqrt(peak) * top * 0.46);
        buffer.fillRect(x, top / 2 - d, 1, 2 * d);
        from = to;
      }
      if (detail) {
        // The audio mapping is linear between consecutive sync points.
        const source = graph.bitmap.width / duration;
        const right = left + 2 * span;
        let a = left;
        const segment = (b: number) => {
          const first = clock.audioAt(a) - delay;
          const length = (b - a) * clock.anchor(a).rate;
          buffer.drawImage(graph.bitmap, first * source, 0, length * source, graph.bitmap.height,
            (a - left) * w / span, top, (b - a) * w / span, h - top);
          a = b;
        };
        for (const anchor of clock.anchors) {
          if (anchor.time >= right) break;
          if (anchor.time > a) segment(anchor.time);
        }
        segment(right);
      }
      layer = {image, start:left, span, delay, wave, width:w, height:h, dpr};
      layers.set(canvas, layer);
    }
    ctx.drawImage(layer.image, (layer.start - start) * w / span, 0, w * 2, h);
    let last = -50;
    for (const bar of timeline) {
      const x = ((bar.seconds - start) * w) / span;
      if (x > w) break;
      if (x < 0 || x - last < 32) continue;
      last = x;
      ctx.fillStyle = ink + "42";
      ctx.fillRect(x, 0, 1, h);
      ctx.fillStyle = ink;
      ctx.font = "11px Arial";
      ctx.fillText(String(bar.masterBar.index + 1), x + 3, 12);
    }
    ctx.fillStyle = ink;
    ctx.fillRect(((position - start) * w) / span - 1, 0, 2, h);
    clock.points.forEach((point,i)=>{
      const time=drag && i===selected ? drag.time : point.time;
      const x=((time-start)*w)/span;
      if(x<0 || x>w)return;
      ctx.fillStyle=settings.night?"#ffce79":"#9f4100";
      ctx.fillRect(x-1,0,2,detail?h:6);
      if(detail){
        ctx.beginPath();ctx.arc(x,16,i===selected?8:5,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle=base;ctx.stroke();
      }
    });
    if (detail && (!active || now - clockStamp >= 100)) {
      clockStamp = now;
      el("audioClock").textContent =
        msg("谱 {0} s",cursor.toFixed(3))+" · "+
        msg("音频 {0} s",(clock.audioAt(cursor) - delay).toFixed(3))+" · "+
        msg("时间差 {0} ms",Math.round((clock.audioAt(cursor)-delay-cursor)*1000))+
        (active&&!audio.paused?" · "+msg("偏差 {0} ms",Math.round((audio.currentTime-clock.audioAt(cursor)+delay)*1000)):"");
    }
  }
  strip.onclick = (e) => {
    const span = Math.min(16, clock.seconds);
    jump(
      clock.tickAt(
        stripStart +
          (span * e.offsetX) / strip.clientWidth,
      ),
    );
  };
  el("audioBtn").onclick = () => {
    if (!session) return;
    panel.showModal();
    status();
  };
  el("audioClose").onclick = () => panel.close();
  el("connectAudio").onclick = () => el("audioInput").click();
  el("audioInput").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) load(file, file.name, true);
  };
  el("disconnectAudio").onclick = async () => {
    const key = trackKey;
    try {
      await del(key);
    } catch {
      warn(msg("无法删除关联音频"));
      return;
    }
    if (trackKey !== key) return;
    release();
    pref().solo = false;
    status();
    mix();
    persist();
    await embedded();
  };
  el("audioPlay").onclick = () => {
    blocked = false;
    toggle();
  };
  function change() {
    blocked = false;
    forceSeek = true;
    status();
    mix();
    persist();
    follow(clock.tickAt(cursor), active, session.speed);
  }
  el("audioMute").onclick = () => {
    pref().mute = !pref().mute;
    pref().solo = false;
    change();
  };
  el("audioSolo").onclick = () => {
    pref().solo = !pref().solo;
    pref().mute = false;
    change();
  };
  el("showLane").onchange = (e) => {
    pref().lane = e.target.checked;
    change();
  };
  el("audioGain").oninput = (e) => {
    pref().volume = +e.target.value;
    pref().volumeEdited = true;
    el("audioLevel").textContent = pref().volume + "%";
    volume();
    persist();
  };
  el("audioZoom").onchange = draw;
  el("audioDelay").onchange = (e) => {
    pref().delay = Math.round(+e.target.value || 0);
    change();
  };
  el("earlier").onclick = () => {
    pref().delay -= 10;
    change();
  };
  el("later").onclick = () => {
    pref().delay += 10;
    change();
  };
  el("resetDelay").onclick = () => {
    pref().delay = 0;
    delete pref().points;
    rebuild();
    change();
  };
  new ResizeObserver(draw).observe(strip);
  window.addEventListener("resize", draw);
  return {
    translate(){
      if (!pref()) return;
      syncControls();
      el("syncMessage").textContent = pref().points ? msg("自定义对齐") : "";
      el("audioPlay").textContent = msg(active ? "暂停" : "播放");
      status();
    },
    concert(value:boolean){
      concert=value;
      updateLane();
    },
    seek(tick,running,speed){
      follow(tick,running,speed,true);
    },
    timeAt(tick: number) {
      return clock.time(tick) * 1000;
    },
    draw,
    open,
    stop,
    follow,
    unlock() {
      blocked = false;
      if (boost) volume();
    },
    mix(value) {
      master = value;
      volume();
      return !!url && pref()?.solo;
    },
    update(bars) {
      timeline = bars;
      rebuild();
      status();
    },
  };
}

