// src/domains/core/auth/services/server/identity/createWithIdentity.ts
//
// 身元つきの利用者を引く・作る auth の公開の口(D15(a))。新しいログインの方法・管理画面の作成が呼ぶ。
// 身元の渡し方は 2 つ:
// - identity: { issuer, subject }(照合した身元。issuer = D4 の字面)。今の列の provider_type は auth が読み替える
//   (./issuerReading.ts の providerTypeToCreate: Firebase の iss と local は 1 つに決まらないので断る。K3 で外す)
// - account: { email, password }(提供元のアカウントを今作る)。口 auth(getAuthOperations)で作り、選んだ実装の provider_type の行にする。
//   同じメールのアカウントが在れば 409、ほかの提供元の誤りは 500(未設定はそのまま)。行の作成が失敗したら作ったアカウントを消す。
//   資格の操作の 3 段(../credentials、D58 (1)): 意図 → 提供元 → 行の作成と同じ取引で意図を閉じる。表示名は提供元に写さない
// どちらの枝も、行と同じ TX で身元の行(auth_identities)と用途 login の許可を書く(./linkLoginIdentity.ts、02-5)。
// 古い列 provider_* は user の書き手が今まで通り書く(02-6 まで、D29)。
// 身元の枝で利用者を新しく作ったら、同じ TX で身元の節目 linked を走らせる(受け口 identityLifecycle、./lifecycle)。
// 行を書くのは user の書き手(userService.createIdentityUser: 既存・本登録待ち・退会者の再登録・名前の規則・節目 created)。
// 身元の無い利用者(デモ・シミュレーター・管理画面で作るだけ)はここを通らない(user の公開の create)

import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import type { User } from "@/domains/core/user/entities";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { userService } from "@/domains/core/user/services/server/userService";
import type { DbTransaction } from "@/lib/crud/server";

import type { IdentityKey } from "./findByIdentity";
import { credentialOps } from "../credentials";
import { createProviderAccount, removeProviderAccountQuietly } from "./createProviderAccount";
import { providerTypeToCreate } from "./issuerReading";
import { linkAccountIdentity, linkLoginIdentity } from "./linkLoginIdentity";
import { runIdentityLifecycle } from "./lifecycle";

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
  const common = { displayName: input.displayName, role: input.role ?? REGISTRATION_DEFAULT_ROLE, ip: input.ip, tx: input.tx };
  if (input.identity) {
    const identity = input.identity;
    const providerType = providerTypeToCreate(identity.issuer);
    // 行の作成と身元の節目 linked を 1 つの TX で(linked の required の項目が投げれば作成ごと戻る)
    return withUserLifecycleTransaction(input.tx, async (tx) => {
      const result = await userService.createIdentityUser({ ...common, tx, providerType, providerUid: identity.subject });
      await linkLoginIdentity({ userId: result.user.id, issuer: identity.issuer, subject: identity.subject }, tx);
      if (result.isNewUser) {
        await runIdentityLifecycle(
          "linked",
          { userId: result.user.id, isDemo: result.user.isDemo === true, issuer: identity.issuer, subject: identity.subject },
          tx,
        );
      }
      return result;
    });
  }

  // 資格の操作の 3 段(../credentials): ①② 提供元のアカウント → ③ 行の作成と同じ取引で意図を閉じる(表示名は提供元に写さない)
  const { intentId, ...account } = await createProviderAccount(
    { email: input.account.email, password: input.account.password },
    input.tx,
  );
  try {
    return await withUserLifecycleTransaction(input.tx, async (tx) => {
      const result = await userService.createIdentityUser({ ...common, tx, ...account, email: input.account.email });
      await linkAccountIdentity({ userId: result.user.id, providerType: account.providerType, providerUid: account.providerUid }, tx);
      await credentialOps.settle({ intentId }, { userId: result.user.id, tx });
      return result;
    });
  } catch (error) {
    // 行が無いアカウントを提供元に残さない(消すのは失敗しても記録だけ。元の誤りを返す)
    await removeProviderAccountQuietly({ ...account, intentId }, input.tx);
    throw error;
  }
}
