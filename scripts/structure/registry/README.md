# scripts/structure/registry — スキーマ登録と push round-trip の検査

## Overview

- `src/registry/schemaRegistry.ts` は push の唯一のスキーマ入口。ここには、push 本体（`pnpm db:push`）と、その入口と実 DB の整合を機械的に確認する 2 つの検査、それに付随する運用方針・記述ルールをまとめる。

コマンド:

- `pnpm db:push`: schemaRegistry(スキーマゲート適用後)を実 DB に反映する(`scripts/operations/db/push.ts`)。DB 接続が要る・書き込む
- `pnpm test scripts/structure/registry/`: 走査の表の集合 = schemaRegistry の全 pgTable、α 4 本の生成の回帰(`alpha/alpha.test.mjs`)。DB 不要
- `pnpm db:push:check`: schemaRegistry(スキーマゲート適用後)と実 DB を drizzle-kit の push モードで比較し、提案される SQL を表示する。1 文でもあれば exit 1。DB 接続が要る・読み取り専用
- `pnpm generate registry` / `pnpm check registry`: `src/registry` の α 6 本(α = `alpha/` などの生成器が手書きの区画なしで丸ごと書く一覧)を丸ごと生成・検査する(build の冒頭)。DB 不要。手書きの区画は無い。生成の部品は `alpha/`
  - `serviceRegistry`: 全登録の `entities/<登録名>/entity.json` と fork の `entity.override.ts` から(`serviceRegistry/`、仕組みは `src/lib/domain/README.md`)。上書きの静的 import は型はどこからでも・値は値だけのファイルからだけ(中身で推移的に判定、`serviceRegistry/discover.mjs` の `checkOverrideStaticImports`)
  - `schemaRegistry`: `src/domains/**` の pgTable を持つ全ファイル(プロフィールの登録の `entities/<role>Profile/drizzle.ts` も)
  - `domainConfigRegistry`: 全ての登録の `entities/<登録名>/entity.json`(汎用の単位 = 登録 1 件、D348。キー = 主の登録はフォルダ名、ほかの登録は登録名の snake_case)と、core の登録の一覧 `coreRegistrations`(core の印は置き場 src/domains/core/ から)
    - 書いていない鍵の既定(写し display.ts も同じ): `singular` = 登録名の snake_case、`label` = 主の登録は domain.json の label・ほかの登録は登録名、`fields` = [](画面の項目なし)。手で持つ登録の entity.json は表の事実だけを持ち、名前と項目の鍵を書かないことがある
  - `storagePurposeRegistry`: 全 `services/server/<登録名>StoragePurposes.ts`
  - `adminDomains`: 管理一覧の画面 `src/app/admin/(protected)/<kebab 複数形>/page.tsx` を持つ全ドメイン(`generate: false` も。登録の entity.json が `adminList: false` の物は出さない)。キー = フォルダ名 → 題名・住所・`addToAdminDataMenu`。管理メニューの項目 `domain:` と出どころ `dataMenu` が読む(`src/domains/core/admin/menu/`)。管理メニューの行は受け口 `src/domains/core/admin/menu/`、ドメインを「データ管理」から外す = 登録の entity.json の `addToAdminDataMenu: false`
  - `messageRegistry`: 全ドメインの `plugs/messages/<名前>.ts` の連絡の定義(鍵 = `<フォルダ名>.<ファイル名>` → 定義・隣の `.override.ts` の遅延 import。key のずれ・重なりは止める。連絡ごとの描き方 `plugs/messages/views/` は使わない（置けば止める。描き方はレイアウト `messaging/plugs/messagingLayouts/<名前>/` に置き、定義の `layout` で選ぶ）。`alpha/messageRegistry.mjs`、決まりは `src/lib/messaging/README.md`)
  - `recordTargetRegistry`: 全ドメインの `plugs/recordTargets/<名前>.ts` の記録の宛先(鍵 = `<フォルダ名>.<ファイル名>` → ドメイン・項目の遅延 import。絞らない = 閉じたドメインは使う時に門番 `recordTargetOpen` が落とす。key のずれ・重なりは止める。`alpha/recordTargetRegistry.mjs`、決まりは `src/lib/messaging/README.md`「記録の宛先」)
  - ドメインの表示の写し `entities/display.ts` と集める入口 `entities/<種類>.ts`(宣言のある全ドメイン、`generate: false` も。頭の印は registry の物): もう書かない物(phase.json の出力の glob に当たり、この印で始まり、今回書かない物。例: その種類の登録のファイルが無くなった入口)は `pnpm generate registry` が消し、`pnpm check registry` はずれとして出す。印の無い手のファイルには触らない

## Usage

### スキーマ変更を DB に反映する(push)

このリポジトリはマイグレーションファイルを使わない。`pnpm db:push` が schemaRegistry と実 DB を直接比較し、差分の SQL をその場で実行する（`drizzle-kit generate` → SQL ファイル適用、という手順は取らない）。

`pnpm db:push` の本体は `scripts/operations/db/push.ts`（drizzle-kit CLI ではなく `drizzle-kit/api` の `pushSchema`）。理由は **スキーマゲート**: 機能フラグで無効な機能のテーブルを、push のコード側と DB 側の両方から外す（作らない・消さない）。CLI はスキーマファイルの export をそのまま拾うのでコード側から外せない。仕組みと決まりは `src/featureGate/README.md`（門番、入口 `@/featureGate/node` の `gatedSchema`）。

- 実行する SQL を必ず表示してから実行する（差分が無ければ何もしない）。
- テーブル / 列の rename 判定は drizzle-kit の対話プロンプトがそのまま出る。TTY のない実行(エージェント・CI)では問いが出た時点で対象と改名元の候補を出して exit 1(答えは選ばない、DB は変えない。`pnpm db:push:check` と同じ見張り `scripts/operations/db/lib.promptStop.ts`)。
- 答えを前もって渡せる: `pnpm db:push -- --hints '<json>'` か `--hints-file <path>`(どちらか 1 つ)。形は drizzle-kit 1.0 の hints と同じ JSON の配列 `{"type":"create","kind":"column","entity":["public","<表>","<列>"]}` / `{"type":"rename","kind":"column","from":["public","<表>","<旧>"],"to":["public","<表>","<新>"]}`(kind = schema・role は `[名前]`、table・view・enum・sequence は `[schema, 名前]`、column・policy は `[schema, 表, 名前]`)。答えのある問いは出ず、答えの無い問いは今どおり止まる。`confirm_data_loss` は受けない(データ消失は `--force`)。どの問いにも当たらなかった答えは終わった後に 1 行ずつ出す。部品: `scripts/operations/db/lib.hints.ts`(D504)。
- データ消失を伴う文（DROP / truncate / 型変更）を含むときは y/N で確認する。`--force` で省略。TTY のない実行では問わずに中止し、SQL を読んでよければ `--force` を付けて打ち直す形を出す(exit 1、DB は変えない)。
- `drizzle-kit push` を直接叩くとスキーマゲートを通らない（無効な機能のテーブルも作られる）。使わない。

1. `entities/drizzle.ts` を変更する（business ドメインは登録の `entities/<登録名>/entity.json` → `pnpm generate domain`）
2. 新しい表・新しいドメインを足したら `pnpm forge`（単独なら `pnpm generate registry`）を走らせてコミットする（core も同じ。`pnpm generate domain` は一覧を書かないので、この実行まで `pnpm check registry` が止める）
3. `pnpm db:push` で開発 DB に反映する（`.env.development` 固定。DB に書き込む操作なので実行者が手で行う）
4. index を追加・変更した場合は `pnpm db:push:check` が差分ゼロになることを確認する（下記）

他環境への push は `pnpm db:push` ではなく `ENV_FILE=<env ファイル> pnpm exec tsx scripts/operations/db/push.ts`（`db:push` スクリプトは `ENV_FILE=.env.development` を固定で設定するため）。本番 push のタイミングは「運用方針」に従う。

### db:push:check(push の読み取り専用ドライラン)

```bash
pnpm db:push:check                          # .env.development（ENV_FILE 未指定時の既定）
pnpm db:push:check -- --env production     # 本番を読むだけ(向き先と段階の印は scripts/runner/guard)
pnpm db:push:check -- --allow-defaults      # SET/DROP DEFAULT 行だけ無視（fork 固有の default 事情向け退避口）
```

- DB には一切書き込まない。drizzle-kit `pushSchema` の差分計算だけを使い、`apply()` は呼ばない。
- `pnpm db:push` と同じスキーマゲートを掛ける（無効な機能のテーブルは比較対象外）。
- 出力は「push を実行すると実行される SQL」そのもの。差分ゼロなら exit 0。
- **push 直後に実行して差分ゼロになること**が、index / default の書き方が正しいことの定義。差分が残る index は、本番でも push のたびに DROP + CREATE される（Internals「差分が残る index がなぜ問題か」）。
- **改名の問い**: スキーマで改名した列・表などが DB に旧名のまま残っていると、drizzle-kit は「新しく作るのか、別のものからの改名か」を端末で問う。stdin が TTY でない実行（エージェント・CI・`< /dev/null`）では答えが来ないため、問いが出た時点で対象（`<表>.<列>` など）と改名元の候補、その名前を名指す `.notices/` の行（改名か作成かの答え）、`--hints` の書き方の例を出して exit 1 で終わる。答えは選ばない（読むだけ）。決めるのは人: 端末で `pnpm db:push` を実行して選ぶか、決めた答えを `pnpm db:push -- --hints '[…]'` で渡し、その後 `pnpm db:push:check` で差分ゼロを確かめる。TTY があれば今まで通りその場で答えられる（答えても差分の計算だけで DB には書かない）。部品: `scripts/operations/db/lib.pendingPrompt.ts`

#### いつ実行するか

- **index を追加・変更したとき（必須）**: `pnpm db:push` → `pnpm db:push:check` が差分ゼロになることを確認してからコミットする。
- **本番 push の前（任意）**: `pnpm db:push:check -- --env production` で、実行される SQL を事前に見られる。
- 日常の列追加・テーブル追加では不要。

### 運用方針(DB push とロック)

**DB push はテーブルロックを伴いうる操作である。安全は「実行タイミングを選ぶ」ことで担保し、push のたびの個別判断は求めない。**

- 本番 push はメンテナンスモード中（proxy のメンテナンスの項目 setting/plugs/proxyHandlers/maintenance.ts / 設定ドメインの config の maintenance）または低トラフィック時に行う。
- 大規模テーブルへの CREATE INDEX は通常の push ではそのテーブルの書き込みを止める。許容できるタイミングで push すればよい。
- 無停止で index を追加したい fork 向けの任意テクニック: push 前に `pnpm ops db inspect query "CREATE INDEX CONCURRENTLY IF NOT EXISTS <同名> ON ..."` で先に作っておくと、drizzle-kit は既存 index として認識し push では何もしない(数千万行の表でも書き込みを止めずに作れる)。定義は `db:push:check` の出力をそのまま使い `CONCURRENTLY` を足す。
- データ消失を伴う文（DROP COLUMN / DROP TABLE / 型変更）は `pnpm db:push` が y/N で確認を求める。
- 実行する SQL は毎回全文表示される（drizzle-kit CLI の `--verbose` 相当が既定）。

### index / default の書き方(round-trip するために)

drizzle-kit push の index 比較キーは `名前; 列ごとに (式なら "" / 列名)--asc--nulls; unique; method; with` で、`where` と opclass は比較されない。DB 側の「式かどうか」は **index 単位**で判定される。このため次を守る。

| やりたいこと | 書き方 | 理由 |
|---|---|---|
| DESC index | `index("x").on(table.col.desc())` | `DESC NULLS LAST` で作成され、読み戻しも一致する。**`sql\`${table.col} DESC\`` は禁止**（式扱いになり asc/nulls が DB 側と一致せず毎回再構築） |
| `sql\`col DESC\`` で作られた既存の物理 index（`DESC` = NULLS FIRST）を無停止で引き取る | `table.col.desc().nullsFirst()` | 物理 index と同じ nulls 順にする。新規作成なら `.desc()` だけでよい |
| 式 index | `index("x").on(sql\`lower(btrim(${table.name}))\`)` | 純粋な式のみなら round-trip する（precedent: users_name_norm_idx） |
| 通常列と式の混在 | **全列を `sql\`${table.col}\`` で書く**か、混在をやめる | DB 側は index 単位で全列が式扱いになるため、通常列が 1 つでもあると一致しない |
| 並びの鍵の `COLLATE "C"`（単一・複合） | `sortKeyIndexColumn(table.sort_order)`（`src/lib/crud/drizzle/fractionalSort/README.md`「並びの鍵の照合順序」） | PostgreSQL は普通の列の `COLLATE` を式として持たないので、`sql` で書くと全列 `sql` でも単一列でも一致せず毎回再構築される。上の行の「全列を sql で」はこの場合に当てはまらない |
| 部分 index の `where` | 書いてよいが、**`where` だけを変えても push は差分を検出しない**（既知のギャップ） | 変更時は手動で DROP / CREATE する |
| 空配列 default | `text("x").array().default([]).notNull()` のまま | drizzle-kit の誤正規化（`'{}'` → `'{""}'`）はパッチで修正済み |
| jsonb default | `jsonb("x").default({...})` のまま | キー順の不一致（PostgreSQL は jsonb のキーを長さ→バイト順で保存）はパッチで修正済み |

## Internals

### 差分が残る index がなぜ問題か

drizzle-kit 0.31.x は、特定の書き方の index と一部の列 default を DB から正しく読み戻せず、**DB が既にスキーマどおりでも毎回「差分あり」と判定して DROP INDEX + CREATE INDEX / SET DEFAULT を実行する**。drizzle-kit CLI の push は `--verbose` を付けない限り実行した SQL を表示しないので、CLI では気づきにくい（`pnpm db:push` は毎回全文を表示する）。

- SET DEFAULT の再実行は無害。
- index の再構築は、本番の大規模テーブル（数十万〜数百万行）では **CREATE INDEX 中そのテーブルへの書き込みがロックされ、DROP から CREATE の間は index が存在しない**。

### drizzle-kit へのパッチ(patches/drizzle-kit@\<version\>.patch)

`pnpm.patchedDependencies` で drizzle-kit に 4 点の修正と 1 つの口を当てている。`pnpm install` で自動適用されるので fork 側の作業は不要。

1. **`pushSchema`（api.js / api.mjs）のバインドパラメータ欠落**: 内部アダプタが `execute(sql.raw(query))` でパラメータを捨てるため、複合 PK を持つテーブルがあると introspection が失敗する（または誤った DROP CONSTRAINT を提案する）。`$client.unsafe(query, params)`（postgres-js）/ `$client.query(query, params)`（pg）に差し替え。`db:push` と `db:push:check` の前提。
2. **空配列 default の誤正規化（api.js / api.mjs / bin.cjs）**: DB 側 `'{}'::text[]` を `'{""}'` に変換していたのを `'{}'` に。
3. **jsonb default のキー順（api.js / api.mjs / bin.cjs）**: スキーマ側の `JSON.stringify` を PostgreSQL の jsonb 正規キー順（キー長 → UTF-8 バイト順、再帰）で出力。
4. **複合 PK の列順（api.js / api.mjs / bin.cjs）**: DB から複合 PK の列を読むクエリ（information_schema の結合）が順序を保証せず、PostgreSQL 18 ではアルファベット順で返る。スキーマ側の列順と食い違い、正しい PK を push のたびに DROP CONSTRAINT + ADD CONSTRAINT していた（PK = ユニーク index の再構築 = テーブルロック）。PK 名を取るクエリで `pg_constraint.conkey` の順に列名も取り、その順を使う。PostgreSQL 17 以前は定義順で返っていたため顕在化していなかった。

5. **`pushSchema` の答えの口（api.js / api.mjs と d.ts）**: 6 つ目の引数 `wrapResolver(kind, resolver)` を、applyPgSnapshotsDiff に渡す各 resolver に掛ける（無ければ今の resolver のまま）。`db:push --hints` が答えのある「作成か改名か」をここで決める。答えの突き合わせは `scripts/operations/db/lib.hints.ts` にだけある（D504）。1.0 では push の `--hints` / `--hints-file` が同じ形で本体にあるので、1.0 へ移るときは落とす。

1〜4 は比較用の読み取り・正規化のみで、DB に書く default や PK の実効値は変わらない。`pnpm db:push` は api.js の `pushSchema` を使うので 1 の修正も前提になる。bin.cjs（drizzle-kit CLI）にも当てているため、CLI 経由でも無駄な SET DEFAULT は出ない。

#### drizzle-kit を更新するとき

パッチは `drizzle-kit@0.31.8` に紐づく。package.json の `drizzle-kit` は範囲でなく `"0.31.8"` ぴったりに固定する(範囲だと別の版が入りパッチが外れる)。`pnpm check registry`(段階 build / ship)が package.json の値とパッチのキーの版を比べ、違えば止める(`drizzleKitPin.mjs`)。**fork は版を変えない**(上げるのは上流で、下の手順)。

バージョンを上げる場合(上流):

1. `pnpm patch drizzle-kit@<new>` → 表示された編集ディレクトリの api.js / api.mjs / bin.cjs に同じ 4 修正を当て直す（`[next-starter patch]` コメントで検索）→ `pnpm patch-commit <dir>`。
2. package.json の `drizzle-kit` の値と `patchedDependencies` キーを新バージョンに差し替え、旧 patch ファイルを削除。`drizzleKitPin.mjs` の `DRIZZLE_KIT_VERSION` も同じ版に。
3. `pnpm db:push` → `pnpm db:push:check` で差分ゼロを確認。

上流で修正済みのバージョンなら該当項目のパッチを落とす。0.31.11 時点では 4 点とも未修正。4 は 1.0 系（1.0.0-rc.4 で確認）で読み取り処理が作り直され解消済み（conkey 順）。1.0 へ移るときは 4 を落とせる。
