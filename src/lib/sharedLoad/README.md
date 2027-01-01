# sharedLoad

## Overview

- 1 度で済む読み込み(外のスクリプト・遅い import・変わらない値)を 1 つにまとめる。入口 `@/lib/sharedLoad`。純粋関数で、画面でもサーバーでも読める
- 読み込みの Promise をそのまま変数に持つと、1 度の失敗を持ち続け、ページの読み直し(サーバーならプロセスの再起動)まで失敗し続ける。それを防ぐ
- 使う時・直す時の決まりは札 .claude/rules/items/lib/sharedLoad.md にある

## Usage

```ts
import { createSharedLoad } from "@/lib/sharedLoad";

const loadSdk = createSharedLoad(() => import("./sdk").then((m) => m.sdk)); // モジュールの最上位で 1 回作る
const sdk = await loadSdk(); // 使う時に呼ぶ
```

- 鍵ごとに分けるなら、鍵 → `createSharedLoad` の戻り値の `Map` を持つ(例: `purchaseRequest/services/client/sdkLaunchers/paypal.ts`)

## API

- `createSharedLoad(load)` → `() => Promise<T>`
  - 同時の呼び出しは 1 回の `load` を分け合い、読めた後は同じ物を返す
  - 失敗は待っていた全員に届き、覚えない。次の呼び出しで `load` をもう一度呼ぶ(自分から繰り返しはしない)

## Related

- 1 つのリクエストの中だけの使い回し: `src/lib/requestMemo`
