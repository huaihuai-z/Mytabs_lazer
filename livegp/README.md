# LiveGP

**简体中文** · [English](README.en.md)

**代码版本 v1.1.0** · 在线体验 [网页版](https://livegp.new-corgi-1849.chatgpt.site/) / [哔哩哔哩版](https://www.bilibili.com/toy/livegp)

在浏览器里阅读 Guitar Pro 乐谱，跟着指板、鼓组和时间轴练习。支持切换音轨、变速播放和循环练习。

**LiveGP © 2026 bpbd** · [GitHub 项目](https://github.com/bpbdq/LiveGP) · [哔哩哔哩空间](https://space.bilibili.com/5928152)

## v1.1.0 更新

- 五线谱优先采用原谱手动指定的符干方向，自动模式会随音高、连桁和声部变化调整。
- 修复多声部休止符重叠、重复小节多出全休止符、谱面分块处歌词叠印和 TAB 二分音符的符干穿过数字等问题。
- 同方向的自动 8va、8vb 可以跨过短休止，遇到完整休止小节会断开。和弦出现或消失时，谱面保持原位。
- 加快首次加载和音色库切换。网页版升级时复用内容未变的内置音色库缓存。

## 本地运行

使用 Node.js 22.12+ 或 24，在项目根目录执行

```sh
npm ci
npm run dev
```

打开终端显示的本地网址，在曲库中导入自己有权使用的 GP 文件。播放前请在设置中导入 SoundFont 音色库。使用 `npm run build` 构建本地版本。

仓库不含测试谱、示例谱、SoundFont、平台 SDK 文档或预构建产物。部分集成测试依赖作者本地的曲谱和音色库，无法在空曲库中直接复现。

## 使用许可

本项目公开源码，仅授权个人非商业学习、练习和私下修改。允许按 GitHub 服务条款查看和 Fork。请保留版权声明、[完整许可](LICENSE.txt)、作者名及以下两个链接，在有界面的版本中也须显示两个可点击链接。

- GitHub 项目 <https://github.com/bpbdq/LiveGP>
- 哔哩哔哩空间 <https://space.bilibili.com/5928152>

商业使用、再分发、公开部署（包括免费镜像和 GitHub Pages）或提供衍生服务，均须事先通过哔哩哔哩联系 bpbd 取得书面许可。第三方代码和资源各自遵循原许可，包括 MPL 2.0 覆盖的 alphaTab 及其修改。

