# Local score service

The desktop app starts the service in `main.ts` on loopback. Keep the data directory outside the source tree. Run `node tests/smoke.mjs` from the repository root to test with an isolated library.

For overlapping rests in TAB, check the display rules in [tab-rests.mjs](../scripts/tab-rests.mjs) before changing the importer. Run `node tests/tab-rests.mjs` to check both notation views.

## 中文说明

桌面端通过 `main.ts` 启动本机服务。曲库放在源码目录外。在仓库根目录运行 `node tests/smoke.mjs`，可使用隔离曲库测试。

遇到休止符和品号重叠时，先检查显示规则，再排查导入逻辑。运行 `node tests/tab-rests.mjs` 检查两种视图。
