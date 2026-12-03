// scripts/workflow/dev-admin/run.ts
//
// pnpm workflow dev-admin run — 開発用 DB にエージェントの確認用の管理者を用意し、ログイン情報を JSON 1 行で出す。
// pnpm workflow dev-admin run --check — 読むだけ: 管理者がいるかを JSON 1 行で出す(作らない・直さない。守りは読む入口)。
// 開発の進め方の道具(業務の操作ではないので user ドメインのタスクにしない、L1.30)。何をするか・止まる条件は lib.ts の先頭。
// 下準備(env ファイルの読み込み・DB 未設定の止め・監査の system 文脈)はタスクのランナーの部品 scripts/runner/task/prepare.ts を使う。
// server-only の下駄は pnpm workflow が .ts に付ける。利用者を作る処理は userService、パスワードの再設定は auth の setAccountPassword を動的 import で呼ぶ(DB は直接書かない)。
// 管理者は身元の表で引く(auth の findLocalUserByEmail = 同じメールの行のうち自前の身元を持つ行、ハッシュとロックは自前の資格 localCredentialOf)。
// users の古い列 provider_type・local_password・ロックの列は読まない(D29)

import { guardEntry } from "../../runner/guard";
import { asSystem, loadEnvFile, requireDatabase } from "../../runner/task/prepare";
import { DEV_ADMIN_EMAIL, DEV_ADMIN_NAME, checkResult, devAdminPassword, notDevelopmentReason } from "./lib";

/** 読むだけ: 管理者がいるか(論理削除済みはいない扱い) */
async function checkDevAdmin(): Promise<Record<string, unknown>> {
  const reason = notDevelopmentReason(process.env);
  if (reason) throw new Error(`dev-admin: ${reason}`);
  await requireDatabase("dev-admin");
  const { findLocalUserByEmail } = await import("@/domains/core/auth/services/server/credentialStore");
  return checkResult((await findLocalUserByEmail(DEV_ADMIN_EMAIL))?.user ?? null);
}

async function ensureDevAdmin(): Promise<Record<string, unknown>> {
  const reason = notDevelopmentReason(process.env);
  if (reason) throw new Error(`dev-admin: ${reason}`);
  await requireDatabase("dev-admin");

  const { userService } = await import("@/domains/core/user/services/server/userService");
  const { verifyPassword } = await import("@/lib/passwordHash/server");
  const { setAccountPassword } = await import("@/domains/core/auth/services/server/setAccountPassword");
  const { findLocalUserByEmail } = await import("@/domains/core/auth/services/server/credentialStore");
  const { localCredentialOf } = await import("@/domains/core/auth/services/server/identity/identityReads");
  const { clearPasswordLockStateOfUser } = await import("@/domains/core/auth/services/server/connections/store");

  const password = devAdminPassword(process.env.AUTH_JWT_SECRET as string);

  const action = await asSystem(async () => {
    // 論理削除済みの管理者は引けない(listActiveByEmail): createAdmin がソフトデリート済みの自前の行を見つけて再登録する
    const existing = (await findLocalUserByEmail(DEV_ADMIN_EMAIL))?.user ?? null;
    if (!existing) {
      const created = await userService.createAdmin({ name: DEV_ADMIN_NAME, email: DEV_ADMIN_EMAIL, localPassword: password, role: "admin" });
      return Date.now() - new Date(created.createdAt).getTime() > RESTORED_AGE_MS ? "restored" : "created";
    }
    const notes: string[] = [];
    const credential = (await localCredentialOf(existing.id))?.credential ?? null;
    const passwordReset = !credential || !(await verifyPassword(password, credential.hash));
    if (passwordReset) {
      // ロックアウトの数のリセットとセッション失効も auth の setAccountPassword がする
      await setAccountPassword(existing.id, password);
      notes.push("password-reset");
    }
    if (credential && (credential.locked_until || credential.failed_login_count > 0)) {
      // 一時のロックは自前の資格の行(と古い列、D29)。パスワードを直した時は setAccountPassword が両方を消す
      if (!passwordReset) {
        await clearPasswordLockStateOfUser(existing.id);
        await userService.clearLockState(existing.id);
      }
      notes.push("unlocked");
    }
    if (existing.role !== "admin" || existing.status !== "active") {
      notes.push(`check: role=${existing.role} status=${existing.status}(admin / active に直すのは管理画面で)`);
    }
    return notes.length > 0 ? `existing(${notes.join(", ")})` : "existing";
  });

  return {
    action,
    email: DEV_ADMIN_EMAIL,
    password,
    loginUrl: "/admin/login",
    note: "開発用 DB 専用。管理者カテゴリなので (user)/(protected) のページにも入れる",
  };
}

/** 作った行がこれより古ければ再登録(ソフトデリート済みの行を戻した)とみなす */
const RESTORED_AGE_MS = 60_000;

const checkOnly = process.argv.slice(2).includes("--check");
if (checkOnly) guardEntry({ write: false, db: true, what: "pnpm workflow dev-admin run --check" });
else loadEnvFile("pnpm workflow dev-admin run");
(checkOnly ? checkDevAdmin() : ensureDevAdmin())
  .then((result) => {
    console.log(JSON.stringify({ level: "info", scope: "dev-admin", ok: true, ...result }));
    process.exit(0);
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ level: "error", scope: "dev-admin", ok: false, ...(checkOnly ? { action: "check" } : {}), error: message }));
    process.exit(1);
  });
