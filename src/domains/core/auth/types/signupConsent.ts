// src/domains/core/auth/types/signupConsent.ts
// 本登録フォームの同意の差し込みの増設点 signupConsents(auth.signupFlow、D48 D110)の項目の型。
// 項目 = <ドメイン>/plugs/signupConsents/<名前>.ts の export const item(0 個以上、name = フォームの値の鍵)。記録の持ち主のドメインに置く
// (上流: messaging の marketingConsent = 宣伝の同意)。label を持つ項目は上流のフォームがチェック 1 つ(既定は外れ)を出し、送った値を形を決めずにそのまま渡す。
// 欄を出すのも呼ぶのも今記録する項目(isActive)だけ(services/server/signup/consentSlots.ts の 1 つの判断。記録しない項目の欄は出さない)。
// 本登録の送信(新規・退会者の戻り)の取引の中で、値を送った項目だけを並びの順に呼ぶ。投げたら登録ごと巻き戻る。外への副作用は enqueueOutbox(tx, …) だけ

import type { DbTransaction } from "@/lib/crud/server";

/** 項目へ渡す文脈 */
export type SignupConsentContext = {
  /** 作った・戻した利用者 */
  userId: string;
  /** フォームの値(consents.<name>。形は項目が確かめる) */
  value: unknown;
  /** 退会者の戻り(前の同意は引き継がず、新しく聞いた値、D63 (3)) */
  rejoin: boolean;
};

/** 増設点 signupConsents の項目 */
export type SignupConsentItem = {
  /** フォームの値の鍵(consents の中の名前) */
  name: string;
  /**
   * 上流の本登録フォームに出すチェックの文(省略 = 欄を出さない。値を送る欄は fork が作る)。
   * 記録する文と同じ値にする(表示と記録が食い違わない、D234)。読み手 services/server/signup/consentSlots.ts
   */
  label?: string;
  /**
   * 今記録するか(省略 = いつも)。false の間は欄を出さず、送られた値も読まない(知らない鍵と同じ)。
   * 項目が記録に要る門・設定をここで答える(上流 marketingConsent = 門 messagingPromotionEmail)
   */
  isActive?: () => boolean;
  /** 値を記録する(呼び手の取引の中。isActive が true の時だけ呼ばれる) */
  handle(ctx: SignupConsentContext, tx: DbTransaction): Promise<void>;
};
