# パスワードのハッシュ

## Overview

- パスワードを Argon2id でハッシュ化し、平文と照合する汎用ライブラリ。古い scrypt の形と、Firebase から持ち込んだハッシュは照合だけできる。ドメインに依存しない(auth の自前のログイン・現在のパスワードの確認・登録、user の管理者とデモ利用者の作成が読む)
- Node 24.7 以上が要る(組み込みの `crypto.argon2` を使う。パッケージは足さない)
- パスワードの決まり(長さ・先頭と末尾の空白)の 1 か所も持つ(入口 `.`)。auth の登録・再設定・管理者の設定、user の作成、管理画面のフォームが同じ形を読む
- 復号できない一方向のハッシュ。可逆の暗号化は `src/lib/crypto`
- 入口は 2 つ: `.`(決まりの zod の形。client からも読める)/ `./server`(ハッシュと照合。node の `crypto` を使うので client からは読めない)

## Usage

```ts
import { hashPassword, verifyPassword } from "@/lib/passwordHash/server";

const stored = await hashPassword("plain-password");
// → "$argon2id$v=19$m=19456,t=2,p=1$<salt>$<digest>"

const ok = await verifyPassword("plain-password", stored); // true
await verifyPassword("plain-password", null); // false(未設定は常に不一致)
```

照合に通った後の作り直し(平文を持つのはその時だけ。上流では auth の `localLogin.ts` だけがする):

```ts
import { needsRehash } from "@/lib/passwordHash/server";

if (needsRehash(stored)) {
  // replaceWhereHashIs = 呼び手の書き込み。保存の値が stored のままの時だけ替える(間にパスワードが変わっていたら触らない)
  await replaceWhereHashIs(stored, await hashPassword("plain-password"));
}
```

Firebase から持ち込んだハッシュ(計算にプロジェクトの鍵 4 つが要る。この lib は env も設定も読まず、引数で受ける):

```ts
import { verifyPassword } from "@/lib/passwordHash/server";

// stored = 持ち込んだ保存の値。鍵の誤りは false ではなく FirebaseScryptKeysError を投げる
const ok = await verifyPassword("plain-password", stored, keys);
```

- アプリの中で利用者の保存の値を照らすのは `@/lib/authBackend/server` の `verifyOwnPassword(password, hash)`(鍵を設定から読んで渡すただ 1 か所)。`verifyPassword` を直に呼ぶと、持ち込んだ人のハッシュで鍵の誤りになる

```ts
import { passwordRuleSchema } from "@/lib/passwordHash";

passwordRuleSchema.parse("pass word 123"); // 値は変えない(間の空白はそのまま)
passwordRuleSchema.safeParse(" password123"); // 失敗: 先頭と末尾に空白は使えません
```

- 値を削らず検査だけする: 登録・再設定・管理者の設定・ログインが同じバイト列を見る(どこかで trim すると、そこで設定したパスワードでログインできなくなる)

## API

- 保存の形: PHC の文字列 `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<digest>`(m = 記憶 KiB、t = 回数、p = 並列。salt 16 バイト・digest 32 バイト、詰め物なしの base64)
- 古い形: `<salt>:<key>`(salt = hex 32 文字、key = scrypt(password, salt, 64) の hex 128 文字)。照合だけできて、新しくは作らない
- Firebase の形: `$firebase-scrypt$m=<memCost>,r=<rounds>,k=<鍵の指紋>$<salt>$<digest>`(下の「Firebase のハッシュ」)。照合だけできて、次のログインで今の形に替わる
- どれも DB に保存済みの値と互換を保つ契約。照合は値に書かれた強さで行うので、強さを変えても前の値は照合できる
- 強さを上げる: `hash.ts` の `CURRENT` を変える(`LIMITS` の範囲の中で)。低い値のハッシュは `needsRehash` が true になり、次のログインで替わる

| 名前(`./server`) | 返す物 |
|---|---|
| `hashPassword(password)` | 今の強さのハッシュ |
| `hashPasswordPreservingNullish(value)` | 任意の項目用: undefined は undefined(書かない)、null と空文字は null(消す)、ほかは `hashPassword`。生成した schema の fieldType `password` が使う |
| `verifyPassword(password, hash, firebaseKeys?)` | 合えば true。未設定・崩れた値・知らない形・上限を超える値は false。比較は `timingSafeEqual`。`firebaseKeys` は Firebase の形だけが使う |
| `passwordHashMethodOf(hash)` | `"argon2id"` \| `"scrypt"` \| `"firebase-scrypt"`、知らない形は null |
| `needsRehash(hash)` | 古い形・Firebase の形、または今の値のどれかより弱ければ true。知らない形は false |
| `FirebaseScryptKeysError` | 鍵の誤り。`problem` = `missing` \| `broken` \| `mismatch` |

- Argon2id の照合で受ける上限(`hash.ts` の `LIMITS`): 記憶 65536 KiB・回数 4・並列 4・salt 8〜64 バイト・digest 16〜64 バイト。外の値は計算しない
- 計算そのものの失敗(`crypto.argon2` の無い Node・記憶の不足)は `verifyPassword` も投げる。false にすると、正しいパスワードの人が誤りと数えられてロックされる
- 新しい方式を知らない版のコードは、書き換えた後・持ち込んだハッシュを照合できない(前の版へ戻すと、その人はパスワードの再設定が要る)

### Firebase のハッシュ(`firebaseScrypt.ts`)

- 計算: `scrypt(パスワード, 塩 + 区切り, N = 2^memCost, r = rounds, p = 1, 64 バイト)` の先頭 32 バイトを鍵に、署名鍵を AES-256-CTR(初期値 0)で暗号化した物が digest。Node の `crypto` だけで足りる。一次情報は [firebase/scrypt](https://github.com/firebase/scrypt) の `lib/scryptenc/scryptenc.c`
- 鍵 `FirebaseScryptKeys` = `{ signerKey, saltSeparator, rounds, memCost }`(Firebase コンソールの「パスワード ハッシュのパラメータ」)。env の字面のまま渡せる
- 保存の値は鍵を持たない。`k` は鍵 4 つの SHA-256 の先頭 8 バイトで、別のプロジェクトの鍵で照らすのを見分けるためだけにある(違う鍵では、正しいパスワードもすべて違うと出る)
- 受ける範囲: memCost 1〜14・rounds 1〜8(Firebase が受け付ける範囲)・塩 1〜64 バイト・digest 16〜128 バイト。外の値は知らない形で、計算しない。digest の長さは署名鍵と同じ(Firebase の鍵は 64 バイト)
- 鍵が空・読めない・保存の値を作った鍵と違う時は `FirebaseScryptKeysError` を投げる。こちらの設定の誤りなので、パスワード違いと数えない。文は env の名前だけで、値は入れない。`DomainError` ではないので、画面に出るのは一般の障害の文
- 新しく持ち込む道具は無い。在るのは、前に持ち込んだ人が次にログインするまでの照合だけ
- 鍵の入れ方(持ち込んだ人の居る段階ごとに、手で): Firebase コンソール > Authentication > Users > 右上の ⋮ > パスワード ハッシュのパラメータ の 4 つを、env の `FIREBASE_PASSWORD_HASH_SIGNER_KEY`・`_SALT_SEPARATOR`・`_ROUNDS`・`_MEM_COST` に写す
  - 持ち込んだ時と同じプロジェクトの物だけが使える。本番は `pnpm ops setup env-production`(`.env.production`)か `pnpm ops vercel env-add`(Vercel)で書く。秘密の値なので画面や記録に出さない
- 鍵を env から消してよいのは、その段階の DB で次の数が 0 になった後。残っている人は、鍵が無いと正しいパスワードでもログインできない

```bash
pnpm ops db inspect query "SELECT count(*) FROM auth_password_credentials WHERE hash_method = 'firebase-scrypt'" --env production
```

### パスワードの決まり

- 入口 `.`: `passwordRuleSchema`(8 文字以上・128 文字以内・先頭と末尾に空白(全角・改行を含む `String.prototype.trim` の空白)を置かない)、`PASSWORD_MIN_LENGTH` / `PASSWORD_MAX_LENGTH`、`hasNoSurroundingSpace`、文の定数 `PASSWORD_REQUIRED_MESSAGE` / `PASSWORD_SURROUNDING_SPACE_MESSAGE`
