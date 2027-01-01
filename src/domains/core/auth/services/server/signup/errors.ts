// src/domains/core/auth/services/server/signup/errors.ts
// 登録の流れの誤り(画面は code で分ける、指令 30)

import { DomainError } from "@/lib/errors";

import type { DuplicateProvider } from "../duplicates";

/** 同じメールの本登録済みの利用者に当たった(D86 D91 (c)): 当たった人の手段で案内(password = パスワードでログイン / providers = その提供元で) */
export class AlreadyRegisteredError extends DomainError {
  constructor(guidance: { means: "password" | "providers" | "none"; providers: DuplicateProvider[] }) {
    super("このメールアドレスは登録済みです", { status: 409, code: "already_registered", details: guidance });
    this.name = "AlreadyRegisteredError";
  }
}

/** 登録の券が無い・期限切れ・使用済み */
export class TicketInvalidError extends DomainError {
  constructor() {
    super("登録の受付の期限が切れました。もう一度最初からやり直してください。", { status: 400, code: "ticket_invalid" });
    this.name = "TicketInvalidError";
  }
}
