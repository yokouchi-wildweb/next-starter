// src/domains/core/auth/services/server/loginMethods/externalIdOwner.ts
// 受け口 externalIdOwners の読み手: 外部の id(issuer と subject)を既に持つ利用者を項目に聞く(門番で閉じたドメインの項目は外す)

import { gate } from "@/featureGate";

import { externalIdOwners } from "@/domains/core/auth/extensions/externalIdOwners";

/** 外部の id を持つ利用者の users.id。発行元の合う項目に順に聞き、最初に答えた利用者。誰も持たなければ null */
export async function findExternalIdOwner({ issuer, subject }: { issuer: string; subject: string }): Promise<string | null> {
  for (const { plug } of gate.plugs(externalIdOwners)) {
    if (plug.issuer !== issuer) continue;
    const userId = await plug.ownerOf(subject);
    if (userId) return userId;
  }
  return null;
}
