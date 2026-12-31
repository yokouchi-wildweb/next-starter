// src/lib/phoneVerificationBackend/firebase/operations.ts
// 実装 firebase のサーバーの側(Admin SDK の Auth)。コードの送信と照合は画面の側の SDK と Firebase が行い、ここは出来たトークンだけを確かめる。
// Auth は呼ぶ時に getAuth で得る(未設定なら FirebaseNotConfiguredError がそのまま出る)。番号・トークン・アカウントの id はログに書かない

import type { Auth, DecodedIdToken, UserRecord } from "firebase-admin/auth";

import { hasFirebaseErrorCode } from "@/lib/firebase";

import type { PhoneVerificationAdapter, PhoneVerificationDiscardInput } from "../adapter";
import { PhoneVerificationRejectedError, PhoneVerificationUnsupportedError } from "../errors";

const IMPLEMENTATION = "firebase";

/** ID トークンの sign_in_provider のうち、SMS のコードでログインしたことを示す値。これ以外(知らない値も)は番号の証しにしない */
const PHONE_PROVIDER = "phone";

/**
 * 証しの新しさの上限(秒)。コードを入れてからサーバーに届くまでは数秒なので 5 分で足り、昔の電話のログインのトークンを証しに使い回せない。
 * パスワードの変更で提供元のトークンに認める幅と同じ
 */
export const PHONE_PROOF_MAX_AGE_SECONDS = 5 * 60;

/**
 * アカウントの作成とログインの時刻がこの幅(秒)に入れば「この確認で新しく出来た」とみなす。
 * どちらも同じログインで付く秒の単位の印なので、丸めと処理の間のずれだけを見込む
 */
export const NEW_ACCOUNT_WINDOW_SECONDS = 10;

const EXPIRED_CODES = ["auth/id-token-expired"];
/** トークンが通らない名前(壊れている・失効・無効化・消えたアカウント)。ここに無い誤り(通信・権限)はそのまま投げる(障害を隠さない) */
const INVALID_CODES = [
  "auth/argument-error",
  "auth/invalid-id-token",
  "auth/id-token-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
];

async function verifyToken(auth: Auth, token: string): Promise<DecodedIdToken> {
  try {
    // checkRevoked: 失効・無効化・消えたアカウントのトークンも拒む
    return await auth.verifyIdToken(token, true);
  } catch (error) {
    if (EXPIRED_CODES.some((code) => hasFirebaseErrorCode(error, code))) throw new PhoneVerificationRejectedError("expired", { cause: error });
    if (INVALID_CODES.some((code) => hasFirebaseErrorCode(error, code))) throw new PhoneVerificationRejectedError("invalid", { cause: error });
    throw error;
  }
}

/** この確認で新しく出来た、電話だけのアカウントか(ほかの手段・メールを持つ物、前からある物は false) */
function isTemporaryAccount(user: UserRecord, authTime: number): boolean {
  if (user.email) return false;
  if (user.providerData.length === 0 || user.providerData.some((p) => p.providerId !== PHONE_PROVIDER)) return false;
  const createdAt = Date.parse(user.metadata.creationTime) / 1000;
  // 時刻が読めなければ NaN で false(消さない)
  return Math.abs(createdAt - authTime) <= NEW_ACCOUNT_WINDOW_SECONDS;
}

/** ログに書ける誤りの名前だけ(文や中身には番号・id が入りうる) */
function errorName(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string") return code;
  return error instanceof Error ? error.name : "unknown";
}

async function discardAccount(getAuth: () => Auth, accountId: string, authTime: number, { isAppAccount }: PhoneVerificationDiscardInput) {
  try {
    const auth = getAuth();
    const user = await auth.getUser(accountId);
    if (!isTemporaryAccount(user, authTime)) return;
    // カスタムトークンのアカウント(uid = users.id)に番号を結んだ物も電話だけに見える。見分けられるのは呼び手だけ
    if (await isAppAccount(accountId)) return;
    await auth.deleteUser(accountId);
  } catch (error) {
    if (hasFirebaseErrorCode(error, "auth/user-not-found")) return; // もう無い
    console.warn("[phoneVerificationBackend] failed to discard the temporary firebase account", { error: errorName(error) });
  }
}

/** 実装 firebase の操作。now = 今の時刻(ミリ秒、テストが渡す) */
export function createFirebasePhoneVerificationOperations(
  getAuth: () => Auth,
  { now = Date.now }: { now?: () => number } = {},
): Pick<PhoneVerificationAdapter, "start" | "confirm"> {
  return {
    async start() {
      // 未設定なら SMS を送る前に止める(送った後では照らせない)
      getAuth();
      return { kind: "client" };
    },

    async confirm({ phoneNumber, proof }) {
      if (proof.kind !== "token") throw new PhoneVerificationUnsupportedError(IMPLEMENTATION, `confirm(${proof.kind})`);
      const decoded = await verifyToken(getAuth(), proof.token);
      const authTime = decoded.auth_time;
      if (!decoded.uid || decoded.firebase?.sign_in_provider !== PHONE_PROVIDER || typeof authTime !== "number") {
        throw new PhoneVerificationRejectedError("invalid");
      }
      if (now() / 1000 - authTime > PHONE_PROOF_MAX_AGE_SECONDS) throw new PhoneVerificationRejectedError("expired");
      if (decoded.phone_number !== phoneNumber) throw new PhoneVerificationRejectedError("mismatch");
      return {
        phoneNumber,
        discard: (input) => discardAccount(getAuth, decoded.uid, authTime, input),
      };
    },
  };
}
