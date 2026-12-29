// src/domains/core/auth/services/server/identity/pendingBlockers.ts
//
// 仮の行を消す前の守り(切り替えの命令の段 start と段 pending の直前、D153)。users.id を指す外部キーのうち、行を消させない物
// (ON DELETE RESTRICT = confdeltype 'r'・NO ACTION = 'a')を pg のカタログから読み(スキーマを問わない = fork の表も)、
// その外部キーごとに仮の利用者(users.status = pending)を指す行を探す。1 件でもあれば呼び手は何も消さずに止める(上流は fork の表の行を消さない)。
// CASCADE('c')・SET NULL('n')・SET DEFAULT('d')は今まで通り消す側が片付くので数えない。
// カタログは消す処理の中身を知らない: 節目 hardDeleting の項目が片付ける表でも、外部キーが RESTRICT / NO ACTION なら止める
// (直し方 = その外部キーを ON DELETE CASCADE にする、または自分でその行を消す(使い捨てのタスク・その利用者の user:hard-delete)、そして打ち直す)

import { sql } from "drizzle-orm";

import { db } from "@/lib/drizzle";

/** 外部キーごとに並べる利用者 id の上限(数は total に全部) */
export const BLOCKER_ID_CAP = 20;

/** カタログの 1 行(users.id を指す外部キー 1 つ) */
export type UserForeignKey = { schema: string; table: string; column: string; confdeltype: string };

export type PendingBlocker = {
  /** "<スキーマ>.<表>" */
  table: string;
  column: string;
  onDelete: "restrict" | "no action";
  /** 指されている仮の利用者の id(id の順、BLOCKER_ID_CAP まで) */
  userIds: string[];
  /** 指されている仮の利用者の数 */
  total: number;
};

export type PendingBlockersReport = {
  blockers: PendingBlocker[];
  /** 止める物がある仮の利用者の数(外部キーをまたいで重ねない) */
  blockedUsers: number;
};

export type PendingBlockersDeps = {
  listUserForeignKeys: () => Promise<UserForeignKey[]>;
  /** その外部キーが指す仮の利用者(id の順で limit まで + 全部の数 + 全部の id は重ね数えのため) */
  findPendingHits: (fk: UserForeignKey, limit: number) => Promise<{ userIds: string[]; total: number; allIds: string[] }>;
};

const ON_DELETE: Record<string, PendingBlocker["onDelete"] | undefined> = { r: "restrict", a: "no action" };

/** users.id を指す外部キー(どのスキーマでも)。users が無ければ空 */
async function listUserForeignKeys(): Promise<UserForeignKey[]> {
  const rows = (await db.execute(sql`
    select n.nspname as schema, c.relname as "table", a.attname as column, con.confdeltype::text as confdeltype
    from pg_constraint con
    join lateral unnest(con.conkey, con.confkey) as k(attnum, refnum) on true
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
    join pg_attribute ra on ra.attrelid = con.confrelid and ra.attnum = k.refnum
    where con.contype = 'f' and con.confrelid = to_regclass('users') and ra.attname = 'id'
    order by n.nspname, c.relname, a.attname
  `)) as unknown as UserForeignKey[];
  return rows;
}

// 読む行の上限 = 仮の利用者の数(古い流れが残した行だけ、増えない)。重ね数えのため id は全部読む
async function findPendingHits(fk: UserForeignKey, limit: number): Promise<{ userIds: string[]; total: number; allIds: string[] }> {
  const rows = (await db.execute(sql`
    select distinct u.id::text as id
    from ${sql.identifier(fk.schema)}.${sql.identifier(fk.table)} r
    join users u on u.id = r.${sql.identifier(fk.column)}
    where u.status = 'pending'
    order by 1
  `)) as unknown as Array<{ id: string }>;
  const allIds = rows.map((row) => row.id);
  return { userIds: allIds.slice(0, limit), total: allIds.length, allIds };
}

/** 仮の行の数(試し走りが出す) */
export async function countPendingUsers(): Promise<number> {
  const rows = (await db.execute(sql`select count(*)::int as n from users where status = 'pending'`)) as unknown as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

/** 仮の行の削除を止める物を探す(読むだけ。依存を渡せる形: 単体テストは偽物のカタログ) */
export async function findPendingBlockers(
  deps: PendingBlockersDeps = { listUserForeignKeys, findPendingHits },
  cap = BLOCKER_ID_CAP,
): Promise<PendingBlockersReport> {
  const blockers: PendingBlocker[] = [];
  const blocked = new Set<string>();
  for (const fk of await deps.listUserForeignKeys()) {
    const onDelete = ON_DELETE[fk.confdeltype];
    if (!onDelete) continue;
    const hits = await deps.findPendingHits(fk, cap);
    if (hits.total === 0) continue;
    for (const id of hits.allIds) blocked.add(id);
    blockers.push({ table: `${fk.schema}.${fk.table}`, column: fk.column, onDelete, userIds: hits.userIds, total: hits.total });
  }
  return { blockers, blockedUsers: blocked.size };
}

/** 運用者に出す文(止める物の一覧と直し方) */
export function describePendingBlockers(report: PendingBlockersReport): string {
  const lines = report.blockers.map(
    (b) => `- ${b.table}.${b.column}(ON DELETE ${b.onDelete.toUpperCase()}): ${b.total} 人 ${b.userIds.join(", ")}${b.total > b.userIds.length ? ` …ほか ${b.total - b.userIds.length} 人` : ""}`,
  );
  return [
    `仮の行(users.status = pending)のうち ${report.blockedUsers} 人を、消させない外部キーの行が指しています(何も消していません):`,
    ...lines,
    "直し方: その外部キーを ON DELETE CASCADE にする、または自分でその行を消す(使い捨てのタスク・その利用者の pnpm task user:hard-delete)。その後に打ち直す",
    "(節目 hardDeleting の項目が片付ける表でも、この守りはカタログだけを読むので止めます)",
  ].join("\n");
}
