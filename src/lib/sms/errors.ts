// src/lib/sms/errors.ts

import { BackendNotConfiguredError } from "@/lib/errors";

/** 送る鍵が揃っていない。文に入るのは env の名前だけ */
export class SmsNotConfiguredError extends BackendNotConfiguredError {
  constructor(implementation: string, missing: readonly string[]) {
    super(`SMS(${implementation})の設定がありません: ${missing.join(", ")}`, { port: "sms", implementation, missing, side: "server" });
    this.name = "SmsNotConfiguredError";
  }
}
