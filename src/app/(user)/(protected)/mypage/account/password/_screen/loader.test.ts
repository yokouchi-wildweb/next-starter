// /mypage/account/password の loader の行き先の検査(挙動の固定。guard・next/navigation・項目の判定・userService は偽物)。
// - 項目 password が一覧に無い → /mypage/account(レコードの取得より前)/ email 以外・メール無し → /mypage/account / email + メール有り → { email } / レコード取得の行き先は /login
// 実行: pnpm test "src/app/(user)/(protected)/mypage/account/password/_screen/loader.test.ts"
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// guard の createLoader は偽物: access の評価を飛ばし、key → load({ getUser }, ...key) を直に呼ぶ
let currentUser: Record<string, unknown> | null = null;
type Def = { key?: (props: unknown) => Promise<unknown[]>; load: (ctx: unknown, ...keys: unknown[]) => unknown };
const createLoader = (def: Def) => async (props: unknown) => {
  const keys = def.key ? await def.key(props) : [];
  return def.load({ getUser: async () => currentUser }, ...keys);
};
mock.module("@/app/(user)/(protected)/guard", { namedExports: { createLoader } });

// redirect / notFound は投げる偽物(Next と同じく以降を実行しない)。行き先を記録する
class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}
class NotFound extends Error {}
mock.module(pathToFileURL(require.resolve("next/navigation")).href, {
  namedExports: {
    redirect: (to: string) => {
      throw new Redirected(to);
    },
    notFound: () => {
      throw new NotFound();
    },
  },
});

/** loader を呼び、redirect なら行き先、notFound なら "notFound"、それ以外は返り値 */
const outcome = async (run: () => Promise<unknown>) => {
  try {
    return { value: await run() };
  } catch (e) {
    if (e instanceof Redirected) return { redirect: e.to };
    if (e instanceof NotFound) return { notFound: true };
    throw e;
  }
};

// 項目の判定は偽物: 変えられる一覧を test ごとに差し替える(本物の一覧は user の設定 account.editableItems)
const editable = new Set<string>();
mock.module("@/domains/core/user/utils/accountItems", {
  namedExports: { isAccountItemEditable: (item: string) => editable.has(item) },
});

let record: Record<string, unknown> = {};
const recordRedirects: string[] = [];
mock.module("@/domains/core/user/services/server/userService", {
  namedExports: {
    requireUserRecord: async (_user: unknown, redirectTo: string) => {
      recordRedirects.push(redirectTo);
      return record;
    },
  },
});

// 資格の要約(auth)は偽物: 本人が変えられるかを test ごとに差し替える
let selfPasswordChange = true;
mock.module("@/domains/core/auth/services/server/credentialSummary", {
  namedExports: {
    getCredentialSummary: async () => ({ hasPassword: selfPasswordChange, methods: [], selfPasswordChange }),
  },
});

let load: typeof import("./loader").loadMyPageAccountPasswordScreen;
before(async () => {
  ({ loadMyPageAccountPasswordScreen: load } = await import("./loader"));
});
beforeEach(() => {
  currentUser = { userId: "u1", status: "active" };
  recordRedirects.length = 0;
  editable.clear();
  editable.add("password");
  selfPasswordChange = true;
});
const run = () => outcome(() => load({} as never));

test("項目 password が一覧に無い → /mypage/account、レコードは取らない", async () => {
  editable.clear();
  record = { id: "u1", email: "a@example.test" };
  assert.deepEqual(await run(), { redirect: "/mypage/account" });
  assert.deepEqual(recordRedirects, []);
});

test("本人が変えられる資格でない(selfPasswordChange 偽) → /mypage/account", async () => {
  selfPasswordChange = false;
  record = { id: "u1", email: "a@example.test" };
  assert.deepEqual(await run(), { redirect: "/mypage/account" });
});

test("メール無し → /mypage/account", async () => {
  record = { id: "u1", email: null };
  assert.deepEqual(await run(), { redirect: "/mypage/account" });
});

test("変えられる資格 + メール有り → メールを返す。レコードが無いときの行き先は /login", async () => {
  record = { id: "u1", email: "a@example.test" };
  assert.deepEqual(await run(), { value: { email: "a@example.test" } });
  assert.deepEqual(recordRedirects, ["/login"]);
});
