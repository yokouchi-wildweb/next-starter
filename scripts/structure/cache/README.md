# cache — 全部の cache の宣言から共有の読みの決まりの表を書く生成器

## Overview

- `pnpm generate cache` = 全部の cache の宣言(登録の `entities/<登録名>/entity.json` の `"cache"`、fork は隣の `entity.override.ts` の `cache` が丸ごと差し替える。domain.json の `cache.reads`)から、決まりの表 `src/registry/cacheRuleRegistry.ts` を書く。表を lib/cacheTags に渡す結び目 `src/wiring/cacheRules.ts` も書く(本文は決まった物)
- `pnpm check cache` = 書かずに、生成物が宣言どおりかを見る(段階 build・ship・forge:post)
- 宣言の形・寿命の上限・readsFrom の広げ方・検査の正は `src/domains/README.md`「cache（共有の読みのキャッシュの宣言）」と `scripts/structure/domain`(`checks/cache.mjs`・`spec/cache.mjs`)。宣言に問題があれば何も書かずに止まる
- 読む側はサービスの `cached`(`src/lib/crud/README.md`「cached」)。生成された型付きの関数は無い

## Usage

1. 登録の宣言 entity.json に `cache` を書く(登録の標準の読み)。登録・ドメインをまたぐ手書きの読みは domain.json の `cache.reads.<名>`
2. `pnpm generate cache`(`pnpm forge` も段階 forge:post で回す)
3. 読む側は `service.cached.get / list / search / count`、手書きの読みは `service.cached.define(名, 中身)` か `cachedReadsOf("<ドメイン>").define(名, 中身)`

## API

- 表 `cacheRuleRegistry`(型 `CacheRuleTable`、`@/lib/cacheTags`):
  - `registrations`: 登録名 → `{ domain, kind, life, tags }`(tags = 自分が先頭 + readsFrom を広げた登録、ttl は空)
  - `reads`: `"<ドメイン>.<名>"` → `{ kind, life, tags }`(tags = 自分のドメインの全部の登録 + readsFrom)
  - `invalidated`: 書き込みでキャッシュタグを投げる登録(どれかの tagged の読みの tags に名のある登録)
  - `owners`: 全部の登録 → ドメイン(宣言の無い登録も)
  - `tables`: SQL の表の名前 → 登録(Neon の全部の登録、registered:false の結びの登録も、registry と同じ `tableOfRegistration`。ロールのプロフィールの表 `<ロール ID>_profiles` → `<ロール ID>Profile`)
  - `cascades`: 外部キーの連鎖の親の登録 → 子の登録(孫まで、名前順)。entity.json の belongsTo の `onDelete`(前の形 `onDeleteCascade: true` も)と `foreignKeys` の `onDelete`・`onUpdate` の CASCADE・SET_NULL・SET_DEFAULT、ロールのプロフィールは users の子。RESTRICT・NO ACTION・自分への参照は足さない
- 結び目 `src/wiring/cacheRules.ts`: `provideCacheRules(cacheRuleRegistry)` を 1 回。読む入口は instrumentation・AppProviders・apiRoute・cronRoute・task と seed の入口(build の worker では instrumentation の register が走らないので画面と route の結び目からも読む)

## Internals

- ドメインの一覧は今の木の地区(`src/lib/districtMap` の `readDistrictMapAt`)。生成物 `src/registry/district-map.jsonl` は読まない(他の生成器の入力にしない)
- 寿命の上限は `src/config/lib/cacheTags.config.ts` の `maxLifeSeconds` を構文木で読む(素の node は TS を import しない)
- 生成物の頭の行 `// 生成物・編集不可: pnpm generate cache が …` が印。前の形の生成物 `<登録名>CachedReads.ts` は印のある物だけ消す
- 上流のドメインの手書きの読み(domain.json の `cache.reads`)を fork が変える上書きの口はまだ無い(上流に手書きの読みが 0 件のため)。上流が足す時に口も足す

## Verification

- `scripts/structure/cache/cache.test.mjs`: 表(登録の標準の読み・手書きの読み・fork の上書き・readsFrom の広げ方・投げる登録・owners)、tables(結びの登録・entity.table・プロフィール・Firestore は載らない)、cascadesOf(連鎖・孫・RESTRICT と NO ACTION は足さない)、描画、前の形の生成物の消去、宣言の誤りで書かないこと、実の木で check が通ること

## Related

- `src/lib/cacheTags`: 表の置き場・キャッシュタグ・共有の読みの芯
- `src/lib/crud`: 読む口 `cached` と、全部の書き込みの積み
- `src/lib/drizzle`: 表の `tables` で書いた表から登録を引く db の入口と `executeWrite`
