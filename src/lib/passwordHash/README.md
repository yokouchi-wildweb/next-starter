# パスワードのハッシュ

## Overview

- パスワードを scrypt でハッシュ化し、平文と照合する汎用ライブラリ。ドメインに依存しない(auth の local ログイン・現在のパスワード確認・開発用管理者の作成が読む)
- 復号できない一方向のハッシュ。可逆の暗号化は `src/lib/crypto`
- `src/utils/hash.ts` との違い: こちらはパスワード専用の照合(`verifyPassword`)まで持ち、定数時間の比較で照合する
- node の `crypto` を使うので入口は `./server` だけ(client からは読めない)

## Usage

```ts
import { hashPassword, verifyPassword } from "@/lib/passwordHash/server";

const stored = await hashPassword("plain-password");
// → "<salt hex>:<derived key hex>"

const ok = await verifyPassword("plain-password", stored); // true
await verifyPassword("plain-password", null); // false(未設定は常に不一致)
```

- `hashPassword(password, { salt })`: salt を渡すと決まった値になる(テスト用)。省くと乱数の salt を作る

## API

- 保存の形: `<salt>:<key>`。salt = 16 バイトの乱数の hex(32 文字)、key = scrypt(password, salt, 64) の hex(128 文字)
- この形は DB に保存済みの値と互換を保つ契約。鍵の長さ・salt の長さ・区切りを変えると既存のパスワードで照合できなくなる
- `verifyPassword` は形が崩れた値・空の値・長さの合わない鍵を false で返し、例外を投げない。比較は `timingSafeEqual`
