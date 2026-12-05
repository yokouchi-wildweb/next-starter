// src/domains/core/auth/services/server/signup/submit.ts
//
// 本登録フォームの送信(POST /api/auth/signup/submit、auth.signupFlow、D41 D77 D100)。利用者を作るのはここだけ(仮の行は作らない)。
// 順:
// 1. 登録の券(Cookie)を読む(無い・期限切れ → 400 ticket_invalid)→ メールの券はスイッチ userEmailPassword(切 → 403 email_password_closed、
//    ../emailPassword.ts。設定による断りなので監査の失敗に数えない)→ フォームの形(SignupSubmitSchema)→ ロール
// 2. 相手をもう一度決める(./target.ts: 本登録済み → 409 already_registered / 退会者は 1 か所の判断 / 戻す・新規)
// 3. メールで登録する時だけパスワード(D89): 取引の外で提供元のアカウントを用意(資格の操作の ①②)
// 4. 1 つの節目の取引: 券を消す(同じ券の 2 回目 → 400)→ 利用者を作る・戻す + 身元 + login の許可(+ 意図を閉じる)→
//    外部の身元は情報の入れ物と用途 login の granted → 規約の同意の行(legal、D109)→ 同意の差し込み(増設点 signupConsents、D110)
// 5. コミットの後(失敗しても登録は止めない): プロフィール・流入の記録・招待のコード・節目 user_registered・登録完了のメール
// 6. 確かめた身元 → 利用者の 1 関数(bindVerifiedIdentity、認証時刻 = 券を開いた時刻)→ establishSession → 行き先
// 失敗はどれも理由つきで audit_logs に残す(signupAudit)

import type { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";

import { REGISTRATION_DEFAULT_ROLE } from "@/domains/core/auth/constants/registration";
import { SignupSubmitSchema } from "@/domains/core/auth/entities/schema";
import type { RegistrationInviteCodeResult } from "@/domains/core/auth/entities/registration";
import { couponService } from "@/domains/core/coupon/services/server/couponService";
import { recordTermsConsents } from "@/domains/core/legal/services/server";
import { INVITE_CODE_REDEEM_SCOPE } from "@/domains/core/referral/constants/inviteCodeScope";
import { hasRoleProfile, type UserRoleType } from "@/domains/core/user/constants";
import type { User } from "@/domains/core/user/entities";
import { withUserLifecycleTransaction } from "@/domains/core/user/services/server/lifecycle";
import { userService } from "@/domains/core/user/services/server/userService";
import { assertRoleEnabled } from "@/domains/core/user/utils/roleHelpers";
import type { AcquisitionExtras, AcquisitionTouch } from "@/domains/core/userAcquisition/entities/model";
import { recordSignupAcquisition } from "@/domains/core/userAcquisition/services/server";
import { userProfileService } from "@/domains/core/userProfile/services/server/userProfileService";
import { gate } from "@/featureGate";
import type { ConnectionProvider } from "@/lib/authBackend/points";
import { LOCAL_AUTH_ISSUER } from "@/lib/authBackend/server";
import type { DbTransaction } from "@/lib/crud/server";
import { DomainError } from "@/lib/errors";

import { connectionCatalogOf } from "../connections";
import { findIdentity, LOGIN_USE, setGrantProviderState, touchAuthenticated, writeInfos } from "../connections/store";
import { EmailPasswordClosedError, emailSignupOpen } from "../emailPassword";
import { bindVerifiedIdentity, createWithIdentity } from "../identity";
import { discardSignupAccount, prepareSignupAccount, type PreparedSignupAccount } from "../identity/createWithIdentity";
import { assertSwitchDone } from "../identity/switchGate";
import { runPostRegistrationMilestones } from "../postRegistrationMilestones";
import { closeTicket, readTicket, type RegistrationTicket } from "../registrationTicket";
import { establishSession } from "../session/establishSession";
import { recordSignupFailure } from "../signupAudit";
import { methodOfTicket, sessionMethodOf } from "./entries";
import { AlreadyRegisteredError, TicketInvalidError } from "./errors";
import { resolveSignupTarget } from "./bound";
import { activeSignupConsents } from "./consentSlots";

/** 流入経路(API ルートが cookie から復元して渡す。クライアントの申告値ではない) */
export type SignupAcquisitionInput = { touches: AcquisitionTouch[]; extras?: AcquisitionExtras | null };

export type SubmitSignupInput = {
  /** 登録の券の Cookie の値 */
  token: string | null;
  /** フォームの本文(SignupSubmitSchema で確かめる) */
  form: unknown;
  /** 提供元の項目(connectionProviderRegistry.list()、ルートが渡す) */
  providers: readonly ConnectionProvider[];
  /** セッションの Cookie を置く応答 */
  responseCookies: ResponseCookies;
  ip?: string;
  acquisition?: SignupAcquisitionInput;
  /** 招待リンク由来の保留コード(referral の cookie。券の印が先) */
  pendingInviteCode?: string | null;
};

export type SubmitSignupResult = {
  user: User;
  /** 登録の後の行き先(券の destination、無ければ null = 画面の既定) */
  destination: string | null;
  /** 休会からの復帰の画面へ送る(establishSession の判断) */
  requiresReactivation: boolean;
  inviteCode: RegistrationInviteCodeResult | null;
  isRejoin: boolean;
};

export async function submitSignup(input: SubmitSignupInput): Promise<SubmitSignupResult> {
  // 切り替えを待つ間は何も書かない(D103: 503 auth_switch_pending)
  await assertSwitchDone();
  const ticket = await readTicket(input.token);
  if (!ticket) {
    await recordSignupFailure({ flow: "register", reason: "not_pre_registered", email: null });
    throw new TicketInvalidError();
  }
  if (!ticket.identity && !emailSignupOpen()) throw new EmailPasswordClosedError();
  const fail = async (reason: Parameters<typeof recordSignupFailure>[0]["reason"], error: unknown) => {
    await recordSignupFailure({ flow: "register", reason, email: ticket.email });
    return error;
  };

  const parsed = SignupSubmitSchema.safeParse(input.form);
  if (!parsed.success) {
    throw await fail("invalid_input", new DomainError(parsed.error.errors[0]?.message ?? "本登録の入力内容が不正です。", { status: 400 }));
  }
  const form = parsed.data;
  const role = form.role ?? REGISTRATION_DEFAULT_ROLE;
  try {
    assertRoleEnabled(role);
  } catch (error) {
    throw await fail("role_disabled", error);
  }
  if (!ticket.email) {
    // 外部の提供元がメールを返さない時は戻りで止める(D75)。ここに来るのは古い券だけ
    throw await fail("invalid_input", new DomainError("メールアドレスを確かめられませんでした。最初からやり直してください。", { status: 400, code: "email_required" }));
  }
  const email = ticket.email;
  if (!ticket.identity && !form.password) {
    throw await fail("password_missing", new DomainError("パスワードを入力してください", { status: 400 }));
  }

  let target: Awaited<ReturnType<typeof resolveSignupTarget>>;
  try {
    target = await resolveSignupTarget({ email, identity: ticket.identity, providers: input.providers });
  } catch (error) {
    throw error instanceof AlreadyRegisteredError ? await fail("already_registered", error) : error;
  }
  const existingUserId = target.kind === "return" ? target.userId : null;
  const signup = { entry: ticket.entry, method: methodOfTicket(ticket, input.providers) };

  // 3. メールの登録のアカウント(取引の外: 提供元を呼ぶ)
  let prepared: PreparedSignupAccount | null = null;
  if (!ticket.identity) {
    try {
      prepared = await prepareSignupAccount({ email, password: form.password as string, existingUserId });
    } catch (error) {
      throw await fail("password_set_failed", error);
    }
  }

  // 4. 1 つの節目の取引
  let created: Awaited<ReturnType<typeof createWithIdentity>>;
  try {
    created = await withUserLifecycleTransaction(undefined, async (tx) => {
      if (!(await closeTicket(ticket.id, tx))) throw new TicketInvalidError();
      const external = ticket.identity && ticket.identity.issuer !== LOCAL_AUTH_ISSUER ? ticket.identity : null;
      const existedBefore = external ? await findIdentity(external, tx) : null;
      const common = { email, name: form.name, role, existingUserId, signup, ip: input.ip, tx };
      const result = ticket.identity
        ? await createWithIdentity({ ...common, identity: { issuer: ticket.identity.issuer, subject: ticket.identity.subject } })
        : await createWithIdentity({ ...common, account: prepared as PreparedSignupAccount });
      if (external) await recordExternalLogin(ticket, external, !existedBefore, result.user.id, input.providers, tx);
      await recordTermsConsents(result.user.id, tx);
      await runSignupConsents(result.user.id, form.consents, result.isRejoin, tx);
      return result;
    });
  } catch (error) {
    if (prepared) await discardSignupAccount(prepared);
    throw error;
  }

  // 5. コミットの後(失敗しても登録は止めない)
  const inviteCode = await afterSignup(created.user, role, signup, form, ticket, input);

  // 6. セッション(確かめた身元 → 利用者の 1 関数。認証時刻 = 券を開いた時 = 本人を確かめた時)
  const bound = await bindVerifiedIdentity({
    accountId: created.identity.subject,
    issuer: created.identity.issuer,
    email,
    phoneNumber: null,
    authTime: Math.floor(ticket.createdAt.getTime() / 1000),
    method: sessionMethodOf(ticket),
  });
  if (!bound) throw new DomainError("ユーザー情報が見つかりません", { status: 404 });
  const { requiresReactivation } = await establishSession({ cookies: input.responseCookies, identity: bound, ip: input.ip });

  return {
    user: created.user,
    destination: ticket.destination,
    requiresReactivation,
    inviteCode,
    isRejoin: created.isRejoin,
  };
}

/** 外部の身元: 情報の入れ物(届いた項目だけ D60)・最後の認証の時刻・新しく結んだ身元なら用途 login の granted(同じ取引) */
async function recordExternalLogin(
  ticket: RegistrationTicket,
  external: { issuer: string; subject: string },
  newlyLinked: boolean,
  userId: string,
  providers: readonly ConnectionProvider[],
  tx: DbTransaction,
): Promise<void> {
  const identity = await findIdentity(external, tx);
  if (!identity) throw new Error("submitSignup: 結んだ身元の行が無い");
  const provider = providers.find((item) => item.issuer === external.issuer);
  const pair = provider ? connectionCatalogOf(providers).find(provider.name, LOGIN_USE) : null;
  await touchAuthenticated(identity.id, LOGIN_USE, tx);
  if (pair) await writeInfos(identity.id, ticket.identity?.received ?? {}, pair.info, tx);
  if (pair && provider && newlyLinked) {
    await pair.useItem.granted(
      {
        userId,
        provider: provider.name,
        issuer: external.issuer,
        subject: external.subject,
        received: ticket.identity?.received ?? {},
        setProviderState: async (state) => {
          await setGrantProviderState(identity.id, LOGIN_USE, state, tx);
        },
      },
      tx,
    );
  }
}

/** 同意の差し込み: 今記録する項目(欄と同じ並び ./consentSlots.ts)のうち、フォームが値を送った項目だけを並びの順に。欄の出ない項目への値は知らない鍵と同じく読まない */
async function runSignupConsents(
  userId: string,
  consents: Record<string, unknown> | undefined,
  rejoin: boolean,
  tx: DbTransaction,
): Promise<void> {
  if (!consents) return;
  for (const item of activeSignupConsents()) {
    if (!Object.prototype.hasOwnProperty.call(consents, item.name)) continue;
    await item.handle({ userId, value: consents[item.name], rejoin }, tx);
  }
}

/** コミットの後の処理(失敗しても登録は止めない)。招待の結果を返す */
async function afterSignup(
  user: User,
  role: string,
  signup: { entry: string; method: string },
  form: { profileData?: Record<string, unknown>; inviteCode?: string },
  ticket: RegistrationTicket,
  input: SubmitSignupInput,
): Promise<RegistrationInviteCodeResult | null> {
  if (hasRoleProfile(role as UserRoleType) && form.profileData) {
    await userProfileService.upsertProfile(user.id, role as UserRoleType, form.profileData);
  }
  // 流入経路の確定保存(閉じている時は保存しない)
  if (input.acquisition && input.acquisition.touches.length > 0 && gate.enabled("userAcquisition")) {
    await recordSignupAcquisition({ userId: user.id, touches: input.acquisition.touches, extras: input.acquisition.extras });
  }
  const inviteCode = await redeemInvite(user.id, form.inviteCode, ticket.marks?.invite ?? input.pendingInviteCode ?? null);
  await runPostRegistrationMilestones({ user, role, method: signup.method, entry: signup.entry, inviteCode });
  if (user.email) {
    try {
      await userService.sendRegistrationCompleteMail({ email: user.email, displayName: user.name || "" });
    } catch (error) {
      console.error("[signup] 登録完了のメールを送れませんでした(登録は続行):", error);
    }
  }
  return inviteCode;
}

/**
 * 招待コード(失敗しても登録は止めない): フォームの値(非空 = 使う、"" = 使わない)→ 省略なら券の印・招待リンクの cookie。
 * 受けるのは招待コード(scope INVITE_CODE_REDEEM_SCOPE)だけ。紹介とクーポンの機能が開いている時だけ
 */
async function redeemInvite(userId: string, formCode: string | undefined, fallback: string | null): Promise<RegistrationInviteCodeResult | null> {
  const code = formCode !== undefined ? formCode || undefined : fallback ?? undefined;
  if (!code || !gate.enabled("referral") || !gate.enabled("coupon")) return null;
  try {
    const result = await couponService.redeemWithEffect(code, userId, { entryPoint: "registration" }, undefined, { scope: INVITE_CODE_REDEEM_SCOPE });
    if (!result.success) console.warn(`[signup] 招待コードを適用できませんでした(登録は続行): reason=${result.reason}`);
    return result.success ? { applied: true } : { applied: false, reason: result.reason };
  } catch (error) {
    console.warn("[signup] 招待コード処理に失敗しましたが登録は続行します:", error);
    return { applied: false, reason: "error" };
  }
}
