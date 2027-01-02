import { parentPort } from "node:worker_threads";
import { createHash } from "node:crypto";
import * as path from "@std/path";
import { installOrt, isOrtInstalled, ortDownloadSizeMB, ortVersionLabel } from "./onnxruntime.ts";
import { isModelInstalled, modelPath, muteTrack, split, StemType } from "./converter.ts";
import { tabDir } from "./util.ts";

export type SeparatePhase = "download" | "decode" | "separate" | "encode" | "done" | "error";

export type SeparateOperation = "separate" | "mute";

export interface SeparateWorkerRequest {
    /** Which operation to run: split into stems, or produce a mix with one stem muted. */
    type: SeparateOperation;
    /** Absolute path to the source audio file. */
    sourcePath: string;
    /** Tab id (folder name); outputs are written into the tab folder. */
    tabID: string;
    /** Allow downloading the AI model + runtime if they are missing. */
    downloadModel: boolean;
    /** Stem to mute (only when type === "mute"). */
    stem?: StemType;
    /** Output path for the muted mix (only when type === "mute"). */
    outputPath?: string;
}

interface SeparateWorkerProgressBase {
    type: "progress";
    phase: SeparatePhase;
    current: number;
    total: number;
    etaMs: number;
    message: string;
}

export type SeparateWorkerMessage =
    | (SeparateWorkerProgressBase & { elapsedMs: number })
    | { type: "result"; result: Record<string, string>; elapsedMs: number }
    | { type: "error"; error: string; elapsedMs: number };

/** Post a progress/message back to the piscina pool (null when not a worker). */
function post(msg: SeparateWorkerMessage): void {
    parentPort?.postMessage(msg);
}

export default async function run(request: SeparateWorkerRequest): Promise<Record<string, string>> {
    const startedAt = performance.now();
    const postProgress = (msg: SeparateWorkerProgressBase) => {
        post({
            ...msg,
            elapsedMs: performance.now() - startedAt,
        });
    };

    try {
        await ensureModelAndRuntime(request.downloadModel, postProgress);

        if (request.type === "mute") {
            return await muteWorker(request, postProgress);
        }
        return await separateWorker(request, postProgress);
    } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        console.error(`[separate] Job failed in worker: ${error}`);
        post({
            type: "error",
            error,
            elapsedMs: performance.now() - startedAt,
        });
        throw err;
    }
}

/**
 * Download the ONNX Runtime + Demucs model if they are missing and
 * downloadModel is allowed, reporting progress as the "download" phase.
 */
async function ensureModelAndRuntime(
    downloadModel: boolean,
    postProgress: (msg: SeparateWorkerProgressBase) => void,
): Promise<void> {
    if (downloadModel) {
        if (!isOrtInstalled()) {
            const message = `Downloading ${ortVersionLabel} (~${ortDownloadSizeMB} MB)...`;
            postProgress({
                type: "progress",
                phase: "download",
                current: 0,
                total: 0,
                etaMs: 0,
                message,
            });
            await installOrt((p) => {
                postProgress({
                    type: "progress",
                    phase: "download",
                    current: p.current,
                    total: p.total,
                    etaMs: 0,
                    message,
                });
            });
        }

        if (!isModelInstalled()) {
            const message = `Downloading ${path.basename(modelPath)} (~136 MB)...`;
            postProgress({
                type: "progress",
                phase: "download",
                current: 0,
                total: 0,
                etaMs: 0,
                message,
            });
            await downloadDemucsModel((p) => {
                postProgress({
                    type: "progress",
                    phase: "download",
                    current: p.current,
                    total: p.total,
                    etaMs: 0,
                    message,
                });
            });
        }
    }
}

async function separateWorker(
    request: SeparateWorkerRequest,
    postProgress: (msg: SeparateWorkerProgressBase) => void,
): Promise<Record<string, string>> {
    const { sourcePath, tabID } = request;
    const outputDir = path.join(tabDir, tabID);
    let result: Record<string, string> | null = null;
    for await (const p of split(sourcePath, outputDir, ["bass", "drums", "guitar"])) {
        if (p.phase === "done" && p.result) {
            result = p.result;
        } else {
            postProgress({
                type: "progress",
                phase: p.phase,
                current: p.current,
                total: p.total,
                etaMs: p.etaMs,
                message: "",
            });
        }
    }
    if (!result) {
        throw new Error("Separation finished without producing a result");
    }
    return result;
}

async function muteWorker(
    request: SeparateWorkerRequest,
    postProgress: (msg: SeparateWorkerProgressBase) => void,
): Promise<Record<string, string>> {
    const { sourcePath, outputPath, stem } = request;
    if (!outputPath || !stem) {
        throw new Error("Missing outputPath or stem for mute operation");
    }
    let result: string | null = null;
    for await (const p of muteTrack(sourcePath, outputPath, stem)) {
        if (p.phase === "done" && p.result) {
            result = p.result;
        } else {
            postProgress({
                type: "progress",
                phase: p.phase,
                current: p.current,
                total: p.total,
                etaMs: p.etaMs,
                message: "",
            });
        }
    }
    if (!result) {
        throw new Error("Mute finished without producing a result");
    }
    return { muted: result };
}

interface DownloadProgress {
    current: number;
    total: number;
}

/**
 * Download to a temporary file, verify all bytes, then atomically publish.
 * The expected digest comes from the model repository's LFS metadata. Tests
 * inject a fetch implementation and a locally computed fixture digest.
 */
export async function downloadToFile(
    url: string,
    dest: string,
    onProgress: (p: DownloadProgress) => void,
    expectedSha256: string,
    fetcher: typeof fetch = fetch,
    expectedSize?: number,
): Promise<string> {
    if (!/^[0-9a-f]{64}$/i.test(expectedSha256)) throw new Error("Missing trusted model SHA-256");
    const partPath = dest + ".part";
    let downloaded = 0;
    const hash = createHash("sha256");
    try {
        const res = await fetcher(url);
        if (!res.ok || !res.body) throw new Error(`Failed to download the AI model: HTTP ${res.status}`);
        const header = res.headers.get("content-length");
        const stated = header === null ? undefined : Number(header);
        if (stated !== undefined && (!Number.isSafeInteger(stated) || stated < 0)) throw new Error("Invalid model length");
        if (expectedSize !== undefined && stated !== undefined && stated !== expectedSize) throw new Error("Model size differs from metadata");
        const total = expectedSize ?? stated ?? 0;
        const file = await Deno.open(partPath, { write: true, create: true, truncate: true });
        const reader = res.body.getReader();
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (!value) continue;
                let written = 0;
                while (written < value.length) {
                    const n = await file.write(value.subarray(written));
                    if (n <= 0) throw new Error("Model write failed");
                    written += n;
                }
                downloaded += value.length;
                if (total && downloaded > total) throw new Error("Model exceeds declared length");
                hash.update(value);
                onProgress({ current: downloaded, total });
            }
        } finally {
            reader.releaseLock();
            file.close();
        }
        if (downloaded === 0 || (total && downloaded !== total)) throw new Error("Incomplete model download");
        const digest = hash.digest("hex");
        if (digest !== expectedSha256.toLowerCase()) throw new Error("Model SHA-256 mismatch");
        await Deno.rename(partPath, dest);
        console.log("Verified model sha256", digest);
        onProgress({ current: downloaded, total: total || downloaded });
        return digest;
    } catch (e) {
        try { await Deno.remove(partPath); }
        catch (cleanup) { if (!(cleanup instanceof Deno.errors.NotFound)) console.warn("Model temporary file cleanup failed", cleanup); }
        throw e;
    }
}

/** Download the Demucs model using the exact file's published LFS digest and size. */
async function downloadDemucsModel(onProgress: (p: DownloadProgress) => void): Promise<void> {
    const repo = "StemSplitio/htdemucs-6s-onnx";
    const filename = path.basename(modelPath);
    const metaRes = await fetch(`https://huggingface.co/api/models/${repo}/tree/main`);
    if (!metaRes.ok) throw new Error("Unable to obtain model integrity metadata");
    const entries = await metaRes.json();
    const metadata = Array.isArray(entries) ? entries.find(e => e.type === "file" && e.path === filename) : null;
    const digest = metadata?.lfs?.oid ?? metadata?.lfs?.sha256;
    const size = metadata?.lfs?.size ?? metadata?.size;
    if (typeof digest !== "string" || !/^[0-9a-f]{64}$/i.test(digest) || !Number.isSafeInteger(size) || size <= 0)
        throw new Error("Missing model SHA-256 or size metadata");
    await downloadToFile(`https://huggingface.co/${repo}/resolve/main/${encodeURIComponent(filename)}`, modelPath, onProgress, digest, fetch, size);
}
