# screens — page 層の構造と画面の差し替え手順

## Overview

上流（next-starter）が出荷するユーザー向けページを、下流 fork が **core を編集せずに** 作り直すための仕組みです。
新しく覚える語は **2 つだけ**: `_screen/`（page 層の本体を置く場所）と **loader**（page 層が呼ぶサーバー側ロジック）。
残りは既存の UI レイヤー（ページ / セクションコンテナ / 部品）そのままです。

この構造は上流のルートだけでなく、**fork が作るユーザー向けページにも原則として適用**します（「下流から見た手順」）。登録作業はありません。page.tsx を 1 行にして `_screen/` に本体を置けば、`pnpm test scripts/structure/routes/screens.test.mjs` が自動で検出して検査します。

- 入口(閉じた lib): `.` = `@/lib/screens`(画面の作り手の汎用版 `createScreenMaker`(画面は設定済み版 `@/wiring/screen` を読む)、型 `ScreenProps`・`ScreenSearchParams`、設定 `screensConfig`・`ScreensOverride`)、`./node` = `src/lib/screens/node.mjs`(下の検査の部品の全部。道具・検査・テストが読む)
- 部品: `createScreen.tsx`(画面の作り手、API「Screen の書き方」)・`types.ts`(`ScreenProps<P, S>` = Screen と loader が受け取る props)・`checks.mjs`(副作用の無い検査関数。fork が独自の検査を書くときはこれを import)・`routeTree.mjs`(`src/app` 全体のページの発見)・`routeMap.mjs`(ルート地図の生成、CLI は `scripts/structure/routes/map.mjs`)・`routeMapView.mjs`(地図を見る側)
- 生成物: `src/app/route-map.jsonl`(ルート地図、1 ページ 1 行の守りの鎖の JSON)
- 設定: `src/config/lib/screens.config.ts`(構造の検査の除外 `forkScanExcludes`、既定 `src/lib/screens/config.ts`。upstream は空で出荷、作成後は下流所有)


### ルートの構造と所有権

```
src/app/(user)/(protected)/wallet/[slug]/
├── page.tsx          1 行スイッチ。出荷時は _screen を指す。上流は初回作成後に編集しない(下流所有)
├── _screen/          既定画面(page 層の本体)と loader。ルートを作った側が所有。上流のルートでは下流は編集・削除しない
│   ├── WalletBalanceScreen.tsx
│   ├── loader.ts     最寄りの guard.ts の createLoader で作る(データが無くても access の loader を置く)。既定 Screen も差し替え Screen もこれを呼ぶ
│   └── <部品>        既定 Screen 専用の部品(あるときだけ。直下でもサブディレクトリでも可。契約外)
└── _components/      任意。fork の物の置き場 = 画面の丸ごとの差し替え(<Name>Screen.tsx)と fork のそのページ専用の部品(下の「fork の物は _components/」)。上流は src/app のどこにも置かない(pnpm test scripts/structure/routes/screens.test.mjs、Tier1)
```

| 対象 | 置き場 | 所有 | 規則 |
|---|---|---|---|
| page.tsx | `src/app/<route>/page.tsx` | 下流 | `export { XScreen as default, generateMetadata } from "./_screen/XScreen";` の 1 行(`generateMetadata` は必ず)。書けるセグメント設定(`preferredRegion` / `maxDuration`)は page.tsx に書く。`dynamic`・`dynamicParams`・`fetchCache`・`revalidate`・`runtime` は書かない(cacheComponents と両立しない。lint `segment-config/cc-incompatible` が全 Tier error、page.tsx・layout.tsx の切り替えの形の検査でも違反。layout.tsx・route.ts も同じ)。題名は Screen の createScreen の `metadata` に書く(page.tsx・Screen の静的な `metadata` は検査が止める) |
| 既定画面（page 層） | `src/app/<route>/_screen/<Name>Screen.tsx` | ルートを作った側 | 1 ルート 1 Screen。Server Component（`"use client"` 不可）。loader を await してセクションコンテナを描く。状態を持たない |
| loader | `src/app/<route>/_screen/loader.ts` | ルートを作った側 | **契約**。最寄りの guard.ts の `createLoader` で作る page 入口（access の評価 → ドメインのサービスを呼んで組み立てる・redirect / notFound）。ルートの付属物なので Screen の隣に置く |
| 範囲の方針 | `src/app/<range>/guard.ts`（layout.tsx の隣、root は `src/app/guard.ts`） | 範囲を作った側 | 配下の全ページに掛かる方針（親の `extend` で狭めるだけ）。layout は待たずに `<Guard>` で子の入口を包む(待つ間は既定の ScreenWait)（API の「範囲（guard.ts）と loader の書き方」） |
| 既定 Screen 専用の部品 | `src/app/<route>/_screen/<Part>.tsx` または `_screen/<dir>/` | ルートを作った側 | 契約外。そのルートの既定 Screen だけが使う部品（例: `(user)/_screen/StarterHome/`、`(marketing)/entry/_screen/CampaignSection.tsx`、`maintenance/_screen/MaintenanceAutoRedirect.tsx`）。Screen からは相対 import。テストは Screen と `loader.ts` 以外を検査しない。複数ルートで使う部品はドメインの `components/` へ |
| 下流の画面・page 専用部品 | `src/app/<route>/_components/` | 下流 | 下の「fork の物は `_components/`」。差し替え画面は `<Name>Screen.tsx` と命名する（部品の命名は自由。既存の部品を改名する必要はない） |
| 管理画面の取得本体 | `src/domains/core/admin/services/server/screenData/` | 上流 | pnpm generate domain の管理画面が共有する取得の本体（service は外から受ける）。各ルートの `_screen/loader.ts` が `src/domains/core/admin/services/server/screenParts.ts` の共通部品の組を通して使う |
| セクションコンテナ / 部品 | `src/domains/<domain>/components/` | ドメインの所有者 | 既存どおり |
| hook / client service | `src/domains/<domain>/hooks/`、`services/client/` | ドメインの所有者 | **契約**（既存） |

#### fork の物は `_components/`（画面の差し替えの規則はここ 1 か所）

- 画面を丸ごと替える = `src/app/<route>/_components/<X>Screen.tsx` に自分の Screen を置き、page.tsx の 1 行スイッチをそこへ向ける（手順は 「下流から見た手順」「上流の画面を変えたい」、コピーしてよいかは `.claude/rules/core/extensions.md`）
- fork のそのページ専用の部品と自分の loader（`_components/loader.ts`）も同じ `_components/` に置く（部品は印なしの名前）
- `_screen/` に fork の物を混ぜない（部品も Screen の置き換えも置かない）。`_screen/` はルートを作ったリポの既定 Screen・loader・その部品だけ（`_screen/` の下の `.replace` は全 Tier で失敗。Internals の「仕組みによる保護（`pnpm test scripts/structure/routes/screens.test.mjs`）」「route の隣の点つきの名前」）
- どこに書くかの確かめ: `pnpm workflow ownership who src/app/<route>/page.tsx`（型 1 の答え。`write` = `<route>/_components/`、`source` = page.tsx。`_screen/` の下のファイルを問うても同じ答え。`src/lib/forkOwnership/README.md`「持ち主を調べる」）

枠を描く layout.tsx も同じ形（Screen と Layout は対: page.tsx ↔ layout.tsx、`_screen/` ↔ `_layout/`）:

```
src/app/(user)/
├── layout.tsx        1 行スイッチ `export { UserLayout as default } from "./_layout/UserLayout";`。採用者(下流)所有・write-once
└── _layout/          既定の組み立て(UserLayout = 部品を省略可能な props = slot で受ける)と枠の部品。提供者所有
    └── UserLayout.replace.tsx   下流の丸ごと置き換え(隣に置く)。layout.tsx をこちらへ向ける
```

- 対象は upstream の枠を描く layout.tsx（今は `(user)/layout.tsx`・`(user)/(protected)/mypage/layout.tsx`・`admin/layout.tsx`・`(marketing)/layout.tsx`）。ガードと同居する layout（`admin/(protected)`）は提供者所有のまま、ガードの後に `./_layout/` の枠を素の import で描く。スイッチの検出は `./_layout/` を指す re-export だけなので、この形は検査対象にならない
- slot の一覧と fork の手順は `src/app/(user)/_layout/README.md`・`src/app/admin/_layout/README.md`・`src/app/(marketing)/_layout/README.md`(LP の枠、既定は素通しで slot なし)

1 対 1 の意味:
- ユーザー向けページは必ず Screen を 1 つ持つ（0 も 2 以上も無し）。上流も fork も同じ
- 下流が上流のルートを差し替えるときは `_components/` に自分の画面を置き、page.tsx を向ける（上の「fork の物は `_components/`」）。差し替え画面も 1 ページ 1 つ
- Screen と loader は 1 対 1（データの無いページも access だけの loader を持つ。load は省く）。Screen とセクションコンテナは 1 対 多
- loader はルートの中に閉じる。複数のドメインを組み合わせるページ（user + userProfile など）でも、どのドメインにも置かずそのルートの `_screen/loader.ts` に書く。複数ルートで共通する判定はドメインの `utils/` に置いて各 loader から呼ぶ
- 対象外: API だけ。デモ（`(user)/demo/**`）も管理画面（`/admin/**`、手書きも pnpm generate domain 由来も）も対象

### 既存の UI レイヤーとの対応

- page / ページ — 実体: `page.tsx`（1 行スイッチ）+ `_screen/<Name>Screen.tsx`（本体）; 補足: 「SSR の入口、最小限のタグ、hook なし」は不変。ServerService 呼び出しは loader 経由。hook が要る部分は `_screen/` の `"use client"` 部品へ
- section_container / セクションコンテナ — 実体: **Screen が直接配置するコンポーネント**。`domains/<domain>/components/<Name>`（部品を持つなら `<Name>/index.tsx`、無ければ `<Name>.tsx`）; 補足: 役割で定義（タグやフォルダでは決めない）。名前は接尾辞なし（`*Page` は付けない）。hook はここで呼ぶ。client service の直叩きは禁止（hook に昇格）
  - Screen はコンテナ自体を import し、内側は読まない（`pnpm test scripts/structure/routes/screens.test.mjs` が検査。API の「セクションコンテナの条件（契約 D）」）
- part / 部品 — 実体: コンテナの内側の要素（例: `BalanceCard`、`CouponInput`）。ドメイン共有なら `common/`; 補足: 契約外。表示専用でも自己完結した操作付きでもよい。hook を呼ぶのは自己完結するときだけ
- （新規）loader — 実体: `src/app/<route>/_screen/loader.ts`; 補足: page 層が呼ぶサーバー側ロジック。レイヤーではなく page 層の付属物（業務ロジックは ServerService に置き、loader はそれを呼んで組み立てる）。初回描画に見えるデータは loader が取り `initial<Name>` props で渡す（API の「契約（公開 API）と変更規則」）

## Usage

### 下流から見た手順

#### 自分のページを作る（原則この構造）

```
src/app/(user)/(protected)/points/
├── page.tsx                      export { PointsScreen as default, generateMetadata } from "./_screen/PointsScreen";
└── _screen/
    ├── PointsScreen.tsx          createScreen({ load: loadPointsScreen, render: (data) => 自ドメインのセクションコンテナ, metadata? })
    └── loader.ts                 最寄りの guard.ts の createLoader({ access, key?, load?, shell? })(データが無くても access だけの loader を置く)
```

画面の一覧へ手で足す登録は無い。`pnpm test scripts/structure/routes/screens.test.mjs` が page.tsx を自動検出し、スイッチ形であること・Screen が存在し Server Component であること・Screen が createScreen の呼び出しで load が同じルートの loader であること・loader の規律を検査する。ルート地図（`src/app/route-map.jsonl`）は生成物なので、ページを足したら `pnpm generate routes` で書き直してコミットする（鎖（page → Screen → loader → 最寄りの guard.ts → root）を辿れないページは生成失敗。コミットした地図とのずれは `pnpm check routes` が出荷の門で止める。Internals の「ルート地図（`src/app/route-map.jsonl`）」）。
新しい範囲（別の方針）が要るなら、その範囲の dir に子の guard.ts（最寄りの親の `extend`）と、中身を `<Guard>` で包む layout.tsx を置く（loading.tsx は置かない。API の「範囲（guard.ts）と loader の書き方」）。

#### 上流の画面を変えたい（例: `/wallet/[slug]`）

コピーの前に `.claude/rules/core/extensions.md` で判定する。変えない処理や守りが付いてくるならコピーせず、直接の親への `/order` と一時許可で通す。

1. `_screen/WalletBalanceScreen.tsx` を同じルートの `_components/WalletBalanceScreen.tsx` にコピーし、先頭に `// copied-from: <元のパス>` を書く（差し替え画面は `<Name>Screen.tsx` と命名し、同じ `_components/` に置く部品と区別する）
2. コピーの loader import を `./loader` から `../_screen/loader` に直す（loader は上流の `_screen/` に残したまま呼び続ける）。`_screen/` の部品を使い続けるならその import も `../_screen/<Part>` に直す（部品は契約外なので、上流が改名・削除したら、同じ判定のうえで自分の `_components/` にコピーして持つ）
3. `page.tsx` の 1 行を自分のファイルに向ける
   ```tsx
   export { WalletBalanceScreen as default, generateMetadata } from "./_components/WalletBalanceScreen";
   ```
4. コピーした Screen の `render`（と `metadata`）を変える（待つ間の表示は画面ごとに替えない: 全体は `ScreenWait.replace`）。`load` の loader（`load<Name>Screen`）はそのまま渡す
   - レイアウトやタイトルだけ → セクションコンテナ（`domains/<domain>/components/<Name>`）はそのまま描く
   - 部品の並びや一部の部品 → 付いてくるのが見た目と並べ方だけなら、セクションコンテナも `_components/` にコピーし、部品と hook は core から import する。フォームの state や送信が付いてくるなら `/order`
   - 見た目を全部作り直す → hook だけ使って自作
   - 上流の loader に無いサーバー側データが要る → `_components/loader.ts` に自分の loader を書く（同じ最寄りの guard.ts の `createLoader` で作る。上流の `_screen/loader.ts` は編集しない。両方呼んでよい）

`_components/` に置いた Screen と `_components/loader.ts` もテストが検出して検査する（`_components/<Name>/index.tsx` のディレクトリ形式も可）。

#### 上流の画面を使わない

ルートは削除・移動・rename しない（`_` 付きへの rename による無効化も同じ）。止めるときはスイッチを使う。

- 止める: そのページの機能を閉じる（`pnpm ops features set <名前> off` → `src/config/featureGate/switches.config.ts`。規則 `src/featureGate/rules/<名前>.ts` の住所、`=<path>` で完全一致）。止めたページは 404 になり、ルート地図（`pnpm generate routes`）の行に `"gatedOff": "<pattern>"` と載る（鎖は verified のまま）
- 置き換える: 自分の画面は `_components/` に別名で作り、page.tsx の 1 行スイッチをそこへ向ける（上の「上流の画面を変えたい」、「ルートの構造と所有権」「fork の物は `_components/`」）。別の URL に作るなら自分のルートとして足す
- スイッチも feature-gate のルールも当たらないページ: 削除せず、直接の親に `/order` で止める口を頼み、それまでは一時許可で通す（`src/lib/forkOwnership/README.md`「一時許可」）
- 削除・rename は `pnpm workflow ownership check` が違反にする（`/flux` の区間が閉じない）。以前に消したルートは、止めてから `git checkout upstream/main -- <path>` で戻す

#### やってはいけないこと

- 上流のルートの `_screen/`（Screen も loader も）と `domains/core` のコンポーネントを編集しない
- `_screen/` に fork のファイルを足さない（部品も Screen の置き換えも `_components/` へ。「ルートの構造と所有権」）
- loader を try/catch しない / client component から import しない
- Screen に `"use client"` を付けない（hook はセクションコンテナへ）
- loader を `domains/<domain>/` に置かない（ルートの `_screen/loader.ts` へ。エンティティの無い「loader 置き場ドメイン」を作らない）

#### それでも core を編集したとき（上流の呼び出し側と互換を保つ）

core の編集は受け口の外なので、直接の親への依頼と一時許可が要る（`src/lib/forkOwnership/README.md`「一時許可」。許可が無いと `pnpm workflow ownership check` が違反にする）。許可のある間も次の互換を守る。

page.tsx を `_components/` に向けて上流の既定 Screen を使っていなくても、`_screen/*` のファイルは残るので **fork の `tsc` の検査対象のまま**になる。core のコンポーネント・hook・service を非互換に変えると、上流がそれを呼ぶ Screen を足したり切り替えたりした merge で `tsc` が落ちる。

- fork が core に足した props / 引数は**省略可能**にし、空の既定値を持たせる（例: `GeneralUserList` に足した集計 map は `= {}`、`AdminInviteList` に足した合計値は省略時 0）
- 使わない core のコードは**削除しない**（使わないまま残す）。例: 管理画面ダッシュボードを自作に差し替えても `domains/core/admin/dashboard` は消さない。上流の `_screen/AdminHomeScreen` が import している
- 名前や引数の形は変えない。変える必要があれば直接の親へ依頼する(`/order <direct parent>`)。親が上の「契約（公開 API）と変更規則」の形で変える
- merge 後に、使っていない上流の `_screen/*` で `tsc` が落ちたら、それは fork 側の core 編集の非互換。直すのは core 側（props を省略可能に戻す・消したものを上流から戻す）で、上流の Screen は編集しない

#### 注意

- `mypage` 配下は layout が `UserPage` / `Stack` / `PageTransition` を巻く。Screen の `render` は fragment を返す
- status / role の判定（suspended → `/restricted` 等）は範囲の guard.ts の方針（`statusRedirects` 等）が行い、範囲の Guard と全ての loader が同じ方針を評価する。範囲の外へページを移すなら、移した先の最寄りの guard.ts で loader を作り直す（地図が確かめる）

### コピーして動く例

#### Screen だけ差し替える（タイトルと余白を変える）

```tsx
// src/app/(user)/(protected)/wallet/[slug]/_components/WalletBalanceScreen.tsx
import { UserPageTitle } from "@/app/(user)/_layout/PageTitle";
import { UserPage } from "@/app/(user)/_layout/UserPage";
import { Stack } from "@/components/Layout/Stack";
import { WalletBalance } from "@/domains/core/wallet/components/WalletBalance";
import { createScreen } from "@/wiring/screen";

import { loadWalletBalanceScreen } from "../_screen/loader"; // 上流の loader をそのまま渡す(404 / 未ログインは loader が処理する)

export const { Screen: WalletBalanceScreen, generateMetadata } = createScreen({
  load: loadWalletBalanceScreen,
  render: (data) => (
    <UserPage containerType="wideShowcase">
      <Stack gap="2xl">
        <UserPageTitle>{data.label}</UserPageTitle>
        <WalletBalance slug={data.slug} phoneVerifiedAt={data.phoneVerifiedAt} currentPhoneNumber={data.phoneNumber} />
      </Stack>
    </UserPage>
  ),
  metadata: (data) => ({ title: data.label }),
});
```

```tsx
// src/app/(user)/(protected)/wallet/[slug]/page.tsx
export { WalletBalanceScreen as default, generateMetadata } from "./_components/WalletBalanceScreen";
```

#### セクションコンテナも複製して部品を 1 つ差し替える

コンテナに付いてくるのが見た目と並べ方だけのときの例（変えない処理や守りが入っていれば、コピーせず `/order`。`.claude/rules/core/extensions.md`）。

`src/domains/core/wallet/components/WalletBalance/index.tsx` を `src/app/(user)/(protected)/wallet/[slug]/_components/WalletBalance.tsx` にコピーし、先頭に `// copied-from: <元のパス>` を書いて、差し替えたい部品の import だけを自分のものに変える。残りの部品と hook は core から絶対パスで import されたまま動く。

```tsx
// 変更前(core からそのまま)
import { BalanceCard } from "@/domains/core/wallet/components/WalletBalance/BalanceCard";
// 変更後(自作の残高カード)
import { BalanceCard } from "./BalanceCard";
```

上の「Screen だけ差し替える」の Screen で、`WalletBalance` の import 先を `./WalletBalance` に変える。

---

## API

### 契約（公開 API）と変更規則

| 契約 | 内容 | 根拠 |
|---|---|---|
| A. Screen の入口 | `_screen/<Name>Screen.tsx` のファイル名と named export `<Name>Screen`、受け取る props（`ScreenProps`） | page.tsx が下流所有になった瞬間、上流は変えられない |
| B. loader | `_screen/loader.ts` の `load<Name>Screen(props)` の名前・引数・返り値型・redirect / notFound 条件。入力型 `<Name>ScreenParams` / `<Name>ScreenSearchParams` と返り値型 `<Name>ScreenData` は loader が定義して export する | 下流の Screen が直接呼ぶ。型の所有者が契約の所有者 |
| C. hook | `domains/<domain>/hooks/` の export | 下流のセクションコンテナが直接呼ぶ |
| D. セクションコンテナのトップレベル props | 例: `WalletBalance` の `slug / phoneVerifiedAt / currentPhoneNumber` | 下流の Screen が既定のセクションコンテナを描く |

契約外: 部品の props とファイル配置、Screen の中身、セクションコンテナの内部構造。

変更規則:
- **追加**（新 loader / 新 hook / 返り値や props のフィールド追加 / optional 引数の追加）は自由
- **改名・非互換変更**（名前・引数・返り値・必須 props）: 上流の呼び手を同じコミットで全部書き換え、旧名・旧契約は残さない。fork の呼び手には `.notices` で旧 → 新の対応表を渡す(機械で置き換えられる物は置き換えの道具を添える)
- **挙動変更**（loader の redirect 先・notFound 条件）: `.notices` に明記
- loader の固定の行き先（redirect 先・既定の戻り先）は loader の中の名前付きの定数に置き、export しない。fork が変える口（config・引数）は持たない: 別の行き先が要る fork は同じ guard.ts の `createLoader` で自分の loader を書き、差し替え Screen から呼ぶ（需要が来たら値の設定 1 か所で受ける）
- **セクションコンテナの子構成変更**（部品の追加・削除・並び替え）: 契約外だが、複製した fork が追随判断できるよう informational な `.notices` に含める
- loader の仕様（ルート・返り値・redirect 条件・使う hook）はファイル先頭のコメントに書く。一覧 README は作らない

### 範囲（guard.ts）と loader の書き方

ページの認可は 2 か所に置く: **範囲**（layout の隣の `guard.ts`、配下の全ページに掛かる方針）と、**ページ**（loader の `access`）。どちらも同じ評価器で判定し、loader は両方を通ったときだけ取得する。仕組みと方針のキーは [`src/lib/pageGuard/README.md`](../pageGuard/README.md)。

#### 範囲（guard.ts）

```ts
// src/app/guard.ts(root。全ページを覆う)
import "server-only";
import { defineRootGuard } from "@/wiring/pageGuard";
export const { Guard, createLoader, guardMetadata, extend } = defineRootGuard({ access: "public" });

// src/app/(user)/(protected)/guard.ts(子。最寄りの親の extend で作る = 親子 AND、狭めるだけ)
import "server-only";
import { extend as extendRoot } from "@/app/guard";
export const { Guard, createLoader, guardMetadata, extend } = extendRoot({
  access: { roleCategories: ["admin", "user"] },
  redirectTo: "/login", // 未ログインの人だけ。ログイン済みで通らない人は notFound(forbiddenRedirectTo はログインと別の値の時だけ)
  returnBack: true,
  statusRedirects: { inactive: "/reactivate", suspended: "/restricted" },
});
```

- 置き場は範囲の layout.tsx の隣。export は `Guard` / `createLoader` / `guardMetadata` / `extend` の 4 つだけ（方針の値は外へ出さない）。方針は字面のオブジェクトで書く（ルート地図が読む。変数・スプレッドは生成失敗）
- layout は async にせず頭で守りを待たない。中身を `<Guard>{children}</Guard>` で包み（待つ間は root の guard.ts の既定 ScreenWait）、守りは境界（Suspense）の内側で確かめる（利用者は返らない。表示用の利用者は client の `useAuthSession`）。public でない guard.ts の隣の layout が `<Guard>` を描かない・頭で `await guard()` する・旧ガード（`authGuard` 等）を呼ぶと地図の生成が失敗する
- Guard が止めるのは範囲の layout が描く枠と子の入口。ページの区画は Guard と別に描かれるので、ページの中身と題名は画面の作り手 `createScreen`（load の後にだけ描く・返す）が止め、データは loader が独立に認可する（D105）。待ちの境界は範囲の Guard と画面の `createScreen` の中だけで、上流は loading.tsx を置かない（段ごとの loading を求める検査も無い）
- public でない範囲の layout は metadata を `export const generateMetadata = guardMetadata({...})` で出す（静的な `export const metadata` は書かない）。守りを先に通して断られた訪問者の応答に配下のページの題名を出さないため（`src/lib/pageGuard/README.md`「Guard と createLoader」）。書かないと地図の生成が失敗する（`checks.mjs` の `layoutGuardsMetadata`）
- 上流の guard.ts は編集しない。fork が範囲を狭めたいときは、その下に子の guard.ts を置いて親の `extend` で作る（広げることはできない）

#### loader

```ts
// src/app/(user)/(protected)/wallet/[slug]/_screen/loader.ts
import "server-only";
import { notFound } from "next/navigation";
import type { ScreenProps } from "@/lib/screens";
import { requireUserRecord } from "@/domains/core/user/services/server/userService";
import { createLoader } from "@/app/(user)/(protected)/guard";

/** URL の形。Screen も同じ型を import して署名に使う */
export type WalletBalanceScreenParams = { slug: string };

/** 画面が必要とする最小のデータ。明示的に組み立てる(Pick は実行時に余分なフィールドを落とさない) */
export type WalletBalanceScreenData = { slug: string; label: string; phoneNumber: string | null };

/** 未知の slug は notFound。既定 Screen も下流 Screen も generateMetadata もこれを呼ぶ */
export const loadWalletBalanceScreen = createLoader({
  access: "authenticated",
  // cache のキー: props から取り出したプリミティブ(Next は page と generateMetadata に別の props を渡すため)
  key: async (props: ScreenProps<WalletBalanceScreenParams>): Promise<[string]> => [(await props.params).slug],
  load: async ({ getUser }, slug): Promise<WalletBalanceScreenData> => {
    const config = getCurrencyConfigBySlug(slug);
    if (!config) notFound();
    const record = await requireUserRecord(await getUser(), "/login");
    return { slug, label: config.label, phoneNumber: record.phoneNumber };
  },
});
```

- 作り方は**最寄りの guard.ts の `createLoader`** だけ（ページの dir から上へ最初の guard.ts。ルート地図が確かめる）。`access` は必須で `public` / `authenticated` / `{ roles, roleCategories }` / `none`（`custom` は無い）。範囲の方針とページの `access` を取得前に評価し、拒否なら `load` を呼ばない（未認証 → 範囲の `redirectTo`、権限不足 → `forbiddenRedirectTo`、行き先が無い・`none` → notFound）
- データの無い Screen にも access だけの loader を置く（`createLoader({ access })`、load は省く）。地図の鎖は loader を通って範囲に届く
- `key(props)` は params / searchParams から cache のキーのプリミティブを取り出す（データは取らない）。返り値の型は `Promise<[...]>` で明示する。キーの要らない loader は `key` を省く（呼び出しは `loadXScreen(props)`）
- 主体は `load({ getUser, allows }, ...key)` の `await getUser()`（DB 同期の利用者、呼んだ時に解きリクエスト内 1 回）。`access: "public"` では Cookie があり利用可能な status のときだけ非 null。利用できない status の利用者を案内するページ（`/restricted`・`/reactivate`）は `allowStatuses` にその status を書く。本人の列（email・電話番号等）が要るなら `requireUserRecord(await getUser(), redirectTo)`（`@/domains/core/user/services/server/userService`）
- `await allows(rule)` は別の access を同じ利用者で評価する（取得前の追加の判定。例: 管理画面の関連先ごとの list の access、設定のセクション単位のロール）
- `getUser()`・`allows()` は利用者が要る時だけ呼ぶ: 範囲の全段とページが `public` で setup 誘導の無い鎖は、呼ばなければセッションを読まない（[lib/pageGuard README](../pageGuard/README.md) の Internals）
- その鎖の load は既定で request 時（`connection()` の後、build で走らない）。load を省いた loader は殻に入る。load が DB・保管庫・request（`key`・`getUser`・`allows`）を読まないなら `shell: true` を書いて殻に入れる（`checkLoaderFile` と build:post の殻の検査が誤った宣言を名指す）。DB を読むページは殻に入れない（速さはキャッシュの標準で出す）
- セッション・ガード API（`getSessionUser`・`getTokenOnlySession` 等）は loader でも import しない（lint `page-authz/session-api-callsite`、全 Tier error）。ページ層でセッションを読むのは guard.ts の作り手だけ
- **DTO 型は loader が所有する**: 返り値型 `<Name>ScreenData`、入力型 `<Name>ScreenParams` / `<Name>ScreenSearchParams` は loader で定義して export し、Screen も部品も loader から `import type` する（`./loader` / `../_screen/loader`。client 部品から server-only モジュールを `import type` するのはコンパイル時に消えるので問題ない）。**loader は `_components/` や Screen から import しない**（型だけでも不可。契約の返り値型を契約外の部品が決める逆転になる）。`checkLoaderFile` が検査する
- 置き場は**そのルートの `_screen/loader.ts`**（ファイル名固定、1 ルート 1 loader）。Screen からは `./loader` で import する。どのドメインにも置かない（複数ドメインを組み合わせるページも、redirect だけのページも同じ）
- 入力は Next の page props（`params` / `searchParams` の Promise）。`searchParams` は未解釈のまま `key` で受けて検証する。optional catch-all は `ScreenProps<{ status?: string[] }>`
- `redirect` / `notFound` は loader の責務。結果型を返す方式は Screen が処理を忘れると fail-open になるため採らない。**Screen 側で loader を try/catch しない**
- 許容する副作用は画面遷移制御のみ。業務上の更新処理は入れない。データはドメインのサービス経由で取る（loader は DB を値 import しない: `@/lib/drizzle`・`drizzle-orm`・`entities/drizzle` の表。lint `page-authz` ）
- `import "server-only"` 必須（client component から import するとビルドで止まる）
- 所有権や存在の秘匿（他人のリクエストは 404）は主体を取った後の判定として `notFound()` で行う
- 新しいパスリテラルを増やさない。既存の定数・設定に寄せる
- 複数ルートで共通する判定はドメインの `utils/` に置き、各ルートの loader が呼ぶ。多数のルートが同じ取得を使う場合（管理画面、Internals の「生成される管理画面ルート（pnpm generate domain）」）は取得本体をドメインに置き、各ルートの loader.ts が組を渡す 1 行にする

### Screen の書き方（画面の作り手 createScreen）

画面は `createScreen({ load, render, metadata? })` 1 つで書く（D110・D147）。設定済み版は `@/wiring/screen` の `createScreen`（lib の汎用版 `createScreenMaker({ defaultFallback, wrap })` に既定の待つ間の表示 `src/app/_layout/ScreenWait` と離れたら外す包み `src/app/_layout/LeaveRemount` を結んだ物。画面は lib の汎用版を直に読まない）。

```tsx
// src/app/(user)/(protected)/wallet/[slug]/_screen/WalletBalanceScreen.tsx
import { createScreen } from "@/wiring/screen";
import { loadWalletBalanceScreen } from "./loader";

export const { Screen: WalletBalanceScreen, generateMetadata } = createScreen({
  load: loadWalletBalanceScreen,
  render: (data) => (
    <UserPage containerType="narrowStack">
      <Stack gap="lg">
        <UserPageTitle>{data.label}管理</UserPageTitle>
        <WalletBalance slug={data.slug} phoneVerifiedAt={data.phoneVerifiedAt} currentPhoneNumber={data.phoneNumber} />
      </Stack>
    </UserPage>
  ),
  metadata: (data) => ({ title: `${data.label}管理` }),
});
```

```tsx
// src/app/(user)/(protected)/wallet/[slug]/page.tsx(出荷時)
export { WalletBalanceScreen as default, generateMetadata } from "./_screen/WalletBalanceScreen";
```

- `load`: 同じルートの loader をそのまま、設定の最初の項目に渡す（包む関数・式は不可。検査は呼び出しの頭の字面だけを読み、render の JSX を読まない）。データの無い画面も access だけの loader を渡す。差し替え Screen（`_components/`）は `../_screen/loader` か自分の `./loader`（`_components/loader.ts`）
- `Screen(props)`: 一番外は離れたら外す包み（`wrap`、境界の外側。<Activity> で隠れた画面の中身を外し、戻った時に作り直す = 離れた画面の state・ref は持ち越さない、D137・D151。内側に置くと #185 の無限の描き直し）、その中の境界（Suspense）の内側の部品が `await load(props)` の後にだけ `render(data, props)` を返す。見出しを含む本文は範囲とページの確かめが解けてからだけ描かれ、作り手の外には何も描かない。`render` は async でもよい
- load を待つ間の表示は画面ごとに渡さない: 全部の画面が `ScreenWait`（fork は `ScreenWait.replace` で丸ごと替える、D147）
- `metadata` → `generateMetadata(props)`: 値なら load を通してから返す(公開の鎖 = 範囲の全段とページの access が public の loader(`publicChain`)では load を待たずに返し、殻と `<head>` に入る、D119)、関数 `(data, props)` なら load の結果で作る、省略なら load を呼ばずに `{}`（範囲の layout の `guardMetadata` が先に守る）。loader は鍵のプリミティブで React の cache に入るので、本文と題名の 2 つの呼びは 1 回の読みになる
- load の redirect / notFound はそのまま投げる（本文も題名も返さない）
- page.tsx は `export { XScreen as default, generateMetadata } from "./_screen/XScreen"` の 1 形（`generateMetadata` は必ず。静的な `metadata` は page.tsx にも Screen にも書かない = 題名は createScreen の `metadata`）。`viewport` / `generateViewport` の再 export と、Next が静的解析する設定(`preferredRegion` / `maxDuration`)は page.tsx に書ける(`dynamic` 等 5 つは書かない: 上の表)
- Next は default export に page props をそのまま渡すので、re-export で `params` / `searchParams` が Screen に届き、`render` の第 2 引数に来る
- **Screen は Server Component**。`"use client"` は付けない（テストが弾く）。hook や状態が必要な部分は client のセクションコンテナか `_screen/` の client 部品に下ろし、`render` はそれを描くだけにする
- グループごとに形が違う: `mypage` 配下は layout が `UserPage` + `Stack` + `PageTransition` を巻くので `render` は fragment を返す。`wallet` は `render` が `UserPage` を持つ
- Screen はサーバーのデータを自分で取らない（services/server・DB の値 import は lint `page-authz/layout-no-server-data` が止める）。表示用の利用者は client の `useAuthSession`（root の `AuthSessionProvider`）
- 差し替えは「同じルート内」が基本条件（範囲の guard.ts と root の Provider を前提にする）
- 検査: `pnpm test scripts/structure/routes/screens.test.mjs` とルート地図（Internals の「ルート地図（`src/app/route-map.jsonl`）」）が同じ解析で読む。作り手の試し: `pnpm test src/lib/screens/createScreen.test.tsx`

### セクションコンテナの条件（契約 D）

- Screen が import するのはコンテナ自体（`<Name>/index.tsx` または `<Name>.tsx`）。内側の `<Name>/<Part>` は部品なので Screen から読まない（`pnpm test scripts/structure/routes/screens.test.mjs` の `checkScreenImports` が検査）。判定 = `index.tsx` を持つディレクトリがコンテナで、import 先の途中にあれば違反。`index.tsx` を持たないディレクトリ（`Admin/` `Mobile/` `common/` などのグループ分け、`index.ts` だけの barrel）は名前空間として通す。上流の配置は平たい `components/<Name>` + 共有部品は `common/`（慣習）
  - fork が `components/Admin/<Name>` のようにグループ分けするのは自由
- 内部の部品 import は絶対パス（`@/domains/core/wallet/components/WalletBalance/BalanceCard`）。`index.tsx` から部品を barrel export する。下流が `index.tsx` を複製しても import を触らずに動く
- `index.tsx` が `"use client"` のとき、barrel 経由の部品は client 境界になる（Server Component から使いたい部品は部品ファイルを直接 import する）
- `"use client"` のファイルからは関数（コンポーネント・hook）だけを export する。定数やオブジェクトを Screen・loader（server）から import すると client reference になり undefined で届く（型検査も lint も通る。例: スラッグ表が undefined で常に `notFound()`）。server と共有する値は `"use client"` の無い中立ファイルに置く
- client service の直叩きは hook に昇格する
- 初回描画に見えるデータを loader が取るときは、任意の `initial<Name>` props で受け取り hook の `fallbackData` に流す（must-read 「契約（公開 API）と変更規則」）。props が無ければ hook が取る
- `"use client"` の位置はセクションコンテナ以下（または `_screen/` の client 部品）。`server-only` な loader を呼ぶのは Screen だけ

---

## Internals

### Cache Components とこのリポ

このリポは `cacheComponents: true`（`next.config.core.ts`）で動く。Next の公式の説明は 4 つの仕組みを持ち、このリポは 3 つを使い、1 つ（離れた画面の保ち）だけを使わない（議会 20261103-144009-cache-components-adoption の結論）。

- `use cache`（使う）: 関数・部品・ページの返り値を指令 1 つで覚える。このリポでは読みの持ち主の宣言から作る共有の読み（`createCrudService` の `cached`、`src/lib/crud` の README）と lib の中の `"use cache: remote"` だけが使う。参照: `node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md`
- 既定は都度読む（使う）: `use cache` の無い読みは要求のたびに走る。画面の読み（loader）は `createScreen` の境界（Suspense）の内側で待つ。参照: 同じ文書の Streaming uncached data
- 静的な殻（PPR、使う）: 境界の外は先に描いた殻として配られ、境界の中は要求の時に流れ込む。待つ間は `ScreenWait`（範囲の守りは `<Guard>`）。参照: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/cacheComponents.md`
- Activity による移動（離れた画面の保ちだけ使わない）: Next は離れた画面を外さず React の `<Activity>` で隠し、state と DOM を残す（最大 3 画面）。参照: `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`

描画の中で時刻と乱数を読まない（公開の画面の "use client" の部品）:

- 殻はビルドの時に先に描く。その途中で `Date.now()`・`new Date()`・`Math.random()`・`crypto.randomUUID()`・uuid を読むと、Next はそこで描画を打ち切る。React は打ち切った所の外側の要素を「もう出した」と記録するので、その開始タグが要求の時の HTML から抜け、画面で React #418（HTML）が出て全部描き直される（16.4.6 の本番のビルドで確かめた。`next dev` は殻を先に作らないので出ない）
- `useState`・`useMemo` の最初の値も描画の中。最初の値は決まった値にする（並びの id = 位置から `initial-0` など）。時刻や乱数は押した時か effect で読む
- サーバーの部品は `await io()` で要求の時まで待つ（`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/io.md`）
- ログインの内側と、DB を読む load の画面は殻に入らないので起きない
- lint の `react-hooks/purity` が止めるのは `Date.now()`・`Math.random()` を直に読む形だけ。`useState(() => …)`・`new Date()`・`crypto.randomUUID()`・uuid・別の関数越しは通る

使わない背景と理由:

- 実際の障害: 派生リポの本番で、ログアウトしてログインし直した後に前の利用者の状態が画面に残った。戻った画面には前の state・ref が残り、effect は走り直すので、訪れるたびの初期化（取得の印、開いたままの一覧、一度だけの合図）が崩れる（注文 20261126-141109-activity-state-carryover-root-fix）
- 部品ごとの判断に頼る脆さ: 「戻った時に戻す・残す」を部品ごとに書き分け、lint や戻しの印で守る形を一度入れたが、書き漏れは検査で止められず、新しい部品のたびに同じ判断が要る（その仕組みは緊急の直しの notice 20261129-103604-cc-leave-hotfix-2 で消した）
- Web の主なフレームワークの既定は離れたら作り直す: React Router / Remix・TanStack Router・Vue Router と Nuxt・SvelteKit・Angular・Astro・Solid は既定で作り直し、残すのは明示の口（KeepAlive・snapshot・RouteReuseStrategy など）だけ。既定で残すのは Ionic と各アプリの画面の積み（Flutter・iOS・Android・React Navigation）（議会の研究 cc-r12-route-retention-frameworks）
- 全 fork が乗る前提: Next は次の大きな版で cacheComponents を全部のアプリで有効にし設定の口を消す（上の cacheComponents の文書）。設定で保ちを切る道は無いので、上流の作り手の中で作り直す形にし、全 fork が同じ形に乗る
- 測りの事実: 作り直しの包みの後、動く画面で戻ると画面は作り直され、無限の一覧は取り直しの要求 0 で行と位置が戻った（注文 114・119・121 の確かめ: 60 行・scrollY 2000 → 別の画面 → 戻る/進む で要求 0・行 60・0.1 秒で 2000）

代わりの形:

- `createScreen` と `FrameParts` の項目の外側の包み `src/app/_layout/LeaveRemount` が、隠れる時に中身を外し、表に出る時に作り直す。Next の移動（router の cache・隠す仕組み）はそのまま
- 戻った時の続きはサーバー・URL・データのキャッシュ・sessionStorage に置く（上流は残す口を作らない）。スクロールの位置は `src/lib/scrollRestore`、無限の一覧の読み込み済みの行は `useInfiniteScrollQuery` が戻る・進むの時だけ使い回す
- `useRouter().bfcacheId` の鍵・画面の id の鍵は足さない（包みが作り直すので要らない）

### 仕組みによる保護（`pnpm test scripts/structure/routes/screens.test.mjs`）

検査対象は自動検出する。登録は不要。

| 検出 | 範囲 |
|---|---|
| page.tsx | **`src/app` 全体**のページ（`page.tsx` / `.ts` / `.jsx` / `.js` / `.mdx`。`routeTree.mjs` の `discoverRoutes`、ルート地図と同じ発見）。外れるのは `_` で始まるディレクトリ（`admin/_template` 等）と `src/app/api` だけで、`@slot`（parallel routes）は含む。そこから構造の検査の除外（upstream の `SCAN_EXCLUDES` は空、fork の `FORK_SCAN_EXCLUDES`）の配下を外す。除外したページもルート地図には載る。fork の独自エリア（`store/`・`terminal/`・`m/` 等）も登録なしで検査される |
| ルート内 loader | 検出した各ルートの `_screen/loader.ts` と `_components/loader.ts`（あるものだけ） |

- page.tsx を太らせない — 検査: `parseSwitchPage`: `./_screen/<X>` または `./_components/<X>`（`<X>` は印なしの既定か丸ごと置き換えの `<X>.replace` だけ。旧い fork の印は失敗
  - `_screen/<X>.replace` はファイルが下の「route の隣の点つきの名前」で失敗する）からの re-export 1 つ（default + `generateMetadata`（必ず）+ `viewport` / `generateViewport`）+ 任意の設定 export + それらに必要な import（`next` / `@/lib/*` / `@/config/*`）。静的な `metadata` の再 export・page.tsx の `metadata` と `generateMetadata`・JSX・セクションコンテナ・hook・`next/navigation`・ルート内 loader の import は不可（題名は Screen の createScreen の `metadata`）; 結果: スイッチ形でなければ**失敗**
- Screen の欠落・形 — 検査: `checkScreenFile`: 参照先（`<X>.tsx` → `<X>/index.tsx`）が存在し、`createScreen` を `@/wiring/screen` から import して `export const { Screen: <X>, generateMetadata } = createScreen({ … })` を 1 つ持つ。関数の Screen・静的な `metadata`・自前の `generateMetadata`・default export・`"use client"` を持たない（ルート地図も同じ関数で行の問題にする）; 結果: 失敗
- Screen が部品を直接読まない — 検査: `checkScreenImports`: `@/domains/**/components/` の import 先の途中に `index.tsx` を持つディレクトリ（= コンテナ）があれば違反（API の「セクションコンテナの条件（契約 D）」）。ファイルの有無は test 側の `isContainerDir` が見て、checker には述語で渡す; 結果: 失敗
- loader の規律 — 検査: `checkLoaderFile`: `import "server-only"`、`createLoader(`（か `cache(`）、`load<Xxx>` の export、`_components/` / Screen からの import 無し（型含む）。最寄りの guard.ts の createLoader かは地図（「ルート地図（`src/app/route-map.jsonl`）」）が見る。補助関数は `utils/` へ; 結果: 失敗
- Screen → loader — 検査: `checkScreenLoaderCall`: 同じルートの loader を import し、createScreen の設定の最初の項目 `load: <loader>,` がそれ（地図は loader の名前をこの字面から取る）; 結果: 失敗
- 管理のページは AdminPage を描く — 検査: `checkAdminPageScreen`: `src/app/admin` の下の全ページの Screen が `AdminPage`(`@/app/admin/_layout/AdminPage` か相対の `…/_layout/AdminPage`)を import して `<AdminPage …>` を描く。管理のヘッダーの行は AdminPage が描くので、描かないページにはヘッダーが出ない。字面で Screen のファイル自身を読む: 子の部品の中で AdminPage を描く形は読まずに止める(Screen が AdminPage を描き、子はその中に置く)
  - ヘッダーを出さないページも AdminPage で包み、隣の `frame.ts` の宣言でヘッダーを隠す。全 Tier・例外なし。ルート地図(`pnpm generate routes`)も同じ関数で行の問題にする; 結果: 失敗
- 枠の layout.tsx を太らせない — 検査: `parseSwitchLayout`（`parseSwitchPage` と同じ本体。参照先は `./_layout/<X>` か `./_layout/<X>.replace`）: `FRAME_LAYOUTS`（screens.test.mjs、upstream の枠を描く layout.tsx）と、`./_layout/` を指す re-export を持つ全ての layout.tsx。参照先は `checkLayoutTarget`（named export あり・default export なし。`"use client"` は可）。全 Tier で検査（fork も採用者所有のスイッチを持つ。fork がルートを消してファイルが無ければ対象外）; 結果: 失敗
- 除外の鮮度 — 検査: 上書きの `forkScanExcludes` の登録が `src/app/...` の形で、ディレクトリとして存在し、重複せず、他の除外の中にないこと; 結果: 失敗
- URL の重複 — 検査: 別の group に同じ URL のページが 2 つない（Next もビルドで失敗する構成）; 結果: 失敗
- upstream の置き場の印 — 検査: Tier1（`src/lib/CATALOG.md` の先頭節の持ち主 = 自分）でだけ: `findForkOwnedDirFiles` = `src/app` に `_components/` のファイルが無い、`findDotNamedFiles` = `_screen/`・`_layout/` に fork の置き換えの印（丸ごと置き換え `.replace`・一部の上書き `.override`、`classifyDottedName` の判定）が無い（点つきの名前を全部止めるのではない: 1 行スイッチの既定 `<名前>.default`、例 `admin/_layout/AdminHeader.default.tsx`・枠の描画用の設定 `config.ui.ts`・テストは印でないので数えない）
  - `_` の意味は場所で違う（`_screen/`・`_layout/` = 提供者の既定、`_components/` = fork 所有）ので、upstream が fork の置き場や印を使うと fork の物と衝突する。demo の部品も `_screen/` に置く; 結果: 失敗（fork では skip）
- route の隣の点つきの名前 — 検査: 全 Tier: `findMarkerNamedFiles` = `_screen/`・`_layout/` の点つきの名前は `<名前>.replace`（と `.test`、1 行スイッチの既定 `<名前>.default`。スイッチの形は `pnpm check extensions` の `switches.mjs`
  - 枠の `_layout/` の直下の描画用の設定 `config.ui.ts` = 地区の `UI_CONFIG_FILE` も許す）だけ（旧い fork の名前の印は失敗、移し方 = 共有の棚の印の移行の notice）、`findRouteReplaceProblems` = `_screen/` の下の `.replace` は向け先でも `.default` の隣でも全部失敗（in-screen。案内 = `<route>/_components/<X>Screen.tsx` に置いて page.tsx の 1 行スイッチを向ける
  - README.md「ルートの構造と所有権」「fork の物は `_components/`」）、`_layout/` の `<名前>.replace` は置き換える既定を持つ（そのルートの layout.tsx の 1 行スイッチの向け先か、隣の `<名前>.default`。隣に印なしの部品があるだけは不可 = fork の部品は `_components/` に印なしの名前で。文は `describeRouteReplaceProblem`、`pnpm check extensions` も同じ文を出す。`pnpm check extensions` の孤立の検査も回す）; 結果: 失敗

fork が作った区域（`src/app/store/**` 等）も、upstream の区域の中に足したページ（`src/app/debug/<x>`・`admin/(protected)/<x>`）も、登録なしで検査される。検査したくないディレクトリ（実験場・デモ）は上書きの `forkScanExcludes` に書く（未移行のページを残す例外リストは無い、「未移行ルートの扱い（例外リストは無い）」）。fork がローカルに screens テストの写しを持つ必要はない。

```ts
// src/config/lib/screens.config.ts(fork で編集)
import type { ScreensOverride } from "@/lib/screens";

export default { forkScanExcludes: ["src/app/lab"] } satisfies ScreensOverride;
```

テストは tsx ランナーで動く（`config.ts` の `.ts` を読むため）。pre-commit / CI ガードは置かない。
既知の限界: `stripComments` は正規表現リテラルを追跡しない。`//` や引用符・バッククォートを含む正規表現が page.tsx / Screen / loader にあると判定がずれることがある（検査対象のファイルでは稀。必要なら正規表現を `utils/` に逃がす）。

### 未移行ルートの扱い（例外リストは無い）

スイッチ形でない page.tsx は `pnpm test scripts/structure/routes/screens.test.mjs` が失敗にし、ルート地図（「ルート地図（`src/app/route-map.jsonl`）」）も鎖を辿れないページで生成失敗になる。未移行のページを理由付きで残す例外リストは無い（upstream の `UPSTREAM_LEGACY_ROUTES`・fork の `FORK_LEGACY_ROUTES` という表は読まれない）。新しいページは最初からスイッチ形で作る。fork が merge の後に `FORK_LEGACY_ROUTES` の行を持っていたら消す。

### 生成される管理画面ルート（pnpm generate domain）

`pnpm generate domain` が出す管理画面ルート（`src/app/admin/(protected)/<domains>/`、`new/`、`[id]/edit/`、`sort/`）も同じ構造で生成される。
テンプレートは `src/app/admin/_template/__domains__/`、生成器は `scripts/structure/domain/render/adminRoutes/`。

```
src/app/admin/(protected)/samples/
├── page.tsx                          write-once。初回だけ生成、以後 pnpm generate domain は上書きしない(fork 所有)
│                                     export { AdminSampleListScreen as default, generateMetadata } from "./_screen/AdminSampleListScreen";
├── _screen/AdminSampleListScreen.tsx 毎回再生成(手で編集しない)。metadata もここ(ラベル変更が再生成で反映される)
└── _components/                      fork 所有。生成器は触らない
```

| 所有 | 対象 | 生成器の扱い |
|---|---|---|
| fork（write-once） | `page.tsx` | 無ければ生成。既存なら保持。旧形式（本体を直接持つ `export default`、`_screen/` も `_components/` も参照しない）なら一度だけ 1 行スイッチへ移行してログを出す |
| 生成物（編集しない） | `_screen/<Name>Screen.tsx`・`_screen/loader.ts` | 毎回上書き |
| fork | `_components/` | 触らない |

- `_screen/loader.ts` は最寄りの guard.ts（`admin/(protected)/guard.ts`）の `createLoader` に `src/domains/core/admin/services/server/screenParts.ts` の共通部品の組（`adminListParts` / `adminEditParts` / `adminCreateParts` / `adminSortParts`）を渡す 1 行。access は serviceRegistry の entry から汎用 API と同じ解き方で操作ごとに解き、範囲の方針と合わせて取得前に評価する。取得本体と規則は `src/domains/core/admin/services/server/screenData/README.md`
- 生成された管理画面を変えたい fork: `_screen/` を `_components/` にコピーして page.tsx を向ける。以後の `pnpm generate domain` は `_screen/` を更新し続け、page.tsx と `_components/` は保持される。ドメイン固有のサーバー側判定が要るなら `_components/loader.ts` に書く（同じ guard.ts の `createLoader` で作る）
- 生成ルートも `pnpm test scripts/structure/routes/screens.test.mjs` が自動検出して検査する（`src/app` の page.tsx を走査して見つける。宣言は読まない）

### ルート地図（`src/app/route-map.jsonl`）

全ページの「守りの鎖」を 1 ページ 1 行の JSON（JSON Lines）にした生成物で、コミットする。主な読み手はエージェント（機械が読む構造化データ）。人が読む形は `pnpm check routes -- show`。発見は 「仕組みによる保護（`pnpm test scripts/structure/routes/screens.test.mjs`）」 と同じ `discoverRoutes`（`src/app` 全体、構造の検査の除外も含めて全ページ）。

| コマンド | 用途 |
|---|---|
| `pnpm generate routes` | 地図を書き出す。ページ・Screen・loader・guard.ts を変えたら実行してコミットする。鎖が読めないページがあれば行と理由を出して exit 1（地図は書かない）。feature-gate の config（.ts）を読むので tsx で動く |
| `pnpm check routes` | 地図が生成結果と一致するか検査する（ずれていれば exit 1） |
| `pnpm test 'src/lib/screens/routeMap*.test.mjs'` | 生成器の fixture テスト + 同じずれ検査 + 全行 verified + 見る側（`routeMapView`）のテスト |
| `pnpm check routes -- show [<URL 接頭辞>] [オプション]` | 地図を絞り込んで描く（下の「見る」）。引数なし・URL 接頭辞だけは段ごとの鎖（page → Screen → loader の access → guard.ts の段ごとの access と行き先） |

見る（`pnpm check routes -- show`、`--help` で一覧。人に説明させるときはスキル `/route-map` が依頼を引数に直して結果を読み解く）:

- 入力: 既定は src/app から作り直した値（コミット前の変更も映る。鎖が読めないと exit 1）。コミットされた地図とずれていれば stderr に `! 地図が古い` の 1 行。`--file=<path>` は地図ファイル（JSON Lines）をそのまま読む（fixture・別の版の地図）
- `--view=`: `details`（既定。段ごとの鎖）/ `tree`（URL の木。ページの行に access・最寄りの範囲・gated-off）/ `table`（Markdown の表。page.tsx のフォルダ = route group が見える列、guard は最寄り → root）/ `mermaid`（guard.ts の範囲を extend の親子で入れ子の subgraph、ページは最寄りの範囲の箱、止めたページは点線）/ `jsonl`（絞った行を地図と同じ形で。エージェント向け）
- 絞り込み（同じオプションは OR、別の種類は AND）: `<URL 接頭辞>`（セグメント単位）/ `--scope=<範囲>`（`admin/(protected)`・`src/app/admin/(protected)`・`/`。その範囲と配下の範囲、`--nearest` で最寄りの guard.ts だけ）/ `--access=`（loader の access: `public`・`authenticated`・`role:<r>`・`category:<c>`・`registry[:<domain>[.<op>]]`・`statuses` = allowStatuses あり）/ `--state=`（`verified`・`gated-off`・`live`）
- 表の access は `--access` と同じ言葉（`{"roleCategories":["admin"]}` → `category:admin`）。details の表示は今までどおり
- `( )` を含む値はシェルで `'…'` で囲む。引数の誤りは説明つきで exit 2

1 行（キーの順は固定、行は path 順。改行は入れない。ここでは読みやすく折り返す）:

```
{"path":"/admin/users/general","slot":null,"state":"verified","gatedOff":null,"chain":[
  {"kind":"page","file":"src/app/admin/(protected)/users/general/page.tsx"},
  {"kind":"screen","file":"…/_screen/AdminGeneralUserListScreen.tsx","name":"AdminGeneralUserListScreen"},
  {"kind":"loader","file":"…/_screen/loader.ts","access":{"roles":["admin"]}},
  {"kind":"guard","file":"src/app/admin/(protected)/users/guard.ts","policy":{"access":{"roles":["admin"]},"forbiddenRedirectTo":"/admin"}},
  {"kind":"guard","file":"src/app/admin/(protected)/guard.ts","policy":{"access":{"roleCategories":["admin"]},…,"setupRedirectTo":"/admin/setup"}},
  {"kind":"guard","file":"src/app/guard.ts","policy":{"access":"public"}}]}
```

- `path`: route group `(x)` と `@slot` を落とした URL。動的セグメント（`[slug]`）と intercepting の印（`(.)x`）はそのまま。`slot`: `@slot` の中のページは `"@x"`（親ページと別の行）、それ以外は null
- `state`: `verified` だけ（鎖を字面で辿れた）。`gatedOff`: feature-gate の無効な規則に当たるなら最初のパターン（proxy で 404）、無ければ null。止めたページも鎖は verified 必須（フラグを戻せば即公開されるため）。フラグを変えたら作り直す
- `chain`: 段の並び = page.tsx → 採用 Screen（1 行スイッチの先）→ 同じルートの loader → 最寄りの guard.ts → extend の親 → root（`defineRootGuard`）。親子は AND
  - loader の `access` = `createLoader({ access })` の字面。管理画面の共通部品の組（`adminListParts("sample")` 等）は `{"registry":"sample.search"}`（serviceRegistry の entry から操作ごとに解く）。自前の load を書く loader も `access: <組>.access` なら同じ値に読む（同じファイルで 1 回だけ `const x = adminListParts("sample")` と束ねた `x.access`、またはインラインの `adminListParts("sample").access`
    - 組の関数は `@/domains/core/admin/services/server/screenParts` から import、domain は文字列の字面）。access を手書きの字面にすると domain の access が変わっても追随しないので、組を使う loader はこちらにする。`allowStatuses` は書いたときだけ（字面で読めない値は `{"expr":"USER_STATUSES"}`）
  - guard の `policy` = `defineRootGuard({…})` / 親の `extend({…})` の字面（`access`・`allowStatuses`・`redirectTo`・`forbiddenRedirectTo`・`returnBack`・`statusRedirects`・`setupRedirectTo` の順）
- 生成失敗（`pnpm generate routes` が非 0、行と理由）: page.tsx から Screen を解決できない / Screen が `@/wiring/screen` の createScreen の呼び出しでない・その `load:` が同じルートの loader でない・静的な `metadata` を出す（`pnpm test scripts/structure/routes/screens.test.mjs` も同じ解析で検査）/ loader が最寄りの guard.ts の `createLoader` を使わない / 鎖のどれかの段の `forbiddenRedirectTo` が同じ鎖の `redirectTo`(ログイン)と同じ値(D116) / access・方針・extend の親が字面で読めない / guard.ts の範囲の layout（とスイッチ先）が `authGuard` 等の旧ガードを直接呼ぶ / public でない guard.ts の隣の layout が `<Guard>` を描かない・頭で `await guard()` する
- 解析は `checks.mjs`（`checkScreenLoaderCall`・`parseLoaderGuard`・`parseGuardFile`・`layoutRendersGuard`・`layoutAwaitsGuard`・`layoutGuardsMetadata`・`parseLiteral`）で、地図と `pnpm test scripts/structure/routes/screens.test.mjs` が共有する
- 既知の限界: 字面だけを読む。import の別名（`createLoader as x`）・変数に入れた方針・スプレッドは読めない（生成失敗になる）。組の access も上の 2 形だけ: 分割代入・別ファイルから import した組・let / var・名前の再宣言や再代入・`.access` の先まで辿る式は生成失敗（`pnpm test src/lib/screens/checks.test.mjs`）。Screen の `return` の後（JSX の中）の await は数えない
- 地図は生成物: merge で衝突した時の解き方は `pnpm generate routes` での作り直し

## Verification

- `pnpm test scripts/structure/routes/screens.test.mjs`(page.tsx と loader を自動検出して検査)
- `pnpm test scripts/structure/routes/routeMap.test.mjs`(地図の生成器・ずれ・全行 verified)・`pnpm test src/lib/screens`(見る側 routeMapView・checks の解析)
- repo 全体を見るテスト(src/app・featureGate・folderCatalog を読む)は道具の側 `scripts/structure/routes/` に置く(閉じた lib の中のテストは宣言した物だけを読む)
