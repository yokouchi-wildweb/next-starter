# crud/components/Buttons

## Overview

- CRUD ボタンコンポーネント群。レコードの操作（更新・削除・複製など）を行うボタン。入口 `@/lib/crud`
- `domain` は文字列でなく表示用の写し(`import { domainDisplay as <domain>Display } from "@/domains/<domain>/entities/display"`)を受ける。全ドメインの設定を client に読まないため(`src/lib/domain/README.md`)
- 使う時の決まりは札 .claude/rules/items/lib/crud.md にある

| コンポーネント | 用途 |
|---|---|
| `EnumFieldButton` | 単一レコードのenumフィールドを変更 |
| `BelongsToFieldButton` | 単一レコードのBelongsToリレーションを変更 |
| `BelongsToManyFieldButton` | 単一レコードのBelongsToManyリレーションを変更 |
| `BulkEnumFieldButton` | 複数レコードのenumフィールドを一括変更 |
| `BulkBelongsToFieldButton` | 複数レコードのBelongsToリレーションを一括変更 |
| `BulkBelongsToManyFieldButton` | 複数レコードのBelongsToManyリレーションを一括変更（`mode`: `replace` = 置き換え（既定）/ `add` = 既存を残して追加） |
| `BulkDeleteButton` | 複数レコードを一括削除 |
| `DeleteButton` | 単一レコードを削除（論理削除） |
| `HardDeleteButton` | 単一レコードを物理削除 |
| `DuplicateButton` | 単一レコードを複製 |
| `EditButton` | 編集ページへ遷移 |
| `CreateButton` | 作成ページへ遷移 |

## Usage

### 管理一覧の一括操作の項目にする（作成関数）

管理一覧では、`Bulk*Button` を `bulkActions` に手で書かず、作成関数で一括操作の受け口の項目にする（`@/lib/crud`）。ボタンには選択の ids と `onSuccess` = 項目の `onDone` が入る。書き方と受け口: `src/lib/tableSuite/README.md`「一括操作の受け口」

| 作成関数 | 包むボタン |
|---|---|
| `bulkFieldAction(meta, options)` | `BulkEnumFieldButton` |
| `bulkBelongsToAction(meta, options)` | `BulkBelongsToFieldButton` |
| `bulkRelationAction(meta, options)` | `BulkBelongsToManyFieldButton` |
| `bulkDeleteAction(meta, options)` | `BulkDeleteButton` |

`meta` = 項目の `{ key, lists?, enabled?, order?, access? }`、`options` = ボタンの props から `ids` と `onSuccess` を除いた物。

### クライアントで取ったデータと併用するとき

- ボタンの `router.refresh()` はクライアントのキャッシュを更新しない（Internals）

#### テーブルと併用するとき

- テーブルやリストと併用するときは `onSuccess` でデータを取り直す

```tsx
// NG: テーブルの表示が更新されない
<EnumFieldButton
  domain={sampleDisplay}
  id={item.id}
  field="select"
  currentValue={item.select}
/>

// OK: onSuccessでmutateを呼び出す
const { data, mutate } = useSWR("samples", fetcher);

<EnumFieldButton
  domain={sampleDisplay}
  id={item.id}
  field="select"
  currentValue={item.select}
  onSuccess={() => mutate()}
/>
```

#### Bulk ボタンのとき

- 一括操作ボタンでは、選択解除（`selection.clear`）とデータの取り直しの両方をする

```tsx
<RecordSelectionTable
  bulkActions={(selection) => (
    <BulkEnumFieldButton
      domain={sampleDisplay}
      ids={selection.selectedIds}
      field="select"
      onSuccess={() => {
        mutate();           // データ再取得
        selection.clear();  // 選択解除
      }}
    />
  )}
/>
```

#### 単一レコード操作

```tsx
// Enumフィールドの変更
<EnumFieldButton
  domain={sampleDisplay}
  id={sample.id}
  field="select"
  currentValue={sample.select}
  onSuccess={() => mutate()}
/>

// BelongsToリレーションの変更
<BelongsToFieldButton
  domain={sampleDisplay}
  id={sample.id}
  relation="sampleCategory"
  currentValue={sample.sample_category_id}
  onSuccess={() => mutate()}
/>

// BelongsToManyリレーションの変更
<BelongsToManyFieldButton
  domain={sampleDisplay}
  id={sample.id}
  relation="sampleTag"
  currentValue={sample.sample_tag_ids ?? []}
  onSuccess={() => mutate()}
/>
```

#### 一括操作（RecordSelectionTableと併用）

```tsx
const { data: items, mutate } = useSWR("items", fetcher);

<RecordSelectionTable
  items={items}
  getKey={(item) => item.id}
  bulkActions={(selection) => (
    <>
      <BulkEnumFieldButton
        domain={sampleDisplay}
        ids={selection.selectedIds}
        field="select"
        onSuccess={() => {
          mutate();
          selection.clear();
        }}
      />
      <BulkDeleteButton
        domain={sampleDisplay}
        ids={selection.selectedIds}
        onSuccess={() => {
          mutate();
          selection.clear();
        }}
      />
    </>
  )}
  columns={[...]}
/>
```

#### 関連の選択肢を読めない間

`options` を渡さない関連のボタン 4 つ（`BelongsTo*` / `BelongsToMany*` / `Bulk*`）共通。

- 選択肢を読めるまでボタンは押せない（「読込中...」）
- 読めなかった時は「〇〇を再読み込み」のボタンになる。押すと読み直し、また失敗したら理由をトーストで出す。空の選択肢では開かない（「なし」や「全部外す」を誤って確定させない）
- 一度読めた後の読み直しの失敗では、読めている選択肢をそのまま使う

#### BelongsToMany の選択肢をその場で作る・スクロールする Modal の中で使う

`BelongsToManyFieldButton` / `BulkBelongsToManyFieldButton` 共通（既定はどちらもオフ）。

- `onCreateOption`: ポップオーバーに「新規追加」の入口を出す。関連先ドメインの作成 hook を呼び、作った選択肢を返す。認可は関連先の API のまま。自動取得の選択肢は作成後に取り直す（`options` を渡しているときは呼び出し側で更新する）。指定している間は、確定に失敗してもポップオーバーを閉じず、選択を残す
- `modal`: 開いている間、背面のスクロールと操作を止める

```tsx
const { trigger: createUserTag } = useCreateUserTag();

<BulkBelongsToManyFieldButton
  domain={userDisplay}
  ids={selection.selectedIds}
  relation="userTag"
  mode="add"
  modal
  onCreateOption={async (name) => {
    const tag = await createUserTag({ name });
    return { value: tag.id, label: tag.name };
  }}
  onSuccess={selection.clear}
/>
```

細かい挙動は `src/components/Overlays/README.md` の ChecklistPopover。

## Internals

- ボタンは内部で `router.refresh()` を呼ぶ。これは Server Components の再レンダリング用で、クライアント側の `useSWR` などのキャッシュは自動では更新されない
