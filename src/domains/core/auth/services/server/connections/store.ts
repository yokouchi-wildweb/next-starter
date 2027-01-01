// src/domains/core/auth/services/server/connections/store.ts
//
// 身元と用途の表(02-4: auth_identities・auth_use_grants・auth_provider_keys・auth_provider_infos・auth_password_credentials)を動いている間に読み書きする、ただ 1 か所。
// 読み手 = 身元で引く口(../identity)・自前のログイン・提供元の流れ(./flow)・用途を外す(./removeUse.ts)・鍵の取り消しの送り箱の処理。
// - 身元: 1 つの外部アカウント(issuer, subject)は 1 人だけ(D97)。別の利用者が持つ身元を結ぼうとしたら 409
// - 用途の許可: 身元 × 用途で 1 行。login の許可がある身元だけがセッションを出せる(D54 (5) D100)
// - 鍵: 身元 × 鍵の枠で 1 行、暗号にして書く(@/lib/crypto)。取り消しは送り箱(unusable_at を付けて積み、処理が消す)
// - 情報の入れ物: 身元 × 項目名で 1 行。届いた項目だけを上書きし、写した時刻は項目ごと(D60)。メール・画像は入れない
// - 封じた鍵(sealConnectionKeys / unsealConnectionKeys): 登録の券が本登録の送信まで運ぶ鍵(暗号にしたまま、D149)
// 呼び手の tx を受ける(省略 = db)。書き込みは呼び手の取引の中で(用途の項目の granted / removed と同じ取引)

import { and, asc, count, eq, gt, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { UserTable } from "@/domains/core/user/entities/drizzle";
import type { ConnectionKey } from "@/lib/authBackend/points";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { decrypt, encrypt } from "@/lib/crypto";
import { db } from "@/lib/drizzle";
import { DomainError } from "@/lib/errors";
import { passwordHashMethodOf, type PasswordHashMethod } from "@/lib/passwordHash/server";

import {
  AuthIdentityTable,
  AuthPasswordCredentialTable,
  AuthProviderInfoTable,
  AuthProviderKeyTable,
  AuthUseGrantTable,
} from "../../../entities/drizzle";
import { isFormerBaseIssuer } from "../identity/formerBase";

type Executor = DbTransaction | typeof db;
const executor = (tx?: DbTransaction): Executor => tx ?? db;

/** 身元の行 */
export type IdentityRow = typeof AuthIdentityTable.$inferSelect;
/** 用途の許可の行 */
export type UseGrantRow = typeof AuthUseGrantTable.$inferSelect;

/** パスワードの資格の行 */
export type PasswordCredentialRow = typeof AuthPasswordCredentialTable.$inferSelect;

/** 身元の鍵 */
export type IdentityKey = { issuer: string; subject: string };

/** 情報の入れ物に入れない項目(D56 D95 D96) */
const NEVER_STORED_INFO = new Set(["email", "email_verified", "picture"]);

/** 用途 login の名前 */
export const LOGIN_USE = "login";

/** 別の利用者が持つ身元を結ぼうとした */
export class IdentityHeldByOtherUserError extends DomainError {
  constructor() {
    super("この外部アカウントは別の利用者につながっています", { status: 409 });
    this.name = "IdentityHeldByOtherUserError";
  }
}

/** (issuer, subject) の身元の行。無ければ null */
export async function findIdentity(key: IdentityKey, tx?: DbTransaction): Promise<IdentityRow | null> {
  const [row] = await executor(tx)
    .select()
    .from(AuthIdentityTable)
    .where(and(eq(AuthIdentityTable.issuer, key.issuer), eq(AuthIdentityTable.subject, key.subject)))
    .limit(1);
  return row ?? null;
}

/** その subject の身元の行が、どの発行元かによらず在るか(索引は無い。まれな呼び出しだけで使う) */
export async function hasIdentityWithSubject(subject: string, tx?: DbTransaction): Promise<boolean> {
  const [row] = await executor(tx).select({ id: AuthIdentityTable.id }).from(AuthIdentityTable).where(eq(AuthIdentityTable.subject, subject)).limit(1);
  return row !== undefined;
}

/** 利用者のその発行元の身元(複数なら古い方)。無ければ null */
export async function findIdentityOfUser(userId: string, issuer: string, tx?: DbTransaction): Promise<IdentityRow | null> {
  const [row] = await executor(tx)
    .select()
    .from(AuthIdentityTable)
    .where(and(eq(AuthIdentityTable.user_id, userId), eq(AuthIdentityTable.issuer, issuer)))
    .orderBy(asc(AuthIdentityTable.created_at))
    .limit(1);
  return row ?? null;
}

/** 利用者の身元の全部(1 人 0..n 行。ページ不要の小さな数) */
export function listIdentitiesOfUser(userId: string, tx?: DbTransaction): Promise<IdentityRow[]> {
  return executor(tx).select().from(AuthIdentityTable).where(eq(AuthIdentityTable.user_id, userId)).orderBy(asc(AuthIdentityTable.created_at));
}

/** 身元の行を id で */
export async function findIdentityById(identityId: string, tx?: DbTransaction): Promise<IdentityRow | null> {
  const [row] = await executor(tx).select().from(AuthIdentityTable).where(eq(AuthIdentityTable.id, identityId)).limit(1);
  return row ?? null;
}

/** 身元の用途の許可(無ければ null) */
export async function findGrant(identityId: string, use: string, tx?: DbTransaction): Promise<UseGrantRow | null> {
  const [row] = await executor(tx)
    .select()
    .from(AuthUseGrantTable)
    .where(and(eq(AuthUseGrantTable.identity_id, identityId), eq(AuthUseGrantTable.use, use)))
    .limit(1);
  return row ?? null;
}

/** 身元の許可の全部 */
export function listGrantsOfIdentity(identityId: string, tx?: DbTransaction): Promise<UseGrantRow[]> {
  return executor(tx).select().from(AuthUseGrantTable).where(eq(AuthUseGrantTable.identity_id, identityId));
}

/** 利用者の許可の全部(身元の発行元つき) */
export function listGrantsOfUser(userId: string, tx?: DbTransaction): Promise<Array<UseGrantRow & { issuer: string; subject: string }>> {
  return executor(tx)
    .select({
      id: AuthUseGrantTable.id,
      identity_id: AuthUseGrantTable.identity_id,
      use: AuthUseGrantTable.use,
      scope: AuthUseGrantTable.scope,
      provider_state: AuthUseGrantTable.provider_state,
      granted_at: AuthUseGrantTable.granted_at,
      last_authenticated_at: AuthUseGrantTable.last_authenticated_at,
      issuer: AuthIdentityTable.issuer,
      subject: AuthIdentityTable.subject,
    })
    .from(AuthUseGrantTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthUseGrantTable.identity_id))
    .where(eq(AuthIdentityTable.user_id, userId));
}

/** 利用者がその用途の許可を持つ身元の数(1 人の上限 perPersonLimit の数え) */
export async function countUseGrantsOfUser(userId: string, use: string, tx?: DbTransaction): Promise<number> {
  const [row] = await executor(tx)
    .select({ n: count() })
    .from(AuthUseGrantTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthUseGrantTable.identity_id))
    .where(and(eq(AuthIdentityTable.user_id, userId), eq(AuthUseGrantTable.use, use)));
  return Number(row?.n ?? 0);
}

/**
 * 身元を利用者に結ぶ(在れば返す)。同じ (issuer, subject) を別の利用者が持っていれば IdentityHeldByOtherUserError(409)。
 * 呼び手の取引の中で(作った利用者の行と同じ取引)
 */
export async function linkIdentity(input: IdentityKey & { userId: string }, tx: DbTransaction): Promise<IdentityRow> {
  await tx
    .insert(AuthIdentityTable)
    .values({ user_id: input.userId, issuer: input.issuer, subject: input.subject })
    .onConflictDoNothing({ target: [AuthIdentityTable.issuer, AuthIdentityTable.subject] });
  const row = await findIdentity(input, tx);
  if (!row) throw new Error(`身元 ${input.issuer} の行を作れなかった`);
  if (row.user_id !== input.userId) throw new IdentityHeldByOtherUserError();
  return row;
}

/** 用途の許可を書く(在れば範囲を上書きし、最後の認証の時刻を今にする) */
export async function upsertGrant(
  input: { identityId: string; use: string; scope: readonly string[] | null },
  tx: DbTransaction,
): Promise<{ created: boolean }> {
  const now = new Date();
  const [row] = await tx
    .insert(AuthUseGrantTable)
    .values({ identity_id: input.identityId, use: input.use, scope: input.scope ? [...input.scope] : null, last_authenticated_at: now })
    .onConflictDoUpdate({
      target: [AuthUseGrantTable.identity_id, AuthUseGrantTable.use],
      set: { scope: input.scope ? [...input.scope] : sql`${AuthUseGrantTable.scope}`, last_authenticated_at: now },
    })
    // xmax = 0 = この文で足した行(上書きした行は 0 でない)
    .returning({ inserted: sql<boolean>`(xmax = 0)` });
  return { created: row?.inserted === true };
}

/** login の許可を足す(在れば何もしない)。身元つきの利用者を作る道が使う */
export async function ensureLoginGrant(identityId: string, tx: DbTransaction): Promise<void> {
  await tx
    .insert(AuthUseGrantTable)
    .values({ identity_id: identityId, use: LOGIN_USE })
    .onConflictDoNothing({ target: [AuthUseGrantTable.identity_id, AuthUseGrantTable.use] });
}

/** その身元で認証した: 身元の最終使用と、その用途の許可の最後の認証の時刻を今にする */
export async function touchAuthenticated(identityId: string, use: string, tx?: DbTransaction): Promise<void> {
  const now = new Date();
  const run = executor(tx);
  await run.update(AuthIdentityTable).set({ last_used_at: now }).where(eq(AuthIdentityTable.id, identityId));
  await run
    .update(AuthUseGrantTable)
    .set({ last_authenticated_at: now })
    .where(and(eq(AuthUseGrantTable.identity_id, identityId), eq(AuthUseGrantTable.use, use)));
}

/**
 * 用途の許可の提供元の状態(provider_state)を書く(友だちの状態など、提供元 × 用途ごとの状態 D55)。
 * 許可の行が無ければ書かない(許可を作らない)。書いたら true
 */
export async function setGrantProviderState(identityId: string, use: string, state: Record<string, unknown>, tx: DbTransaction): Promise<boolean> {
  const updated = await tx
    .update(AuthUseGrantTable)
    .set({ provider_state: state })
    .where(and(eq(AuthUseGrantTable.identity_id, identityId), eq(AuthUseGrantTable.use, use)))
    .returning({ id: AuthUseGrantTable.id });
  return updated.length > 0;
}

/** 用途の許可を消す(消したら true) */
export async function deleteGrant(identityId: string, use: string, tx: DbTransaction): Promise<boolean> {
  const deleted = await tx
    .delete(AuthUseGrantTable)
    .where(and(eq(AuthUseGrantTable.identity_id, identityId), eq(AuthUseGrantTable.use, use)))
    .returning({ id: AuthUseGrantTable.id });
  return deleted.length > 0;
}

/**
 * 情報の入れ物に届いた項目だけを書く(D60): items = その組の頼む項目、received = 提供元から届いた物。
 * 届いていない項目は前の値のまま、写した時刻は項目ごとに今。メール・画像は入れない
 */
export async function writeInfos(
  identityId: string,
  received: Readonly<Record<string, unknown>>,
  items: readonly string[],
  tx: DbTransaction,
): Promise<number> {
  const now = new Date();
  const rows = items
    .filter((item) => !NEVER_STORED_INFO.has(item) && Object.prototype.hasOwnProperty.call(received, item) && received[item] !== undefined)
    .map((item) => ({ identity_id: identityId, item, value: received[item], copied_at: now }));
  if (rows.length === 0) return 0;
  await tx
    .insert(AuthProviderInfoTable)
    .values(rows)
    .onConflictDoUpdate({
      target: [AuthProviderInfoTable.identity_id, AuthProviderInfoTable.item],
      set: { value: sql`excluded.value`, copied_at: now },
    });
  return rows.length;
}

/** 利用者の身元の情報の入れ物の 1 項目(連携サービスの一覧の表示名など。メール・画像は入っていない) */
export function listInfosOfUser(
  userId: string,
  item: string,
  tx?: DbTransaction,
): Promise<Array<{ identity_id: string; value: unknown; copied_at: Date }>> {
  return executor(tx)
    .select({ identity_id: AuthProviderInfoTable.identity_id, value: AuthProviderInfoTable.value, copied_at: AuthProviderInfoTable.copied_at })
    .from(AuthProviderInfoTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthProviderInfoTable.identity_id))
    .where(and(eq(AuthIdentityTable.user_id, userId), eq(AuthProviderInfoTable.item, item)));
}

/** 情報の入れ物のうち keep に無い項目を消す(用途を外した時、残る許可の理由の無くなった項目) */
export async function deleteInfosExcept(identityId: string, keep: readonly string[], tx: DbTransaction): Promise<void> {
  const where =
    keep.length > 0
      ? and(eq(AuthProviderInfoTable.identity_id, identityId), notInArray(AuthProviderInfoTable.item, [...keep]))
      : eq(AuthProviderInfoTable.identity_id, identityId);
  await tx.delete(AuthProviderInfoTable).where(where);
}

/** 鍵を枠に書く(暗号にして。slots に無い枠の鍵は書かない)。在れば上書きして使える状態に戻す */
export async function writeKeys(identityId: string, keys: readonly ConnectionKey[], slots: readonly string[], tx: DbTransaction): Promise<number> {
  const rows = keys
    .filter((key) => slots.includes(key.slot))
    .map((key) => ({
      identity_id: identityId,
      slot: key.slot,
      access_token_encrypted: encrypt(key.accessToken),
      refresh_token_encrypted: key.refreshToken ? encrypt(key.refreshToken) : null,
      expires_at: key.expiresAt,
      unusable_at: null,
    }));
  if (rows.length === 0) return 0;
  await tx
    .insert(AuthProviderKeyTable)
    .values(rows)
    .onConflictDoUpdate({
      target: [AuthProviderKeyTable.identity_id, AuthProviderKeyTable.slot],
      set: {
        access_token_encrypted: sql`excluded.access_token_encrypted`,
        refresh_token_encrypted: sql`excluded.refresh_token_encrypted`,
        expires_at: sql`excluded.expires_at`,
        unusable_at: null,
      },
    });
  return rows.length;
}

/** 枠のうち keep に無い鍵を使えない状態にし、その id を返す(取り消しは送り箱。まだ使える鍵だけ) */
export async function markKeysUnusableExcept(identityId: string, keep: readonly string[], tx: DbTransaction): Promise<string[]> {
  const base = and(eq(AuthProviderKeyTable.identity_id, identityId), isNull(AuthProviderKeyTable.unusable_at));
  const where = keep.length > 0 ? and(base, notInArray(AuthProviderKeyTable.slot, [...keep])) : base;
  const marked = await tx.update(AuthProviderKeyTable).set({ unusable_at: new Date() }).where(where).returning({ id: AuthProviderKeyTable.id });
  return marked.map((row) => row.id);
}

/** 利用者の束 × 発行元 × 用途の許可を持つ身元(公開の読み口 ./reads.ts の通知の宛先) */
export function listGrantHolders(
  userIds: readonly string[],
  issuer: string,
  use: string,
  tx?: DbTransaction,
): Promise<Array<{ userId: string; subject: string; providerState: Record<string, unknown> | null }>> {
  if (userIds.length === 0) return Promise.resolve([]);
  return executor(tx)
    .select({ userId: AuthIdentityTable.user_id, subject: AuthIdentityTable.subject, providerState: AuthUseGrantTable.provider_state })
    .from(AuthUseGrantTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthUseGrantTable.identity_id))
    .where(and(inArray(AuthIdentityTable.user_id, [...userIds]), eq(AuthIdentityTable.issuer, issuer), eq(AuthUseGrantTable.use, use)));
}

/** 利用者の束 × 発行元の情報の入れ物の全項目(公開の読み口 ./reads.ts の readInfos) */
export function listInfosOfUsers(
  userIds: readonly string[],
  issuer: string,
  tx?: DbTransaction,
): Promise<Array<{ userId: string; item: string; value: unknown }>> {
  if (userIds.length === 0) return Promise.resolve([]);
  return executor(tx)
    .select({ userId: AuthIdentityTable.user_id, item: AuthProviderInfoTable.item, value: AuthProviderInfoTable.value })
    .from(AuthProviderInfoTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthProviderInfoTable.identity_id))
    .where(and(inArray(AuthIdentityTable.user_id, [...userIds]), eq(AuthIdentityTable.issuer, issuer)));
}

/** 使える鍵 1 つ(身元 × 枠、復号した値)。lock = 取引の中で行を押さえる(鍵の取り直しが重ならない) */
export async function findUsableKey(
  identityId: string,
  slot: string,
  options: { tx?: DbTransaction; lock?: boolean } = {},
): Promise<{ id: string; key: ConnectionKey } | null> {
  const query = executor(options.tx)
    .select({
      id: AuthProviderKeyTable.id,
      accessTokenEncrypted: AuthProviderKeyTable.access_token_encrypted,
      refreshTokenEncrypted: AuthProviderKeyTable.refresh_token_encrypted,
      expiresAt: AuthProviderKeyTable.expires_at,
    })
    .from(AuthProviderKeyTable)
    .where(and(eq(AuthProviderKeyTable.identity_id, identityId), eq(AuthProviderKeyTable.slot, slot), isNull(AuthProviderKeyTable.unusable_at)))
    .limit(1);
  const [row] = options.lock ? await query.for("update") : await query;
  if (!row) return null;
  return {
    id: row.id,
    key: {
      slot,
      accessToken: decrypt(row.accessTokenEncrypted),
      refreshToken: row.refreshTokenEncrypted ? decrypt(row.refreshTokenEncrypted) : null,
      expiresAt: row.expiresAt,
    },
  };
}

/** 取り直した鍵を書き戻す(暗号にして。使えない印の付いた行は書かない) */
export async function updateKeyTokens(keyId: string, key: Omit<ConnectionKey, "slot">, tx?: DbTransaction): Promise<boolean> {
  const updated = await executor(tx)
    .update(AuthProviderKeyTable)
    .set({
      access_token_encrypted: encrypt(key.accessToken),
      refresh_token_encrypted: key.refreshToken ? encrypt(key.refreshToken) : null,
      expires_at: key.expiresAt,
    })
    .where(and(eq(AuthProviderKeyTable.id, keyId), isNull(AuthProviderKeyTable.unusable_at)))
    .returning({ id: AuthProviderKeyTable.id });
  return updated.length > 0;
}

/** 鍵の行(取り消しの処理が読む) */
export async function findKey(keyId: string, tx?: DbTransaction) {
  const [row] = await executor(tx)
    .select({
      id: AuthProviderKeyTable.id,
      identityId: AuthProviderKeyTable.identity_id,
      slot: AuthProviderKeyTable.slot,
      accessTokenEncrypted: AuthProviderKeyTable.access_token_encrypted,
      refreshTokenEncrypted: AuthProviderKeyTable.refresh_token_encrypted,
      expiresAt: AuthProviderKeyTable.expires_at,
      unusableAt: AuthProviderKeyTable.unusable_at,
      issuer: AuthIdentityTable.issuer,
    })
    .from(AuthProviderKeyTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthProviderKeyTable.identity_id))
    .where(eq(AuthProviderKeyTable.id, keyId))
    .limit(1);
  return row ?? null;
}

/**
 * 取り消した鍵の行を消し、その身元に許可も鍵も残っていなければ身元の行も消す。
 * 使えない印(unusable_at)の付いたままの行だけ消す(取り消しの間につなぎ直して新しい鍵を書いた行は残す)
 */
export async function deleteRevokedKey(keyId: string, identityId: string, tx: DbTransaction): Promise<void> {
  await tx.delete(AuthProviderKeyTable).where(and(eq(AuthProviderKeyTable.id, keyId), isNotNull(AuthProviderKeyTable.unusable_at)));
  await deleteIdentityIfEmpty(identityId, tx);
}

/** 許可も鍵も残っていない身元の行を消す(情報の入れ物は一緒に消える) */
export async function deleteIdentityIfEmpty(identityId: string, tx: DbTransaction): Promise<boolean> {
  const deleted = await tx
    .delete(AuthIdentityTable)
    .where(
      and(
        eq(AuthIdentityTable.id, identityId),
        sql`not exists (select 1 from ${AuthUseGrantTable} where ${AuthUseGrantTable.identity_id} = ${identityId})`,
        sql`not exists (select 1 from ${AuthProviderKeyTable} where ${AuthProviderKeyTable.identity_id} = ${identityId})`,
      ),
    )
    .returning({ id: AuthIdentityTable.id });
  return deleted.length > 0;
}

/** 発行元の身元を持つ利用者の id を絞る SQL(listByIssuer の extraWhere) */
export function userIdsWithIssuerSql(issuer: string) {
  return sql`select ${AuthIdentityTable.user_id} from ${AuthIdentityTable} where ${AuthIdentityTable.issuer} = ${issuer}`;
}

/**
 * 利用者の身元のうち、今ログインに使える物の id(最後のログインの方法の数え。解除の確かめと一覧の soleLogin が読む)。
 * login の許可を持つ身元から、以前の土台の物(自前に移した後の Firebase など。許可は残るがログインできない)を除く
 */
export async function loginIdentityIdsOfUser(userId: string, tx?: DbTransaction): Promise<string[]> {
  const rows = await executor(tx)
    .select({ id: AuthIdentityTable.id, issuer: AuthIdentityTable.issuer })
    .from(AuthIdentityTable)
    .innerJoin(AuthUseGrantTable, and(eq(AuthUseGrantTable.identity_id, AuthIdentityTable.id), eq(AuthUseGrantTable.use, LOGIN_USE)))
    .where(eq(AuthIdentityTable.user_id, userId));
  return rows.filter((row) => !isFormerBaseIssuer(row.issuer)).map((row) => row.id);
}

/** 身元のパスワードの資格(無ければ null) */
export async function findPasswordCredential(identityId: string, tx?: DbTransaction): Promise<PasswordCredentialRow | null> {
  const [row] = await executor(tx)
    .select()
    .from(AuthPasswordCredentialTable)
    .where(eq(AuthPasswordCredentialTable.identity_id, identityId))
    .limit(1);
  return row ?? null;
}

/** ハッシュの方式。知らない形は書く前に止める(値はエラーに出さない) */
function hashMethodOf(hash: string): PasswordHashMethod {
  const method = passwordHashMethodOf(hash);
  if (!method) throw new Error("auth_password_credentials: 知らない形のパスワードのハッシュは書けません");
  return method;
}

/** パスワードのハッシュを書く(在れば上書き、方式はハッシュの形から)。ロックの列は変えない */
export async function upsertPasswordCredential(identityId: string, hash: string, tx?: DbTransaction): Promise<void> {
  const hash_method = hashMethodOf(hash);
  const now = new Date();
  await executor(tx)
    .insert(AuthPasswordCredentialTable)
    .values({ identity_id: identityId, hash, hash_method, updated_at: now })
    .onConflictDoUpdate({ target: AuthPasswordCredentialTable.identity_id, set: { hash, hash_method, updated_at: now } });
}

/**
 * 照合したハッシュを同じパスワードの新しいハッシュに替える。保存の値が照合した値のままの時だけ書く
 * (間にパスワードが変わっていれば何もせず false)。ロックの列は変えない
 */
export async function replacePasswordHash(
  identityId: string,
  { verifiedHash, newHash }: { verifiedHash: string; newHash: string },
  tx?: DbTransaction,
): Promise<boolean> {
  const replaced = await executor(tx)
    .update(AuthPasswordCredentialTable)
    .set({ hash: newHash, hash_method: hashMethodOf(newHash), updated_at: new Date() })
    .where(and(eq(AuthPasswordCredentialTable.identity_id, identityId), eq(AuthPasswordCredentialTable.hash, verifiedHash)))
    .returning({ id: AuthPasswordCredentialTable.id });
  return replaced.length > 0;
}

/** 利用者の束の自前の身元とハッシュ(資格が無ければ hash null)。身元が複数なら古い方、自前の身元の無い人は入らない */
export async function listLocalCredentialsOfUsers(
  userIds: readonly string[],
  tx?: DbTransaction,
): Promise<Map<string, { identityId: string; hash: string | null }>> {
  const found = new Map<string, { identityId: string; hash: string | null }>();
  if (userIds.length === 0) return found;
  const rows = await executor(tx)
    .select({ userId: AuthIdentityTable.user_id, identityId: AuthIdentityTable.id, hash: AuthPasswordCredentialTable.hash })
    .from(AuthIdentityTable)
    .leftJoin(AuthPasswordCredentialTable, eq(AuthPasswordCredentialTable.identity_id, AuthIdentityTable.id))
    .where(and(inArray(AuthIdentityTable.user_id, [...userIds]), eq(AuthIdentityTable.issuer, LOCAL_AUTH_ISSUER)))
    .orderBy(asc(AuthIdentityTable.created_at));
  for (const { userId, identityId, hash } of rows) if (!found.has(userId)) found.set(userId, { identityId, hash });
  return found;
}

/** 新しい身元と login の許可をまとめて書き、利用者の id → 身元の id を返す。subject が在れば投げる(呼び手が新しく作った値だけ) */
export async function insertLoginIdentities(
  rows: ReadonlyArray<IdentityKey & { userId: string }>,
  tx: DbTransaction,
): Promise<Map<string, string>> {
  if (rows.length === 0) return new Map();
  const inserted = await tx
    .insert(AuthIdentityTable)
    .values(rows.map(({ userId, issuer, subject }) => ({ user_id: userId, issuer, subject })))
    .returning({ id: AuthIdentityTable.id, userId: AuthIdentityTable.user_id });
  await tx.insert(AuthUseGrantTable).values(inserted.map(({ id }) => ({ identity_id: id, use: LOGIN_USE })));
  return new Map(inserted.map(({ id, userId }) => [userId, id]));
}

/** パスワードの資格をまとめて足す(上書きしない: 在る身元が混ざれば投げる) */
export async function insertPasswordCredentials(rows: ReadonlyArray<{ identityId: string; hash: string }>, tx: DbTransaction): Promise<void> {
  if (rows.length === 0) return;
  await tx
    .insert(AuthPasswordCredentialTable)
    .values(rows.map(({ identityId, hash }) => ({ identity_id: identityId, hash, hash_method: hashMethodOf(hash) })));
}

/** 提供元のアカウントの持ち主と、その人の自前の資格(Firebase のパスワードの持ち込みが読む列だけ) */
export type AccountOwnerRow = {
  subject: string;
  userId: string;
  role: string;
  status: typeof UserTable.$inferSelect.status;
  email: string | null;
  deletedAt: Date | null;
  own: { identityId: string; hash: string; method: PasswordCredentialRow["hash_method"] } | null;
};

/** 発行元 × subject の束の持ち主(論理削除済みも返す)。1 つの問い合わせ */
export async function listAccountOwners(issuer: string, subjects: readonly string[], tx?: DbTransaction): Promise<AccountOwnerRow[]> {
  if (subjects.length === 0) return [];
  const own = alias(AuthIdentityTable, "own_identity");
  const rows = await executor(tx)
    .select({
      subject: AuthIdentityTable.subject,
      userId: UserTable.id,
      role: UserTable.role,
      status: UserTable.status,
      email: UserTable.email,
      deletedAt: UserTable.deletedAt,
      identityId: own.id,
      hash: AuthPasswordCredentialTable.hash,
      method: AuthPasswordCredentialTable.hash_method,
    })
    .from(AuthIdentityTable)
    .innerJoin(UserTable, eq(UserTable.id, AuthIdentityTable.user_id))
    .leftJoin(own, and(eq(own.user_id, UserTable.id), eq(own.issuer, LOCAL_AUTH_ISSUER)))
    .leftJoin(AuthPasswordCredentialTable, eq(AuthPasswordCredentialTable.identity_id, own.id))
    .where(and(eq(AuthIdentityTable.issuer, issuer), inArray(AuthIdentityTable.subject, [...subjects])))
    .orderBy(asc(own.created_at));
  const owners = new Map<string, AccountOwnerRow>();
  for (const { identityId, hash, method, ...owner } of rows) {
    const key = JSON.stringify([owner.subject, owner.userId]);
    // 自前の身元が複数なら古い方(findIdentityOfUser と同じ)
    if (owners.has(key)) continue;
    owners.set(key, { ...owner, own: identityId && hash && method ? { identityId, hash, method } : null });
  }
  return [...owners.values()];
}

/** Firebase から持ち込んだままの資格の 1 ページ(身元の id の順)と、その人がその発行元に持つ subject */
export async function listBroughtCredentials(
  issuer: string,
  page: { after: string | null; limit: number },
): Promise<Array<{ identityId: string; subjects: string[] }>> {
  const rows = await db
    .select({ identityId: AuthIdentityTable.id, userId: AuthIdentityTable.user_id })
    .from(AuthPasswordCredentialTable)
    .innerJoin(AuthIdentityTable, eq(AuthIdentityTable.id, AuthPasswordCredentialTable.identity_id))
    .where(and(eq(AuthPasswordCredentialTable.hash_method, "firebase-scrypt"), page.after ? gt(AuthIdentityTable.id, page.after) : undefined))
    .orderBy(asc(AuthIdentityTable.id))
    .limit(page.limit);
  if (rows.length === 0) return [];
  const accounts = await db
    .select({ userId: AuthIdentityTable.user_id, subject: AuthIdentityTable.subject })
    .from(AuthIdentityTable)
    .where(and(eq(AuthIdentityTable.issuer, issuer), inArray(AuthIdentityTable.user_id, rows.map(({ userId }) => userId))));
  const subjects = new Map<string, string[]>();
  for (const { userId, subject } of accounts) subjects.set(userId, [...(subjects.get(userId) ?? []), subject]);
  return rows.map(({ identityId, userId }) => ({ identityId, subjects: subjects.get(userId) ?? [] }));
}

/** ロックの状態(失敗の数・一時のロックの期限・最後の失敗の時刻) */
export type PasswordLockState = { failedLoginCount: number; lockedUntil: Date | null; lastFailedLoginAt: Date | null };

/** ロックの状態を書く(資格の行が無ければ何もしない) */
export async function writePasswordLockState(identityId: string, state: PasswordLockState, tx?: DbTransaction): Promise<void> {
  await executor(tx)
    .update(AuthPasswordCredentialTable)
    .set({
      failed_login_count: state.failedLoginCount,
      locked_until: state.lockedUntil,
      last_failed_login_at: state.lastFailedLoginAt,
      updated_at: new Date(),
    })
    .where(eq(AuthPasswordCredentialTable.identity_id, identityId));
}

/**
 * パスワードを照らす前に 1 回分を取る: 資格の行の鍵を取り、decide の返す next を書く(null = 書かない)。判断と書き込みが 1 つの取引なので、
 * 同時の試みは 1 つずつ並び、後の物は前の結果を見る。now は鍵を取った後の時刻。返す credential は書く前の行。行が無ければ null
 */
export async function takePasswordAttempt<D>(
  identityId: string,
  decide: (state: PasswordLockState, now: Date) => { decision: D; next: PasswordLockState | null },
): Promise<{ credential: PasswordCredentialRow; decision: D } | null> {
  return db.transaction(async (tx) => {
    const [credential] = await tx
      .select()
      .from(AuthPasswordCredentialTable)
      .where(eq(AuthPasswordCredentialTable.identity_id, identityId))
      .limit(1)
      .for("update");
    if (!credential) return null;
    const { decision, next } = decide(
      {
        failedLoginCount: credential.failed_login_count,
        lockedUntil: credential.locked_until,
        lastFailedLoginAt: credential.last_failed_login_at,
      },
      new Date(),
    );
    if (next) await writePasswordLockState(identityId, next, tx as DbTransaction);
    return { credential, decision };
  });
}

/** 取った 1 回を戻す(数を 1 つ減らす。ロックは、その 1 回が書いた期限のままの時だけ前の値に戻す) */
export async function returnPasswordAttempt(
  identityId: string,
  { writtenLock, previousLock }: { writtenLock: Date | null; previousLock: Date | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ count: AuthPasswordCredentialTable.failed_login_count, lockedUntil: AuthPasswordCredentialTable.locked_until })
      .from(AuthPasswordCredentialTable)
      .where(eq(AuthPasswordCredentialTable.identity_id, identityId))
      .limit(1)
      .for("update");
    if (!row) return;
    const lockIsOurs = writtenLock !== null && row.lockedUntil?.getTime() === writtenLock.getTime();
    await tx
      .update(AuthPasswordCredentialTable)
      .set({
        failed_login_count: Math.max(row.count - 1, 0),
        locked_until: lockIsOurs ? previousLock : row.lockedUntil,
        updated_at: new Date(),
      })
      .where(eq(AuthPasswordCredentialTable.identity_id, identityId));
  });
}

/** 利用者の自前の資格のロックの状態を消す(失敗 0・期限なし。資格が無ければ何もしない) */
export async function clearPasswordLockStateOfUser(userId: string, tx?: DbTransaction): Promise<void> {
  const local = await findIdentityOfUser(userId, LOCAL_AUTH_ISSUER, tx);
  if (!local) return;
  await writePasswordLockState(local.id, { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null }, tx);
}

/** 登録の券が運ぶ、暗号にした鍵(本登録の送信が鍵の表へ書くまで) */
export type SealedConnectionKey = { slot: string; accessToken: string; refreshToken: string | null; expiresAt: string | null };

/** 鍵を暗号にして券に載せる形にする */
export function sealConnectionKeys(keys: readonly ConnectionKey[]): SealedConnectionKey[] {
  return keys.map((key) => ({
    slot: key.slot,
    accessToken: encrypt(key.accessToken),
    refreshToken: key.refreshToken ? encrypt(key.refreshToken) : null,
    expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
  }));
}

/** 券の封じた鍵を戻す(書くのは writeKeys: 鍵の表へ暗号にして) */
export function unsealConnectionKeys(sealed: readonly SealedConnectionKey[] | undefined): ConnectionKey[] {
  return (sealed ?? []).map((key) => ({
    slot: key.slot,
    accessToken: decrypt(key.accessToken),
    refreshToken: key.refreshToken ? decrypt(key.refreshToken) : null,
    expiresAt: key.expiresAt ? new Date(key.expiresAt) : null,
  }));
}
