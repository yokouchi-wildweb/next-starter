// src/lib/authBackend/local/clientOperations.ts
// 画面の側の口(選ぶ点 authClient)の実装 local の操作。資格はサーバーの自前の表にあり、ログイン・ログアウトは
// 呼び手が渡すアプリのセッションの操作で行う(提供元のトークンは無い: アプリのセッションの cookie がそのままログイン)。
// 提供元の SDK の操作(トークンでのログイン・ログインの監視・コード・メールリンク・電話)は扱わない

import type { AuthClientAppSession, AuthClientOperations } from "../clientAdapter";
import { AuthOperationUnsupportedError } from "../errors";

const IMPLEMENTATION = "local";

function unsupported(operation: string): never {
  throw new AuthOperationUnsupportedError(IMPLEMENTATION, operation);
}

export function createLocalAuthClientOperations<R>(app: AuthClientAppSession<R>): AuthClientOperations<R> {
  return {
    async signInWithPassword(input) {
      const { session, result } = await app.signInWithPassword(input);
      return { session, idToken: null, app: result };
    },
    signOut: () => app.signOut(),
    // 渡す提供元のトークンは無い(アプリのセッションは cookie)
    getIdToken: async () => null,
    signInWithToken: async () => unsupported("signInWithToken"),
    observeSession: () => unsupported("observeSession"),
    verifyPasswordResetCode: async () => unsupported("verifyPasswordResetCode"),
    confirmPasswordReset: async () => unsupported("confirmPasswordReset"),
    checkActionCode: async () => unsupported("checkActionCode"),
    applyActionCode: async () => unsupported("applyActionCode"),
    isEmailSignInLink: () => unsupported("isEmailSignInLink"),
    signInWithEmailLink: async () => unsupported("signInWithEmailLink"),
    changePassword: async () => unsupported("changePassword"),
    linkPhoneNumber: async () => unsupported("linkPhoneNumber"),
  };
}
