// 封面 / 艺人图 与占位渐变（数据表由 work/alt_import/build_covers.py 生成到 covers.ts）
const SONG_COVERS: Record<string,string> = {}, ARTIST_PHOTOS: Record<string,string> = {};

/** 去掉 “(总谱)/(主音吉他…)/[吉他…]” 等后缀，与生成脚本的 key 保持一致 */
export function baseTitle(title: string): string {
    return (title || "").replace(/\s*[（(\[].*$/, "").trim();
}

export function songKey(title: string): string {
    return baseTitle(title).toLowerCase();
}

/** 专辑封面 URL（没有则返回空串，由组件用渐变占位） */
export function coverUrl(title: string): string {
    const k = songKey(title);
    const f = SONG_COVERS[k] || SONG_COVERS[(title || "").toLowerCase()];
    return f ? `/covers/${f}` : "";
}

export function artistKey(artist: string): string {
    return (artist || "").replace(/\s*[（(].*$/, "").trim().toLowerCase();
}

/** 艺人/乐队图片 URL（没有则返回空串） */
export function artistUrl(artist: string): string {
    const k = artistKey(artist);
    const f = ARTIST_PHOTOS[k];
    return f ? `/covers/${f}` : "";
}

function hashHue(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
        h = (h * 31 + s.charCodeAt(i)) % 360;
    }
    return h;
}

/** 没图时的占位渐变（按名字取稳定色相） */
export function placeholderGradient(seed: string): string {
    const h = hashHue(seed || "mytabs");
    return `linear-gradient(135deg, hsl(${h}, 42%, 30%) 0%, hsl(${(h + 38) % 360}, 46%, 17%) 55%, hsl(${(h + 70) % 360}, 38%, 11%) 100%)`;
}

const SONG_ZH: Record<string,string> = {}, ARTIST_ZH: Record<string,string> = {};

/** 曲名中文译名（小字角落用；没有则空串） */
export function songZh(title: string): string {
    const k = baseTitle(title).toLowerCase();
    return SONG_ZH[k] || "";
}

/** 艺人中文译名（小字角落用；没有则空串） */
export function artistZh(artist: string): string {
    const k = artistKey(artist);
    return ARTIST_ZH[k] || "";
}
