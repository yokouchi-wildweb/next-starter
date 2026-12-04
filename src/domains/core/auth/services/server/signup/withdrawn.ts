// src/domains/core/auth/services/server/signup/withdrawn.ts
//
// 退会した人が戻った時の 1 か所の判断(D63 (1)(2)(4)): 本人を確かめた後に、登録の道(メールのリンクの『続ける』・外部の提供元の登録の入口
// intent=signup の戻り・本登録の送信)でここを通る。ログイン(パスワード・外部の提供元)の退会者は AccountUnavailableError(D124)。値 authConfig.withdrawn:
// - rejoin(既定): 通す。呼び手は登録の券を開き、本登録フォームで同じ users.id に戻す
// - refuse: 403 withdrawn_refused(文言と問い合わせの道 authConfig.withdrawnRefusal。本人だけに見せるので列挙にならない)

import { DomainError } from "@/lib/errors";

import { authConfig } from "../../../config";

export const WITHDRAWN_REFUSED_CODE = "withdrawn_refused";

export class WithdrawnRefusedError extends DomainError {
  constructor() {
    const { message, contactPath } = authConfig.withdrawnRefusal;
    super(message, { status: 403, code: WITHDRAWN_REFUSED_CODE, details: { contactPath } });
    this.name = "WithdrawnRefusedError";
  }
}

/** 退会者を戻してよいか(refuse なら投げる) */
export function assertWithdrawnMayReturn(): void {
  if (authConfig.withdrawn === "refuse") throw new WithdrawnRefusedError();
}

export const EMAIL_UNAVAILABLE_CODE = "email_unavailable";
export const ACCOUNT_UNAVAILABLE_CODE = "account_unavailable";

/**
 * 管理者が削除した(論理削除の)利用者のメール・身元で登録しようとした(D122): 戻さず作り直さず断る。形は退会者の断り(D63)と同じ
 * (文言 authConfig.signup.texts.emailUnavailable、問い合わせの道 withdrawnRefusal.contactPath)。リンクを送る時・続ける時・外部の提供元の戻り・本登録の送信
 */
export class EmailUnavailableError extends DomainError {
  constructor() {
    super(authConfig.signup.texts.emailUnavailable, {
      status: 403,
      code: EMAIL_UNAVAILABLE_CODE,
      details: { contactPath: authConfig.withdrawnRefusal.contactPath },
    });
    this.name = "EmailUnavailableError";
  }
}

/**
 * 退会した利用者のログイン(メール + パスワード・外部の提供元)を断る(D124): 券もセッションも出さず、ほかの案内も無い。
 * 戻るのは登録の道だけ(メールのリンク・外部の提供元の登録の入口 intent=signup、値 withdrawn で戻す / 断る)
 */
export class AccountUnavailableError extends DomainError {
  constructor() {
    super(authConfig.login.texts.accountUnavailable, { status: 403, code: ACCOUNT_UNAVAILABLE_CODE });
    this.name = "AccountUnavailableError";
  }
}
