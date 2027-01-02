# scripts/operations/setup

## Overview

- 外部サービスの準備の道具。`pnpm ops setup env` = env ファイルを作り手元で作れる秘密を埋める、`pnpm ops setup status` = 区分ごとの箱の表と未設定の内訳で何が足りないかを見る(読むだけ)、`pnpm ops setup env-production` = 本番の env のファイルに値を書く(名前 1 つ以上、危険な種類 `env_production` の入口)
- セットアップ定義 = `src/lib/setup` の増設点 `setupServices` の項目(サービス 1 つに 1 つ、`<持ち主>/plugs/setupServices/<名前>.ts`)。手順のページは `docs/setup/services/<名前>.md`([docs/setup/README.md](../../../docs/setup/README.md))
- どれも値を画面に出さない(名前と状態だけ)
- Vercel にリンクした checkout(`.vercel/project.json` か `.vercel/repo.json`)では、`status` と `env` の本番の段が Vercel の本番の環境変数の名前を読む(`vercel env ls production` 1 回、名前だけ・値は読まない。`scripts/operations/vercel/lib.vercel.mjs` の `readVercelProductionNames`)。`--offline` = 読まない

## Usage

```bash
pnpm ops setup env [ファイル名] [--offline]     # 引数なし = .env.development と .env.production。在れば上書きせず、足りない秘密の鍵だけ足す(本番は Vercel にある名前を作らない)
pnpm ops setup status [--json] [--offline]      # 区分ごとの箱の表(設定済み / 設定済み（Vercel）/ 手元のみ（デプロイ時に反映）/ 未設定 / 未使用 / 対象外)+ ホスティングの行、表の下に未設定の内訳
pnpm ops setup env-production <名前>... [--value-file=<道>]   # .env.production に書く。値は標準入力か --value-file(名前 2 つ以上は NAME=値 の行。引数に書かない)
```

- 立ち上げ・上流の取り込みの後: `env` を打ってから `status` で残りを見る。未設定の内訳の行の末尾のページの手順で埋め、もう一度 `status`
- 未設定の内訳の並びは after の順(先に済ませるセットアップ定義が上)
- 本番の値: Vercel につないだ checkout は `pnpm ops vercel env-add <名前>... production`(Vercel と `.env.production` の両方へ)、つないでいない checkout は `env-production`(ファイルだけ)。1 つのサービスの鍵は 1 回の実行で全部(許可 `/allow evp` は 1 回の実行に 1 回分)。開発の値は `pnpm workflow devcheck run env-add <名前>`

## API

### env

- `.env.example` を写し、段階の印 `APP_ENV` をファイル名から書く(`.env.production*` → production、`.env.staging*` → staging、ほか → development)
- 手元で作る秘密(`lib.env.ts` の `GENERATED_SECRETS`、ファイルごとに別の乱数 32 バイト): `AUTH_JWT_SECRET`(base64)・`ENCRYPTION_KEY`(hex 64 文字)・`MESSAGING_UNSUBSCRIBE_SECRET`(base64url)・`CRON_SECRET`(base64url)
- `APP_BASE_URL` は development のファイルだけ空なら `http://localhost:3000` を入れる。ほかの段のファイルには `.env.example` の手元の URL(localhost)を写さず空にする(公開の URL なら残す。本番の URL は人が決める)
- 既にあるファイル: 上書きしない。秘密の鍵のうち無いか空の物だけ足す(値の入った鍵・ほかの行は触らない)
- 本番の段のファイル(`.env.production*`)で Vercel にリンクした checkout(`--offline` でない時):
  - Vercel の本番にある名前の秘密は作らない(空の行のまま、`<名前> Vercel の本番にあるので作らない` を出す)。本番に効くのは Vercel の値で、デプロイの揃えは空の鍵を Vercel に足さない
  - 名前を読めない(CLI なし・未ログイン・ネット無し)→ 本番の秘密を 1 つも作らず、理由の 1 行と `--offline` の案内を出す(Vercel にある値と食い違う秘密を作らない)
  - `--offline` = Vercel を読まずに今まで通り作る。開発のファイル・リンクの無い checkout は今まで通り

### status

- 引数: `--json`(下の形で出す)・`--offline`(Vercel の名前を読まない)
- 読む物: セットアップ定義(生成器と同じ探し方 `planExtensions` とセットアップ定義の読み手 `readSetupService`、`scripts/structure/extensions/`)・区分の語彙(`@/lib/setup/node.mjs` の `SETUP_CATEGORIES`)・選ぶ点の口(`select.port`)・`backend-selection.json`・機能の開閉と名前(`@/featureGate/node` の規則の `enabled()`・`label`)・外部の提供元の開いた用途(auth の設定 `connections`・用途の項目(auth の点 `connectionUses`、字面で名前・ドメイン・`label`)・門番の `domainOpen` → auth の `openConnectionUses`)・入っている送信チャンネル(messaging の一覧の `enabled`・`provider`・`label`。読めなければ警告して、どれも入っていないとして数える)・`.env.development` と `.env.production`(無いファイル = どの名前も入っていない)・Vercel のリンクのファイル(`.vercel/project.json` か `.vercel/repo.json`、`scripts/operations/vercel/lib.vercel.mjs` の `vercelLinkFiles`)・リンクがあり `--offline` でない時は Vercel の本番の環境変数の名前(`readVercelProductionNames`、名前だけ)
- セットアップ定義が出るか(どれか 1 つで出る):
  - `need.always`
  - `need.backend` の `"<口>.<実装>"` が `backend-selection.json` の選んだ実装
  - `need.feature` の機能が開いている
  - `need.connection` の提供元に開いた用途がある(設定 `connections` で enabled ∧ 用途の項目のドメインが開。提供元の鍵の有無は数えない)
  - `need.messagingChannel` の送信チャンネルが入っている(`"<鍵>.<業者>"` と書いた物は業者も同じ時だけ)
- 選択表に鍵の無い口: 一覧の前に口ごとに 1 行(`pnpm workflow backend-selection fill` で今の env から書く)。その口を `need.backend` に持つセットアップ定義は、使わないと数えず「選択表に無い」
- ファイルごとの状態(入っている = 値が空でない):
  - 出るセットアップ定義: env が全部入っている = 済、欠け = 足りない(欠けた名前)
  - 出ないセットアップ定義: 使わない
  - 外部ログインの用途だけで出る定義(`need.connection`。google・line・x)で、どの env ファイルにも読めた Vercel の本番にも鍵が 1 つも無い: 未使用(`idle`、D54)。列ごとでなく定義ごとに決めるので、どこかに 1 つでも鍵があれば足りない方は 足りない のまま
  - need が空のセットアップ定義(任意): どれも無い = 使わない、全部 = 済、一部 = 足りない
  - env の項目の印(lib setup の `SetupEnvEntry`): `optionalIn` の段のファイルでは無くても足りないとせず、`fallback` の注意を 1 行出す / `publicUrlIn` の段のファイルで手元の URL(localhost・127.0.0.1・0.0.0.0・[::1]・*.localhost。見分けは `lib.localUrl.mjs` の 1 か所)を指す値は足りない(`(手元の URL)`)
  - 見本の値(`APP_BASE_URL` だけ): 値が見本の `https://example.com` のまま、または `optionalIn` の段で値が無く落ち先(設定の baseUrl)が見本のままなら足りない(`(見本の値のまま)`)。見分けは `@/lib/url` の `isPlaceholderBaseUrl`・`isFallbackBaseUrlPlaceholder`(`getAppBaseUrl` が投げるのと同じ判定)
  - 設定で直す物(env でない。今はメールの差出人だけ): `mail.defaultFrom` が見本(`example.com` のアドレス。見分けは `@/lib/mail/node` の `isDefaultFromPlaceholder`)のままなら、メール配信の使っている定義は鍵が揃っていても開発・本番とも足りない(Vercel に鍵があっても同じ)。1 行を `settings` に持ち、足りない名前 `missing` には入れない
  - 段 = ファイル名の `.env.` の後(`.env.development` = development、`.env.production` = production)
  - Vercel の本番の名前(本番の段だけ、読めた時だけ): 手元に無い名前・手元の URL を指す名前・見本の値のままの名前でも Vercel にあれば満たす(`vercel` に記録)。デプロイの揃えは Vercel にある名前を上書きしないので、本番に効くのは Vercel の値
  - 名前を読めた本番の段で手元に値があり Vercel に無い名前: 満たすが `localOnly` に記録(手元の URL で足りない名前・`VERCEL_` で始まる名前は除く)。次の本番デプロイ(`pnpm live`)の揃えが Vercel に足す
- Vercel の名前を読めない時(CLI なし・未ログイン・ネット無し、時間切れ 30 秒): 表の前に `Vercel の本番の名前を読めない(<理由>)。手元の .env.production だけで判定` の 1 行
- Vercel の名前を読んでいない時(リンクなし・`--offline`・読めない)に本番のファイルに足りない名前が 1 つでもあれば末尾に 1 行: 本番の値を Vercel にだけ置くなら `pnpm ops vercel env-ls production` で確かめる
- 出力 1 = 箱の表(列: 区分 / 採用サービス / 利用機能 / 開発環境(`.env.development`)/ 本番環境(`.env.production`))
  - 行 = 区分の語彙の順。`rows: "one"` = 区分で 1 行(採用サービス = 使われている定義の `label` を「・」で。`summary: "generated"` の区分は「自動生成(N 件)」、使われている定義が無ければ `-`)、`rows: "each"` = 定義ごとに 1 行
  - 使われている = 出る(always / 選んだ実装 / 開いた機能 / 開いた用途 / 入っている送信チャンネル)・口が選択表に無い・任意で値が 1 つでもある
  - 状態の言葉: 設定済み(定義が全部 済)/ 手元のみ（デプロイ時に反映）(済で、手元にだけあり Vercel に無い名前がある)/ 設定済み（Vercel）(済で、Vercel で満たした名前がある)/ 未設定(どれかが足りない、か口が選択表に無い)/ 未使用(用途は開いているが鍵がどこにも無い外部ログイン)/ 対象外(使わない・任意で値が無い)
  - 利用機能: always か選んだ実装で出る = 全機能、`need.feature` = 規則の `label`(閉じた機能は「(無効)」)と `need.connection` の開いた用途の `label`(例 ログイン・通知)と `need.messagingChannel` の送信チャンネルの `label`(例 SMS)、need が空 = 任意、ほか = `-`。1 行に複数の定義なら全機能が勝ち、機能の名前は重ねない。状態は 未設定 > 手元のみ（デプロイ時に反映）> 設定済み（Vercel）> 設定済み > 未使用 > 対象外
  - 最後の行 = ホスティング: Vercel・全機能・開発環境 `-`・本番環境 連携済み(リンクのファイルがある)/ 未連携(ネットは読まない)
- 出力 2 = 表の下: 自動生成の区分の中身(`<区分>の自動生成(N 件): <label>・…`)と「未設定の内訳・注意」(未設定・注意・手元にだけある名前のある定義ごとに `- <区分> <label>(<名前>: <題>)  (after: … / 人: …)  <手順のページ>`、その下にファイルごとの `未設定 <名前>`・`未設定(選択表に口が無い)`・`注意: <fallback>`・`手元のみ <名前, …>(次の本番デプロイ pnpm live で Vercel に足される)`、最後に定義ごとに 1 回 `設定: 未設定 <何が> → <直す所>`)。未使用の定義はここに入れず、その下の「使うなら設定できる」に `- <label>(<用途>)  <手順のページ>` で出す(Vercel につないでいて名前を読んでいない時は「Vercel の本番は見ていない」を添える)
- `--json`: `{ missingPorts: [口], services: [{ name, title, label, category, features, guide, after, humanOnly, need: "always" | "matched" | "unmatched" | "unselected" | "optional", files: { "<ファイル>": { state: "done" | "missing" | "unused" | "unselected" | "idle", missing: [名前], localUrl?: [名前], fallback?: [注意], vercel?: [Vercel で満たした名前], localOnly?: [手元にだけあり Vercel に無い名前], settings?: [設定で直す物の 1 行] } } }], table: [{ category, categoryLabel, service, services: [名前], features, cells: { "<ファイル>": 状態の言葉 } }], hosting: { service, linked, vercel?: "read" | "offline" | "unread", why?: 理由 } }`(`hosting.vercel` はリンクがある時だけ)
- 終了コード: いつも 0(読むだけ。Vercel を読めなくても 0)。読めないセットアップ定義は標準エラーに警告を出して飛ばす(`pnpm check extensions` が同じ物を止める)

### env-production

- 危険な種類 `env_production` の上流の入口(`agent.entries.env_production` の既定。`pnpm workflow devcheck danger evp` が許可の後にこの行を出し、`<名前>...` はエージェントが埋める)
- 順: 前半(使い方・`.env.production` があるか・値)→ 守り `guardDeploy`(種類 `env_production`)→ 書く。断る時は守りの前に止まるので許可を使わない
  - 守り: 端末の人は `production` と打つ / 非対話は `agent.env_production` が `manual` で人の `/allow evp` の 1 回分の許可がある時だけ通し、許可を消す(`off`・許可なしは止める)
  - 値を守りより先に読む: 端末の人の確認を守りが聞くので、値の標準入力と取り合わない(`pnpm ops vercel env-add` と同じ順)
- 値の受け取り(`lib.envFile.mjs` の `readValuesInput`、`pnpm ops vercel env-add` と 1 つ): 標準入力か `--value-file=<道>`。名前 1 つ = 中身がそのまま値(末尾の改行 1 つは外す)/ 2 つ以上 = 中身が env の形(`NAME=値` の行、読み手 `parseEnvFile`)で、名前と同じ組だけ(欠け・空・余分は断り、何も書かない)。名前は重ならない
- 1 回の実行 = 守り 1 回 = 許可 1 回分(1 つのサービスの鍵を全部 1 回で書く)
- 書き方: 同じ名の行(`export` 付きも)を置き換え、無ければ末尾。空白・`#`・引用符を含む値は引用符で囲む。名前は英大文字・数字・`_`(先頭は英大文字)、値は 1 行で空でない
- 値は出さない(報告は名前ごとに「置き換えた / 足した」の 1 行だけ)。`.env.production` が無ければ `pnpm ops setup env .env.production` を案内して止める
- 終了コード: 0 = 書いた / 1 = 使い方の誤り・ファイルや値が無い・守りが止めた

## Internals

- `lib.status.ts` = 判定と出力の純関数(罫線は `scripts/workflow/init/lib.grid.ts` の `renderGrid`)。値は受け取らず、ファイルごとに「名前に値が入っているか」「手元の URL を指すか」の判定の関数だけを受ける(値から判定するのは `status.ts` の中だけ)
- 特定の env の名前を道具が特別扱いする所は無い: 段ごとの扱いはセットアップ定義の env の項目の印で書く
- env ファイルの読み方は `scripts/workflow/backend-selection/lib.mjs` の `parseEnvFile`(`#` の行・`export`・引用符を読む)
- env ファイルの書き手は 1 つ: `lib.envFile.mjs`(値の受け取り `readValueInput`・`readValuesInput`・`writeEnvValue`・`envValueText`)。`pnpm ops vercel env-add` の本番の `.env.production` もここで書く

## Verification

- `pnpm test scripts/operations/setup`(`env.test.ts` = 段階の印・上書きしない・足りない秘密だけ足す・ファイルごとに別の値・skip の鍵(Vercel にある名前)は作らない、`status.test.ts` = 出る・出ない・任意・一部の欠け・after の順・値を出さない・選択表に無い口・印 optionalIn / publicUrlIn・Vercel の行・need.connection(開いた用途で出る・利用機能は用途の名前・どれも閉なら対象外)・Vercel の本番の名前(手元に無い・手元の URL を満たして 設定済み（Vercel）・手元にだけある名前は 手元のみ（デプロイ時に反映）で VERCEL_ は数えず読んでいない時は分けない・読めない時の 1 行・読んだ時は確かめ方の行なし)・箱の表(区分の順・one / each・自動生成・利用機能・状態の言葉・ホスティング)・未設定の内訳、`envFile.test.mjs` = 書き手が読み手と同じ値に戻る・置き換え / 末尾・名前 2 つ以上の受け取り・断る形で何も書かない・値を出さない・守りは前半の後で書く前)

## Related

- `src/lib/setup/README.md` — セットアップ定義の型と増設点
- `docs/setup/README.md` — セットアップ定義ごとの手順のページの一覧
- `scripts/workflow/backend-selection/README.md` — 選ぶ実装の表(`status` の `need.backend` が照らす先)
