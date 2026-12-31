// src/domains/core/auth/services/server/signup/submit.test.ts
// 本登録の送信: 退会より前に開いた券は、何も書かず提供元も呼ばずに 400 ticket_invalid(監査の理由 session_invalidated)。
// 相手の判断(./target.ts)は本物、読み口と書き手は偽物(DB・提供元なし)
// 実行: pnpm test src/domains/core/auth/services/server/signup/submit.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const LEFT = new Date("2026-12-01T00:00:10Z");
const calls: string[] = [];
let openedAt = LEFT;

const spy = (name: string, value?: unknown) => async () => {
  calls.push(name);
  return value;
};

mock.module("@/lib/drizzle", {
  namedExports: { db: {}, queueAfterCommit: () => {}, withAfterCommit: async () => { calls.push("transaction"); throw new Error("stop"); } },
});
mock.module("@/domains/core/coupon/services/server/couponService", { namedExports: { couponService: {} } });
mock.module("@/domains/core/legal/services/server", { namedExports: { recordTermsConsents: spy("terms") } });
mock.module("@/domains/core/user/services/server/userService", { namedExports: { userService: {} } });
mock.module("@/domains/core/userAcquisition/services/server", { namedExports: { recordSignupAcquisition: spy("acquisition") } });
mock.module("@/domains/core/userProfile/services/server/userProfileService", { namedExports: { userProfileService: {} } });
mock.module("@/featureGate", { namedExports: { gate: { enabled: () => false } } });
mock.module("../connections/store", { namedExports: { findIdentity: async () => null } });
mock.module("../emailPassword", { namedExports: { EmailPasswordClosedError: class extends DomainError {}, emailSignupOpen: () => true } });
mock.module("../identity", { namedExports: { bindVerifiedIdentity: spy("bind"), createWithIdentity: spy("create") } });
mock.module("../identity/createWithIdentity", {
  namedExports: { prepareSignupAccount: spy("prepare", { kind: "own", hash: "h" }), discardSignupAccount: spy("discard") },
});
mock.module("../postRegistrationMilestones", { namedExports: { runPostRegistrationMilestones: spy("milestones") } });
mock.module("../registrationTicket", {
  namedExports: {
    readTicket: async () => ({
      id: "t1", email: "a@example.com", entry: "signup", identity: null, destination: null, marks: null,
      expiresAt: new Date("2030-01-01T00:00:00Z"), createdAt: openedAt,
    }),
    closeTicket: spy("closeTicket", true),
  },
});
mock.module("../session/establishSession", { namedExports: { establishSession: spy("session") } });
mock.module("../signupAudit", {
  namedExports: { recordSignupFailure: async (input: { flow: string; reason: string; email: string | null }) => void calls.push(`failed:${input.flow}:${input.reason}:${input.email}`) },
});
mock.module("./externalGrants", { namedExports: { recordExternalLogin: spy("external") } });
mock.module("./consentSlots", { namedExports: { activeSignupConsents: () => [] } });

let submitSignup: typeof import("./submit").submitSignup;
before(async () => {
  const { createResolveSignupTarget } = await import("./target");
  mock.module("./bound", {
    namedExports: {
      resolveSignupTarget: createResolveSignupTarget({
        findIdentityWithUser: async () => null,
        findAccountsByEmail: async () => ({
          registered: false, means: "none", providers: [], withdrawn: true, unavailable: false, userId: "u1",
          returning: { userId: "u1", status: "withdrawn", sessionsInvalidatedAt: LEFT },
        }),
      }),
    },
  });
  ({ submitSignup } = await import("./submit"));
});
beforeEach(() => {
  calls.length = 0;
});

const submit = () =>
  submitSignup({ token: "tkt", form: { name: "はなこ", password: "new-password-2", agreeToTerms: true }, providers: [], responseCookies: {} as never });

test("退会より前に開いた券: 400 ticket_invalid、失敗の記録だけで、アカウントの用意も取引も無い", async () => {
  openedAt = new Date(LEFT.getTime() - 1000);
  await assert.rejects(submit(), (error: unknown) => error instanceof DomainError && error.status === 400 && error.code === "ticket_invalid");
  assert.deepEqual(calls, ["failed:register:session_invalidated:a@example.com"]);
});

test("退会と同じ秒に開いた券: 断らずに、アカウントの用意と取引へ進む", async () => {
  openedAt = LEFT;
  await assert.rejects(submit(), /stop/);
  assert.deepEqual(calls, ["prepare", "transaction", "discard"]);
});
