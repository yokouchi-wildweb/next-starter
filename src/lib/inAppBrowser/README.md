# アプリ内ブラウザの見分け

## Overview

- 名乗りの文字列(User-Agent)から、ページがアプリ内ブラウザ(LINE・Instagram・Facebook・X などの埋め込みの webview)の中で開かれているかを見分け、通常のブラウザで開き直す手段を返す純粋な関数の lib。ドメインを知らない
- 返すのは事実(どのアプリか・OS・開き直す手段)だけ。何を案内するか・どの方法を使えないとするかは呼び手が決める(auth の `InAppBrowserGuide`、根の枠の帯 `src/app/_layout/InAppBrowserBanner.tsx`、提供元の項目の `inAppBrowserUsable`)
- 見分けは案内のためだけ: 名乗りは偽れるので、許す・断るの判断に使わない
- 入口は `.` だけ(client と server のどちらでも読める)

## Usage

```ts
import { detectInAppBrowser, stripReopenMark } from "@/lib/inAppBrowser";

const { app, os, reopen } = detectInAppBrowser(navigator.userAgent, { url: location.href });
if (reopen?.kind === "url" || reopen?.kind === "intent") location.assign(reopen.value);
// reopen.kind === "text": 移る手段が無い → 画面が手順の文と reopen.value(URL)を出す

// 通常のブラウザに移った後: 開き直しの印を URL から消す
const stripped = stripReopenMark(location.href);
if (stripped) history.replaceState(history.state, "", stripped);
```

## API

- `detectInAppBrowser(ua, { url })` → `{ app, os, reopen }`
  - `app`: `"line"` | `"instagram"` | `"facebook"` | `"x"` | `"other"`(名前の分からない webview)| `null`(普通のブラウザ)
  - `os`: `"ios"` | `"android"` | `"other"`
  - `reopen`(`app` が null なら null): LINE = `{ kind: "url", value }`(`url` に `openExternalBrowser=1`、OS を問わない)/ ほかの Android = `{ kind: "intent", value }`(`intent://<host><path><query>#Intent;scheme=https;end`、ページの `#` は落とす)/ ほかの iPhone ほか = `{ kind: "text", value: url }`
- `REOPEN_PARAM` = `"openExternalBrowser"`(LINE が通常のブラウザで開き直す印)
- `withReopenMark(url)` → 印を付けた URL / `stripReopenMark(url)` → 印を外した URL、印が無ければ `null`

## Internals

- アプリの見分け(先に当たった物): LINE = `Line/<数字>` / Instagram = `Instagram` / Facebook = `FBAN/`・`FBAV/`・`FB_IAB`・`FBIOS` / X = `Twitter`
- 名前の分からない webview: Android = `; wv)` / iOS = `AppleWebKit` があり `Safari/` も iOS の別のブラウザの印(`CriOS/`・`FxiOS/`・`EdgiOS/`)も無い
- OS: `iPhone` / `iPad` / `iPod` = ios、`Android` = android、ほか = other

## Verification

- `detect.test.ts`: 名乗りの見本の表(LINE の iOS / Android、Instagram、Facebook、X、名前の無い webview、普通のブラウザ)と開き直す手段
- `reopenMark.test.ts`: 印の付け外し
