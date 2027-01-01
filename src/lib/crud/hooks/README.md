# crud/hooks

## Overview

- `pnpm generate domain` が各ドメインの `domains/<domain>/hooks/` に生成するフックの使い方。mutation の並列安全性の契約と独自 mutation フックの作り方は [`../README.md`「汎用フック（hooks/）の mutation 契約」](../README.md#汎用フックhooksの-mutation-契約)
- 例のコードの `<domain>` / `<Domain>` / `<domains>` は対象ドメインの名前（camelCase / PascalCase / 複数形）に読み替える
- 使う時の決まりは札 .claude/rules/items/lib/crud.md にある

- `src/lib/crud/hooks/use*Domain.ts` … ドメイン非依存の本体（SWR / `useDomainMutation`）
- `domains/<domain>/hooks/use*<Domain>.ts` … 生成物。client service（`<domain>Client`）と SWR キーを束ねるだけの薄いラッパー（再生成で上書きされる）
- 独自のフック（派生フック）は同じ `hooks/` に、生成ファイルと衝突しない名前で追加する

## Usage

### 取得系

#### どのフックを使うか

- **ユーザーに紐づく・件数が増えるデータの一覧** → `useInfiniteScrollQuery` を包んだ派生フック + `InfiniteScrollList`（下記）。`use<Domain>List` で全件取得しない（CLAUDE.md PROHIBITED: unpaginated full-fetch）
  - 増え続ける一覧(お知らせ・ログ・履歴)は `useInfiniteScrollQuery` のカーソルのモード(`cursorFetcher` → `CursorPage { items, nextCursor }`、`@/hooks/cursorPage`)。総数を数えず、読み込みの間に行が足されても続きの位置がずれない(例: `src/domains/core/messaging/hooks/useInboxItems.ts`)
- **件数の上限が見えている小さなマスタ**（カテゴリの選択肢など） → `use<Domain>List`。サーバー側の既定 `limit` は 100 で、超えた分は黙って欠ける
- **条件付き・ページ単位の取得** → `useSearch<Domain>`
- **件数だけ** → `useCount<Domain>`（レコードを取らない）
- **リレーション展開（`withRelations` / `withCount` / `hasManyLimit`）** → `useSearch<Domain>` の `params` に渡す。`use<Domain>` / `use<Domain>List` は `WithOptions` を受け取らない

#### 未取得と 0 件の見分け（isLoaded）

一覧・件数のフックは、まだ読めていない間と失敗した時も `data` を `[]`、`total` を `0` で返す。**「0 件」「空」「合計」を出すのは `isLoaded` が true の時だけ**にする（`isLoading` が false なだけでは足りない: 失敗も false になる）。

- `isLoaded` = 今の条件（SWR のキー）で一度でも結果を受け取ったか。結果が 0 件でも true
- 後の再検証が失敗しても true のまま（前の `data` も残る。`error` は入る）→ 出していた表示は消さず、`error` だけで失敗の画面に替えない
- 最初の取得の途中と失敗、`enabled: false`・key が null、条件が変わって取り直す間は false
- 呼び手が渡した `fallbackData`（loader の初期値）があれば初めから true。`use<Domain>List` の `suspense: true` でフックが入れる仮の `[]` は数えない
- 持つフック: `useSearchDomain`・`useDomainList`・`useSearchForSortingDomain`・`useCountDomain`・`useFetchDomains`（生成フックも同じ）と `useInfiniteScrollQuery`。`useDomain` は `data` が `undefined` なら未取得
- `data ?? []` や `?? 0` を返す自作のフックも、同じ意味の `isLoaded` を返す

#### `useSearch<Domain>`

`params` は `SearchParams & WithOptions`（`page` / `limit` / `searchQuery` / `searchFields` / `searchRank` / `where` / `orderBy` / `relationWhere` など）。`params` は SWR キーに入るので、変えると取り直す。各パラメータの仕様は [`../README.md`「search() / count() の詳細仕様」](../README.md#search--count-の詳細仕様)。

```tsx
"use client";

import { Stack } from "@/components/Layout/Stack";
import { Para } from "@/components/TextBlocks/Para";
import { useSearch<Domain> } from "@/domains/<domain>/hooks/useSearch<Domain>";
import { err } from "@/lib/errors";

export function <Domain>SearchResult({ keyword }: { keyword: string }) {
  const { data, total, isLoaded, isLoading, error } = useSearch<Domain>({
    page: 1,
    limit: 20,
    searchQuery: keyword,
    searchRank: true,
    where: { field: "status", op: "eq", value: "published" },
    orderBy: [["updatedAt", "DESC"]],
    withRelations: true,
    enabled: keyword.length > 0,
  });

  if (!isLoaded) {
    if (isLoading) return <Para tone="muted">検索中...</Para>;
    if (error) return <Para tone="destructive">{err(error, "検索結果を取得できませんでした")}</Para>;
    return null; // 検索語が空（enabled: false）
  }

  return (
    <Stack gap="xs">
      <Para tone="muted">{total} 件</Para>
      {data.map((item) => (
        <Para key={item.id}>{item.name}</Para>
      ))}
    </Stack>
  );
}
```

Firestore ドメインでは `where` の `or`、複数列の `orderBy`、`relationWhere`、`searchRank`、`withRelations` が使えず、`searchQuery` は `searchFields` の先頭 1 カラムの前方一致になる（[`../README.md`「Drizzle 版との差異」](../README.md#firestore-版との差異)）。

#### 無限スクロール一覧

Component から client service を直接呼ばない（lint `client-service-boundary/no-direct-import`）。`useInfiniteScrollQuery` は派生フックの中で呼び、画面は `InfiniteScrollList` に戻り値を渡す。

例: 自分の帰属報酬の履歴 `useMyAttributionRewards`（`src/domains/core/couponAttributionReward/hooks/useMyAttributionRewards.ts`）。

```ts
// 派生フック（domains/<domain>/hooks/）
"use client";

import { useInfiniteScrollQuery } from "@/hooks/useInfiniteScrollQuery";
import { fetchMyAttributionRewards } from "@/domains/core/couponAttributionReward/services/client/couponAttributionRewardClient";
import type { CouponAttributionRewardForRecipient } from "@/domains/core/couponAttributionReward/entities/model";

export function useMyAttributionRewards(options: { limit?: number; enabled?: boolean } = {}) {
  return useInfiniteScrollQuery<CouponAttributionRewardForRecipient, Record<string, never>>({
    fetcher: ({ page, limit }) => fetchMyAttributionRewards({ page, limit }),
    limit: options.limit ?? 20,
    enabled: options.enabled,
  });
}
```

```tsx
"use client";

import { InfiniteScrollList } from "@/components/Widgets/InfiniteScrollList";
import { useMyAttributionRewards } from "@/domains/core/couponAttributionReward/hooks/useMyAttributionRewards";

export function MyRewardHistory() {
  const { items, isInitialLoading, isFetchingMore, hasMore, error, sentinelRef } = useMyAttributionRewards();

  return (
    <InfiniteScrollList
      items={items}
      isInitialLoading={isInitialLoading}
      isFetchingMore={isFetchingMore}
      hasMore={hasMore}
      error={error}
      sentinelRef={sentinelRef}
    >
      {(rewards) => /* 1 行ずつ描く */ null}
    </InfiniteScrollList>
  );
}
```

- 条件で絞る一覧は `params` と `deps` を渡す（`params: { searchQuery: keyword }`・`deps: [keyword]` で、条件が変わったら 1 ページ目から取り直す）
- `fetcher` が外部値に依存するなら、その値も `deps` に入れる（`fetcher` の identity 変化では取り直さない）
- `initialData` の制約・戻り値の詳細は `src/hooks/useInfiniteScrollQuery.ts` の JSDoc、表示の出し分けは [`src/components/Widgets/InfiniteScrollList/README.md`](../../../components/Widgets/InfiniteScrollList/README.md)

#### 初期データ（loader → hook）

初回描画に要るデータは loader で取り、セクションコンテナの `initial<Name>` prop → hook の `fallbackData` で渡す（.claude/rules/core/components.md data_seam）。

- `use<Domain>List(config)` は SWR の config をそのまま受け取る
- `use<Domain>(id)` / `useSearch<Domain>` / `useCount<Domain>` は config を受け取らない → 派生フックで `@/lib/crud` の `useDomain(key, fetcher, config)` を包む。キーは生成フックと同じ（`<domain>:${id}`）にしてキャッシュを共有する

```ts
// src/domains/<domain>/hooks/use<Domain>Detail.ts（派生フック）
"use client";

import { useSWRConfig } from "swr";
import { useDomain } from "@/lib/crud";
import { <domain>Client } from "../services/client/<domain>Client";
import type { <Domain> } from "../entities";

export function use<Domain>Detail(id: string | null, { fallbackData }: { fallbackData?: <Domain> } = {}) {
  const { cache } = useSWRConfig();
  const key = id ? `<domain>:${id}` : null;
  const hasCachedData = key !== null && cache.get(key)?.data !== undefined;

  return useDomain<<Domain>>(key, () => <domain>Client.get(id!), {
    fallbackData,
    // キャッシュは fallbackData より優先されるので、再マウント時は取り直す
    revalidateOnMount: fallbackData === undefined || hasCachedData,
  });
}
```

無限スクロールの 1 ページ目は、派生フックが受けた `initialData` を `useInfiniteScrollQuery` に渡す（loader で取った 1 ページ目。`limit` を揃える）。

### 更新系（mutation）

- `trigger` は Promise を返す。成功で結果（create / update は保存後のレコード）に resolve、失敗でその error に reject する
- `isMutating`（= `isLoading`）は in-flight が 1 件でもある間 true。`error` は直近に終わった trigger の結果
- 失敗は `try/catch` で受け、`err(error, "既定の文言")`（`@/lib/errors`）でメッセージにする
- 実行中は必ず見た目に出す（CLAUDE.md async_feedback）。ボタンに `loading` を渡す（押せなくしてスピナーを出す: src/components/Button/README.md「読み込み中(loading / loadingLabel)」）、または `ConfirmPopover` / `Dialog` の `onConfirm` に Promise を返して自動ローディングに任せる

```tsx
"use client";

import { Button } from "@/components/Button/Button";
import { useUpdate<Domain> } from "@/domains/<domain>/hooks/useUpdate<Domain>";
import { err } from "@/lib/errors";
import { useToast } from "@/lib/toast";
import type { <Domain> } from "@/domains/<domain>/entities";

type Props = { id: string; onUpdated?: (item: <Domain>) => void };

export function <Domain>PublishButton({ id, onUpdated }: Props) {
  const { showToast } = useToast();
  const { trigger, isMutating } = useUpdate<Domain>();

  const handleClick = async () => {
    try {
      const updated = await trigger({ id, data: { published: true } });
      showToast("更新しました", "success");
      onUpdated?.(updated);
    } catch (error) {
      showToast(err(error, "更新に失敗しました"), "error");
    }
  };

  return (
    <Button onClick={handleClick} loading={isMutating}>
      公開にする
    </Button>
  );
}
```

削除など確認を挟む操作は `ConfirmPopover`（`@/components/Overlays/Popover/ConfirmPopover`）を使い、`window.confirm` は使わない。

```tsx
<ConfirmPopover
  trigger={<Button variant="destructive">削除</Button>}
  title="削除しますか？"
  onConfirm={async () => {
    try {
      await remove.trigger(id);
      removeItems((s) => s.id === id);
    } catch (error) {
      showToast(err(error, "削除に失敗しました"), "error");
    }
  }}
/>
```

#### 成功後のキャッシュ反映

生成された mutation フックは成功時に `revalidateRelatedCaches("<plural>")`（`./revalidateRelatedCaches.ts`）を呼ぶ。再検証されるのは次の SWR キーだけ。

| キー | 該当フック | 自動で再検証 |
|---|---|---|
| `"<domains>"`（完全一致） | `use<Domain>List` | される |
| `["<domains>/...", params]`（先頭要素が `<domains>/` で始まる配列） | `useSearch<Domain>` / `useCount<Domain>` / `useSearchForSorting<Domain>` | される |
| `"<domain>:<id>"` | `use<Domain>(id)` | **されない**。必要なら `mutate()` を呼ぶか、trigger の結果を `mutate(updated, { revalidate: false })` で入れる |
| `useInfiniteScrollQuery` の一覧 | 派生フック | **されない**（SWR 外）。下記 |

無限スクロール一覧は、trigger の結果（更新後レコード・処理済み ID）で `updateItems` / `removeItems` を呼んで即時反映する。結果から反映内容を作れないときだけ `revalidate()`。`reset()` は一覧が消えるので最新化に使わない（.claude/rules/core/components.md action_optimistic、[`InfiniteScrollList/README.md`「アクション後の一覧の反映」](../../../components/Widgets/InfiniteScrollList/README.md#アクション後の一覧の反映)）。

```ts
const { items, updateItems, removeItems } = use<Domain>Feed(keyword); // useInfiniteScrollQuery を包んだ派生フック

const updated = await update.trigger({ id, data });
updateItems((s) => s.id === updated.id, () => updated);

await remove.trigger(id);
removeItems((s) => s.id === id);
```

### 独自フックを足すとき

- 取得系: `useDomain` / `useDomainList` / `useSearchDomain` / `useCountDomain`（`@/lib/crud`）を包むか、`useSWR` を直接使う。client service 経由で HTTP を呼ぶ（Hook から axios / fetch を直接呼ばない）
- 更新系: `useDomainMutation` を包む。`useSWRMutation` は使わない（理由は [`../README.md`](../README.md#汎用フックhooksの-mutation-契約)）
- 生成フックのシグネチャを変えたいときはテンプレート（`src/domains/_template/hooks/`）と本体（このディレクトリ）を変える。全ドメインに波及する

### 編集画面の項目の移動（useDomainItemNavigation）

- `useDomainItemNavigation({ domain, current, labelField?, limit = 10 })` → `{ items, currentId, getPath, getLabel, isLoading }`。管理の編集画面の「前後の項目へ移る」のデータ
- `domain` = 呼ぶ側が渡す `<domain>/entities/display.ts` の `domainDisplay`（lib/crud は features を読まない）。取得は汎用の `/api/<singular>` の search（検索の既定の並びの先頭 `limit` 件、SWR キー `<plural>/search`）、`current` が候補に無ければ先頭に足す。パスは `getAdminPaths(domain.plural).edit`、表示名は `labelField` → name → title → id
- 表示は棚の `ItemNavigator`（`@/components/Admin/ItemNavigator`、props だけ）に戻り値をそのまま渡す。管理画面では `src/app/admin/_layout/AdminEditItemNavigator` がこの組み合わせ
- テスト: 候補と表示名の純関数 `internal/itemNavigation.ts`（`pnpm test src/lib/crud/hooks/internal/*.test.mjs`）

## API

### 生成されるフック

テンプレート: `src/domains/_template/hooks/`、生成判定: `scripts/structure/domain/render/hooks/catalog.mjs`。

### 常に生成

| 操作 | フック | 戻り値 / trigger |
|---|---|---|
| get | `use<Domain>(id)` | `{ data, isLoading, error, mutate }`。`id` が空ならリクエストしない |
| list | `use<Domain>List(config?)` | `{ data(既定 []), isLoaded, isLoading, error, mutate }` |
| search | `useSearch<Domain>(params)` | `{ data, total, isLoaded, isLoading, error, mutate }`。`params.enabled === false` でリクエストしない |
| count | `useCount<Domain>(params)` | `{ total, isLoaded, isLoading, error, mutate }` |
| create | `useCreate<Domain>()` | `trigger(data)` |
| update | `useUpdate<Domain>()` | `trigger({ id, data })` |
| upsert | `useUpsert<Domain>()` | `trigger(data, options?)` |
| delete | `useDelete<Domain>()` | `trigger(id)` |
| bulkDeleteByIds | `useBulkDeleteByIds<Domain>()` | `trigger(ids)` |
| bulkDeleteByQuery | `useBulkDeleteByQuery<Domain>()` | `trigger(where)` |
| bulkUpsert | `useBulkUpsert<Domain>()` | `trigger(records, options?)` |
| bulkUpdate | `useBulkUpdate<Domain>()` | `trigger([{ id, data }, ...])`。`data` も返す |

命名の例外: get → `use<Domain>`、list → `use<Domain>List`、count → `useCount<Domain>`。それ以外は `use<Op><Domain>`。

### 条件付きで生成

| 条件（登録の entity.json） | フック |
|---|---|
| `dbEngine` が `Firestore` 以外 | `useReplaceByQuery<Domain>()` … `trigger(where, records, options?)` |
| `useDetailModal` | `use<Domain>ViewModal(id)` … `{ viewModel, <domain>, isLoading }`（詳細モーダルの表示データ。中身はドメインごとに実装する生成雛形） |
| `useDuplicateButton` | `useDuplicate<Domain>()` … `trigger(id, options?)` |
| `useSoftDelete` | `useRestore<Domain>()` … `trigger(id)` / `useHardDelete<Domain>()` … `trigger(id)` |
| `sortOrderField` | `useReorder<Domain>()` … `trigger(id, afterItemId)` / `useSearchForSorting<Domain>(params)` |

- 集まりのエントリ（従属の行 id 付き）は生成フックではなく、`@/lib/crud` の汎用の `useCollectionEntries(domain, field, parentId または parentIds)` を直接使う（`{ data, entriesOf, isLoading, error, mutate }`。詳細: [`../README.md`「エントリ（従属の行 id 付き）と、集まりの 1 件を FK で参照する」](../README.md)）
- `bulkUpdateByIds` は `@/lib/crud` の `useBulkUpdateByIdsDomain` のみで、ドメインへの生成フックは無い（必要なら派生フックで包む）
- `bulkAddRelation` / `bulkRemoveRelation` も同じく `useBulkAddRelationDomain` / `useBulkRemoveRelationDomain` のみ（例: `domains/core/user/hooks/useBulkAddUserTags.ts`）
- `query` / `belongsToMany` / `systemUpdate` / `bulkUpdateByQuery` / `systemBulkUpdateByQuery` はサーバー専用でフックは無い
- 生成フックは client service に該当メソッドが無いと呼び出し時に例外を投げる（`createApiClient` は全メソッドを持つので、生成ドメインでは通常起きない）
