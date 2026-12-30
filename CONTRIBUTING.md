# Contributing

Create a branch from main. Keep changes focused and describe user-visible behavior, test results and any data migration. Use UTF-8 and the checked-in EditorConfig. Never add local libraries, API keys, recorded songs or build products.

~~~powershell
cd frontend
deno install --frozen
node node_modules/vite/bin/vite.js build --config build.mjs
cd ..
deno check --frozen backend/main.ts
node tests/smoke.mjs
node scripts/audit.mjs
~~~

For desktop changes run scripts/build.ps1 on Windows. Include the Windows and runtime versions. For UI or audio work, describe the exact mode, scaling, part and playback speed. Use self-authored samples. Update CHANGELOG.md for visible changes. Dependency changes require lockfile review, notice review and tests on a clean checkout.
