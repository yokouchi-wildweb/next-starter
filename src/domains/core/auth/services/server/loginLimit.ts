// src/domains/core/auth/services/server/loginLimit.ts
//
// 自前のログインの失敗の回数の制限(IP・サブネット・入力されたメールごと)。値は rateLimit の規則 loginFailureIp / loginFailureSubnet / loginFailureEmail。
// 照らす前に 3 つを読み、失敗した時だけ数える: 同じ IP を使う人どうしが、正しいログインで止め合わない。
// 1 つのアカウントへの当て推量は、先に ./lockout のロックが止める。ここは、アカウントの無いメール・多くのアカウントへの試しの止め。
// 数える鍵にメールと IP をそのまま残さない(サーバーの秘密を使う hash)

import { LOGIN_LIMITED_CODE } from "@/domains/core/auth/constants/loginFailure";
import { authConfig } from "@/domains/core/auth/config";
import { clearRateLimit, consumeRateLimit, peekRateLimit } from "@/domains/core/rateLimit/services/server";
import { DomainError } from "@/lib/errors";
import { keyedHash } from "@/lib/jwt";
import { subnetOf } from "@/lib/request";
import { normalizeEmail } from "@/utils/normalizeEmail";

/** ログインの試みの送り手と宛先。ip が取れなければ null(全員が同じ "unknown" で数わる。API の Factory の制限と同じ) */
export type LoginAttemptSource = { email: string; ip: string | null };

const hashed = (kind: "ip" | "subnet" | "email", value: string) => keyedHash("auth.loginFailure", `${kind}:${value}`);

/** メールの数の鍵。ログインが利用者を引く時と同じ形に揃える */
const emailKey = (email: string) => ({ scope: "loginFailureEmail", identifier: hashed("email", normalizeEmail(email)) });

function limitsOf({ email, ip }: LoginAttemptSource) {
  const address = ip ?? "unknown";
  return [
    { key: { scope: "loginFailureIp", identifier: hashed("ip", address) }, rule: "loginFailureIp" },
    { key: { scope: "loginFailureSubnet", identifier: hashed("subnet", subnetOf(address)) }, rule: "loginFailureSubnet" },
    { key: emailKey(email), rule: "loginFailureEmail" },
  ] as const;
}

const warn = (what: string, error: unknown) =>
  console.warn(`[loginLimit] failed to ${what}:`, error instanceof Error ? error.name : "unknown");

/** 上限に届いていれば 429(読むだけ)。どの上限かは言わず、届いた物が全部空くまでの分だけを言う */
export async function assertLoginNotLimited(source: LoginAttemptSource): Promise<void> {
  const refused = (await Promise.all(limitsOf(source).map((limit) => peekRateLimit(limit)))).filter(({ allowed }) => !allowed);
  if (refused.length === 0) return;
  const opensAt = Math.max(...refused.map(({ resetAt }) => resetAt.getTime()));
  const minutes = Math.max(1, Math.ceil((opensAt - Date.now()) / 60_000));
  throw new DomainError(authConfig.login.texts.limited.replace("{minutes}", String(minutes)), {
    status: 429,
    code: LOGIN_LIMITED_CODE,
  });
}

/** 失敗を 1 回数える。上限に届いていても、数えられなくても投げない(この 1 回の答えは失敗の理由のまま) */
export async function countLoginFailure(source: LoginAttemptSource): Promise<void> {
  try {
    await Promise.all(limitsOf(source).map((limit) => consumeRateLimit(limit)));
  } catch (error) {
    warn("count the failure", error);
  }
}

/** メールの数を 0 に戻す(本人が入れた・パスワードを設定した時)。IP とサブネットの数は残す。投げない */
export async function clearLoginFailures(email: string): Promise<void> {
  try {
    await clearRateLimit({ key: emailKey(email) });
  } catch (error) {
    warn("clear the failures", error);
  }
}
