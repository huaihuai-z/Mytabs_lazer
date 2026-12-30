<script>
import { defineComponent } from "vue";
import { notify } from "@kyvg/vue3-notification";
import { baseURL } from "../app.js";
import { difficultyLabel, levelColour, levelOnColour } from "../difficulty.js";
import { coverUrl, placeholderGradient, songZh, artistZh } from "../media.js";

export default defineComponent({
    props: {
        tab: {
            type: Object,
            required: true,
        },
        showArtist: {
            type: Boolean,
            default: true,
        },
        // card = osu!式封面大卡；row = 歌曲展开后的紧凑行
        variant: {
            type: String,
            default: "card",
        },
    },

    emits: ["delete", "favToggled"],

    computed: {
        rated() {
            return typeof this.tab.difficulty === "number";
        },
        cover() {
            return coverUrl(this.tab.title);
        },
        bgStyle() {
            return { backgroundImage: placeholderGradient((this.tab.artist || "") + this.tab.title) };
        },
        pillStyle() {
            if (!this.rated) return {};
            return { background: levelColour(this.tab.difficulty), color: levelOnColour(this.tab.difficulty) };
        },
        accentStyle() {
            if (!this.rated) return { background: "#5b6470" };
            return { background: levelColour(this.tab.difficulty) };
        },
        diffTip() {
            return this.rated ? `吉他难度 ${this.fmt(this.tab.difficulty)} · ${difficultyLabel(this.tab.difficulty)}` : "未评级（非吉他谱或未评定）";
        },
        zhLine() {
            return [songZh(this.tab.title), artistZh(this.tab.artist || "")].filter(Boolean).join(" · ");
        },
    },

    methods: {
        difficultyLabel,

        fmt(n) { return Number(n || 0).toFixed(2); },

        onImgError(e) { e.target.style.display = 'none'; },

        handleEdit() {
            this.$router.push(`/tab/${this.tab.id}/edit/info`);
        },

        handleDelete() {
            this.$emit("delete", this.tab.id, this.tab.title, this.tab.artist);
        },

        async toggleFav() {
            const newFavStatus = !this.tab.fav;

            try {
                const res = await fetch(baseURL + `/api/tab/${this.tab.id}/fav`, {
                    method: "POST",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        fav: newFavStatus,
                    }),
                });

                if (res.status === 200) {
                    this.tab.fav = newFavStatus;
                    this.$emit("favToggled");
                } else {
                    const data = await res.json();
                    throw new Error(data.message || "Failed to update favorite status");
                }
            } catch (error) {
                notify({
                    text: error.message,
                    type: "error",
                });
            }
        },
    },
});
</script>

<template>
    <div
        class="tab-item osu-card osu-follow"
        :class='{ "variant-row": variant === "row", unrated: !rated }'
        :style='variant === "row" ? null : bgStyle'
    >
        <img v-if='variant !== "row" && cover' class="cover-img" :src="cover" loading="lazy" decoding="async" @error="onImgError" alt="" />
        <span class="zh-corner" v-if='variant !== "row" && zhLine'>{{ zhLine }}</span>
        <!-- 卡片背景（osu!lazer 选区面板：封面 + 深色渐变遮罩，文字压在左侧） -->
        <div class="card-veil" v-if='variant !== "row"'></div>
        <span class="accent" :style="accentStyle" v-if='variant !== "row"'></span>

        <button
            class="fav-btn"
            @click.stop="toggleFav"
            :class='{ "fav-active": tab.fav }'
            :title="tab.fav ? '取消收藏' : '收藏'"
        >
            <font-awesome-icon
                :icon='tab.fav ? "star" : ["far", "star"]'
            />
        </button>

        <router-link class="info" :to="`/tab/${tab.id}`">
            <div class="title">
                <span class="diff-pill" v-if="rated" :style="pillStyle" :title="diffTip">
                    Lv.{{ fmt(tab.difficulty) }}
                </span>
                <span class="diff-pill unrated-pill" v-else :title="diffTip">未评级</span>
                <span class="title-text">{{ tab.title }}</span>
            </div>
            <div class="artist" v-if="showArtist && tab.artist">{{ tab.artist }}</div>
        </router-link>

        <div class="btn-group action-buttons" role="group" aria-label="Tab actions">
            <button class="btn btn-sm btn-secondary" @click.stop="handleEdit" aria-label="Edit" title="编辑">
                <font-awesome-icon icon="pen" />
            </button>
            <button class="btn btn-sm btn-danger" @click.stop="handleDelete" aria-label="Delete" title="删除">
                <font-awesome-icon icon="trash" />
            </button>
        </div>
    </div>
</template>

<style scoped lang="scss">
@import "../styles/vars.scss";

.osu-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 12px;
    padding: 16px 14px 16px 22px;
    min-height: 96px;
    border-radius: 14px;
    overflow: hidden;
    isolation: isolate;
    background-color: #232833;
    background-size: cover;
    background-position: center 30%;
    border: 1px solid rgba(255, 255, 255, 0.08);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;

    &:hover {
        transform: perspective(900px) rotateX(calc((var(--my, 50) - 50) * -0.05deg)) rotateY(calc((var(--mx, 50) - 50) * 0.07deg)) translateY(-2px);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
        border-color: rgba(255, 255, 255, 0.25);
    }

    .cover-img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center 30%;
        z-index: -2;
        transition: transform 0.25s ease;
        pointer-events: none;
    }

    &:hover .cover-img {
        transform: scale(1.06) translate(calc((var(--mx, 50) - 50) * -0.05px), calc((var(--my, 50) - 50) * -0.04px));
    }

    &::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        background: radial-gradient(300px circle at calc(var(--mx, 50) * 1%) calc(var(--my, 50) * 1%), rgba(255, 255, 255, 0.16), transparent 62%);
        opacity: 0;
        transition: opacity 0.2s;
    }

    &:hover::after { opacity: 1; }

    .card-veil {
        position: absolute;
        inset: 0;
        z-index: -1;
        background:
            linear-gradient(90deg, rgba(10, 13, 18, 0.95) 0%, rgba(10, 13, 18, 0.82) 38%, rgba(10, 13, 18, 0.42) 72%, rgba(10, 13, 18, 0.18) 100%),
            linear-gradient(0deg, rgba(8, 10, 14, 0.55), rgba(8, 10, 14, 0.05) 60%);
    }

    .zh-corner {
        position: absolute;
        top: 8px;
        right: 12px;
        z-index: 2;
        max-width: 52%;
        font-size: 11px;
        line-height: 1.4;
        color: rgba(255, 255, 255, 0.66);
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        pointer-events: none;
    }

    .accent {
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 6px;
        z-index: 1;
    }

    .fav-btn {
        background: rgba(0, 0, 0, 0.28);
        border: none;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        font-size: 14px;
        color: #c9d1d9;
        cursor: pointer;
        padding: 0;
        flex: 0 0 auto;
        z-index: 2;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: color 0.2s, background-color 0.2s;

        &:hover {
            color: #ffa500;
            background: rgba(0, 0, 0, 0.5);
        }

        &.fav-active {
            color: #ffa500;
            text-shadow: 0 0 10px rgba(255, 165, 0, 0.65);
        }
    }

    .info {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 3px;
        text-decoration: none;
        color: inherit;
        z-index: 1;

        .title {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            font-size: 17px;
            font-weight: 650;
            color: #ffffff;
            text-shadow: 0 1px 4px rgba(0, 0, 0, 0.75);
            line-height: 1.3;
        }

        .title-text {
            min-width: 0;
            overflow-wrap: anywhere;
        }

        .artist {
            font-size: 13px;
            color: rgba(226, 232, 240, 0.84);
            text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
    }

    .diff-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 9px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
        line-height: 1.45;
        letter-spacing: 0.02em;
        white-space: nowrap;
        flex: 0 0 auto;
        text-shadow: none;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);

        em {
            font-style: normal;
            font-weight: 600;
            font-size: 11px;
            opacity: 0.82;
        }

        &.unrated-pill {
            background: rgba(255, 255, 255, 0.1);
            color: #aab4c0;
            font-weight: 600;
            box-shadow: none;
        }
    }

    .action-buttons {
        flex: 0 0 auto;
        z-index: 2;
        opacity: 0.25;
        transition: opacity 0.15s;

        .btn {
            padding: 3px 7px;
            font-size: 11px;
        }
    }

    &:hover .action-buttons,
    &:focus-within .action-buttons {
        opacity: 1;
    }

    // ---- 歌曲展开后的紧凑行 ----
    &.variant-row {
        min-height: 0;
        padding: 9px 12px 9px 16px;
        margin-bottom: 6px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.045);
        box-shadow: none;

        &:hover {
            transform: none;
            background: rgba(255, 255, 255, 0.09);
            box-shadow: none;
        }

        .info .title {
            font-size: 15px;
            font-weight: 600;
            text-shadow: none;
        }

        .info .artist {
            text-shadow: none;
        }
    }
}

@media (max-width: 575px) {
    .osu-card .diff-pill em {
        display: none;
    }
}
</style>
