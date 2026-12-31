// src/lib/jwt/keyedHash.ts
// サーバーの秘密(署名の鍵)を使う HMAC。メール・電話番号・IP・短いコードのように取りうる値が少なく、
// 鍵の無い hash では総当たりで元が分かる値を、比べる・数えるためだけに残す時に使う

import { createHmac } from "node:crypto";

import { getAuthJwtSecret } from "./secret";

/** label = 用途の札 "<地区>.<用途>"。同じ秘密を使うトークンの署名・ほかの用途と値が重ならないための物 */
export function keyedHash(label: `${string}.${string}`, value: string): string {
  return createHmac("sha256", getAuthJwtSecret()).update(`${label}:${value}`).digest("hex");
}
