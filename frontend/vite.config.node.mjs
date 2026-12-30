import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { alphaTab } from "@coderline/alphatab-vite";
import { readFileSync } from "node:fs";

// Node-compatible build config for Windows machines where Deno's fs layer
// cannot write the dist directory. The app version comes from deno.jsonc.
const source = readFileSync(new URL("../deno.jsonc", import.meta.url), "utf8");
const versionMatch = source.match(/"version"\s*:\s*"([^"]+)"/);
const appVersion = versionMatch ? versionMatch[1] : "0.0.0";

export default defineConfig({
    define: {
        appVersion: JSON.stringify(appVersion),
    },
    build: {
        outDir: "../dist",
        emptyOutDir: true,
    },
    plugins: [
        vue(),
        // public/ already ships alphaTab's fonts, soundfonts and workers.
        alphaTab({ assetOutputDir: false }),
    ],
    server: {
        host: "0.0.0.0",
    },
});
