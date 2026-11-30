// src/lib/authBackend/firebaseClient/operations.ts
// 画面の側の口(選ぶ点 authClient)の実装 firebase の操作。SDK は操作を呼んだ時に loadSdk で初めて読む
// (項目を読んだだけではブラウザの SDK を読まない: 起動時の知らせが ./server から項目を読むため)。
// Firebase の誤りの名前(auth/…)だけを口の誤りに写し(元の誤りは cause に残す)、それ以外はそのまま投げる

import {
  AuthAccountExistsError,
  AuthCredentialRejectedError,
} from "../errors";
import type {
  ActionCodeInfo,
  ActionCodeOperation,
  AuthClientOperations,
  AuthClientSession,
  AuthClientSignIn,
  PhoneLinkChallenge,
} from "../clientAdapter";

/** SDK のユーザーのうち操作が使う所だけ */
export type FirebaseClientUser = {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  getIdToken(forceRefresh?: boolean): Promise<string>;
  reload(): Promise<void>;
};

/** 人の確認(reCAPTCHA)の部品。clear で片づける */
export type FirebaseClientVerifier = { clear(): void };

/**
 * 操作が呼ぶ SDK の口(auth を束ねた薄い関数だけ)。本物は ./sdk.ts、テストは偽物を渡す。
 * 名前と戻り値は firebase/auth の同じ名前の関数に揃える
 */
export type FirebaseClientSdk = {
  currentUser(): FirebaseClientUser | null;
  signInWithEmailAndPassword(email: string, password: string): Promise<{ user: FirebaseClientUser }>;
  signInWithCustomToken(token: string): Promise<{ user: FirebaseClientUser }>;
  signOut(): Promise<void>;
  onAuthStateChanged(listener: (user: FirebaseClientUser | null) => void): () => void;
  verifyPasswordResetCode(code: string): Promise<string>;
  confirmPasswordReset(code: string, newPassword: string): Promise<void>;
  checkActionCode(code: string): Promise<{ operation: string; data: { email?: string | null; previousEmail?: string | null } }>;
  applyActionCode(code: string): Promise<void>;
  signInWithEmailLink(email: string, url: string): Promise<{ user: FirebaseClientUser }>;
  updatePassword(user: FirebaseClientUser, newPassword: string): Promise<void>;
  /** onExpired = 人の確認の有効期限切れ(reCAPTCHA の expired-callback) */
  createVerifier(container: string | HTMLElement, onExpired?: () => void): FirebaseClientVerifier;
  /** add: まだ無い電話番号を結ぶ確認を始める(confirm で結ぶ) */
  linkWithPhoneNumber(
    user: FirebaseClientUser,
    phoneNumber: string,
    verifier: FirebaseClientVerifier,
  ): Promise<{ confirm(code: string): Promise<{ user: FirebaseClientUser }> }>;
  /** replace: 確認のコードを送り verificationId を返す */
  verifyPhoneNumber(phoneNumber: string, verifier: FirebaseClientVerifier): Promise<string>;
  /** replace: 今の電話番号を外し(無ければ飛ばす)、verificationId とコードで新しい番号を結ぶ */
  replacePhoneNumber(user: FirebaseClientUser, verificationId: string, code: string): Promise<{ user: FirebaseClientUser }>;
};

/** 資格が通らない名前 */
const REJECTED = new Set([
  "auth/wrong-password",
  "auth/invalid-credential",
  "auth/invalid-login-credentials",
  "auth/invalid-email",
  "auth/user-not-found",
  "auth/user-disabled",
  "auth/invalid-custom-token",
  "auth/custom-token-mismatch",
  "auth/invalid-action-code",
  "auth/expired-action-code",
  "auth/invalid-verification-code",
  "auth/code-expired",
  "auth/argument-error",
]);

/** 電話番号が別のアカウントで使われている名前 */
const PHONE_EXISTS = new Set([
  "auth/credential-already-in-use",
  "auth/provider-already-linked",
  "auth/phone-number-already-exists",
  "auth/account-exists-with-different-credential",
]);

function codeOf(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

/** Firebase の誤りの名前を口の誤りに写す。知らない名前・通信の障害はそのまま */
function mapError(error: unknown): unknown {
  const code = codeOf(error);
  if (code && REJECTED.has(code)) return new AuthCredentialRejectedError({ cause: error });
  if (code && PHONE_EXISTS.has(code)) return new AuthAccountExistsError("phoneNumber", { cause: error });
  return error;
}

async function mapped<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw mapError(error);
  }
}

function toSession(user: FirebaseClientUser): AuthClientSession {
  return { accountId: user.uid, email: user.email ?? null, phoneNumber: user.phoneNumber ?? null };
}

/** 提供元でのログインの結果(アプリのセッションの操作は使わないので app は null) */
async function toSignIn(user: FirebaseClientUser): Promise<AuthClientSignIn> {
  return { session: toSession(user), idToken: await user.getIdToken(), app: null };
}

const OPERATIONS: Record<string, ActionCodeOperation> = {
  PASSWORD_RESET: "passwordReset",
  VERIFY_AND_CHANGE_EMAIL: "changeEmail",
  EMAIL_SIGNIN: "signIn",
  VERIFY_EMAIL: "verifyEmail",
};

/** 今のログインが要る操作: 無ければ資格が無いとして拒む */
function requireUser(sdk: FirebaseClientSdk): FirebaseClientUser {
  const user = sdk.currentUser();
  if (!user) throw new AuthCredentialRejectedError({ cause: new Error("no signed-in user") });
  return user;
}

/**
 * URL がメールリンクでのログインのリンクか(SDK を読まずに字面で見る: firebase/auth の isSignInWithEmailLink と同じ見方。
 * mode=signIn と oobCode。動的リンクに包まれた link・deep_link_id の中も見る)
 */
export function isFirebaseEmailSignInLink(url: string): boolean {
  const seen = new Set<string>();
  const visit = (candidate: string | null, depth: number): boolean => {
    if (!candidate || depth > 3 || seen.has(candidate)) return false;
    seen.add(candidate);
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return false;
    }
    const params = parsed.searchParams;
    if (params.get("mode") === "signIn" && params.get("oobCode")) return true;
    return visit(params.get("link"), depth + 1) || visit(params.get("deep_link_id"), depth + 1);
  };
  return visit(url, 0);
}

/** 実装 firebase の操作。loadSdk = 呼ぶ時に SDK を読む(1 度読めば同じ物を返してよい) */
export function createFirebaseAuthClientOperations(loadSdk: () => Promise<FirebaseClientSdk>): AuthClientOperations {
  return {
    signInWithPassword: (input) =>
      mapped(async () => {
        const sdk = await loadSdk();
        const { user } = await sdk.signInWithEmailAndPassword(input.email, input.password);
        return toSignIn(user);
      }),

    signInWithToken: (token) =>
      mapped(async () => {
        const sdk = await loadSdk();
        const { user } = await sdk.signInWithCustomToken(token);
        return toSession(user);
      }),

    signOut: () => mapped(async () => (await loadSdk()).signOut()),

    observeSession(listener) {
      let stopped = false;
      let unsubscribe: (() => void) | null = null;
      void loadSdk().then((sdk) => {
        if (stopped) return;
        unsubscribe = sdk.onAuthStateChanged((user) => listener(user ? toSession(user) : null));
      });
      return () => {
        stopped = true;
        unsubscribe?.();
      };
    },

    getIdToken: (options) =>
      mapped(async () => {
        const user = (await loadSdk()).currentUser();
        if (!user) return null;
        if (options?.refresh) {
          await user.reload();
          return user.getIdToken(true);
        }
        return user.getIdToken();
      }),

    verifyPasswordResetCode: (code) => mapped(async () => (await loadSdk()).verifyPasswordResetCode(code)),

    confirmPasswordReset: (code, newPassword) => mapped(async () => (await loadSdk()).confirmPasswordReset(code, newPassword)),

    checkActionCode: (code) =>
      mapped(async (): Promise<ActionCodeInfo> => {
        const info = await (await loadSdk()).checkActionCode(code);
        return {
          operation: OPERATIONS[info.operation] ?? "other",
          email: info.data.email ?? null,
          previousEmail: info.data.previousEmail ?? null,
        };
      }),

    applyActionCode: (code) => mapped(async () => (await loadSdk()).applyActionCode(code)),

    isEmailSignInLink: isFirebaseEmailSignInLink,

    signInWithEmailLink: (input) =>
      mapped(async () => {
        if (!isFirebaseEmailSignInLink(input.url)) {
          throw new AuthCredentialRejectedError({ cause: new Error("not an email sign-in link") });
        }
        const { user } = await (await loadSdk()).signInWithEmailLink(input.email, input.url);
        return toSignIn(user);
      }),

    changePassword: (input) =>
      mapped(async () => {
        const sdk = await loadSdk();
        // 今のパスワードでログインし直して本人を確かめ、そのユーザーのパスワードを変える
        const { user } = await sdk.signInWithEmailAndPassword(input.email, input.currentPassword);
        await sdk.updatePassword(user, input.newPassword);
      }),

    linkPhoneNumber: (input) =>
      mapped(async (): Promise<PhoneLinkChallenge> => {
        const sdk = await loadSdk();
        const user = requireUser(sdk);
        // サインアップ直後など状態が揃っていない時のために、読み直してからトークンを新しくする
        await user.reload();
        await user.getIdToken(true);
        const verifier = sdk.createVerifier(input.challengeContainer, input.onChallengeExpired);
        let cleared = false;
        const clear = () => {
          if (cleared) return;
          cleared = true;
          verifier.clear();
        };
        try {
          if (input.mode === "add") {
            const confirmation = await sdk.linkWithPhoneNumber(user, input.phoneNumber, verifier);
            return {
              confirm: (code) => mapped(async () => toSignIn((await confirmation.confirm(code)).user)),
              clear,
            };
          }
          const verificationId = await sdk.verifyPhoneNumber(input.phoneNumber, verifier);
          return {
            confirm: (code) => mapped(async () => toSignIn((await sdk.replacePhoneNumber(user, verificationId, code)).user)),
            clear,
          };
        } catch (error) {
          clear();
          throw error;
        }
      }),
  };
}
