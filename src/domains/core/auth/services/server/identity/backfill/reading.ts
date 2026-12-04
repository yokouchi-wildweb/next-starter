// src/domains/core/auth/services/server/identity/backfill/reading.ts
//
// 身元の表の埋め戻しの読み方(DB に触らない純粋な部品。埋め戻し ./backfill.ts と確認 ./check.ts が同じ決まりを読む)。
// - users の 1 行 → 身元 (issuer, subject) か、身元を作らない理由
//   - custom(デモ)・is_demo・provider_uid が "simulator:" で始まる行(シミュレーター)= 身元を持たない利用者(作らない)
//   - local → "local"、line → LINE の身元の発行元(LINE の項目と同じ lineIssuer()、提供者の範囲つき。無ければ no_issuer)、Firebase が持つ種類(email・google.com …)→ 選んだ口の発行元(Firebase の iss)
//   - Firebase の発行元が決まらない(口が Firebase でない・未設定)= no_issuer(作れない。確認が「行き先の無い行」に数える)
//   - 新しい流れ(本登録フォーム、02-6)で作った行 = new_flow(作らない): 古い列は google.com・twitter.com・oidc・line でも、身元は提供元本来の
//     (issuer, provider_uid)で先に在る。その利用者の subject = provider_uid の身元に、写すはずの発行元が無い行(Firebase の iss を付けない)。
//     前の回に写した行は写すはずの発行元を持つので打ち直しでも飛ばさない
// - 用途・鍵の枠・情報の項目の名前(02-5 の用途の項目・提供元の項目が同じ名前を宣言する)

import type { UserProviderType } from "@/domains/core/user/types";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";

import { FIREBASE_PROVIDER_TYPES } from "../issuerReading";

/** 用途の名前 */
export const LOGIN_USE = "login";
export const NOTIFY_USE = "notify";
export const API_USE = "api";
/** X の鍵の枠 */
export const X_KEY_SLOT = "oauth2";
/** 情報の項目の名前(OIDC の標準の名前) */
export const INFO_NAME = "name";
export const INFO_PREFERRED_USERNAME = "preferred_username";
/** 自前のハッシュの方式(@/lib/passwordHash の scrypt) */
export const LOCAL_HASH_METHOD = "scrypt";

/** シミュレーターの行の provider_uid の頭 */
export const SIMULATOR_UID_PREFIX = "simulator:";

/** 埋め戻しが読む users の欄 */
export type UserSourceRow = {
  id: string;
  provider_type: string | null;
  provider_uid: string | null;
  is_demo: boolean;
  /** その利用者の身元のうち subject = provider_uid の物の発行元(無ければ空) */
  bound_issuers: readonly string[] | null;
};

export type IdentityKey = { issuer: string; subject: string };

/** 身元を作らない理由: 持たない利用者(demo・custom・simulator)か、作れない(no_issuer・no_uid・unknown_type) */
export type IdentitySkip = "demo" | "custom" | "simulator" | "new_flow" | "no_uid" | "no_issuer" | "unknown_type";

const FIREBASE_TYPES: ReadonlySet<string> = new Set<UserProviderType>(FIREBASE_PROVIDER_TYPES.filter((type) => type !== "custom"));

/** 行の身元の発行元: firebase = 選んだ口が Firebase の時の発行元、line = LINE の身元の発行元(決まらなければどちらも null) */
export type SourceIssuers = { firebase: string | null; line: string | null };

/** users の 1 行が写るはずの身元(新しい流れの行かは見ない) */
function expectedIdentity(row: UserSourceRow, issuers: SourceIssuers): IdentityKey | { skip: IdentitySkip } {
  if (row.is_demo) return { skip: "demo" };
  if (row.provider_type === "custom") return { skip: "custom" };
  if (!row.provider_uid) return { skip: "no_uid" };
  if (row.provider_uid.startsWith(SIMULATOR_UID_PREFIX)) return { skip: "simulator" };
  if (row.provider_type === "local") return { issuer: LOCAL_AUTH_ISSUER, subject: row.provider_uid };
  if (row.provider_type === "line") return issuers.line ? { issuer: issuers.line, subject: row.provider_uid } : { skip: "no_issuer" };
  if (row.provider_type && FIREBASE_TYPES.has(row.provider_type)) {
    return issuers.firebase ? { issuer: issuers.firebase, subject: row.provider_uid } : { skip: "no_issuer" };
  }
  return { skip: "unknown_type" };
}

/** users の 1 行の身元(新しい流れで作った行は new_flow) */
export function identityOfUser(row: UserSourceRow, issuers: SourceIssuers): IdentityKey | { skip: IdentitySkip } {
  const bound = row.bound_issuers ?? [];
  const expected = expectedIdentity(row, issuers);
  if ("skip" in expected) {
    // 発行元が決まらなくても、提供元本来の身元を先に持つ新しい流れの行は作れない行に数えない
    return expected.skip === "no_issuer" && bound.length > 0 ? { skip: "new_flow" } : expected;
  }
  if (bound.length > 0 && !bound.includes(expected.issuer)) return { skip: "new_flow" };
  return expected;
}

/** 身元の鍵の文字列(Map のキー) */
export function identityMapKey(key: IdentityKey): string {
  return `${key.issuer}\n${key.subject}`;
}
