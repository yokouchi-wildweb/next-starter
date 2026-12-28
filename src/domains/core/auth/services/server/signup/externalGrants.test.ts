// src/domains/core/auth/services/server/signup/externalGrants.test.ts
// 本登録の送信の外部の身元(recordExternalLogin、D149 D146)の検査(DB なし。身元の表・組の一覧・監査は偽物):
// 券が頼んだ用途のうち今も開いた物を全部付ける(login は結んだ身元の物、新しく結んだ時だけ granted)・情報は用途の和・鍵は鍵の枠を持つ用途だけ・
// 1 人の上限に達した用途は付けない・古い券(uses 無し)は login だけ
// 実行: pnpm test src/domains/core/auth/services/server/signup/externalGrants.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

const calls: string[] = [];
const granted: string[] = [];
const state = { held: 0, open: new Set(["login", "notify", "api"]) };

const connectionUseItem = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  infoAsked: ["name"],
  keyStorage: "none",
  granted: async (ctx: { userId: string }) => void granted.push(`${name}:${ctx.userId}`),
  removed: async () => {},
  ...extra,
});
const USES: Record<string, ReturnType<typeof connectionUseItem>> = {
  login: connectionUseItem("login"),
  notify: connectionUseItem("notify", { perPersonLimit: 1 }),
  api: connectionUseItem("api", { keyStorage: ["oauth2"] }),
};
mock.module("../connections/catalogOf", {
  namedExports: {
    connectionCatalogOf: () => ({
      find: (provider: string, use: string) =>
        provider === "idp" && state.open.has(use) ? { provider, use, info: use === "api" ? ["preferred_username"] : ["name"], useItem: USES[use] } : null,
    }),
  },
});
mock.module("../connections/store", {
  namedExports: {
    LOGIN_USE: "login",
    findIdentity: async () => ({ id: "idn-1" }),
    countUseGrantsOfUser: async () => state.held,
    upsertGrant: async (input: { use: string; scope: unknown }) => {
      calls.push(`grant:${input.use}:${JSON.stringify(input.scope)}`);
      return { created: true };
    },
    touchAuthenticated: async (_id: string, use: string) => void calls.push(`touch:${use}`),
    setGrantProviderState: async () => true,
    writeInfos: async (_id: string, _received: unknown, items: string[]) => void calls.push(`infos:${items.join(",")}`),
    writeKeys: async (_id: string, keys: Array<{ accessToken: string }>, slots: string[]) =>
      void calls.push(`keys:${slots.join(",")}:${keys.map((key) => key.accessToken).join(",")}`),
    unsealConnectionKeys: (keys: Array<{ slot: string; accessToken: string }> | undefined) =>
      (keys ?? []).map((key) => ({ ...key, accessToken: key.accessToken.replace("sealed:", "") })),
  },
});
mock.module("@/domains/core/auditLog/services/server", {
  namedExports: { auditLogger: { record: async (input: { action: string; metadata: { use: string } }) => void calls.push(`audit:${input.metadata.use}`) } },
});

let recordExternalLogin: typeof import("./externalGrants").recordExternalLogin;
before(async () => {
  ({ recordExternalLogin } = await import("./externalGrants"));
});
beforeEach(() => {
  calls.length = 0;
  granted.length = 0;
  state.held = 0;
  state.open = new Set(["login", "notify", "api"]);
});

const providers = [{ name: "idp", issuer: "https://idp.example" }] as never;
const external = { issuer: "https://idp.example", subject: "S1" };
const ticketOf = (identity: Record<string, unknown>) =>
  ({ identity: { issuer: external.issuer, subject: external.subject, received: { name: "たろう" }, ...identity } }) as never;
const TX = {} as never;

test("頼んだ用途を全部付ける: login は結んだ身元(新しければ granted)、ほかは許可・granted・監査、情報は和、鍵は枠を持つ用途だけ", async () => {
  const ticket = ticketOf({ uses: ["login", "notify", "api"], grantedScopes: ["s1"], keys: [{ slot: "oauth2", accessToken: "sealed:at", refreshToken: null, expiresAt: null }] });
  await recordExternalLogin(ticket, external, true, "u1", providers, TX);
  assert.deepEqual(granted, ["login:u1", "notify:u1", "api:u1"]);
  assert.deepEqual(calls, [
    "touch:login",
    'grant:notify:["s1"]',
    "touch:notify",
    "audit:notify",
    'grant:api:["s1"]',
    "touch:api",
    "audit:api",
    "infos:name,preferred_username",
    "keys:oauth2:at",
  ]);
});

test("閉じた用途・1 人の上限に達した用途は付けない。古い券(uses 無し)は login だけ、結んであった身元の login は granted なし", async () => {
  state.open.delete("api");
  state.held = 1;
  await recordExternalLogin(ticketOf({ uses: ["login", "notify", "api"] }), external, false, "u1", providers, TX);
  assert.deepEqual(granted, []);
  assert.deepEqual(calls, ["touch:login", "infos:name"]);
  calls.length = 0;
  await recordExternalLogin(ticketOf({}), external, true, "u1", providers, TX);
  assert.deepEqual(granted, ["login:u1"]);
  assert.deepEqual(calls, ["touch:login", "infos:name"]);
});
