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
- Clarity は URL を自分で読み、ページの側から値を消す口が無い。そのため鍵の載った画面では動かさない(`readsUrl`、`src/lib/webTracking/README.md` Internals)
- アプリの中の移動で鍵の載った画面へ入った時は、Clarity が自分で始め直す(約 250 ミリ秒後)ので、少し後にもう 1 回止める。2027-01 の実ブラウザの確かめでは、この間に URL は出なかったが、守りを 2 重にする → Clarity の管理画面の設定で、同じ引数の名前を伏せる
- 止める・再開する命令 `stop` / `start` は Clarity の公開のソースに在り、公式の API の頁には無い

## Verification

- `src/lib/clarity/recorder.test.ts`(読み込み・止める・再開)
