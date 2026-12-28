# BiliBili To Global

[English](README.md) · [中文使用指南](使用说明.md) · [反馈问题](https://github.com/limen6-coder/BiliBili-To-Global/issues)

**把 B 站的标题、简介、评论和回复直接翻成英文。** 刷首页时就能读英文，看到不确定的表达，把鼠标停在上面就能核对中文原文。悬停对照可按需开启。

支持 Chrome 和 Edge，可选英语等 10 种目标语言。默认保留 UP 主名、用户名、日期和播放器按钮，第一次使用无需申请翻译密钥。

![B 站首页实拍，封面下方显示英文标题（RC5）](docs/images/home.png)

## 装好就能用

1. [下载插件 ZIP](https://github.com/limen6-coder/BiliBili-To-Global/archive/refs/heads/main.zip)，解压到一个长期保留的文件夹。有旧版请先停用。
2. 在地址栏输入 `chrome://extensions/` 或 `edge://extensions/`，打开「开发者模式」，点击「加载已解压的扩展程序」，选中包含 `manifest.json` 的文件夹。
3. 打开或刷新 [B 站首页](https://www.bilibili.com/)，看看中文视频标题是否变成了英文。想换语言，点插件图标，在 **Translate to** 里选择。

## 按你的习惯来

点插件图标，打开 **Translate areas（翻译范围）**。点 **简中** 可以把设置面板切换成中文，网页仍然译成英文。

| 你想怎么用 | 推荐设置 |
| --- | --- |
| 平时刷视频，尽量保持原排版 | 保持默认的「仅翻译内容」 |
| 先读英文，卡住再看中文 | 把标题、评论正文和评论回复设为「译文 · 悬停看原文」 |
| 对照两种语言看视频 | 打开视频自带的字幕，将「视频字幕」设为「双语」 |
| 只查一句话 | 在插件主菜单开启「划词翻译」，选中文字后点浮动按钮 |

调好后，点「保存当前自定义为预设」，取名「英语练习」。以后从下拉菜单选一次就能切回来。

[查看详细用法、词典示例和常见问题](使用说明.md)

## 使用前须知

当前为 2.4.5 RC6 测试版。图片文字、压在视频画面里的字幕和部分弹幕无法翻译。真实网站、播放器和付费服务仍待验证。

待翻译文字可能发送给第三方。Auto 只使用免密钥服务，手动选择收费服务或勾选有道测速可能产生费用。输入预览默认关闭，开启后可能发送未提交的草稿。请勿在反馈中附上密钥。

由 limen6-coder 基于 [LazyScar 的 BiliBili To English](https://github.com/LazyScar/BiliBili-To-English) 独立维护，沿用 [MIT 许可证](LICENSE)。
