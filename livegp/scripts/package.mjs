import fs from "node:fs";
import { zipSync } from "fflate";
const root = "dist-" + mode;
import { dirname } from "node:path";
import { archive, mode, target } from "./archive.mjs";
const files = {};
for (const path of fs.readdirSync(root, { recursive: true })) {
  const file = root + "/" + path;
  if (!fs.statSync(file).isFile()) continue;
  const key = path.replaceAll("\\", "/");
  if (
    !(!target.hashed && key === "LICENSE.txt") &&
    !/^(index\.html|LICENSE-[a-f0-9]{16}\.txt|manifest-[a-f0-9]{16}\.json|offline-[a-f0-9]{16}\.js|(?:assets|engine|licenses|songs|SoundFonts)\/.+\.(?:js|css|png|svg|txt|woff2?|otf|eot|bin))$/.test(
      key,
    )
  )
    throw Error("Unexpected deployment file: " + key);
  files[key] = fs.readFileSync(file);
}
if (
  Object.keys(files).some(k => /^offline-/.test(k)) !== target.pwa ||
  Object.keys(files).some(k => /^manifest-/.test(k)) !== target.pwa ||
  !files["index.html"] ||
  !Object.keys(files).some(f=>/^SoundFonts\/GeneralUser-GS-[a-f0-9]{16}-0\.bin$/.test(f)) ||
  Object.keys(files).length > 10000
)
  throw Error("Invalid package");
if (mode === "toy" || !target.pwa) {
  if (target.pwa || /livegp-worker|rel="manifest"/.test(files["index.html"].toString()) ||
      Object.entries(files).some(([name, data]) => name.endsWith(".js") &&
        /beforeinstallprompt|serviceWorker\s*\.\s*register\s*\(/.test(data.toString())))
    throw Error("Toy must never register PWA workers");
}
fs.mkdirSync(dirname(archive), { recursive: true });
fs.writeFileSync(archive, zipSync(files, { level: 6 }));
console.log(
  archive,
  Object.keys(files).length,
  "files",
  fs.statSync(archive).size,
  "bytes",
);

