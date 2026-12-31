import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { targets } from "./targets.mjs";
export const mode = process.argv.find(arg => arg.startsWith("--toy"))?.slice(2)
  ?? (process.argv.includes("--online") ? "online" : process.env.LIVEGP_TEST_TARGET || (process.env.LIVEGP_TOY_TEST === "1" ? "toy" : "online"));
if (!Object.hasOwn(targets, mode)) throw Error("Unknown target " + mode);
export const target = targets[mode];
const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version;
const folder = mode === "online" ? `../../LiveGP-Sites/v${version}/` : "../../LiveGP-Bilibili/";
export const archive = fileURLToPath(
  new URL(`${folder}LiveGP-v${version}-${target.suffix}.zip`, import.meta.url),
);

