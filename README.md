# BiliBili To Global

[简体中文](README.zh-CN.md) · [Русский](README.ru.md) · [Report an issue](https://github.com/limen6-coder/BiliBili-To-Global/issues)

A browser extension for reading bilibili.com in English and nine other target languages. Independently maintained by limen6-coder, based on [LazyScar’s BiliBili To English](https://github.com/LazyScar/BiliBili-To-English).

**2.4.4 RC5** is a release candidate. Offline regression tests pass. Live playback, dynamic menus and paid providers still need validation.

## Install locally

1. Download the source from GitHub using Code → Download ZIP and extract it.
2. Disable other copies of the extension. Open chrome://extensions or edge://extensions and enable Developer mode.
3. Choose Load unpacked and select the directory containing manifest.json. Refresh open Bilibili tabs.

## Start reading

Choose the target language and open **Translate areas**. Configure titles, comments, replies, subtitles and danmaku separately. Save custom presets, hover to compare translations, or translate selected text on demand.

Import UTF-8 dictionaries with one entry per line. Separate the original and translation with a space. A term alone preserves the original. User dictionaries do not override fixed interface labels.

## Privacy and costs

Enabled regions may send text to external translation providers. Auto can retry with another provider, including a configured paid service. Typed-text preview is off by default. Enabling it may send drafts before submission. Optional name lookup queries Wikidata. Credentials and dictionaries use local extension storage. Do not share API keys, browser profiles or private logs in issues.

## Development

Run these offline tests with Node.js 20 or newer.

```sh
node tests/run.cjs
node tests/rc4.cjs
node tests/rc5.cjs
```

See [contribution notes](CONTRIBUTING.md). The Firefox build script is experimental.

## License

[MIT](LICENSE). Original copyright © 2026 LazyScar. This fork is independent of Bilibili and the upstream maintainer.
