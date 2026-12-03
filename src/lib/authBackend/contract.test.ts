// src/lib/authBackend/contract.test.ts
//
// 口 auth の契約(./contract.ts)を上流の 2 つの実装に流す(外部通信なし)。
// - local: 本物の項目 plugs/auth/local(記憶の中の store で bind)
// - firebase: 操作 firebase/operations に偽の Admin Auth を渡す(Firebase の誤りの名前 auth/… を同じ形で投げる)
// 実行: pnpm test src/lib/authBackend/contract.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, test } from "node:test";
import assert from "node:assert/strict";

import type { AuthAdapter } from "./adapter";

type FakeUser = {
  uid: string;
  email?: string;
  phoneNumber?: string;
  disabled: boolean;
  providerData: { providerId: string; uid?: string }[];
};

function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

/** createFirebaseAuthOperations が呼ぶ Admin Auth のメソッドだけの偽物 */
function createFakeFirebaseAuth() {
  const users = new Map<string, FakeUser>();
  let next = 1;
  const byEmail = (email: string) => [...users.values()].find((u) => u.email === email);
  const must = (uid: string) => {
    const user = users.get(uid);
    if (!user) throw firebaseError("auth/user-not-found");
    return user;
  };
  return {
    app: { options: { projectId: "fake-project" } },
    async createUser(props: { email: string; password: string }) {
      if (byEmail(props.email)) throw firebaseError("auth/email-already-exists");
      const user: FakeUser = { uid: `fb-${next++}`, email: props.email, disabled: false, providerData: [{ providerId: "password" }] };
      users.set(user.uid, user);
      return user;
    },
    async updateUser(uid: string, props: Record<string, unknown>) {
      const user = must(uid);
      if (typeof props.email === "string") {
        const other = byEmail(props.email);
        if (other && other.uid !== uid) throw firebaseError("auth/email-already-exists");
        user.email = props.email;
      }
      if (typeof props.disabled === "boolean") user.disabled = props.disabled;
      if ("phoneNumber" in props) {
        if (props.phoneNumber === null) {
          delete user.phoneNumber;
        } else {
          user.phoneNumber = props.phoneNumber as string;
          user.providerData.push({ providerId: "phone" });
        }
      }
      if (Array.isArray(props.providersToUnlink)) {
        user.providerData = user.providerData.filter((p) => !(props.providersToUnlink as string[]).includes(p.providerId));
      }
      return user;
    },
    async deleteUser(uid: string) {
      must(uid);
      users.delete(uid);
    },
    async getUser(uid: string) {
      return must(uid);
    },
    async getUserByEmail(email: string) {
      const user = byEmail(email);
      if (!user) throw firebaseError("auth/user-not-found");
      return user;
    },
    async verifyIdToken() {
      throw firebaseError("auth/argument-error");
    },
    async revokeRefreshTokens(uid: string) {
      must(uid);
    },
    async generateSignInWithEmailLink(email: string) {
      return `https://fake.firebaseapp.com/signin?email=${encodeURIComponent(email)}`;
    },
    async generatePasswordResetLink(email: string) {
      return `https://fake.firebaseapp.com/reset?email=${encodeURIComponent(email)}`;
    },
    async generateVerifyAndChangeEmailLink(email: string, newEmail: string) {
      return `https://fake.firebaseapp.com/change?email=${encodeURIComponent(email)}&new=${encodeURIComponent(newEmail)}`;
    },
  };
}

let authContract: typeof import("./contract").authContract;
let localAdapter: AuthAdapter;
let createFirebaseAuthOperations: typeof import("./firebase/operations").createFirebaseAuthOperations;

before(async () => {
  ({ authContract } = await import("./contract"));
  ({ adapter: localAdapter } = await import("./plugs/auth/local"));
  ({ createFirebaseAuthOperations } = await import("./firebase/operations"));
});

function assertAllPass(report: Awaited<ReturnType<typeof authContract.run>>) {
  const failed = report.results.filter((r) => r.status !== "pass");
  assert.deepEqual(failed, []);
}

test("local は口 auth の契約を満たす", async () => {
  assertAllPass(await authContract.run(localAdapter));
});

test("firebase は口 auth の契約を満たす(偽の Admin Auth)", async () => {
  const fake = createFakeFirebaseAuth();
  const operations = createFirebaseAuthOperations(() => fake as unknown as import("firebase-admin/auth").Auth);
  const adapter: AuthAdapter = { isConfigured: () => ({ configured: true }), bind: () => operations };
  // 件ごとに別のアカウントを作るので、1 つの偽物を件の間で使い回してよい
  assertAllPass(await authContract.run(adapter));
});

test("local は store の外を読まない: 渡した store だけに書く", async () => {
  const { createMemoryCredentialStore } = await import("./memoryStore");
  const store = createMemoryCredentialStore();
  const auth = localAdapter.bind(store);
  const { accountId } = await auth.createAccount({ email: "s@example.com", password: "pw-123456" });
  const record = store.records.get(accountId);
  assert.ok(record);
  assert.match(record.passwordHash ?? "", /^[0-9a-f]{32}:[0-9a-f]{128}$/);
});
