# BiliBili To Global

[简体中文](README.zh-CN.md) · [中文使用指南](使用说明.md) · [Русский](README.ru.md) · [Report an issue](https://github.com/limen6-coder/BiliBili-To-Global/issues)

**Read Bilibili in English or nine other languages, right on the page.** Find a video by its title, skim the description and follow the conversation without copying text into a translator.

By default, the extension translates content such as titles, comments and replies into English. Creator names, dates and player controls stay as they are. **No API key required to get started.**

![Translated video titles on Bilibili (RC5)](docs/images/home.png)

## Get started in Chrome or Edge

1. [Download the ZIP](https://github.com/limen6-coder/BiliBili-To-Global/archive/refs/heads/main.zip) and extract it to a folder you’ll keep. Disable any older copy of the extension.
2. Open `chrome://extensions/` or `edge://extensions/`. Turn on **Developer mode**, click **Load unpacked** and choose the folder containing `manifest.json`.
3. Open [Bilibili](https://www.bilibili.com/) or refresh an existing tab. Look for translated video titles on the homepage.

Want another language? Click the extension icon and change **Translate to**. Leave **Service** on **Auto** to start.

## Choose what you see

Open **Translate areas → Content**. You can change each item separately.

| I want to… | Try this |
| --- | --- |
| Check the Chinese without adding a second line | Set **Home titles** to **Hover for original**. Rest the pointer on a title. |
| Practice reading Chinese | Set **Comments** and **Replies** to **Hover for translation**. |
| Compare both languages while watching | Turn on the video’s subtitles, then set **Subtitles** to **Bilingual**. |
| Read the comments flying across the video | Set **Danmaku** to **Translate**. |

Save your choices as a named preset to switch between study and everyday browsing. Switching presets replaces your current choices, so save any changes first.

- **Just one phrase?** Enable **Translate selected text** in the main menu. Select a phrase and click the floating button.
- **A name keeps getting translated?** Add it on its own line under **Translate areas → My dictionary** and save. To specify a translation, enter a pair such as `追番 Follow series`. You can also import a UTF-8 TXT file. Fixed interface labels use a separate dictionary.
- **Translations feel slow?** Open **Translation service → Test speed & quality** to compare sample translations. Pick the service you prefer under **Service**.

## What to expect

Version **2.4.5 RC6** is a preview. Comments can only be translated once Bilibili loads them. Text in images, subtitles embedded in the video picture and some on-screen comments are out of reach. Live playback, dynamic menus and paid services still need real-world testing.

## Privacy and costs

Text you translate may go to external providers. Auto only uses providers that require no API key. Manually selected paid services and optional Youdao tests may incur charges. Input preview is off by default. If enabled, it may send drafts before you submit them. Optional name lookup queries Wikidata. Keys and dictionaries are stored locally. Keep keys and private logs out of issue reports.

Maintained independently by limen6-coder, based on [LazyScar’s BiliBili To English](https://github.com/LazyScar/BiliBili-To-English).

## Development

Run these offline tests with Node.js 20 or newer.

```sh
node tests/run.cjs
node tests/rc4.cjs
node tests/rc5.cjs
node tests/rc6.cjs
```

See [contribution notes](CONTRIBUTING.md). The Firefox build script is experimental.

To check saved Bilibili catalogs locally, pass the directory containing SingleFile HTML snapshots to the extractor. It reads text and structural hints without executing page scripts. The Node test uses a lightweight selector model and does not measure rendering or live network results.

```sh
python3 tests/pages.py "/path/to/snapshots" | node tests/rc6.cjs /dev/stdin
```

## License

[MIT](LICENSE). Original copyright © 2026 LazyScar. This fork is independent of Bilibili and the upstream maintainer.
