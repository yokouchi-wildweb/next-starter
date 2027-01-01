// src/lib/authBackend/firebaseClient/operations.ts
// 画面の側の口(選ぶ点 authClient)の実装 firebase の操作。SDK は操作を呼んだ時に loadSdk で初めて読む
// (項目を読んだだけではブラウザの SDK を読まない: 起動時の知らせが ./server から項目を読むため)。
// Firebase の誤りの名前(auth/…)だけを口の誤りに写し(元の誤りは cause に残す)、それ以外はそのまま投げる

import { AuthCredentialRejectedError } from "../errors";
import type {
  AuthClientOperations,
  AuthClientSession,
  AuthClientSignIn,
} from "../clientAdapter";

/** SDK のユーザーのうち操作が使う所だけ */
export type FirebaseClientUser = {
  uid: string;
  email: string | null;
  getIdToken(forceRefresh?: boolean): Promise<string>;
  reload(): Promise<void>;
};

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
  "auth/argument-error",
]);

function codeOf(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

/** Firebase の誤りの名前を口の誤りに写す。知らない名前・通信の障害はそのまま */
function mapError(error: unknown): unknown {
  const code = codeOf(error);
  if (code && REJECTED.has(code)) return new AuthCredentialRejectedError({ cause: error });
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
  return { accountId: user.uid, email: user.email ?? null };
}

/** 提供元でのログインの結果(アプリのセッションの操作は使わないので app は null) */
async function toSignIn(user: FirebaseClientUser): Promise<AuthClientSignIn> {
  return { session: toSession(user), idToken: await user.getIdToken(), app: null };
}

/** 実装 firebase の操作。loadSdk = 呼ぶ時に SDK を読む(1 度読めば同じ物を返してよい。失敗は覚えずに次の呼び出しで読み直す: @/utils/sharedLoad) */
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

    observeSession(listener, options) {
      let stopped = false;
      let unsubscribe: (() => void) | null = null;
      loadSdk().then(
        (sdk) => {
          if (stopped) return;
          unsubscribe = sdk.onAuthStateChanged((user) => listener(user ? toSession(user) : null));
        },
        (error: unknown) => {
          if (stopped) return;
          if (options?.onError) options.onError(mapError(error));
          else console.error("[authBackend] failed to load the auth SDK; observeSession is not observing", error);
        },
      );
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
  };
}
