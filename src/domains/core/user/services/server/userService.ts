// src/domains/core/user/services/server/userService.ts

import { userBase } from "./userBase";
import { checkAdminUserExists } from "./finders/checkAdminUserExists";
import { listActiveByEmail } from "./finders/listActiveByEmail";
import { listActiveByNormalizedEmail } from "./finders/listActiveByNormalizedEmail";
import { listByNormalizedEmail } from "./finders/listByNormalizedEmail";
import { findIdentityUser } from "./finders/findIdentityUser";
import { findLoginNameValues } from "./finders/findLoginNameValues";
import { findSignupSummariesByIds } from "./finders/findSignupSummariesByIds";
import { grantBlockOf } from "./finders/grantBlockOf";
import { localCredentials } from "./localCredentials";
import { normalizeStoredEmails } from "./normalizeStoredEmails";
import { withdrawUser } from "./withdrawUser";
import { pauseUser, reactivateUser } from "./pauseResume";
import { invalidateSessionBoundary } from "./sessionBoundary";
import {
  createAdmin,
  createGeneralUser,
  createDemoUser,
  createGuestDemoUser,
  createIdentitylessUser,
} from "./creation";
import { seedCreate } from "./creation/seedCreate";
import { createSignupUser, sendRegistrationCompleteMail } from "./registration";
import { create } from "./wrappers/create";
import { hardDelete } from "./wrappers/hardDelete";
import { deleteUser } from "./wrappers/delete";
import { restore } from "./wrappers/restore";
import { update, updateSelf } from "./wrappers/update";
import { updateLastAuthenticated } from "./wrappers/updateLastAuthenticated";
import { changeStatus } from "./wrappers/changeStatus";
import { bulkChangeStatus } from "./wrappers/bulkChangeStatus";
import { changeRole } from "./wrappers/changeRole";
import { softDelete } from "./wrappers/softDelete";
import { searchWithProfile } from "./wrappers/searchWithProfile";
import { bulkUpdate, bulkUpdateByIds } from "./wrappers/bulkUpdate";
import { checkLockState, recordFailedLogin } from "./wrappers/lockoutPolicy";

export type { UserLoginNameValues } from "./finders/findLoginNameValues";
export type { GrantBlock } from "./finders/grantBlockOf";
export { requireUserRecord } from "./resolvers/requireUserRecord";
export {
  formatShortLockMessage,
  PERMANENT_LOCK_MESSAGE,
  type LockState,
  type FailedLoginOutcome,
} from "./wrappers/lockoutPolicy";

// 行を作る一括書き込み・複製系は update ラッパー (表示名の一意性ガード / ステータス履歴 / Firebase 同期 /
// セッション失効) を通らないため公開しない。汎用 /api/user/** の該当ルートは 404、CSV インポートも拒否される。
// サービス内部で必要な場合は base を直接使う (例: registration/createSignupUser.ts の base.upsert)。
// bulkUpdate / bulkUpdateByIds は副作用の無い列に限ったラッパーを公開する (wrappers/bulkUpdate.ts)。
// 一括削除も softDelete (ステータス変更 / クリーンアップ / 監査ログ) を通らないため公開しない (該当ルートは 404)。
// 条件での一括更新 bulkUpdateByQuery (列の制限なし) と物理の一括削除 bulkHardDeleteByIds も同じ理由で公開しない
// (汎用のデータ操作のコマンド pnpm ops data もサービスに無い操作はしない。src/lib/domain の resolveDataCommand)。
// systemBulkUpdateByQuery は許した systemColumns だけを書くサービス層の道具なので残す (HTTP・コマンドには出ない)。
const {
  upsert: _upsert,
  bulkUpsert: _bulkUpsert,
  replaceByQuery: _replaceByQuery,
  duplicate: _duplicate,
  bulkDeleteByIds: _bulkDeleteByIds,
  bulkDeleteByQuery: _bulkDeleteByQuery,
  bulkUpdateByQuery: _bulkUpdateByQuery,
  bulkHardDeleteByIds: _bulkHardDeleteByIds,
  ...exposedBase
} = userBase;

export const userService = {
  ...exposedBase,
  create,
  delete: deleteUser,
  hardDelete,
  restore,
  update,
  updateSelf,
  // finders
  // 身元の表(auth_identities)の user_id から行を引く(auth の findByIdentity だけが呼ぶ)
  findIdentityUser,
  // メールで引く(auth の自前のアカウント・資格の意図の照らし合わせ)
  listActiveByEmail,
  // 正規化したメールで引く(auth の重複の確かめ。退会済みも返す)
  listActiveByNormalizedEmail,
  // 正規化したメールで引く、論理削除の行も(auth の重複・メールの変更の確かめ。users_email_uq が数える行の全部)
  listByNormalizedEmail,
  checkAdminUserExists,
  // 提供元の欄だけ(auth の userLifecycle の項目が TX の中で読む。論理削除済みも返す)
  findLoginNameValues,
  // 自前の資格の利用者の行のメール・電話(auth の credentialStore だけが書く。TX を受ける)
  localCredentials,
  // 保存済みのメールを normalizeEmail の形に(auth の切り替えの命令 auth:switch だけが呼ぶ、D121)
  normalizeStoredEmails,
  findSignupSummariesByIds,
  // 他人の行いで付く物(紹介の報酬・クーポンの発行者への報酬)を受け取り手に付けてよいか(退会・削除・永久追放は付けない、D390。TX を受ける)
  grantBlockOf,
  // wrappers
  updateLastAuthenticated,
  changeStatus,
  /** ステータスの一括変更(1 人 1 transaction、dryRun あり。README「状態をまとめて変える」) */
  bulkChangeStatus,
  changeRole,
  softDelete,
  searchWithProfile,
  bulkUpdate,
  bulkUpdateByIds,
  // lockout policy
  checkLockState,
  recordFailedLogin,
  // creation (console)
  createAdmin,
  createGeneralUser,
  createDemoUser,
  createGuestDemoUser,
  // 身元を持たない利用者を作る公開の作り手(デモ・シミュレーター・管理の側の記録。身元つきは auth の createWithIdentity)
  createIdentitylessUser,
  // シード(pnpm ops db seed)の行を入れる入口: デモの利用者だけ
  seedCreate,
  // 退会済みにして後片付けまで(本人の退会・管理のソフトデリート。呼び手の節目の TX で)
  withdrawUser,
  // 休会 / 復帰の状態を書く(accountLifecycle。判定と監査は呼び手、tx は省略可)
  pauseUser,
  reactivateUser,
  // セッション失効の境界時刻を書く(auth の invalidateSessionsForUser。提供元の失効と監査は auth)
  invalidateSessionBoundary,
  // 本登録フォームの送信で作る・退会者を戻す書き手(auth の createWithIdentity だけが呼ぶ。ほかは auth の公開の createWithIdentity を使う)
  createSignupUser,
  // 登録完了のメール(auth の本登録の送信がコミットの後に。失敗は呼び手が記録だけ)
  sendRegistrationCompleteMail,
};
