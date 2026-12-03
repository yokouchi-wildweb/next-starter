// src/domains/core/user/services/server/helpers/selfUpdate.test.ts
// 実行: pnpm test src/domains/core/user/services/server/helpers/selfUpdate.test.ts

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { before, mock, test } from "node:test";

import { z } from "zod";

import { userConfig } from "@/domains/user/config";
import { UserSelfUpdateSchema } from "@/domains/core/user/entities";

import { userFacingValidationMessage } from "./validationMessage";

// 自前の身元は受け口 userProviderAccount の項目(上流は auth)から: 偽物で「u-local は自前の身元を持つ」
mock.module("../creation/console/providerAccount", {
  namedExports: {
    providerAccountItem: () => ({
      localAccountOf: async (userId: string) => (userId.endsWith("-local") ? { subject: "s" } : null),
      providerAccountOf: async () => null,
    }),
  },
});

let assertSelfUpdateAllowed: typeof import("./selfUpdate").assertSelfUpdateAllowed;
let selfUpdateSchema: typeof import("./selfUpdate").selfUpdateSchema;
before(async () => {
  ({ assertSelfUpdateAllowed, selfUpdateSchema } = await import("./selfUpdate"));
});

const admin = { userId: "a", role: "admin" };
const member = { userId: "u", role: "user" };

test("非管理者の自前の身元の利用者は 400、管理者と自前の身元の無い利用者は通す(古い列は読まない)", async () => {
  await assert.rejects(assertSelfUpdateAllowed({ ...member, userId: "u-local" }), (e: { status?: number }) => e.status === 400);
  await assert.doesNotReject(assertSelfUpdateAllowed(member));
  await assert.doesNotReject(assertSelfUpdateAllowed({ ...admin, userId: "a-local" }));
});

test("本人のスキーマは管理者専用の項目を落とす", async () => {
  const parsed = await selfUpdateSchema(member).parseAsync({ role: "admin", name: "n" });
  assert.equal("role" in parsed, false);
  const byAdmin = await selfUpdateSchema(admin).parseAsync({ role: "admin" });
  assert.equal((byAdmin as { role?: string }).role, "admin");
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
