// src/domains/core/referral/services/server/referralService.ts

import { referralBase } from "./referralBase";
import { createReferralFromRedemption } from "./wrappers/createReferralFromRedemption";
import { getByInvitee } from "./wrappers/getByInvitee";
import { getByInviter } from "./wrappers/getByInviter";
import { getInviteCodeListWithCounts } from "./wrappers/getInviteCodeListWithCounts";
import { getStatsByInviters } from "./wrappers/getStatsByInviters";
import { validateInviteCode } from "./wrappers/validateInviteCode";

export type { ReferralInviterStats } from "./wrappers/getStatsByInviters";
export type { InviteCodeValidationResult } from "./wrappers/validateInviteCode";

export const referralService = {
  ...referralBase,
  // 招待コードのログイン前検証（type=invite スコープ、使用者判定は省略）
  validateInviteCode,
  // クーポン使用 → referral 作成
  createReferralFromRedemption,
  // 紹介元・紹介先の取得
  getByInvitee,
  getByInviter,
  // 管理画面用: 招待コード発行者一覧 + 紹介人数
  getInviteCodeListWithCounts,
  // userId キーで招待実績（紹介人数 / リワード対象人数 / リワード金額）を一括取得
  getStatsByInviters,
};
