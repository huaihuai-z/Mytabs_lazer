import { shallowReactive } from "vue";

// The dashboard stays mounted while the library hands off to the score route.
export const entry = shallowReactive({
    id: "", title: "", artist: "", cover: "", stage: 0, problem: "",
    cancel: null as (() => void) | null
});

export function beginEntry(id: string | number, cancel: () => void, title = "", artist = "", cover = "") {
    const key = String(id);
    const same = entry.id === key;
    Object.assign(entry, {
        id: key, cancel, stage: 0, problem: "",
        title: title || (same ? entry.title : ""),
        artist: artist || (same ? entry.artist : ""),
        cover: cover || (same ? entry.cover : "")
    });
}

export function endEntry(cancel: () => void) {
    if (entry.cancel !== cancel) return;
    entry.cancel = null;
    entry.id = "";
}
