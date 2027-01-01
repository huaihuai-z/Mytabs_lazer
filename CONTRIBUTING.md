# Contributing

Create a branch from main. Keep changes focused and describe user-visible behavior, test results and any data migration. Use UTF-8 and the checked-in EditorConfig. Never add local libraries, API keys, recorded songs or build products.

~~~powershell
cd frontend
deno install --frozen
node node_modules/vite/bin/vite.js build --config build.mjs
cd ..
./scripts/build-livegp.ps1
deno check --frozen backend/main.ts
node tests/smoke.mjs
node scripts/audit.mjs
~~~

For desktop changes run scripts/build.ps1 on Windows. Include the Windows and runtime versions. For UI or audio work, describe the exact mode, scaling, part and playback speed. Use self-authored samples. Update CHANGELOG.md for visible changes. Dependency changes require lockfile review, notice review and tests on a clean checkout.

## 参与贡献

从 main 创建分支，一次提交聚焦一项改动。提交标题用简短英文，正文补充中文说明、验证结果和数据迁移方式。桌面改动请在 Windows 上执行完整构建，注明系统、缩放、视图和播放速度。不要提交个人曲库、密钥、录音或构建产物。
