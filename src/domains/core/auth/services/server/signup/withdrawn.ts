// src/domains/core/auth/services/server/signup/withdrawn.ts
//
// 退会した人が戻った時の 1 か所の判断(D63 (1)(2)(4)): 本人を確かめた後に、どの入口(メールのリンクの『続ける』・外部の提供元からの戻り・
// パスワードのログイン・本登録の送信)でもここを通る。値 authConfig.withdrawn:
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
