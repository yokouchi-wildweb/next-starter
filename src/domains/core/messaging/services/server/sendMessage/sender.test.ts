// 新しい送る口(sendMessage / sendMessageToMany)の検査。DB はメモリの store、送信チャンネルはテスト用の項目(上流の項目は 0 本)。
// - 上書きを重ねて検査してから送る(enabled:false は送信を作らない・誤った定義は 500)
// - 送信の行の新しい列と、宛先 × 送信チャンネルの配達の行。宛先の無い受信者: 選んだ宛先は no_address の行、全員・ロールは行なしで数える
// - 冪等の鍵: message_dispatches と message_idempotency_keys の両方で 409
// - record meta / vars / full、required と秘密を差し込む連絡は描いた本文をどこにも残さない
// - ChannelError の分類 → 行の状態、required は要求の中で短く再送して尽きたら failed、非 required の一時は queued + next_attempt_at
// - 小さな送信は最初の束だけ要求の中、残りは queued。大きな送信・target は送信の行だけ
// - グループ宛て(D58): 送り始めに門・しまった・壊れた・人数の上限を確かめ(DomainError、送信を作らない)、定期計算の版を送信に固定する。見込みは数と上限
// - 帳簿を読む送信チャンネルで送れた宛先は端末の帳簿の last_used_at を送信チャンネルごとに 1 回記録する(自前の引き方の送信チャンネル・送れなかった宛先は記録しない、記録の失敗は送信を変えない)
// - 帳簿を読む送信チャンネルの送る直前の確かめ(D17): 送れなくなった宛先へは送らず suppressed + no_address、読めなければ送らず一時の失敗、
//   種類と購読の鍵は send にだけ渡り行・送信・事件に残らない、失効の返事(addressInvalid)の宛先は帳簿の行を消す。自前の引き方の送信チャンネルは帳簿に触らない
// - 管理の定義の送信(sendResolved の options): 記録から埋める vars の鍵は受信者ごとに定義の zod で検査して差し込み、送信の vars はその鍵を除いて検査。
//   編集した欄は送信の edited_fields(D202)。コードの送信は recipientVarKeys で名指した鍵だけを受信者ごとの値で渡せる
// - tx の道(D250): 取引の store に書き口の中では送らない(queued・processing)、sendInEntry・required・秘密は 400、storeFor が無ければ投げる
// 実行: pnpm test src/domains/core/messaging/services/server/sendMessage
import { test } from "node:test";
import assert from "node:assert/strict";

import { z } from "zod";

import { ChannelError, secretVar, type MessageRegistry } from "@/lib/messaging";
import { DomainError } from "@/lib/errors";

import { resolveDefinition } from "./definition";
import { expandBroadcastChunk, resolveTargetChunk } from "./expand";
import { hashAddress } from "./stops";
import { createMessageSender } from "./sender";
import { FIXED_NOW, TEST_CATEGORIES, createDeps, createMemoryStore, createTestChannel, defineTestMessage } from "./testHelpers";

const notice = defineTestMessage({
  key: "shop.notice",
  label: "テストの連絡",
  category: "news",
  vars: z.object({ item: z.string() }),
  layout: "card", values: { title: "{{serviceName}}: {{item}}", body: "{{recipientName}} 様 {{item}}" },
});

function setup(options: { channel?: ReturnType<typeof createTestChannel>; registry?: MessageRegistry; users?: number } = {}) {
  const store = createMemoryStore();
  for (let i = 1; i <= (options.users ?? 3); i += 1) {
    store.users.push({ id: `u${i}`, name: `利用者${i}`, email: `u${i}@example.test`, role: i === 1 ? "admin" : "user" });
    store.endpoints.push({ userId: `u${i}`, channel: "test", address: `addr-u${i}` });
  }
  const channel = options.channel ?? createTestChannel();
  const deps = createDeps({ store, channels: { test: channel }, registry: options.registry ?? {} });
  return { store, channel, deps, sender: createMessageSender(deps) };
}

async function assertDomainError(promise: Promise<unknown>, status: number) {
  await assert.rejects(promise, (error: unknown) => error instanceof DomainError && error.status === status);
}

test("d1: 上書きを重ねて送る(生成の一覧の override)", async () => {
  const registry: MessageRegistry = {
    "shop.notice": {
      key: "shop.notice",
      definition: async () => ({ message: notice }),
      override: async () => ({ messageOverride: { values: { title: "上書き {{item}}" } } }),
    },
  };
  const { sender, channel, store } = setup({ registry });
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "靴" } });
  assert.equal(channel.calls[0][0].content.title, "上書き 靴");
  // 宛先に連絡の鍵が載る(メールの送信チャンネルが連絡ごとの描き方を引く)
  assert.equal(channel.calls[0][0].messageKey, "shop.notice");
  assert.deepEqual(store.dispatches[0].headings, { test: "上書き 靴" });
});

test("d1: enabled:false の上書きは送信を作らず disabled を返す", async () => {
  const registry: MessageRegistry = {
    "shop.notice": {
      key: "shop.notice",
      definition: async () => ({ message: notice }),
      override: async () => ({ messageOverride: { enabled: false } }),
    },
  };
  const { sender, store, channel } = setup({ registry });
  const result = await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "靴" } });
  assert.equal(result.status, "disabled");
  assert.equal(result.dispatchId, null);
  assert.equal(store.dispatches.length, 0);
  assert.equal(channel.calls.length, 0);
});

test("d1: 検査に落ちる定義は 500、vars が合わなければ 400", async () => {
  const { sender } = setup();
  const broken = { ...notice, key: "Bad-Key" } as unknown as typeof notice;
  await assertDomainError(sender.sendMessage(broken, { recipient: { userId: "u2" }, vars: { item: "x" } }), 500);
  await assertDomainError(sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: 1 } }), 400);
});

test("d2: 送信の新しい列と、宛先 × 送信チャンネルの配達の行", async () => {
  const { sender, store, channel } = setup();
  const result = await sender.sendMessageToMany(notice, {
    recipients: [{ userId: "u1" }, { userId: "u2" }],
    vars: { item: "靴" },
    recipientVars: { "user:u1": { extra: "X" } },
  });
  const dispatch = store.dispatches[0];
  assert.equal(dispatch.message_key, "shop.notice");
  assert.equal(dispatch.kind, "promotion");
  assert.equal(dispatch.category, "news");
  assert.equal(dispatch.record, "vars");
  assert.equal(dispatch.source, "shop.notice");
  assert.equal(dispatch.recipient_count, 2);
  assert.equal(dispatch.actor_id, "admin-1");
  assert.deepEqual(dispatch.target, { type: "recipients", count: 2 });
  assert.deepEqual(dispatch.headings, { test: "テストサービス: 靴" });
  assert.equal(dispatch.status, "completed");
  assert.deepEqual(dispatch.channel_counts, {
    test: { targeted: 2, sent: 2, failed: 0, skipped_no_address: 0, skipped_throttled: 0, suppressed: 0 },
  });
  assert.equal(store.deliveries.length, 2);
  assert.deepEqual(store.deliveries.map((row) => row.recipient_key).sort(), ["user:u1", "user:u2"]);
  assert.ok(store.deliveries.every((row) => row.status === "sent" && row.provider === "fake"));
  // 冪等の鍵 = 配達の行の id、受信者ごとの値と共通の文脈が差し込まれる
  const sent = channel.calls[0];
  const u1 = sent.find((target) => target.userId === "u1")!;
  assert.equal(u1.idempotencyKey, store.deliveries.find((row) => row.user_id === "u1")!.id);
  assert.equal(u1.content.body, "利用者1 様 靴");
  assert.deepEqual(store.deliveries.find((row) => row.user_id === "u1")!.vars, { extra: "X" });
  assert.equal(result.deliveries.length, 2);
});

test("d2: 選んだ宛先で宛先の無い利用者は suppressed + no_address の行を返す", async () => {
  const { sender, store } = setup();
  store.endpoints = store.endpoints.filter((row) => row.userId !== "u3");
  const result = await sender.sendMessageToMany(notice, {
    recipients: [{ userId: "u2" }, { userId: "u3" }],
    vars: { item: "靴" },
  });
  const missing = result.deliveries.find((row) => row.userId === "u3")!;
  assert.equal(missing.status, "suppressed");
  assert.equal(missing.reason, "no_address");
  assert.equal(store.dispatches[0].recipient_count, 2);
  assert.equal(result.channelCounts.test.skipped_no_address, 1);
  assert.equal(result.channelCounts.test.sent, 1);
});

test("d2: 全員・ロールの展開は宛先の無い利用者の行を作らず skipped_no_address に数える", async () => {
  const { deps, store } = setup({ users: 4 });
  store.endpoints = store.endpoints.filter((row) => row.userId !== "u4");
  const first = await resolveTargetChunk(deps, { type: "all" }, null);
  assert.deepEqual(first.userIds, ["u1", "u2"]);
  const second = await resolveTargetChunk(deps, { type: "all" }, first.nextCursor);
  assert.deepEqual(second.userIds, ["u3", "u4"]);
  const chunk = await expandBroadcastChunk(deps, {
    channels: ["test"],
    userIds: second.userIds,
    stops: { kind: "promotion", required: false, category: "news" },
  });
  assert.deepEqual(chunk.planned.map((plan) => plan.recipientKey), ["user:u3"]);
  assert.deepEqual(chunk.counts.test, { targeted: 2, skippedNoAddress: 1, suppressed: 0 });
  const admins = await resolveTargetChunk(deps, { type: "role", roles: ["admin"] }, null);
  assert.deepEqual(admins.userIds, ["u1"]);
});

test("d2: 単発で見つからない利用者は 404", async () => {
  const { sender } = setup();
  await assertDomainError(sender.sendMessage(notice, { recipient: { userId: "nobody" }, vars: { item: "x" } }), 404);
});

test("d2: 送信チャンネルの項目が無い送信チャンネルは channel_off の行", async () => {
  const { sender } = setup();
  const twoChannels = defineTestMessage({ ...notice });
  const result = await sender.sendMessageToMany(
    twoChannels,
    { recipients: [{ userId: "u2" }], vars: { item: "x" }, channels: ["test", "ghost"] },
  ).catch((error) => error);
  // ghost はカテゴリーの送信チャンネルの外なので止まる(送信チャンネルは絞ることだけができる)
  assert.ok(result instanceof DomainError);
});

test("d3: 冪等の鍵は message_dispatches と message_idempotency_keys の両方で 409", async () => {
  const { sender, store } = setup();
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, idempotencyKey: "key-12345" });
  await assertDomainError(
    sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, idempotencyKey: "key-12345" }),
    409,
  );
  store.movedKeys.add("moved-key-1");
  await assertDomainError(
    sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, idempotencyKey: "moved-key-1" }),
    409,
  );
  assert.equal(store.dispatches.length, 1);
});

test("d3: 確かめた後の INSERT の UNIQUE 違反も 409", async () => {
  const { sender, store } = setup();
  store.idempotencyKeyExists = async () => false;
  store.dispatches.push({ id: "x", idempotency_key: "race-key-1" } as never);
  await assertDomainError(
    sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, idempotencyKey: "race-key-1" }),
    409,
  );
});

test("d4: record meta は vars も描画結果も残さない、full は受信者ごとの本文を残す", async () => {
  const meta = setup();
  await meta.sender.sendMessage({ ...notice, record: "meta" }, { recipient: { userId: "u2" }, vars: { item: "靴" }, recipientVars: { extra: "E" } });
  assert.equal(meta.store.dispatches[0].vars, null);
  assert.equal(meta.store.dispatches[0].rendered, null);
  assert.equal(meta.store.deliveries[0].vars, null);
  assert.equal(meta.store.deliveries[0].body, null);
  assert.deepEqual(meta.store.dispatches[0].headings, { test: "テストサービス: 靴" });

  const vars = setup();
  await vars.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "靴" }, recipientVars: { extra: "E" } });
  assert.deepEqual(vars.store.dispatches[0].vars, { item: "靴" });
  assert.deepEqual(vars.store.dispatches[0].rendered, { test: { title: "テストサービス: 靴", body: "{{recipientName}} 様 靴" } });
  assert.deepEqual(vars.store.deliveries[0].vars, { extra: "E" });
  assert.equal(vars.store.deliveries[0].body, null);

  const full = setup();
  await full.sender.sendMessage({ ...notice, record: "full" }, { recipient: { userId: "u2" }, vars: { item: "靴" } });
  assert.deepEqual(full.store.deliveries[0].body, { title: "テストサービス: 靴", body: "利用者2 様 靴" });
});

test("d4: 秘密を差し込む連絡は record full でも描いた本文を残さず、vars の写しから秘密の鍵を落とす", async () => {
  const secret = defineTestMessage({
    key: "auth.reset",
    label: "テストの連絡",
    category: "account",
    record: "full",
    vars: z.object({ resetUrl: secretVar(z.string()), item: z.string() }),
    layout: "card", values: { title: "再設定 {{item}} {{resetUrl}}", body: "{{resetUrl}}" },
  });
  const failing = createTestChannel("test", (target) => ({
    address: target.address,
    kind: "permanent",
    reason: "invalid_address",
    message: `rejected ${String(target.content.body)}`,
  }));
  const { sender, store, channel } = setup({ channel: failing });
  await sender.sendMessage(secret, { recipient: { userId: "u2" }, vars: { resetUrl: "https://x/TOKEN", item: "A" } });
  assert.equal(channel.calls[0][0].content.body, "https://x/TOKEN");
  const dump = JSON.stringify({ dispatches: store.dispatches, deliveries: store.deliveries });
  assert.ok(!dump.includes("TOKEN"), dump);
  assert.deepEqual(store.dispatches[0].vars, { item: "A" });
  assert.equal(store.dispatches[0].rendered, null);
  assert.deepEqual(store.dispatches[0].headings, { test: "再設定 A {{resetUrl}}" });
  assert.equal(store.deliveries[0].last_error, "invalid_address");
});

test("d4: required は vars の写しも本文も残さない", async () => {
  const required = defineTestMessage({ ...notice, key: "auth.verify", label: "テストの連絡", category: "accountEmail", required: true });
  // required は email を外せないので、テストの送信チャンネルを email の鍵で置く
  const email = createTestChannel("email");
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: "u2@example.test" });
  store.endpoints.push({ userId: "u2", channel: "email", address: "u2@example.test" });
  const deps = createDeps({ store, channels: { email } });
  const requiredEmail = {
    ...required,
    layout: "card", values: { title: "確認 {{item}}", body: "{{item}} です" },
  } as unknown as typeof notice;
  await createMessageSender(deps).sendMessage(requiredEmail, { recipient: { userId: "u2" }, vars: { item: "靴" } });
  assert.equal(store.dispatches[0].vars, null);
  assert.equal(store.dispatches[0].rendered, null);
  assert.equal(store.deliveries[0].body, null);
  assert.equal(store.deliveries[0].status, "sent");
  assert.deepEqual(store.dispatches[0].headings, { email: "確認 靴" });
});

test("d5: ChannelError の分類を行の状態に写す(permanent → failed、unknown・例外 → unknown、transient → queued + next_attempt_at)", async () => {
  const kinds: Record<string, "permanent" | "unknown" | "transient" | "throw"> = {
    "addr-u1": "permanent",
    "addr-u2": "unknown",
    "addr-u3": "transient",
  };
  const channel = createTestChannel("test", (target) => ({
    address: target.address,
    kind: kinds[target.address] as "permanent" | "unknown" | "transient",
    reason: "provider_error",
  }));
  const { sender, store } = setup({ channel });
  const result = await sender.sendMessageToMany(notice, {
    recipients: [{ userId: "u1" }, { userId: "u2" }, { userId: "u3" }],
    vars: { item: "x" },
  });
  const byUser = (id: string) => store.deliveries.find((row) => row.user_id === id)!;
  // 最初の束は 2 件(inRequestBatchSize)、u3 は送らず queued のまま
  assert.equal(byUser("u1").status, "failed");
  assert.equal(byUser("u2").status, "unknown");
  assert.equal(byUser("u3").status, "queued");
  assert.equal(byUser("u3").attempts, 0);
  assert.equal(result.queuedCount, 1);
  assert.equal(store.dispatches[0].status, "processing");

  const transient = setup({ channel: createTestChannel("test", (target) => ({ address: target.address, kind: "transient", reason: "rate_limited" })) });
  await transient.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  const row = transient.store.deliveries[0];
  assert.equal(row.status, "queued");
  assert.equal(row.attempts, 1);
  assert.equal(row.next_attempt_at?.toISOString(), new Date(FIXED_NOW.getTime() + 60_000).toISOString());
  assert.equal(transient.store.dispatches[0].status, "processing");

  const thrown = setup({ channel: createTestChannel("test", () => "throw") });
  await thrown.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(thrown.store.deliveries[0].status, "unknown");
  assert.equal(thrown.store.dispatches[0].status, "completed_with_failures");

  const channelError = createTestChannel("test", () => "throw");
  channelError.send = async () => {
    throw new ChannelError({ message: "down", kind: "permanent", channel: "test", reason: "auth_failed" });
  };
  const permanent = setup({ channel: channelError });
  await permanent.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(permanent.store.deliveries[0].status, "failed");
  assert.equal(permanent.store.deliveries[0].last_error, "auth_failed: down");
});

test("d5: 秘密・required の連絡は一時の失敗を要求の中で短く再送し、尽きたら failed", async () => {
  const secret = defineTestMessage({ ...notice, key: "auth.code", vars: z.object({ item: secretVar(z.string()) }) });
  let failUntil = 2;
  const channel = createTestChannel("test", (target, call) =>
    call <= failUntil ? { address: target.address, kind: "transient", reason: "rate_limited" } : { address: target.address, kind: "sent" },
  );
  const ok = setup({ channel });
  await ok.sender.sendMessage(secret, { recipient: { userId: "u2" }, vars: { item: "123456" } });
  assert.equal(ok.store.deliveries[0].status, "sent");
  assert.equal(ok.store.deliveries[0].attempts, 3);
  assert.deepEqual(ok.deps.slept, [1, 1]);

  failUntil = 99;
  const ng = setup({ channel });
  await ng.sender.sendMessage(secret, { recipient: { userId: "u2" }, vars: { item: "123456" } });
  assert.equal(ng.store.deliveries[0].status, "failed");
  assert.equal(ng.store.deliveries[0].next_attempt_at, null);
  assert.equal(ng.store.dispatches[0].status, "completed_with_failures");
});

test("小さな送信は最初の束だけ送り、残りは queued + next_attempt_at=now で cron に任せる", async () => {
  const { sender, store, channel } = setup({ users: 5 });
  const result = await sender.sendMessageToMany(notice, {
    recipients: ["u1", "u2", "u3", "u4", "u5"].map((userId) => ({ userId })),
    vars: { item: "x" },
    recipientVars: { "user:u5": { extra: "E5" } },
  });
  assert.equal(channel.calls[0].length, 2);
  assert.equal(result.queuedCount, 3);
  const queued = store.deliveries.filter((row) => row.status === "queued");
  assert.equal(queued.length, 3);
  assert.ok(queued.every((row) => row.next_attempt_at?.getTime() === FIXED_NOW.getTime()));
  // cron が描くために受信者ごとの値は残す
  assert.deepEqual(store.deliveries.find((row) => row.user_id === "u5")!.vars, { extra: "E5" });
  assert.equal(store.dispatches[0].status, "processing");
  assert.equal(store.dispatches[0].completed_at, null);
});

test("大きな送信と target は送信の行だけ書き、展開しない", async () => {
  const { sender, store, channel } = setup({ users: 6 });
  const large = await sender.sendMessageToMany(notice, {
    recipients: ["u1", "u2", "u3", "u4", "u5", "u6"].map((userId) => ({ userId })),
    vars: { item: "x" },
  });
  assert.equal(large.status, "processing");
  assert.equal(store.deliveries.length, 0);
  assert.equal(store.dispatches[0].recipient_count, 6);
  assert.equal((store.dispatches[0].target as { type: string }).type, "recipients");

  const all = await sender.sendMessageToMany({ ...notice, record: "meta" }, { target: { type: "all" }, vars: { item: "x" }, showToLaterSignups: true });
  assert.equal(all.status, "processing");
  assert.deepEqual(store.dispatches[1].target, { type: "all" });
  assert.equal(store.dispatches[1].show_to_later_signups, true);
  // cron が描くために vars を持つ(record meta は cron が終わりに消す)
  assert.deepEqual(store.dispatches[1].vars, { item: "x" });
  assert.equal(channel.calls.length, 0);
});

test("グループ宛て(D58): 送り始めに確かめ、送信の行だけ書き(定期計算の版を固定)、門が閉・上限・グループの誤りは送信を作らない", async () => {
  const { DomainError: Err } = await import("@/lib/errors");
  const targets: Record<string, { count: number; version: number | null } | Error> = {
    scheduled: { count: 2, version: 7 },
    fixed: { count: 1, version: null },
    big: { count: 11, version: null },
    archived: new Err("グループ「x」はしまってあります", { status: 409 }),
  };
  let open = true;
  const groups = {
    enabled: () => open,
    async sendTarget(groupId: string) {
      const target = targets[groupId];
      if (!target) throw new Err("グループがありません", { status: 404 });
      if (target instanceof Error) throw target;
      return { count: target.count, memberLimit: 10, overLimit: target.count > 10, version: target.version };
    },
    memberWhere: async () => {
      throw new Error("送る口は呼ばない");
    },
  };
  const store = createMemoryStore();
  const sender = createMessageSender(createDeps({ store, channels: { test: createTestChannel() }, groups }));
  const send = (groupId: string) => sender.sendMessageToMany(notice, { target: { type: "group", groupId }, vars: { item: "x" } });

  const result = await send("scheduled");
  assert.equal(result.status, "processing");
  assert.deepEqual(store.dispatches[0].target, { type: "group", groupId: "scheduled", version: 7 });
  assert.equal(store.dispatches[0].expand_cursor, null);
  assert.equal(store.deliveries.length, 0);
  await send("fixed");
  assert.deepEqual(store.dispatches[1].target, { type: "group", groupId: "fixed", version: null });

  await assertDomainError(send("big"), 409);
  await assertDomainError(send("archived"), 409);
  await assertDomainError(send("missing"), 404);
  open = false;
  await assertDomainError(send("fixed"), 404);
  assert.equal(store.dispatches.length, 2, "誤りの時は送信を作らない");
  await assertDomainError(createMessageSender(createDeps({ store, channels: { test: createTestChannel() } })).sendMessageToMany(notice, { target: { type: "group", groupId: "fixed" }, vars: { item: "x" } }), 404);
  open = true;

  // 見込み: 数と上限(超えても投げない)
  assert.deepEqual(await sender.estimateRecipients({ target: { type: "group", groupId: "big" } }), {
    count: 11,
    fixedAtSend: true,
    memberLimit: 10,
    overLimit: true,
  });
  await assertDomainError(sender.estimateRecipients({ target: { type: "group", groupId: "archived" } }), 409);
  open = false;
  await assertDomainError(sender.estimateRecipients({ target: { type: "group", groupId: "fixed" } }), 404);
});

test("秘密・required の連絡は target と大きな送信を拒む", async () => {
  const secret = defineTestMessage({ ...notice, key: "auth.code", vars: z.object({ item: secretVar(z.string()) }) });
  const { sender, store } = setup();
  await assertDomainError(sender.sendMessageToMany(secret, { target: { type: "all" }, vars: { item: "1" } }), 400);
  assert.equal(store.dispatches.length, 0);
});

test("受信者ごとの値で vars の鍵と共通の文脈は上書きできない", async () => {
  const { sender } = setup();
  await assertDomainError(
    sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, recipientVars: { recipientName: "偽" } }),
    400,
  );
  await assertDomainError(
    sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" }, recipientVars: { item: "y" } }),
    400,
  );
});

test("enrichers の provides を差し込み、返値は zod で検査する", async () => {
  const { store, channel } = setup();
  const deps = createDeps({
    store,
    channels: { test: channel },
    enrichers: {
      points: {
        key: "points",
        target: { messages: ["shop.notice"] },
        provides: z.object({ extra: z.string() }),
        aliases: { extra: "おまけ" },
        resolve: ({ recipient }) => ({ extra: `pt-${recipient.userId}` }),
      },
    },
  });
  const withPoints = defineTestMessage({ ...notice, layout: "card", values: { title: "t", body: "{{recipientName}} 様 {{item}} {{extra}}" } });
  await createMessageSender(deps).sendMessage(withPoints, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(channel.calls[0][0].content.body, "利用者2 様 x pt-u2");
  // 当たる enricher が無ければ {{extra}} は定義の検査で落ちる
  await assertDomainError(
    createMessageSender({ ...deps, enrichers: {} }).sendMessage(withPoints, { recipient: { userId: "u2" }, vars: { item: "x" } }),
    500,
  );
  // 返値が provides に合わなければ 500
  const badDeps = createDeps({
    store,
    channels: { test: channel },
    enrichers: { points: { key: "points", target: { all: true }, provides: z.object({ extra: z.string() }), aliases: { extra: "おまけ" }, resolve: () => ({ extra: 1 }) } },
  });
  await assertDomainError(
    createMessageSender(badDeps).sendMessage(withPoints, { recipient: { userId: "u2" }, vars: { item: "x" } }),
    500,
  );
});

test("enrichers の当て先(D127): カテゴリー・種別・全部で当て、当たらない連絡には値も鍵も無い", async () => {
  const enricher = (target: Record<string, unknown>) => ({
    points: { key: "points", target, provides: z.object({ extra: z.string() }), aliases: { extra: "おまけ" }, resolve: () => ({ extra: "当たった" }) },
  });
  const withPoints = defineTestMessage({ ...notice, layout: "card", values: { title: "t", body: "{{extra}}" } });
  // notice のカテゴリー news = 種別 promotion
  for (const target of [{ categories: ["news"] }, { kinds: ["promotion"] }, { all: true }, { messages: ["x.y"], kinds: ["promotion"] }]) {
    const { store, channel } = setup();
    const deps = createDeps({ store, channels: { test: channel }, enrichers: enricher(target) as never });
    await createMessageSender(deps).sendMessage(withPoints, { recipient: { userId: "u2" }, vars: { item: "x" } });
    assert.equal(channel.calls[0][0].content.body, "当たった", JSON.stringify(target));
  }
  for (const target of [{ categories: ["account"] }, { kinds: ["direct"] }, {}]) {
    const { store, channel } = setup();
    const deps = createDeps({ store, channels: { test: channel }, enrichers: enricher(target) as never });
    // 当たらなければ {{extra}} は定義の検査で落ちる(使える鍵も当て先で選ぶ)
    await assertDomainError(createMessageSender(deps).sendMessage(withPoints, { recipient: { userId: "u2" }, vars: { item: "x" } }), 500);
  }
});

test("複数の宛先は 1 行の targets にまとめ、1 つでも sent なら sent", async () => {
  const channel = createTestChannel("test", (target) =>
    target.address === "addr-b" ? { address: target.address, kind: "sent" } : { address: target.address, kind: "permanent", reason: "invalid_address" },
  );
  const { sender, store } = setup({ channel });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-b" });
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  const row = store.deliveries[0];
  assert.equal(row.status, "sent");
  assert.equal(row.targets?.length, 2);
  assert.deepEqual(channel.calls[0].map((target) => target.idempotencyKey), [`${row.id}:0`, `${row.id}:1`]);
});

test("宛先を直に渡す受信者は addr:<hash> の鍵で送る", async () => {
  const { sender, store, channel } = setup();
  await sender.sendMessage(notice, { recipient: { channel: "test", address: "Direct@Example.test" }, vars: { item: "x" } });
  assert.match(store.deliveries[0].recipient_key, /^addr:[0-9a-f]{64}$/);
  assert.equal(channel.calls[0][0].userId, null);
  assert.equal(channel.calls[0][0].content.body, " 様 x");
});

test("enabled: false の送信チャンネルは項目が無い送信チャンネルと同じく channel_off で送らない", async () => {
  const off = createTestChannel("test");
  off.enabled = false;
  const { sender, store } = setup({ channel: off });
  const result = await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(result.deliveries[0].status, "suppressed");
  assert.equal(result.deliveries[0].reason, "channel_off");
  assert.equal(off.calls.length, 0);
  assert.equal(store.dispatches[0].channel_counts?.test.suppressed, 1);
});

test("配信停止(D35): 選んだ宛先で止めた受信者は理由つきの suppressed の行、recipient_count から引く", async () => {
  const { sender, store, channel } = setup();
  store.preferences.push({ userId: "u1", category: "news", channel: "test" });
  store.suppressions.push({ channel: "test", addressHash: hashAddress("addr-u2"), reason: "complaint", scope: "*" });
  const result = await sender.sendMessageToMany(notice, {
    recipients: [{ userId: "u1" }, { userId: "u2" }, { userId: "u3" }],
    vars: { item: "x" },
  });
  const byUser = (id: string) => result.deliveries.find((row) => row.userId === id)!;
  assert.deepEqual([byUser("u1").status, byUser("u1").reason], ["suppressed", "preference"]);
  assert.deepEqual([byUser("u2").status, byUser("u2").reason], ["suppressed", "suppression"]);
  assert.equal(byUser("u3").status, "sent");
  assert.equal(store.dispatches[0].recipient_count, 1);
  assert.equal(result.channelCounts.test.suppressed, 2);
  assert.deepEqual(channel.calls.flat().map((t) => t.userId), ["u3"]);
});

test("配信停止(D35): 好みに従う連絡の宛先に category と List-Unsubscribe のヘッダが付き、取引の連絡には付かない", async () => {
  const { sender, channel } = setup();
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  const [sent] = channel.calls[0];
  assert.equal(sent.category, "news");
  assert.deepEqual(sent.headers, {
    "List-Unsubscribe": "<https://example.test/u?r=user:u2&c=news&ch=test>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  });

  const tx = setup();
  await tx.sender.sendMessage({ ...notice, category: "account" }, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(tx.channel.calls[0][0].category, undefined);
  assert.equal(tx.channel.calls[0][0].headers, undefined);
});

test("配信停止: 停止の URL の中身に連絡の鍵と送信の id が載る(停止を連絡・送信に結ぶ)", async () => {
  const { store, channel } = setup();
  const payloads: Record<string, unknown>[] = [];
  const deps = createDeps({
    store,
    channels: { test: channel },
    unsubscribe: {
      configured: () => true,
      url: (payload) => {
        payloads.push(payload);
        return "https://example.test/u";
      },
    },
  });
  const result = await createMessageSender(deps).sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.deepEqual(payloads, [
    { recipientKey: "user:u2", category: "news", channel: "test", messageKey: "shop.notice", dispatchId: result.dispatchId },
  ]);
});

test("配信停止(D57): 鍵が無い時は category だけ付き headers は付かない(送信チャンネルが鍵の無い印として扱う)", async () => {
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2" });
  const channel = createTestChannel();
  const deps = createDeps({ store, channels: { test: channel } });
  deps.unsubscribe = { configured: () => false, url: () => "never" };
  await createMessageSender(deps).sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(channel.calls[0][0].category, "news");
  assert.equal(channel.calls[0][0].headers, undefined);
});

test("d4: 帳簿を読む送信チャンネルで送れた宛先だけ last_used_at を送信チャンネルごとに 1 回記録する", async () => {
  const channel = createTestChannel("test", (target) =>
    target.address === "addr-u1"
      ? { address: target.address, kind: "permanent", reason: "provider_error" }
      : { address: target.address, kind: "sent", provider: "fake" },
  );
  const { sender, store } = setup({ channel });
  await sender.sendMessageToMany(notice, { recipients: [{ userId: "u1" }, { userId: "u2" }], vars: { item: "x" } });
  assert.equal(store.endpointTouches.length, 1);
  assert.deepEqual(store.endpointTouches[0], { channel: "test", entries: [{ userId: "u2", address: "addr-u2" }], at: FIXED_NOW });

  // 送れた宛先が無ければ呼ばない
  const failing = setup({ channel: createTestChannel("test", (target) => ({ address: target.address, kind: "permanent", reason: "provider_error" })) });
  await failing.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(failing.store.endpointTouches.length, 0);
});

test("d4: 自前の宛先の引き方を持つ送信チャンネルは帳簿に記録しない、記録が失敗しても送信は sent のまま", async () => {
  const own = { ...createTestChannel("test"), resolveAddresses: async (ids: readonly string[]) => ids.map((userId) => ({ userId, address: `own-${userId}` })) };
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: "u2@example.test" });
  const deps = createDeps({ store, channels: { test: own } });
  await createMessageSender(deps).sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(store.deliveries[0].status, "sent");
  assert.equal(store.endpointTouches.length, 0);

  const broken = setup();
  broken.store.touchEndpoints = async () => {
    throw new Error("db down");
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    await broken.sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  } finally {
    console.warn = warn;
  }
  assert.equal(broken.store.deliveries[0].status, "sent");
});

/** 警告を黙らせて集める */
async function collectWarnings(run: () => Promise<unknown>): Promise<string[]> {
  const lines: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void lines.push(args.map(String).join(" "));
  try {
    await run();
  } finally {
    console.warn = warn;
  }
  return lines;
}

test("送る直前の確かめ: 種類と購読の鍵は send に渡り、行・送信・事件には残らない", async () => {
  const { sender, store, channel, deps } = setup();
  deps.eventTypes = new Set(["delivery.sent", "dispatch.completed"]);
  Object.assign(store.endpoints[1], { kind: "web", keys: { p256dh: "secret-p", auth: "secret-a" } });
  await sender.sendMessageToMany({ ...notice, record: "full" }, { recipients: [{ userId: "u1" }, { userId: "u2" }], vars: { item: "x" } });
  const sent = channel.calls[0];
  assert.deepEqual(sent.find((target) => target.userId === "u1")!.endpoint, { kind: null, keys: null });
  assert.deepEqual(sent.find((target) => target.userId === "u2")!.endpoint, { kind: "web", keys: { p256dh: "secret-p", auth: "secret-a" } });
  // 送信チャンネルごとに 1 回で読む
  assert.deepEqual(store.endpointChecks.map((check) => check.addresses.sort()), [["addr-u1", "addr-u2"]]);
  assert.ok(store.events.length > 0);
  assert.ok(!JSON.stringify([store.dispatches, store.deliveries, store.events]).includes("secret-"));
});

test("送る直前の確かめ: 送れなくなった・持ち主の替わった宛先へは送らず suppressed + no_address、事件の理由も同じ", async () => {
  const { sender, store, channel, deps } = setup();
  deps.eventTypes = new Set(["delivery.suppressed"]);
  store.endpoints[1].lapsed = true;
  // u3 の行は、宛先を引いた後に u1 へ付け替わる
  const find = store.findActiveEndpoints;
  store.findActiveEndpoints = async (key, ids) => {
    const found = await find(key, ids);
    store.endpoints[2].userId = "u1";
    return found;
  };
  const result = await sender.sendMessageToMany(notice, { recipients: [{ userId: "u2" }, { userId: "u3" }], vars: { item: "x" } });
  assert.equal(channel.calls.length, 0);
  for (const row of store.deliveries) {
    assert.equal(row.status, "suppressed");
    assert.equal(row.reason, "no_address");
    assert.equal(row.next_attempt_at, null);
    assert.equal(row.attempts, 0);
  }
  assert.deepEqual(result.deliveries.map((row) => row.reason), ["no_address", "no_address"]);
  assert.equal(result.status, "completed");
  assert.deepEqual(store.events.map((event) => event.payload), [{ reason: "no_address" }, { reason: "no_address" }]);
});

test("送る直前の確かめ: 宛先の 1 つだけ外れた行は、ほかの宛先の結果で決まる", async () => {
  const { sender, store, channel } = setup();
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2-old", lapsed: true });
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.deepEqual(channel.calls[0].map((target) => target.address), ["addr-u2"]);
  assert.equal(store.deliveries[0].status, "sent");
  assert.equal(store.deliveries[0].reason ?? null, null);
  assert.deepEqual((store.deliveries[0].targets ?? []).map((target) => [target.address, target.status]), [
    ["addr-u2", "sent"],
    ["addr-u2-old", "suppressed"],
  ]);
});

test("送る直前の確かめ: 帳簿を読めなければ送らず一時の失敗、警告に誤りの本体を出さない", async () => {
  const { sender, store, channel } = setup();
  store.findLiveEndpoints = async () => {
    throw Object.assign(new Error("Failed query params: addr-u2"), { cause: { code: "57P01" } });
  };
  const warnings = await collectWarnings(() => sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } }));
  assert.equal(channel.calls.length, 0);
  assert.equal(store.deliveries[0].status, "queued");
  assert.equal(store.deliveries[0].attempts, 1);
  assert.equal(store.deliveries[0].last_error, "endpoint_check_failed");
  assert.ok(store.deliveries[0].next_attempt_at);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /57P01/);
  assert.doesNotMatch(warnings[0], /addr-u2/);
});

test("送る直前の確かめ: 要求の中の短い再送の周回でも読み直す", async () => {
  const required = defineTestMessage({ ...notice, key: "auth.verify", label: "テストの連絡", category: "accountEmail", required: true });
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "email", address: "addr-u2" });
  const channel = createTestChannel("email", (target) => {
    store.endpoints[0].lapsed = true; // 1 回目の送信の間に送れなくなる
    return { address: target.address, kind: "transient", reason: "rate_limited" };
  });
  await createMessageSender(createDeps({ store, channels: { email: channel } })).sendMessage(required, {
    recipient: { userId: "u2" },
    vars: { item: "x" },
  });
  assert.equal(channel.calls.length, 1);
  assert.equal(store.endpointChecks.length, 2);
  assert.equal(store.deliveries[0].status, "suppressed");
  assert.equal(store.deliveries[0].reason, "no_address");
});

test("失効の返事: その宛先の行だけを消し、消せなくても結果は変わらない。印の無い恒久の失敗では消さない", async () => {
  const behave = (target: { address: string }) =>
    ({ address: target.address, kind: "permanent", reason: "gone", ...(target.address === "addr-u1" ? { addressInvalid: true } : {}) }) as const;
  const { sender, store } = setup({ channel: createTestChannel("test", behave) });
  await sender.sendMessageToMany(notice, { recipients: [{ userId: "u1" }, { userId: "u2" }], vars: { item: "x" } });
  assert.deepEqual(store.endpointRemovals, [{ channel: "test", entries: [{ userId: "u1", address: "addr-u1" }], checkedAt: FIXED_NOW }]);
  assert.deepEqual(store.endpoints.map((row) => row.address), ["addr-u2", "addr-u3"]);
  assert.ok(store.deliveries.every((row) => row.status === "failed"));

  const broken = setup({ channel: createTestChannel("test", behave) });
  broken.store.removeInvalidEndpoints = async () => {
    throw new Error("Failed query params: addr-u1");
  };
  const warnings = await collectWarnings(() => broken.sender.sendMessage(notice, { recipient: { userId: "u1" }, vars: { item: "x" } }));
  assert.equal(broken.store.deliveries[0].status, "failed");
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(warnings[0], /addr-u1/);
});

test("自前の宛先の引き方を持つ送信チャンネルは、帳簿の確かめも失効の消しもせず、種類と鍵も付かない", async () => {
  const own = {
    ...createTestChannel("test", (target) => ({ address: target.address, kind: "permanent", reason: "gone", addressInvalid: true })),
    resolveAddresses: async (ids: readonly string[]) => ids.map((userId) => ({ userId, address: `own-${userId}` })),
  };
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  await createMessageSender(createDeps({ store, channels: { test: own } })).sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "x" } });
  assert.equal(own.calls.length, 1);
  assert.equal("endpoint" in own.calls[0][0], false);
  assert.equal(store.endpointChecks.length, 0);
  assert.equal(store.endpointRemovals.length, 0);
});

test("送信チャンネルはカテゴリーから(D86): channels はその送信の絞りだけ、カテゴリーの外と空は 400、送信に使った送信チャンネルが残る", async () => {
  const both = defineTestMessage({
    key: "shop.both",
    label: "テストの連絡",
    category: "newsInApp",
    vars: z.object({ item: z.string() }),
    layout: "card",
    values: { title: "{{item}}", body: "{{item}}" },
  });
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2" });
  const inApp = createTestChannel("inApp");
  inApp.resolveAddresses = async (ids) => ids.map((userId) => ({ userId, address: userId }));
  const deps = createDeps({ store, channels: { test: createTestChannel(), inApp } });
  const sender = createMessageSender(deps);
  // 省略 = カテゴリーの送信チャンネルの全部
  await sender.sendMessage(both, { recipient: { userId: "u2" }, vars: { item: "a" } });
  assert.deepEqual(store.dispatches[0].channels, ["test", "inApp"]);
  // 絞る(その送信に使った送信チャンネルだけが送信に残る)
  await sender.sendMessage(both, { recipient: { userId: "u2" }, vars: { item: "b" }, channels: ["inApp"] });
  assert.deepEqual(store.dispatches[1].channels, ["inApp"]);
  // カテゴリーの外は足せない・空は拒む
  await assertDomainError(sender.sendMessage(both, { recipient: { userId: "u2" }, vars: { item: "c" }, channels: ["test", "line"] }), 400);
  await assertDomainError(sender.sendMessage(both, { recipient: { userId: "u2" }, vars: { item: "d" }, channels: [] }), 400);
  assert.equal(store.dispatches.length, 2);
});

test("送信チャンネルの固定(D212): コードの送信は off を落とし、管理の絞りは on を必ず含め off は 400(resolveChannels)", async () => {
  const fixed = (channelModes: Record<string, "on" | "off" | "free">) =>
    defineTestMessage({
      key: "shop.fixed",
      label: "テストの連絡",
      category: "newsInApp",
      vars: z.object({ item: z.string() }),
      layout: "card",
      values: { title: "{{item}}", body: "{{item}}" },
      channelModes,
    });
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2" });
  const testChannel = createTestChannel();
  const inApp = createTestChannel("inApp");
  inApp.resolveAddresses = async (ids) => ids.map((userId) => ({ userId, address: userId }));
  const deps = createDeps({ store, channels: { test: testChannel, inApp } });
  const sender = createMessageSender(deps);
  // コードの送信: off の test は使わない(黙って落とす)
  await sender.sendMessage(fixed({ test: "off" }), { recipient: { userId: "u2" }, vars: { item: "a" } });
  assert.deepEqual(store.dispatches[0].channels, ["inApp"]);
  assert.equal(testChannel.calls.flat().length, 0);
  // 管理の絞り: on はいつも入る(選ばなくても)、free だけを選べる
  await sender.sendMessage(fixed({ test: "on" }), { recipient: { userId: "u2" }, vars: { item: "b" }, channels: ["inApp"] });
  assert.deepEqual(store.dispatches[1].channels, ["test", "inApp"]);
  await sender.sendMessage(fixed({ test: "on" }), { recipient: { userId: "u2" }, vars: { item: "c" }, channels: ["test"] });
  assert.deepEqual(store.dispatches[2].channels, ["test"]);
  // off を名指すと 400(送信を書かない)
  await assertDomainError(sender.sendMessage(fixed({ test: "off" }), { recipient: { userId: "u2" }, vars: { item: "d" }, channels: ["test", "inApp"] }), 400);
  assert.equal(store.dispatches.length, 3);
  // 固定なし = 全部 free(今の上流の定義のまま)
  await sender.sendMessage(fixed({}), { recipient: { userId: "u2" }, vars: { item: "e" } });
  assert.deepEqual(store.dispatches[3].channels, ["test", "inApp"]);
});

test("上書きの category と channelModes(D166・D212): 送信は付け替えた先のカテゴリーの種別・送信チャンネルで、固定の off を落とす", async () => {
  const registry: MessageRegistry = {
    "shop.notice": {
      key: "shop.notice",
      definition: async () => ({ message: notice }),
      override: async () => ({ messageOverride: { category: "newsInApp", channelModes: { test: "off" } } }),
    },
  };
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2" });
  const testChannel = createTestChannel();
  const inApp = createTestChannel("inApp");
  inApp.resolveAddresses = async (ids) => ids.map((userId) => ({ userId, address: userId }));
  const sender = createMessageSender(createDeps({ store, channels: { test: testChannel, inApp }, registry }));
  await sender.sendMessage(notice, { recipient: { userId: "u2" }, vars: { item: "靴" } });
  const dispatch = store.dispatches[0];
  assert.deepEqual([dispatch.category, dispatch.kind, dispatch.channels], ["newsInApp", "promotion", ["inApp"]]);
  assert.equal(testChannel.calls.flat().length, 0);
  assert.equal(inApp.calls.flat().length, 1);
});

test("静かなお知らせ(定義の silent): お知らせの中身にだけ silent: true を付ける。silent の無い連絡は付けない", async () => {
  const quiet = (silent?: boolean) =>
    defineTestMessage({
      key: "shop.quiet",
      label: "テストの連絡",
      category: "newsInApp",
      vars: z.object({ item: z.string() }),
      layout: "card",
      values: { title: "{{item}}", body: "{{item}}" },
      ...(silent === undefined ? {} : { silent }),
    });
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: null });
  store.endpoints.push({ userId: "u2", channel: "test", address: "addr-u2" });
  const testChannel = createTestChannel();
  const inApp = createTestChannel("inApp");
  inApp.resolveAddresses = async (ids) => ids.map((userId) => ({ userId, address: userId }));
  const sender = createMessageSender(createDeps({ store, channels: { test: testChannel, inApp } }));
  await sender.sendMessage(quiet(true), { recipient: { userId: "u2" }, vars: { item: "a" } });
  assert.equal(inApp.calls.flat()[0]!.content.silent, true);
  assert.equal("silent" in testChannel.calls.flat()[0]!.content, false, "ほかの送信チャンネルには付けない");
  await sender.sendMessage(quiet(), { recipient: { userId: "u2" }, vars: { item: "b" } });
  await sender.sendMessage(quiet(false), { recipient: { userId: "u2" }, vars: { item: "c" } });
  assert.deepEqual(inApp.calls.flat().slice(1).map((target) => "silent" in target.content), [false, false]);
});

test("種別の性質(D80): 記録の既定は種別から、security は苦情の停止を越えて届き好みを見ない", async () => {
  const store = createMemoryStore();
  store.users.push({ id: "u2", name: "利用者2", email: "u2@example.test" });
  // カテゴリー accountEmail は functional → 記録の既定 meta(vars を残さない)
  const alert = defineTestMessage({ key: "auth.alert", label: "テストの連絡", category: "accountEmail", vars: z.object({ item: z.string() }), layout: "card", values: { title: "{{item}}" } });
  const email = createTestChannel("email");
  const deps = createDeps({ store, channels: { email } });
  store.endpoints.push({ userId: "u2", channel: "email", address: "u2@example.test" });
  store.suppressions.push({ channel: "email", addressHash: hashAddress("u2@example.test"), reason: "complaint", scope: "*" });
  store.preferences.push({ userId: "u2", category: "*", channel: "*" });
  await createMessageSender(deps).sendMessage(alert, { recipient: { userId: "u2" }, vars: { item: "x" } });
  const dispatch = store.dispatches.at(-1)!;
  assert.equal(dispatch.kind, "functional");
  assert.equal(dispatch.record, "meta");
  assert.equal(dispatch.vars, null);
  assert.equal(email.calls.flat().length, 1);
});

const securityAlert = defineTestMessage({
  key: "auth.alert",
  label: "テストの連絡",
  category: "alert",
  vars: z.object({ item: z.string() }),
  layout: "card", values: { title: "警告 {{item}}" },
});

test("security(性質 sendInEntry): 予約と target は 400、宛先が多くても口の中で展開して最初の束を送る", async () => {
  const { sender, store, channel } = setup({ users: 7 });
  await assertDomainError(
    sender.sendMessageToMany(securityAlert, { recipients: [{ userId: "u1" }], vars: { item: "x" }, scheduledAt: new Date(FIXED_NOW.getTime() + 60_000) }),
    400,
  );
  await assertDomainError(sender.sendMessageToMany(securityAlert, { target: { type: "all" }, vars: { item: "x" } }), 400);
  assert.equal(store.dispatches.length, 0);
  // smallSendMaxRecipients(5)を越える 7 人: 送信の行だけにせず展開し、最初の束(inRequestBatchSize 2)を口の中で送る
  const recipients = Array.from({ length: 7 }, (_, i) => ({ userId: `u${i + 1}` }));
  const result = await sender.sendMessageToMany(securityAlert, { recipients, vars: { item: "x" } });
  assert.equal(store.deliveries.length, 7);
  assert.equal(channel.calls.flat().length, 2);
  assert.equal(result.queuedCount, 5);
  assert.equal(store.dispatches[0].kind, "security");
});

test("security: 旧い住所({ channel, address }、利用者なし)へ送れる", async () => {
  const { sender, store, channel } = setup();
  const result = await sender.sendMessage(securityAlert, { recipient: { channel: "test", address: "old@example.test" }, vars: { item: "x" } });
  assert.equal(result.status, "completed");
  assert.equal(channel.calls.flat()[0].address, "old@example.test");
  assert.equal(store.deliveries[0].user_id, null);
});

test("管理の定義の送信: 記録から埋める vars は受信者ごとに定義の zod で検査して差し込み、編集した欄を edited_fields に残す", async () => {
  const shipped = defineTestMessage({
    key: "shop.shipped",
    label: "発送",
    category: "news",
    vars: z.object({ item: z.string(), orderNo: z.string() }),
    layout: "card",
    values: { title: "{{item}} {{orderNo}}", body: "{{recipientName}} 様" },
    recordVars: { orderNo: { type: "line", required: true } },
  });
  const { sender, store, channel, deps } = setup();
  const resolved = await resolveDefinition(shipped, deps);
  const recipients = [{ userId: "u1" }, { userId: "u2" }];
  await sender.sendResolved(
    resolved,
    { recipients, vars: { item: "靴" }, recipientVars: { "user:u1": { orderNo: "A-1" }, "user:u2": { orderNo: "B-2" } } },
    undefined,
    { recordVarKeys: ["orderNo"], editedFields: ["title"] },
  );
  const titles = Object.fromEntries(channel.calls[0].map((target) => [target.userId, target.content.title]));
  assert.deepEqual(titles, { u1: "靴 A-1", u2: "靴 B-2" });
  assert.equal(store.dispatches[0].message_key, "shop.shipped");
  assert.deepEqual(store.dispatches[0].edited_fields, ["title"]);
  // 送信の vars は記録の値を持たない(受信者ごとの行の vars に残る)
  assert.deepEqual(store.dispatches[0].vars, { item: "靴" });

  // 記録の値が無い・型が合わない受信者は 400(送信を作らない)
  const before = store.dispatches.length;
  await assertDomainError(
    sender.sendResolved(resolved, { recipients, vars: { item: "靴" }, recipientVars: { "user:u1": { orderNo: "A-1" } } }, undefined, {
      recordVarKeys: ["orderNo"],
    }),
    400,
  );
  await assertDomainError(
    sender.sendResolved(
      resolved,
      { recipients, vars: { item: "靴" }, recipientVars: { "user:u1": { orderNo: "A-1" }, "user:u2": { orderNo: 2 } } },
      undefined,
      { recordVarKeys: ["orderNo"] },
    ),
    400,
  );
  // コードの送信(鍵を渡さない): 定義の vars の鍵は受信者ごとの値で渡せない・編集の印は付かない
  await assertDomainError(
    sender.sendMessageToMany(shipped, { recipients, vars: { item: "靴" }, recipientVars: { "user:u1": { orderNo: "A-1" } } }),
    400,
  );
  assert.equal(store.dispatches.length, before);
  await sender.sendMessageToMany(shipped, { recipients: [{ userId: "u1" }], vars: { item: "靴", orderNo: "C-3" } });
  assert.equal(store.dispatches.at(-1)!.edited_fields, null);
});

test("見込み: 宣伝のメールの経路は同意した人で数え(全員・ロール・選んだ人)、門が閉・宣伝でない・経路に無いなら数えない(D229)", async () => {
  const store = createMemoryStore();
  store.users.push(
    { id: "u1", name: "A", email: "a@x", role: "user" },
    { id: "u2", name: "B", email: "b@x", role: "user" },
    { id: "u3", name: "C", email: "c@x", role: "admin" },
  );
  store.promotionConsented.add("u1");
  store.promotionConsented.add("u3");
  let open = true;
  const deps = createDeps({
    store,
    channels: { email: { ...createTestChannel("email"), promotionConsent: true }, inApp: createTestChannel("inApp") },
    promotionEmail: {
      open: () => open,
      grantedUserIds: async (userIds) => new Set(userIds.filter((id) => store.promotionConsented.has(id))),
    },
  });
  const sender = createMessageSender(deps);
  const promotion = { kind: "promotion", channels: ["email", "inApp"] };

  assert.deepEqual(await sender.estimateRecipients({ target: { type: "all" } }, promotion), {
    count: 3,
    fixedAtSend: true,
    promotionConsent: { channels: ["email"], count: 2 },
  });
  assert.deepEqual((await sender.estimateRecipients({ target: { type: "role", roles: ["user"] } }, promotion)).promotionConsent, {
    channels: ["email"],
    count: 1,
  });
  assert.deepEqual((await sender.estimateRecipients({ userIds: ["u2", "u3"] }, promotion)).promotionConsent, { channels: ["email"], count: 1 });
  // 宣伝のメールの経路を送らない・宣伝でない・連絡の性質なし → 数えない
  assert.equal((await sender.estimateRecipients({ target: { type: "all" } }, { kind: "promotion", channels: ["inApp"] })).promotionConsent, undefined);
  assert.equal((await sender.estimateRecipients({ target: { type: "all" } }, { kind: "announcement", channels: ["email"] })).promotionConsent, undefined);
  assert.equal((await sender.estimateRecipients({ target: { type: "all" } })).promotionConsent, undefined);
  // 門が閉 → 経路を選べないので数えない
  open = false;
  assert.equal((await sender.estimateRecipients({ target: { type: "all" } }, promotion)).promotionConsent, undefined);
});

// tx の道(D250): 呼び手の取引の store に書き、口の中では送らない(確定の後に cron が届ける)
function setupTx() {
  const base = setup();
  const txStore = createMemoryStore();
  txStore.users.push(...base.store.users);
  txStore.endpoints.push(...base.store.endpoints);
  const seen: unknown[] = [];
  const deps = {
    ...base.deps,
    storeFor: (tx: unknown) => {
      seen.push(tx);
      return txStore;
    },
  };
  return { ...base, txStore, seen, sender: createMessageSender(deps) };
}
const TX = {} as never;

test("tx の道: 送信と配達を取引の store に書き、口の中では送らない(queued・next_attempt_at = 今、送信は processing)", async () => {
  const { sender, store, txStore, channel, seen } = setupTx();
  const result = await sender.sendMessageToMany(notice, { recipients: [{ userId: "u1" }, { userId: "u2" }], vars: { item: "靴" }, tx: TX });
  assert.deepEqual(seen, [TX]);
  assert.equal(store.dispatches.length, 0, "大域の store には書かない");
  assert.equal(txStore.dispatches.length, 1);
  assert.equal(txStore.dispatches[0].status, "processing");
  assert.equal(txStore.dispatches[0].channel_counts?.test?.targeted, 2);
  assert.ok(txStore.deliveries.every((row) => row.status === "queued" && row.next_attempt_at?.getTime() === FIXED_NOW.getTime()));
  assert.equal(channel.calls.length, 0, "送信チャンネルの send を呼ばない");
  assert.equal(result.status, "processing");
  assert.equal(result.queuedCount, 2);
  // 1 人の送信も同じ道
  await sender.sendMessage(notice, { recipient: { userId: "u3" }, vars: { item: "鞄" }, tx: TX });
  assert.equal(txStore.dispatches.length, 2);
  assert.equal(channel.calls.length, 0);
});

test("tx の道: 口の中ですぐ送る種別・required・秘密の鍵の連絡は 400(行を書かない)", async () => {
  const { sender, txStore, deps } = setupTx();
  const secret = defineTestMessage({ ...notice, key: "auth.code", vars: z.object({ item: secretVar(z.string()) }) });
  await assertDomainError(sender.sendMessage(secret, { recipient: { userId: "u1" }, vars: { item: "1234" }, tx: TX }), 400);
  const required = defineTestMessage({ ...notice, key: "auth.verify", category: "accountEmail", required: true });
  await assertDomainError(sender.sendMessage(required, { recipient: { userId: "u1" }, vars: { item: "x" }, tx: TX }), 400);
  const securitySender = createMessageSender({
    ...deps,
    categories: { ...TEST_CATEGORIES, sec: { key: "sec", label: "セキュリティ", kind: "security", channels: ["email"] } },
    storeFor: () => txStore,
  });
  const security = defineTestMessage({ ...notice, key: "auth.alert", category: "sec" });
  await assertDomainError(securitySender.sendMessage(security, { recipient: { userId: "u1" }, vars: { item: "x" }, tx: TX }), 400);
  assert.equal(txStore.dispatches.length, 0);
});

test("tx の道: storeFor の無い部品で tx を渡すと投げる", async () => {
  const { sender } = setup();
  await assert.rejects(sender.sendMessage(notice, { recipient: { userId: "u1" }, vars: { item: "x" }, tx: TX }), /storeFor/);
});

test("recipientVarKeys: 定義の vars の鍵を受信者ごとに渡す(送信の vars はその鍵を除いて検査、欠けた受信者・定義に無い鍵は 400)", async () => {
  const { sender, channel } = setup();
  const grant = defineTestMessage({ ...notice, key: "shop.grant", vars: z.object({ item: z.string(), amount: z.string() }) });
  await sender.sendMessageToMany(grant, {
    recipients: [{ userId: "u1" }, { userId: "u2" }],
    vars: { item: "コイン" },
    recipientVarKeys: ["amount"],
    recipientVars: { "user:u1": { amount: "100" }, "user:u2": { amount: "250" } },
  });
  const amountOf = (userId: string) => channel.calls[0].find((target) => target.userId === userId)!.content.body;
  assert.equal(amountOf("u1"), "利用者1 様 コイン");
  const shown = defineTestMessage({ ...grant, key: "shop.grant2", values: { title: "{{item}}", body: "{{amount}}" } });
  await sender.sendMessageToMany(shown, {
    recipients: [{ userId: "u1" }, { userId: "u2" }],
    vars: { item: "コイン" },
    recipientVarKeys: ["amount"],
    recipientVars: { "user:u1": { amount: "100" }, "user:u2": { amount: "250" } },
  });
  const bodies = channel.calls[1].map((target) => [target.userId, target.content.body]).sort();
  assert.deepEqual(bodies, [["u1", "100"], ["u2", "250"]]);
  await assertDomainError(
    sender.sendMessageToMany(shown, { recipients: [{ userId: "u1" }, { userId: "u2" }], vars: { item: "コイン" }, recipientVarKeys: ["amount"], recipientVars: { "user:u1": { amount: "1" } } }),
    400,
  );
  await assertDomainError(
    sender.sendMessageToMany(shown, { recipients: [{ userId: "u1" }], vars: { item: "コイン", amount: "1" }, recipientVarKeys: ["nope"] }),
    400,
  );
});
