// src/lib/authBackend/local/operations.ts
// 自前(local)の操作: 資格の読み書きは呼び手が渡す store、ハッシュと照合は @/lib/passwordHash。DB は読まない(D2)。
// 選択に依らず公開の入口がいつも出す(D20: 管理者の自前ログインは firebase を選んだリポでも使う)

import { hashPassword, verifyPassword } from "@/lib/passwordHash/server";

import { LOCAL_AUTH_ISSUER, type AuthAccount, type AuthOperations, type LocalCredentialRecord, type LocalCredentialStore } from "../adapter";
import {
  AuthAccountExistsError,
  AuthAccountNotFoundError,
  AuthCredentialRejectedError,
  AuthOperationUnsupportedError,
} from "../errors";

const IMPLEMENTATION = "local";

function toAccount(record: LocalCredentialRecord): AuthAccount {
  return {
    accountId: record.accountId,
    email: record.email,
    phoneNumber: record.phoneNumber,
    disabled: record.disabled,
    linkedProviders: [],
    hasPassword: record.passwordHash !== null,
  };
}

/** 呼び手の store に束ねた自前の操作 */
export function createLocalAuthOperations(store: LocalCredentialStore): AuthOperations {
  return {
    async createAccount({ email, password, displayName }) {
      if (await store.findByEmail(email)) {
        throw new AuthAccountExistsError("email");
      }
      return store.create({
        email,
        passwordHash: await hashPassword(password),
        displayName: displayName ?? null,
        phoneNumber: null,
        disabled: false,
      });
    },

    async updateAccount(accountId, input) {
      const current = await store.findById(accountId);
      if (!current) {
        throw new AuthAccountNotFoundError();
      }
      if (input.email !== undefined && input.email !== current.email) {
        const other = await store.findByEmail(input.email);
        if (other && other.accountId !== accountId) {
          throw new AuthAccountExistsError("email");
        }
      }
      const patch: Partial<Omit<LocalCredentialRecord, "accountId">> = {};
      if (input.email !== undefined) patch.email = input.email;
      if (input.password !== undefined) patch.passwordHash = await hashPassword(input.password);
      if (input.displayName !== undefined) patch.displayName = input.displayName;
      if (input.phoneNumber !== undefined) patch.phoneNumber = input.phoneNumber;
      if (input.disabled !== undefined) patch.disabled = input.disabled;
      await store.update(accountId, patch);
    },

    async deleteAccount(accountId) {
      if (await store.findById(accountId)) {
        await store.delete(accountId);
      }
    },

    async getAccount(accountId) {
      const record = await store.findById(accountId);
      return record ? toAccount(record) : null;
    },

    async findAccountByEmail(email) {
      const record = await store.findByEmail(email);
      return record ? toAccount(record) : null;
    },

    async verifyCredential(credential) {
      if (credential.kind !== "password") {
        throw new AuthOperationUnsupportedError(IMPLEMENTATION, `verifyCredential(${credential.kind})`);
      }
      const record = await store.findByEmail(credential.email);
      // 在らない・パスワード未設定・無効化も同じ拒否(どれかを外に漏らさない)。照合は在らない時も行わない: 時間差は呼び手のロックが受け持つ
      if (!record || record.disabled || !(await verifyPassword(credential.password, record.passwordHash))) {
        throw new AuthCredentialRejectedError();
      }
      return {
        accountId: record.accountId,
        email: record.email,
        phoneNumber: record.phoneNumber,
        authTime: null,
        issuer: LOCAL_AUTH_ISSUER,
        method: "pwd",
      };
    },

    accountIssuer() {
      return LOCAL_AUTH_ISSUER;
    },

    // 自前は提供元のトークンを持たない。アプリのセッションの失効は呼び手(sessions_invalidated_at、D3)
    async revokeSessions() {},

    // 自前のリンクのトークンの置き場はまだ無い(D8)。宣言の provides にも無い
    async createEmailLink() {
      throw new AuthOperationUnsupportedError(IMPLEMENTATION, "createEmailLink");
    },
  };
}
