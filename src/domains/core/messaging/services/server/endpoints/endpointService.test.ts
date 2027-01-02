// 端末の帳簿の service の検査(DB は偽物)
// - 受け付ける送信チャンネル: 項目があり enabled で、自前の宛先の引き方を持たない送信チャンネルだけ(上流の email・inApp・line・sms は 400)
// - 本人の同じ宛先は更新し、入切は変えない(切のまま)。registered_at は登録のたびに今になる
// - 他人の宛先: 宣言(endpoint.transfer)が無ければ 409、あれば kind と鍵が一致した時だけ付け替えて前の人の物を残さない
// - 種類ごとの宣言(endpoint.kinds): 種類ごとに宛先・鍵・付け替えの決まりを使う。宣言に無い kind・kind なしは 400、種類の違う付け替えは 409
// - 購読の鍵: 宣言の無い送信チャンネルへ送ると 400、宣言があるのに無い・形が違うと 400。DTO と誤りの文に出ない
// - 同時の登録: 読んでから書くまでに行が変わったら読み直して 1 回だけやり直す
// - 宛先の形: 送信チャンネルの宣言(endpoint.address)があればそれで検査して変換後の値を残す、無ければ汎用の形だけ
// - 消すのは本人の行だけ(他人の id は 404)、一覧は本人の行だけ
// - DTO は宛先の末尾 6 文字だけで metadata と購読の鍵を返さない
// 実行: pnpm test src/domains/core/messaging/services/server/endpoints
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { MessageChannel } from "@/lib/messaging";
import { DomainError } from "@/lib/errors";

import type { MessageEndpoint } from "../../../entities/model";
import { createEndpointService } from "./endpointService";
import type { MessageEndpointStore } from "./types";

const NOW = new Date("2026-11-11T00:00:00.000Z");

function channel(key: string, extra: Partial<MessageChannel> = {}): MessageChannel {
  return { key, label: key, addressing: "user", send: async () => [], ...extra };
}

const LATER = new Date("2026-11-12T00:00:00.000Z");
const KEYS = { p256dh: "secret-p256dh", auth: "secret-auth" };

function setup() {
  const rows: MessageEndpoint[] = [];
  const clock = { now: NOW };
  /** 読んだ後・書く前に 1 回ずつ起きる事(同時の登録の再現) */
  const beforeWrite: Array<() => void> = [];
  const store: MessageEndpointStore = {
    async findByChannelAddress(ch, address) {
      return rows.find((row) => row.channel === ch && row.address === address) ?? null;
    },
    async insert(values) {
      beforeWrite.shift()?.();
      if (rows.some((row) => row.channel === values.channel && row.address === values.address)) return null;
      const row = {
        id: randomUUID(),
        kind: null,
        metadata: null,
        subscription_keys: null,
        is_active: true,
        last_used_at: null,
        registered_at: NOW,
        createdAt: NOW,
        updatedAt: NOW,
        ...values,
      } as MessageEndpoint;
      rows.push(row);
      return row;
    },
    async updateOwned(id, ownerUserId, patch) {
      beforeWrite.shift()?.();
      const row = rows.find((item) => item.id === id && item.user_id === ownerUserId);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async deleteOwn(userId, id) {
      const index = rows.findIndex((row) => row.id === id && row.user_id === userId);
      if (index < 0) return false;
      rows.splice(index, 1);
      return true;
    },
    async listOwn(userId) {
      return rows.filter((row) => row.user_id === userId);
    },
    async deleteAllOfUser(userId) {
      for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].user_id === userId) rows.splice(i, 1);
    },
  };
  const channels = {
    push: channel("push"),
    email: channel("email", { resolveAddresses: async () => [] }),
    sms: channel("sms", { enabled: false }),
    // 宛先の形を宣言した送信チャンネル(E.164 の電話番号。前後の空白を落とし、ハイフンを外して残す)
    phone: channel("phone", {
      endpoint: { address: z.string().transform((v) => v.replace(/-/g, "")).pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "E.164 の形")) },
    }),
    // 付け替えだけを宣言した送信チャンネル(端末のトークン)
    device: channel("device", { endpoint: { address: z.string(), transfer: true } }),
    // 鍵と付け替えを宣言した送信チャンネル(Web Push の形)
    webpush: channel("webpush", {
      endpoint: { address: z.string(), keys: z.object({ p256dh: z.string(), auth: z.string().min(4) }).strict(), transfer: true },
    }),
    // 種類ごとに宣言した送信チャンネル(ブラウザの購読 = 鍵あり、アプリのトークン = 鍵なし、付け替えない種類)
    mixed: channel("mixed", {
      endpoint: {
        kinds: {
          web: { address: z.string(), keys: z.object({ p256dh: z.string(), auth: z.string() }).strict(), transfer: true },
          app: { address: z.string().regex(/^[\w-]+$/), transfer: true },
          fixed: { address: z.string() },
        },
      },
    }),
    // 鍵だけを宣言した送信チャンネル(付け替えない)
    keyed: channel("keyed", { endpoint: { address: z.string(), keys: z.object({ auth: z.string() }) } }),
  };
  return { rows, clock, beforeWrite, service: createEndpointService({ store, channels, now: () => clock.now }) };
}

const rejects = (promise: Promise<unknown>, status: number) =>
  assert.rejects(promise, (error: unknown) => error instanceof DomainError && error.status === status);

test("帳簿を読む送信チャンネルだけ受け付ける(自前の引き方を持つ・切の・無い送信チャンネルは 400)", async () => {
  const { service } = setup();
  await rejects(service.registerEndpoint("u1", { channel: "email", address: "a@x" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "sms", address: "+8190" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "ghost", address: "x" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "t", extra: 1 }), 400);
  const dto = await service.registerEndpoint("u1", { channel: "push", address: "token-abcdef123456", kind: "web" });
  assert.equal(dto.channel, "push");
});

test("本人の同じ宛先は更新し、切のまま・registered_at は今、DTO は宛先の末尾 6 文字だけで metadata を返さない", async () => {
  const { service, rows, clock } = setup();
  const first = await service.registerEndpoint("u1", {
    channel: "push",
    address: "token-abcdef123456",
    kind: "web",
    metadata: { browser: "chrome" },
  });
  assert.deepEqual(rows[0].registered_at, NOW);
  rows[0].is_active = false;
  clock.now = LATER;
  const again = await service.registerEndpoint("u1", { channel: "push", address: "token-abcdef123456", kind: "ios" });
  assert.equal(rows.length, 1);
  assert.equal(again.id, first.id);
  assert.equal(rows[0].is_active, false);
  assert.equal(again.isActive, false);
  assert.deepEqual(rows[0].registered_at, LATER);
  assert.deepEqual(rows[0].createdAt, NOW);
  assert.equal(rows[0].kind, "ios");
  assert.deepEqual(rows[0].metadata, { browser: "chrome" });
  assert.deepEqual(Object.keys(again).sort(), ["addressHint", "channel", "createdAt", "id", "isActive", "kind", "lastUsedAt"]);
  assert.equal(again.addressHint, "123456");
});

test("付け替えの宣言が無ければ、他人の宛先は 409 で行は変わらない(鍵だけの宣言も同じ)", async () => {
  const { service, rows } = setup();
  await service.registerEndpoint("u1", { channel: "push", address: "shared-token" });
  await rejects(service.registerEndpoint("u2", { channel: "push", address: "shared-token" }), 409);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, "u1");
  await service.registerEndpoint("u1", { channel: "keyed", address: "k", keys: { auth: "a" } });
  await rejects(service.registerEndpoint("u2", { channel: "keyed", address: "k", keys: { auth: "a" } }), 409);
  assert.equal(rows[1].user_id, "u1");
});

test("付け替えの宣言があれば他人の宛先を付け替え、前の人の物を残さない", async () => {
  const { service, rows, clock } = setup();
  const first = await service.registerEndpoint("u1", { channel: "device", address: "t", kind: "ios", metadata: { name: "u1 の端末" } });
  rows[0].is_active = false;
  rows[0].last_used_at = NOW;
  clock.now = LATER;
  // 種類が違う(省いた時も)なら付け替えない
  await rejects(service.registerEndpoint("u2", { channel: "device", address: "t" }), 409);
  await rejects(service.registerEndpoint("u2", { channel: "device", address: "t", kind: "android" }), 409);
  assert.equal(rows[0].user_id, "u1");
  const moved = await service.registerEndpoint("u2", { channel: "device", address: "t", kind: "ios" });
  assert.equal(rows.length, 1);
  assert.equal(moved.id, first.id);
  assert.deepEqual(rows[0], {
    id: first.id,
    user_id: "u2",
    channel: "device",
    address: "t",
    kind: "ios",
    metadata: null,
    subscription_keys: null,
    is_active: true,
    last_used_at: null,
    registered_at: LATER,
    createdAt: LATER,
    updatedAt: LATER,
  });
  assert.deepEqual(await service.listEndpoints("u1"), []);
});

test("鍵の宣言もあれば、鍵が全部一致した時だけ付け替える", async () => {
  const { service, rows } = setup();
  await service.registerEndpoint("u1", { channel: "webpush", address: "https://push/1", keys: KEYS });
  await rejects(service.registerEndpoint("u2", { channel: "webpush", address: "https://push/1", keys: { ...KEYS, auth: "other" } }), 409);
  assert.equal(rows[0].user_id, "u1");
  assert.deepEqual(rows[0].subscription_keys, KEYS);
  await service.registerEndpoint("u2", { channel: "webpush", address: "https://push/1", keys: { auth: KEYS.auth, p256dh: KEYS.p256dh } });
  assert.equal(rows[0].user_id, "u2");
  // 鍵を残していない行(宣言を足す前の登録)は一致を確かめられないので付け替えない
  rows[0].subscription_keys = null;
  await rejects(service.registerEndpoint("u1", { channel: "webpush", address: "https://push/1", keys: KEYS }), 409);
  // 本人の登録し直しは新しい鍵を残す
  await service.registerEndpoint("u2", { channel: "webpush", address: "https://push/1", keys: { ...KEYS, auth: "renewed" } });
  assert.deepEqual(rows[0].subscription_keys, { ...KEYS, auth: "renewed" });
});

test("種類ごとの宣言: 鍵の要る種類と無い種類を 1 つの送信チャンネルで受け、知らない種類・鍵の過不足は 400", async () => {
  const { service, rows } = setup();
  await service.registerEndpoint("u1", { channel: "mixed", kind: "web", address: "https://push/1", keys: KEYS });
  await service.registerEndpoint("u1", { channel: "mixed", kind: "app", address: "token-1" });
  assert.deepEqual(rows.map((row) => [row.kind, row.subscription_keys]), [["web", KEYS], ["app", null]]);
  for (const kind of [undefined, "ios", "toString"]) {
    await rejects(service.registerEndpoint("u1", { channel: "mixed", kind, address: "token-2" }), 400);
  }
  await rejects(service.registerEndpoint("u1", { channel: "mixed", kind: "web", address: "https://push/2" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "mixed", kind: "app", address: "token-2", keys: KEYS }), 400);
  // 宛先の形も種類ごと
  await rejects(service.registerEndpoint("u1", { channel: "mixed", kind: "app", address: "https://push/2" }), 400);
  assert.equal(rows.length, 2);
});

test("種類ごとの宣言: 付け替えは同じ種類だけ、本人の登録し直しは種類と鍵が揃って替わる", async () => {
  const { service, rows } = setup();
  await service.registerEndpoint("u1", { channel: "mixed", kind: "web", address: "same", keys: KEYS });
  // 鍵の無い種類を名乗っても、鍵の要る行は付け替えられない
  await rejects(service.registerEndpoint("u2", { channel: "mixed", kind: "app", address: "same" }), 409);
  assert.equal(rows[0].user_id, "u1");
  await service.registerEndpoint("u2", { channel: "mixed", kind: "web", address: "same", keys: KEYS });
  assert.equal(rows[0].user_id, "u2");
  // 本人が別の種類で登録し直すと、前の種類の鍵は残らない(種類を省くと 400)
  await rejects(service.registerEndpoint("u2", { channel: "mixed", address: "same" }), 400);
  await service.registerEndpoint("u2", { channel: "mixed", kind: "app", address: "same" });
  assert.equal(rows[0].kind, "app");
  assert.equal(rows[0].subscription_keys, null);
  await service.registerEndpoint("u1", { channel: "mixed", kind: "app", address: "same" });
  assert.equal(rows[0].user_id, "u1");
  // 付け替えの宣言も種類ごと
  await service.registerEndpoint("u1", { channel: "mixed", kind: "fixed", address: "f" });
  await rejects(service.registerEndpoint("u2", { channel: "mixed", kind: "fixed", address: "f" }), 409);
});

test("購読の鍵: 宣言の無い送信チャンネル・鍵が無い・形が違うは 400、DTO と誤りの文に値が出ない", async () => {
  const { service, rows } = setup();
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "t", keys: KEYS }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "phone", address: "+819012345678", keys: KEYS }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "webpush", address: "t" }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "webpush", address: "t", keys: { p256dh: 1, auth: "secret-auth" } }), 400);
  await assert.rejects(
    service.registerEndpoint("u1", { channel: "webpush", address: "t", keys: { ...KEYS, auth: "xyz" } }),
    (error: unknown) => error instanceof DomainError && error.status === 400 && !/xyz|secret/.test(error.message),
  );
  assert.equal(rows.length, 0);
  const dto = await service.registerEndpoint("u1", { channel: "webpush", address: "https://push/1", keys: KEYS });
  assert.deepEqual(Object.keys(dto).sort(), ["addressHint", "channel", "createdAt", "id", "isActive", "kind", "lastUsedAt"]);
  assert.ok(!JSON.stringify([dto, await service.listEndpoints("u1")]).includes("secret"));
});

test("同時の登録: 行が先に入った・持ち主が替わった時は読み直して決まりを当て直し、続けて重なれば 409", async () => {
  const { service, rows, beforeWrite } = setup();
  const seed = (user: string, ch: string, address: string) => () => {
    rows.push({ id: randomUUID(), user_id: user, channel: ch, address, kind: null, metadata: null, subscription_keys: null, is_active: true, last_used_at: null, registered_at: NOW, createdAt: NOW, updatedAt: NOW });
  };
  // 本人の二重の登録は 1 行にまとまる
  beforeWrite.push(seed("u1", "push", "a"));
  await service.registerEndpoint("u1", { channel: "push", address: "a" });
  assert.equal(rows.length, 1);
  // 他人が先に入れた宛先は、宣言が無ければ 409、あれば付け替え
  beforeWrite.push(seed("u2", "push", "b"));
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "b" }), 409);
  beforeWrite.push(seed("u2", "device", "c"));
  await service.registerEndpoint("u1", { channel: "device", address: "c" });
  assert.equal(rows[2].user_id, "u1");
  // 2 回とも書く前に持ち主が替わったら諦める
  beforeWrite.push(() => void (rows[2].user_id = "u3"), () => void (rows[2].user_id = "u4"));
  await rejects(service.registerEndpoint("u2", { channel: "device", address: "c" }), 409);
  assert.equal(rows[2].user_id, "u4");
});

test("消すのは本人の行だけ(他人の id は 404)、一覧は本人の行だけ", async () => {
  const { service, rows } = setup();
  const mine = await service.registerEndpoint("u1", { channel: "push", address: "t1" });
  await service.registerEndpoint("u2", { channel: "push", address: "t2" });
  await rejects(service.removeEndpoint("u2", mine.id), 404);
  assert.deepEqual((await service.listEndpoints("u1")).map((e) => e.id), [mine.id]);
  await service.removeEndpoint("u1", mine.id);
  assert.deepEqual(rows.map((row) => row.user_id), ["u2"]);
});

test("metadata は平らな値だけ・大きさの上限つき", async () => {
  const { service } = setup();
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "t", metadata: { nested: { a: 1 } } }), 400);
  await rejects(service.registerEndpoint("u1", { channel: "push", address: "t", metadata: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, "x".repeat(100)])) }), 400);
});

test("宛先の形: 宣言のある送信チャンネルはその zod で検査して変換後の値を残す、宣言の無い送信チャンネルは汎用の形だけ", async () => {
  const { service, rows } = setup();
  await rejects(service.registerEndpoint("u1", { channel: "phone", address: "090-1234-5678" }), 400);
  const dto = await service.registerEndpoint("u1", { channel: "phone", address: " +81-90-1234-5678 " });
  assert.equal(rows[0].address, "+819012345678");
  assert.equal(dto.addressHint, "345678");
  // 同じ宛先を別の書き方で登録し直しても、変換後の値で同じ行に当たる
  const again = await service.registerEndpoint("u1", { channel: "phone", address: "+819012345678" });
  assert.equal(again.id, dto.id);
  assert.equal(rows.length, 1);
  await service.registerEndpoint("u1", { channel: "push", address: "any-shape" });
  assert.equal(rows[1].address, "any-shape");
});
