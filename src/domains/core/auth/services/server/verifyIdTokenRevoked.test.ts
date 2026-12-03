// src/domains/core/auth/services/server/verifyIdTokenRevoked.test.ts
//
// Firebase ID トークンの検証が失効を確かめることの検査（Firebase 不要）。
// 1. src の verifyIdToken 呼び出しはすべて checkRevoked=true を渡す（呼び出しが増えても漏れない。
//    auth のサービスも verifyPhoneOtp も口 auth を通すので、呼び出しは lib/authBackend の firebase の操作だけに残る）
// 2. 失効したトークンは既存の 401 の経路で拒否される
//    - preRegister・verifyPhoneOtp: 口 auth(差し替え口の偽物)が AuthCredentialRejectedError を投げる
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { DomainError } from "@/lib/errors";

const calls: unknown[][] = [];
const portCalls: unknown[] = [];
let revoked = false;

mock.module("@/lib/firebase/server", {
  namedExports: {
    getServerAuth: () => ({
      verifyIdToken: async (...args: unknown[]) => {
        calls.push(args);
        if (revoked) {
          throw Object.assign(new Error("The Firebase ID token has been revoked."), {
            code: "auth/id-token-revoked",
          });
        }
        return { uid: "provider-uid", phone_number: "+819012345678" };
      },
    }),
  },
});
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: { userService: { findIdentityUser: async () => null } },
});
// 身元の表は偽物(身元の行が在れば login の許可も在る)
mock.module("./connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async () => (false ? { id: "idn-1", user_id: "u1" } : null),
    findGrant: async () => ({ id: "g-1" }),
    findIdentityOfUser: async () => (false ? { id: "idn-1", subject: null } : null),
    linkIdentity: async () => ({ id: "idn-1" }),
    ensureLoginGrant: async () => {},
  },
});
mock.module("./identity/linkLoginIdentity", {
  namedExports: { linkLoginIdentity: async () => ({}), linkLoginIdentityNow: async () => ({}), linkAccountIdentity: async () => null },
});

mock.module("@/domains/core/user/services/server/registration", {
  namedExports: { preRegisterFromAuth: async () => ({ id: "u1" }) },
});
mock.module("@/domains/core/user/services/server/phoneVerification", {
  namedExports: { updatePhoneVerified: async () => ({ phoneVerifiedAt: new Date() }) },
});

let preRegister: typeof import("./preRegistration").preRegister;
let verifyPhoneOtp: typeof import("@/domains/core/phoneVerification/services/server/verifyPhoneOtp").verifyPhoneOtp;
before(async () => {
  ({ preRegister } = await import("./preRegistration"));
  const { setAuthAdapterOverride, AuthCredentialRejectedError } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride({
    isConfigured: () => ({ configured: true }),
    bind: () =>
      ({
        verifyCredential: async (credential: { kind: string; token?: string }) => {
          portCalls.push(credential);
          if (revoked) throw new AuthCredentialRejectedError();
          return { accountId: "provider-uid", email: null, phoneNumber: null, authTime: null, issuer: "https://securetoken.google.com/test", method: "pwd" };
        },
      }) as unknown as import("@/lib/authBackend/server").AuthOperations,
  });
  ({ verifyPhoneOtp } = await import("@/domains/core/phoneVerification/services/server/verifyPhoneOtp"));
});

after(async () => {
  const { setAuthAdapterOverride } = await import("@/lib/authBackend/server");
  setAuthAdapterOverride(null);
});

beforeEach(() => {
  calls.length = 0;
  portCalls.length = 0;
  revoked = false;
  mock.method(console, "error", () => {});
});

const preRegisterInput = { providerType: "email", providerUid: "provider-uid", idToken: "token" };
const phoneInput = { userId: "u1", input: { phoneNumber: "+819012345678", idToken: "token" } };

async function assertRejected401(run: () => Promise<unknown>) {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof DomainError);
    assert.equal(error.status, 401);
    return true;
  });
}

test("preRegister は口 auth で idToken を検証し、失効したトークンを 401 で拒否する", async () => {
  revoked = true;
  await assertRejected401(() => preRegister(preRegisterInput));
  assert.deepEqual(portCalls, [{ kind: "idToken", token: "token" }]);
  assert.deepEqual(calls, []);
});

test("verifyPhoneOtp は口 auth で idToken を検証し、失効したトークンを 401 で拒否する", async () => {
  revoked = true;
  await assertRejected401(() => verifyPhoneOtp(phoneInput));
  assert.deepEqual(portCalls, [{ kind: "idToken", token: "token" }]);
  assert.deepEqual(calls, []);
});

/** src 以下の .ts / .tsx（テストを除く）を集める */
function listSources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "node_modules") continue;
      listSources(full, out);
    } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

test("src の Firebase Admin の verifyIdToken 呼び出しはすべて checkRevoked=true を渡す", () => {
  const srcRoot = path.resolve(__dirname, "../../../../..");
  const found: string[] = [];
  const missing: string[] = [];
  for (const file of listSources(srcRoot)) {
    const text = readFileSync(file, "utf8");
    // `auth.verifyIdToken(` の形だけを数える（lib/line の同名の自前関数は対象外）
    for (const match of text.matchAll(/\.verifyIdToken\(([^)]*)\)/g)) {
      const where = `${path.relative(srcRoot, file)}: ${match[0]}`;
      found.push(where);
      if (!/,\s*true\s*$/.test(match[1])) missing.push(where);
    }
  }
  assert.ok(found.length >= 1, `呼び出しが見つからない（検査の正規表現が古い可能性）: ${found.join(", ")}`);
  assert.deepEqual(missing, []);
});
