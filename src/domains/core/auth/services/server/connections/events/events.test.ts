// src/domains/core/auth/services/server/connections/events/events.test.ts
//
// 提供元の出来事の受け口・処理・後で流す・LINE の友だちの状態の検査(DB なし。受け取りの記録・送り箱・身元の表・門番・項目の一覧は偽物)。
// - 受け口: 知らない・webhook の無い提供元は 404、署名違いは 401、解けない本文は 400 / 出来事ごとに記録して処理、処理済みの重複は渡さない、
//   厳しい段は記録だけ
// - 処理: 提供元 × 種類の合う項目だけを並びの順に、身元(issuer, subject)つき / 主の無い・知らない出来事も身元 null で呼ぶ /
//   項目が投げたら印を付けず失敗を数え、上限で隔離 / 押さえられない行は skipped
// - 後で流す: webhook を受ける項目の行だけを拾い、1 回の中で失敗した行は拾い直さない
// - lineFriendStatus: 通知の許可の provider_state を follow / unfollow で、許可が無い・身元が無い・古い出来事は書かない
// 実行: pnpm test src/domains/core/auth/services/server/connections/events/events.test.ts
// (package.json に type: module が無いので tsx は CJS として読む → before() で import)
import { before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";

import type { ConnectionEvent, ConnectionProvider, ConnectionProviderRegistry } from "@/lib/authBackend/points";
import { DomainError } from "@/lib/errors";

import type { ConnectionEventHandler } from "../../../../types";

type Row = { id: string; provider: string; eventId: string; payload: unknown; processed: boolean; attempts: number; receivedAt: Date };

const state = {
  rows: [] as Row[],
  strict: false,
  locked: new Set<string>(),
  identities: new Map<string, { id: string; user_id: string; issuer: string; subject: string }>(),
  grants: new Map<string, { provider_state: Record<string, unknown> | null }>(),
  calls: [] as string[],
};

const TX = { tx: true };

mock.module("@/domains/core/providerEvent/services/server", {
  namedExports: {
    RECEIPT_MAX_ATTEMPTS: 3,
    providerEventService: {
      recordReceipt: async (input: { provider: string; eventId: string; payload: unknown }) => {
        const found = state.rows.find((row) => row.provider === input.provider && row.eventId === input.eventId);
        if (found) return { id: found.id, duplicate: true, processed: found.processed };
        const row = { id: `r${state.rows.length + 1}`, ...input, processed: false, attempts: 0, receivedAt: new Date(0) };
        state.rows.push(row);
        return { id: row.id, duplicate: false, processed: false };
      },
      claimUnprocessed: async (id: string) => {
        const row = state.rows.find((candidate) => candidate.id === id);
        if (!row || row.processed || state.locked.has(id)) return null;
        return { id: row.id, provider: row.provider, eventId: row.eventId, payload: row.payload, attemptCount: row.attempts, receivedAt: row.receivedAt };
      },
      markProcessed: async (id: string, tx: unknown) => {
        assert.equal(tx, TX, "処理済みの印は処理と同じ取引");
        const row = state.rows.find((candidate) => candidate.id === id);
        if (row) row.processed = true;
      },
      recordFailure: async (id: string) => {
        const row = state.rows.find((candidate) => candidate.id === id);
        if (!row) return 0;
        row.attempts += 1;
        return row.attempts;
      },
      listUnprocessed: async (input: { providers: readonly string[]; maxAttempts: number; limit: number }) =>
        state.rows
          .filter((row) => !row.processed && input.providers.includes(row.provider) && row.attempts < input.maxAttempts)
          .slice(0, input.limit)
          .map((row) => ({ id: row.id, provider: row.provider, eventId: row.eventId, payload: row.payload, attemptCount: row.attempts, receivedAt: row.receivedAt })),
    },
  },
});
// 送り箱の取引: 投げたら印も含めて巻き戻す(偽物は印の前に投げるので戻す物は無い)
mock.module("@/domains/core/outbox/services/server", {
  namedExports: { withOutbox: async (fn: (ctx: { tx: unknown }) => Promise<unknown>) => fn({ tx: TX }) },
});
mock.module("@/featureGate", {
  namedExports: { gate: { plugs: (list: unknown[]) => list } },
});
// 生成の一覧の偽物(同じ配列を書き換える)
const handlerList: Array<{ domain: string; name: string; requires: string[]; plug: ConnectionEventHandler }> = [];
const setHandlers = (handlers: ConnectionEventHandler[]) => {
  handlerList.length = 0;
  handlers.forEach((plug, index) => handlerList.push({ domain: "test", name: `h${index}`, requires: [], plug }));
};
mock.module("../../../../extensions/connectionEvents", {
  namedExports: { connectionEvents: handlerList },
});
mock.module("@/lib/drizzle", {
  namedExports: { isFreezeStrict: () => state.strict },
});
mock.module("../store", {
  namedExports: {
    findIdentity: async (key: { issuer: string; subject: string }) => state.identities.get(`${key.issuer}|${key.subject}`) ?? null,
    findGrant: async (identityId: string, use: string) => state.grants.get(`${identityId}|${use}`) ?? null,
    setGrantProviderState: async (identityId: string, use: string, providerState: Record<string, unknown>) => {
      const grant = state.grants.get(`${identityId}|${use}`);
      if (!grant) return false;
      grant.provider_state = providerState;
      return true;
    },
  },
});

let receive: typeof import("./receive");
let replay: typeof import("./replay");
let lineFriendStatus: ConnectionEventHandler;
before(async () => {
  receive = await import("./receive");
  replay = await import("./replay");
  lineFriendStatus = (await import("../../../../plugs/connectionEvents/lineFriendStatus")).item;
});

beforeEach(() => {
  state.rows = [];
  state.strict = false;
  state.locked = new Set();
  state.identities = new Map([["https://idp|U1", { id: "i1", user_id: "u1", issuer: "https://idp", subject: "U1" }]]);
  state.grants = new Map();
  state.calls = [];
  setHandlers([]);
  mock.method(console, "error", () => {});
});

const ISSUER = "https://idp";
let bodyEvents: ConnectionEvent[] = [];
const event = (eventId: string, kind: string, subject: string | null = "U1", at = 1000): ConnectionEvent => ({
  issuer: ISSUER,
  subject,
  eventId,
  kind,
  occurredAt: new Date(at),
  payload: { raw: eventId },
});

const provider = {
  name: "idp",
  issuer: ISSUER,
  webhook: {
    verify: (rawBody: string, headers: Headers) => headers.get("x-sig") === `ok:${rawBody}`,
    decode: (rawBody: string) => {
      if (rawBody === "broken") throw new Error("broken");
      return bodyEvents;
    },
  },
} as unknown as ConnectionProvider;
const registry = {
  findWebhook: (name: string) => (name === "idp" ? provider : null),
  listWebhooks: () => [provider],
} as unknown as ConnectionProviderRegistry;

const handler = (name: string, kinds: string[], options: { provider?: string; fail?: boolean } = {}): ConnectionEventHandler => ({
  provider: options.provider ?? "idp",
  kinds,
  async handle(ctx, tx) {
    assert.equal(tx, TX);
    state.calls.push(`${name}:${ctx.event.eventId}:${ctx.userId ?? "-"}`);
    if (options.fail) throw new Error(`${name} failed`);
  },
});

const post = (body = "b", providerName = "idp", signature: string | null = `ok:${body}`) =>
  receive.receiveConnectionEvents({
    registry,
    providerName,
    rawBody: body,
    headers: new Headers(signature ? { "x-sig": signature } : {}),
  });

test("受け口: 知らない提供元 404・署名違い 401・解けない本文 400(何も記録しない)", async () => {
  await assert.rejects(post("b", "zzz"), (e: unknown) => e instanceof DomainError && e.status === 404);
  await assert.rejects(post("b", "idp", "bad"), (e: unknown) => e instanceof DomainError && e.status === 401);
  await assert.rejects(post("broken"), (e: unknown) => e instanceof DomainError && e.status === 400);
  assert.equal(state.rows.length, 0);
});

test("受け口: 出来事ごとに記録して合う項目だけを順に呼ぶ(身元つき・主の無い出来事は null)。処理済みの重複は渡さない", async () => {
  setHandlers([handler("a", ["follow"]), handler("b", ["follow", "join"]), handler("other", ["follow"], { provider: "x" })]);
  bodyEvents = [event("E1", "follow"), event("E2", "join", null), event("E3", "follow", "U9"), event("E4", "message")];
  const result = await post();
  assert.deepEqual(result.events.map((e) => e.outcome), ["processed", "processed", "processed", "processed"]);
  assert.deepEqual(state.calls, ["a:E1:u1", "b:E1:u1", "b:E2:-", "a:E3:-", "b:E3:-"]);
  assert.ok(state.rows.every((row) => row.processed));
  assert.equal((state.rows[0]?.payload as { occurredAt: string }).occurredAt, new Date(1000).toISOString(), "記録の payload は解いた出来事");
  state.calls = [];
  bodyEvents = [event("E1", "follow")];
  assert.deepEqual((await post()).events, [{ eventId: "E1", outcome: "duplicate" }]);
  assert.deepEqual(state.calls, []);
});

test("受け口: 厳しい段は記録だけ(処理しない)、後で流す側が拾って処理する", async () => {
  setHandlers([handler("a", ["follow"])]);
  state.strict = true;
  bodyEvents = [event("E1", "follow")];
  assert.deepEqual((await post()).events, [{ eventId: "E1", outcome: "deferred" }]);
  assert.deepEqual(state.calls, []);
  assert.equal(state.rows[0]?.processed, false);
  state.strict = false;
  const result = await replay.runConnectionEventReplay({ registry, budgetMs: 10_000 });
  assert.deepEqual(result.outcomes, { processed: 1, skipped: 0, failed: 0 });
  assert.deepEqual(state.calls, ["a:E1:u1"]);
  assert.equal(state.rows[0]?.processed, true);
});

test("処理の失敗: 印を付けず数える。後で流す側は 1 回の中で拾い直さず、上限の行は拾わない(隔離)。押さえられない行は skipped", async () => {
  setHandlers([handler("bad", ["follow"], { fail: true })]);
  bodyEvents = [event("E1", "follow")];
  assert.deepEqual((await post()).events, [{ eventId: "E1", outcome: "failed" }]);
  assert.deepEqual([state.rows[0]?.processed, state.rows[0]?.attempts], [false, 1]);
  assert.deepEqual((await replay.runConnectionEventReplay({ registry, budgetMs: 10_000 })).outcomes, { processed: 0, skipped: 0, failed: 1 });
  await replay.runConnectionEventReplay({ registry, budgetMs: 10_000 });
  assert.equal(state.rows[0]?.attempts, 3);
  assert.deepEqual((await replay.runConnectionEventReplay({ registry, budgetMs: 10_000 })).outcomes, { processed: 0, skipped: 0, failed: 0 });
  setHandlers([handler("a", ["follow"])]);
  bodyEvents = [event("E2", "follow")];
  state.strict = true;
  await post();
  state.strict = false;
  state.locked.add("r2");
  assert.deepEqual((await replay.runConnectionEventReplay({ registry, budgetMs: 10_000 })).outcomes, { processed: 0, skipped: 1, failed: 0 });
});

test("lineFriendStatus: follow / unfollow で通知の許可の provider_state、許可・身元が無い・古い出来事は書かない", async () => {
  assert.equal(lineFriendStatus.provider, "line");
  const ctx = (kind: string, at: number, identity = true) => ({
    provider: "line",
    event: event("E", kind, "U1", at),
    identity: identity ? { id: "i1", userId: "u1", issuer: ISSUER, subject: "U1" } : null,
    userId: identity ? "u1" : null,
    receiptId: "r",
  });
  const tx = TX as never;
  await lineFriendStatus.handle(ctx("follow", 1000), tx);
  assert.equal(state.grants.size, 0, "許可が無ければ作らない");
  state.grants.set("i1|notify", { provider_state: { other: 1 } });
  await lineFriendStatus.handle(ctx("follow", 2000, false), tx);
  assert.deepEqual(state.grants.get("i1|notify")?.provider_state, { other: 1 });
  await lineFriendStatus.handle(ctx("follow", 2000), tx);
  assert.deepEqual(state.grants.get("i1|notify")?.provider_state, { other: 1, friend: true, changedAt: new Date(2000).toISOString() });
  await lineFriendStatus.handle(ctx("unfollow", 1500), tx);
  assert.equal(state.grants.get("i1|notify")?.provider_state?.friend, true, "古い出来事で上書きしない");
  await lineFriendStatus.handle(ctx("unfollow", 3000), tx);
  assert.equal(state.grants.get("i1|notify")?.provider_state?.friend, false);
});
