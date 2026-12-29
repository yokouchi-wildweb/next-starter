// /mypage/account/notifications/[channel] の loader の検査(挙動の固定。guard・next/navigation・featureGate・messaging の server は偽物)。
// - 門の機能 messagingPreferences が閉 → notFound(好みは読まない)
// - 本人の好みに無い鍵・中身(種別)の無い鍵 → notFound / 在る → 鍵と表示名。住所の鍵は decode して引く
// 実行: pnpm test "src/app/(user)/(protected)/mypage/account/notifications/[channel]/_screen/loader.test.ts"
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

let enabled = true;
const asked: string[] = [];
mock.module("@/featureGate", {
  namedExports: {
    gate: {
      enabled: (name: string) => {
        asked.push(name);
        return enabled;
      },
    },
  },
});

const readFor: string[] = [];
let channels: { key: string; label: string; kinds: unknown[] }[] = [];
mock.module("@/domains/core/messaging/services/server", {
  namedExports: {
    getMessagePreferences: async (userId: string) => {
      readFor.push(userId);
      return { allOptedOut: false, categories: [], kinds: [], channels };
    },
  },
});

let load: typeof import("./loader").loadMyPageAccountNotificationChannelScreen;
before(async () => {
  ({ loadMyPageAccountNotificationChannelScreen: load } = await import("./loader"));
});
beforeEach(() => {
  currentUser = { userId: "u1", status: "active" };
  enabled = true;
  asked.length = 0;
  readFor.length = 0;
  channels = [
    { key: "email", label: "メール", kinds: [{ kind: "activity", groups: [] }] },
    { key: "line", label: "LINE", kinds: [] },
  ];
});
const run = (channel: string) => outcome(() => load({ params: Promise.resolve({ channel }) } as never));

test("messagingPreferences が閉 → notFound(好みは読まない)", async () => {
  enabled = false;
  assert.deepEqual(await run("email"), { notFound: true });
  assert.deepEqual(asked, ["messagingPreferences"]);
  assert.deepEqual(readFor, []);
});

test("在る鍵 → 鍵と表示名(本人の好みで引く)", async () => {
  assert.deepEqual(await run("email"), { value: { channelKey: "email", channelLabel: "メール" } });
  assert.deepEqual(readFor, ["u1"]);
});

test("無い鍵・中身の無い鍵 → notFound", async () => {
  assert.deepEqual(await run("push"), { notFound: true });
  assert.deepEqual(await run("line"), { notFound: true });
});

test("住所の鍵は decode して引く", async () => {
  channels = [{ key: "in app", label: "サービス内", kinds: [{ kind: "activity", groups: [] }] }];
  assert.deepEqual(await run("in%20app"), { value: { channelKey: "in app", channelLabel: "サービス内" } });
});
