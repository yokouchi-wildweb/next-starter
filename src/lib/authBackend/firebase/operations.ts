// src/lib/authBackend/firebase/operations.ts
// Firebase(Admin SDK の Auth)の上の操作。Auth は呼ぶ時に getAuth で得る(未設定なら getAuth が FirebaseNotConfiguredError を投げ、素通しする)。
// 誤りは Firebase の誤りの名前(auth/…)だけを口の誤りに写し、ほか(通信・未設定)はそのまま投げる(障害を隠さない)

import type { Auth, UserRecord } from "firebase-admin/auth";

import { hasFirebaseErrorCode } from "@/lib/firebase";

import type { AuthAccount, AuthMethod, AuthOperations } from "../adapter";
import {
  AuthAccountExistsError,
  AuthAccountNotFoundError,
  AuthCredentialRejectedError,
  AuthOperationUnsupportedError,
} from "../errors";

const IMPLEMENTATION = "firebase";

/** Firebase Auth の ID トークンの iss の頭(後ろは projectId) */
const FIREBASE_ISSUER_PREFIX = "https://securetoken.google.com/";

function toAccount(user: UserRecord): AuthAccount {
  return {
    accountId: user.uid,
    email: user.email ?? null,
    phoneNumber: user.phoneNumber ?? null,
    disabled: user.disabled,
    // 電話(phone)・メール(password)は外部の提供元でないので除く
    linkedProviders: user.providerData
      .filter((p) => p.providerId !== "password" && p.providerId !== "phone" && p.uid)
      .map((p) => ({ providerId: p.providerId, uid: p.uid })),
    hasPassword: user.providerData.some((p) => p.providerId === "password"),
  };
}

/** Firebase の ID トークンの firebase.sign_in_provider → 手段の短い名前(知らない値・無い = null) */
function methodOfSignInProvider(provider: unknown): AuthMethod | null {
  if (typeof provider !== "string" || provider.length === 0) return null;
  switch (provider) {
    case "password":
      return "pwd";
    case "emailLink":
      return "link";
    case "phone":
      return "sms";
    case "custom":
      return "token";
    case "anonymous":
      return null;
    default:
      // google.com・apple.com・oidc.* ・saml.* など外部の提供元
      return "oauth";
  }
}

function isAuthErrorCode(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  const code = (error as { code: unknown }).code;
  return typeof code === "string" && code.startsWith("auth/");
}

function rethrowConflict(error: unknown): never {
  if (hasFirebaseErrorCode(error, "auth/email-already-exists")) {
    throw new AuthAccountExistsError("email", { cause: error });
  }
  if (hasFirebaseErrorCode(error, "auth/phone-number-already-exists")) {
    throw new AuthAccountExistsError("phoneNumber", { cause: error });
  }
  if (hasFirebaseErrorCode(error, "auth/user-not-found")) {
    throw new AuthAccountNotFoundError({ cause: error });
  }
  throw error;
}

async function nullIfNotFound<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (hasFirebaseErrorCode(error, "auth/user-not-found")) return null;
    throw error;
  }
}

/** Firebase の操作。store は読まない(自社の資格は Firebase が持つ) */
export function createFirebaseAuthOperations(getAuth: () => Auth): AuthOperations {
  return {
    async createAccount({ email, password, displayName }) {
      try {
        const user = await getAuth().createUser({ email, password, displayName: displayName || undefined });
        return { accountId: user.uid };
      } catch (error) {
        rethrowConflict(error);
      }
    },

    async updateAccount(accountId, input) {
      const auth = getAuth();
      const { phoneNumber, ...rest } = input;
      const props = phoneNumber === undefined ? rest : { ...rest, phoneNumber };
      try {
        await auth.updateUser(accountId, props);
      } catch (error) {
        rethrowConflict(error);
      }
      // 電話番号を外す時は phone のプロバイダーも外す(残ると再登録で auth/provider-already-linked)。
      // updateUser の phoneNumber: null と providersToUnlink は同時に渡せないので分ける。外せなくても電話番号を外すこと自体は済んでいる
      if (phoneNumber === null) {
        try {
          const user = await auth.getUser(accountId);
          if (user.providerData.some((p) => p.providerId === "phone")) {
            await auth.updateUser(accountId, { providersToUnlink: ["phone"] });
          }
        } catch {
          // 無視(今までの user の更新と同じ)
        }
      }
    },

    async deleteAccount(accountId) {
      await nullIfNotFound(() => getAuth().deleteUser(accountId));
    },

    async getAccount(accountId) {
      const user = await nullIfNotFound(() => getAuth().getUser(accountId));
      return user ? toAccount(user) : null;
    },

    async findAccountByEmail(email) {
      const user = await nullIfNotFound(() => getAuth().getUserByEmail(email));
      return user ? toAccount(user) : null;
    },

    async verifyCredential(credential) {
      if (credential.kind !== "idToken") {
        throw new AuthOperationUnsupportedError(IMPLEMENTATION, `verifyCredential(${credential.kind})`);
      }
      const auth = getAuth();
      let decoded: Awaited<ReturnType<Auth["verifyIdToken"]>>;
      try {
        // checkRevoked: 失効(revokeRefreshTokens の後)・無効化されたアカウントのトークンも拒む
        decoded = await auth.verifyIdToken(credential.token, true);
      } catch (error) {
        if (isAuthErrorCode(error)) throw new AuthCredentialRejectedError({ cause: error });
        throw error;
      }
      if (!decoded?.uid) {
        throw new AuthCredentialRejectedError();
      }
      return {
        accountId: decoded.uid,
        email: typeof decoded.email === "string" ? decoded.email : null,
        phoneNumber: typeof decoded.phone_number === "string" ? decoded.phone_number : null,
        authTime: typeof decoded.auth_time === "number" ? decoded.auth_time : null,
        issuer: decoded.iss,
        method: methodOfSignInProvider(decoded.firebase?.sign_in_provider),
      };
    },

    accountIssuer() {
      const projectId = getAuth().app.options.projectId;
      if (!projectId) throw new Error("[authBackend] Firebase の projectId が無いので発行元を決められない");
      return `${FIREBASE_ISSUER_PREFIX}${projectId}`;
    },

    async revokeSessions(accountId) {
      await nullIfNotFound(() => getAuth().revokeRefreshTokens(accountId));
    },

    async createEmailLink({ kind, email, newEmail, continueUrl }) {
      const auth = getAuth();
      switch (kind) {
        case "signIn":
          return auth.generateSignInWithEmailLink(email, { url: continueUrl, handleCodeInApp: true });
        case "passwordReset":
          return auth.generatePasswordResetLink(email, { url: continueUrl });
        case "changeEmail":
          if (!newEmail) {
            throw new TypeError("createEmailLink(changeEmail) needs newEmail");
          }
          return auth.generateVerifyAndChangeEmailLink(email, newEmail, { url: continueUrl });
      }
    },
  };
}
