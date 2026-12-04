// src/domains/core/userXProfile/services/server/xAccount.ts
//
// X の API の用途(用途 api、plugs/connectionUses/api.ts)の本体: 利用者の X のアカウントと、その人として X の API を呼ぶクライアント。
// 表は持たない(D55: 外部の ID は auth の身元の行だけ、鍵は auth の鍵の表)。読むのは auth の公開の口だけ:
// - 鍵: readKey(利用者 × X の項目 × 用途 api)。期限切れは X の項目の refresh で取り直し、暗号にして書き戻すまで auth がする
// - X のユーザー ID = 身元の subject(identityFor / findByIdentity)、ユーザー名・名前 = 情報の入れ物(readInfos の preferred_username・name)
// 依存は createXAccountService に渡す(単体テストは偽物、本物の束は ./userXProfileService.ts)

import type { TwitterApi } from "twitter-api-v2";

import { DomainError } from "@/lib/errors";

/** 利用者の X のアカウント(鍵は含めない) */
export type XAccount = {
  userId: string;
  /** X のユーザー ID(身元の subject) */
  xUserId: string;
  /** @ の後の名前(情報 preferred_username。届いていなければ null) */
  username: string | null;
  /** 表示名(情報 name) */
  name: string | null;
};

/** X の API の用途の名前 */
export const X_API_USE = "api";

export const X_NOT_CONNECTED_MESSAGE = "X 連携されていません";

type XKey = {
  accessToken: string;
  save(newKey: { accessToken: string; refreshToken?: string | null; expiresAt: Date | null }): Promise<boolean>;
};

export type XAccountDeps = {
  /** 用途 api の鍵(無い・許可が無い = null。期限切れは取り直し済み) */
  readKey: (userId: string) => Promise<XKey | null>;
  /** 利用者の X の身元の subject */
  subjectOf: (userId: string) => Promise<string | null>;
  /** X の身元の持ち主 */
  userIdOf: (xUserId: string) => Promise<string | null>;
  /** 情報の入れ物(利用者 → 項目 → 値) */
  infosOf: (userIds: readonly string[]) => Promise<Map<string, Record<string, unknown>>>;
  createClient: (accessToken: string) => TwitterApi;
};

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export function createXAccountService(deps: XAccountDeps) {
  async function accountOf(userId: string, xUserId: string): Promise<XAccount> {
    const infos = (await deps.infosOf([userId])).get(userId) ?? {};
    return { userId, xUserId, username: text(infos.preferred_username), name: text(infos.name) };
  }

  /** 利用者の X のアカウント(X の身元が無ければ null) */
  async function findByUserId(userId: string): Promise<XAccount | null> {
    const xUserId = await deps.subjectOf(userId);
    return xUserId ? accountOf(userId, xUserId) : null;
  }

  /** X のユーザー ID からアプリの利用者の X のアカウント(持ち主が居なければ null) */
  async function findByXUserId(xUserId: string): Promise<XAccount | null> {
    const userId = await deps.userIdOf(xUserId);
    return userId ? accountOf(userId, xUserId) : null;
  }

  /**
   * その利用者として X の API を呼ぶクライアント(用途 api でつないでいない = 400『X 連携されていません』)。
   * 鍵の取り直しと書き戻しは auth の readKey がする
   */
  async function getValidClient(userId: string): Promise<{ client: TwitterApi; account: XAccount }> {
    const key = await deps.readKey(userId);
    const xUserId = key ? await deps.subjectOf(userId) : null;
    if (!key || !xUserId) throw new DomainError(X_NOT_CONNECTED_MESSAGE, { status: 400 });
    return { client: deps.createClient(key.accessToken), account: await accountOf(userId, xUserId) };
  }

  /** 呼び手が自分で取り直した鍵を書き戻す(暗号にするのは auth)。用途 api でつないでいない = 400 */
  async function updateTokens(userId: string, tokens: { accessToken: string; refreshToken?: string | null; expiresAt: number | Date | null }): Promise<void> {
    const key = await deps.readKey(userId);
    if (!key) throw new DomainError(X_NOT_CONNECTED_MESSAGE, { status: 400 });
    const expiresAt = tokens.expiresAt === null ? null : tokens.expiresAt instanceof Date ? tokens.expiresAt : new Date(tokens.expiresAt);
    if (!(await key.save({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken ?? null, expiresAt }))) {
      throw new DomainError(X_NOT_CONNECTED_MESSAGE, { status: 400 });
    }
  }

  return { findByUserId, findByXUserId, getValidClient, updateTokens };
}
