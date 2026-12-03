// src/domains/core/auth/services/server/identity/backfill/check.ts
//
// 身元の表の確認(読むだけ。02-4 の骨、02-9 の切り替えの命令が埋め戻しの後に流す。D19・D95)。どれか 1 件でもあれば止める:
// - missingIdentity: 身元を持つはずの users の行(demo・custom・simulator でない)で身元が 1 つも無い行(Firebase の発行元が決まらない時もここ)
// - missingPassword: local でハッシュを持つ行でパスワードの資格が無い行
// - missingLoginGrant: その利用者の写した身元(写すはずの発行元・subject = provider_uid)は在るが用途 login の許可が無い行(ログインできない)
// - missingGoogle: Firebase の google.com の利用者で Google の身元が無い行(提供元につないだ google.com が無い行を含む)
// - missingLine / missingX: user_line_profiles / user_x_profiles の行で、その利用者の LINE / X の身元が無い行
// - heldByOther: 写すはずの (issuer, subject) を別の利用者の身元が持っている行(同じ身元が 2 人にあった。新しい流れで作った行 = reading.ts の new_flow は見ない)
//   一覧の reason: same_provider_uid_row = 持ち主の users の行が同じ provider_uid(旧 separate の頃に 1 つの外部アカウントへ 2 行)/
//   identity_of_other_user = それ以外。status / held_by_status で両方の状態を出す(退会済みの重複は user:hard-delete、生きている重複は人が決める: Internals.md)
// - emailCollisions: normalizeEmail(@/utils/normalizeEmail)が同じ users の組(adminGeneral = 管理者と一般の利用者の組、D95)。
//   正規化は DB の式でなく同じ関数で数える(./emailCollisions.ts。users を束で読む)
// - triggers: 切り替えが読む・書く表(users・user_line_profiles・user_x_profiles・身元の 7 表)の利用者のトリガー
// 一覧は各 LIST_LIMIT 件まで(数は全件)

import { sql, type SQL } from "drizzle-orm";

import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import { db } from "@/lib/drizzle";

import { lineIssuer } from "@/lib/line";

import { GOOGLE_ISSUER, X_ISSUER } from "../issuerReading";
import { selectedFirebaseIssuer } from "./backfill";
import { createEmailCollisionCounter } from "./emailCollisions";
import { LOGIN_USE, SIMULATOR_UID_PREFIX } from "./reading";
import { tableExists } from "./tables";

const LIST_LIMIT = 50;
/** メールの重なりを数える時に一度に読む users の数 */
const EMAIL_PAGE_SIZE = 5000;

/** 切り替えが読む・書く表(トリガーを数える) */
export const SWITCH_TABLES = [
  "users",
  "user_line_profiles",
  "user_x_profiles",
  "auth_identities",
  "auth_password_credentials",
  "auth_use_grants",
  "auth_provider_keys",
  "auth_provider_infos",
  "auth_registration_tickets",
  "auth_verification_links",
] as const;

export type CheckFinding = { count: number; list: Array<Record<string, unknown>> };

export type IdentityCheckReport = {
  ok: boolean;
  missingIdentity: CheckFinding;
  missingPassword: CheckFinding;
  missingLoginGrant: CheckFinding;
  missingGoogle: CheckFinding;
  missingLine: CheckFinding;
  missingX: CheckFinding;
  heldByOther: CheckFinding;
  emailCollisions: CheckFinding & { adminGeneral: number };
  triggers: CheckFinding;
};

/** 数と一覧(上限つき)を 1 つの問いで読む */
async function finding(rowsQuery: SQL): Promise<CheckFinding> {
  const rows = (await db.execute(sql`
    with found as (${rowsQuery})
    select (select count(*)::int from found) as total, coalesce((select json_agg(f) from (select * from found limit ${LIST_LIMIT}) f), '[]'::json) as list
  `)) as unknown as Array<{ total: number; list: Array<Record<string, unknown>> }>;
  return { count: rows[0]?.total ?? 0, list: rows[0]?.list ?? [] };
}

/** users の行が写るはずの身元の発行元(SQL の式。Firebase・LINE の発行元が決まらなければその種類は null) */
function expectedIssuer(firebaseIssuer: string | null, lineIssuerValue: string | null): SQL {
  return sql`case u.provider_type::text
    when 'local' then ${LOCAL_AUTH_ISSUER}
    when 'line' then ${lineIssuerValue}::text
    else ${firebaseIssuer}::text end`;
}

/** 身元を持つはずの users の行(埋め戻しの reading.ts の identityOfUser と同じ決まり) */
const needsIdentity = sql`not u.is_demo and u.provider_type::text <> 'custom' and u.provider_uid is not null
  and u.provider_uid not like ${`${SIMULATOR_UID_PREFIX}%`}`;

/**
 * 新しい流れ(本登録フォーム)で作った行: その利用者の subject = provider_uid の身元が在り、写すはずの発行元の物が無い(reading.ts の new_flow と同じ)
 */
function newFlowRow(issuer: SQL): SQL {
  return sql`(exists (select 1 from auth_identities b where b.user_id = u.id and b.subject = u.provider_uid)
    and not exists (select 1 from auth_identities b where b.user_id = u.id and b.subject = u.provider_uid and b.issuer = ${issuer}))`;
}

/** 正規化したメールの重なり(users を id の順に束で読んで normalizeEmail で数える) */
async function emailCollisionFinding(): Promise<CheckFinding & { adminGeneral: number }> {
  const counter = createEmailCollisionCounter();
  let afterId: string | null = null;
  for (;;) {
    const rows = (await db.execute(sql`
      select id, email, role::text as role from users
      where email is not null and ${afterId ? sql`id > ${afterId}` : sql`true`}
      order by id
      limit ${EMAIL_PAGE_SIZE}
    `)) as unknown as Array<{ id: string; email: string | null; role: string }>;
    for (const row of rows) counter.add(row);
    if (rows.length < EMAIL_PAGE_SIZE) break;
    afterId = rows[rows.length - 1].id;
  }
  const groups = counter.groups();
  return {
    count: groups.length,
    list: groups.slice(0, LIST_LIMIT).map((g) => ({ email: g.email, user_ids: g.userIds, roles: g.roles, admin_general: g.adminGeneral })),
    adminGeneral: groups.filter((g) => g.adminGeneral).length,
  };
}

/**
 * 身元を持つはずで身元の行が 1 つも無い利用者が居るか(確認の missingIdentity と同じ決まり)。切り替えを待つ守り(../switchGate.ts、D103)が読む:
 * 居る = 切り替え(auth:switch)の前の古い行がある。新しい作り手の行・身元の無い利用者(デモ・custom・シミュレーター)は数えない
 */
export async function hasUserWithoutIdentity(): Promise<boolean> {
  const rows = (await db.execute(sql`
    select exists (select 1 from users u where ${needsIdentity} and not exists (select 1 from auth_identities ai where ai.user_id = u.id)) as present
  `)) as unknown as Array<{ present: boolean }>;
  return rows[0]?.present === true;
}

/** 確認を流す(依存を渡す形。本物は runIdentityCheck)。lineIssuerValue = LINE の身元の発行元(LINE の項目と同じ lineIssuer()) */
export async function checkIdentities(firebaseIssuer: string | null, lineIssuerValue: string | null): Promise<IdentityCheckReport> {
  const issuer = expectedIssuer(firebaseIssuer, lineIssuerValue);
  const hasLine = await tableExists("user_line_profiles");
  const hasX = await tableExists("user_x_profiles");
  const none: CheckFinding = { count: 0, list: [] };

  const missingIdentity = await finding(sql`
    select u.id as user_id, u.provider_type::text as provider_type from users u
    where ${needsIdentity} and not exists (select 1 from auth_identities ai where ai.user_id = u.id)
    order by u.id`);
  const missingPassword = await finding(sql`
    select u.id as user_id from users u
    where ${needsIdentity} and u.provider_type::text = 'local' and u.local_password is not null
      and not exists (
        select 1 from auth_password_credentials pc join auth_identities ai on ai.id = pc.identity_id
        where ai.user_id = u.id and ai.issuer = ${LOCAL_AUTH_ISSUER})
    order by u.id`);
  const missingLoginGrant = await finding(sql`
    select u.id as user_id, ai.issuer, ai.subject from users u
    join auth_identities ai on ai.user_id = u.id and ai.issuer = ${issuer} and ai.subject = u.provider_uid
    where ${needsIdentity}
      and not exists (select 1 from auth_use_grants g where g.identity_id = ai.id and g.use = ${LOGIN_USE})
    order by u.id`);
  const missingGoogle = firebaseIssuer
    ? await finding(sql`
        select u.id as user_id from users u
        where ${needsIdentity} and u.provider_type::text = 'google.com'
          and not exists (select 1 from auth_identities ai where ai.user_id = u.id and ai.issuer = ${GOOGLE_ISSUER})
        order by u.id`)
    : none;
  const missingLine = hasLine
    ? await finding(sql`
        select p.user_id, p.line_user_id from user_line_profiles p
        where not exists (select 1 from auth_identities ai where ai.user_id = p.user_id and ai.issuer = ${lineIssuerValue}::text and ai.subject = p.line_user_id)
        order by p.id`)
    : none;
  const missingX = hasX
    ? await finding(sql`
        select p.user_id, p.x_user_id from user_x_profiles p
        where not exists (select 1 from auth_identities ai where ai.user_id = p.user_id and ai.issuer = ${X_ISSUER} and ai.subject = p.x_user_id)
        order by p.id`)
    : none;

  const heldParts: SQL[] = [
    sql`select 'users' as source, u.id as user_id, u.status::text as status, ai.user_id as held_by, h.status::text as held_by_status,
          case when h.provider_uid = u.provider_uid then 'same_provider_uid_row' else 'identity_of_other_user' end as reason,
          ai.issuer, ai.subject from users u
        join auth_identities ai on ai.issuer = ${issuer} and ai.subject = u.provider_uid and ai.user_id <> u.id
        left join users h on h.id = ai.user_id
        where ${needsIdentity} and not ${newFlowRow(issuer)}`,
  ];
  if (hasLine) {
    heldParts.push(sql`select 'user_line_profiles', p.user_id, u.status::text, ai.user_id, h.status::text, 'identity_of_other_user', ai.issuer, ai.subject
        from user_line_profiles p
        join auth_identities ai on ai.issuer = ${lineIssuerValue}::text and ai.subject = p.line_user_id and ai.user_id <> p.user_id
        left join users u on u.id = p.user_id left join users h on h.id = ai.user_id`);
  }
  if (hasX) {
    heldParts.push(sql`select 'user_x_profiles', p.user_id, u.status::text, ai.user_id, h.status::text, 'identity_of_other_user', ai.issuer, ai.subject
        from user_x_profiles p
        join auth_identities ai on ai.issuer = ${X_ISSUER} and ai.subject = p.x_user_id and ai.user_id <> p.user_id
        left join users u on u.id = p.user_id left join users h on h.id = ai.user_id`);
  }
  const heldByOther = await finding(sql.join(heldParts, sql` union all `));

  const emailCollisions = await emailCollisionFinding();

  const triggers = await finding(sql`
    select event_object_table as table_name, trigger_name, event_manipulation as event
    from information_schema.triggers
    where trigger_schema = current_schema()
      and event_object_table in (${sql.join(SWITCH_TABLES.map((name) => sql`${name}`), sql`, `)})
    order by 1, 2`);

  const counts = [missingIdentity, missingPassword, missingLoginGrant, missingGoogle, missingLine, missingX, heldByOther, emailCollisions, triggers];
  return {
    ok: counts.every((f) => f.count === 0),
    missingIdentity,
    missingPassword,
    missingLoginGrant,
    missingGoogle,
    missingLine,
    missingX,
    heldByOther,
    emailCollisions,
    triggers,
  };
}

/** 確認の結果の数だけ(task の結果・誤りの文に載せる) */
export function checkCounts(report: IdentityCheckReport): Record<string, number> {
  return {
    missingIdentity: report.missingIdentity.count,
    missingPassword: report.missingPassword.count,
    missingLoginGrant: report.missingLoginGrant.count,
    missingGoogle: report.missingGoogle.count,
    missingLine: report.missingLine.count,
    missingX: report.missingX.count,
    heldByOther: report.heldByOther.count,
    emailCollisions: report.emailCollisions.count,
    adminGeneralPairs: report.emailCollisions.adminGeneral,
    triggers: report.triggers.count,
  };
}

/** 本物で確認する(移行 auth:identity-check と切り替えの命令 auth:switch が呼ぶ) */
export function runIdentityCheck(): Promise<IdentityCheckReport> {
  return checkIdentities(selectedFirebaseIssuer(), lineIssuer());
}
