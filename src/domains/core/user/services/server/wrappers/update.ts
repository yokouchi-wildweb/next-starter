// src/domains/core/user/services/server/wrappers/update.ts

import type { User } from "@/domains/core/user/entities";
import { UserUpdateByAdminSchema } from "@/domains/core/user/entities";
import type { UpdateUserInput } from "@/domains/core/user/services/types";
import { userBase, baseOptions } from "../userBase";
import { DomainError } from "@/lib/errors";
import { omitUndefined } from "@/lib/crud/server";
import { hasRoleProfile, type UserRoleType } from "@/domains/core/user/constants";
import { userProfileService } from "@/domains/core/userProfile/services/server/userProfileService";
import { syncBelongsToManyRelations } from "@/lib/crud/server";
import { db, withAfterCommit } from "@/lib/drizzle";
import { assertEmailFree } from "../helpers/emailMatch";
import { assertPhoneAvailability } from "../helpers/assertPhoneAvailability";
import { resolveUserNameForGuard, withUserNameGuard } from "../helpers/nameAvailability";
import { selfUpdateSchema } from "../helpers/selfUpdate";
import { userFacingValidationMessage } from "../helpers/validationMessage";
import { lifecycleBaseOf, runUserLifecycle } from "@/domains/core/user/services/server/lifecycle";
import type { UserLifecycleAttribute, UserProviderAccountIntent } from "@/domains/core/user/types";
import { providerAccountItem } from "../creation/console/providerAccount";
import { userConfig } from "@/domains/user/config";
import { normalizePhoneNumber } from "@/domains/core/user/utils/phoneNumber";
import { normalizeEmail } from "@/utils/normalizeEmail";

/** この更新が節目 attributesChanged で知らせる属性(ロールは changeRole が知らせる) */
const LIFECYCLE_ATTRIBUTES = ["name", "email", "phoneNumber"] as const satisfies readonly UserLifecycleAttribute[];

/** 値が来ているか(未指定・null・空文字は来ていない扱い) */
function hasValue(value: unknown): boolean {
  return typeof value === "string" ? value.trim().length > 0 : value != null;
}

type UpdateSchema = typeof UserUpdateByAdminSchema | ReturnType<typeof selfUpdateSchema>;

/**
 * 認可済みの呼び手用の更新(汎用 API は管理者限定、サーバー内の処理)。セッションは読まない。
 * 利用者の入力をそのまま渡す route は updateSelf を使う(ここは管理者のスキーマで検証する)。
 */
export async function update(id: string, rawData?: UpdateUserInput): Promise<User> {
  return applyUpdate(id, rawData, UserUpdateByAdminSchema);
}

/** 本人の更新。actor は route の ctx.user */
export async function updateSelf(actor: { userId: string; role: string }, rawData?: UpdateUserInput): Promise<User> {
  return applyUpdate(actor.userId, rawData, selfUpdateSchema(actor));
}

async function applyUpdate(
  id: string,
  rawData: UpdateUserInput | undefined,
  schema: UpdateSchema,
): Promise<User> {
  if (!rawData || typeof rawData !== "object") {
    throw new DomainError("更新データが不正です", { status: 400 });
  }

  const { profileData, user_tag_ids, ...restRawData } = rawData;

  // 状態は状態の履歴と節目 statusChanged を書くサービスだけが書く(スキーマに無いので、黙って捨てずに断る)
  if ("status" in restRawData && restRawData.status !== undefined) {
    throw new DomainError("ステータスはこの更新では変更できません(ステータス変更の操作を使ってください)", { status: 400 });
  }
  // パスワードは auth の setAccountPassword(POST /api/admin/user/[userId]/password)だけが書く(黙って捨てずに断る)
  // 型(UpdateUserInput)には無いキー: 外から来た値として読む
  const untrusted = rawData as Record<string, unknown>;
  if (hasValue(untrusted.newPassword) || hasValue(untrusted.password)) {
    throw new DomainError("パスワードはこの更新では変更できません(パスワード設定の操作を使ってください)", { status: 400 });
  }

  const current = await userBase.get(id);
  if (!current) {
    throw new DomainError("ユーザーが見つかりません", { status: 404 });
  }

  // ロールは changeRole(監査つき)だけが書く。今と同じ値は通し、違う値は黙って捨てずに断る。本人のスキーマは今までどおり落とす
  if (schema === UserUpdateByAdminSchema && untrusted.role !== undefined && untrusted.role !== current.role) {
    throw new DomainError("ロールはこの更新では変更できません(ロール変更の操作を使ってください)", { status: 400 });
  }

  const result = await schema.safeParseAsync(restRawData);

  if (!result.success) {
    // 値は出さない(パスワードなどが入り得る)
    console.warn(
      "[userService.update] 検証エラー:",
      result.error.errors.map((issue) => ({ path: issue.path.join("."), code: issue.code })),
    );
    throw new DomainError(
      userFacingValidationMessage(result.error.errors[0], userConfig.updateValidation.fallbackMessage),
      { status: 400 },
    );
  }

  // phoneNumber は管理者更新時のみスキーマに含まれる
  const parsedData = result.data as Record<string, unknown>;
  const rest = result.data;
  const phoneNumber = parsedData.phoneNumber as string | null | undefined;

  const updatePayload = omitUndefined(rest) as Partial<User>;
  // メールは正規化した値で比べて書く(D91 (a))。1 メール 1 アカウント(D73): 提供元に書く前にほかの行(論理削除も)とのぶつかりを 409
  if (typeof updatePayload.email === "string") {
    updatePayload.email = normalizeEmail(updatePayload.email);
    if (updatePayload.email !== current.email) await assertEmailFree(updatePayload.email, { exceptUserId: id });
  }

  // 電話番号は利用者の行だけに書く(提供元へは書かない)。使われている番号は、提供元にメールを書く前に 409。変更時に phoneVerifiedAt も更新。
  // 前に +810… の形で保存した同じ番号は変更ではない(確認済みの印を動かさない)
  const sameNumber = Boolean(phoneNumber && current.phoneNumber && phoneNumber === normalizePhoneNumber(current.phoneNumber));
  if (sameNumber) {
    delete updatePayload.phoneNumber;
  } else if (phoneNumber !== undefined && phoneNumber !== current.phoneNumber) {
    if (phoneNumber) await assertPhoneAvailability({ phoneNumber, excludeUserId: id });
    updatePayload.phoneNumber = phoneNumber;
    updatePayload.phoneVerifiedAt = phoneNumber ? new Date() : null;
  }

  // ユーザー情報の更新 (表示名が変わる場合・デモから通常に戻す場合は一意性ガードを通す)
  const nameForGuard = resolveUserNameForGuard(current, updatePayload);
  // 名前・メール・電話のうち値が変わった鍵(節目 attributesChanged)
  const changedAttributes = LIFECYCLE_ATTRIBUTES.filter(
    (key) => updatePayload[key] !== undefined && updatePayload[key] !== current[key],
  );
  // ログインの名前(メール)を提供元に書く: 資格の操作の 3 段(D58 (1))。①② = 受け口 userProviderAccount の項目(取引の外、
  // ぶつかり 409・ほか 500 はここで投げて行を書かない)→ ③ = 下の節目の TX で settle。提供元がアカウントを持たない行は項目が何もしない
  const loginEmailIntent = await writeLoginEmail(current, updatePayload);
  // 行の更新と節目 attributesChanged を 1 つの節目の TX で
  const updatedUser =
    Object.keys(updatePayload).length === 0
      ? current
      : await withAfterCommit(undefined, async (tx) => {
          const updated = await withUserNameGuard({ name: nameForGuard, excludeUserId: id, tx }, (guardTx) =>
            userBase.update(id, updatePayload, guardTx ?? tx),
          );
          if (changedAttributes.length > 0) {
            await runUserLifecycle("attributesChanged", { ...lifecycleBaseOf(updated), changed: changedAttributes }, tx);
          }
          if (loginEmailIntent) await providerAccountItem().settle(loginEmailIntent, id, tx);
          return updated;
        });

  // プロフィールデータの更新
  const role = current.role as UserRoleType;
  if (profileData && hasRoleProfile(role)) {
    await userProfileService.upsertProfile(id, role, profileData);
  }

  // ユーザータグの同期
  if (user_tag_ids !== undefined) {
    const relationValues = new Map<string, unknown[]>();
    relationValues.set("user_tag_ids", user_tag_ids);
    await syncBelongsToManyRelations(
      db,
      baseOptions.belongsToManyRelations,
      id,
      relationValues,
    );
    (updatedUser as User).user_tag_ids = user_tag_ids;
  }

  return updatedUser;
}

/**
 * 変わったログインの名前(メール)を提供元に書く(①②)。意図を返し、呼び手が本体の TX で settle する(③)。
 * 値がある時だけ(項目がメールとパスワードのアカウントに絞る)。変わらない値は呼ばない(null)。
 * 提供元のアカウントを持たない利用者は項目が何もしない(身元の表で決める)
 */
async function writeLoginEmail(current: User, updatePayload: Partial<User>): Promise<UserProviderAccountIntent | null> {
  const { email } = updatePayload;
  if (typeof email !== "string" || email.length === 0 || email === current.email) return null;
  return providerAccountItem().setLoginEmail({ userId: current.id, email });
}
