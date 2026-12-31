// src/domains/core/phoneVerification/services/server/keyedHash.ts
// 番号・IP・コードを残す時の HMAC。どれも取りうる値が少なく、鍵の無い hash では総当たりで元が分かるので、サーバーの秘密を使う

import { createHmac } from "node:crypto";

import { getAuthJwtSecret } from "@/lib/jwt";

/** 用途の札つきの HMAC。札で、同じ秘密を使うほかの署名・ほかの用途と値が重ならない */
export function keyedHash(purpose: "sendLimit" | "code", value: string): string {
  return createHmac("sha256", getAuthJwtSecret()).update(`phoneVerification.${purpose}:${value}`).digest("hex");
}
