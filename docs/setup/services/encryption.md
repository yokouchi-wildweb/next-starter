# 暗号化の鍵(連携の鍵などを DB に暗号化して保存)

セットアップ定義 `encryption`(`src/lib/crypto/plugs/setupServices/encryption.ts`、常に出る)の手順。DB に暗号にして書く値の鍵を env に置く。

## 仕組み

- `encrypt` / `decrypt`(`src/lib/crypto`)が `ENCRYPTION_KEY` で AES-256-GCM の暗号にする
- 上流の使い手: 外部ログインの提供元から受け取った鍵(アクセストークン・リフレッシュトークン)を表 `auth_provider_keys` に暗号にして書く(`src/domains/core/auth/services/server/connections/store.ts`)。X のログインなど、提供元の鍵を持つ連携が使う
- 鍵の形: hex 64 文字(32 バイト)か、ちょうど 32 バイトの文字列。それ以外は投げる
- 外部サービスは無い。値は手元で乱数から作る

## 持ち帰る値

- `ENCRYPTION_KEY` — 手元で作る(how: generated)・秘密(secret: true)

## 手順

1. `pnpm ops setup env` を打つ。`.env.development` と `.env.production` に、ファイルごとに別の乱数(32 バイトの hex 64 文字)を書く
   - 既にファイルがあれば上書きしない。この鍵が無いか空の時だけ足す
   - 作った値は画面に出さない
2. 本番: `.env.production` の値をホスティング側の環境変数にも置く(Vercel なら `pnpm ops vercel env-add ENCRYPTION_KEY production`)

## 人にしかできない場面

なし

## 確かめ方

- env ファイルに `ENCRYPTION_KEY=` の行があり、値が hex 64 文字
- 提供元の鍵を持つ外部ログイン(X など)で連携でき、連携の後の操作が通る(鍵が無いと書く時に投げる)

## 落とし穴

- 値を変えると、前の鍵で暗号にした行は復号できない(改ざんの検知で失敗する)。入れ替えた後は、利用者が連携をやり直すまでその提供元の鍵は使えない
- 鍵を失うと暗号にした値は取り戻せない。本番の値は安全な所に控える
- 開発と本番で同じ値を使わない(DB を写す時も、鍵は環境ごと)
