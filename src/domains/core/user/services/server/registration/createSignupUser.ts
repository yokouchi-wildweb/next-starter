// src/domains/core/user/services/server/registration/createSignupUser.ts
//
// 本登録フォームの送信で利用者を作る user の書き手(D41 D77 D111 (b)、auth の createWithIdentity だけが呼ぶ)。仮の行(pending)は作らない。
// - 新規: フォームの名前(名前の規則 withUserNameGuard: 使用中なら 409)→ active で作成 → 状態の履歴 → 節目 created(via signup、
//   登録の券の入口と方法)→ 監査 user.registered を呼び手の TX で
// - 戻り(existingUserId、退会者 withdrawn・古い仮の行 pending): 同じ users.id を active に戻す(名前・メール・ロールはフォームの値)→
//   状態の履歴(節目 statusChanged)→ 監査 withdrawn は user.rejoined / pending は user.registered(D63 (3)、Q9)
// - メールは呼び手が正規化した値(auth の normalizeEmail)
// - 古い列 provider_type・provider_uid は今まで通り書く(D29、02-10 まで)。戻りは前の行の値を残す(読むのは 02-4 の埋め戻しだけ)
// - 新規・戻りのとき、一番外のコミットの後にログインの記録 signup(best-effort)
// 身元・login の許可・パスワードの資格は呼び手(auth)が同じ TX で書く。未認証の経路なので監査の actor は本人

import { eq } from "drizzle-orm";

import { auditLogger } from "@/domains/core/auditLog/services/server";
import type { UserRoleType } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
import { UserTable } from "@/domains/core/user/entities/drizzle";
import { UserActivationSchema, UserCoreSchema } from "@/domains/core/user/entities/schema";
import { withUserNameGuard } from "@/domains/core/user/services/server/helpers/nameAvailability";
import {
  lifecycleBaseOf,
  queueAfterCommit,
  runUserLifecycle,
  withUserLifecycleTransaction,
} from "@/domains/core/user/services/server/lifecycle";
import { recordStatusTransition } from "@/domains/core/user/services/server/statusHistory";
import { userBase } from "@/domains/core/user/services/server/userBase";
import type { UserLifecycleSignup, UserProviderType } from "@/domains/core/user/types";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import { recordLoginEvent } from "@/domains/userLoginEvent/services/server";
import type { DbTransaction } from "@/lib/crud/server";
import { getPublicColumns } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

/** 戻せる状態(退会者と古い仮の行) */
const RETURNABLE_STATUSES = ["withdrawn", "pending"] as const;

export type CreateSignupUserInput = {
  /** 確かめたメール(正規化済み) */
  email: string;
  /** フォームの表示名(名前の規則を通す) */
  name: string;
  /** 有効なロール(既定は呼び手の auth が決める) */
  role: string;
  /** 新しく作る行の古い列に書く値(D29): 外部の身元は提供元の種類と subject、メールの登録は選んだ実装の種類とアカウントの id。戻りでは読まない */
  providerType?: UserProviderType;
  providerUid?: string;
  /** 戻す利用者(退会者・古い仮の行)。省略 = 新しく作る */
  existingUserId?: string | null;
  /** 登録の券の入口と方法(節目 created に渡す) */
  signup: UserLifecycleSignup;
  ip?: string;
  /** 呼び手の tx(一番外は withUserLifecycleTransaction) */
  tx?: DbTransaction;
};

export type CreateSignupUserResult = {
  /** 公開の列だけの利用者 */
  user: User;
  /** この呼び出しで行を作った */
  isNewUser: boolean;
  /** 退会者を戻した */
  isRejoin: boolean;
};

export async function createSignupUser(input: CreateSignupUserInput): Promise<CreateSignupUserResult> {
  assertRoleEnabled(input.role);
  const outcome = await withUserLifecycleTransaction(input.tx, (tx) =>
    input.existingUserId ? returnUser(tx, input, input.existingUserId) : insertUser(tx, input),
  );
  // ログインの記録 signup(db に直に書くので一番外のコミットの後。IP 無し・失敗は中で握る)
  const occurredAt = new Date();
  queueAfterCommit({
    label: "user.createSignupUser signup login event",
    run: () => recordLoginEvent({ userId: outcome.user.id, eventType: "signup", ip: input.ip, occurredAt }),
  });
  userBase.invalidateRequestMemo();
  return outcome;
}

async function insertUser(tx: DbTransaction, input: CreateSignupUserInput): Promise<CreateSignupUserResult> {
  if (!input.providerType || !input.providerUid) throw new Error("createSignupUser: 新しく作る行の provider_type・provider_uid が無い(D29)");
  const now = new Date();
  const values = await UserCoreSchema.parseAsync({
    role: input.role,
    status: "active",
    providerType: input.providerType,
    providerUid: input.providerUid,
    isDemo: false,
    email: input.email,
    localPassword: null,
    name: input.name,
    lastAuthenticatedAt: now,
    signupIp: input.ip ?? null,
  });
  const user = await withUserNameGuard({ name: values.name, tx }, async (guardTx) => {
    const [inserted] = (await (guardTx ?? tx).insert(UserTable).values(values).returning(getPublicColumns(UserTable))) as User[];
    return inserted;
  });
  if (!user) throw new Error("createSignupUser: 行を書けなかった");

  await recordStatusTransition({ userId: user.id, fromStatus: null, toStatus: "active", trigger: "signup_activate", tx });
  await runUserLifecycle("created", { ...lifecycleBaseOf(user), via: "signup", signup: input.signup }, tx);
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
  return { user, isNewUser: true, isRejoin: false };
}

async function returnUser(tx: DbTransaction, input: CreateSignupUserInput, userId: string): Promise<CreateSignupUserResult> {
  // 取引の中で行を押さえて読む(同じ人の戻りが 2 つ同時に来ても 1 つだけ通る)
  const [existing] = (await tx
    .select(getPublicColumns(UserTable))
    .from(UserTable)
    .where(eq(UserTable.id, userId))
    .for("update")
    .limit(1)) as User[];
  if (!existing || !(RETURNABLE_STATUSES as readonly string[]).includes(existing.status)) {
    throw new DomainError("この利用者は戻せません", { status: 409 });
  }
  const isRejoin = existing.status === "withdrawn";
  const parsed = await UserActivationSchema.parseAsync({
    role: input.role as UserRoleType,
    status: "active",
    name: input.name,
    email: input.email,
    lastAuthenticatedAt: new Date(),
  });
  const user = await withUserNameGuard({ name: parsed.name, excludeUserId: userId, tx }, (guardTx) =>
    userBase.update(
      userId,
      { ...parsed, deletedAt: null, ...(isRejoin && input.ip ? { signupIp: input.ip } : {}) } as Parameters<typeof userBase.update>[1],
      guardTx ?? tx,
    ),
  );
  await recordStatusTransition({ userId, fromStatus: existing.status, toStatus: "active", trigger: "signup_activate", tx });
  await auditLogger.record({
    targetType: "user",
    targetId: userId,
    subjectUserId: userId,
    action: isRejoin ? "user.rejoined" : "user.registered",
    before: { status: existing.status },
    after: auditAfter(user),
    actorOverride: { actorType: "user", actorId: userId },
    tx,
  });
  return { user, isNewUser: false, isRejoin };
}

function auditAfter(user: User) {
  return { status: user.status, email: user.email, name: user.name };
}
