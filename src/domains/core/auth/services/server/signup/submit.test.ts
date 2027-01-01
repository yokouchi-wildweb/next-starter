// src/domains/core/auth/services/server/signup/submit.test.ts
// 本登録の送信: 退会より前に開いた券は、何も書かず提供元も呼ばずに 400 ticket_invalid(監査の理由 session_invalidated)。
// Gmail は取引の中で箱の錠を取って相手を決め直し、その間に点違いの登録が済んでいれば 409 で何も作らない。
// 相手の判断(./target.ts)は本物、読み口と書き手は偽物(DB・提供元なし)
// 実行: pnpm test src/domains/core/auth/services/server/signup/submit.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import { DomainError } from "@/lib/errors";

const LEFT = new Date("2026-12-01T00:00:10Z");
const calls: string[] = [];
let openedAt = LEFT;
let email = "a@example.com";
/** 取引: 既定は中に入らず止める。Gmail の検査は中を走らせる */
const stopped = async (): Promise<unknown> => { throw new Error("stop"); };
let runTransaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> = stopped;
type Hit = Awaited<ReturnType<typeof import("../duplicates").findAccountsByEmail>>;
const RETURNING: Hit = {
  registered: false, means: "none", providers: [], withdrawn: true, unavailable: false, userId: "u1",
  returning: { userId: "u1", status: "withdrawn", sessionsInvalidatedAt: LEFT },
};
const NOBODY: Hit = { ...RETURNING, withdrawn: false, userId: null, returning: null };
/** 重複の確かめの答え(取引の外 / 中) */
let hits: { outside: Hit; inside: Hit } = { outside: RETURNING, inside: RETURNING };
const tx = { execute: async () => void calls.push("lock") };

const spy = (name: string, value?: unknown) => async () => {
  calls.push(name);
  return value;
};

// 退会者を戻す値はここで決める(fork が設定の上書きで refuse にしても同じ答え。断る側は ./target.test.ts)
mock.module("@/config/domains/auth.config", { defaultExport: { withdrawn: "rejoin" } });
mock.module("@/lib/drizzle", {
  namedExports: { db: {}, queueAfterCommit: () => {}, withAfterCommit: async (_tx: unknown, fn: (tx: unknown) => Promise<unknown>) => { calls.push("transaction"); return runTransaction(fn); } },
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
      id: "t1", email, entry: "signup", identity: null, destination: null, marks: null,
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
        findAccountsByEmail: async (_email, options) => {
          if (options.tx) calls.push("resolve:tx");
          return options.tx ? hits.inside : hits.outside;
        },
      }),
    },
  });
  ({ submitSignup } = await import("./submit"));
});
beforeEach(() => {
  calls.length = 0;
  openedAt = LEFT;
  email = "a@example.com";
  runTransaction = stopped;
  hits = { outside: RETURNING, inside: RETURNING };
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

test("Gmail: 用意の間に点違いの登録が済んでいたら、錠の後の決め直しで 409。何も作らず用意したアカウントを片づける", async () => {
  email = "a.bc@gmail.com";
  runTransaction = (fn) => fn(tx);
  for (const inside of [{ ...NOBODY, registered: true, means: "password" as const, userId: "u2" }, RETURNING]) {
    calls.length = 0;
    hits = { outside: NOBODY, inside };
    await assert.rejects(submit(), (error: unknown) => error instanceof DomainError && error.status === 409 && error.code === "already_registered");
    assert.deepEqual(calls, ["prepare", "transaction", "closeTicket", "lock", "resolve:tx", "discard", `failed:register:already_registered:${email}`]);
  }
});

test("Gmail: 決め直しても同じ相手なら作る所へ進む。Gmail でなければ錠も決め直しも無い", async () => {
  runTransaction = async (fn) => {
    await fn(tx).catch(() => {});
    throw new Error("stop");
  };
  for (const hit of [NOBODY, RETURNING]) {
    calls.length = 0;
    email = "a.bc@gmail.com";
    hits = { outside: hit, inside: hit };
    await assert.rejects(submit(), /stop/);
    assert.deepEqual(calls.slice(0, 6), ["prepare", "transaction", "closeTicket", "lock", "resolve:tx", "create"]);
  }
  calls.length = 0;
  email = "a.bc@example.com";
  await assert.rejects(submit(), /stop/);
  assert.deepEqual(calls.slice(0, 4), ["prepare", "transaction", "closeTicket", "create"]);
});
