// src/domains/core/user/services/server/registration/createIdentityUser.ts

import { and, eq } from "drizzle-orm";

import { userConfig } from "@/domains/user/config";
import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { UserRoleType } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserActivationSchema, UserCoreSchema } from "@/domains/core/user/entities/schema";
import { sanitizeUserName } from "@/domains/core/user/entities/userName";
import {
  findAvailableSuffixedUserName,
  isUserNameTaken,
  lockUserName,
} from "@/domains/core/user/services/server/helpers/nameAvailability";
import {
  lifecycleBaseOf,
  queueAfterCommit,
  runUserLifecycle,
  withUserLifecycleTransaction,
} from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import type { UserProviderType } from "@/domains/core/user/types";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordLoginEvent } from "@/domains/userLoginEvent/services/server";
import { getPublicColumns } from "@/lib/crud/server";
import { isPgUniqueViolation } from "@/lib/crud/server";
import type { DbExecutor, DbTransaction } from "@/lib/crud/server";
import { userBase } from "@/domains/core/user/services/server/userBase";

/** 表示名が空になったとき (プロバイダーが名前を返さない・使えない文字だけ) の既定名 */
export const PROVIDER_USER_DEFAULT_NAME = "ユーザー";

export type CreateIdentityUserInput = {
  /** USER_PROVIDER_TYPES の値 (users の enum。無い種類は上流に足してもらう) */
  providerType: UserProviderType;
  /** プロバイダー側の利用者 ID (LINE の userId など)。(providerType, providerUid) で 1 人 */
  providerUid: string;
  /** 行の email(提供元のアカウントを作った時のメール。外部の身元は null) */
  email?: string | null;
  /** プロバイダーの表示名。名前の規則 (sanitizeUserName・既定名・重複の扱い) を通して users.name になる */
  displayName: string | null | undefined;
  /** 新規・再登録のときの signupIp とログインの記録 signup に使う */
  ip?: string;
  /** 有効なロールであること (assertRoleEnabled)。既定のロールは呼び手の auth が決める (createWithIdentity: REGISTRATION_DEFAULT_ROLE。user は auth を読まない) */
  role: string;
  /** 呼び手の tx。渡せばその中で行い一緒に確定・巻き戻しする。省略 = 自分で 1 つ開く */
  tx?: DbTransaction;
};

export type CreateIdentityUserResult = {
  /** 公開の列だけの利用者 (localPassword など hiddenColumns は含まない) */
  user: User;
  /** この呼び出しで行を作ったとき true (既存の行を返した・有効化したときは false) */
  isNewUser: boolean;
  /** 退会者 (withdrawn) を再登録の規則で active に戻したとき true */
  isRejoin: boolean;
};

/**
 * 身元つきの利用者を引く・作る user の書き手(auth の createWithIdentity だけが呼ぶ。D15(a)・user.singleWriter)。
 * 呼び手は auth の公開の createWithIdentity を使う: 発行元(D4 の issuer)→ 今の列の providerType の読み替えは auth の中にあり、
 * この口が providerType を取るのは今の users の列のため(K3 で身元の表へ移り、この形は変わる)。
 * 身元なしの利用者(デモ・シミュレーター・管理画面で作るだけ)はここを通らない(user の公開の create)。
 *
 * - 既存 (同じ providerType・providerUid): 作らずに返す。状態は変えない
 *   (security_locked・suspended などの判断は establishSession の状態の分岐)
 *   - pending → 本登録と同じく active に (監査 user.registered)
 *   - withdrawn → 上流の再登録の規則で active に (監査 user.rejoined・signupIp・ログインの記録 signup)。
 *     退会者を断りたい呼び手は先に auth の findByIdentity で状態を見て、createWithIdentity を呼ばない
 * - 新規: 名前の規則 → active で作成 → 状態の履歴 → 節目 created(via identity)→ 監査 user.registered を 1 つの tx で。
 *   一番外のコミットの後にログインの記録 signup (best-effort、queueAfterCommit)
 * - 名前の重複: userConfig.name.unique.enabled のとき使用中 (予約名を含む) なら "名前_n" で避ける。
 *   無効のときはそのまま (他の作成の道と同じ規則)
 * - 同時に 2 回来て (provider_type, provider_uid) の unique 違反になったら、引き直して既存として返す
 *
 * 招待コード・流入の記録・プロフィールは扱わない (呼び手がこの後に行う)。
 * 未認証の経路で呼ばれるため、監査の actor は actorOverride で本人にする。
 */
export async function createIdentityUser(
  input: CreateIdentityUserInput,
): Promise<CreateIdentityUserResult> {
  const { role } = input;
  assertRoleEnabled(role);

  const write = async (tx: DbTransaction): Promise<WriteOutcome> => {
    try {
      // 呼び手の tx を巻き戻さずに unique 違反から戻れるよう、書き込みは savepoint の中で行う
      return await tx.transaction((sp) => writeInTx(sp, input, role));
    } catch (error) {
      if (!isPgUniqueViolation(error)) throw error;
      const existing = await findProviderUser(tx, input.providerType, input.providerUid);
      if (!existing) throw error;
      return { user: existing, isNewUser: false, isRejoin: false, loginEvent: false };
    }
  };

  const run = async (tx: DbTransaction) => {
    const outcome = await write(tx);
    // IP 横断検索用テーブル (user_login_events) の signup。新規・再登録のときだけ、一番外のコミットの後
    // (db に直に書くので、コミット前の別接続では users の FK で落ちる。呼び手が tx を渡す時も記録を失わない)。
    // recordLoginEvent は IP 未指定や書き込み失敗を内部で握り潰す best-effort。
    if (outcome.loginEvent) {
      const occurredAt = new Date();
      queueAfterCommit({
        label: "user.createIdentityUser signup login event",
        run: () => recordLoginEvent({ userId: outcome.user.id, eventType: "signup", ip: input.ip, occurredAt }),
      });
    }
    return outcome;
  };

  // 節目の TX(呼び手の tx を渡すなら、その一番外は withUserLifecycleTransaction で開いてあること)
  const outcome = await withUserLifecycleTransaction(input.tx, run);
  userBase.invalidateRequestMemo();

  return { user: outcome.user, isNewUser: outcome.isNewUser, isRejoin: outcome.isRejoin };
}

type WriteOutcome = CreateIdentityUserResult & { loginEvent: boolean };

async function writeInTx(
  tx: DbTransaction,
  input: CreateIdentityUserInput,
  role: string,
): Promise<WriteOutcome> {
  const { providerType, providerUid, displayName, ip } = input;
  const email = input.email ?? null;
  const now = new Date();

  const existing = await findProviderUser(tx, providerType, providerUid);

  if (existing) {
    if (existing.status !== "pending" && existing.status !== "withdrawn") {
      return { user: existing, isNewUser: false, isRejoin: false, loginEvent: false };
    }
    return activateExisting(tx, existing, { displayName, ip, role, now });
  }

  const name = await resolveProviderUserName(tx, displayName);
  const values = await UserCoreSchema.parseAsync({
    role,
    status: "active",
    providerType,
    providerUid,
    isDemo: false,
    email,
    localPassword: null,
    name,
    lastAuthenticatedAt: now,
    signupIp: ip ?? null,
  });

  const [user] = (await tx
    .insert(UserTable)
    .values(values)
    .returning(getPublicColumns(UserTable))) as User[];

  await recordStatusTransition({
    userId: user.id,
    fromStatus: null,
    toStatus: "active",
    trigger: "signup_activate",
    tx,
  });
  await runUserLifecycle("created", { ...lifecycleBaseOf(user), via: "identity" }, tx);

  await auditLogger.record({
    targetType: "user",
    targetId: user.id,
    subjectUserId: user.id,
    action: "user.registered",
    before: null,
    after: auditAfter(user),
    actorOverride: { actorType: "user", actorId: user.id },
    tx,
  });

  return { user, isNewUser: true, isRejoin: false, loginEvent: true };
}

/** pending / withdrawn の行を active にする (registerFromAuth の本登録・再登録と同じ監査名・状態の履歴) */
async function activateExisting(
  tx: DbTransaction,
  existing: User,
  params: { displayName: string | null | undefined; ip?: string; role: string; now: Date },
): Promise<WriteOutcome> {
  const isRejoin = existing.status === "withdrawn";
  const name = await resolveProviderUserName(tx, params.displayName, existing.id);

  const parsed = await UserActivationSchema.parseAsync({
    role: params.role as UserRoleType,
    status: "active",
    name,
    email: existing.email,
    lastAuthenticatedAt: params.now,
  });

  const user = await userBase.update(
    existing.id,
    {
      ...parsed,
      deletedAt: null,
      ...(isRejoin && params.ip ? { signupIp: params.ip } : {}),
    } as Parameters<typeof userBase.update>[1],
    tx,
  );

  await recordStatusTransition({
    userId: user.id,
    fromStatus: existing.status,
    toStatus: "active",
    trigger: "signup_activate",
    tx,
  });

  if (isRejoin) {
    await auditLogger.record({
      targetType: "user",
      targetId: user.id,
      subjectUserId: user.id,
      action: "user.rejoined",
      before: { status: existing.status },
      after: auditAfter(user),
      actorOverride: { actorType: "user", actorId: user.id },
      tx,
    });
  } else {
    await auditLogger.record({
      targetType: "user",
      targetId: user.id,
      subjectUserId: user.id,
      action: "user.registered",
      before: { status: existing.status },
      after: auditAfter(user),
      actorOverride: { actorType: "user", actorId: user.id },
      tx,
    });
  }

  return { user, isNewUser: false, isRejoin, loginEvent: isRejoin };
}

/**
 * プロバイダーの表示名を users.name に入れる名前にする。
 * sanitizeUserName → 空なら既定名 → unique.enabled のとき lockUserName と使用中の判定 → 使用中なら suffix。
 * lock は tx の終わりまで保たれ、同名の同時作成と直列化する。
 */
async function resolveProviderUserName(
  tx: DbTransaction,
  displayName: string | null | undefined,
  excludeUserId?: string,
): Promise<string> {
  const name = sanitizeUserName(displayName ?? "") || PROVIDER_USER_DEFAULT_NAME;

  if (!userConfig.name.unique.enabled) {
    return name;
  }

  await lockUserName(tx, name);
  if (!(await isUserNameTaken(name, { excludeUserId, executor: tx }))) {
    return name;
  }
  return findAvailableSuffixedUserName(name, { executor: tx, lockCandidates: true });
}

async function findProviderUser(
  executor: DbExecutor,
  providerType: UserProviderType,
  providerUid: string,
): Promise<User | null> {
  const [user] = (await executor
    .select(getPublicColumns(UserTable))
    .from(UserTable)
    .where(and(eq(UserTable.providerType, providerType), eq(UserTable.providerUid, providerUid)))
    .limit(1)) as User[];
  return user ?? null;
}

function auditAfter(user: User) {
  return {
    status: user.status,
    email: user.email,
    name: user.name,
    providerType: user.providerType,
  };
}
