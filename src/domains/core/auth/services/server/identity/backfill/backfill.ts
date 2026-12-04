// src/domains/core/auth/services/server/identity/backfill/backfill.ts
//
// 身元の表の埋め戻し(02-4 の骨、02-9 の切り替えの命令が流す。D19・D93・D102・D97)。今の行から身元の表を作る:
//   1. users → auth_identities + 用途 login。local でハッシュを持つ行は auth_password_credentials(scrypt + ロックの 3 列)
//   2. Firebase の google.com の利用者 → Firebase のアカウントの google.com の uid(rawId、deps.googleUidOf = lib firebase の getAuthUser の providerData)で Google の身元 + login(D102)。
//      口 auth は外部の提供元の一覧を持たない(02-10 で linkedProviders を退役)ので、Firebase の時だけ走るこの段は lib firebase を直に読む。
//      Firebase の身元(iss securetoken, uid)も 1. で作り、その login も残す(02-9 まで今のログイン)
//   3. user_line_profiles → LINE の身元 + 用途 notify + 情報 name
//   4. user_x_profiles → X の身元 + 用途 api(scope = scopes)+ 鍵の枠 oauth2(暗号のまま写す)+ 情報 name・preferred_username
// 何度流しても同じ: 身元・用途 login / notify の許可は表の一意の鍵で ON CONFLICT DO NOTHING。古い表が持つ値(パスワードのハッシュとロックの 3 列・
// X の鍵と scope・情報の値)は打ち直しで古い表の値に書き直す(DO UPDATE。鍵の値が変わった時だけ使えない印を外す)。打ち直してよいのは
// 切り替えの成功まで(成功の後は古い表が元でない: auth:switch の止める鍵 auth-switch が二度目を断る)。
// 新しい流れ(本登録フォーム)で作った行は飛ばす(./reading.ts の new_flow: Firebase の iss の身元を付けない)。
// 締切つきの束(runBudgetedBatches)で、締切で止まったら incomplete を返す(呼び手の移行・切り替えの命令は taskIncomplete → 同じ命令で続きから。
// 2. は Google の身元が在る行を飛ばす)。
// 提供元(口 auth)を呼ぶ 2. は取引の外。書くのは束ごとの短い取引。
// 他のドメインの表(users・user_line_profiles・user_x_profiles)は 1 回きりの写しのために SQL で読むだけ(02-10 で古い列と表は消える)。
// 閉じたドメインの表が無い時はその段を飛ばす

import { and, inArray, sql } from "drizzle-orm";

import { createDeadline, runBudgetedBatches } from "@/lib/cron";
import type { DbTransaction } from "@/lib/crud/server";
import { db } from "@/lib/drizzle";
import { getAuthUser } from "@/lib/firebase/server";

import {
  AuthIdentityTable,
  AuthPasswordCredentialTable,
  AuthProviderInfoTable,
  AuthProviderKeyTable,
  AuthUseGrantTable,
} from "../../../../entities/drizzle";
import { getAuthOperations } from "../../authPort";
import { lineIssuer } from "@/lib/line";

import { FIREBASE_ISSUER_PREFIX, GOOGLE_ISSUER, X_ISSUER } from "../issuerReading";
import {
  API_USE,
  identityMapKey,
  identityOfUser,
  INFO_NAME,
  INFO_PREFERRED_USERNAME,
  LOCAL_HASH_METHOD,
  LOGIN_USE,
  NOTIFY_USE,
  X_KEY_SLOT,
  type IdentityKey,
  type IdentitySkip,
  type UserSourceRow,
} from "./reading";
import { rawTimestamp } from "./rawTimestamp";
import { tableExists } from "./tables";

/** 1 回の実行の締切の既定(pnpm task の 1 回。Google の段は提供元を 1 人 1 回呼ぶ) */
const DEFAULT_BUDGET_MS = 10 * 60_000;
/** 1 束の件数 */
const PAGE_SIZE = 200;

export type BackfillStage = "users" | "google" | "line" | "x";

/**
 * 段ごとの数: scanned = 読んだ行、identities = その利用者の物として在る身元(前の回に作った物も)、grants・passwords・keys・infos = この回に足した行、
 * refreshed = この回に古い表の値で書き直した行(パスワード・鍵・情報・X の許可の scope)
 */
export type BackfillCounts = { scanned: number; identities: number; grants: number; passwords: number; keys: number; infos: number; refreshed: number };

export type BackfillResult = {
  /** 締切で止まった(続きは同じ命令) */
  incomplete: boolean;
  /** 止まった段(incomplete の時) */
  stoppedAt: BackfillStage | null;
  stages: Record<BackfillStage, BackfillCounts & { skipped: boolean }>;
  /** 身元を作らなかった users の行の数(理由ごと) */
  userSkips: Partial<Record<IdentitySkip, number>>;
  /** Google の段: つないだ google.com が無かった・アカウントが無かった利用者の数 */
  googleMissing: number;
};

export type BackfillDeps = {
  /** 選んだ口 auth のアカウントの発行元(Firebase の時だけ使う。決まらなければ null) */
  firebaseIssuer: () => string | null;
  /** LINE の身元の発行元(LINE の項目と同じ lineIssuer()、提供者の範囲つき。LINE_PROVIDER_ID が無ければ null) */
  lineIssuer: () => string | null;
  /** Firebase のアカウントに結んだ google.com の uid(rawId。Google の段、Firebase の時だけ。アカウントか Google が無ければ null) */
  googleUidOf: (firebaseUid: string) => Promise<string | null>;
};

type UserRow = UserSourceRow & {
  local_password: string | null;
  failed_login_count: number;
  /** 生の SQL は文字列で返す(rawTimestamp で Date にしてから drizzle の列へ) */
  locked_until: Date | string | null;
  last_failed_login_at: Date | string | null;
};
type LineRow = { id: string; user_id: string; line_user_id: string; display_name: string | null };
type XRow = {
  id: string;
  user_id: string;
  x_user_id: string;
  username: string | null;
  display_name: string | null;
  access_token_encrypted: string;
  refresh_token_encrypted: string | null;
  /** 生の SQL は文字列で返す(rawTimestamp で Date にしてから drizzle の列へ) */
  token_expires_at: Date | string | null;
  scopes: string[] | null;
};

const emptyCounts = (): BackfillCounts & { skipped: boolean } => ({
  scanned: 0,
  identities: 0,
  grants: 0,
  passwords: 0,
  keys: 0,
  infos: 0,
  refreshed: 0,
  skipped: false,
});

/** 挿入か書き直しか(Postgres: 挿入した行は xmax = 0) */
const insertedFlag = sql<boolean>`(xmax = 0)`;

/** 足した数と書き直した数 */
function split(rows: Array<{ inserted: boolean }>): { added: number; refreshed: number } {
  const added = rows.filter((row) => row.inserted).length;
  return { added, refreshed: rows.length - added };
}

/** 身元を足し(在れば何もしない)、その利用者の物になっている身元の id を返す(別の利用者が持つ鍵は返さない = 確認が数える) */
async function ensureIdentities(tx: DbTransaction, wanted: Array<IdentityKey & { userId: string }>): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (wanted.length === 0) return ids;
  await tx
    .insert(AuthIdentityTable)
    .values(wanted.map((w) => ({ user_id: w.userId, issuer: w.issuer, subject: w.subject })))
    .onConflictDoNothing();
  const subjects = [...new Set(wanted.map((w) => w.subject))];
  const issuers = [...new Set(wanted.map((w) => w.issuer))];
  const rows = await tx
    .select({ id: AuthIdentityTable.id, issuer: AuthIdentityTable.issuer, subject: AuthIdentityTable.subject, user_id: AuthIdentityTable.user_id })
    .from(AuthIdentityTable)
    .where(and(inArray(AuthIdentityTable.issuer, issuers), inArray(AuthIdentityTable.subject, subjects)));
  // 持ち主の利用者ごとに引く(同じ (issuer, subject) を 2 行が求めた時、身元を取った方だけが自分の id を得る。取れなかった方は確認の heldByOther)
  const asked = new Set(wanted.map((w) => ownedIdentityKey(w)));
  for (const row of rows) {
    const key = ownedIdentityKey({ issuer: row.issuer, subject: row.subject, userId: row.user_id });
    if (asked.has(key)) ids.set(key, row.id);
  }
  return ids;
}

/** ensureIdentities の結果を引く鍵 = (issuer, subject) と持ち主の利用者 */
function ownedIdentityKey(w: IdentityKey & { userId: string }): string {
  return `${identityMapKey(w)}\n${w.userId}`;
}

/** 用途の許可を足す(在れば何もしない)。足した数を返す */
async function insertGrants(tx: DbTransaction, grants: Array<{ identityId: string; use: string }>): Promise<number> {
  if (grants.length === 0) return 0;
  const rows = await tx
    .insert(AuthUseGrantTable)
    .values(grants.map((g) => ({ identity_id: g.identityId, use: g.use })))
    .onConflictDoNothing()
    .returning({ id: AuthUseGrantTable.id });
  return rows.length;
}

/** scope を古い表が持つ許可(X の api)を足すか scope を書き直す */
async function upsertScopedGrants(tx: DbTransaction, grants: Array<{ identityId: string; use: string; scope: string[] | null }>): Promise<{ added: number; refreshed: number }> {
  if (grants.length === 0) return { added: 0, refreshed: 0 };
  const rows = await tx
    .insert(AuthUseGrantTable)
    .values(grants.map((g) => ({ identity_id: g.identityId, use: g.use, scope: g.scope })))
    .onConflictDoUpdate({ target: [AuthUseGrantTable.identity_id, AuthUseGrantTable.use], set: { scope: sql`excluded.scope` } })
    .returning({ inserted: insertedFlag });
  return split(rows);
}

/** 情報を足すか古い表の値で書き直す(写した時刻も) */
async function upsertInfos(tx: DbTransaction, infos: Array<{ identityId: string; item: string; value: unknown }>): Promise<{ added: number; refreshed: number }> {
  if (infos.length === 0) return { added: 0, refreshed: 0 };
  const rows = await tx
    .insert(AuthProviderInfoTable)
    .values(infos.map((i) => ({ identity_id: i.identityId, item: i.item, value: i.value })))
    .onConflictDoUpdate({
      target: [AuthProviderInfoTable.identity_id, AuthProviderInfoTable.item],
      set: { value: sql`excluded.value`, copied_at: sql`now()` },
    })
    .returning({ inserted: insertedFlag });
  return split(rows);
}

/** パスワードの資格を足すか古い列(ハッシュ・ロックの 3 列)で書き直す */
async function upsertPasswords(tx: DbTransaction, passwords: Array<typeof AuthPasswordCredentialTable.$inferInsert>): Promise<{ added: number; refreshed: number }> {
  if (passwords.length === 0) return { added: 0, refreshed: 0 };
  const rows = await tx
    .insert(AuthPasswordCredentialTable)
    .values(passwords)
    .onConflictDoUpdate({
      target: AuthPasswordCredentialTable.identity_id,
      set: {
        hash: sql`excluded.hash`,
        hash_method: sql`excluded.hash_method`,
        failed_login_count: sql`excluded.failed_login_count`,
        locked_until: sql`excluded.locked_until`,
        last_failed_login_at: sql`excluded.last_failed_login_at`,
        updated_at: sql`now()`,
      },
    })
    .returning({ inserted: insertedFlag });
  return split(rows);
}

/** 鍵を足すか古い表の値(暗号のまま)で書き直す。値が変わった時だけ使えない印を外す */
async function upsertKeys(tx: DbTransaction, keys: Array<typeof AuthProviderKeyTable.$inferInsert>): Promise<{ added: number; refreshed: number }> {
  if (keys.length === 0) return { added: 0, refreshed: 0 };
  const rows = await tx
    .insert(AuthProviderKeyTable)
    .values(keys)
    .onConflictDoUpdate({
      target: [AuthProviderKeyTable.identity_id, AuthProviderKeyTable.slot],
      set: {
        access_token_encrypted: sql`excluded.access_token_encrypted`,
        refresh_token_encrypted: sql`excluded.refresh_token_encrypted`,
        expires_at: sql`excluded.expires_at`,
        unusable_at: sql`case when ${AuthProviderKeyTable.access_token_encrypted} = excluded.access_token_encrypted
          and ${AuthProviderKeyTable.refresh_token_encrypted} is not distinct from excluded.refresh_token_encrypted
          then ${AuthProviderKeyTable.unusable_at} else null end`,
      },
    })
    .returning({ inserted: insertedFlag });
  return split(rows);
}

/** 1 段を締切つきの束で流す(id の順、続きは id より後) */
async function runStage<T extends { id: string }>(
  deadline: Date,
  fetchPage: (afterId: string | undefined) => Promise<T[]>,
  processChunk: (items: T[]) => Promise<void>,
): Promise<{ budgetExhausted: boolean }> {
  const result = await runBudgetedBatches<T, string>({
    deadline,
    fetchNext: async (cursor) => {
      const items = await fetchPage(cursor);
      const last = items.at(-1);
      return last ? { items, cursor: last.id, done: items.length < PAGE_SIZE } : null;
    },
    processChunk: async (items) => processChunk(items),
  });
  return { budgetExhausted: result.budgetExhausted };
}

/** 埋め戻しを締切まで流す(依存を渡す形。本物の束は runIdentityBackfill) */
export async function backfillIdentities(deps: BackfillDeps, options: { budgetMs?: number } = {}): Promise<BackfillResult> {
  const deadline = createDeadline(options.budgetMs ?? DEFAULT_BUDGET_MS);
  const stages: BackfillResult["stages"] = { users: emptyCounts(), google: emptyCounts(), line: emptyCounts(), x: emptyCounts() };
  const userSkips: BackfillResult["userSkips"] = {};
  let googleMissing = 0;
  const firebaseIssuer = deps.firebaseIssuer();
  const lineIssuerValue = deps.lineIssuer();
  const stop = (stage: BackfillStage): BackfillResult => ({ incomplete: true, stoppedAt: stage, stages, userSkips, googleMissing });

  // 1. users → 身元 + login(+ local のハッシュ)
  const users = await runStage<UserRow>(
    deadline,
    async (afterId) =>
      (await db.execute(sql`
        select u.id, u.provider_type::text as provider_type, u.provider_uid, u.is_demo, u.local_password,
               u.failed_login_count, u.locked_until, u.last_failed_login_at,
               coalesce((select array_agg(ai.issuer) from auth_identities ai where ai.user_id = u.id and ai.subject = u.provider_uid), '{}') as bound_issuers
        from users u
        where ${afterId ? sql`u.id > ${afterId}` : sql`true`}
        order by u.id
        limit ${PAGE_SIZE}
      `)) as unknown as UserRow[],
    async (rows) => {
      const counts = stages.users;
      counts.scanned += rows.length;
      const wanted: Array<IdentityKey & { userId: string; row: UserRow }> = [];
      for (const row of rows) {
        const identity = identityOfUser(row, { firebase: firebaseIssuer, line: lineIssuerValue });
        if ("skip" in identity) {
          // 持たない利用者(demo・custom・simulator)も作れない行(no_issuer など)も数えるだけ。作れない行は確認が「行き先の無い行」に出す
          userSkips[identity.skip] = (userSkips[identity.skip] ?? 0) + 1;
          continue;
        }
        wanted.push({ ...identity, userId: row.id, row });
      }
      await db.transaction(async (tx) => {
        const ids = await ensureIdentities(tx, wanted);
        counts.identities += ids.size;
        const grants: Array<{ identityId: string; use: string }> = [];
        const passwords: Array<typeof AuthPasswordCredentialTable.$inferInsert> = [];
        for (const w of wanted) {
          const identityId = ids.get(ownedIdentityKey(w));
          if (!identityId) continue;
          grants.push({ identityId, use: LOGIN_USE });
          if (w.row.provider_type === "local" && w.row.local_password) {
            passwords.push({
              identity_id: identityId,
              hash: w.row.local_password,
              hash_method: LOCAL_HASH_METHOD,
              failed_login_count: w.row.failed_login_count ?? 0,
              locked_until: rawTimestamp(w.row.locked_until),
              last_failed_login_at: rawTimestamp(w.row.last_failed_login_at),
            });
          }
        }
        counts.grants += await insertGrants(tx, grants);
        const written = await upsertPasswords(tx, passwords);
        counts.passwords += written.added;
        counts.refreshed += written.refreshed;
      });
    },
  );
  if (users.budgetExhausted) return stop("users");

  // 2. Firebase の google.com の利用者 → Google の身元(rawId)+ login。提供元の呼び出しは取引の外
  if (firebaseIssuer) {
    const google = await runStage<{ id: string; provider_uid: string }>(
      deadline,
      async (afterId) =>
        (await db.execute(sql`
          select u.id, u.provider_uid
          from users u
          where u.provider_type = 'google.com' and u.provider_uid is not null and not u.is_demo
            and not exists (select 1 from auth_identities ai where ai.user_id = u.id and ai.issuer = ${GOOGLE_ISSUER})
            and ${afterId ? sql`u.id > ${afterId}` : sql`true`}
          order by u.id
          limit ${PAGE_SIZE}
        `)) as unknown as Array<{ id: string; provider_uid: string }>,
      async (rows) => {
        const counts = stages.google;
        counts.scanned += rows.length;
        const wanted: Array<IdentityKey & { userId: string }> = [];
        for (const row of rows) {
          const googleUid = await deps.googleUidOf(row.provider_uid);
          if (!googleUid) {
            googleMissing += 1;
            continue;
          }
          wanted.push({ issuer: GOOGLE_ISSUER, subject: googleUid, userId: row.id });
        }
        await db.transaction(async (tx) => {
          const ids = await ensureIdentities(tx, wanted);
          counts.identities += ids.size;
          counts.grants += await insertGrants(tx, [...ids.values()].map((identityId) => ({ identityId, use: LOGIN_USE })));
        });
      },
    );
    if (google.budgetExhausted) return stop("google");
  } else {
    stages.google.skipped = true;
  }

  // 3. user_line_profiles → LINE の身元 + notify + 情報 name
  if (await tableExists("user_line_profiles")) {
    const line = await runStage<LineRow>(
      deadline,
      async (afterId) =>
        (await db.execute(sql`
          select id, user_id, line_user_id, display_name from user_line_profiles
          where ${afterId ? sql`id > ${afterId}` : sql`true`}
          order by id
          limit ${PAGE_SIZE}
        `)) as unknown as LineRow[],
      async (rows) => {
        const counts = stages.line;
        counts.scanned += rows.length;
        // LINE の身元の字面は提供者の範囲つき(LINE の項目と同じ lineIssuer)。無いまま流すと身元が写せないので止める
        if (!lineIssuerValue) throw new Error("LINE の身元の発行元が決まらない: env LINE_PROVIDER_ID(LINE の提供者の ID)を設定してから流す");
        const issuer = lineIssuerValue;
        const wanted = rows.map((row) => ({ issuer, subject: row.line_user_id, userId: row.user_id, row }));
        await db.transaction(async (tx) => {
          const ids = await ensureIdentities(tx, wanted);
          counts.identities += ids.size;
          const grants: Array<{ identityId: string; use: string }> = [];
          const infos: Array<{ identityId: string; item: string; value: unknown }> = [];
          for (const w of wanted) {
            const identityId = ids.get(ownedIdentityKey(w));
            if (!identityId) continue;
            grants.push({ identityId, use: NOTIFY_USE });
            if (w.row.display_name) infos.push({ identityId, item: INFO_NAME, value: w.row.display_name });
          }
          counts.grants += await insertGrants(tx, grants);
          const written = await upsertInfos(tx, infos);
          counts.infos += written.added;
          counts.refreshed += written.refreshed;
        });
      },
    );
    if (line.budgetExhausted) return stop("line");
  } else {
    stages.line.skipped = true;
  }

  // 4. user_x_profiles → X の身元 + api + 鍵(暗号のまま)+ 情報
  if (await tableExists("user_x_profiles")) {
    const x = await runStage<XRow>(
      deadline,
      async (afterId) =>
        (await db.execute(sql`
          select id, user_id, x_user_id, username, display_name, access_token_encrypted, refresh_token_encrypted, token_expires_at, scopes
          from user_x_profiles
          where ${afterId ? sql`id > ${afterId}` : sql`true`}
          order by id
          limit ${PAGE_SIZE}
        `)) as unknown as XRow[],
      async (rows) => {
        const counts = stages.x;
        counts.scanned += rows.length;
        const wanted = rows.map((row) => ({ issuer: X_ISSUER, subject: row.x_user_id, userId: row.user_id, row }));
        await db.transaction(async (tx) => {
          const ids = await ensureIdentities(tx, wanted);
          counts.identities += ids.size;
          const grants: Array<{ identityId: string; use: string; scope: string[] | null }> = [];
          const keys: Array<typeof AuthProviderKeyTable.$inferInsert> = [];
          const infos: Array<{ identityId: string; item: string; value: unknown }> = [];
          for (const w of wanted) {
            const identityId = ids.get(ownedIdentityKey(w));
            if (!identityId) continue;
            grants.push({ identityId, use: API_USE, scope: w.row.scopes });
            // 値は @/lib/crypto の暗号のまま写す(復号しない)
            keys.push({
              identity_id: identityId,
              slot: X_KEY_SLOT,
              access_token_encrypted: w.row.access_token_encrypted,
              refresh_token_encrypted: w.row.refresh_token_encrypted,
              expires_at: rawTimestamp(w.row.token_expires_at),
            });
            if (w.row.display_name) infos.push({ identityId, item: INFO_NAME, value: w.row.display_name });
            if (w.row.username) infos.push({ identityId, item: INFO_PREFERRED_USERNAME, value: w.row.username });
          }
          const scoped = await upsertScopedGrants(tx, grants);
          const keyWrites = await upsertKeys(tx, keys);
          const infoWrites = await upsertInfos(tx, infos);
          counts.grants += scoped.added;
          counts.keys += keyWrites.added;
          counts.infos += infoWrites.added;
          counts.refreshed += scoped.refreshed + keyWrites.refreshed + infoWrites.refreshed;
        });
      },
    );
    if (x.budgetExhausted) return stop("x");
  } else {
    stages.x.skipped = true;
  }

  return { incomplete: false, stoppedAt: null, stages, userSkips, googleMissing };
}

/** 選んだ口 auth のアカウントの発行元(Firebase の時だけ。ほかの実装・未設定は null。確認 ./check.ts も読む) */
export function selectedFirebaseIssuer(): string | null {
  try {
    const issuer = getAuthOperations().accountIssuer();
    return issuer.startsWith(FIREBASE_ISSUER_PREFIX) ? issuer : null;
  } catch {
    return null;
  }
}

/** 本物の束で埋め戻す(移行 auth:identity-backfill と切り替えの命令 auth:switch が呼ぶ) */
export function runIdentityBackfill(options: { budgetMs?: number } = {}): Promise<BackfillResult> {
  return backfillIdentities(
    {
      firebaseIssuer: selectedFirebaseIssuer,
      lineIssuer,
      googleUidOf: async (firebaseUid) => {
        const account = await getAuthUser(firebaseUid);
        return account?.providerData.find((p) => p.providerId === "google.com")?.uid || null;
      },
    },
    options,
  );
}
