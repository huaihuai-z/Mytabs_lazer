# MyTabs Pulse

Windows x64 桌面吉他谱播放器，基于 [It's MyTabs](https://github.com/louislam/its-mytabs) 1.7.0 开发的独立分支。

**0.68.1 候选版 · 简体中文 · 本地曲库**。Windows 便携包未签名。请仅导入你有权使用的谱面和音频。

[下载与版本记录](https://github.com/huaihuai-z/Mytabs_lazer/releases) · [Windows 构建](https://github.com/huaihuai-z/Mytabs_lazer/actions/workflows/windows.yml) · [本版说明](docs/RELEASE-v0.68.1.md)

![切换曲目时的难度主题与列表动画](docs/media/browse.webp)

| 曲库与技法筛选 | 导入与难度调整 |
| --- | --- |
| ![曲库](docs/media/collection.png) | ![导入](docs/media/import.png) |

演示使用空白谱、虚构曲名和手动星级。点击截图可放大查看。

## 推荐试听曲 · Buckethead《Soothsayer (Dedicated to Aunt Suzie)》

**吉他基准 4.25★** · 长推弦与快速连奏。这首曲子适合对比同一段独奏在不同合成模式下的表现。

1. 点击「导入谱面」，选择你有权使用的《Soothsayer》Guitar Pro 文件。下载包不含这首曲子的谱面或录音。
2. 打开主音吉他分谱，让伴奏保持较低音量。在合成器中选择「自然」。
3. 先听长推弦的音高过渡，再听连奏中第二个音是否自然衰减。切回「原谱」重听同一段，比较起音的差别。

4.25★ 是参考档位。不同编配的实际难度可能不同。

## 下载与启动

普通用户请在发布页选择 **MyTabs-Pulse-0.68.1-win-x64.zip**（发布后可用）。GitHub 的 Source code 压缩包仅含源码。将 Windows 包完整解压到可写目录，保留 resources、locales 和 DLL 文件，双击 MyTabs-Pulse.exe。无需安装开发工具。首次启动是空曲库，需要自行导入谱面。

## 使用

1. 启动 MyTabs-Pulse.exe，在空曲库中选择「导入第一份谱面」，或新建吉他、贝斯空白谱。
2. 选择一个分谱查看。播放时其他声部仍参与混音。使用 Ctrl + 滚轮或底栏预设缩放。
3. 在合成器中选择「自然」体验滑音、击勾弦和连音渐弱。「谱面」保留原谱的重新拨弦，「原生」使用 alphaTab 默认行为。
4. 在导入卡或谱面详情中查看同档参考曲、以 0.25★ 调整难度，或恢复自动评分。修改后保存。

## 从源码构建

使用 Windows x64、PowerShell、Node.js 24.19.0（含 npm）及 Deno 2.9.7。首次安装需联网，建议在短路径下操作。仓库根目录执行

~~~powershell
.\scripts\build.ps1
~~~

脚本安装 Electron 45.2.3，使用锁文件安装前端依赖，构建界面与本地服务，运行测试，然后生成 out/MyTabs-Pulse-0.68.1-win-x64.zip 及 SHA-256 校验文件。任一测试失败即停止。再次打包前请移走之前的输出目录。也可用 -ElectronDist 指定同版本、未定制的 Electron Windows x64 发行目录。-SkipInstall 仅供已有前端依赖的环境使用。

## 数据与兼容性

- 默认使用独立的 %APPDATA%\MyTabs Pulse\data 目录。关闭程序后再备份整个 data 目录。不会自动迁移旧版曲库。
- 可在用户数据目录的 soundfont.txt 中逐行填入本地 .sf2 绝对路径。默认使用上游自带音色。在线媒体功能需要联网，详情见 [隐私说明](docs/PRIVACY.md)。
- 公开源码包不包含个人曲库、商业录音、专辑封面、第三方游戏资源、剪贴板抓取器或网站谱面下载器。
- 已知限制包括部分 GP3 文件解码失败、极大滑音音程回退、稀少高星档预测不稳定。难度只作练习参考。
- [技术设计](docs/ARCHITECTURE.md) · [贡献指南](CONTRIBUTING.md) · [安全政策](SECURITY.md) · [发布检查](docs/RELEASE.md) · [更新记录](CHANGELOG.md)

## 许可

保留上游 [MIT 许可](LICENSE) 和作者署名。第三方代码、字体、音色和参考数据分别见 [第三方声明](THIRD_PARTY_NOTICES.md)。本项目与上游及其他音乐软件开发者无隶属关系。
