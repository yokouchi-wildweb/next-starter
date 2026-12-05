# JWT の署名の秘密(ログインの session)

セットアップ定義 `jwt`(`src/lib/jwt/plugs/setupServices/jwt.ts`、常に出る)の手順。ログインの session のトークンに署名する秘密を env に置く。

## 仕組み

- ログインすると、サーバーが session のトークン(JWT)を出し、`AUTH_JWT_SECRET` で署名する(`src/lib/jwt`、使い手 `src/domains/core/auth/services/server/session/`)
- 届いたトークンは同じ秘密で署名を確かめる。合わなければログアウトの扱い
- 秘密が空だと署名の時に投げる(`AUTH_JWT_SECRET が設定されていません`)= ログインできない
- 外部サービスは無い。値は手元で乱数から作る

## 持ち帰る値

- `AUTH_JWT_SECRET` — 手元で作る(how: generated)・秘密(secret: true)

## 手順

1. `pnpm ops setup env` を打つ。`.env.development` と `.env.production` に、ファイルごとに別の乱数(32 バイトの base64)を書く
   - 既にファイルがあれば上書きしない。この鍵が無いか空の時だけ足す(値の入った鍵は触らない)
   - 作った値は画面に出さない
2. 本番: `.env.production` の値をホスティング側の環境変数にも置く(Vercel なら `pnpm ops vercel env-add AUTH_JWT_SECRET production`、値は標準入力)

## 人にしかできない場面

なし

## 確かめ方

- env ファイルに `AUTH_JWT_SECRET=` の行があり、値が空でない
- 開発のサーバーでログインでき、再読み込みしてもログインが続く

## 落とし穴

- 値を変えると、出したトークンが全部合わなくなり、全員がログアウトする(漏れた時の入れ替えはこれを受け入れて行う)
- 開発と本番で同じ値を使わない(`pnpm ops setup env` はファイルごとに別の値を作る。手で写して揃えない)
- 複数のサーバー(インスタンス)は同じ値でなければならない。ホスティング側の環境変数 1 か所に置く
