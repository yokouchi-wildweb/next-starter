# Firebase から持ち込んだパスワードの鍵

セットアップ定義: `src/lib/firebase/plugs/setupServices/firebasePasswordHash.ts`。任意の定義: 4 つとも空なら「使わない」、一部だけなら足りない名前が `pnpm ops setup status` に出る。

## 仕組み

- 要るのは、前に Firebase からパスワードのハッシュを持ち込み、まだ一度もログインしていない人が残っているリポだけ。新しく持ち込む道具は無い
- 持ち込んだハッシュは、その Firebase プロジェクトの鍵 4 つが無いと照らせない。その人が次にログインすると自前の形(Argon2id)に書き直し、鍵は要らなくなる
- 鍵が空・読めない・別のプロジェクトの物だと、残っている人は正しいパスワードでもログインできない(`FirebaseScryptKeysError`。パスワード違いとは数えない)
- 読むのは `src/config/lib/firebase.config.ts` の `passwordHashKeys`。ハッシュの形と範囲: `src/lib/passwordHash/README.md`「Firebase のハッシュ」

## 持ち帰る値

- `FIREBASE_PASSWORD_HASH_SIGNER_KEY` — 管理画面で写す(how: console)・秘密(secret: true)。画面の `base64_signer_key`
- `FIREBASE_PASSWORD_HASH_SALT_SEPARATOR` — 管理画面で写す(how: console)・秘密(secret: true)。画面の `base64_salt_separator`
- `FIREBASE_PASSWORD_HASH_ROUNDS` — 管理画面で写す(how: console)・秘密でない(secret: false)。画面の `rounds`
- `FIREBASE_PASSWORD_HASH_MEM_COST` — 管理画面で写す(how: console)・秘密でない(secret: false)。画面の `mem_cost`

## 手順

1. 残っている人が居るかを段階ごとに数える。0 なら何もしない

   ```bash
   pnpm ops db inspect query "SELECT count(*) FROM auth_password_credentials WHERE hash_method = 'firebase-scrypt'" --env production
   ```

2. 持ち込んだ時と同じ Firebase プロジェクトのコンソールを開く > Authentication > Users > 右上の ⋮ > パスワード ハッシュのパラメータ
3. 4 つの値を env に写す。本番は `pnpm ops setup env-production`(`.env.production`)か `pnpm ops vercel env-add`(Vercel)。秘密の値なので画面や記録に出さない

## 人にしかできない場面

- login: Firebase コンソールへのログイン

## 確かめ方

- `pnpm ops setup status` でこの定義が「済」になるか
- 持ち込んだ人が前のパスワードでログインできるか

## 落とし穴

- 鍵を env から消してよいのは、その段階の DB で手順 1 の数が 0 になった後
- 別のプロジェクトの鍵では、残っている人は正しいパスワードでもログインできない。画面に出るのは「パスワードが違う」ではなく一般の障害の文で、サーバーの誤りは `FirebaseScryptKeysError`(`problem: "mismatch"`)
