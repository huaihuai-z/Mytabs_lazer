import { msg } from "./i18n";
export function concertMode(repaint, toggle, running) {
  const el = (id:string) => document.getElementById(id);
  const body = document.body;
  let active = false, locked = false, timer = 0;
  let ownsFullscreen = false;
  function reveal() {
    clearTimeout(timer);
    el("liveControls").hidden = !active || locked;
    if (active && !locked) timer = window.setTimeout(()=>el("liveControls").hidden=true,3500);
  }
  function lock(value:boolean) {
    locked = value;
    body.classList.toggle("locked",value);
    update();
    reveal();
  }
  function update() {
    el("liveMore").textContent = locked ? msg("解锁") : "•••";
    el("liveMore").ariaLabel = msg(locked ? "解锁" : "演奏控制");
    el("livePlay").textContent = msg(running() ? "暂停" : "播放");
  }
  function set(value:boolean) {
    active = value;
    body.classList.toggle("concert",value);
    el("liveBar").hidden = !value;
    lock(false);
    if (value && !document.fullscreenElement && document.fullscreenEnabled &&
        !document.documentElement.classList.contains("toyMobile")) {
      document.documentElement.requestFullscreen().then(()=>{
        ownsFullscreen = true;
        if (!active && document.fullscreenElement) void document.exitFullscreen();
      }).catch(()=>{ /* Embedded browsers can still use the compact layout. */ });
    } else if (!value && ownsFullscreen && document.fullscreenElement) {
      void document.exitFullscreen().catch(()=>{});
    }
    repaint();
  }
  document.addEventListener("fullscreenchange",()=>{
    if (ownsFullscreen && !document.fullscreenElement) {
      ownsFullscreen = false;
      if (active) set(false);
    }
  });
  el("liveEnter").onclick=()=>{if(!document.querySelector<HTMLButtonElement>("#play").disabled)set(true);};
  el("liveExit").onclick=()=>set(false);
  el("liveMore").onclick=()=>lock(false);
  el("liveLock").onclick=()=>lock(true);
  el("livePlay").onclick=()=>{ toggle(); reveal(); };
  document.addEventListener("pointerdown",()=>{ if(active && !locked) reveal(); },true);
  window.addEventListener("keydown",e=>{
    if (!active || document.querySelector("dialog[open]")) return;
    if (e.code==="Escape" || locked) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if(e.code==="Escape") locked ? lock(false) : set(false);
    }
  },true);
  return {get active(){return active;},get locked(){return locked;},set,update};
}

