// src/domains/core/auth/services/server/identity/findByIdentity.ts
//
// 身元(D4 の issuer と subject)で利用者を引く auth の公開の口(D15(a))。状態は見ない(退会者を断る呼び手はこれで状態を見る)。
// 今の列の上では issuer を provider_type の並びに読み替えて引く(./issuerReading.ts。K3 で身元の表へ)

import type { DbTransaction } from "@/lib/crud/server";
import { userService } from "@/domains/core/user/services/server/userService";

import type { BoundUser } from "./boundIdentity";
import { providerTypesOfIssuer } from "./issuerReading";

/** 身元の鍵(issuer = 照合したトークンの iss そのもの / 自前 "local"、subject = その発行元の中の利用者の id) */
export type IdentityKey = {
  issuer: string;
  subject: string;
};

/** 身元の利用者(秘匿カラムは null)。居なければ null。知らない発行元は 500 */
export async function findByIdentity(identity: IdentityKey, options: { tx?: DbTransaction } = {}): Promise<BoundUser | null> {
  const found = await userService.findByProviderUid(providerTypesOfIssuer(identity.issuer), identity.subject, options.tx);
  return found ? { ...found, localPassword: null } : null;
}
