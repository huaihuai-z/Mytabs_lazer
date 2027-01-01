# Third-party notices

- Based on louislam/its-mytabs, upstream commit b5da291 (1.7.0), copyright 2025 Louis Lam. The upstream MIT notice is preserved in LICENSE. The independent desktop shell, playback adapter and packaging changes are maintained here.
- alphaTab 1.10.0 by Daniel Kuschny and contributors is MPL-2.0. See licenses/alphaTab.txt and licenses/alphaTab-header.txt. backend/alphaTab.core.mjs carries its original header. The frontend uses the same package version, with a per-voice gain transform in frontend/build.mjs. Distribute corresponding source and these notices with binary releases.
- Bravura is distributed with the SIL Open Font License in licenses/Bravura-OFL.txt. Font history and FAQ are in frontend/public/font.
- SONiVOX is included from upstream, with its original notice and provenance notes in frontend/public/soundfont. See licenses/SONiVOX.txt and licenses/Apache-2.0.txt. Review the provenance notes before redistributing the bank.
- Empty guitar and bass templates and the app icons come from the upstream tree. No song library or demo recording is supplied.
- The user-provided guitar benchmark 2026-12-29b is represented by titles, artist names, tier annotations and aggregate calibration data. It contains no tablature or recordings. Confirm permission to publish the curated annotations before public distribution.
- Electron and Chromium are obtained during packaging. Preserve the runtime LICENSE and LICENSES.chromium.html. Font Awesome Free, Vue, Bootstrap, Vite, Deno dependencies and their transitive packages retain their respective licenses. The resolved JavaScript graphs are recorded in both deno.lock files. Review bundled notices for the exact build before releasing.
- Visual references include the osu! project. No osu! binary, extracted texture or game audio is included. This project is not endorsed by osu!, Songsterr or the upstream project.

The local songwriting assistant adapts the supplied guitar-chord.js, a reconstruction based on youngdro’s guitar chord derivation article (https://juejin.cn/post/6844903633012817927) and the accompanying chord-studio.html feature outline. See frontend/src/components/guitar-chord.mjs. The upstream repository https://github.com/youngdro/guitarChord was not copied. Confirm redistribution rights for the supplied material before publishing.

## LiveGP

LiveGP © 2026 bpbd — https://github.com/bpbdq/LiveGP — https://space.bilibili.com/5928152. Original license retained in licenses/LiveGP.txt. The user confirmed written authorization for the integration. The full LiveGP 1.1.0 source is vendored under livegp/ at commit b3a2fac5299b297abb6f2f782307c63fc1ae1106. Mytabs adds a local score handoff, return navigation, desktop build, SONiVOX soundfont and a purple visual theme. Local changes include chord previews, editable sections, percussion mapping and hit feedback with a fallback for systems without WebGL. Earlier partial integration remains in Mytabs source for compatibility. No upstream endorsement is implied.

## 中文说明

Mytabs Lazer 基于 It’s MyTabs，保留原作者署名。alphaTab、LiveGP、字体与音色分别遵循各自的许可。两种绘谱引擎均使用 scripts/tab-rests.mjs 调整多声部休止符排版。分发时请一并保留相关许可和修改说明。
