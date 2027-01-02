# scripts/operations/vercel — Vercel の操作の口(pnpm ops vercel)

## Overview

- Vercel の操作はこの口を通す(D412)。中身は vercel CLI を呼ぶだけで、見る動作と development・preview の env を書く・取る動作は自由、本番の env を書く・取る動作は守りの確認(端末は production と打つ・非対話は repo.json の `agent.env_production` の方針と人の 1 回分の許可 `/allow evp`)を通った時だけ(D462)
- 本番の鍵と `.env.production` を揃える: env-add の本番は同じ値を `.env.production` にも書き、本番のデプロイ(`pnpm live`)は出す前に `.env.production` にあって Vercel の本番に無い名を足す(下の「本番の鍵の揃え」)
- 本番の環境変数の名前を読む部品 `readVercelProductionNames`(名前だけ)を `pnpm ops setup status`・`pnpm ops setup env`(`scripts/operations/setup`)とデプロイの前の揃えが使う
- 本番へ出す操作(`vercel --prod`・promote など)は入れない。本番へ出すのは `agent.deploy` の入口(既定 `pnpm live`、`scripts/operations/deploy`)

## Usage

```bash
pnpm ops vercel status                                   # リンクしたプロジェクトと最近のデプロイ(見るだけ)
pnpm ops vercel env-ls [production|preview|development]  # env の名前と環境(見るだけ。値は出ない)
pnpm ops vercel env-add <名前>... <環境> [--value-file=<道>]  # env を足す(値は標準入力か --value-file。名前 2 つ以上は NAME=値 の行)
pnpm ops vercel env-rm <名前> <環境>                      # env を消す
pnpm ops vercel env-pull <環境> <書く先>                  # env をファイルに取る(例 production .env.production.local)
```

- 前提: vercel CLI(`npm i -g vercel`)・ログイン(`vercel login`)・このチェックアウトのリンク(`.vercel/project.json` = `vercel link`、またはリポジトリ単位の `.vercel/repo.json` = `vercel link --repo`。どちらか 1 つ。`pnpm live` は上げる木にある方を写す)。どれか無ければ vercel を呼ばず 1 行(人が整える)

### 方針と許可(書く 3 動作 env-add・env-rm・env-pull の向き先が本番の時だけ)

- development・preview は方針も許可も見ずに呼ぶ(D462)。守り `guardDeploy` も本番でなければ確認なしで通る

- 確かめるのは書く 3 動作の共通の守り `guardDeploy`(種類 `env_production`、`scripts/runner/guard/README.md`「本番の確認」)の 1 か所だけ。何も出さないのでセーフポイントは見ない
  - 端末の人: `production` と打てば通る
  - 非対話: 方針 `agent.env_production`(`off` / `manual`、既定 `manual`。`scripts/workflow/devcheck/README.md`「方針」)が `manual` で、人の `/allow evp` の 1 回分の許可がある時だけ 1 回通し、その場で許可を消す。`off`・許可なしは止める(exit 1、D420)。許可は人がそのタブで出す言葉だけ(別のセッションの連絡は許可にならない)。次の人の入力でも消える
  - 入口の既定 `agent.entries.env_production` は `-` のまま(この口が守りを通る)
- 前提(CLI・ログイン・リンク)は守りの前に確かめる: 揃わない時(exit 3)は許可を使わない
- `--confirm=` は引数に書けない(使い方の誤り)

### 本番の鍵の揃え(D462)

- env-add の本番: vercel に足せた名前ごとに、同じ値を checkout の根の `.env.production` に書く(同じ名の行は置き換え、無ければ末尾。空白・`#`・引用符を含む値は引用符で囲む。書き手は `scripts/operations/setup/lib.envFile.mjs`、Vercel につないでいない checkout の本番の値は `pnpm ops setup env-production`)。env-rm・env-pull は `.env.production` に触らない
- 本番のデプロイの前(`syncProductionEnv`、`scripts/operations/deploy` の `syncEnv` が守りの後で呼ぶ): `.env.production` の空でない鍵のうち `vercel env ls production` に無い名(`VERCEL_` で始まる名を除く)をその値で足し、足した名を 1 行ずつ出す
  - `APP_BASE_URL` が手元の URL(localhost など)か見本の値(`https://example.com`)なら送らず、理由を 1 行出す(デプロイの側の `notSentToVercel`。本番はほかに値が無ければ事業の素性の url に落ちる)
  - 公開 URL がどこにも決まっていない(`.env.production` が空・手元の URL・見本、事業の素性の url も見本、Vercel に `APP_BASE_URL` の名前なし)本番のデプロイは、守りの前に止める(`checkPublicUrl`、許可は使わない)。Vercel の名前を読めない時は止めず 1 行出す
  - 名前の読みは `readVercelProductionNames` と共通。足すだけ(上書き・消しはしない)。デプロイの許可(dep)の中なので evp は見ない。足すのに失敗した・名前が読めない → デプロイせず止める
  - プレビューのデプロイでは何もしない

### 値の扱い

- env-add の値は標準入力か `--value-file=<道>` で受け、vercel にも標準入力で渡す。引数・画面・記録に値を出さない。末尾の改行 1 つは外す
- 名前は 1 つ以上(重ならない、最後の引数が環境): 1 つ = 中身がそのまま値 / 2 つ以上 = 中身が env の形(`NAME=値` の行)で名前と同じ組だけ(欠け・空・余分は vercel を呼ばずに断る)。受け取りは `pnpm ops setup env-production` と 1 つ(`scripts/operations/setup/lib.envFile.mjs` の `readValuesInput`)
- 1 回の実行 = 守り 1 回 = 本番の許可 1 回分: 1 つのサービスの鍵は 1 回で全部送る。vercel env add は名前ごとに呼び、途中で失敗したら止めて足せた名前を出す(exit 5、残りは足さない)
- env-pull は vercel がファイルに書く(画面に値は出ない)。書く先は git に入れない名前にする(`.env.<段階>.local` など)

### 終了コード

- 0 = した / 1 = 使い方の誤り・守りが止めた(本番の方針 off・方針が読めない・許可なし・確認なし)/ 3 = 前提なし(CLI・ログイン・リンク、許可は使わない)/ 5 = vercel が失敗(本番は許可を使った後)

### 本番の名前を読む(`readVercelProductionNames`)

- `vercel env ls production` を 1 回(時間切れ 30 秒)呼び、表から名前だけを読む(`vercelEnvNames`)。値は読まない・出さない。方針・許可は見ない(見るだけ)
- 戻り: `{ names }` | `{ unread: 理由 1 行 }`(リンクのファイルが無い = vercel を呼ばない / vercel CLI が無い / 失敗か時間切れ = 未ログインかネット無し)

## Internals

- `lib.vercel.mjs`: 動作の表(`ACTIONS`)・引数 → vercel の引数(`planOf`)・前半(`prepareVercel`: 使い方・値・前提(vercel の見るだけの命令))・後半(`executeVercel`: vercel → env-add の本番は `.env.production` へ)。本番の方針と許可はその間の `guardDeploy`・本番の名前の読み(`readVercelProductionNames`)・本番の鍵の揃え(`syncProductionEnv`・`vercelEnvNames`。値の受け取りと `.env.production` の書き手は `scripts/operations/setup/lib.envFile.mjs`)
- 見る動作は `.mjs`(`main`)、書く動作は `.ts`(前半 → `guardDeploy` → 後半)

## Verification

- `scripts/runner/guard/guard.test.ts` の入口の一覧: 書く 3 動作が `guardDeploy` を呼ぶ
- `lib.vercel.test.mjs`: 前半は本番でも方針と許可を読まず、前提が無ければ 3・env-add の本番の `.env.production`・名前 2 つ以上(受け取りの組・名前ごとの env add・途中の失敗)・揃えが無い名だけを足す・本番の名前の読みの 3 つの形(名前 / CLI なし・失敗・時間切れ / リンクなし)(偽の vercel。書き手そのものは `scripts/operations/setup/envFile.test.mjs`)
- `scripts/runner/entries/readme.test.mjs`: `scripts/README.md` の `pnpm ops vercel` の動作が実在する
