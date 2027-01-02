# clarity

## Overview

Microsoft Clarity(画面の録画)。解析の入口 `@/lib/webTracking` の送り先の項目 1 つ(`plugs/webTrackers/clarity.ts`、区分 `recording`)。利用者の画面と操作が Microsoft へ送られる。

## Usage

準備の手順: [docs/setup/services/clarity.md](../../../docs/setup/services/clarity.md)

1. env `NEXT_PUBLIC_MICROSOFT_CLARITY_ID` にプロジェクトの ID を入れる(上書き `src/config/lib/clarity.config.ts` が読む)
2. `src/config/lib/webTracking.config.ts` の `recording` を `"consent"` か `"always"` にする。ID だけでは録画しない

## Extension

- 設定: 既定 `src/lib/clarity/config.ts`、上書き `src/config/lib/clarity.config.ts`(= `@lib-config/clarity`)。鍵 `projectId`

## Internals

- 画面の移動は Clarity が自分で見つけるので、page_view は渡さない
- Clarity は URL を自分で読む。鍵(webTracking の `secretParams`)の守りは 3 つ
  1. 鍵の載った画面では始めず、動いていれば止める(`readsUrl`)。直に開いた時は script も読み込まない
  2. 伏せる名前を Clarity の設定 `drop` に足す。アプリの中の移動では、Clarity が移動を自分で先に見つけ、止めるより前に新しい URL を 2 回送る(約 0.1 秒後と 0.3 秒後)。この分の値が `*na*` になる
  3. Clarity の管理画面でも同じ名前を伏せる(手順書で必須)
- `drop` は、業者の script が `clarity("start", 設定)` で渡してくる設定に足す。始め直しが要らず、業者の側で決めた名前も残る
  - 確かめたのは公開の npm 版(clarity-js 0.8.78)と、業者の読み込みの形を真似た script だけ。本物の `clarity.ms/tag` が同じ渡し方をするかと、業者の側の設定に上書きされないかは未確認
- 伏せられない物: 値の中に入った URL の鍵(`?next=/x?t=…`)と、画面に置いたリンクの行き先(`href`、録画の中身として送られる)
- アプリの中の移動の後は Clarity が自分で始め直す(約 250 ミリ秒後)ので、少し後にもう 1 回止める
- 止める・再開する命令 `stop` / `start` は Clarity の公開のソースに在り、公式の API の頁には無い

## Verification

- `src/lib/clarity/recorder.test.ts`(読み込み・止める・再開・伏せる名前)
