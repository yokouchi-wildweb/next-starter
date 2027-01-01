// src/domains/core/user/services/server/helpers/selfUpdate.test.ts
// 実行: pnpm test src/domains/core/user/services/server/helpers/selfUpdate.test.ts

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { before, mock, test } from "node:test";

import { z } from "zod";

import { userConfig } from "@/domains/user/config";
import { UserSelfUpdateSchema } from "@/domains/core/user/entities";
import * as realDrizzle from "@/lib/drizzle";

import { userFacingValidationMessage } from "./validationMessage";

// updateSelf は DB・提供元なしで通す(行の土台・節目・名前の規則は偽物)。
// 受け口 userProviderAccount の項目は「だれもが自前の身元を持つ」(口 auth が local の一般の利用者)
const written: Record<string, unknown>[] = [];
mock.module("../creation/console/providerAccount", {
  namedExports: {
    providerAccountItem: () => ({ localAccountOf: async () => ({ subject: "s" }), providerAccountOf: async () => null }),
  },
});
mock.module("@/lib/drizzle", {
  namedExports: { ...realDrizzle, withAfterCommit: async (_tx: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({ tx: true }) },
});
mock.module("../userBase", {
  namedExports: {
    baseOptions: { belongsToManyRelations: [] },
    userBase: {
      get: async (id: string) => ({ id, role: id === "a" ? "admin" : "user", status: "active", isDemo: false, name: "前の名前", email: "u@example.com", avatarUrl: null }),
      update: async (id: string, values: Record<string, unknown>) => {
        written.push(values);
        return { id, role: "user", ...values };
      },
    },
  },
});
mock.module("@/domains/core/user/services/server/lifecycle", {
  namedExports: { lifecycleBaseOf: (u: { id: string }) => ({ userId: u.id }), runUserLifecycle: async () => {} },
});
mock.module("@/domains/core/userProfile/services/server/userProfileService", {
  namedExports: { userProfileService: { upsertProfile: async () => {} } },
});
mock.module("./nameAvailability", {
  namedExports: {
    resolveUserNameForGuard: () => null,
    withUserNameGuard: async (_input: unknown, write: (tx: unknown) => Promise<unknown>) => write(undefined),
  },
});

let selfUpdateSchema: typeof import("./selfUpdate").selfUpdateSchema;
let updateSelf: typeof import("../wrappers/update").updateSelf;
before(async () => {
  ({ selfUpdateSchema } = await import("./selfUpdate"));
  ({ updateSelf } = await import("../wrappers/update"));
});

const admin = { userId: "a", role: "admin" };
const member = { userId: "u", role: "user" };

test("自前の身元を持つ一般の利用者は自分の名前を保存でき、管理者専用の項目は書かれない", async () => {
  written.length = 0;
  const saved = await updateSelf(member, { name: "新しい名前", role: "admin", adminMemo: "x", phoneNumber: "+819011112222" } as never);
  assert.equal(saved.name, "新しい名前");
  assert.deepEqual(written, [{ name: "新しい名前" }]);
});

test("本人のスキーマは管理者専用の項目を落とす", async () => {
  const parsed = await selfUpdateSchema(member).parseAsync({ role: "admin", name: "n" });
  assert.equal("role" in parsed, false);
  const byAdmin = await selfUpdateSchema(admin).parseAsync({ role: "admin", adminMemo: "m" });
  assert.deepEqual(byAdmin, { adminMemo: "m" }, "ロールは管理者のスキーマにも無い");
});

test("管理者本人の更新: 今と違うロールは 400 で何も書かない、同じロールは通してロールを書かない", async () => {
  written.length = 0;
  await assert.rejects(updateSelf(admin, { name: "新しい名前", role: "user" } as never), (e: { status?: number }) => e.status === 400);
  assert.deepEqual(written, []);
  await updateSelf(admin, { name: "新しい名前", role: "admin" } as never);
  assert.deepEqual(written, [{ name: "新しい名前" }]);
});

test("update はセッションを読まない", () => {
  const text = readFileSync(resolve(import.meta.dirname, "../wrappers/update.ts"), "utf8");
  assert.doesNotMatch(text, /auth\/services\/server\/session\//);
});

test("検証の文: Zod の既定の文は固定文、スキーマが書いた文はそのまま", async () => {
  const fallback = userConfig.updateValidation.fallbackMessage;
  const issueOf = (schema: z.ZodTypeAny, value: unknown) => {
    const result = schema.safeParse(value);
    assert.equal(result.success, false);
    return (result as z.SafeParseError<unknown>).error.errors[0];
  };
  assert.equal(userFacingValidationMessage(issueOf(z.string().url(), "x"), fallback), fallback);
  assert.equal(userFacingValidationMessage(issueOf(z.string().email(), "x"), fallback), fallback);
  assert.equal(userFacingValidationMessage(issueOf(z.string(), 1), fallback), fallback);
  assert.equal(userFacingValidationMessage(issueOf(z.string().min(3), "x"), fallback), fallback);
  assert.equal(userFacingValidationMessage(issueOf(z.string().refine(() => false), "x"), fallback), fallback);
  assert.equal(userFacingValidationMessage(issueOf(z.string().min(3, { message: "短い" }), "x"), fallback), "短い");
  assert.equal(userFacingValidationMessage(undefined, fallback), fallback);
  const email = await UserSelfUpdateSchema.safeParseAsync({ email: "x" });
  assert.equal(userFacingValidationMessage(email.error?.errors[0], fallback), fallback);
  const name = await UserSelfUpdateSchema.safeParseAsync({ name: "a\u0000" });
  assert.match(userFacingValidationMessage(name.error?.errors[0], fallback), /表示名/);
});
