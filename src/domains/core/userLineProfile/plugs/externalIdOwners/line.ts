// src/domains/core/userLineProfile/plugs/externalIdOwners/line.ts
// auth の受け口 externalIdOwners の項目: LINE の id(LINE ログインの発行元の subject = LINE の userId)を連携で持つ利用者を答える。
// 外部ログインの戻りで新しい利用者を作る前に auth が聞く。連携の表 user_line_profiles を読むだけ

import { userLineProfileService } from "@/domains/core/userLineProfile/services/server/userLineProfileService";

import type { ExternalIdOwner } from "@/domains/core/auth/types";

export const owner: ExternalIdOwner = {
  // LINE ログインの ID トークンの iss(D4 の字面)
  issuer: "https://access.line.me",
  ownerOf: async (subject) => (await userLineProfileService.findByLineUserId(subject))?.userId ?? null,
};
