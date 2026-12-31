// src/domains/core/phoneVerification/services/server/keyedHash.ts
// 番号・IP・コードを残す時の HMAC(鍵の無い hash では総当たりで元が分かる)。中身は lib jwt の keyedHash、ここは用途の札だけ

import { keyedHash as hashWithSecret } from "@/lib/jwt";

export function keyedHash(purpose: "sendLimit" | "code", value: string): string {
  return hashWithSecret(`phoneVerification.${purpose}`, value);
}
