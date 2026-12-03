# パスワードのハッシュ

## Overview

- パスワードを scrypt でハッシュ化し、平文と照合する汎用ライブラリ。ドメインに依存しない(auth の local ログイン・現在のパスワード確認・開発用管理者の作成が読む)
- パスワードの決まり(長さ・先頭と末尾の空白)の 1 か所も持つ(`./rule`)。auth の登録・再設定・管理者の設定、user の作成、管理画面のフォームが同じ形を読む
- 復号できない一方向のハッシュ。可逆の暗号化は `src/lib/crypto`
- `src/utils/hash.ts` との違い: こちらはパスワード専用の照合(`verifyPassword`)まで持ち、定数時間の比較で照合する
- 入口は 2 つ: `./server`(ハッシュと照合。node の `crypto` を使うので client からは読めない)/ `./rule`(決まりの zod の形。client からも読める)

## Usage

```ts
import { hashPassword, verifyPassword } from "@/lib/passwordHash/server";

const stored = await hashPassword("plain-password");
// → "<salt hex>:<derived key hex>"

const ok = await verifyPassword("plain-password", stored); // true
await verifyPassword("plain-password", null); // false(未設定は常に不一致)
```

- `hashPassword(password, { salt })`: salt を渡すと決まった値になる(テスト用)。省くと乱数の salt を作る

```ts
import { passwordRuleSchema } from "@/lib/passwordHash/rule";

passwordRuleSchema.parse("pass word 123"); // 値は変えない(間の空白はそのまま)
passwordRuleSchema.safeParse(" password123"); // 失敗: 先頭と末尾に空白は使えません
```

- 値を削らず検査だけする: 登録・再設定・管理者の設定・ログインが同じバイト列を見る(どこかで trim すると、そこで設定したパスワードでログインできなくなる)

## API

- 保存の形: `<salt>:<key>`。salt = 16 バイトの乱数の hex(32 文字)、key = scrypt(password, salt, 64) の hex(128 文字)
- この形は DB に保存済みの値と互換を保つ契約。鍵の長さ・salt の長さ・区切りを変えると既存のパスワードで照合できなくなる
- `verifyPassword` は形が崩れた値・空の値・長さの合わない鍵を false で返し、例外を投げない。比較は `timingSafeEqual`
- `./rule`: `passwordRuleSchema`(8 文字以上・128 文字以内・先頭と末尾に空白(全角・改行を含む `String.prototype.trim` の空白)を置かない)、`PASSWORD_MIN_LENGTH` / `PASSWORD_MAX_LENGTH`、`hasNoSurroundingSpace`、文の定数 `PASSWORD_REQUIRED_MESSAGE` / `PASSWORD_SURROUNDING_SPACE_MESSAGE`
