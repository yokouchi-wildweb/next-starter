# Neon(PostgreSQL のデータベース)

セットアップ定義 `neon`(`src/lib/drizzle/plugs/setupServices/neon.ts`、常に出る)の手順。アプリの業務データを置く PostgreSQL を Neon に用意し、接続文字列を env に写す。

## 仕組み

- アプリは `DATABASE_URL` の接続文字列で PostgreSQL に繋ぐ(drizzle、`src/lib/drizzle`)。未設定でも `pnpm dev` は起動するが、DB を読む所は 500 になる
- Neon の箱: **プロジェクト**(1 つのアプリ)→ **ブランチ**(DB の写し。新しいプロジェクトの既定のブランチの名前は `production`)→ **データベース** と **ロール**(接続するユーザー)。接続文字列はブランチ × データベース × ロールで 1 本
- 開発と本番は別の DB にする(別のブランチか別のプロジェクト)。`.env.development` と `.env.production` に別の `DATABASE_URL` を書く(`pnpm ops setup env` の案内、env の規則)
- 表はコードの宣言から作る: 接続した後に `pnpm db:push`(`src/registry/schemaRegistry.ts` が唯一の入口)
- 無料枠: Neon Free は恒久・カード不要で始められる。ただしプロジェクトは組織(Organization)に属し、料金は組織のプランで決まる: 有料のプラン(Launch など)の組織に作ると、新しいプロジェクトも使った分だけ課金される
- scale to zero(使われない時に計算を止める)は既定で ON(5 分)

## 持ち帰る値

- `DATABASE_URL` — 管理画面で人が写す(how: console)・秘密(secret: true)。形 `postgresql://<ロール>:<パスワード>@<ホスト>/<データベース>?sslmode=require`

## 手順

1. [Neon の管理画面](https://console.neon.tech) にログインする(人にしかできない)
2. 作る組織を選び、そのプランを確かめる(有料の組織なら課金が起きる = 人の判断)。プロジェクトを作る(既にあればそれを開く)。リージョンは利用者に近い所
3. 開発用と本番用の DB を分ける: 既定のブランチ `production` を本番に、開発用のブランチ(例 `dev`)を足す(または別プロジェクト)
   - 新しいブランチの Auto-delete は既定で「After 1 day」: **Never を選ぶ**(そのままだと開発の DB が 1 日で消える)
4. ダッシュボードで対象のブランチを選び、**Connect**(Connect to branch)を押す。表示された接続文字列(`postgresql://…`、既定は pooled)を写す
   - パスワードは伏せてある: 「Show password」で表示してから写す(その場で env へ入れ、チャットに出さない)
5. `.env.development` の `DATABASE_URL` に開発用、`.env.production` に本番用を貼る(本番はホスティング側の環境変数にも置く)
6. 表を作る: `pnpm db:push`(開発の DB へ。本番は `--env production` の確認つき)

CLI でもできる(画面の代わり。ログインは一度だけ人が要る): `npx neon connection-string <ブランチ>`(`neonctl`。旗の細部は 要確認、ログイン = `NEON_API_KEY` かブラウザ)。

## 人にしかできない場面

- Neon へのログイン(アカウント作成を含む)。CLI もはじめの 1 回はブラウザでのログインか API キーが要る
- payment: 有料のプランの組織に作るか(課金が起きる)の判断、プランの変更とカードの登録。Free の組織なら支払いの場面は無い

## 確かめ方

- `pnpm ops db inspect tables` が表の一覧を出す(接続できなければ失敗する)
- `pnpm db:push` の後に `pnpm db:push:check` が 0 文を報告する(宣言と DB が揃っている)

## 落とし穴

- 開発と本番に同じ `DATABASE_URL` を書かない(開発の `db:push` が本番の表を変える)
- 接続文字列はパスワードを含む秘密。チャットに直接貼らず、安全な経路(パスワード管理ツールなど)で渡す
- 機能の門が閉じた domain の表は `db:push` で DROP の提案になる(`.env.example` の `FEATURE_GATE_OPEN` の注記)
- 任意: 管理画面の DB 調査エージェントを使う時だけ、読み取り専用ロールの接続文字列 `DATABASE_URL_READONLY` を置く(無ければ機能は閉。作り方 → [src/lib/dbAgent/README.md](../../../src/lib/dbAgent/README.md))
