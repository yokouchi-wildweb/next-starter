// src/lib/authBackend/memoryAppSession.ts
// 記憶の中のアプリのセッションの操作(画面の側の口の契約テストと fake 用。アプリは使わない)

import type { AuthClientAppSession, AuthClientSession, PasswordSignInInput } from "./clientAdapter";
import { AuthCredentialRejectedError } from "./errors";

export type MemoryAppAccount = PasswordSignInInput & { accountId: string };

/** accounts = ログインできるアカウント。current = 今のアプリのセッション(null = ログインしていない)。ログインの結果 result = { accountId }(素通しの確かめ用) */
export function createMemoryAppSession(
  accounts: readonly MemoryAppAccount[],
): AuthClientAppSession<{ accountId: string }> & { current: AuthClientSession | null } {
  const state: { current: AuthClientSession | null } = { current: null };
  return {
    get current() {
      return state.current;
    },
    async signInWithPassword({ email, password }) {
      const account = accounts.find((a) => a.email === email);
      if (!account || account.password !== password) throw new AuthCredentialRejectedError();
      state.current = { accountId: account.accountId, email: account.email, phoneNumber: null };
      return { session: state.current, result: { accountId: account.accountId } };
    },
    async signOut() {
      state.current = null;
    },
  };
}
