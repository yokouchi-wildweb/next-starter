// scripts/structure/extensions/expiryRules.test.mts
// 増設点 expiryRules へ移した上流の項目(生成された一覧 src/wiring/cron.ts)が、区切り expiry-move の前の削除の式(各ドメインの定期処理と rate_limits の掃除の関数、区切り expiry-retire-crons で消えた)と同じ行を消すことを、
// その式の表と、項目から組んだ SQL の字面で確かめる(DB は使わない)。
// fork でも走る: 上流の 9 つの中身は全 Tier、一覧がちょうど 9 つ・enabled / batchSize を書かないことは Tier1 だけ(fork は項目を足し、上書きで enabled・batchSize を変える)
// 実行: pnpm test scripts/structure/extensions/expiryRules.test.mts
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";

import { PgDialect } from "drizzle-orm/pg-core";

import { expiryDeleteQuery, expiryRuleProblems } from "@/lib/cron";
import { messagingConfig } from "@/domains/messaging/config";
import { walletConfig } from "@/domains/wallet/config";
import { getExpirationEnabledWalletTypes } from "@/domains/core/wallet/utils/expiration";
import { readForkIdentity } from "@/lib/forkOwnership/node.mjs";

const { isTier1 } = readForkIdentity(resolve(import.meta.dirname, "../../.."));

const dialect = new PgDialect();
const NOW = new Date("2026-01-01T00:00:00Z");
/** 生成された一覧(scripts は @/wiring を import() でだけ読む: scripts-no-static-wiring) */
const loadItems = async () => (await import("@/wiring/cron")).expiryRules;
type Items = Awaited<ReturnType<typeof loadItems>>;

const render = (expiryRules: Items, name: string) => {
  const item = expiryRules.find((entry) => `${entry.domain}/${entry.name}` === name);
  assert.ok(item, `項目 ${name} が一覧に無い`);
  const q = dialect.sqlToQuery(expiryDeleteQuery(item.plug, item.plug.batchSize ?? 1000, NOW));
  return { item, text: q.sql, params: q.params };
};

/** 移す前の削除の式(消えた関数の WHERE・ORDER BY)。条件は項目から組んだ SQL の WHERE の字面 */
const rowDays = (table: string, column: string) => ({
  table,
  where: `"${column}" + ("retention_days" * INTERVAL '1 day') < $1::timestamptz`,
  order: `"${column}"`,
});
const walletWhere = getExpirationEnabledWalletTypes().length > 0 ? "(remaining = 0)" : "(false)";
const TODAY: Record<string, { from: string; table: string; where: string; order: string; pii: boolean; params?: unknown[] }> = {
  "auditLog/auditLogPrune": { from: "audit_logs: created_at + retention_days < now", ...rowDays("audit_logs", "created_at"), pii: true },
  "deviceFingerprint/deviceFingerprintPrune": { from: "device_fingerprints: created_at + retention_days < now", ...rowDays("device_fingerprints", "created_at"), pii: true },
  "fingerprintChallenge/fingerprintChallengeAccessPrune": {
    from: "fingerprint_challenge_access_events: accessed_at + retention_days < now",
    ...rowDays("fingerprint_challenge_access_events", "accessed_at"),
    pii: true,
  },
  "interactionTracking/interactionEventPrune": { from: "interaction_events: created_at + retention_days < now", ...rowDays("interaction_events", "created_at"), pii: true },
  "userCounter/userDailyCounterPrune": { from: "user_daily_counters: date + retention_days < now", ...rowDays("user_daily_counters", "date"), pii: true },
  "userLoginEvent/userLoginEventPrune": { from: "user_login_events: created_at + retention_days < now", ...rowDays("user_login_events", "created_at"), pii: true },
  "wallet/walletLotsPrune": {
    from: "wallet_lots (remaining = 0 AND created_at < NOW() - make_interval(days => lotPruneRetentionDays), 有効期限の通貨が 1 つでもある時だけ)",
    table: "wallet_lots",
    where: `"created_at" < $1::timestamptz - make_interval(days => $2) AND ${walletWhere}`,
    order: `"created_at"`,
    pii: false,
    params: [NOW.toISOString(), walletConfig.lotPruneRetentionDays],
  },
  "pairedDevice/pairedDevicePairingsPrune": {
    from: "device_pairings (expires_at < now - 24h)",
    table: "device_pairings",
    where: `"expires_at" < $1::timestamptz - make_interval(days => $2)`,
    order: `"expires_at"`,
    pii: false,
    params: [NOW.toISOString(), 1],
  },
  "rateLimit/rateLimitsExpired": {
    from: "rate_limits (expires_at < now)",
    table: "rate_limits",
    where: `"expires_at" < $1::timestamptz`,
    order: `"expires_at"`,
    pii: true,
  },
  // 移した削除ではなく新しい項目(宣伝のメールの同意の履歴、退会・削除の後の残す日が過ぎた行)。同じ形で中身を確かめる
  "messaging/messagePromotionConsentEvents": {
    from: "message_promotion_consent_events (retain_until < now)",
    table: "message_promotion_consent_events",
    where: `"retain_until" < $1::timestamptz`,
    order: `"retain_until"`,
    pii: true,
  },
  // 新しい項目(長く登録し直されない端末の登録)
  "messaging/messageEndpointsStale": {
    from: "message_endpoints (registered_at + retention.endpointDays < now)",
    table: "message_endpoints",
    where: `"registered_at" < $1::timestamptz - make_interval(days => $2)`,
    order: `"registered_at"`,
    pii: true,
    params: [NOW.toISOString(), messagingConfig.retention.endpointDays],
  },
  // 新しい項目(認証の基底の作り直し、指令 42): 本登録の札・メールのリンク(期限)・処理済みの提供元の出来事(30 日)
  "auth/registrationTicketsPrune": {
    from: "auth_registration_tickets (expires_at < now)",
    table: "auth_registration_tickets",
    where: `"expires_at" < $1::timestamptz`,
    order: `"expires_at"`,
    pii: true,
  },
  "auth/verificationLinksPrune": {
    from: "auth_verification_links (expires_at < now)",
    table: "auth_verification_links",
    where: `"expires_at" < $1::timestamptz`,
    order: `"expires_at"`,
    pii: true,
  },
  // 新しい項目(電話番号の確認コード、指令 65): 期限を過ぎた行(使った行も)
  "phoneVerification/phoneVerificationCodesPrune": {
    from: "phone_verification_codes (expires_at < now)",
    table: "phone_verification_codes",
    where: `"expires_at" < $1::timestamptz`,
    order: `"expires_at"`,
    pii: true,
  },
  "providerEvent/processedReceipts": {
    from: "provider_event_receipts (processed, processed_at + 30 days < now)",
    table: "provider_event_receipts",
    where: `"processed_at" < $1::timestamptz - make_interval(days => $2) AND (processed_at is not null)`,
    order: `"processed_at"`,
    pii: true,
    params: [NOW.toISOString(), 30],
  },
};

/** 移した削除でない上流の項目(消し方を項目が渡す remove の項目。中身の検査は各ドメインのテスト: demo/services/server/guestExpiry.test.ts) */
const OTHER_UPSTREAM = ["demo/guestDemoUsers"];

test("一覧: 上流の項目は移した削除 9 つ + 新しい項目 + remove の項目(Tier1 はちょうど、fork は含む)、字面が使える", async () => {
  const expiryRules = await loadItems();
  const names = expiryRules.map((entry) => `${entry.domain}/${entry.name}`);
  const upstream = [...Object.keys(TODAY), ...OTHER_UPSTREAM];
  if (isTier1) assert.deepEqual([...names].sort(), upstream.sort());
  else for (const name of upstream) assert.ok(names.includes(name), `上流の項目 ${name} が一覧に無い`);
  for (const entry of expiryRules) assert.deepEqual(expiryRuleProblems(entry.plug), [], `${entry.domain}/${entry.name}`);
});

test("各項目: 移す前の削除と同じ表・条件・順・個人情報の印、enabled は書かない、束は既定 1000(Tier1。fork は上書きの値)", async () => {
  const expiryRules = await loadItems();
  for (const [name, today] of Object.entries(TODAY)) {
    const { item, text, params } = render(expiryRules, name);
    assert.equal(item.plug.table, today.table, name);
    assert.equal(item.plug.key, "id", name);
    assert.equal(item.plug.pii, today.pii, name);
    if (isTier1) {
      assert.equal(item.plug.enabled, undefined, name);
      assert.equal(item.plug.batchSize, undefined, name);
    }
    assert.equal(
      text,
      `WITH d AS (DELETE FROM "${today.table}" WHERE "id" IN (SELECT "id" FROM "${today.table}" WHERE ${today.where} ORDER BY ${today.order} LIMIT $${(today.params?.length ?? 1) + 1} FOR UPDATE SKIP LOCKED) RETURNING 1) SELECT count(*)::int AS n FROM d`,
      `${name}(移す前: ${today.from})`,
    );
    assert.deepEqual(params, [...(today.params ?? [NOW.toISOString()]), item.plug.batchSize ?? 1000], name);
  }
});
