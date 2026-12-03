// src/domains/core/auth/types/signupConsent.ts
// 本登録フォームの同意の差し込みの増設点 signupConsents(auth.signupFlow、D48 D110)の項目の型。
// 項目 = <ドメイン>/plugs/signupConsents/<名前>.ts の export const item(0 個以上、name = フォームの値の鍵)。記録の持ち主のドメインに置く
// (上流: messaging の marketingConsent = 宣伝の同意)。上流のフォームに欄は無く、欄を足した画面が送った値を形を決めずにそのまま渡す。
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
  /** 値を記録する(呼び手の取引の中) */
  handle(ctx: SignupConsentContext, tx: DbTransaction): Promise<void>;
};
