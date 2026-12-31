# src/lib/scrollRestore — 戻る・進むの後のスクロールの合わせ直し

## Overview

- 戻る・進むで前の画面に戻った時、覚えた位置へスクロールを戻す閉じた lib(D157・D158・D159)。全部の画面に既定で効き、fork の書き足しは 0
- Next 16 は戻りのスクロールを持たず、作り直す画面(中身が後から出る)では 0px のまま。ブラウザ自身の復元(`history.scrollRestoration` は auto のまま)が届かない所だけを補う
- 戻るのは window と、印 `data-scroll-restore` の付いた内側のスクロールの要素。印の無い内側の要素は戻らないだけで壊れない

## Usage

```tsx
// 自前のスクロールの箱(window でなく内側がスクロールする所)に印を付ける
<div data-scroll-restore="my-feed" className="overflow-y-auto">…</div>
```

- 上流の印: 管理の本文の箱(`src/app/admin/(protected)/_layout/ResizableArea.tsx` の `admin-main`)と tableSuite の表の箱(`DataTable`・`EditableGridTable` の `table`、印刷の表は無し)
- tableSuite は lib の依存を足さず、属性の名前(`data-scroll-restore`)で結ぶ

## API

- 入口 `@/lib/scrollRestore`(1 つだけ):
  - `<ScrollRestoreRoot />`(`"use client"` の部品、何も描かず子を包まない): root の Provider の束 `src/wiring/AppProviders.tsx` に 1 回だけ置く(上流が置き済み)
  - `SCROLL_RESTORE_ATTR` = `"data-scroll-restore"`: 内側のスクロールの要素に付ける印の属性(値 = 名前。同じ名前が並べば文書の順で分ける)
  - `currentHistoryEntryKey()`: 今の履歴の項目の鍵(`navigation.currentEntry.key`、Navigation API の無い環境は URL。server は null)
  - `isHistoryTraversal()`: 今の項目に戻る・進むで入ったか(リンク・push・replace・最初の読み込みは false)。戻る時だけデータを使い回す呼び手が使う(D160)
  - 設定 `scrollRestoreConfig`(と `scrollRestoreConfigDef`)・型 `ScrollRestoreConfig` / `ScrollRestoreOverride`

## Extension

```ts
// src/config/lib/scrollRestore.config.ts(@lib-config/scrollRestore)
import type { ScrollRestoreOverride } from "@/lib/scrollRestore";

export default { restoreTimeoutMs: 5000 } satisfies ScrollRestoreOverride; // 上流は {}(= 3000)
```

## Internals

- 覚える(`restore.ts`): `scroll` を window の capture で拾い、合図の時の項目の鍵と位置をその場で取り、sessionStorage の `scrollRestore:<鍵>` に要素ごと(`@window`・`<印の名前>#<順>`)に足す。保存は 1 フレームに 1 回(リンクで移った後のフレームで前の位置を新しい項目に書かない)
- 戻す: `popstate` のその場で始める(描き終わりの effect を待たない。React と Next が描くより先に合わせ直しが動く)。毎フレーム印を探し直し(後から出る要素)、覚えた位置へ `scrollTo`。全部届くか、`restoreTimeoutMs` か、利用者の操作(wheel・touchstart・keydown・pointerdown)でやめる。覚えの無い項目では何もしない
- 目印(戻る・進むで入った項目、`isHistoryTraversal`): 他の受け手より先に付ける。Navigation API があれば `navigate`(`navigationType` "traverse")で行き先の項目を popstate より前に、無い環境は popstate を capture の段で受けて記す。React は popstate の中の更新を同期で描くので、Next の router の受け手より後に記すと、作り直した画面の mount(`useInfiniteScrollQuery` の覚えを読む所)が目印より先に走る
- 触らない物(D158): `history.scrollRestoration`・`history.state`(読み書きしない)。再読み込み・bfcache の戻り・iOS のスワイプはブラウザに任せる(popstate を使うのは同じ文書の中の戻る・進むだけ)
- 保存先が使えない時(容量・私的な閲覧・ブラウザがサイトのデータの保存を止めていて `sessionStorage` を読むだけで投げる)は覚えないだけ
- lib/unsavedGuard の番兵も popstate を聞くが、番兵は履歴を積み直すだけで scrollTo しないので互いに触らない

## Verification

- `pnpm test src/lib/scrollRestore`(偽物の環境で: 要素ごとの覚え・リンクの後のフレーム・中身が後から伸びる window・後から出る印の要素・上限の時間・利用者の操作・覚えの無い項目・片付け・scrollRestoration と history.state に触らない、履歴の目印、目印が他の popstate の受け手より先・navigate の traverse だけで記す。部品は jsdom で: 保存先を読むと投げても画面が残る)
