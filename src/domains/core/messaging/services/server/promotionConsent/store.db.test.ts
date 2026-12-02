// src/domains/core/messaging/services/server/promotionConsent/store.db.test.ts
// 宣伝のメールの同意の store と service の実 DB テスト。各試しが自分の取引の中で利用者を作り、最後に戻す(開発 DB に行を残さない)。
// service は取引の上の store で組み、門は開に差し替える。
// DATABASE_URL が無ければ skip。表が無ければ失敗する(先に pnpm db:push: message_promotion_consents・message_promotion_consent_events・
// message_promotion_consent_texts)。
// - grant → withdraw: 履歴 2 行(その時の宛先・文言の版・送信)、状態 withdrawn、写し 1 行、grantedUserIds は granted の人だけ
// - 同じ文言の grant を 2 人で: 写しは 1 行(版の主キーで何もしない)、状態は 1 人 1 行(再 grant は状態を置き換える)
// 実行: pnpm test --db src/domains/core/messaging/services/server/promotionConsent/store.db.test.ts

import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv } from "dotenv";

const envFile = resolve(process.cwd(), process.env.ENV_FILE ?? ".env.development");
if (existsSync(envFile)) loadEnv({ path: envFile, quiet: true });

const skip = (process.env.DATABASE_URL ?? "").trim().length === 0;

class Rollback extends Error {}

type Tx = Parameters<Parameters<(typeof import("@/lib/drizzle"))["db"]["transaction"]>[0]>[0];

/** 1 つの取引の中で利用者 2 人と service を作り、試しを走らせて戻す */
async function withConsent(body: (ctx: Awaited<ReturnType<typeof setUp>>) => Promise<void>): Promise<void> {
  const { db } = await import("@/lib/drizzle");
  await assert.rejects(
    db.transaction(async (tx) => {
      await body(await setUp(tx));
      throw new Rollback();
    }),
    (error) => error instanceof Rollback,
  );
}

async function setUp(tx: Tx) {
  const { randomUUID } = await import("node:crypto");
  const { UserTable } = await import("@/domains/core/user/entities/drizzle");
  const E = await import("../../../entities/drizzle");
  const { createPromotionConsentService } = await import("./consentService");
  const { createDrizzlePromotionConsentStore } = await import("./store");

  const stamp = `promo-consent-${Date.now()}`;
  const [a, b] = [randomUUID(), randomUUID()];
  await tx.insert(UserTable).values(
    [a, b].map((id, i) => ({
      id,
      providerType: "local" as const,
      providerUid: `${stamp}-${i}`,
      role: "user" as const,
      status: "active" as const,
      name: `${stamp}-${i}`,
      email: `${stamp}-${i}@example.com`,
    })),
  );
  const store = createDrizzlePromotionConsentStore(tx);
  const service = createPromotionConsentService<Tx>({
    store,
    storeOn: createDrizzlePromotionConsentStore,
    isOpen: () => true,
    retainDaysAfterClose: () => 1095,
    now: () => new Date(),
  });
  return { tx, a, b, stamp, service, E };
}

describe("宣伝のメールの同意の store(実 DB、戻す)", { skip }, () => {
  after(async () => {
    const { db } = await import("@/lib/drizzle");
    await (db as unknown as { $client?: { end: () => Promise<void> } }).$client?.end();
  });

  test("grant → withdraw: 履歴 2 行・状態 withdrawn・写し 1 行", async () => {
    await withConsent(async ({ tx, a, b, stamp, service, E }) => {
      const { asc, eq } = await import("drizzle-orm");
      const text = `${stamp} キャンペーン情報を受け取る`;
      const granted = await service.grant({ userId: a, surface: "signup", source: "signup", text });
      assert.equal(granted.recorded, true);
      assert.equal(await service.stateOf(a), "granted");
      assert.deepEqual([...(await service.grantedUserIds([a, b]))], [a]);

      const dispatchId = (await import("node:crypto")).randomUUID();
      const withdrawn = await service.withdraw({ userId: a, surface: "unsubscribe", source: "one_click", dispatchId });
      assert.equal(withdrawn.recorded, true);
      assert.equal(await service.stateOf(a), "withdrawn");
      assert.equal((await service.grantedUserIds([a, b])).size, 0);

      const events = await tx
        .select()
        .from(E.MessagePromotionConsentEventTable)
        .where(eq(E.MessagePromotionConsentEventTable.user_id, a))
        .orderBy(asc(E.MessagePromotionConsentEventTable.occurred_at), asc(E.MessagePromotionConsentEventTable.action));
      assert.deepEqual(
        events.map((row) => [row.action, row.source, row.address, row.source_dispatch_id, row.retain_until]),
        [
          ["grant", "signup", `${stamp}-0@example.com`, null, null],
          ["withdraw", "one_click", `${stamp}-0@example.com`, dispatchId, null],
        ],
      );
      const [state] = await tx
        .select()
        .from(E.MessagePromotionConsentTable)
        .where(eq(E.MessagePromotionConsentTable.user_id, a));
      assert.equal(state.last_event_id, events[1].id);
      const texts = await tx
        .select()
        .from(E.MessagePromotionConsentTextTable)
        .where(eq(E.MessagePromotionConsentTextTable.text_version, events[0].text_version!));
      assert.deepEqual(texts.map((row) => row.text), [text]);
    });
  });

  test("同じ文言の grant を 2 人で: 写しは 1 行、状態は 1 人 1 行(再 grant は置き換え)", async () => {
    await withConsent(async ({ tx, a, b, stamp, service, E }) => {
      const { eq, inArray } = await import("drizzle-orm");
      const text = `${stamp} 同じ文言`;
      await service.grant({ userId: a, surface: "signup", source: "signup", text });
      await service.grant({ userId: b, surface: "signup", source: "signup", text });
      await service.withdraw({ userId: a, surface: "unsubscribe", source: "unsubscribe_page" });
      await service.grant({ userId: a, surface: "settings", source: "component", text });

      const { promotionConsentTextVersion } = await import("./consentService");
      const texts = await tx
        .select()
        .from(E.MessagePromotionConsentTextTable)
        .where(eq(E.MessagePromotionConsentTextTable.text_version, promotionConsentTextVersion(text)));
      assert.equal(texts.length, 1);
      const states = await tx
        .select({ userId: E.MessagePromotionConsentTable.user_id, state: E.MessagePromotionConsentTable.state })
        .from(E.MessagePromotionConsentTable)
        .where(inArray(E.MessagePromotionConsentTable.user_id, [a, b]));
      assert.equal(states.length, 2);
      assert.ok(states.every((row) => row.state === "granted"));
      const events = await tx
        .select({ id: E.MessagePromotionConsentEventTable.id })
        .from(E.MessagePromotionConsentEventTable)
        .where(inArray(E.MessagePromotionConsentEventTable.user_id, [a, b]));
      assert.equal(events.length, 4);
    });
  });
});
