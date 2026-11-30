// src/domains/core/auth/services/server/identity/createWithIdentity.ts
//
// 身元つきの利用者を引く・作る auth の公開の口(D15(a))。新しいログインの方法・管理画面の作成が呼ぶ。
// 身元の渡し方は 2 つ:
// - identity: { issuer, subject }(照合した身元。issuer = D4 の字面)。今の列の provider_type は auth が読み替える
//   (./issuerReading.ts の providerTypeToCreate: Firebase の iss と local は 1 つに決まらないので断る。K3 で外す)
// - account: { email, password }(提供元のアカウントを今作る)。口 auth(getAuthOperations)で作り、選んだ実装の provider_type の行にする。
//   同じメールのアカウントが在れば 409、ほかの提供元の誤りは 500(未設定はそのまま)。行の作成が失敗したら作ったアカウントを消す
// 行を書くのは user の書き手(userService.createIdentityUser: 既存・本登録待ち・退会者の再登録・名前の規則・節目 created)。
// 身元の無い利用者(デモ・シミュレーター・管理画面で作るだけ)はここを通らない(user の公開の create)

import { userService } from "@/domains/core/user/services/server/userService";
import { AuthAccountExistsError } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";
import type { User } from "@/domains/core/user/entities";

import { getAuthOperations, rethrowIfNotConfigured } from "../authPort";
import type { IdentityKey } from "./findByIdentity";
import { accountProviderType, providerTypeToCreate } from "./issuerReading";

/** 同じメールのアカウントが在る時の文言(管理画面の作成と同じ) */
const ACCOUNT_EXISTS_MESSAGE = "同じメールアドレスのユーザーが既に存在します";

type CreateWithIdentityCommon = {
  /** 提供元の表示名。名前の規則(sanitizeUserName・既定名・重複の扱い)を通して users.name になる */
  displayName: string | null | undefined;
  /** 省略 = 登録の既定のロール。有効なロールであること */
  role?: string;
  /** 新規・再登録のときの signupIp とログインの記録 signup */
  ip?: string;
  /** 呼び手の tx(一番外は withUserLifecycleTransaction)。省略 = 自分で 1 つ開く */
  tx?: DbTransaction;
};

export type CreateWithIdentityInput = CreateWithIdentityCommon &
  (
    | { identity: IdentityKey; account?: undefined }
    | { account: { email: string; password: string }; identity?: undefined }
  );

export type CreateWithIdentityResult = {
  /** 公開の列だけの利用者 */
  user: User;
  /** この呼び出しで行を作ったとき true */
  isNewUser: boolean;
  /** 退会者を再登録の規則で active に戻したとき true */
  isRejoin: boolean;
};

/** 身元つきの利用者を引く・作る(既存は返す、pending は本登録、withdrawn は再登録。断るなら先に findByIdentity で状態を見る) */
export async function createWithIdentity(input: CreateWithIdentityInput): Promise<CreateWithIdentityResult> {
  const common = { displayName: input.displayName, role: input.role, ip: input.ip, tx: input.tx };
  if (input.identity) {
    return userService.createIdentityUser({
      ...common,
      providerType: providerTypeToCreate(input.identity.issuer),
      providerUid: input.identity.subject,
    });
  }

  const providerType = accountProviderType();
  const ops = getAuthOperations(input.tx);
  const { email, password } = input.account;
  let accountId: string;
  try {
    ({ accountId } = await ops.createAccount({ email, password, displayName: input.displayName || undefined }));
  } catch (error) {
    rethrowIfNotConfigured(error);
    if (error instanceof AuthAccountExistsError) {
      throw new DomainError(ACCOUNT_EXISTS_MESSAGE, { status: 409 });
    }
    throw error;
  }

  try {
    return await userService.createIdentityUser({ ...common, providerType, providerUid: accountId, email });
  } catch (error) {
    // 行が無いアカウントを提供元に残さない(消すのは失敗しても記録だけ。元の誤りを返す)
    await ops.deleteAccount(accountId).catch((deleteError: unknown) => {
      console.error("[auth.createWithIdentity] failed to delete the provider account after a failed insert", deleteError);
    });
    throw error;
  }
}
