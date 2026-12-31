import { readdirSync, readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { archive, mode } from "./archive.mjs";

// Let local regression runs verify an unpublished build without overwriting
// the user's release archives. Release checks continue to use the ZIP.
export function testFiles() {
  if (process.env.LIVEGP_TEST_DIST !== "1") return unzipSync(readFileSync(archive));
  const root = "dist-" + mode;
  const files = readdirSync(root, {recursive:true,withFileTypes:true}).filter(f => f.isFile());
  return Object.fromEntries(files.map(f => {
    const path = (f.parentPath + "/" + f.name).replaceAll("\\", "/");
    return [path.slice(root.length + 1), readFileSync(path)];
  }));
}

