import { msg } from "./i18n";
// Only load the official bridge on the Toy host. No SDK dependency at startup.
const biliApp = /BiliApp|bili(?:bili)?Client|bili(?:android|ios)/i.test(
  navigator.userAgent,
);
export const inToy =
  !!window.toy ||
  // The Toy iframe can run on a separate origin before the SDK is injected.
  (/(^|\.)(bilibili\.com|bilibilitoy\.com|hdslb\.com|bilibili\.cn|bilibili\.net)$/i.test(
    location.hostname,
  ) &&
    (biliApp ||
      /\/toy\//.test(location.pathname) ||
      /toy/i.test(location.hostname)));
const root = document.documentElement;
// iPadOS can report a desktop Mac user agent even with a trackpad attached.
const appleTouch = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Mac/i.test(navigator.platform + navigator.userAgent) && navigator.maxTouchPoints > 1);
const iPad = appleTouch && !/iPhone|iPod/i.test(navigator.userAgent);
const android = /Android/i.test(navigator.userAgent);
const mouse = matchMedia("(hover: hover) and (pointer: fine)");
function updatePickers() {
  root.classList.toggle("styledPickers", !appleTouch && (android || mouse.matches));
}
root.classList.toggle("androidPickers", android);
updatePickers();
mouse.addEventListener?.("change", updatePickers);
// Preview WebViews can show the floating controls before the SDK is ready.
root.classList.toggle(
  "toyMobile",
  inToy ||
    biliApp ||
    (/^\/toy\//.test(location.pathname) &&
      /Android|iPhone|iPad/i.test(navigator.userAgent)),
);
let bridge: ToySDK.Toy | undefined;
export function initializeHost(
  close: () => void,
  warn: (text: string) => void,
) {
  if (!inToy) return;
  const cleanup: Array<() => void> = [];
  let disposed = false;
  function dispose() {
    disposed = true;
    for (const off of cleanup.splice(0)) off();
  }
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) dispose();
  });
  async function connect(sdk: ToySDK.Toy) {
    if (!sdk || disposed) return;
    bridge = sdk;
    const supports = async (name: "onPageClose" | "onContainerChange" | "setContainerMode" | "getContainerState") => {
      if (typeof sdk[name] !== "function" || disposed) return false;
      if (typeof sdk.isSupport !== "function") return true;
      try {
        return (await sdk.isSupport(name)) && !disposed;
      } catch {
        return false;
      }
    };
    if (await supports("onPageClose")) {
      try {
        cleanup.push(
          sdk.onPageClose(() => {
            close();
            dispose();
          }),
        );
      } catch {}
    }
    const [watch, set, read] = await Promise.all([
      supports("onContainerChange"), supports("setContainerMode"), supports("getContainerState"),
    ]);
    if (disposed) return;
    let latest: ToySDK.ToyContainerState | undefined;
    let tablet = iPad;
    let locked = false;
    let autoAttempted = false;
    let target: ToySDK.SetContainerModeReq | undefined;
    let serial = 0, attempt = 0;
    let resizeTimer = 0, verifyTimer = 0, warningTimer = 0;

    function cancelRequest() {
      ++attempt;
      clearTimeout(verifyTimer);
      clearTimeout(warningTimer);
      target = undefined;
    }
    function ensureImmersive() {
      if (!set || !tablet || autoAttempted || target || latest?.immersive || document.hidden || disposed) return;
      autoAttempted = true;
      void request({ immersive: true });
    }
    function layout(state: ToySDK.ToyContainerState) {
      if (!state || disposed) return;
      latest = state;
      if (state.deviceType && state.deviceType !== "unknown") tablet = state.deviceType === "tablet";
      for (const side of ["top", "right", "bottom", "left"] as const) {
        const px = state.safeArea?.[side];
        if (Number.isFinite(px) && px >= 0) root.style.setProperty("--host-" + side, px + "px");
      }
      const horizontal = state.orientation === "landscape" && state.immersive;
      if (horizontal) document.getElementById("rotate")!.hidden = true;
      // Entering immersion automatically on a tablet does not lock rotation.
      if (!horizontal || !tablet) locked = horizontal;
      if (target && state.immersive === target.immersive &&
          (target.orientation !== "landscape" || horizontal)) {
        if (target.orientation) locked = target.orientation === "landscape";
        cancelRequest();
      }
      root.classList.toggle("immersive", locked);
      ensureImmersive();
    }
    async function refresh() {
      if (!read || disposed) return;
      const id = ++serial;
      try {
        const state = await sdk.getContainerState();
        if (id === serial) layout(state);
      } catch {}
    }
    async function request(mode: ToySDK.SetContainerModeReq) {
      cancelRequest();
      const id = attempt;
      target = mode;
      // Only an explicit button press should produce user-facing warnings.
      if (mode.orientation) warningTimer = window.setTimeout(() => {
        cancelRequest();
        warn(msg("未收到屏幕切换确认，可手动旋转设备"));
      }, 3500);
      try {
        await sdk.setContainerMode(mode);
      } catch {
        if (id === attempt) {
          cancelRequest();
          if (mode.orientation) warn(msg("当前环境不支持切换，请手动旋转设备"));
        }
        return;
      }
      if (id !== attempt) return;
      // A resolved call only acknowledges the request. Wait for rotation, then
      // retry just the immersive flag once if the host has not applied it.
      verifyTimer = window.setTimeout(async () => {
        await refresh();
        if (id !== attempt || document.hidden) return;
        if (mode.immersive && !latest?.immersive &&
            (!mode.orientation || latest?.orientation === "landscape")) {
          try { await sdk.setContainerMode({ immersive: true }); } catch {}
          if (id === attempt) await refresh();
        }
        if (id === attempt && !mode.orientation) cancelRequest();
      }, 620);
    }
    function toggleMode(e: MouseEvent) {
      const button = (e.target as Element).closest<HTMLElement>(".hostMode");
      if (!button || !set || target?.orientation) return;
      button.closest("dialog")?.close();
      void request(locked
        ? { orientation: "auto", immersive: tablet }
        : { orientation: "landscape", immersive: true });
    }
    function resized() {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(refresh, 90);
    }
    async function visibility() {
      if (document.hidden) {
        ++serial;
        cancelRequest();
        autoAttempted = false;
        return;
      }
      await refresh();
      ensureImmersive();
    }
    let listening = false;
    if (watch) {
      try {
        const off = sdk.onContainerChange(state => {
          ++serial; // Never let an older snapshot overwrite a newer notification.
          layout(state);
        });
        if (typeof off === "function") cleanup.push(off);
        listening = true;
      } catch {}
    }
    if (set && (listening || read)) root.classList.add("canRotate");
    document.addEventListener("click", toggleMode);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("resize", resized);
    window.visualViewport?.addEventListener("resize", resized);
    cleanup.push(() => {
      cancelRequest();
      clearTimeout(resizeTimer);
      document.removeEventListener("click", toggleMode);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", resized);
      window.visualViewport?.removeEventListener("resize", resized);
    });
    await refresh();
    if (!latest && iPad) ensureImmersive();
  }
  if (window.toy) return void connect(window.toy);
  const script = document.createElement("script");
  script.src = "https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js";
  script.onload = () => void connect(window.toy);
  document.head.append(script);
}
export async function visitAuthor() {
  if (!bridge) throw Error();
  await bridge.navigate({ type: "space", id: "5928152" });
}

