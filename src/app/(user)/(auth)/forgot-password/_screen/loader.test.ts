// /forgot-password の loader の検査(guard・next/navigation・auth の設定は偽物)。
// - スイッチ userEmailPassword が入 → returnTo をサイト内のパスに限った行き先(外・無しは null)
// - 切(一般の利用者のメール + パスワードを止める、D141)→ notFound
// 実行: pnpm test "src/app/(user)/(auth)/forgot-password/_screen/loader.test.ts"
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// guard の createLoader は偽物: access の評価を飛ばし、key → load(ctx, ...key) を直に呼ぶ
type Def = { key?: (props: unknown) => Promise<unknown[]>; load: (ctx: unknown, ...keys: unknown[]) => unknown };
const createLoader = (def: Def) => async (props: unknown) => {
  const keys = def.key ? await def.key(props) : [];
  return def.load({}, ...keys);
};
mock.module("@/app/guard", { namedExports: { createLoader } });

class NotFound extends Error {}
mock.module(pathToFileURL(require.resolve("next/navigation")).href, {
  namedExports: {
    notFound: () => {
      throw new NotFound();
    },
  },
});

// 設定は偽物: スイッチだけを test ごとに差し替える
const authConfig = { userEmailPassword: true };
mock.module("@/domains/core/auth/config", { namedExports: { authConfig } });

let load: typeof import("./loader").loadForgotPasswordScreen;
before(async () => {
  ({ loadForgotPasswordScreen: load } = await import("./loader"));
});
beforeEach(() => {
  authConfig.userEmailPassword = true;
});

const run = async (returnTo?: string) => {
  try {
    return { value: await load({ params: Promise.resolve({}), searchParams: Promise.resolve(returnTo === undefined ? {} : { returnTo }) } as never) };
  } catch (e) {
    if (e instanceof NotFound) return { notFound: true };
    throw e;
  }
};

test("スイッチが入: returnTo のサイト内のパスが行き先、外・無しは null", async () => {
  assert.deepEqual(await run("/mypage"), { value: { destination: "/mypage" } });
  assert.deepEqual(await run("https://evil.example/"), { value: { destination: null } });
  assert.deepEqual(await run(), { value: { destination: null } });
});

test("スイッチが切: notFound", async () => {
  authConfig.userEmailPassword = false;
  assert.deepEqual(await run("/mypage"), { notFound: true });
});
