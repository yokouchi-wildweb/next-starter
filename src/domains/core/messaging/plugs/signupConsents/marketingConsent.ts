// src/domains/core/messaging/plugs/signupConsents/marketingConsent.ts
//
// auth の増設点 signupConsents の項目: 本登録フォームの宣伝の同意(D48 D110、記録の持ち主は messaging の宣伝のメールの同意 D229-D234)。
// 上流の本登録フォームは label(設定 promotionConsent.label = 記録する文と同じ)でチェックを 1 つ出す(既定は外れ・規約とは別)。
// 画面は consents.marketingConsent = true | false か { agreed } を送る。
// - 同意した: grantPromotionConsent(source signup・画面の鍵 signup・ラベル = 設定 promotionConsent.label の文そのもの。client の文は受けない D234)を
//   本登録の送信の取引の中で書く(行はまだコミットされていないので同じ tx でだけ書ける)
// - 門 messagingPromotionEmail が閉の間は isActive が false: 欄を出さず、呼ばれない(チェックしたのに記録しない事が無い)
// - 同意しない: 書かない(同意の無い人には宣伝のメールを送らない。戻った退会者も前の同意を引き継がず新しく聞く D63 (3)、退会で状態は消えている)
// 形の違う値は 400

import { z } from "zod";

import type { SignupConsentItem } from "@/domains/core/auth/types";
import { gate } from "@/featureGate";
import { DomainError } from "@/lib/errors";

import { messagingConfig } from "../../config";
import { grantPromotionConsent } from "../../services/server/promotionConsent";

/** 本登録フォームの画面の鍵(同意の履歴の surface) */
export const SIGNUP_CONSENT_SURFACE = "signup";

const ValueSchema = z.union([z.boolean(), z.object({ agreed: z.boolean() })]);

export const item: SignupConsentItem = {
  name: "marketingConsent",
  label: messagingConfig.promotionConsent.label,
  isActive: () => gate.enabled("messagingPromotionEmail"),
  async handle({ userId, value }, tx) {
    const parsed = ValueSchema.safeParse(value);
    if (!parsed.success) throw new DomainError("宣伝の同意の値が不正です", { status: 400 });
    const agreed = typeof parsed.data === "boolean" ? parsed.data : parsed.data.agreed;
    if (!agreed) return;
    await grantPromotionConsent(
      { userId, surface: SIGNUP_CONSENT_SURFACE, source: "signup", label: messagingConfig.promotionConsent.label },
      tx,
    );
  },
};
