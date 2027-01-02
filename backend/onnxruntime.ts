// ONNX Runtime is downloaded from npm at runtime (instead of being a static
// dependency) so that `deno compile` does not bundle ~270 MB of native
// binaries. It is installed into DATA_DIR/onnxruntime-node and loaded via a
// dynamic `await import()` when the first separation starts.
import { UntarStream } from "@std/tar";
import * as path from "@std/path";
import { dataDir } from "./util.ts";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const ortVersion = "1.27.0";

export const ortVersionLabel = "onnxruntime-node v" + ortVersion;
/** Approximate size of the onnxruntime-node npm tarball, for the download consent dialog. */
export const ortDownloadSizeMB = 96;

export const ortDir = path.join(dataDir, "onnxruntime-node");
const pkgDir = path.join(ortDir, "node_modules", "onnxruntime-node");
const commonDir = path.join(ortDir, "node_modules", "onnxruntime-common");
const mainJS = path.join(pkgDir, "dist", "index.js");

// Deno does not apply the package.json "type": "commonjs" rule to plain
// file:// imports, so the CJS entry is loaded through this ESM wrapper using
// createRequire() (require() always follows Node's CJS semantics).
const loaderFile = "loader.mjs";
const loaderContent = `import { createRequire } from "node:module";\n` +
    `const require = createRequire(import.meta.url);\n` +
    `const ort = require("./dist/index.js");\n` +
    `export default ort;\n`;

const ortTarballURL = `https://registry.npmjs.org/onnxruntime-node/-/onnxruntime-node-${ortVersion}.tgz`;
const commonTarballURL = `https://registry.npmjs.org/onnxruntime-common/-/onnxruntime-common-${ortVersion}.tgz`;

/** Whether the ONNX Runtime package is installed in the data dir. */
export function isOrtInstalled(): boolean {
    return fsExists(mainJS) && fsExists(path.join(commonDir, "package.json"));
}

function fsExists(p: string): boolean {
    try {
        Deno.statSync(p);
        return true;
    } catch {
        return false;
    }
}

// Minimal type surface for the parts of onnxruntime-node used by converter.ts.
// (The real package is downloaded at runtime, so its full type definitions are
// not available at compile time.)
export interface OrtTensor {
    data: ArrayBufferView;
    type: string;
    dims: number[];
}

export interface OrtSessionOptions {
    executionProviders?: string[];
    enableCpuMemArena?: boolean;
}

export interface OrtInferenceSession {
    inputNames: string[];
    outputNames: string[];
    run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
}

export interface OrtModule {
    InferenceSession: {
        create(path: string, options?: OrtSessionOptions): Promise<OrtInferenceSession>;
    };
    Tensor: new (type: string, data: ArrayBufferView, dims: number[]) => OrtTensor;
    env: { versions: { node: string } };
}

/** Shared state so the runtime package is only loaded once. */
let ortModule: unknown = null;

/**
 * Dynamically import the locally installed onnxruntime-node package.
 * Throws if it is not installed yet.
 */
export async function loadOrt(): Promise<OrtModule> {
    if (!ortModule) {
        if (!isOrtInstalled()) {
            throw new Error(
                `ONNX Runtime is not installed yet. Download it first (${ortVersionLabel}, ~${ortDownloadSizeMB} MB).`,
            );
        }
        const loaderPath = path.join(pkgDir, loaderFile);
        if (!fsExists(loaderPath)) {
            Deno.writeTextFileSync(loaderPath, loaderContent);
        }
        const m = await import(pathToFileURL(loaderPath).href) as { default: OrtModule };
        ortModule = m.default;
    }
    return ortModule as OrtModule;
}

interface DownloadProgress {
    /** Bytes downloaded so far. */
    current: number;
    /** Total bytes, 0 if unknown. */
    total: number;
}

/**
 * Download + extract the onnxruntime-node and onnxruntime-common npm packages
 * into DATA_DIR/onnxruntime-node. Reports download progress via onProgress.
 *
 * The tarballs are extracted as-is (package/ -> node_modules/onnxruntime-node),
 * then a loader.mjs wrapper is written so the CommonJS entry can be imported
 * via createRequire() (Deno ignores package.json "type" for file:// imports).
 */
export async function installOrt(onProgress?: (p: DownloadProgress) => void): Promise<void> {
    await downloadAndExtract(ortTarballURL, ortDir, "onnxruntime-node", onProgress);
    await downloadAndExtract(commonTarballURL, ortDir, "onnxruntime-common", onProgress);
    await Deno.writeTextFile(path.join(pkgDir, loaderFile), loaderContent);
}

/** Resolve a regular tar entry without allowing traversal (including Windows
 * drive letters, UNC paths, alternate data streams and trailing dot/space aliases). */
export function safeTarTarget(outDir: string, entryPath: string): string | null {
    const rel = entryPath.replace(/^package\//, "");
    if (!rel || /[\x00\\:]/.test(rel) || path.isAbsolute(rel) || rel.startsWith("/")) return null;
    const parts = rel.split("/");
    if (parts.some(part => !part || part === "." || part === ".." || /[. ]$/.test(part))) return null;
    const root = path.resolve(outDir);
    const out = path.resolve(root, ...parts);
    return out.startsWith(root + path.SEPARATOR) ? out : null;
}

export function verifyTarballIntegrity(bytes: Uint8Array, integrity: string): void {
    if (!/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(integrity)) throw new Error("Missing valid npm SHA-512 integrity");
    const actual = "sha512-" + createHash("sha512").update(bytes).digest("base64");
    if (actual !== integrity) throw new Error("npm tarball SHA-512 mismatch");
}

async function downloadAndExtract(
    url: string,
    targetDir: string,
    pkgName: string,
    onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
    // Verify the exact version's registry integrity, not an unverified guess.
    // The registry metadata and tarball are served over HTTPS; this detects
    // corruption and inconsistent responses but is not an independently pinned digest.
    const manifestRes = await fetch(`https://registry.npmjs.org/${pkgName}/${ortVersion}`);
    if (!manifestRes.ok) throw new Error("Failed to obtain npm package integrity: " + pkgName);
    const manifest = await manifestRes.json();
    if (manifest.version !== ortVersion || manifest.dist?.tarball !== url || typeof manifest.dist.integrity !== "string")
        throw new Error("Unexpected npm package metadata: " + pkgName);
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`Failed to download ${pkgName}: HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    let downloaded = 0;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
                chunks.push(value);
                downloaded += value.length;
                if (total && downloaded > total) throw new Error("npm tarball exceeds declared length");
                onProgress?.({ current: downloaded, total });
            }
        }
    } finally { reader.releaseLock(); }
    if (total && downloaded !== total) throw new Error("Incomplete npm tarball download");
    const bytes = new Uint8Array(downloaded);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    verifyTarballIntegrity(bytes, manifest.dist.integrity);

    // Extract to a new directory: a corrupt tar never becomes an installed package.
    const modules = path.join(targetDir, "node_modules");
    await Deno.mkdir(modules, { recursive: true });
    const outDir = path.join(modules, pkgName);
    const staging = await Deno.makeTempDir({ dir: modules, prefix: ".ort-" });
    let backup: string | undefined;
    try {
        const stream = new Blob([bytes]).stream()
            .pipeThrough(new DecompressionStream("gzip"))
            .pipeThrough(new UntarStream());
        for await (const entry of stream) {
            if (!entry.readable) continue; // directory/symlink entries never create files
            const out = safeTarTarget(staging, entry.path);
            if (!out) throw new Error("Unsafe tar entry: " + entry.path);
            await Deno.mkdir(path.dirname(out), { recursive: true });
            const file = await Deno.create(out);
            try { await entry.readable.pipeTo(file.writable); }
            finally { try { file.close(); } catch { /* pipeTo closes on completion */ } }
        }
        if (!fsExists(path.join(staging, "package.json"))) throw new Error("npm package.json missing");
        if (fsExists(outDir)) {
            backup = path.join(modules, ".ort-backup-" + crypto.randomUUID());
            await Deno.rename(outDir, backup);
        }
        try { await Deno.rename(staging, outDir); }
        catch (e) {
            if (backup) { await Deno.rename(backup, outDir); backup = undefined; }
            throw e;
        }
        if (backup) await Deno.remove(backup, { recursive: true });
    } finally {
        if (fsExists(staging)) await Deno.remove(staging, { recursive: true });
    }
}
