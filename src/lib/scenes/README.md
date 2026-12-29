# scenes

## Overview

場面（scene、D250）の型と走らせ手。場面 = 業務の処理の中の起きる所（例 残高の変更）。場面を起こすドメインが自分の受け口（増設点、`extensionPoints.ts`）として名前・渡す値の型・持つ段を宣言し、処理の中の起きる所に 1 行置いて起こす。fork・他のドメインは差す側の `plugs/<場面の点>/<名前>.ts` に項目を置く。通知専用ではない汎用の差し込み口で、通知は項目の中で `sendMessage` に `tx` を渡して送る。

- 入口 `@/lib/scenes`（型・`defineScene`、client でも server でも）・`@/lib/scenes/server`（走らせ手、DB の取引を扱う）
- lib は domain も生成の一覧も読まない: 起こすドメインが自分の一覧を走らせ手に渡す

## Usage

- 起こすドメイン: 受け口の項目の型に `SceneItem<出来事の型, TransactionClient>` を使い、場面を `defineScene<出来事の型>({ name: "<ドメイン>.<場面>", stages: ["tx"] })` で宣言する（`stages` = 項目が持ってよい段。確定の後の段も許すなら `["tx", "afterCommit"]`）。処理の取引の中の起きる所で `runSceneItems(scene, entries, event, tx)` を 1 行
- 差す側の項目: `required`（必須、既定なし。true = tx の段が投げれば元の操作ごと戻す / false = その項目だけ戻して続ける）・`enabled?`・`when?(event, meta)`・`tx?(event, tx, meta)`・`afterCommit?(event, meta)`
- 入れ子: 場面の中から起きた場面も走る（止めない）。項目は `meta.within`（外側の場面の名前の並び）と出来事の値（付与の種類・出どころなど、場面の宣言が持たせる）を `when` で見て絞る
- 確定の後の段を持つ場面は、一番外の取引を確定の後の待ち行列（`withAfterCommit`、`@/lib/drizzle`）で開く

## API

- `SceneStage` = `"tx" | "afterCommit"`
- `SceneDeclaration<E>` = `{ name, stages }`（`defineScene<E>()` で作る）
- `SceneItem<E, Tx>` = `{ required: boolean; enabled?; when?; tx?; afterCommit? }`・`SceneEntry<E, Tx>` = `{ label, item }`・`SceneMeta` = `{ within }`
- `runSceneItems(scene, entries, event, tx)`（`./server`）: 下の順で走らせる
- `currentSceneWithin()`: 今走っている場面の名前の並び（場面の外は空）
- `runInSceneTxStage(label, fn)`・`currentSceneTxStage()`: tx の段の印（中で提供元の口を得る所が見て投げるため。label = `"<場面>:<項目>"`）

## Internals

1. 項目の形の検査: `required` が boolean でない・宣言に無い段を持つ → 投げる（プログラムの誤り）
2. `enabled` と `when` で絞る（`when` は外側の場面の `within` を受ける）
3. required の tx の段を一覧の順に（投げれば投げ直す = 呼び手の取引ごと戻る）
4. 任意の tx の段を項目ごとに savepoint（`runInSavepoint`）で。投げれば記録して続け、その項目の書き込み・中で積んだ確定の後の処理・自分の afterCommit の段を捨てる（戻った書き込みに基づく処理を走らせない）
5. 残った項目の afterCommit の段を確定の後の待ち行列に積む（一番外の確定の後に走る、失敗は記録して続ける）
- 3〜4 の間は場面の名前を within の並びに積み、各項目の tx の段を印の中で走らせる

## Verification

- `pnpm test src/lib/scenes`（`server.test.ts`: 順・required の投げ・任意の失敗で後の処理を捨てる・enabled と when・入れ子の within と印・宣言に無い段・required なし）

## Related

- 確定の後の待ち行列: src/lib/drizzle/README.md API
- 送る口の tx の道: src/domains/core/messaging/services/server/sendMessage/README.md API
