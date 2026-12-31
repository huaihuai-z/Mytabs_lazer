import { read } from "./library";
import { patchId, readPresets, type Preset } from "./presets";

type Bank = { id: string; index: Map<number, Preset> };
export type CheckedFont = { bytes: Uint8Array; list: Preset[] };

// No second bank on low-memory devices. The budget includes raw and decoded samples.
function cacheBudget(bytes: number) {
  const memory = (navigator as any).deviceMemory;
  if (memory && memory <= 2) return 0;
  const small = memory <= 4 || matchMedia("(pointer: coarse)").matches;
  const mb = 1024 * 1024;
  if (small && bytes > 64 * mb) return 0;
  return (small ? 40 : 96) * mb;
}

function sendBank(api, id: string, bytes: Uint8Array) {
  return new Promise<void>((resolve, reject) => {
    const done = (error?: unknown) => {
      offLoaded();
      offFailed();
      if (error) reject(error);
      else resolve();
    };
    const offLoaded = api.soundFontLoaded.on(() => done());
    const offFailed = api.player.soundFontLoadFailed.on((e) => done(e || Error()));
    try {
      const liveGP = { id, budget: cacheBudget(bytes.byteLength) };
      if (!api.loadSoundFont(Object.assign(bytes, {liveGP}), false)) done(Error());
    } catch (error) {
      done(error);
    }
  });
}

// Only the worker keeps samples. The UI retains two small preset lists and
// requests a cache hit only for a bank the worker acknowledged retaining.
export function soundFontLoader(api) {
  let active: Bank | undefined, previous: Bank | undefined;
  let sending: Promise<void> | undefined;
  let request = 0;
  return async (font, checked?: CheckedFont, retry = false) => {
    // Reads can finish out of order. Serialize worker submissions since
    // native alphaTab events don't identify the originating request.
    const ticket = ++request;
    if (sending) await sending.catch(() => {});
    if (ticket !== request) return;
    const id = font.id;
    const cached = !checked && !retry && previous?.id === id &&
      api.player.instance.liveGPPrevious === id ? previous : undefined;
    const bytes = cached ? new Uint8Array() : checked?.bytes ?? await read(font);
    if (ticket !== request) return;
    if (!bytes) throw Error();
    const index = cached?.index ??
      new Map((checked?.list ?? readPresets(bytes)).map(p => [patchId(p), p]));
    // Fetch and IndexedDB return owned buffers. A temporary file may also
    // be the sole in-memory copy, in which case keep its backing store.
    const owned = font.bytes === bytes || bytes.byteLength !== bytes.buffer.byteLength
      ? bytes.slice() : bytes;
    sending = sendBank(api, id, owned);
    try {
      await sending;
      previous = api.player.instance.liveGPPrevious === active?.id ? active : undefined;
      active = { id, index };
      if (ticket === request) return index;
    } catch (error) {
      previous = undefined;
      if (ticket === request) throw error;
    } finally {
      sending = undefined;
    }
  };
}

