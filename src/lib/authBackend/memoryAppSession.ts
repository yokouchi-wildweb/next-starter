// src/lib/authBackend/memoryAppSession.ts
// 記憶の中のアプリのセッションの操作(画面の側の口の契約テストと fake 用。アプリは使わない)

import type { AuthClientAppSession, AuthClientSession, PasswordSignInInput } from "./clientAdapter";
import { AuthCredentialRejectedError } from "./errors";

export type MemoryAppAccount = PasswordSignInInput & { accountId: string };

/** accounts = ログインできるアカウント。current = 今のアプリのセッション(null = ログインしていない) */
export function createMemoryAppSession(
  accounts: readonly MemoryAppAccount[],
): AuthClientAppSession & { current: AuthClientSession | null } {
  const state: { current: AuthClientSession | null } = { current: null };
  return {
    get current() {
      return state.current;
    },
    async signInWithPassword({ email, password }) {
      const account = accounts.find((a) => a.email === email);
      if (!account || account.password !== password) throw new AuthCredentialRejectedError();
      state.current = { accountId: account.accountId, email: account.email, phoneNumber: null };
      return state.current;
    },
    async signOut() {
      state.current = null;
    },
  };
}
