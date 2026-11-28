# cacheTags — 共有の読みの芯と、書き込みの要求で捨てるキャッシュタグ

## Overview

- 要求をまたいで共有する読み(`"use cache: remote"`)の芯と、書き込みの後にそれを捨てる仕組み。入口 `@/lib/cacheTags/server`(芯・集める・捨てる・表)・`@/lib/cacheTags`(キャッシュタグの名前の形と表の型だけ、client でも server でも)・`./node`(上限の値 `limits.mjs`、Next の外の生成器と検査が読む)
- 読む側の口はこの lib ではなく、サービスの `cached`(`src/lib/crud/README.md`「cached」)。決まり(kind・life・readsFrom)は読みの持ち主の宣言(`src/domains/README.md`「cache」)、生成器が全部の宣言から決まりの表 `src/registry/cacheRuleRegistry.ts` を書き、結び目 `src/wiring/cacheRules.ts` が `provideCacheRules` でこの lib に渡す
- `"use cache: remote"` を書けるのはこの lib の `cachedRead.ts` だけ(lint use-cache/remote-only-in-lib)
- キャッシュタグは登録の名前で 2 段:
  - 登録 `"<登録>"`(`cacheTagOf(登録)`): list・search・count・手書きの読みが付ける。その登録の全部の書き込みが消す
  - 行 `"<登録>:<id>"`(`cacheTagOf(登録, id)`): get が付ける。その行を書いた書き込みが消す
  - 登録の全部の行 `"<登録>:*"`(`cacheRowsTagOf(登録)`): get が行と一緒に付ける。どの行を書いたか分からない書き込みが消す
- 書き込みの側は `markCacheTags(登録, ids?)` を積むだけ。DB にも Next にも触れず、トランザクションを伸ばさない。捨てるのは入口が敷いた範囲の終わりに 1 回、宣言の表の `invalidated` に載る登録の物だけ
- 積む道は 3 つ、どれも `markCacheTags` を通る: createCrudService の全部の書き込み(行の id)、db の入口の組み立て型の書き込み(`markTablesWritten`、書いた表 → 登録)、`executeWrite`(`src/lib/drizzle/README.md`)。外部キーの連鎖の子(表の `cascades`)の印もここで足す
- 範囲を敷く入口: routeFactory の createApiRoute(createDomainRoute・createMeRoute を含む)と createDeviceRoute、lib/cron の route。pnpm task・seed・起動時は包まない(範囲の外)

## Usage

```ts
import { markCacheTags, runWithCacheTags } from "@/lib/cacheTags/server";

// 入口: 要求の処理を包む(routeFactory・cron は既に包んでいる。自分の入口を作る時だけ)
const response = await runWithCacheTags(async () => handler(request));

// 書き込みの側(crud・db の入口・executeWrite が自分で積むので、手で呼ぶのはそのどれも通らない書き込みだけ)
markCacheTags("post", [id]); // 登録 + 行
markCacheTags("post"); // 登録 + 登録の全部の行(どの行か分からない)
```

- 範囲の中で await する: `runWithCacheTags(() => db.insert(...))` のように drizzle の builder を返すだけだと、問い合わせが範囲の外で流れて印が積まれない
- 余分に積むのは無害(捨てた後の最初の読みが DB を読み直すだけ)。積み忘れは古い値が残る
- キャッシュタグの名前は `cacheTagOf`・`cacheRowsTagOf` で作る。手で `"post:" + id` を組まない

## API

- `cacheTagOf(登録, id?)`: `"<登録>"` / `"<登録>:<id>"`。空の名前・空の id・id `"*"`・`:` を含む名前・256 字を超えるキャッシュタグは投げる
- `cacheRowsTagOf(登録)`: `"<登録>:*"`
- `markCacheTags(登録, ids?)`: ids あり = 登録 + その行、ids 無し = 登録 + 登録の全部の行、`[]` = 登録だけ。表の `cascades[登録]` の子(孫まで)ごとに子の登録 + 子の全部の行も積む。同じキャッシュタグは 1 つ
- `runWithCacheTags(fn, deps?)`: 範囲を敷いて `fn` を走らせ、値(または throw)をそのまま返す。`deps.revalidate` = キャッシュタグを捨てる関数(既定 `revalidateTag(tag, { expire: 0 })`、test が差し替える)
- `defineCachedRead(name, body)`: 共有の読みの芯。`(options, ...args)` を返す(options = `{ rule: { kind, life }, tags }`)。lib/crud の `cached` が使う。名前ごとに 1 つ(同じ名前の別の読みは投げる、同じ定義の読み直しは置き換える)
- `cacheKeyOf(args)`・`CacheArg`・`CacheArgError`: 引数は JSON にできる値だけ(素の値・入れ子のオブジェクトと配列・null)。鍵の順をそろえた 1 つの文字列にする。関数・Date・クラス・undefined・NaN・循環は名指して投げる
- `provideCacheRules(table)`・`cacheRulesNow()`: 宣言の表の置き場(globalThis に 1 つ)。渡すのは生成の結び目 `src/wiring/cacheRules.ts` だけ
- `registrationOfTable(表の名前)`・`markTablesWritten(表の名前[])`: 表 → 登録(表の `tables`)。lib/drizzle の db の入口が組み立て型の書き込みの表の名前を渡す
- `runCrudWrite(登録, fn)`: crud の書き込みのメソッドの間、その登録の表への db の入口の自動の積みを止める(crud は行の id を自分で積む)。別の登録の表(結びの表など)は止めない
- `noteCachedReadTouch(登録)`: 共有の読みの本体の中で読んだ登録を知らせる(crud の読みのメソッドが開発の時だけ)
- `cacheTagsConfig`: `maxLifeSeconds`(宣言の寿命の上限、既定 1 日、tagged・ttl の両方)・`storeWaitMs`(置き場の返事を待つ上限、既定 500)
- 表の型 `CacheRuleTable`(`@/lib/cacheTags`): `registrations`(登録 → 標準の読みの決まり)・`reads`(`"<ドメイン>.<名>"` → 手書きの読みの決まり)・`invalidated`(書き込みでキャッシュタグを投げる登録)・`owners`(登録 → ドメイン)・`tables`(SQL の表の名前 → 登録)・`cascades`(親の登録 → 子の登録)
- 記録の行(1 行の JSON、秘密は載せない):
  - `{"event":"cache read fell back to the database","read":<名>,"reason":"store-failed"|"store-timeout"|"key-too-long"}`
  - 開発だけ `{"event":"cached read touched undeclared tables","read":<名>,"missing":[登録]}`(本体の中で読んだ登録がキャッシュタグに無い = readsFrom の書き漏れ)
  - `{"event":"cache tags not revalidated outside a request","count":<この process で何回目か>,"tags":[頭の 5 件],"tagCount":<数>}`(表の invalidated に載る登録の時だけ)
  - `{"event":"cache tags revalidate failed","tagCount":<積んだ数>,"failedCount":<失敗の数>,"tags":[失敗の頭の 5 件],"error":<最初の失敗の message>}`
  - `{"event":"written table has no registration","table":<表の名前>}`(表の名前ごとに 1 回)

## Extension

- `src/config/lib/cacheTags.config.ts`(`CacheTagsOverride`): `maxLifeSeconds`・`storeWaitMs` を正の整数のリテラルで(生成器は構文木で読む)

## Internals

- 範囲は node の `AsyncLocalStorage`。`await`・`Promise`・タイマーをまたいで同じ範囲に積まれる。既に範囲の中で `runWithCacheTags` を呼ぶと新しい範囲を敷かず、外側の終わりに 1 回だけ捨てる
- 捨てるのは `fn` が成功しても throw しても(`finally`)。途中で確定した書き込みの古い値を残さない。表がまだ渡っていない process では積んだ物を全部捨てる(余分は無害)
- なぜ `expire: 0` か: 捨てた直後の読みが待って DB を読み直す(書いた本人の次の画面が古い値を出さない)。`"max"` は古い値を返して裏で作り直すため、書いた直後に古い値が見える
- `revalidateTag` は Next の要求(Route Handler・Server Function)の中でしか呼べない。範囲の外の書き込みは捨てられないので、投げずに数えて記録の 1 行。永続の再送は持たない(キャッシュは有限の寿命で切れる)
- 捨てるのに失敗しても要求は成功させる(書き込みはもう確定している)。残りのキャッシュタグも捨て、記録の 1 行
- 置き場の待ち: 返事が `storeWaitMs` を超えたら記録 1 行 + DB を直に読む(遅れた返事は裏で埋める)。上限は置き場の待ちだけ、本体が始まったら切らない。置き場の失敗も記録 1 行 + 直の読み(画面を落とさない)
- 本体の回(世代): 同じ鍵の同時の呼び出しは 1 つの回に相乗りする。回が始まったことと本体の例外はその回を待つ呼び手へ渡し、渡し終えてから印を片付ける(前の回の例外を後の呼び手に投げない)。本体の例外(redirect・notFound を含む)は投げ直し、直の読みはしない
- 鍵の長さの上限(4096 字)を超える呼び出しは置き場を呼ばずに直に読み、記録 1 行
- 既定の置き場(Next のキャッシュ)ではその process の分だけが捨てられる。複数の地域・複数の process をまたいで届くかは未測

## Verification

- `src/lib/cacheTags/context.test.mts`: markCacheTags の 2 段・入れ子・成功と throw の両方で捨てる・捨てるのに失敗しても要求は成功・範囲の外の記録・invalidated での選び・外部キーの連鎖の子と孫
- `src/lib/cacheTags/cachedRead.test.mts`: 鍵の正規化・当たり・鍵の長さの上限・置き場の失敗と待ちの上限・遅れた埋め・本体の回ごとの受け渡し(同時の呼び出し・失敗の後の呼び直し・別の回の別の例外・本体の後の期限)・名前の重なり
- `src/lib/cacheTags/tables.test.mts`: 表 → 登録の積み・表に無い名前の記録・runCrudWrite の止め

## Related

- `src/lib/crud`: 読む側の口 `cached`・`cachedReadsOf` と、全部の書き込みの積み
- `src/lib/drizzle`: db の入口の組み立て型の書き込みの積みと `executeWrite`
- `src/lib/userDirty`: 同じ形(要求の範囲に集めてコミットの後に流す)の再計算の回収口
- `src/lib/requestMemo`: 1 つの要求の中だけのメモ化(要求をまたぐキャッシュはこの lib の側)
